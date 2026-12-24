// Ponte tra il guscio Rust e il solver. Gira nella pagina prima del solver:
// è il posto giusto per aggiungere funzioni o stile senza toccare la cartella solver/.
window.overlay = {
  invoke: (command, args) => window.__TAURI_INTERNALS__.invoke(command, args),

  say(text) {
    document.querySelector('#overlay-toast')?.remove()
    const toast = document.createElement('div')
    toast.id = 'overlay-toast'
    toast.role = 'status'
    toast.textContent = text
    toast.style.cssText =
      'position:fixed;inset:auto 12px 12px;z-index:9999;padding:10px 14px;border:1px solid #eaca86;' +
      'background:#231c17;color:#f3d795;font:14px system-ui;text-align:center;pointer-events:none'
    // Un <dialog> modale copre tutto il resto: il messaggio va messo dentro
    const parent = document.querySelector('dialog[open]') ?? document.body
    parent.append(toast)
    setTimeout(() => toast.remove(), 6000)
  },

  // Passa la cattura al solver come se fosse stata incollata con Ctrl+V
  async capture() {
    const modal = document.querySelector('#modal')
    if (!modal) return // il solver si sta ancora scaricando
    for (const dialog of document.querySelectorAll('.overlay-dialog[open]')) dialog.close()
    if (modal.open && !modal.querySelector('.capture'))
      return overlay.say('Chiudi prima la finestra aperta, poi ripeti la cattura.')
    const button = document.querySelector('[data-act="capture"]')
    if (!button || button.hidden)
      return overlay.say('In questa fase il solver non accetta screenshot: completa prima il passaggio.')
    const bmp = await overlay.invoke('screenshot')
    if (!bmp.byteLength) return
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([bmp], 'schermo.bmp', { type: 'image/bmp' }))
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData }))
  },
}

const actions = { capture: 'Leggi lo schermo', toggle: 'Apri o riduci la finestra' }
const keyLabel = (key) => key.replace(/\b(Key|Digit)(?=\w$)/, '')

// Dal tasto premuto al formato di hotkeys.json, es. "Ctrl+Shift+KeyT"
function readKey(event) {
  if (/^(Control|Shift|Alt|Meta|OS)/.test(event.code) || !event.code) return null
  const mods = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean)
  // Un tasto globale viene tolto al gioco: una lettera da sola renderebbe impossibile scrivere in chat
  const safe = /^(F\d+|Insert|Home|End|Page\w+|Pause|ScrollLock|Numpad\w+)$/.test(event.code)
  if (!safe && !event.ctrlKey && !event.altKey) throw 'Aggiungi Ctrl o Alt, oppure usa un tasto funzione.'
  return [...mods, event.code].join('+')
}

function buildSettings(updated) {
  const gear = document.createElement('button')
  gear.type = 'button'
  gear.className = 'tool'
  gear.id = 'overlay-gear'
  gear.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="7"/>' +
    '<path d="M12 1v4m0 14v4M1 12h4m14 0h4M4.2 4.2 7 7m10 10 2.8 2.8M19.8 4.2 17 7M7 17l-2.8 2.8"/></svg>'
  document.querySelector('#nav').append(gear)
  const label = document.querySelector('[data-act="capture"] span')
  if (label) label.textContent = 'Paste or upload image'

  const dialog = document.createElement('dialog')
  dialog.className = 'overlay-dialog'
  dialog.setAttribute('aria-labelledby', 'overlay-title')
  dialog.innerHTML = `
    <h2 id="overlay-title">Impostazioni</h2>
    <h3>Tasti</h3>
    ${Object.entries(actions)
      .map(([a, text]) => `<p class="overlay-row"><span>${text}</span><button type="button" class="secondary" data-key="${a}"></button></p>`)
      .join('')}
    <p id="overlay-keys" role="status">Clicca un tasto per cambiarlo.</p>
    <h3>Aggiornamenti</h3>
    <p id="overlay-app"></p>
    <p id="overlay-solver"></p>
    <ul class="overlay-news"></ul>
    <p class="overlay-status" role="status"></p>
    <p class="overlay-row">
      <button type="button" class="secondary" data-update="check">Controlla aggiornamenti</button>
      <button type="button" class="primary" data-update="install" hidden>Installa</button>
    </p>
    <form method="dialog"><button class="secondary">Chiudi</button></form>`

  const proposal = document.createElement('dialog')
  proposal.className = 'overlay-dialog'
  proposal.setAttribute('aria-labelledby', 'overlay-proposal')
  proposal.innerHTML = `
    <h2 id="overlay-proposal">Aggiornamento disponibile</h2>
    <ul class="overlay-news"></ul>
    <p>Se non lo installi, l’app potrebbe non funzionare correttamente.</p>
    <p class="overlay-status" role="status"></p>
    <form method="dialog" class="overlay-row">
      <button class="secondary">Non ora</button>
      <button type="button" class="primary" data-update="install">Installa</button>
    </form>`
  const style = document.createElement('style')
  style.textContent = `
    #overlay-gear { position: relative }
    #overlay-gear.news::after { content: ''; position: absolute; top: 5px; right: 5px; width: 10px; height: 10px;
      border-radius: 50%; background: #eaca86 }
    .overlay-dialog { width: min(420px, calc(100vw - 24px)); padding: 20px; color: #f1e8d8 }
    .overlay-dialog::backdrop { background: #000a }
    .overlay-dialog h3 { margin: 18px 0 8px }
    .overlay-dialog button { width: auto; min-width: 90px; min-height: 40px; padding: 6px 14px }
    .overlay-dialog ul { max-height: 30vh; overflow: auto; margin: 8px 0; padding-left: 20px }
    .overlay-dialog ul:empty { display: none }
    .overlay-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 8px 0 }
    .overlay-dialog form { margin-top: 18px; text-align: right }
    .overlay-status:empty { display: none }
    @media (max-width: 480px) { header .brand img { display: none } }`
  document.head.append(style)
  document.body.append(dialog, proposal)

  const $ = (selector) => dialog.querySelector(selector)
  const check = $('[data-update="check"]')
  let keys = {}
  let recording = null

  function showKeys(message) {
    for (const button of dialog.querySelectorAll('[data-key]')) {
      const action = button.dataset.key
      button.textContent = action === recording ? 'Premi il tasto…' : keyLabel(keys[action] ?? '')
    }
    if (message) $('#overlay-keys').textContent = message
  }
  async function stopRecording(message) {
    if (!recording) return
    recording = null
    showKeys(message)
    await overlay.invoke('hotkeys_resume')
  }

  gear.addEventListener('click', async () => {
    keys = await overlay.invoke('hotkeys')
    showKeys('Clicca un tasto per cambiarlo.')
    dialog.showModal()
  })
  dialog.addEventListener('close', () => stopRecording())
  addEventListener('blur', () => stopRecording('Modifica annullata.'))
  dialog.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-key]')
    if (!button) return
    const previous = recording
    recording = button.dataset.key
    showKeys('Esc per annullare.')
    if (!previous) await overlay.invoke('hotkeys_pause')
  })
  addEventListener(
    'keydown',
    async (event) => {
      if (!recording) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.code === 'Escape') return stopRecording('Modifica annullata.')
      if (event.repeat) return
      let key
      try {
        key = readKey(event)
      } catch (message) {
        return showKeys(message)
      }
      if (!key) return
      const action = recording
      recording = null
      try {
        keys = await overlay.invoke('hotkeys_set', { action, key })
        showKeys('Salvato: ' + keyLabel(key) + '.')
      } catch (message) {
        showKeys(message)
      }
    },
    true,
  )

  const all = (selector) => [dialog, proposal].map((d) => d.querySelector(selector))
  const installs = all('[data-update="install"]')
  const setStatus = (text) => all('.overlay-status').forEach((p) => (p.textContent = text))
  let solverNews = false
  let newApp = null
  let dropFixes = false

  function setBusy(busy) {
    for (const button of [check, ...installs]) button.disabled = busy
  }

  async function checkUpdates(atStart) {
    setBusy(true)
    setStatus('Controllo…')
    const [solver, app] = await Promise.allSettled([
      overlay.invoke('update_check'),
      overlay.invoke('app_check'),
    ])
    const news = []
    const errors = []
    solverNews = dropFixes = false
    newApp = null
    if (app.status === 'fulfilled') {
      const { version, latest, available, notes } = app.value
      $('#overlay-app').textContent = 'App: ' + version
      if (available) {
        newApp = latest
        news.push(`App ${latest}` + (notes ? ': ' + notes : ''))
      }
    } else errors.push(app.reason)
    if (solver.status === 'fulfilled') {
      const { version, fixes } = solver.value
      $('#overlay-solver').textContent =
        `Solver: ${version}` + (fixes ? `, con ${fixes === 1 ? 'una correzione nostra' : fixes + ' correzioni nostre'}` : '')
      solverNews = !!solver.value.news.length
      news.push(...solver.value.news.map((text) => 'Solver: ' + text))
    } else errors.push(solver.reason)
    for (const list of all('.overlay-news'))
      list.replaceChildren(...news.map((text) => Object.assign(document.createElement('li'), { textContent: text })))
    for (const button of installs) {
      button.hidden = !news.length
      button.textContent = 'Installa'
    }
    setStatus(errors.join(' ') || (news.length ? '' : 'Tutto aggiornato.'))
    gear.classList.toggle('news', !!news.length)
    gear.title = news.length ? 'Impostazioni · aggiornamento disponibile' : 'Impostazioni'
    gear.setAttribute('aria-label', gear.title)
    setBusy(false)
    if (atStart && news.length && !document.querySelector('dialog[open]')) proposal.showModal()
  }

  async function installUpdates() {
    setBusy(true)
    try {
      let done = true
      if (solverNews) {
        setStatus('Provo e installo il nuovo solver…')
        done = await overlay.invoke('update_install', { dropFixes })
        if (done) solverNews = false
      }
      if (newApp) {
        setStatus('Scarico la nuova app, poi si riavvia da sola…')
        return await overlay.invoke('app_install', { version: newApp })
      }
      if (done) {
        sessionStorage.overlayUpdated = '1'
        return location.reload()
      }
      dropFixes = true
      for (const button of installs) button.textContent = 'Installa senza'
      setStatus(
        'Il nuovo solver modifica le stesse parti delle nostre correzioni: forse l’autore ha già risolto. Puoi installarlo senza le nostre.',
      )
    } catch (message) {
      setStatus(message)
    }
    setBusy(false)
  }
  check.addEventListener('click', () => checkUpdates(false))
  for (const button of installs) button.addEventListener('click', installUpdates)
  // Dopo un aggiornamento la pagina si ricarica: niente seconda proposta
  checkUpdates(!updated)
}

addEventListener('load', () => {
  if (!document.querySelector('#nav')) return // il solver si sta ancora scaricando
  const updated = sessionStorage.overlayUpdated
  delete sessionStorage.overlayUpdated
  overlay.say(updated ? 'Solver aggiornato.' : overlayHello)
  buildSettings(updated)
})
