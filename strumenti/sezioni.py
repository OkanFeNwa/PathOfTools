"""Le sezioni del database oltre a oggetti e modificatori: gemme, keyword, alberi, zone, crafting. Le usa genera-poe2db.py."""
import io, math, re, struct
from compression import zstd

from PIL import Image

NUMBER = re.compile(r"-?\d+(?:\.\d+)?")
# Come mostrare i numeri nei testi della qualità
SCALES = {"divide_by_ten": 0.1, "milliseconds_to_seconds": 0.001, "divide_by_one_hundred": 0.01, "per_minute_to_per_second": 1 / 60, "negate": -1}
# I livelli a cui si tagliano le Uncut Spirit Gem
SPIRIT_TIERS = (4, 8, 14)
LORDS = {"ulaman_mod": "Ulaman", "amanamu_mod": "Amanamu", "kurgal_mod": "Kurgal"}


def tagged(text):
    """Tiene i rimandi alle keyword, [Chiave|testo]: li risolve la pagina."""
    return re.sub(r"^\[?DNT\]?\s+", "", (text or "").replace("\r", "").strip())


def by_level(levels, text_of):
    """Un testo che cambia col livello: [modello con #, [numeri per livello]], oppure [testo] se è sempre uguale."""
    rows = [text_of(level) for level in levels]
    full = [r for r in rows if r]
    if not full:
        return None
    if len(set(full)) == 1:
        return [full[0]]
    models = {NUMBER.sub("#", r) for r in full}
    if len(models) == 1:
        return [models.pop(), [NUMBER.findall(r) if r else None for r in rows]]
    return ["", rows]


def quality(stats):
    out = []
    for q in stats:
        def value(match):
            stat, _, handler = match[1].partition("/")
            if stat not in q["stats"]:
                return match[0]
            scale = next((s for name, s in SCALES.items() if handler.startswith(name)), 1)
            return f"(0-{q['stats'][stat] / 50 * scale:g})"
        text = re.sub(r"\{([^}]+)\}", value, tagged(q.get("stat")))
        if text and "{" not in text:
            out.append(text)
    return out


def cost(costs):
    parts = []
    for kind, value in (costs or {}).items():
        if kind.endswith("PerMinute"):
            kind, value = kind[:-9] + " al secondo", value / 60
        parts.append(f"{value:.4g} {kind}")
    return ", ".join(parts)


def gem_details(gems, skills, tag_names, names):
    out = {}
    for gem in gems.values():
        name = gem["base_item"]["display_name"]
        if name not in names or "DNT" in name or name in out:
            continue
        granted = [skills[s] for s in gem["grants_skills"] if s in skills]
        first = granted[0] if granted else {"static": {}, "per_level": {"1": {}}, "stat_sets": []}
        levels = sorted((int(n) for n in first["per_level"]), key=int)
        static, per = first["static"], lambda n, key: first["per_level"][str(n)].get(key, first["static"].get(key))
        rows = [
            by_level(levels, lambda n: (c := cost(per(n, "costs"))) and "Costo: " + c),
            by_level(levels, lambda n: (c := cost(per(n, "reservations"))) and "Riserva: " + c.replace("spirit", "Spirit")),
            by_level(levels, lambda n: (c := per(n, "cooldown")) and f"Ricarica: {c / 1000:g} s"),
            by_level(levels, lambda n: (c := per(n, "cost_multiplier")) and c != 100 and f"Moltiplicatore di costo: {c}%"),
        ]
        if first.get("cast_time") and not gem["gem_type"] == "support" and "attack" not in gem["tags"]:
            rows.append([f"Tempo di lancio: {first['cast_time'] / 1000:g} s"])
        sets, bonus = [], []
        for part in (s for skill in granted for s in skill["stat_sets"]):
            if part.get("label") and part["label"][0] == "Hidden":
                continue
            static, levelled = part["static"], part["per_level"]
            at = lambda n, key: levelled.get(str(n), {}).get(key, static.get(key))
            texts = dict.fromkeys([*(static.get("stat_text") or {}), *(k for v in levelled.values() for k in v.get("stat_text") or {})])
            body = [
                by_level(levels, lambda n: (c := at(n, "damage_multiplier")) and f"Danno d'attacco: {c}%"),
                by_level(levels, lambda n: (c := at(n, "crit_chance")) and f"Probabilità di critico: {c / 100:g}%"),
                *(by_level(levels, lambda n: tagged((levelled.get(str(n), {}).get("stat_text") or {}).get(t) or (static.get("stat_text") or {}).get(t)))
                  for t in texts),
            ]
            bonus += [q for q in quality(static.get("quality_stats", [])) if q not in bonus]
            entry = {"n": tagged(part["label"][1]) if part.get("label") else "", "x": [b for b in body if b]}
            if entry["x"] and entry["x"] not in [s["x"] for s in sets]:
                sets.append(entry)
        out[name] = {
            "y": gem["gem_type"], "t": gem.get("crafting_level") or 0,
            "f": [f for f, on in [("lineage", gem.get("is_lineage")), ("spirit", gem["gem_type"] != "support" and gem.get("crafting_level") in SPIRIT_TIERS and (gem["gem_type"] == "spirit" or "persistent" in gem["tags"]))] if on],
            "g": [tagged(tag_names[t]) for t in gem["tags"] if tag_names.get(t)],
            "d": tagged(gem.get("support_text") or first.get("active_skill", {}).get("description")),
            "a": [gem["requirement_weights"].get(a, 0) for a in ("strength", "dexterity", "intelligence")],
            "w": gem.get("crafting_types") or [],
            "l": levels[-1] if levels else 1, "r": [r for r in rows if r], "s": sets, "q": bonus,
            "c": [gems[g]["base_item"]["display_name"] for g in gem.get("recommended_supports") or [] if g in gems],
        }
    for gem in out.values():
        gem["c"] = [n for n in dict.fromkeys(gem["c"]) if n in out]
    return out


def sheet(tree, folder, target, size=64):
    """Le icone dei nodi in un'immagine sola: il canvas ne disegna migliaia. Path of Building le tiene in texture DDS a strati."""
    layers = {}
    for name, coords in tree["ddsCoords"].items():
        if not name.startswith("skills_"):
            continue
        data = zstd.decompress((folder / name).read_bytes())
        count = struct.unpack_from("<I", data, 140)[0]
        step = (len(data) - 148) // count
        for icon, place in coords.items():
            n = (place[-1] if isinstance(place, list) else place) - 1
            layer = data[:140] + struct.pack("<I", 1) + data[144:148] + data[148 + n * step:][:step]
            layers[icon] = Image.open(io.BytesIO(layer)).convert("RGBA").resize((size, size), Image.LANCZOS)
    variants = {o["icon"] for n in tree["nodes"].values() if isinstance(n.get("options"), dict) for o in n["options"].values() if o.get("icon")}
    used = sorted(({n["icon"] for n in tree["nodes"].values()} | variants) & layers.keys())
    side = math.ceil(math.sqrt(len(used)))
    image = Image.new("RGBA", (side * size, side * size))
    for n, icon in enumerate(used):
        image.paste(layers[icon], (n % side * size, n // side * size))
    image.save(target, quality=80)
    return {icon: n for n, icon in enumerate(used)}, side


def spot(group, radius, angle):
    return [round(group["x"] + radius * math.sin(angle)), round(group["y"] - radius * math.cos(angle))]


def passive_tree(tree, folder, characters, ascendancies, clean, target):
    """Path of Building: ha già i testi dei nodi, che RePoE non ha."""
    angles, radii = tree["constants"]["orbitAnglesByOrbit"], tree["constants"]["orbitRadii"]
    nodes = {n["skill"]: n for n in tree["nodes"].values()}
    icons, side = sheet(tree, folder, target)
    # I nodi di sola immagine senza icona non hanno niente da mostrare
    nodes = {i: n for i, n in nodes.items() if n["icon"] in icons or not n.get("isOnlyImage")}
    out, edges = [], []
    index = {skill: i for i, skill in enumerate(nodes)}
    for skill, n in nodes.items():
        group = tree["groups"][n["group"] - 1]
        kind = ("mastery" if n.get("isOnlyImage") else "start" if n.get("isAscendancyStart") or n.get("classesStart") else "keystone" if n.get("isKeystone")
                else "jewel" if n.get("isJewelSocket") else "notable" if n.get("isNotable") else "small")
        stats = [clean(s) for s in n["stats"]]
        options, variants = n.get("options") or [], {}
        for who, option in options.items() if isinstance(options, dict) else ((None, o) for o in options):
            if option.get("ascendancyName"):
                # La stessa ascendancy in due versioni: il Lich e l'Abyssal Lich
                variants[who] = [clean(option.get("name", n["name"])), [clean(s) for s in option.get("stats", n["stats"])], icons.get(option.get("icon", n["icon"]), -1)]
            elif option.get("stats"):
                stats.append(f"{who + ', ' if n.get('isSwitchable') else ''}{option['name']}: " + "; ".join(clean(s) for s in option["stats"]))
        entry = {"p": spot(group, radii[n["orbit"]], angles[n["orbit"]][n["orbitIndex"]]), "k": kind, "i": icons.get(n["icon"], -1), "n": clean(n["name"]),
                 "s": stats, "f": clean(n.get("flavourText")), "a": n.get("ascendancyName"), "r": n.get("recipe"), "q": n.get("isQuestReward"), "v": variants}
        out.append({k: v for k, v in entry.items() if v})
        if n.get("isHideConnection"):
            continue
        for c in n["connections"]:
            other = nodes.get(c["id"])
            if not other or other.get("ascendancyName") != n.get("ascendancyName") or other.get("isHideConnection") or "classesStart" in n and "classesStart" in other:
                continue
            arc = n["group"] == other["group"] and n["orbit"] == other["orbit"] and n["orbit"]
            edges.append([index[skill], index[c["id"]], *([round(group["x"]), round(group["y"])] if arc else [])])
    about = {c["name"]: c["description"] for c in characters}
    classes = [{"n": c["name"], "d": clean(about.get(c["name"])),
                "a": [{"n": a["name"], "f": clean(ascendancies.get(a["internalId"], {}).get("flavour_text"))} for a in c["ascendancies"]]}
               for c in tree["classes"]]
    return {"lato": side, "nodi": out, "linee": edges, "classi": classes}


def atlas_tree(tree, angles):
    """Le icone dell'atlante non sono in nessuna fonte: i nodi si disegnano per tipo."""
    placed = [(p, g) for g in tree["groups"] for p in g["passives"] if str(p["hash"]) in tree["passives"]]
    info = tree["passives"]
    index = {p["hash"]: i for i, (p, _) in enumerate(placed)}
    out, edges = [], set()
    for p, g in placed:
        n = info[str(p["hash"])]
        kind = "start" if n["is_atlas_root"] or p["hash"] in tree["roots"] else "keystone" if n["is_keystone"] else "notable" if n["is_notable"] else "small"
        entry = {"p": spot(g, tree["orbit_radii"][p["radius"]], angles[p["radius"]][p["position_clockwise"]]), "k": kind, "i": -1,
                 "n": tagged(n["name"]), "s": [tagged(s) for s in n.get("stat_text", [])], "f": tagged(n["flavour_text"]),
                 "a": (n.get("atlas_subtree") or {}).get("id")}
        out.append({k: v for k, v in entry.items() if v})
        for other in p["connections"]:
            if other in index:
                edges.add(tuple(sorted((index[p["hash"]], index[other]))))
    return {"nodi": out, "linee": sorted(edges)}


def areas(lua, world):
    """Zone della campagna e mappe: nomi, mostri e boss da Path of Building, waypoint e collegamenti da RePoE."""
    listed = lambda body, key: re.findall(r'"([^"]*)"', (re.search(key + r" = \{(.*?)\n\t\}", body, re.S) or ["", ""])[1])
    acts, maps, others, seen = {}, [], [], set()
    for i, body in re.findall(r'worldAreas\["([^"]+)"\] = \{(.*?)\n\}', lua, re.S):
        field = lambda key: (re.search(rf'\n\t{key} = "((?:[^"\\]|\\.)*)"', body) or ["", ""])[1].replace('\\"', '"').replace("\\n", " ")
        name, area = field("baseName"), world.get(i, {})
        if not name or "DNT" in name or "WorldMap" in i or "Hideout" in name or "isHideout = true" in body:
            continue
        entry = {"n": name, "l": int(re.search(r"\n\tlevel = (\d+)", body)[1]), "d": "" if "DNT" in field("description") else field("description"),
                 "b": sorted(set(listed(body, "bossVarieties"))), "m": listed(body, "monsterVarieties")}
        if act := re.match(r"G(\d)_", i):
            entry |= {"w": area.get("has_waypoint"), "t": area.get("is_town"),
                      "c": [world[c]["name"] for c in dict.fromkeys(area.get("connections", [])) if c in world and "DNT" not in world[c]["name"]]}
            acts.setdefault(act[1], []).append(entry)
        elif name not in seen and ("isMap = true" in body or re.search(r"act = 10,", body) and entry["b"]):
            seen.add(name)
            (maps if "isMap = true" in body else others).append(entry)
    trim = lambda rows: [{k: v for k, v in row.items() if v} for row in rows]
    return {"atti": {a: trim(sorted(z, key=lambda x: x["l"])) for a, z in sorted(acts.items())},
            "mappe": trim(sorted(maps, key=lambda x: x["n"])), "finali": trim(sorted(others, key=lambda x: x["n"]))}


def desecrated(mods, clean):
    out = {"Equipaggiamento": [], "Jewels": [], "Waystones": []}
    for mod in mods.values():
        tags = [w["tag"] for w in mod["spawn_weights"] if w["weight"] > 0]
        where = [t for t in tags if t not in LORDS]
        if mod["domain"] != "desecrated" or not mod.get("text") or not where or re.search("unique|historic|special|breach|kulemak|watcher", " ".join(tags)):
            continue
        section = "Waystones" if "map" in where else "Jewels" if any("jewel" in t for t in where) else "Equipaggiamento"
        row = [{"prefix": "Prefisso", "suffix": "Suffisso"}.get(mod["generation_type"], mod["generation_type"]), mod["required_level"], mod["name"],
               clean(mod["text"]), ", ".join(where).replace("_", " "), next((LORDS[t] for t in tags if t in LORDS), "")]
        if row not in out[section]:
            out[section].append(row)
    return {k: sorted(v, key=lambda r: (r[0], r[3])) for k, v in out.items()}


def emotions(lua, mods, clean):
    out = {}
    for name, body in re.findall(r'name = "([^"]+)", radiusJewel.*?mods = \{(.*)\}, \},\n', lua):
        rows = []
        for jewel, kinds in re.findall(r'\["(\w+)"\] = \{((?:\["(?:Prefix|Suffix)"\] = "\w+", )*)\}', body):
            for kind, mod in re.findall(r'\["(Prefix|Suffix)"\] = "(\w+)"', kinds):
                if mod in mods:
                    rows.append([jewel, {"Prefix": "Prefisso", "Suffix": "Suffisso"}[kind], clean(mods[mod].get("text"))])
        out[name] = rows
    return out


MARTIAL = {"Bow", "Crossbow", "Spear", "Warstaff", "One Hand Mace", "Two Hand Mace", "One Hand Sword", "Two Hand Sword", "One Hand Axe",
           "Two Hand Axe", "Dagger", "Claw", "Flail", "TrapTool", "Talisman"}
CASTER = {"Wand", "Staff", "Sceptre"}
PARRYING, OTHER_SHIELDS = {"Buckler", "Targe"}, {"CrestShield", "TowerShield"}
ARMOUR = {"Helmet", "Body Armour", "Gloves", "Boots", "Focus"} | PARRYING | OTHER_SHIELDS
# A quali classi si applicano le categorie di augments.json; le altre categorie hanno il nome della classe
SOCKETS = {
    "All": MARTIAL | CASTER | ARMOUR, "Armour": ARMOUR, "Martial Weapon": MARTIAL, "Caster Weapon": CASTER,
    "Martial Or Caster Weapon": MARTIAL | CASTER, "Martial Weapon Wand or Staff": MARTIAL | {"Wand", "Staff"}, "Wand or Staff": {"Wand", "Staff"},
    "Shield": PARRYING | OTHER_SHIELDS, "Buckler or Targe": PARRYING, "Non-parrying Shields": OTHER_SHIELDS,
    "Crossbow Bow or Spear": {"Crossbow", "Bow", "Spear"}, "Maces or Talisman": {"One Hand Mace", "Two Hand Mace", "Talisman"},
    "One Hand Mace or Quarterstaff": {"One Hand Mace", "Warstaff"}, "Quarterstaff": {"Warstaff"}, "Quarterstaff or Spear": {"Warstaff", "Spear"},
    "Sword": {"One Hand Sword", "Two Hand Sword"}, "Trap": {"TrapTool"},
}
# RePoE non ha il testo di questa statistica (Idol of Silk su un Buckler)
NO_TEXT = {"companions_gain_onslaught_when_you_parry": "[Companion|Companions] gain [Onslaught] when you [Parry]"}
# Rune che sbloccano modificatori propri: il nome, il tag dei modificatori e dove si incastona
INFLUENCES = [
    ("Uhtred's Sidereus", "chronomancy", {"Boots"}), ("Kolr's Hunt", "marksman", {"Gloves"}), ("Katla's Gloom", "decay", {"Gloves"}),
    ("Medved's Tending", "soul", {"Body Armour"}), ("Thrud's Might", "destruction", MARTIAL | CASTER), ("Vorana's Carnage", "berserking", {"Helmet"}),
]
# Essence più recenti dell'elenco scaricato, con le armi indicate nella descrizione dell'oggetto
NEW_ESSENCES = [
    ("Bloodbound Essence", "EssenceVampireCorruptedBloodWithCriticalHits1", MARTIAL),
    ("Essence of the Sanguar", "EssenceVampireCorruptedBloodWithEmpoweredSpells1", {"Wand", "Staff"}),
]
JEWELLERY = {"Ring", "Amulet", "Belt"}
# L'icona di ogni tipo di modificatore, come su PoE2DB: un'immagine del gioco oppure l'oggetto con quel nome (di base, il titolo stesso)
POE2DB = "https://cdn.poe2db.tw/image/"
TYPE_ICONS = {
    "Bloodmarks": "Art/2DItems/Currency/ConquerorsofWraeclast/KaruiBossBloodVial", "Desecrated Modifiers": POE2DB + "item/popup2/desecrated-symbol",
    "Essence": POE2DB + "Art/2DArt/minimap/player/Essence", "Perfect Essence / Alloy": POE2DB + "Art/2DArt/minimap/player/Essence",
    "Rune": "Art/2DItems/Currency/Runes/FireRune", "Unique Rune": "Art/2DItems/Currency/Expedition2/ElementalConversionRuneFire",
    "Soul Core": "Art/2DItems/Currency/SoulCores/GreaterSoulCoreVision", "Abyssal Eye": "Art/2DItems/Currency/AbyssalEyeSocketables/AmanamusGaze",
    "Idol": "Art/2DItems/Currency/TormentedSpiritSocketables/AzmeriSocketableWolfSpecial",
    "Bonded Modifiers": POE2DB + "Art/2DArt/SkillIcons/passives/Shaman/ShamanRunesTalismans", "Corrupted": "Vaal Orb",
    "Liquid Emotions": "Diluted Liquid Ire", "The Genesis Tree: Minion": POE2DB + "Art/2DArt/minimap/player/GenesisTree",
    "The Genesis Tree: Caster": POE2DB + "Art/2DArt/minimap/player/GenesisTree",
}
GEAR = MARTIAL | CASTER | ARMOUR | JEWELLERY | {"Quiver", "Jewel"}


def can_roll(mod, tags):
    """Vale il primo tag di spawn_weights presente sull'oggetto."""
    return next((w["weight"] for w in mod["spawn_weights"] if w["tag"] in tags), 0) > 0


def modifiers(item_class, names, tags, entry, mods, essences, emotion_lua, augments, base_items):
    """Le sezioni della pagina dei modificatori, nell'ordine di PoE2DB: (titolo, tipo, righe), con righe (livello, nome, testo, tag)."""
    tags = set(tags)
    special = {i: m for i, m in mods.items() if m.get("text") and m["spawn_weights"]} if item_class in GEAR else {}
    rolls = lambda test, extra=(): [i for i, m in special.items() if test(i, m) and can_roll(m, tags | set(extra))]
    has = lambda m, tag: any(w["tag"] == tag and w["weight"] for w in m["spawn_weights"])
    affix = lambda m: m["generation_type"] in ("prefix", "suffix")
    found = [("Base", [i for kind in ("prefix", "suffix") for ids in entry["mods"].get(kind, {}).values() for i in ids], None),
             ("Bloodmarks", rolls(lambda i, m: m["domain"] == "conquerors" and affix(m)), None)]
    if item_class in JEWELLERY:
        found.append(("Otherworldly", rolls(lambda i, m: m["domain"] == "desecrated" and has(m, "breach_desecration"), ["breach_desecration"]), None))
    if item_class in ("Ring", "Belt"):
        for kind in ("minion", "caster"):
            tag = "genesis_tree_" + kind
            found.append(("The Genesis Tree: " + kind.capitalize(), rolls(lambda i, m: m["domain"] == "item" and affix(m) and has(m, tag), [tag]), None))
    for name, tag, classes in INFLUENCES:
        if item_class in classes:
            found.append((name, rolls(lambda i, m: m["domain"] == "item" and affix(m) and has(m, tag), [tag]), None))
    if item_class == "Jewel":
        liquid = [(mod, name) for name, body in re.findall(r'name = "([^"]+)", radiusJewel = false.*?mods = \{(.*)\}, \},\n', emotion_lua)
                  for jewel, kinds in re.findall(r'\["([^"]+)"\] = \{((?:\["(?:Prefix|Suffix)"\] = "\w+", )*)\}', body) if jewel in names
                  for mod in re.findall(r'= "(\w+)"', kinds) if mod in mods]
        found.append(("Liquid Emotions", [i for i, _ in liquid], liquid))
    found.append(("Desecrated Modifiers", rolls(lambda i, m: m["domain"] == "desecrated" and affix(m) and not has(m, "breach_desecration"))
                  if special else [], None))
    out = []
    for title, ids, sources in found:
        named = sources or [(i, mods[i]["name"]) for i in ids]
        for kind in ("prefix", "suffix"):
            out.append((title, kind, [row(mods[i], name) for i, name in named if i in mods and mods[i]["generation_type"] == kind and mods[i].get("text")]))
    for title, perfect in (("Essence", False), ("Perfect Essence / Alloy", True)):
        rows = {"prefix": [], "suffix": []}
        for e in essences.values():
            for x in e["mods"] if (e["tier"] > 0 or e["is_perfect"]) == perfect else []:
                if item_class not in x["item_classes"]:
                    continue
                # Quando il gioco sceglie tra più modificatori ne mostra uno riassuntivo, che non dice se è prefisso o suffisso
                choices = [mods[o["mod"]] for o in x["outcomes"] if o["mod"] in mods]
                mod = mods.get(x["mod"] or x["display_mod"]) or choices[0]
                text = x["text"] or mod["text"]
                for kind in {m["generation_type"] for m in choices or [mod]} & rows.keys():
                    rows[kind].append((mod["required_level"] if not choices else choices[0]["required_level"], e["name"], text, (choices or [mod])[0]["implicit_tags"]))
        for name, i, classes in NEW_ESSENCES if perfect else []:
            if item_class in classes and i in mods:
                rows[mods[i]["generation_type"]].append(row(mods[i], name))
        out += [(title, kind, found_rows) for kind, found_rows in rows.items()]
    orb = ("Yugul's" if item_class == "Jewel" else "Kamasa's" if item_class in JEWELLERY else "Kopec's" if item_class in ARMOUR else "Yaomac's")
    sockets, bonded = {}, []
    for i, augment in augments.items():
        kind = {"Rune": "Rune", "SoulCore": "Soul Core", "Idol": "Idol", "AbyssalEye": "Abyssal Eye", "CongealedMist": "Congealed Mist"}[augment["type_id"]]
        if kind == "Rune" and not re.search(r"/Rune(?!Special|WardSpecial|Warping|Olroths|OfThe|Convert)\w+$", i):
            kind = "Unique Rune"
        for category, c in augment["categories"].items():
            if item_class in SOCKETS.get(category, {category}) and i in base_items:
                level, name = augment.get("required_level") or 1, base_items[i]["name"]
                sockets.setdefault(kind, []).append((level, name, "\n".join(c.get("stat_text") or [NO_TEXT[s["id"]] for s in c.get("stats") or [] if s["id"] in NO_TEXT]), ()))
                bonded.append((level, name, "\n".join(c.get("bonded_stat_text") or []), ()))
    out += [(kind, "", sockets.get(kind, [])) for kind in ("Rune", "Unique Rune", "Soul Core", "Idol", "Abyssal Eye", "Congealed Mist")]
    out += [("Bonded Modifiers", "", bonded),
            ("Corrupted", "", [row(mods[i], "") for ids in entry["mods"].get("corrupted", {}).values() for i in ids if mods[i].get("text")]),
            (orb + " Orb of Sacrifice", "", [row(mods[i], "") for i in rolls(
                lambda i, m: i.startswith("CorruptionUpgrade") and ("Jewel" in i) == (item_class == "Jewel"))])]
    out = [(title, kind, [line for line in rows if line[2]]) for title, kind, rows in out]
    return [section for section in out if section[2]]


def row(mod, name):
    return mod["required_level"], name, mod["text"], mod["implicit_tags"]
