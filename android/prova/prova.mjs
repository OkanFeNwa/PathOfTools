import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const adb = (args) => execSync('adb ' + args).toString()
const shot = (name) => execSync(`adb exec-out screencap -p > ${name}.png`, { shell: '/bin/bash' })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const [page] = await (await fetch('http://127.0.0.1:9333/json')).json()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let n = 0
const run = (expression) =>
  new Promise((resolve) => {
    const id = ++n
    const read = ({ data }) => {
      const message = JSON.parse(data)
      if (message.id !== id) return
      ws.removeEventListener('message', read)
      resolve(message.result.result?.value ?? message.result)
    }
    ws.addEventListener('message', read)
    const params = { expression, awaitPromise: true, returnByValue: true, replMode: true, userGesture: true }
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params }))
  })

await run(`const solver = () => document.querySelector('#temple').contentDocument; 1`)
shot('1-avvio')
assert.equal(await run(`document.querySelector('iframe:not([hidden])').id`), 'poe2db')
await run(`document.querySelector('[data-tool=temple]').click(); 1`)
await wait(1000)
assert.match(await run('solver().body.innerText'), /1 \/ 81/)

// Anche un file che non esiste porta la regola di sicurezza
assert.match(await run(`await fetch('/temple/manca.mjs').then((r) => r.status + ' ' + r.headers.get('content-security-policy'))`), /^404 default-src 'self'/)

// Il pulsante di caricamento apre davvero il selettore di Android
await run(`solver().querySelector('[data-act="capture"]').click(); await new Promise(r => setTimeout(r, 1500)); 1`)
shot('2-carica')
await run(`solver().querySelector('[data-shot="upload"]').click(); 1`)
await wait(4000)
shot('3-selettore')
assert.match(adb('shell dumpsys activity activities').match(/topResumedActivity.*/)?.[0] ?? '', /documentsui|photopicker/)
adb('shell input keyevent BACK')
await wait(2000)

// Riconoscimento con l'immagine consegnata allo stesso campo file
const image = readFileSync('tempio.webp').toString('base64')
const tiles = await run(`
  const bytes = Uint8Array.from(atob('${image}'), c => c.charCodeAt())
  const files = new DataTransfer()
  files.items.add(new File([bytes], 'foto.webp', { type: 'image/webp' }))
  const input = solver().querySelector('#modal input[type=file]')
  input.files = files.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  for (let i = 0; i < 100 && solver().querySelector('#modal').open; i++) await new Promise(r => setTimeout(r, 300));
  [...solver().querySelectorAll('.cell')].map(x => x.title || x.getAttribute('aria-label')).filter(t => t && !/Empty/.test(t))`)
shot('4-riconosciuto')
console.log(tiles)
assert.ok(tiles.includes('D1 · Garrison I') && tiles.includes('H3 · Architect\'s Chamber'))

// Indietro chiude la finestra senza uscire. Sull'emulatore carico il tasto può andare perso: si ripete solo se è ancora aperta
await run(`solver().querySelector('[data-act="capture"]').click(); 1`)
await wait(1500)
assert.equal(await run(`solver().querySelector('#modal').open`), true)
for (let i = 0; i < 3 && (await run(`solver().querySelector('#modal').open`)); i++) {
  adb('shell input keyevent BACK')
  await wait(2000)
}
assert.equal(await run(`solver().querySelector('#modal').open`), false)

// Il database si apre, trova un unico e Indietro chiude solo la scheda
await run(`document.querySelector('[data-tool=poe2db]').click(); const db = () => document.querySelector('#poe2db').contentDocument;
  for (let i = 0; i < 100 && !db()?.querySelector('.tiles a'); i++) await new Promise(r => setTimeout(r, 200)); 1`)
await wait(2500)
shot('6-database')
await run(`db().querySelector('#search').value = "death's harp"; db().querySelector('#search').dispatchEvent(new Event('input'));
  db().querySelector('.items button').click(); 1`)
await wait(1000)
shot('7-scheda')
assert.match(await run(`db().querySelector('#item').innerText`), /Dualstring Bow[^]*Critical Damage Bonus/)
assert.ok(await run(`db().querySelector('#item img').naturalWidth`))
adb('shell input keyevent BACK')
await wait(1500)
assert.equal(await run(`db().querySelector('#item').open`), false)

// Una gemma con i suoi livelli e l'albero delle passive; Indietro torna alla pagina di prima
const open = async (hash, name) => {
  await run(`document.querySelector('#poe2db').contentWindow.location.hash = '${hash}'; 1`)
  await wait(3500)
  shot(name)
}
await open('skill-gems', '8-gemme')
await run(`[...db().querySelectorAll('.items button')].find(x => /^Fireball/.test(x.textContent)).click(); 1`)
await wait(1500)
shot('9-gemma')
assert.match(await run(`db().querySelector('#item').innerText`), /266 to 399/)
adb('shell input keyevent BACK')
await wait(1000)
await open('passive-tree', '10-albero')
assert.match(await run(`db().querySelector('#count').textContent`), /^\d{4} passive/)
adb('shell input keyevent BACK')
await wait(2000)
assert.equal(await run(`db().querySelector('h1').textContent`), 'Skill Gems')
await run(`document.querySelector('[data-tool=temple]').click(); 1`)

// Le impostazioni: versione, opzioni del solver, controllo degli aggiornamenti; Indietro le chiude
await run(`document.querySelector('#overlay-gear').click(); 1`)
await wait(1000)
shot('15-impostazioni')
assert.equal(await run(`document.querySelector('#overlay-app').textContent`), 'App: 999.0.0')
await run(`document.querySelector('[data-check]').click(); 1`)
await wait(2500)
shot('16-controllo')
assert.equal(await run('location.pathname'), '/index.html')
adb('shell input keyevent BACK')
await wait(1000)
assert.equal(await run(`!document.querySelector('dialog[open]')`), true)
await run(`document.querySelector('#overlay-gear').click(); document.querySelector('[data-solver]').click(); 1`)
await wait(1000)
assert.match(await run(`solver().querySelector('#modal[open]').innerText`), /Snake/)
shot('17-solver')
adb('shell input keyevent BACK')
await wait(1000)

// I collegamenti si aprono fuori dall'app, che resta al suo posto
await run(`solver().querySelector('a[href*="github.com"]').click(); 1`)
await wait(4000)
shot('5-collegamento')
assert.doesNotMatch(adb('shell dumpsys activity activities').match(/topResumedActivity.*/)?.[0] ?? '', /pathoftools/)
assert.equal(await run('location.pathname'), '/index.html')
ws.close()
console.log('Tutto a posto')
