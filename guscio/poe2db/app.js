// Ossatura del database: menu, indirizzi (#sezione/argomento), schede degli oggetti ed elenco dei modificatori.
const $ = (selector) => document.querySelector(selector)
const PAGE = 120
const MODS = {
  prefix: 'Prefissi',
  suffix: 'Suffissi',
  d_prefix: 'Prefissi dissacrati (Desecrated)',
  d_suffix: 'Suffissi dissacrati (Desecrated)',
  corrupted: 'Corruzione',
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
// Le voci del menu, nell'ordine di PoE2DB: indirizzo, nome, oggetto da cui prendere l'icona, pagina su PoE2DB
const MENU = {
  Item: [
    ['items', 'Items', 'Dualstring Bow', 'Items'],
    ['unique', 'Unique', 'Headhunter', 'Unique_item'],
    ['reforging-bench', 'Reforging Bench', 'Orb of Chance', 'Reforging_Bench'],
  ],
  Gem: [
    ['gem', 'Gem', 'Fireball', 'Gem'],
    ['skill-gems', 'Skill Gems', 'Boneshatter', 'Skill_Gems'],
    ['support-gems', 'Support Gems', 'Controlled Destruction', 'Support_Gems'],
    ['spirit-gems', 'Spirit Gems', 'Herald of Ice', 'Spirit_Gems'],
    ['lineage-supports', 'Lineage Supports', "Amanamu's Tithe", 'Lineage_Supports'],
  ],
  Modifiers: [
    ['modifiers', 'Modifiers', 'Exalted Orb', 'Modifiers'],
    ['keywords', 'Keywords', 'Scroll of Wisdom', 'Keywords'],
    ['desecrated', 'Desecrated Modifiers', 'Preserved Rib', 'Desecrated_Modifiers'],
    ['crafting', 'Crafting', 'Chaos Orb', 'Crafting'],
    ['liquid-emotions', 'Liquid Emotions', 'Diluted Liquid Ire', 'Liquid_Emotions'],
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
function page({ title, parent, source, tabs = [], filters = [], placeholder = 'Cerca in questa pagina', show }) {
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
  $('#search').value = ''
  $('#search').placeholder = placeholder
  $('#more').hidden = true
  $('#results').className = ''
  document.body.classList.remove('tree')
  draw = show
  refresh()
}
function refresh() {
  shown = PAGE
  draw(words())
}
const say = (text) => ($('#count').textContent = text)
const results = (className, ...nodes) => {
  $('#results').className = className
  $('#results').replaceChildren(...nodes)
}
const section = (title, ...nodes) => el('section', {}, el('h2', { textContent: title }), ...nodes)

const itemButton = (item, note = item.b ?? item.c) =>
  el(
    'button',
    { type: 'button', onclick: () => openItem(item) },
    icon(item, 48),
    el('span', {}, el('strong', { className: item.r, textContent: item.n }), el('small', { textContent: note })),
  )
const itemGrid = (items, note) => el('div', { className: 'items' }, ...items.map((item) => itemButton(item, note?.(item))))
const tile = (href, text, note, item) =>
  el('a', { href: '#' + href }, icon(item, 40), el('span', {}, el('strong', { textContent: text }), note && el('small', { textContent: note })))

function showItems(items, all) {
  const found = items.filter((item) => matches(item.search, all))
  // Chi ha le parole nel nome viene prima di chi le ha solo nelle statistiche
  if (all.length) found.sort((a, b) => matches(b.name, all) - matches(a.name, all))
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

function showMods(pool, all) {
  let total = 0
  const sections = Object.entries(MODS).flatMap(([key, title]) => {
    const groups = pool[key].map((id) => data.gruppi[id]).filter((group) => matches(group.search, all))
    total += groups.length
    if (!groups.length) return []
    return section(
      title,
      ...groups.map(({ r: tiers }) => {
        const count = tiers.length === 1 ? 'livello ' + tiers[0][0] : tiers.length + ' tier'
        return el(
          'details',
          {},
          el('summary', {}, tiers[0][2], el('span', { textContent: count })),
          table(['Tier', 'Livello', 'Nome', 'Valori'], tiers.map(([level, name, text], n) => ['T' + (n + 1), level, name, text])),
        )
      }),
    )
  })
  say(
    total
      ? `${total} modificatori. Si vede il tier migliore: tocca una riga per vederli tutti.`
      : 'Nessun modificatore trovato per questo equipaggiamento. Prova con meno parole, in inglese.',
  )
  results('mods', ...sections)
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

let uniques = ''
ROUTES.items = (category) => {
  const mine = category ? data.oggetti.filter((item) => item.c === category) : data.oggetti
  const choices = { '': 'Mostra unici', only: 'Solo unici', hide: 'Nascondi unici' }
  page({
    title: category ?? 'Items',
    parent: category && ['items', 'Items'],
    source: category ? category.replace(/ /g, '_') : 'Items',
    tabs: category ? pageTabs(category, 'items') : [],
    placeholder: 'Cerca per nome o statistica, es. critical',
    filters: [
      categorySelect('items', data.oggetti, category),
      select('Unici', Object.entries(choices).map(([value, text]) => new Option(text, value, false, value === uniques)), (value) => {
        uniques = value
        refresh()
      }),
    ],
    show(all) {
      const kept = mine.filter((item) => !uniques || (item.r === 'unique') === (uniques === 'only'))
      if (category || all.length) return showItems(kept, all)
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
  page({
    title: 'Unique',
    source: 'Unique_item',
    tabs: Object.entries(kinds).map(([id, [text]]) => [`unique/${id}`, `${text} (${all.filter((item) => group(item) === id).length})`, id === kind]),
    placeholder: 'Cerca un unico per nome o statistica',
    // La ricerca guarda tutti gli unici, qualunque scheda sia aperta
    show: (typed) => showItems(typed.length ? all : all.filter((item) => group(item) === kind), typed),
  })
}

ROUTES.modifiers = (category, index) => {
  const pools = data.equip.map((pool, id) => ({ ...pool, id })).filter((pool) => pool.c === category)
  const pool = pools.find((pool) => pool.id === Number(index)) ?? pools[0]
  const path = 'modifiers/' + encodeURIComponent(category)
  page({
    title: category ?? 'Modifiers',
    parent: category && ['modifiers', 'Modifiers'],
    source: category ? category.replace(/ /g, '_') + '#ModifiersCalc' : 'Modifiers',
    tabs: category ? pageTabs(category, 'modifiers') : [],
    placeholder: category ? 'Cerca un modificatore, es. life' : 'Cerca un equipaggiamento',
    // Il secondo elenco serve solo quando i modificatori cambiano con l'attributo o con la base
    filters: [
      categorySelect('modifiers', data.equip, category),
      pools.length > 1 &&
        select('Tipo', pools.map((entry) => new Option(entry.l || 'Tutti', entry.id, false, entry === pool)), (id) => (location.hash = `${path}/${id}`)),
    ].filter(Boolean),
    show(all) {
      if (pool) return showMods(pool, all)
      const found = data.equip.filter((entry) => matches(entry.c.toLowerCase(), all))
      say(found.length ? 'Scegli un equipaggiamento per vedere i modificatori che può avere.' : 'Nessun equipaggiamento con questo nome.')
      const total = (name) => data.equip.find((entry) => entry.c === name)
      categoryTiles('modifiers', found, (name) => `${Object.keys(MODS).reduce((sum, key) => sum + total(name)[key].length, 0)} modificatori`)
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
    item.name = item.n.toLowerCase()
    item.search = [item.n, item.b, item.c, ...(item.x ?? []), ...(item.m ?? [])].join('\n').toLowerCase()
  }
  for (const group of data.gruppi) group.search = [group.t, ...group.r.flat()].join('\n').toLowerCase()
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
