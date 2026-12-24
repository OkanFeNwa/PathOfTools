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
assert.match(await run('document.body.innerText'), /PoE2DB\s+In arrivo/)
assert.match(await run('solver().body.innerText'), /1 \/ 81/)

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
const titles = await run(`
  const bytes = Uint8Array.from(atob('${image}'), c => c.charCodeAt())
  const files = new DataTransfer()
  files.items.add(new File([bytes], 'foto.webp', { type: 'image/webp' }))
  const input = solver().querySelector('#modal input[type=file]')
  input.files = files.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  for (let i = 0; i < 100 && !solver().querySelector('.capture-preview'); i++) await new Promise(r => setTimeout(r, 300));
  [...solver().querySelectorAll('#modal [title]')].map(x => x.title).filter(t => !/Empty/.test(t))`)
shot('4-riconosciuto')
console.log(titles)
assert.ok(titles.includes('D1 · Royal Access Chamber') && titles.includes('Quipolatl'))
assert.ok(!titles.some((t) => /Check/.test(t)))

// Indietro chiude la finestra senza uscire
adb('shell input keyevent BACK')
await wait(1500)
assert.equal(await run(`solver().querySelector('#modal').open`), false)

// I collegamenti si aprono fuori dall'app, che resta al suo posto
await run(`solver().querySelector('a[href*="github.com"]').click(); 1`)
await wait(4000)
shot('5-collegamento')
assert.doesNotMatch(adb('shell dumpsys activity activities').match(/topResumedActivity.*/)?.[0] ?? '', /pathoftools/)
assert.equal(await run('location.pathname'), '/index.html')
ws.close()
console.log('Tutto a posto')
