// I due alberi delle passive, disegnati su canvas: trascina per muoverti, rotella o due dita per lo zoom.
const RADIUS = { small: 30, notable: 48, keystone: 66, jewel: 50, start: 60, mastery: 60 }
const RING = { small: '#8c7a5c', notable: '#d9b36c', keystone: '#ffdb9e', jewel: '#6fb7d6', start: '#b8b2aa' }

function treePage(route, title, source, file, filters) {
  NEEDS[route] = file === 'albero' ? ['albero'] : [file, 'keyword']
  ROUTES[route] = () => {
    const tree = ready[file]
    const nodes = tree.nodi
    for (const node of nodes) node.search ??= plain(textOf([node.n, node.s, node.a]))
    const canvas = el('canvas', { tabIndex: 0, ariaLabel: title + ': usa la ricerca per trovare una passiva' })
    const info = el('aside', { hidden: true })
    const context = canvas.getContext('2d')
    const sheet = tree.lato ? el('img', { src: file + '.webp', onload: () => paint() }) : null
    const view = { x: 0, y: 0, scale: 0 }
    const pointers = new Map()
    let found = new Set()
    let list = []
    let cursor = -1
    let chosen
    let queued = false
    let moved = 0
    let pinch = 0

    const box = (some) => {
      const xs = some.map((node) => node.p[0])
      const ys = some.map((node) => node.p[1])
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    }
    const fit = (some, margin = 200) => {
      const [left, top, right, bottom] = box(some)
      view.x = (left + right) / 2
      view.y = (top + bottom) / 2
      view.scale = Math.min(canvas.clientWidth / (right - left + margin * 2), canvas.clientHeight / (bottom - top + margin * 2), 0.9)
      paint()
    }
    const lowest = () => {
      const [left, top, right, bottom] = box(nodes)
      return 0.7 * Math.min(canvas.clientWidth / (right - left), canvas.clientHeight / (bottom - top))
    }
    const toWorld = (x, y) => [(x - canvas.clientWidth / 2) / view.scale + view.x, (y - canvas.clientHeight / 2) / view.scale + view.y]
    function zoom(factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
      const [wx, wy] = toWorld(x, y)
      view.scale = Math.min(2, Math.max(lowest(), view.scale * factor))
      view.x = wx - (x - canvas.clientWidth / 2) / view.scale
      view.y = wy - (y - canvas.clientHeight / 2) / view.scale
      paint()
    }

    function paint() {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        const ratio = devicePixelRatio
        const { clientWidth: width, clientHeight: height } = canvas
        if (!width || !view.scale) return
        if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
          canvas.width = Math.round(width * ratio)
          canvas.height = Math.round(height * ratio)
        }
        const scale = view.scale * ratio
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.setTransform(scale, 0, 0, scale, canvas.width / 2 - view.x * scale, canvas.height / 2 - view.y * scale)
        context.lineWidth = Math.max(9, 1 / view.scale)
        context.strokeStyle = '#5b4d39'
        context.beginPath()
        for (const [a, b, cx, cy] of tree.linee) {
          const [ax, ay] = nodes[a].p
          const [bx, by] = nodes[b].p
          context.moveTo(ax, ay)
          if (cx === undefined) context.lineTo(bx, by)
          else {
            const from = Math.atan2(ay - cy, ax - cx)
            const to = Math.atan2(by - cy, bx - cx)
            // L'arco più corto tra i due nodi
            const back = (to - from + Math.PI * 2) % (Math.PI * 2) > Math.PI
            context.arc(cx, cy, Math.hypot(ax - cx, ay - cy), from, to, back)
          }
        }
        context.stroke()
        const [left, top] = toWorld(-40, -40)
        const [right, bottom] = toWorld(width + 40, height + 40)
        const pictures = sheet?.complete && sheet.naturalWidth && view.scale > 0.09
        const tileSize = sheet ? sheet.naturalWidth / tree.lato : 0
        for (const node of nodes) {
          const [x, y] = node.p
          if (x < left || x > right || y < top || y > bottom) continue
          const hit = found.has(node)
          const radius = Math.max(RADIUS[node.k], (hit ? 4 : 1.1) / view.scale)
          context.globalAlpha = found.size && !hit ? 0.35 : 1
          context.beginPath()
          context.arc(x, y, radius, 0, Math.PI * 2)
          if (pictures && node.i >= 0) {
            context.save()
            context.clip()
            context.drawImage(sheet, (node.i % tree.lato) * tileSize, Math.floor(node.i / tree.lato) * tileSize, tileSize, tileSize, x - radius, y - radius, radius * 2, radius * 2)
            context.restore()
          } else {
            context.fillStyle = hit ? '#ffdb9e' : view.scale > 0.09 ? '#2b2219' : RING[node.k] ?? '#8c7a5c'
            context.fill()
          }
          if (node.k !== 'mastery') {
            context.lineWidth = hit || node === chosen ? Math.max(14, 2.5 / view.scale) : 7
            context.strokeStyle = node === chosen ? '#fff' : hit ? '#ffdb9e' : RING[node.k]
            context.stroke()
          }
        }
        context.globalAlpha = 1
      })
    }

    function choose(node) {
      chosen = node
      info.hidden = !node
      if (node)
        info.replaceChildren(
          Object.assign(button('×', () => choose(), 'close'), { ariaLabel: 'Chiudi' }),
          ...(tree.lato ? [nodeCard(node)] : [el('h3', { textContent: plain(node.n) }), ...(node.s ?? []).map((text) => el('p', { className: 'mod' }, ...rich(text)))]),
          node.a ? el('p', { className: 'use', textContent: node.a }) : '',
          node.r ? el('p', { className: 'use', textContent: 'Sull’amuleto: ' + node.r.join(', ') }) : '',
        )
      paint()
    }
    const nearest = (x, y) => {
      const [wx, wy] = toWorld(x, y)
      let best
      let distance = 14 / view.scale
      for (const node of nodes) {
        if (node.k === 'mastery') continue
        const gap = Math.hypot(node.p[0] - wx, node.p[1] - wy) - RADIUS[node.k]
        if (gap < distance) [best, distance] = [node, gap]
      }
      return best
    }
    const step = (by) => {
      if (!list.length) return
      cursor = (cursor + by + list.length) % list.length
      const node = list[cursor]
      view.x = node.p[0]
      view.y = node.p[1]
      view.scale = Math.max(view.scale, 0.35)
      choose(node)
      say(`${cursor + 1} di ${list.length}: ${plain(node.n)}`)
    }

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId)
      pointers.set(event.pointerId, event)
      if (pointers.size === 1) moved = 0
      pinch = 0
    })
    canvas.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId)
      if (!last) return
      moved += Math.abs(event.clientX - last.clientX) + Math.abs(event.clientY - last.clientY)
      pointers.set(event.pointerId, event)
      view.x -= (event.clientX - last.clientX) / view.scale / pointers.size
      view.y -= (event.clientY - last.clientY) / view.scale / pointers.size
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const gap = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        const area = canvas.getBoundingClientRect()
        if (pinch) zoom(gap / pinch, (a.clientX + b.clientX) / 2 - area.left, (a.clientY + b.clientY) / 2 - area.top)
        pinch = gap
      }
      paint()
    })
    const lift = (event) => {
      if (event.type === 'pointerup' && pointers.size === 1 && moved < 8) choose(nearest(event.offsetX, event.offsetY))
      pointers.delete(event.pointerId)
      pinch = 0
    }
    canvas.addEventListener('pointerup', lift)
    canvas.addEventListener('pointercancel', lift)
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault()
      zoom(Math.exp(-event.deltaY / 500), event.offsetX, event.offsetY)
    }, { passive: false })
    canvas.addEventListener('keydown', (event) => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (event.key === '+' || event.key === '-') zoom(event.key === '+' ? 1.3 : 1 / 1.3)
      if (!move) return
      event.preventDefault()
      view.x += (move[0] * 80) / view.scale
      view.y += (move[1] * 80) / view.scale
      paint()
    })
    new ResizeObserver((_, observer) => {
      if (!canvas.isConnected) return observer.disconnect()
      if (view.scale) paint()
      else fit(nodes)
    }).observe(canvas)

    const tools = el('div', { className: 'zoom' },
      Object.assign(button('+', () => zoom(1.5)), { ariaLabel: 'Ingrandisci' }),
      Object.assign(button('−', () => zoom(1 / 1.5)), { ariaLabel: 'Rimpicciolisci' }),
      button('Tutto', () => fit(nodes)))
    const goto = el('div', { className: 'steps', hidden: true },
      Object.assign(button('‹', () => step(-1)), { ariaLabel: 'Risultato precedente' }),
      Object.assign(button('›', () => step(1)), { ariaLabel: 'Risultato successivo' }))
    const total = nodes.filter((node) => node.s).length
    page({
      title,
      source,
      placeholder: 'Cerca una passiva per nome o effetto',
      filters: filters?.(tree, nodes, fit) ?? [],
      show(all) {
        list = all.length ? nodes.filter((node) => node.s && matches(node.search, all)) : []
        found = new Set(list)
        cursor = -1
        goto.hidden = !list.length
        say(all.length ? (list.length ? `${list.length} passive trovate, evidenziate nell’albero.` : 'Nessuna passiva trovata. Prova in inglese.') : `${total} passive. Tocca un nodo per leggerlo.`)
        if (!canvas.isConnected) results('canvas', canvas, tools, goto, info)
        paint()
      },
    })
    document.body.classList.add('tree')
  }
}
treePage('passive-tree', 'Passive Skill Tree', 'passive-skill-tree/', 'albero', (tree, nodes, fit) => [
  select('Vai a', [new Option('Tutto l’albero', ''), ...tree.classi.map((group) => {
    // L'Abyssal Lich condivide i nodi del Lich
    const names = group.a.map((entry) => entry.n).filter((name) => nodes.some((node) => node.a === name))
    return el('optgroup', { label: group.n }, el('legend', { textContent: group.n }), ...names.map((name) => new Option(name)))
  })], (name) => fit(name ? nodes.filter((node) => node.a === name) : nodes)),
])
treePage('atlas-tree', 'Atlas Skill Tree', 'atlas-skill-tree/', 'atlante')
