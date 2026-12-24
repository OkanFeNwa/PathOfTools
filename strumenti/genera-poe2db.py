"""Rigenera i dati e le icone di guscio/poe2db/. Serve Pillow: python strumenti/genera-poe2db.py (Python 3.14 o successivo)

RePoE: oggetti, gemme, modificatori e icone. Path of Building: testo degli unici.
Sito di scambio ufficiale: quali oggetti esistono davvero (nei file del gioco ci sono molti avanzi).
"""
import hashlib, io, json, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image

import sezioni

OUT = Path(__file__).parent.parent / "guscio/poe2db"
REPOE = "https://repoe-fork.github.io/poe2/"
POB = "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2"

# Nomi delle classi come nel gioco: in mods_by_base sono al plurale
PLURAL = {
    "Bows": "Bow", "Crossbows": "Crossbow", "Spears": "Spear", "Quarterstaves": "Warstaff", "Staves": "Staff", "Wands": "Wand",
    "Sceptres": "Sceptre", "One Hand Maces": "One Hand Mace", "Two Hand Maces": "Two Hand Mace",
    "One Hand Swords": "One Hand Sword", "Two Hand Swords": "Two Hand Sword", "One Hand Axes": "One Hand Axe",
    "Two Hand Axes": "Two Hand Axe", "Daggers": "Dagger", "Claws": "Claw", "Flails": "Flail", "Traps": "TrapTool",
    "Talismans": "Talisman", "Quivers": "Quiver", "Foci": "Focus", "Bucklers": "Buckler", "Targes": "Targe",
    "Crest Shields": "CrestShield", "Tower Shields": "TowerShield", "Helmets": "Helmet", "Body Armours": "Body Armour",
    "Gloves": "Gloves", "Boots": "Boots", "Amulets": "Amulet", "Rings": "Ring", "Belts": "Belt", "Jewels": "Jewel",
    "Life Flasks": "LifeFlask", "Mana Flasks": "ManaFlask", "Charms": "UtilityFlask",
    "Waystones": "Map", "Tablet": "TowerAugmentation", "Relics": "Relic",
}
CLASSES = {item_class: plural for plural, item_class in PLURAL.items()} | {
    "Active Skill Gem": "Skill Gems", "Meta Skill Gem": "Skill Gems", "Support Skill Gem": "Support Gems",
    "StackableCurrency": "Currency", "SoulCore": "Augments", "Omen": "Omens",
}
OTHER = "Other"
# Essence e Alloy per tipo di equipaggiamento, dai file del gioco: RePoE non le pubblica
ESSENCES = "https://raw.githubusercontent.com/JASYTIONLINE/poe2-data-1.0.0.5.3/HEAD/essences.json"
TAG_ORDER = ("damage physical elemental fire cold lightning chaos attack caster life mana defences armour evasion energy_shield runic_ward block "
             "resistance attribute speed critical ailment bleed poison minion gem aura curse amanamu_mod kurgal_mod ulaman_mod").split()
TAGS = set(TAG_ORDER)
ATTRIBUTES = {
    "str": "Forza", "dex": "Destrezza", "int": "Intelligenza", "str_dex": "Forza / Destrezza",
    "str_int": "Forza / Intelligenza", "dex_int": "Destrezza / Intelligenza", "str_dex_int": "Tutti e tre",
}


def get(url):
    return urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0 PathOfTools"}), timeout=60).read()


def repoe(name):
    return json.loads(get(f"{REPOE}{name}.min.json"))


def clean(text):
    """[Tag|testo] diventa testo, [testo] resta testo."""
    text = re.sub(r"\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]", r"\1", text or "")
    return re.sub(r"^DNT\s+", "", text.replace("\r", "").replace("Legacy of Legacy of <Utility Flask>", "Legacy of a random Utility Flask").strip())


def lines(text):
    return [line for line in clean(text).split("\n") if line]


def number(value):
    if isinstance(value, dict):
        low, high = value.get("min"), value.get("max")
        return str(low) if low == high else f"{low}-{high}"
    return f"{value:g}"


def properties(p):
    out = []
    if p.get("physical_damage_max"):
        out.append(["Danno fisico", f"{p['physical_damage_min']}-{p['physical_damage_max']}"])
    if p.get("critical_strike_chance"):
        out.append(["Probabilità di critico", f"{p['critical_strike_chance'] / 100:g}%"])
    if p.get("attack_time"):
        out.append(["Attacchi al secondo", f"{1000 / p['attack_time']:.2f}"])
    for key, label, unit in [
        ("armour", "Armour", ""), ("evasion", "Evasion", ""), ("energy_shield", "Energy Shield", ""),
        ("ward", "Runic Ward", ""), ("block", "Blocco", "%"),
        ("life_per_use", "Vita recuperata", ""), ("mana_per_use", "Mana recuperato", ""),
        ("charges_max", "Cariche massime", ""), ("charges_per_use", "Cariche per uso", ""), ("stack_size", "Pila massima", ""),
    ]:
        if p.get(key):
            out.append([label, number(p[key]) + unit])
    if p.get("movement_speed"):
        out.append(["Velocità di movimento", f"{p['movement_speed'] / 100:g}%"])
    if p.get("duration"):
        out.append(["Durata", f"{p['duration'] / 1000 if p['duration'] > 100 else p['duration'] / 10:g} s"])
    return out


OLD = re.compile(r"\bPre \d")
SKIP = re.compile(
    r"^(Variant|Version|Selected|Has Alt|Allow Duplicate|Base Type Id|Crafted|Sockets|Source|League|Implicits|LevelReq"
    r"|Limited to|Radius)\b[^:]*(:|$)"
)


def unique(text, bases):
    """Un unico di Path of Building, solo nella versione attuale del gioco."""
    name, *rows = [row.strip() for row in text.strip().split("\n")]
    labels = {
        kind.lower(): [row.split(": ", 1)[1] for row in rows if row.startswith(kind + ": ")] for kind in ("Version", "Variant")
    }
    current = {
        kind: {i for i, label in enumerate(all_, 1) if label == "Current"}
        or {i for i, label in enumerate(all_, 1) if not OLD.search(label)}
        or set(range(1, len(all_) + 1))
        for kind, all_ in labels.items()
    }
    item = {"base": None, "implicit": [], "mods": [], "info": [], "level": None}
    implicits = 0
    for row in rows:
        header = SKIP.match(row)
        if header:
            key, _, value = row.partition(": ")
            if key == "Implicits":
                implicits = int(value)
            elif key == "LevelReq":
                item["level"] = int(value)
            elif key == "Limited to":
                item["info"].append(["Limite", value])
            elif key == "Radius":
                item["info"].append(["Raggio", value])
            continue
        tags, row = re.match(r"((?:\{[^}]*\})*)(.*)", row).groups()
        only, active = [], True
        for kind, listed in re.findall(r"\{(version|variant):([\d,]+)\}", tags):
            shown = current[kind] & {int(n) for n in listed.split(",")}
            active &= bool(shown)
            if shown != current[kind]:
                only += [labels[kind][n - 1] for n in sorted(shown)]
        if item["base"] is None or row in bases and not item["mods"] and not item["implicit"]:
            if active and row in bases:
                item["base"] = row
            continue
        target = "mods"
        if implicits:
            implicits -= 1
            target = "implicit"
        if active and row:
            item[target].append((f"{' / '.join(only)}: " if only else "") + clean(row))
    return name, item


def tier_title(text):
    return re.sub(r"\(?-?\d+(?:\.\d+)?(?:-+\d+(?:\.\d+)?\))?", "#", text)


def main():
    base_items, mods, by_base, uniques, gems, skills, augments, keywords, world, tags_of_gems, characters, ascendancies, atlas = ThreadPoolExecutor().map(
        repoe, ["base_items", "mods", "mods_by_base", "uniques", "skill_gems", "skills", "augments", "keywords", "world_areas", "gem_tags",
                "characters", "ascendancies", "passive_skill_trees/Atlas"]
    )
    market = {kind: json.loads(get(f"https://www.pathofexile.com/api/trade2/data/{kind}"))["result"] for kind in ("items", "static")}
    trade = {e.get("type") or e.get("text") for groups_ in market.values() for c in groups_ for e in c["entries"]}
    # Il sito di scambio usa ancora i nomi vecchi di alcune rune
    trade |= {base_items[i]["name"] for i in augments if i in base_items}
    version = re.search(r"version ([\d.]+)", get(REPOE + "Art/").decode()).group(1)

    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", POB, folder], check=True)
        git = lambda *args: subprocess.run(["git", "-C", folder, *args], check=True, capture_output=True, text=True).stdout
        # Le cartelle sono versioni: 0_5, 1_0, … L'ultima è quella del gioco attuale
        versions = re.findall(r"src/TreeData/(\d+_\d+)$", git("ls-tree", "--name-only", "HEAD", "src/TreeData/"), re.M)
        newest = "src/TreeData/" + max(versions, key=lambda v: [int(n) for n in v.split("_")])
        git("sparse-checkout", "set", "--no-cone", "/src/Data/Uniques/", "/src/Data/WorldAreas.lua", "/src/Data/LiquidEmotions.lua",
            f"/{newest}/tree.json", f"/{newest}/skills_*.zst")
        sources = [f.read_text("utf8") for f in sorted(Path(folder, "src/Data/Uniques").glob("*.lua"))]
        read = lambda name: Path(folder, "src", name).read_text("utf8")
        area_lua, emotion_lua = read("Data/WorldAreas.lua"), read("Data/LiquidEmotions.lua")
        tree = json.loads(Path(folder, newest, "tree.json").read_text("utf8"))
        passives = sezioni.passive_tree(tree, Path(folder, newest), characters, ascendancies, clean, OUT / "albero.webp")
    essences = json.loads(get(ESSENCES))

    # Gruppi di modificatori, condivisi tra gli equipaggiamenti che li hanno identici
    groups, group_ids, pools, pool_ids, pool_of = [], {}, [], {}, {}

    def group(rows):
        found = {}
        for level, name, text, tags in sorted((level, name, clean(text), sorted(set(tags) & TAGS, key=TAG_ORDER.index)) for level, name, text, tags in rows):
            tiers = found.setdefault(tier_title(text), (tags, []))[1]
            if [level, name, text] not in tiers:
                tiers.append([level, name, text])
        for title, (tags, tiers) in found.items():
            key = json.dumps([title, tags, tiers])
            if key not in group_ids:
                group_ids[key] = len(groups)
                groups.append({"r": tiers[::-1]} | ({"g": " ".join(tags)} if tags else {}))
            yield group_ids[key]

    for plural, item_class in PLURAL.items():
        for tag_list, entry in by_base[plural].items():
            bases = [b for b in entry["bases"] if base_items[b]["name"] in trade]
            tags = tag_list.split(",")
            if not bases or "not_for_sale" in tags:
                continue
            names = {base_items[b]["name"] for b in bases}
            sections = [[title, kind, list(group(rows))] for title, kind, rows in sezioni.modifiers(
                item_class, names, tags, entry, mods, essences, emotion_lua, augments, base_items)]
            key = json.dumps([item_class, sections])
            if key not in pool_ids:
                armour = next((ATTRIBUTES[t[:-7]] for t in tags if t.endswith("_armour") and t[:-7] in ATTRIBUTES), "")
                pool_ids[key] = len(pools)
                pools.append({"c": CLASSES[item_class], "l": armour, "b": [], "s": sections})
            pool_of.update({b: pool_ids[key] for b in bases})
            pools[pool_ids[key]]["b"] += [base_items[b]["name"] for b in bases]
    # Più gruppi con la stessa etichetta: li si distingue con le basi a cui si applicano
    seen = [(p["c"], p["l"]) for p in pools]
    for pool, label in zip(pools, seen):
        names = sorted(set(pool.pop("b")))
        if seen.count(label) > 1 or not pool["l"] and any(c == pool["c"] and l for c, l in seen):
            pool["l"] = " · ".join(filter(None, [pool["l"], ", ".join(names[:3]) + ("…" if len(names) > 3 else "")]))

    items, icons = [], {}

    def icon_of(art):
        return icons.setdefault(art.removesuffix(".dds"), hashlib.sha1(art.encode()).hexdigest()[:10])

    def add(**item):
        art = item.pop("art")
        if art:
            item["i"] = icon_of(art)
        item = {k: v for k, v in item.items() if v not in (None, "", [], [0, 0, 0, 0])}
        if item not in items:
            items.append(item)

    gem_by_id = {g["base_item"]["id"]: g for g in gems.values()}
    base_by_name = {}
    for i, base in base_items.items():
        name = base["name"]
        if not name or name not in trade or "DNT" in name or base["item_class"] == "HiddenItem":
            continue
        base_by_name.setdefault(name, i)
        need, p = base.get("requirements") or {}, base["properties"]
        art = (base["visual_identity"] or {}).get("dds_file")
        text, rarity = [], "normal" if i in pool_of else "currency"
        if gem := gem_by_id.get(i):
            skill = next((skills[s] for s in gem["grants_skills"] if s in skills), {})
            text = lines(gem.get("support_text") or skill.get("active_skill", {}).get("description"))
            art, rarity = gem["icon_dds_file"] or art, "gem"
        for target in augments.get(i, {}).get("categories", {}).values():
            if target.get("stat_text"):
                where = target["target"]
                text.append(clean(", ".join(where) if isinstance(where, list) else where) + ": " + "; ".join(clean(s) for s in target["stat_text"]))
        add(n=name, c=CLASSES.get(base["item_class"], OTHER), r=rarity, art=art, k=pool_of.get(i),
            q=[need.get(a, 0) for a in ("level", "strength", "dexterity", "intelligence")], p=properties(p),
            x=[row for m in base["implicits"] if m in mods for row in lines(mods[m].get("text"))],
            m=text + lines(p.get("description")), u=clean(p.get("directions")))

    # Ogni gruppo si presenta con la sua base migliore, mai con un unico: v è il livello, per scegliere tra più gruppi
    def rank(i):
        base = base_items[i]
        return base["release_state"] != "unique_only", (base.get("requirements") or {}).get("level", 0), base["drop_level"], base["name"]

    for n, pool in enumerate(pools):
        ids = [i for i, k in pool_of.items() if k == n and base_items[i]["visual_identity"]]
        best = max([i for i in ids if not base_items[i]["name"].startswith("Rune")] or ids, key=rank)
        pool |= {"i": icon_of(base_items[best]["visual_identity"]["dds_file"]), "v": max(rank(best)[1:3])}
    types = {}
    for title in dict.fromkeys(title for pool in pools for title, *_ in pool["s"]):
        art = sezioni.TYPE_ICONS.get(title, title)
        if art in base_by_name:
            art = base_items[base_by_name[art]]["visual_identity"]["dds_file"]
        if "/" in art:
            types[title] = icon_of(art)

    art_by_name = {}
    for u in uniques.values():
        if not u["is_alternate_art"] or u["name"] not in art_by_name:
            art_by_name[u["name"]] = u
    all_names = {b["name"] for b in base_items.values()}
    by_name = {}
    for i, b in base_items.items():
        by_name.setdefault(b["name"], b)
    done = set()
    for text in (t for s in sources for t in re.findall(r"\[\[\n(.*?)\]\]", s, re.S)):
        name, item = unique(text, all_names)
        base = by_name.get(item["base"])
        if not base:
            print("Unico senza base, saltato:", name, file=sys.stderr)
            continue
        done.add(name)
        need = base.get("requirements") or {}
        add(n=name, c=CLASSES.get(base["item_class"], OTHER), r="unique", b=item["base"],
            art=(art_by_name.get(name) or base)["visual_identity"]["dds_file"],
            q=[item["level"] or need.get("level", 0)] + [need.get(a, 0) for a in ("strength", "dexterity", "intelligence")],
            p=properties(base["properties"]) + item["info"], x=item["implicit"], m=item["mods"])
    for name in art_by_name.keys() - done:
        u = art_by_name[name]
        add(n=name, c=CLASSES.get(u["item_class"], OTHER), r="unique", art=u["visual_identity"]["dds_file"])
    items.sort(key=lambda x: (x["r"] != "unique", x["n"]))

    quest = {}
    for i, base in base_items.items():
        if found := re.search(r"/Gallows/(Act\d|Endgame)/", i):
            art = (base["visual_identity"] or {}).get("dds_file")
            if base["item_class"] == "QuestItem" and base["name"] and "DNT" not in base["name"] and art:
                n = icons.setdefault(art.removesuffix(".dds"), hashlib.sha1(art.encode()).hexdigest()[:10])
                quest.setdefault(found[1], {})[base["name"]] = [n, clean(base["properties"].get("description"))]
    names = {x["n"] for x in items}
    sections = {
        "gemme": sezioni.gem_details(gems, skills, tags_of_gems, names),
        "keyword": {i: [clean(k["term"]), sezioni.tagged(k["definition"])] for i, k in keywords.items()
                    if k["term"] and k["definition"] and "DNT" not in k["term"] + k["definition"]},
        "albero": passives,
        "atlante": sezioni.atlas_tree(atlas, tree["constants"]["orbitAnglesByOrbit"]),
        "mondo": sezioni.areas(area_lua, world) | {
            "quest": quest, "desecrated": sezioni.desecrated(mods, clean), "emozioni": sezioni.emotions(emotion_lua, mods, clean),
            "crafting": {c["label"]: found for c in market["static"] if c.get("label") and (found := [e["text"] for e in c["entries"] if e["text"] in names])},
        },
    }

    folder = OUT / "icone"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.webp"):
        if old.stem not in icons.values():
            old.unlink()

    def icon(entry):
        art, n = entry
        if (folder / f"{n}.webp").exists():
            return None
        try:
            image = Image.open(io.BytesIO(get((art if art.startswith("http") else REPOE + art.replace(" ", "%20")) + ".webp")))
        except OSError as e:
            return f"{art}: {e}"
        image.thumbnail((96, 96))
        image.save(folder / f"{n}.webp", quality=80)

    with ThreadPoolExecutor(12) as pool:
        missing = [e for e in pool.map(icon, icons.items()) if e]
    lost = {icons[e.split(":")[0]] for e in missing}
    for item in items:
        if item.get("i") in lost:
            del item["i"]
    data = {"versione": version, "oggetti": items, "equip": pools, "gruppi": groups, "tipi": types}
    for name, content in {"dati": data, **sections}.items():
        text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        assert "DNT" not in text and "{variant" not in text and "{tags" not in text, (name, re.search("DNT.{40}", text))
        (OUT / f"{name}.json").write_text(text, "utf8", newline="\n")

    # Se una fonte cambia formato, meglio fermarsi che pubblicare un database mezzo vuoto
    count = lambda test: sum(bool(test(x)) for x in items)
    print(version, len(items), "oggetti,", len(pools), "equip,", len(groups), "gruppi,", len(icons), "icone, mancanti", missing[:5])
    assert count(lambda x: x["r"] == "unique" and x.get("m")) > 400 and count(lambda x: "k" in x) > 1200
    assert len(pools) > 40 and all(p["s"][0][0] == "Base" for p in pools) and len({t for p in pools for t, *_ in p["s"]}) >= 22 and len(missing) < 50
    assert not lost & {*types.values(), *(p["i"] for p in pools)} and len(types) >= 24, types.keys()
    size = {"gemme": 1000, "keyword": 800, "albero": 4, "atlante": 2, "mondo": 7}
    assert all(len(sections[name]) >= n for name, n in size.items()) and all(sections["mondo"].values())


if __name__ == "__main__":
    main()
