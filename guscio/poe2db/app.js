// Ossatura del database: menu, indirizzi (#sezione/argomento), schede degli oggetti ed elenco dei modificatori.
const $ = (selector) => document.querySelector(selector)
const PAGE = 120
// Le statistiche per cui si ordinano e si filtrano gli oggetti: i primi tre nomi sono quelli delle proprietà in dati.json
const STATS = {
  armour: 'Armour', evasion: 'Evasion', shield: 'Energy Shield', level: 'Livello', str: 'Forza', dex: 'Destrezza', int: 'Intelligenza',
}
const NEED = {
  str: 'Forza', dex: 'Destrezza', int: 'Intelligenza', str_dex: 'Forza / Destrezza', str_int: 'Forza / Intelligenza',
  dex_int: 'Destrezza / Intelligenza', str_dex_int: 'Tutti e tre', none: 'Nessun attributo',
}
// Le categorie che non sono in elenco finiscono in "Altro"
const GROUPS = {
  'Armi a una mano': ['One Hand Maces', 'One Hand Swords', 'One Hand Axes', 'Daggers', 'Claws', 'Flails', 'Spears', 'Wands', 'Sceptres'],
  'Armi a due mani': ['Two Hand Maces', 'Two Hand Swords', 'Two Hand Axes', 'Quarterstaves', 'Bows', 'Crossbows', 'Staves', 'Traps',
    'Talismans'],
  Armature: ['Helmets', 'Body Armours', 'Gloves', 'Boots', 'Bucklers', 'Targes', 'Crest Shields', 'Tower Shields', 'Foci', 'Quivers'],
  Accessori: ['Amulets', 'Rings', 'Belts', 'Jewels', 'Charms', 'Life Flasks', 'Mana Flasks'],
  Gemme: ['Skill Gems', 'Support Gems'],
}
// Le voci del menu, come su PoE2DB ma con Modifiers accanto a Item: indirizzo, nome, oggetto da cui prendere l'icona, pagina su PoE2DB
const MENU = {
  Item: [
    ['items', 'Items', 'Dualstring Bow', 'Items'],
    ['unique', 'Unique', 'Headhunter', 'Unique_item'],
    ['reforging-bench', 'Reforging Bench', 'Orb of Chance', 'Reforging_Bench'],
  ],
  Modifiers: [
    ['modifiers', 'Modifiers', 'Exalted Orb', 'Modifiers'],
    ['keywords', 'Keywords', 'Scroll of Wisdom', 'Keywords'],
    ['desecrated', 'Desecrated Modifiers', 'Preserved Rib', 'Desecrated_Modifiers'],
    ['crafting', 'Crafting', 'Chaos Orb', 'Crafting'],
    ['liquid-emotions', 'Liquid Emotions', 'Diluted Liquid Ire', 'Liquid_Emotions'],
  ],
  Gem: [
    ['gem', 'Gem', 'Fireball', 'Gem'],
    ['skill-gems', 'Skill Gems', 'Boneshatter', 'Skill_Gems'],
    ['support-gems', 'Support Gems', 'Controlled Destruction', 'Support_Gems'],
    ['spirit-gems', 'Spirit Gems', 'Herald of Ice', 'Spirit_Gems'],
    ['lineage-supports', 'Lineage Supports', "Amanamu's Tithe", 'Lineage_Supports'],
  ],
  Quest: [
    ['quest', 'Quest', 'Simulacrum', 'Quest'],
    ['ascendancy', 'Ascendancy Classes', 'Djinn Barya', 'Ascendancy_class'],
    ['passive-tree', 'Passive Skill Tree', 'Emerald', 'passive-skill-tree/'],
    ['act', 'Act', 'Orb of Transmutation', 'Act'],
    ['waystones', 'Waystones', 'Waystone (Tier 1)', 'Waystones'],
    ['endgame', 'EndGame', 'Breach Tablet', 'EndGame'],
    ['atlas-tree', 'Atlas Skill Tree', 'Overseer Tablet', 'atlas-skill-tree/'],
  ],
}
const ROUTES = {}
// I file che servono a una sezione, oltre a dati.json: si caricano alla prima apertura
const NEEDS = {}
const files = {}
const ready = {}
let data
let itemNamed
let draw = () => {}
let shown = PAGE

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter((child) => child || child === 0))
  return node
}
const load = (name) =>
  (files[name] ??= fetch(name + '.json')
    .then((answer) => answer.json())
    .then((content) => (ready[name] = content)))
const words = () => $('#search').value.toLowerCase().split(/\s+/).filter(Boolean)
const matches = (text, all) => all.every((word) => text.includes(word))
const textOf = (value) => JSON.stringify(value).toLowerCase()
const icon = (item, size) =>
  item?.i ? el('img', { src: `icone/${item.i}.webp`, alt: '', width: size, height: size, loading: 'lazy' }) : el('span')
const outside = (page, text) =>
  el('a', { href: 'https://poe2db.tw/us/' + page, target: '_blank', rel: 'noopener noreferrer', textContent: text })
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className })

function select(label, options, onchange, className = '') {
  const node = el('select', { ariaLabel: label, className }, ...options)
  node.addEventListener('change', () => onchange(node.value))
  return node
}

// "[Chiave|testo]" diventa un pulsante che spiega la parola, come i rimandi di PoE2DB
function rich(text) {
  const known = ready.keyword ?? {}
  return text.split(/(\[[^[\]]+\])/).map((part) => {
    if (!/^\[.+\]$/.test(part)) return part
    const [key, label = key] = part.slice(1, -1).split('|')
    return known[key] ? button(label, () => openWord(key), 'word') : label
  })
}
const plain = (text) => text.replace(/\[(?:[^[\]|]*\|)?([^[\]|]*)\]/g, '$1')

const closer = (dialog) => Object.assign(button('×', () => dialog.close(), 'close'), { ariaLabel: 'Chiudi' })

function openWord(key) {
  const [term, text] = ready.keyword[key]
  $('#word').replaceChildren(
    el('h2', { id: 'word-name', textContent: term }),
    closer($('#word')),
    el('div', { className: 'body prose' }, ...text.split(/\n+/).map((row) => el('p', {}, ...rich(row)))),
  )
  if (!$('#word').open) $('#word').showModal()
  $('#word').scrollTop = 0
}

// Intestazione comune a tutte le pagine. "show" ridisegna i risultati a ogni ricerca o filtro
function page({ title, parent, source, tabs = [], filters = [], refine = [], placeholder = 'Cerca in questa pagina', show }) {
  document.title = title + ' · PoE2DB'
  $('#title').replaceChildren(
    el('h1', {}, parent && el('a', { href: '#' + parent[0], textContent: parent[1] }), title),
    source ? outside(source, 'Apri su PoE2DB') : '',
  )
  $('#tabs').replaceChildren(
    ...tabs.map(([href, text, current]) => {
      const link = el('a', { href: '#' + href, textContent: text })
      if (current) link.setAttribute('aria-current', 'page')
      return link
    }),
  )
  $('#filters').replaceChildren(...filters)
  $('#refine').replaceChildren(...refine)
  $('#search').value = ''
  $('#search').placeholder = placeholder
  $('#more').hidden = true
  $('#results').className = ''
  document.body.classList.remove('tree')
  draw = show
  refresh()
  enter($('main'))
}
function refresh() {
  hideTip()
  shown = PAGE
  draw(words())
}
// Entrata breve quando cambia il contenuto, non a ogni lettera della ricerca
const enter = (node) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  node.animate({ opacity: [0, 1], translate: ['0 8px', '0 0'] }, { duration: 220, easing: 'cubic-bezier(.22, 1, .36, 1)' })
const say = (text) => ($('#count').textContent = text)
const results = (className, ...nodes) => {
  $('#results').className = className
  $('#results').replaceChildren(...nodes)
}
const section = (title, ...nodes) => el('section', {}, el('h2', {}, title), ...nodes)

const isGear = (item) => item.r === 'normal' || item.r === 'unique'
const defences = (item) =>
  isGear(item) && ['armour', 'evasion', 'shield'].filter((key) => item.v[key]).map((key) => `${STATS[key]} ${item.v[key]}`).join(' · ')
const needs = (item) =>
  isGear(item) &&
  Object.entries({ level: 'Liv.', str: 'For', dex: 'Des', int: 'Int' })
    .filter(([key]) => item.v[key])
    .map(([key, name]) => (key === 'level' ? `${name} ${item.v[key]}` : `${item.v[key]} ${name}`))
    .join(' · ')

const itemButton = (item, note = item.b ?? item.c) =>
  el(
    'button',
    { type: 'button', onclick: () => openItem(item) },
    icon(item, 48),
    el(
      'span',
      {},
      el('strong', { className: item.r, textContent: item.n }),
      el('small', { textContent: note }),
      defences(item) && el('small', { className: 'defences', textContent: defences(item) }),
      needs(item) && el('small', { textContent: needs(item) }),
      item.twin && item.x && el('small', { className: 'defences', textContent: item.x.join('\n') }),
    ),
  )
const itemGrid = (items, note) => el('div', { className: 'items' }, ...items.map((item) => itemButton(item, note?.(item))))
const tile = (href, text, note, item) =>
  el('a', { href: '#' + href }, icon(item, 40), el('span', {}, el('strong', { textContent: text }), note && el('small', { textContent: note })))

function showItems(items, all, sorted) {
  const found = items.filter((item) => matches(item.search, all))
  // Chi ha le parole nel nome viene prima di chi le ha solo nelle statistiche
  if (all.length && !sorted) found.sort((a, b) => matches(b.name, all) - matches(a.name, all))
  say(found.length ? `${found.length} oggetti` : 'Nessun oggetto trovato. Prova con meno parole, in inglese, o cambia filtro.')
  $('#more').hidden = found.length <= shown
  results('', itemGrid(found.slice(0, shown)))
}

function openItem(item) {
  const block = (rows, className) => (rows?.length ? [el('hr'), ...rows.map((text) => el('p', { className, textContent: text }))] : [])
  const [level, ...attributes] = item.q ?? [0]
  const need = [level && `livello ${level}`, ...['For', 'Des', 'Int'].map((name, n) => attributes[n] && `${attributes[n]} ${name}`)]
  const actions = el('div', { className: 'actions' })
  // L'unico usa i modificatori fissi: quelli possibili hanno senso solo sulla base
  if (item.k !== undefined)
    actions.append(
      button('Modificatori possibili', () => {
        $('#item').close()
        location.hash = `modifiers/${encodeURIComponent(data.equip[item.k].c)}/${item.k}`
      }),
    )
  const name = item.n.replace(/ \(.*\)$/, '').replace(/['’,:]/g, '').replace(/ /g, '_')
  actions.append(outside(encodeURIComponent(name), 'Apri su PoE2DB'))
  const missing = item.r === 'unique' && !item.m && !item.x
  const details = el('div', { className: 'gem-details' })
  $('#item').className = item.r
  $('#item').replaceChildren(
    el('h2', { id: 'item-name' }, item.n, item.b && el('small', { textContent: item.b })),
    closer($('#item')),
    el(
      'div',
      { className: 'body' },
      icon(item, 96),
      el('p', { className: 'use', textContent: item.c }),
      el('dl', {}, ...(item.p ?? []).map(([name, value]) => el('div', {}, el('dt', { textContent: name + ': ' }), el('dd', { textContent: value })))),
      ...block(need.some(Boolean) && ['Richiede ' + need.filter(Boolean).join(', ')]),
      ...block(item.x, 'mod'),
      ...(item.r === 'gem' ? [details] : block(item.m, 'mod')),
      ...block(item.u && [item.u], 'use'),
      ...block(missing && ['Le statistiche di questo unico non sono nel database: aprilo su PoE2DB.']),
      actions,
    ),
  )
  if (item.r === 'gem') fillGem(details, item)
  if (!$('#item').open) $('#item').showModal()
  $('#item').scrollTop = 0
}

// Pulsanti di cui uno solo è attivo
const chips = (label, entries, current, pick) => {
  const nodes = entries.map(([value, text, art]) => {
    const node = button(text, () => {
      pick(value)
      document.querySelector(`#refine [aria-label="${label}"] [aria-pressed="true"]`)?.focus({ preventScroll: true })
    })
    if (art) node.prepend(icon({ i: art }, 24))
    node.setAttribute('aria-pressed', value === current)
    return node
  })
  const row = el('div', { className: 'chips', role: 'group', ariaLabel: label }, ...nodes)
  // Sul telefono la fila scorre: una volta in pagina, quello attivo deve restare in vista
  queueMicrotask(() => {
    const active = nodes[entries.findIndex(([value]) => value === current)]
    if (active) row.scrollLeft += active.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - active.offsetWidth) / 2
  })
  return row
}

// L'essence, la runa o l'altro oggetto da cui viene il modificatore; i nomi degli altri modificatori possono coincidere con una gemma
const sourceIcon = (name) => {
  const item = itemNamed(name)
  return item?.r === 'currency' && item.i && icon(item, 22)
}

// Il catalyst di ogni etichetta, letto dal suo testo. Esistono solo per anelli, amuleti e gioielli
function catalystsFor(category) {
  const found = {}
  for (const item of data.oggetti) {
    const [, kinds, targets] = (item.n.endsWith(' Catalyst') && item.m?.[0].match(/enhances (.+) modifiers on an? (.+)/)) || []
    if (!kinds || !targets.split(' or ').includes(category.toLowerCase().replace(/s$/, ''))) continue
    const tags = kinds.toLowerCase().split(/, | and /).map((kind) => kind.replace(' ', '_'))
    // Nel gioco armour, evasion ed energy shield stanno sotto l'etichetta "defences"
    for (const tag of tags.includes('armour') ? ['defences', ...tags] : tags) found[tag] = item
  }
  return found
}

const tip = el('div', { id: 'tip', role: 'tooltip', hidden: true })
document.body.append(tip)
const hideTip = () => (tip.hidden = true)
function showTip(node, title, lines, item) {
  tip.replaceChildren(item ? icon(item, 40) : '', el('div', {}, el('strong', { className: item ? 'currency' : '', textContent: title }), ...lines.map((text) => el('p', { textContent: text }))))
  tip.hidden = false
  const at = node.getBoundingClientRect()
  tip.style.left = Math.max(8, Math.min(at.left, document.documentElement.clientWidth - tip.offsetWidth - 8)) + 'px'
  tip.style.top = (at.bottom + 8 + tip.offsetHeight > innerHeight ? at.top - tip.offsetHeight - 8 : at.bottom + 8) + 'px'
}
addEventListener('scroll', hideTip, { passive: true })
addEventListener('keydown', (event) => event.key === 'Escape' && hideTip())

// Ogni etichetta spiega il suo catalyst al passaggio del mouse o al tocco; l'icona c'è solo dove il catalyst si può usare
function tagCapsule(tag, item, usable, category, art) {
  const name = tag.replace('_mod', '').replace('_', ' ')
  const show = () =>
    item
      ? showTip(node, item.n, usable ? item.m : [item.m[0], `Non si può usare su ${category}.`], item)
      : showTip(node, name, [tag.endsWith('_mod') ? 'Modificatore Desecrated di questo Abyssal Lich.' : 'Nessun catalyst potenzia questa etichetta.'])
  // Dopo un tocco il browser può simulare l'uscita del mouse: resta finché l'etichetta è attiva
  const leave = () => node !== document.activeElement && hideTip()
  const node = el('button', { className: 'tag ' + tag, textContent: name, type: 'button', onmouseenter: show, onfocus: show, onclick: show, onmouseleave: leave, onblur: hideTip }, art && icon(item, 20))
  // Col tasto Tab ci si ferma solo sulle etichette con l'icona
  if (!art) node.tabIndex = -1
  node.setAttribute('aria-describedby', 'tip')
  return node
}

const modRow = ({ r: tiers, g = '' }, catalysts, known, category) => {
  const count = tiers.length === 1 ? `livello ${tiers[0][0]}` : `${tiers.length} tier · livello ${tiers[0][0]}`
  const names = g.split(' ').filter(Boolean)
  // Un catalyst vale per più etichette della stessa riga: l'icona si vede solo sulla prima
  const first = (tag, n) => catalysts[tag] && names.findIndex((other) => catalysts[other] === catalysts[tag]) === n
  const tags = names.map((tag, n) => tagCapsule(tag, catalysts[tag] ?? known[tag], !!catalysts[tag], category, first(tag, n)))
  return el(
    'details',
    {},
    el('summary', {}, el('b', {}, sourceIcon(tiers[0][1]), tiers[0][2], tags.length > 0 && el('small', {}, ...tags)), el('span', { textContent: count })),
    table(['Tier', 'Livello', 'Nome', 'Valori'], tiers.map(([level, name, text], n) => ['T' + (n + 1), level, el('span', {}, sourceIcon(name), name), text])),
  )
}

// Le sezioni di PoE2DB, una per tipo di modificatore: prefissi sempre a sinistra e suffissi sempre a destra, anche se mancano gli altri
const affixes = (title, groups = [], row) =>
  el('div', { className: groups.length ? '' : 'empty' }, el('h3', { textContent: `${title} (${groups.length})` }), ...groups.map(row))

function showMods(pool, all, only, pick, bases) {
  const types = {}
  const catalysts = catalystsFor(pool.c)
  const known = catalystsFor('Rings')
  const row = (group) => modRow(group, catalysts, known, pool.c)
  let total = 0
  for (const [title, kind, ids] of pool.s) {
    const groups = groupsOf(ids).filter((group) => matches(group.search, all))
    // Il tipo scelto resta visibile anche se la ricerca lo svuota
    if (!groups.length && title !== only) continue
    const type = (types[title] ??= { count: 0 })
    type.count += groups.length
    if (!only || only === title) total += groups.length
    if (groups.length) type[kind] = groups
  }
  const entries = Object.entries(types)
  $('#refine').replaceChildren(
    ...bases,
    chips('Tipo di modificatore', [['', 'Tutti'], ...entries.map(([title, { count }]) => [title, `${title} (${count})`, data.tipi[title]])], only, pick),
  )
  say(
    total
      ? `${total} modificatori. Si vede il tier migliore: tocca una riga per vederli tutti.`
      : only
        ? `Nessun modificatore trovato in ${only}. Prova con “Tutti”.`
        : 'Nessun modificatore trovato per questo equipaggiamento. Prova con meno parole, in inglese.',
  )
  results(
    'mods',
    ...entries
      .filter(([title, type]) => (!only || only === title) && type.count)
      .map(([title, type]) =>
        section(
          el('span', {}, data.tipi[title] && icon({ i: data.tipi[title] }, 32), title),
          el(
            'div',
            { className: 'columns' },
            ...(type[''] ? [el('div', { className: 'wide-type' }, ...type[''].map(row))] : [affixes('Prefissi', type.prefix, row), affixes('Suffissi', type.suffix, row)]),
          ),
        ),
      ),
  )
}

const table = (heads, rows) =>
  el(
    'table',
    {},
    el('tr', {}, ...heads.map((name) => el('th', { scope: 'col', textContent: name }))),
    ...rows.map((row) => el('tr', {}, ...row.map((value) => (value instanceof Node ? el('td', {}, value) : el('td', { textContent: value }))))),
  )

// Le categorie presenti, divise per gruppo
function grouped(entries) {
  const names = new Set(entries.map((entry) => entry.c))
  const known = Object.entries(GROUPS).map(([title, all]) => [title, all.filter((name) => names.delete(name))])
  return [...known, ['Altro', [...names].sort()]].filter(([, list]) => list.length)
}
function categorySelect(route, entries, current) {
  const groups = grouped(entries).map(([title, list]) =>
    el('optgroup', { label: title }, el('legend', { textContent: title }), ...list.map((name) => new Option(name, name, false, name === current))),
  )
  const first = new Option('Tutte le categorie', '', false, !current)
  return select('Categoria', [first, ...groups], (name) => (location.hash = route + (name && '/' + encodeURIComponent(name))), 'grouped')
}
const categoryTiles = (route, entries, note) =>
  results(
    'index',
    ...grouped(entries).map(([title, list]) =>
      section(
        title,
        el(
          'div',
          { className: 'tiles' },
          ...list.map((name) =>
            tile(`${route}/${encodeURIComponent(name)}`, name, note(name), data.oggetti.find((item) => item.c === name && item.i && item.r !== 'unique')),
          ),
        ),
      ),
    ),
  )
const pageTabs = (category, current) => {
  const path = encodeURIComponent(category)
  return [
    data.oggetti.some((item) => item.c === category) && ['items/' + path, 'Oggetti', current === 'items'],
    data.equip.some((pool) => pool.c === category) && ['modifiers/' + path, 'Modificatori', current === 'modifiers'],
  ].filter(Boolean)
}

ROUTES[''] = () => {
  page({
    title: 'Path of Exile 2',
    placeholder: 'Cerca un oggetto o una gemma, es. critical',
    show(all) {
      if (all.length) return showItems(data.oggetti, all)
      say('Scegli una sezione, oppure cerca un oggetto per nome o statistica.')
      $('#more').hidden = true
      results(
        'index home',
        ...Object.entries(MENU).map(([title, entries]) =>
          section(title, el('div', { className: 'tiles' }, ...entries.map(([href, name, art]) => tile(href, name, '', itemNamed(art))))),
        ),
      )
    },
  })
}

// Restano cambiando categoria; attributi e valori minimi invece ripartono da zero
const view = { uniques: '', runes: '', sort: '', up: false }
const hideSelect = (label, key, name) =>
  select(
    label,
    Object.entries({ '': 'Mostra ' + name, only: 'Solo ' + name, hide: 'Nascondi ' + name }).map(([value, text]) => new Option(text, value, false, value === view[key])),
    (value) => {
      view[key] = value
      refresh()
    },
  )
const passes = (choice, yes) => !choice || yes === (choice === 'only')

// Attributi richiesti, ordine e valori minimi e massimi. "apply" filtra e ordina, "active" dice se c'è qualcosa di scelto
function itemRefine(mine) {
  let need = ''
  const limits = {}
  const stats = Object.keys(STATS).filter((key) => mine.some((item) => isGear(item) && item.v[key]))
  if (!stats.length) return { nodes: [], apply: (items) => items, active: () => false }
  const byNeed = el('div')
  const direction = button('', () => {
    view.up = !view.up
    refresh()
  })
  const sorting = select(
    'Ordina per',
    [new Option('Ordina per nome', ''), ...stats.map((key) => new Option('Ordina per ' + STATS[key], key, false, key === view.sort))],
    (value) => {
      view.sort = value
      view.up = false
      refresh()
    },
  )
  const summary = el('summary')
  const inputs = []
  const limit = (key, side, text) => {
    const input = el('input', { type: 'number', min: 0, inputMode: 'numeric', placeholder: text, ariaLabel: `${STATS[key]}, ${text === 'min' ? 'minimo' : 'massimo'}` })
    input.addEventListener('input', () => {
      limits[key + side] = input.value
      refresh()
    })
    inputs.push(input)
    return input
  }
  const panel = el(
    'details',
    { className: 'limits' },
    summary,
    el(
      'div',
      {},
      ...stats.map((key) => el('fieldset', {}, el('legend', { textContent: STATS[key] }), limit(key, 'Min', 'min'), limit(key, 'Max', 'max'))),
      button('Azzera', () => {
        for (const key in limits) delete limits[key]
        for (const input of inputs) input.value = ''
        refresh()
      }),
    ),
  )
  const used = () => Object.values(limits).filter((value) => value !== '').length
  const sort = () => (stats.includes(view.sort) ? view.sort : '')
  return {
    nodes: [byNeed, el('div', { className: 'sorting' }, sorting, direction, panel)],
    active: () => !!(need || used() || sort()),
    sorted: () => !!sort(),
    apply(items) {
      summary.textContent = 'Filtra per valore' + (used() ? ` (${used()})` : '')
      direction.hidden = !sort()
      direction.textContent = view.up ? 'Crescente ↑' : 'Decrescente ↓'
      let found = items.filter((item) =>
        stats.every((key) => {
          const [low, high] = [limits[key + 'Min'], limits[key + 'Max']]
          return (!low || item.v[key] >= Number(low)) && (!high || item.v[key] <= Number(high))
        }),
      )
      const count = {}
      for (const item of found) if (isGear(item)) count[item.need] = (count[item.need] ?? 0) + 1
      // La scelta attuale resta visibile anche se gli altri filtri la svuotano
      const kinds = Object.keys(NEED).filter((key) => count[key] || key === need)
      byNeed.replaceChildren(
        kinds.length > 1 || need
          ? chips('Attributi richiesti', [['', 'Tutti'], ...kinds.map((key) => [key, `${NEED[key]} (${count[key] ?? 0})`])], need, (value) => {
              need = value
              refresh()
            })
          : '',
      )
      if (need) found = found.filter((item) => isGear(item) && item.need === need)
      const key = sort()
      if (!key) return found
      // Chi non ha la statistica va in fondo in entrambi i versi
      return found.sort((a, b) => !a.v[key] - !b.v[key] || (view.up ? a.v[key] - b.v[key] : b.v[key] - a.v[key]))
    },
  }
}

ROUTES.items = (category) => {
  const mine = category ? data.oggetti.filter((item) => item.c === category) : data.oggetti
  const refine = itemRefine(mine)
  page({
    title: category ?? 'Items',
    parent: category && ['items', 'Items'],
    source: category ? category.replace(/ /g, '_') : 'Items',
    tabs: category ? pageTabs(category, 'items') : [],
    placeholder: 'Cerca per nome o statistica, es. critical',
    filters: [categorySelect('items', data.oggetti, category), hideSelect('Unici', 'uniques', 'unici'), hideSelect('Runeforged', 'runes', 'runeforged')],
    refine: refine.nodes,
    show(all) {
      const kept = mine.filter((item) => passes(view.uniques, item.r === 'unique') && passes(view.runes, item.rune))
      const found = refine.apply(kept)
      if (category || all.length || refine.active()) return showItems(found, all, refine.sorted?.())
      say(`${kept.length} oggetti. Scegli una categoria o cerca tra tutti.`)
      $('#more').hidden = true
      categoryTiles('items', kept, (name) => `${kept.filter((item) => item.c === name).length} oggetti`)
    },
  })
}

ROUTES.unique = (kind = 'weapon') => {
  const kinds = {
    weapon: ['Armi', [...GROUPS['Armi a una mano'], ...GROUPS['Armi a due mani']]],
    armour: ['Armature', GROUPS.Armature],
    other: ['Altri', null],
  }
  const named = [...kinds.weapon[1], ...kinds.armour[1]]
  const group = (item) => (kinds.weapon[1].includes(item.c) ? 'weapon' : named.includes(item.c) ? 'armour' : 'other')
  const all = data.oggetti.filter((item) => item.r === 'unique')
  const mine = all.filter((item) => group(item) === kind)
  const refine = itemRefine(mine)
  page({
    title: 'Unique',
    source: 'Unique_item',
    tabs: Object.entries(kinds).map(([id, [text]]) => [`unique/${id}`, `${text} (${all.filter((item) => group(item) === id).length})`, id === kind]),
    placeholder: 'Cerca un unico per nome o statistica',
    // La ricerca guarda tutti gli unici, qualunque scheda sia aperta
    refine: refine.nodes,
    show: (typed) => showItems(refine.apply(typed.length ? all : mine), typed, refine.sorted?.()),
  })
}

const groupsOf = (ids) => ids.map((id) => (typeof id === 'number' ? data.gruppi[id] : id))
const searchable = (group) => [group.g?.replaceAll('_', ' '), ...group.r.flat()].join('\n').toLowerCase()

// Tutti i modificatori di una tipologia, come su PoE2DB: le basi diverse messe insieme, con i tier dello stesso modificatore in una riga sola
function wholeType(pools) {
  if (pools.length === 1) return pools[0]
  const sections = new Map()
  for (const pool of pools)
    for (const [title, kind, ids] of pool.s) {
      const rows = sections.get(title + '|' + kind) ?? new Map()
      sections.set(title + '|' + kind, rows)
      for (const group of groupsOf(ids)) {
        // Come tier_title in genera-poe2db.py
        const name = group.r[0][2].replace(/\(?-?\d+(?:\.\d+)?(?:-+\d+(?:\.\d+)?\))?/g, '#')
        const same = rows.get(name)
        if (!same) rows.set(name, group)
        else if (same !== group) {
          const tiers = new Map([...same.r, ...group.r].map((tier) => [JSON.stringify(tier), tier]))
          const merged = { ...same, r: [...tiers.values()].sort((a, b) => b[0] - a[0]) }
          rows.set(name, { ...merged, search: searchable(merged) })
        }
      }
    }
  const best = pools.reduce((a, b) => (b.v > a.v ? b : a))
  return { ...best, id: '', l: '', s: [...sections].map(([key, rows]) => [...key.split('|'), [...rows.values()]]) }
}

// Resta passando da un attributo all'altro dello stesso equipaggiamento
let modType = {}

ROUTES.modifiers = (category, index) => {
  const pools = data.equip.map((pool, id) => ({ ...pool, id }))
  const mine = pools.filter((pool) => pool.c === category)
  const pool = mine.find((pool) => String(pool.id) === index) ?? (mine.length ? wholeType(mine) : undefined)
  if (pool && (modType.category !== category || !pool.s.some(([title]) => title === modType.title))) modType = { category, title: '' }
  const link = (pool) => `modifiers/${encodeURIComponent(pool.c)}` + (pool.id === '' ? '' : '/' + pool.id)
  // Le armature e i gioielli cambiano modificatori con l'attributo richiesto: ognuno ha il suo riquadro, come su PoE2DB
  const split = (name) => /^(Helmets|Body Armours|Gloves|Boots|Jewels)$/.test(name)
  const count = (pool) => `${pool.s.reduce((sum, [, , ids]) => sum + ids.length, 0)} modificatori`
  page({
    title: category ?? 'Modifiers',
    parent: category && ['modifiers', 'Modifiers'],
    source: category ? category.replace(/ /g, '_') + '#ModifiersCalc' : 'Modifiers',
    tabs: category ? pageTabs(category, 'modifiers') : [],
    placeholder: category ? 'Cerca un modificatore, es. life' : 'Cerca un equipaggiamento',
    filters: [categorySelect('modifiers', data.equip, category)],
    show(all) {
      if (pool) {
        const pick = (title) => {
          modType.title = title
          refresh()
          enter($('#results'))
        }
        const bases = mine.length > 1 ? [chips('Attributi o base', [['', 'Tutti'], ...mine.map((entry) => [entry.id, entry.l])], pool.id, (id) => (location.hash = link({ c: category, id })))] : []
        return showMods(pool, all, modType.title, pick, bases)
      }
      const found = pools.filter((entry) => matches(`${entry.c} ${entry.l}`.toLowerCase(), all))
      say(found.length ? 'Scegli un equipaggiamento per vedere i modificatori che può avere.' : 'Nessun equipaggiamento con questo nome.')
      results(
        'index',
        ...grouped(found).flatMap(([title, names]) => [
          names.some((name) => !split(name)) &&
            section(
              title,
              el(
                'div',
                { className: 'tiles' },
                ...names
                  .filter((name) => !split(name))
                  .map((name) => {
                    const whole = wholeType(pools.filter((entry) => entry.c === name))
                    return tile(`modifiers/${encodeURIComponent(name)}`, name, count(whole), whole)
                  }),
              ),
            ),
          ...names.filter(split).map((name) =>
            section(name, el('div', { className: 'tiles' }, ...found.filter((entry) => entry.c === name).map((entry) => tile(link(entry), entry.l, count(entry), entry)))),
          ),
        ]).filter(Boolean),
      )
    },
  })
}

function buildMenu() {
  for (const [title, entries] of Object.entries(MENU))
    $('#menu').append(
      el(
        'details',
        { name: 'menu' },
        el('summary', { textContent: title }),
        el('div', { className: 'panel' }, ...entries.map(([href, name, art]) => el('a', { href: '#' + href }, icon(itemNamed(art), 28), name))),
      ),
    )
  const close = () => document.querySelectorAll('#menu [open]').forEach((menu) => (menu.open = false))
  addEventListener('click', (event) => (event.target.closest('#menu summary') ? null : close()))
  addEventListener('keydown', (event) => event.key === 'Escape' && close())
}

async function navigate() {
  const [route, ...rest] = location.hash.slice(1).split('/').map(decodeURIComponent)
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  for (const link of document.querySelectorAll('#menu a')) {
    if (link.hash.slice(1) === route) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  for (const menu of document.querySelectorAll('#menu details')) menu.classList.toggle('current', !!menu.querySelector('[aria-current]'))
  const wanted = location.hash
  try {
    await Promise.all((NEEDS[route] ?? []).map(load))
    // Nel frattempo si può aver aperto un'altra pagina
    if (wanted !== location.hash) return
    ;(ROUTES[route] ?? ROUTES[''])(...rest.filter(Boolean))
    scrollTo(0, 0)
  } catch (error) {
    say('Questa sezione non si è caricata: riavvia l’app. ' + error)
    throw error
  }
}

// Il tasto Indietro di Android: chiude la scheda aperta o torna alla pagina prima. Falso se non c'è altro da fare
window.goBack = () => {
  const dialog = [...document.querySelectorAll('dialog[open]')].pop()
  if (dialog) dialog.close()
  else if (location.hash.length > 1) history.back()
  else return false
  return true
}

async function start() {
  data = await load('dati')
  const byName = new Map(data.oggetti.map((item) => [item.n, item]))
  itemNamed = (name) => byName.get(name)
  for (const item of data.oggetti) {
    const property = (label) => Number(item.p?.find(([name]) => name === label)?.[1].split('-').pop() ?? 0)
    const [level = 0, str = 0, dex = 0, int = 0] = item.q ?? []
    item.v = { armour: property('Armour'), evasion: property('Evasion'), shield: property('Energy Shield'), level, str, dex, int }
    item.need = ['str', 'dex', 'int'].filter((key) => item.v[key]).join('_') || 'none'
    // Anche gli unici fatti su una base runeforged. Runemastered è la stessa lavorazione, sugli unici
    item.rune = /^Rune(forged|mastered) /.test(item.n) || /^Rune(forged|mastered) /.test(item.b)
    item.name = item.n.toLowerCase()
    // Basi diverse con lo stesso nome: in elenco si distinguono dall'implicito
    if (item.r === 'normal' && byName.get(item.n) !== item) item.twin = byName.get(item.n).twin = true
    item.search = [item.n, item.b, item.c, ...(item.x ?? []), ...(item.m ?? [])].join('\n').toLowerCase()
  }
  for (const group of data.gruppi) group.search = searchable(group)
  $('#version').textContent = 'Versione del gioco: ' + data.versione
  buildMenu()
  $('#search').addEventListener('input', refresh)
  $('#more').addEventListener('click', () => {
    shown += PAGE
    draw(words())
  })
  // Un clic fuori dalla scheda la chiude
  for (const dialog of document.querySelectorAll('dialog'))
    dialog.addEventListener('click', (event) => event.target === dialog && dialog.close())
  addEventListener('hashchange', navigate)
  await navigate()
}
addEventListener('DOMContentLoaded', () => start().catch((error) => say('Il database non si è caricato: riavvia l’app. ' + error)))
