const $ = (selector) => document.querySelector(selector)
const PAGE = 120
const SECTIONS = {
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
let data
let view = 'items'
let shown = PAGE
const texts = { items: '', mods: '' }

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const words = () => $('#search').value.toLowerCase().split(/\s+/).filter(Boolean)
const matches = (text, all) => all.every((word) => text.includes(word))
const icon = (item, size) =>
  item.i ? el('img', { src: `icone/${item.i}.webp`, alt: '', width: size, height: size, loading: 'lazy' }) : el('span')

function showItems() {
  const all = words()
  const category = $('#category').value
  const uniques = $('#uniques').value
  const found = data.oggetti.filter(
    (item) =>
      (!category || item.c === category) &&
      (!uniques || (item.r === 'unique') === (uniques === 'only')) &&
      matches(item.search, all),
  )
  // Chi ha le parole nel nome viene prima di chi le ha solo nelle statistiche
  if (all.length) found.sort((a, b) => matches(b.name, all) - matches(a.name, all))
  $('#count').textContent = found.length
    ? `${found.length} oggetti`
    : 'Nessun oggetto trovato. Prova con meno parole, in inglese, o cambia categoria.'
  $('#more').hidden = found.length <= shown
  $('#results').className = 'items'
  $('#results').replaceChildren(
    ...found.slice(0, shown).map((item) => {
      const button = el(
        'button',
        { type: 'button', onclick: () => openItem(item) },
        icon(item, 48),
        el('span', {}, el('strong', { className: item.r, textContent: item.n }), el('small', { textContent: item.b ?? item.c })),
      )
      return button
    }),
  )
}

function openItem(item) {
  const block = (rows, className) => (rows?.length ? [el('hr'), ...rows.map((text) => el('p', { className, textContent: text }))] : [])
  const [level, ...attributes] = item.q ?? [0]
  const need = [level && `livello ${level}`, ...['For', 'Des', 'Int'].map((name, n) => attributes[n] && `${attributes[n]} ${name}`)]
  const actions = el('div', { className: 'actions' })
  // L'unico usa i modificatori fissi: quelli possibili hanno senso solo sulla base
  if (item.k !== undefined)
    actions.append(el('button', { type: 'button', textContent: 'Modificatori possibili', onclick: () => openPool(item.k) }))
  const page = item.n.replace(/ \(.*\)$/, '').replace(/['’,:]/g, '').replace(/ /g, '_')
  actions.append(
    el('a', { href: 'https://poe2db.tw/us/' + encodeURIComponent(page), target: '_blank', rel: 'noopener noreferrer', textContent: 'Apri su PoE2DB' }),
  )
  const missing = item.r === 'unique' && !item.m && !item.x
  $('#item').className = item.r
  $('#item').replaceChildren(
    el('h2', { id: 'item-name' }, item.n, ...(item.b ? [el('small', { textContent: item.b })] : [])),
    el('button', { type: 'button', className: 'close', ariaLabel: 'Chiudi', textContent: '×', onclick: () => $('#item').close() }),
    el(
      'div',
      { className: 'body' },
      icon(item, 96),
      el('p', { className: 'use', textContent: item.c }),
      el('dl', {}, ...(item.p ?? []).map(([name, value]) => el('div', {}, el('dt', { textContent: name + ': ' }), el('dd', { textContent: value })))),
      ...block(need.some(Boolean) && ['Richiede ' + need.filter(Boolean).join(', ')]),
      ...block(item.x, 'mod'),
      ...block(item.m, item.r === 'gem' ? 'gem-text' : 'mod'),
      ...block(item.u && [item.u], 'use'),
      ...block(missing && ['Le statistiche di questo unico non sono nel database: aprilo su PoE2DB.']),
      actions,
    ),
  )
  $('#item').showModal()
  $('#item').scrollTop = 0
}

function openPool(index) {
  const pool = data.equip[index]
  $('#item').close()
  $('#equip').value = pool.c
  fillKinds()
  $('#kind').value = index
  texts.mods = ''
  setView('mods')
}

// Il secondo elenco serve solo quando i modificatori cambiano con l'attributo o con la base
function fillKinds() {
  const pools = data.equip.map((pool, index) => ({ ...pool, index })).filter((pool) => pool.c === $('#equip').value)
  $('#kind').replaceChildren(...pools.map((pool) => new Option(pool.l || 'Tutti', pool.index)))
  $('#kind').hidden = pools.length < 2
}

function showMods() {
  const all = words()
  const pool = data.equip[$('#kind').value]
  let total = 0
  const sections = Object.entries(SECTIONS).flatMap(([key, title]) => {
    const groups = pool[key].map((id) => data.gruppi[id]).filter((group) => matches(group.search, all))
    total += groups.length
    if (!groups.length) return []
    return el(
      'section',
      {},
      el('h2', { textContent: title }),
      ...groups.map(({ r: tiers }) => {
        const count = tiers.length === 1 ? 'livello ' + tiers[0][0] : tiers.length + ' tier'
        return el(
          'details',
          {},
          el('summary', {}, tiers[0][2], el('span', { textContent: count })),
          el(
            'table',
            {},
            el('tr', {}, ...['Tier', 'Livello', 'Nome', 'Valori'].map((name) => el('th', { scope: 'col', textContent: name }))),
            ...tiers.map(([level, name, text], n) =>
              el('tr', {}, ...['T' + (n + 1), level, name, text].map((value) => el('td', { textContent: value }))),
            ),
          ),
        )
      }),
    )
  })
  $('#count').textContent = total
    ? `${total} modificatori. Si vede il tier migliore: tocca una riga per vederli tutti.`
    : 'Nessun modificatore trovato per questo equipaggiamento. Prova con meno parole, in inglese.'
  $('#more').hidden = true
  $('#results').className = 'mods'
  $('#results').replaceChildren(...sections)
}

const show = () => (view === 'items' ? showItems() : showMods())

function setView(next) {
  view = next
  for (const button of document.querySelectorAll('[data-view]')) button.ariaPressed = button.dataset.view === view
  for (const filters of document.querySelectorAll('.filters')) filters.hidden = filters.dataset.for !== view
  $('#search').value = texts[view]
  $('#search').placeholder = view === 'items' ? 'Cerca per nome o statistica, es. critical' : 'Cerca un modificatore, es. life'
  shown = PAGE
  show()
  scrollTo(0, 0)
}

// Le opzioni di un menu, divise per gruppo
function grouped(entries) {
  const names = new Set(entries.map((entry) => entry.c))
  const known = Object.entries(GROUPS).map(([title, all]) => [title, all.filter((name) => names.delete(name))])
  return [...known, ['Altro', [...names].sort()]]
    .filter(([, list]) => list.length)
    .map(([title, list]) => el('optgroup', { label: title }, el('legend', { textContent: title }), ...list.map((name) => new Option(name))))
}

async function start() {
  data = await (await fetch('dati.json')).json()
  for (const item of data.oggetti) {
    item.name = item.n.toLowerCase()
    item.search = [item.n, item.b, item.c, ...(item.x ?? []), ...(item.m ?? [])].join('\n').toLowerCase()
  }
  for (const group of data.gruppi) group.search = [group.t, ...group.r.flat()].join('\n').toLowerCase()
  $('#category').append(new Option('Tutte le categorie', ''), ...grouped(data.oggetti))
  $('#equip').append(...grouped(data.equip))
  $('#version').textContent = 'Versione del gioco: ' + data.versione
  fillKinds()

  for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => setView(button.dataset.view))
  $('#search').addEventListener('input', () => {
    texts[view] = $('#search').value
    shown = PAGE
    show()
  })
  for (const filter of [$('#category'), $('#uniques')])
    filter.addEventListener('change', () => {
      shown = PAGE
      show()
    })
  $('#equip').addEventListener('change', () => {
    fillKinds()
    show()
  })
  $('#kind').addEventListener('change', show)
  $('#more').addEventListener('click', () => {
    shown += PAGE
    show()
  })
  // Un clic fuori dalla scheda la chiude
  $('#item').addEventListener('click', (event) => event.target === $('#item') && $('#item').close())
  setView('items')
}
start().catch((error) => ($('#count').textContent = 'Il database non si è caricato: riavvia l’app. ' + error))
