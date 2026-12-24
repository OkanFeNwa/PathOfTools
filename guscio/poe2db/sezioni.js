// Gemme, keyword, crafting, campagna ed endgame.
const ATTRIBUTES = ['Forza', 'Destrezza', 'Intelligenza']
const option = (list, all) => [new Option(all, ''), ...list.map((name) => new Option(name))]

// --- Gemme: la scheda mostra i valori del livello scelto
const atLevel = ([model, rows], n) => {
  if (!rows) return model
  if (!model || !rows[n]) return rows[n] ?? ''
  const values = [...rows[n]]
  return model.replace(/#/g, () => values.shift())
}

async function fillGem(box, item) {
  await Promise.all([load('gemme'), load('keyword')])
  const gem = ready.gemme[item.n]
  if (!gem) return box.append(...(item.m ?? []).map((text) => el('p', { textContent: text })))
  const parts = [{ n: '', x: gem.r }, ...gem.s].filter((part) => part.x.length)
  const varying = parts.flatMap((part) => part.x).filter((line) => line[1])
  const values = el('div')
  const showLevel = (level) =>
    values.replaceChildren(
      ...parts.flatMap((part) => [
        part.n && el('h3', { textContent: part.n }),
        ...part.x.map((line) => atLevel(line, level - 1)).filter(Boolean).map((text) => el('p', { className: 'mod' }, ...rich(text))),
      ]).filter(Boolean),
    )
  const start = Math.min(20, gem.l)
  showLevel(start)
  const needs = gem.a.map((share, n) => share && `${ATTRIBUTES[n]} ${share}%`).filter(Boolean)
  const facts = [gem.t && `Tier ${gem.t}`, gem.w.join(', '), needs.join(', ')].filter(Boolean)
  box.append(
    el('p', { className: 'use' }, ...gem.g.flatMap((tag, n) => [n ? ', ' : '', ...rich(tag)])),
    el('p', { className: 'use', textContent: facts.join('. ') }),
    el('p', { className: 'gem-text' }, ...rich(gem.d)),
    el('hr'),
  )
  if (varying.length) {
    const output = el('output', { textContent: start })
    const range = el('input', { type: 'range', min: 1, max: gem.l, value: start, ariaLabel: 'Livello della gemma' })
    range.addEventListener('input', () => {
      output.textContent = range.value
      showLevel(Number(range.value))
    })
    box.append(el('label', { className: 'level' }, 'Livello ', output, range))
  }
  box.append(values)
  if (gem.q.length) box.append(el('hr'), el('h3', { textContent: 'Qualità da 0 a 20%' }), ...gem.q.map((text) => el('p', { className: 'mod' }, ...rich(text))))
  if (varying.length) {
    const all = el('details', { className: 'levels' }, el('summary', { textContent: 'Tutti i livelli' }))
    const columns = [...new Map(varying.map((line) => [textOf(line), line])).values()]
    all.addEventListener(
      'toggle',
      () =>
        all.append(
          el('div', {}, table(
            ['Livello', ...columns.map((line) => plain(line[0]) || 'Altro')],
            Array.from({ length: gem.l }, (_, n) => [n + 1, ...columns.map(([model, rows]) => (model ? (rows[n] ?? []).join(' / ') : plain(rows[n] ?? '')))]),
          )),
        ),
      { once: true },
    )
    box.append(all)
  }
  const supports = gem.c.map(itemNamed).filter(Boolean)
  if (supports.length)
    box.append(el('hr'), el('h3', { textContent: 'Support consigliate' }), el('div', { className: 'chips' }, ...supports.map((gem) => button(gem.n, () => openItem(gem)))))
}

function gemPage(title, source, keep) {
  NEEDS[title.toLowerCase().replace(/ /g, '-')] = ['gemme', 'keyword']
  ROUTES[title.toLowerCase().replace(/ /g, '-')] = () => {
    const gems = data.oggetti.filter((item) => item.r === 'gem' && ready.gemme[item.n] && keep(ready.gemme[item.n]))
    const tags = (item) => ready.gemme[item.n].g.map(plain)
    let attribute = ''
    let tag = ''
    page({
      title,
      source,
      placeholder: 'Cerca una gemma per nome o effetto',
      filters: [
        select('Attributo', option(ATTRIBUTES, 'Tutti gli attributi'), (value) => {
          attribute = value
          refresh()
        }),
        select('Tag', option([...new Set(gems.flatMap(tags))].sort(), 'Tutti i tag'), (value) => {
          tag = value
          refresh()
        }),
      ],
      show(all) {
        const found = gems.filter(
          (item) => (!attribute || ready.gemme[item.n].a[ATTRIBUTES.indexOf(attribute)]) && (!tag || tags(item).includes(tag)) && matches(item.search, all),
        )
        if (all.length) return showItems(found, all)
        say(found.length ? `${found.length} gemme, divise per tier.` : 'Nessuna gemma con questi filtri.')
        $('#more').hidden = true
        const tiers = Map.groupBy(found, (item) => ready.gemme[item.n].t)
        results(
          'stack',
          ...[...tiers.keys()].sort((a, b) => (a || 99) - (b || 99)).map((tier) =>
            section(tier ? `Tier ${tier}` : 'Senza tier: da oggetti, ascendancy o drop', itemGrid(tiers.get(tier), (item) => tags(item).slice(0, 3).join(', '))),
          ),
        )
      },
    })
  }
}
gemPage('Gem', 'Gem', () => true)
gemPage('Skill Gems', 'Skill_Gems', (gem) => gem.y !== 'support')
gemPage('Support Gems', 'Support_Gems', (gem) => gem.y === 'support')
gemPage('Spirit Gems', 'Spirit_Gems', (gem) => gem.f.includes('spirit'))
gemPage('Lineage Supports', 'Lineage_Supports', (gem) => gem.f.includes('lineage'))

// Un elenco lungo che cresce con "Mostra altri"
function showRows(list, all, name, render, className = 'cards') {
  const found = list.filter((entry) => matches((entry.search ??= plain(textOf(entry))), all))
  say(found.length ? `${found.length} ${name}` : 'Nessun risultato. Prova con meno parole, in inglese.')
  $('#more').hidden = found.length <= shown
  results(className, ...found.slice(0, shown).map(render))
}

NEEDS.keywords = ['keyword']
ROUTES.keywords = () => {
  const list = Object.entries(ready.keyword)
    .map(([key, [term, text]]) => ({ key, term, text, search: plain(`${term} ${text}`).toLowerCase() }))
    .sort((a, b) => a.term.localeCompare(b.term))
  page({
    title: 'Keywords',
    source: 'Keywords',
    placeholder: 'Cerca una parola chiave, es. bleeding',
    show: (all) => {
      if (all.length) list.sort((a, b) => matches(b.term.toLowerCase(), all) - matches(a.term.toLowerCase(), all) || a.term.localeCompare(b.term))
      showRows(list, all, 'parole chiave', ({ term, text }) =>
        el('article', { className: 'prose' }, el('h3', { textContent: term }), ...text.split(/\n+/).map((row) => el('p', {}, ...rich(row)))),
      )
    },
  })
}

NEEDS.desecrated = ['mondo']
ROUTES.desecrated = (kind = 'Equipaggiamento') => {
  const all = ready.mondo.desecrated
  const list = all[kind].map((row) => ({ row, search: textOf(row) }))
  let lord = ''
  page({
    title: 'Desecrated Modifiers',
    source: 'Desecrated_Modifiers',
    tabs: Object.keys(all).map((name) => [`desecrated/${name}`, `${name} (${all[name].length})`, name === kind]),
    placeholder: 'Cerca un modificatore o un equipaggiamento, es. ring',
    filters: list.some(({ row }) => row[5])
      ? [
          select('Signore abissale', option(['Amanamu', 'Kurgal', 'Ulaman'], 'Tutti i signori'), (value) => {
            lord = value
            refresh()
          }),
        ]
      : [],
    show(typed) {
      const found = list.filter(({ row, search }) => (!lord || row[5] === lord) && matches(search, typed))
      say(found.length ? `${found.length} modificatori` : 'Nessun modificatore trovato.')
      results('wide', table(['Modificatore', 'Va su', 'Tipo', 'Livello', 'Signore', 'Nome'], found.map(({ row: [type, level, name, text, where, by] }) => [text, where, type, level, by, name])))
    },
  })
}

NEEDS.crafting = ['mondo']
ROUTES.crafting = (kind = 'Currency') => {
  const groups = ready.mondo.crafting
  const items = groups[kind].map(itemNamed)
  const everything = Object.values(groups).flat().map(itemNamed)
  page({
    title: 'Crafting',
    source: 'Crafting',
    tabs: Object.keys(groups).map((name) => [`crafting/${encodeURIComponent(name)}`, name, name === kind]),
    placeholder: 'Cerca in tutto il crafting, es. rare item',
    show: (all) =>
      showRows(all.length ? everything : items, all, 'oggetti', (item) =>
        el('article', { className: 'row' }, itemButton(item, item.c), el('div', {}, ...(item.m ?? []).map((text) => el('p', { textContent: text })))),
      ),
  })
}

NEEDS['liquid-emotions'] = ['mondo', 'albero']
ROUTES['liquid-emotions'] = (kind = 'emozioni') => {
  const emotions = Object.entries(ready.mondo.emozioni)
  // Nelle ricette c'è solo l'ultima parola: "Ire" è Diluted Liquid Ire
  const short = (name) => itemNamed(emotions.map(([full]) => full).find((full) => full.endsWith(' ' + name) && !/Ancient|Potent/.test(full)))
  const anoints = ready.albero.nodi
    .filter((node) => node.r)
    .map((node) => ({ node, search: textOf([node.n, node.s, node.r]) }))
    .sort((a, b) => a.node.n.localeCompare(b.node.n))
  const isJewel = kind === 'emozioni'
  page({
    title: 'Liquid Emotions',
    source: 'Liquid_Emotions',
    tabs: [
      ['liquid-emotions/emozioni', `Effetti sui Jewel (${emotions.length})`, isJewel],
      ['liquid-emotions/amuleti', `Notable per gli amuleti (${anoints.length})`, !isJewel],
    ],
    placeholder: isJewel ? 'Cerca un’emozione o un modificatore' : 'Cerca un Notable, un effetto o un’emozione',
    show: (all) =>
      isJewel
        ? showRows(emotions.map(([name, rows]) => ({ name, rows, search: textOf([name, rows]) })), all, 'emozioni', ({ name, rows }) =>
            el('article', {}, el('div', { className: 'items' }, itemNamed(name) ? itemButton(itemNamed(name)) : el('h3', { textContent: name })), table(['Jewel', 'Tipo', 'Modificatore'], rows)),
          )
        : showRows(anoints, all, 'Notable', ({ node }) =>
            el('article', {}, nodeCard(node), el('div', { className: 'chips' }, ...node.r.map((name) => {
              const item = short(name)
              return item ? el('button', { type: 'button', onclick: () => openItem(item) }, icon(item, 24), item.n) : el('span', { textContent: name })
            }))),
          ),
  })
}

// --- Passive e ascendancy
function sprite(n, size) {
  const { lato } = ready.albero
  const node = el('span', { className: 'sprite' })
  if (n >= 0)
    node.style.cssText = `width:${size}px;height:${size}px;background-size:${lato * size}px;background-position:${-(n % lato) * size}px ${-Math.floor(n / lato) * size}px`
  return node
}
const nodeCard = ({ n, s = [], i, f }) =>
  el('div', { className: 'node' }, sprite(i, 44), el('div', {}, el('h3', { textContent: n }), ...s.map((text) => el('p', { className: 'mod' }, ...rich(text))), f && el('p', { className: 'use', textContent: f })))

NEEDS.ascendancy = ['albero']
ROUTES.ascendancy = (name) => {
  const { classi, nodi } = ready.albero
  const owner = classi.find((group) => group.a.some((entry) => entry.n === name))
  if (!owner)
    return page({
      title: 'Ascendancy Classes',
      source: 'Ascendancy_class',
      placeholder: 'Cerca tra tutte le ascendancy',
      show(all) {
        if (all.length)
          return showRows(nodi.filter((node) => node.a && node.s).map((node) => ({ node, search: textOf([node.n, node.a, node.s]) })), all, 'passive', ({ node }) =>
            el('article', {}, nodeCard(node), el('a', { href: '#ascendancy/' + encodeURIComponent(node.a), textContent: node.a })),
          )
        say(`${classi.length} classi, ${classi.flatMap((group) => group.a).length} ascendancy`)
        $('#more').hidden = true
        results(
          'cards',
          ...classi.map((group) =>
            el('article', {}, el('h2', { textContent: group.n }), el('p', { className: 'use', textContent: group.d }),
              el('div', { className: 'chips' }, ...group.a.map((entry) => el('a', { href: '#ascendancy/' + encodeURIComponent(entry.n), textContent: entry.n })))),
          ),
        )
      },
    })
  const twin = nodi.filter((node) => node.v?.[name]).map((node) => ({ ...node, n: node.v[name][0], s: node.v[name][1], i: node.v[name][2] }))
  const mine = (twin.length ? twin : nodi.filter((node) => node.a === name)).filter((node) => node.s?.length)
  const rank = { keystone: 0, notable: 0, jewel: 1, small: 2 }
  const list = mine.map((node) => ({ node, search: textOf([node.n, node.s]) })).sort((a, b) => rank[a.node.k] - rank[b.node.k])
  page({
    title: name,
    parent: ['ascendancy', 'Ascendancy Classes'],
    source: name.replace(/ /g, '_'),
    tabs: owner.a.map((entry) => ['ascendancy/' + encodeURIComponent(entry.n), entry.n, entry.n === name]),
    show: (all) => showRows(list, all, `passive di ${owner.n}`, ({ node }) => el('article', {}, nodeCard(node))),
  })
}

// --- Campagna ed endgame
const zone = (area) =>
  el(
    'article',
    {},
    el('h3', { textContent: area.n }),
    el('p', { className: 'use', textContent: [`Livello ${area.l}`, area.t && 'città', area.w && 'waypoint'].filter(Boolean).join(', ') }),
    area.d && el('p', { textContent: area.d }),
    el('dl', {}, ...[['Boss', area.b], ['Mostri', area.m], ['Porta a', area.c]].flatMap(([label, list]) =>
      list ? [el('dt', { textContent: label }), el('dd', { textContent: list.join(', ') })] : [])),
  )

NEEDS.act = ['mondo']
ROUTES.act = (number = '1') => {
  const { atti } = ready.mondo
  page({
    title: 'Act',
    source: 'Act_' + number,
    tabs: Object.keys(atti).map((name) => ['act/' + name, 'Act ' + name, name === number]),
    placeholder: 'Cerca una zona, un boss o un mostro in tutti gli atti',
    show: (all) => showRows(all.length ? Object.values(atti).flat() : atti[number], all, 'zone', zone),
  })
}

NEEDS.waystones = ['mondo']
ROUTES.waystones = (kind = 'waystones') => {
  const items = data.oggetti.filter((item) => item.c === 'Waystones')
  const maps = ready.mondo.mappe
  page({
    title: 'Waystones',
    source: 'Waystones',
    tabs: [
      ['waystones/waystones', `Waystones (${items.length})`, kind === 'waystones'],
      ['waystones/mappe', `Mappe (${maps.length})`, kind === 'mappe'],
      ['modifiers/Waystones', 'Modificatori'],
      ['desecrated/Waystones', 'Desecrated'],
    ],
    placeholder: kind === 'mappe' ? 'Cerca una mappa, un boss o un mostro' : 'Cerca una Waystone',
    show: (all) => (kind === 'mappe' ? showRows(maps, all, 'mappe', zone) : showItems(items, all)),
  })
}

NEEDS.endgame = ['mondo']
ROUTES.endgame = () => {
  const links = [
    ['waystones/mappe', 'Mappe', `${ready.mondo.mappe.length} zone`, 'Waystone (Tier 1)'],
    ['waystones', 'Waystones', 'Oggetti e modificatori', 'Waystone (Tier 16)'],
    ['items/Tablet', 'Tablet', 'Per i nodi dell’atlante', 'Breach Tablet'],
    ['atlas-tree', 'Atlas Skill Tree', 'Albero dell’atlante', 'Overseer Tablet'],
    ['items/Relics', 'Relics', 'Trial of the Sekhemas', 'Urn Relic'],
    ['items/Omens', 'Omens', 'Dal Ritual', 'Omen of Refreshment'],
    ...['Fragments', 'Breach', 'Delirium', 'Ritual', 'Expedition', 'Abyssal Bones'].map((name) => ['crafting/' + encodeURIComponent(name), name, 'Oggetti', ready.mondo.crafting[name]?.[0]]),
  ]
  page({
    title: 'EndGame',
    source: 'EndGame',
    placeholder: 'Cerca una zona, un boss o un mostro',
    show(all) {
      showRows([...ready.mondo.finali, ...(all.length ? ready.mondo.mappe : [])], all, 'zone oltre alle mappe', zone)
      if (!all.length) $('#results').prepend(el('div', { className: 'tiles full' }, ...links.map(([href, name, note, art]) => tile(href, name, note, itemNamed(art)))))
    },
  })
}

NEEDS.quest = ['mondo', 'albero']
ROUTES.quest = (kind = 'ricompense') => {
  const { quest } = ready.mondo
  const rewards = ready.albero.nodi.filter((node) => node.q).map((node) => ({ node, search: textOf([node.n, node.s]) }))
  const acts = Object.keys(quest).sort()
  page({
    title: 'Quest',
    source: 'Quest',
    tabs: [
      ['quest/ricompense', `Bonus permanenti (${rewards.length})`, kind === 'ricompense'],
      ...acts.map((act) => ['quest/' + act, act.replace('Act', 'Act '), kind === act]),
    ],
    placeholder: 'Cerca un bonus o un oggetto di quest',
    show(all) {
      if (kind === 'ricompense') return showRows(rewards, all, 'bonus permanenti dalle quest. Quando ci sono più voci, se ne sceglie una.', ({ node }) => el('article', {}, nodeCard(node)))
      const list = Object.entries(quest[kind]).map(([name, [art, text]]) => ({ name, art, text, search: textOf([name, text]) }))
      showRows(list, all, 'oggetti di quest. I passaggi delle quest si leggono su PoE2DB.', ({ name, art, text }) =>
        el('article', { className: 'node' }, icon({ i: art }, 44), el('div', {}, el('h3', { textContent: name }), text && el('p', { textContent: text }))),
      )
    },
  })
}

ROUTES['reforging-bench'] = () =>
  page({
    title: 'Reforging Bench',
    source: 'Reforging_Bench',
    show() {
      say('')
      results('prose', el('p', { textContent: 'Le ricette del Reforging Bench non sono in nessuna delle fonti aperte da cui l’app prende i dati.' }), el('p', {}, 'Per ora si consultano sul sito: ', outside('Reforging_Bench', 'ricette su PoE2DB'), '.'))
    },
  })

// Tutti gli indirizzi vanno anche in LINKS, in main.rs e MainActivity.java, o l'app non li apre
const CREDITS = [
  ['Path of Exile 2', 'Nomi, testi, immagini e dati del gioco sono di Grinding Gear Games. PathOfTools è un progetto di appassionati, non affiliato né approvato da Grinding Gear Games.'],
  ['A Temple Solver', 'Il Temple Solver è di HonorCodes, con licenza MPL-2.0. Qui ha sopra le nostre correzioni, pubblicate con la stessa licenza.', 'https://github.com/HonorCodes/a-temple-solver'],
  ['RePoE', 'Oggetti, gemme, modificatori, keyword, aree, ascendancy, atlante e quasi tutte le icone. Licenza MIT.', 'https://github.com/repoe-fork/repoe-fork'],
  ['Path of Building', 'Unici, albero delle passive con le sue icone, mappe e Liquid Emotions. Licenza MIT.', 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2'],
  ['poe2-data', 'A quali equipaggiamenti si applicano Essence e Alloy: dati di gioco estratti da JASYTIONLINE.', 'https://github.com/JASYTIONLINE/poe2-data-1.0.0.5.3'],
  ['Sito di scambio ufficiale', 'L’elenco degli oggetti che esistono davvero nel gioco.', 'https://www.pathofexile.com/trade2'],
  ['PoE2DB', 'La struttura delle sezioni è ispirata al sito, che non è collegato a quest’app. I dati non vengono da lì.', 'https://poe2db.tw/us/'],
  ['Tauri', 'La finestra su Windows. Licenze MIT e Apache-2.0.', 'https://tauri.app/'],
  ['PathOfTools', 'Il codice di quest’app, con l’elenco completo di fonti e licenze.', 'https://github.com/OkanFeNwa/PathOfTools'],
]
ROUTES.crediti = () =>
  page({
    title: 'Crediti e fonti',
    show() {
      say('')
      results(
        'prose',
        ...CREDITS.map(([name, text, href]) =>
          section(name, el('p', { textContent: text }), href && el('p', {}, el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: href.replace('https://', '') }))),
        ),
      )
    },
  })
