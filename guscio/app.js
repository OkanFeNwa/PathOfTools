// La cornice di PathOfTools: barra, impostazioni e collegamento con gli strumenti, ognuno nel suo iframe.
const frame = document.querySelector('#temple')

function openTool(id) {
  for (const button of document.querySelectorAll('[data-tool]')) {
    const active = button.dataset.tool === id
    const tool = document.getElementById(button.dataset.tool)
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
    tool.hidden = !active
    if (active) tool.focus()
  }
}
for (const button of document.querySelectorAll('[data-tool]'))
  button.addEventListener('click', () => openTool(button.dataset.tool))

window.overlay = {
  invoke: (command, args) => window.__TAURI_INTERNALS__.invoke(command, args),

  say(text) {
    document.querySelector('#overlay-toast')?.remove()
    const toast = document.createElement('div')
    toast.id = 'overlay-toast'
    toast.role = 'status'
    toast.textContent = text
    toast.style.cssText =
      'position:fixed;inset:auto 12px 12px auto;max-width:calc(100vw - 24px);z-index:9999;padding:10px 14px;border:1px solid #eaca86;' +
      'background:#231c17;color:#f3d795;font:14px system-ui;text-align:center;pointer-events:none'
    // Un <dialog> modale copre tutto il resto: il messaggio va messo dentro
    const parent = document.querySelector('dialog[open]') ?? document.body
    parent.append(toast)
    setTimeout(() => toast.remove(), 6000)
  },

  // Consegna un'immagine al solver come se fosse stata incollata con Ctrl+V
  paste(clipboardData) {
    frame.contentDocument.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData }))
  },

  async capture() {
    const solver = frame.contentDocument
    const modal = solver.querySelector('#modal')
    if (!modal) return // il solver si sta ancora scaricando
    openTool('temple')
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
    if (modal.open && !modal.querySelector('.capture'))
      return overlay.say('Chiudi prima la finestra aperta, poi ripeti la cattura.')
    const button = solver.querySelector('[data-act="capture"]')
    if (!button || button.hidden)
      return overlay.say('In questa fase il solver non accetta screenshot: completa prima il passaggio.')
    const bmp = await overlay.invoke('screenshot')
    if (!bmp.byteLength) return
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([bmp], 'schermo.bmp', { type: 'image/bmp' }))
    overlay.paste(clipboardData)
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

function addGear() {
  const gear = document.createElement('button')
  gear.type = 'button'
  gear.id = 'overlay-gear'
  gear.innerHTML =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="7"/>' +
    '<path d="M12 1v4m0 14v4M1 12h4m14 0h4M4.2 4.2 7 7m10 10 2.8 2.8M19.8 4.2 17 7M7 17l-2.8 2.8"/></svg>Impostazioni'
  document.querySelector('nav').append(gear)
  return gear
}

function buildSettings() {
  const gear = addGear()
  const dialog = document.createElement('dialog')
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
  let newApp = false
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
    newApp = false
    if (app.status === 'fulfilled') {
      const { version, latest, available, notes } = app.value
      $('#overlay-app').textContent = 'App: ' + version
      if (available) {
        newApp = true
        news.push(`App ${latest}` + (notes ? ': ' + notes : ''))
      }
    } else errors.push(app.reason)
    if (solver.status === 'fulfilled') {
      const { version, fixes } = solver.value
      // Senza Git e Node.js si usa il solver incluso nell'app
      $('#overlay-solver').textContent = !version
        ? 'Il solver si aggiorna insieme all’app.'
        : `Solver: ${version}` + (fixes ? `, con ${fixes === 1 ? 'una correzione nostra' : fixes + ' correzioni nostre'}` : '')
      solverNews = !!solver.value.news.length
      // Si installa sempre l'ultima versione, anche se nel frattempo ne sono uscite altre
      const [last, ...older] = solver.value.news
      if (last) news.push('Solver: ' + last + (older.length ? ` (e altre ${older.length} novità)`.replace('altre 1 ', 'un’altra ') : ''))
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
    const open = [document, ...[...document.querySelectorAll('iframe')].map((tool) => tool.contentDocument)].some((page) => page.querySelector('dialog[open]'))
    if (atStart && news.length && !open) proposal.showModal()
  }

  // La versione nuova del solver si apre di nascosto: si attiva solo se disegna la sua pagina
  async function solverOpens() {
    const trial = Object.assign(document.createElement('iframe'), { src: 'prova/index.html', hidden: true })
    document.body.append(trial)
    let opens = false
    for (let i = 0; i < 100 && !opens; i++) {
      await new Promise((r) => setTimeout(r, 200))
      opens = !!trial.contentDocument?.querySelector('#app button')
    }
    trial.remove()
    return opens
  }

  async function installUpdates() {
    setBusy(true)
    try {
      let done = true
      if (solverNews) {
        setStatus('Provo e installo il nuovo solver…')
        try {
          done = await overlay.invoke('update_prepare', { dropFixes })
          if (done) {
            if (!(await solverOpens())) throw 'Il nuovo solver non si apre in questa versione dell’app: resta quello attuale.'
            await overlay.invoke('update_activate')
          }
        } catch (message) {
          // L'app nuova porta correzioni aggiornate e al riavvio riprova da sola
          if (!newApp) throw message
        }
        if (done) solverNews = false
      }
      if (newApp) {
        setStatus('Scarico la nuova app, poi si riavvia da sola…')
        return await overlay.invoke('app_install')
      }
      if (done) {
        proposal.close()
        frame.classList.remove('ready')
        frame.contentWindow.location.reload()
        overlay.say('Solver aggiornato.')
        return checkUpdates(false)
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
  checkUpdates(true)
}

// Su Android gli aggiornamenti li propone Updater.java: qui si vede la versione e si ripete il controllo
function buildPhoneSettings() {
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-labelledby', 'overlay-title')
  dialog.innerHTML = `
    <h2 id="overlay-title">Impostazioni</h2>
    <h3>Temple Solver</h3>
    <p class="overlay-row"><span>Strategia Snake</span><button type="button" class="secondary" data-solver>Apri</button></p>
    <h3>Aggiornamenti</h3>
    <p id="overlay-app"></p>
    <p>Il solver e il database si aggiornano insieme all’app.</p>
    <p><button type="button" class="secondary" data-check>Controlla aggiornamenti</button></p>
    <form method="dialog"><button class="secondary">Chiudi</button></form>`
  document.body.append(dialog)
  addGear().addEventListener('click', async () => {
    dialog.showModal()
    dialog.querySelector('#overlay-app').textContent = 'App: ' + (await (await fetch('versione.txt')).text())
  })
  dialog.querySelector('[data-solver]').addEventListener('click', () => {
    dialog.close()
    openTool('temple')
    frame.contentDocument.querySelector('[data-act="bannerSettings"]')?.click()
  })
  // MainActivity.java riconosce questo indirizzo e avvia il controllo
  dialog.querySelector('[data-check]').addEventListener('click', () => (location.href = 'pathoftools:aggiorna'))
}

function dressSolver() {
  const page = frame.contentDocument
  // Il solver crea i suoi pulsanti dopo il caricamento della pagina
  const rename = () => {
    const label = page.querySelector('[data-act="capture"] span')
    if (label) label.textContent = 'Paste or upload image'
    else if (frame.contentDocument === page) setTimeout(rename, 100)
  }
  rename()
  const theme = page.createElement('link')
  theme.rel = 'stylesheet'
  theme.href = '/temple.css'
  theme.onload = theme.onerror = () => frame.classList.add('ready')
  page.head.append(theme)
}
frame.addEventListener('load', dressSolver)
// Se il solver ha finito prima di questo script, il suo "load" è già passato
if (frame.contentDocument.readyState === 'complete' && frame.contentDocument.URL !== 'about:blank') dressSolver()
// Dopo un clic sulla barra il solver non riceve più Ctrl+V: glielo si passa
document.addEventListener('paste', (event) => {
  if (!frame.hidden) overlay.paste(event.clipboardData)
})

// Il tasto Indietro di Android: lo gestisce lo strumento, o chiude la sua finestra aperta
window.goBack = () => {
  const own = document.querySelector('dialog[open]')
  if (own) {
    own.close()
    return true
  }
  const tool = document.querySelector('iframe:not([hidden])')
  if (tool.contentWindow.goBack) return tool.contentWindow.goBack()
  const dialog = tool.contentDocument.querySelector('dialog[open]')
  dialog?.close()
  return !!dialog
}

// Senza Tauri è l'app Android: niente tasti rapidi
if (window.__TAURI_INTERNALS__) {
  overlay.say(overlayHello)
  buildSettings()
} else buildPhoneSettings()
