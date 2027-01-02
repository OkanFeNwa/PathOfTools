// Controlla l'exe già avviato con la porta di debug 9333, su un PC senza Git né Node.js
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let page
for (let i = 0; i < 60 && !page; i++) {
  await wait(1000)
  const pages = await fetch('http://127.0.0.1:9333/json').then((r) => r.json(), () => [])
  page = pages.find((p) => p.type === 'page' && p.url.includes('tauri.localhost'))
}
assert.ok(page, "l'app non si è aperta")
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let n = 0
const send = (method, params) =>
  new Promise((resolve) => {
    const id = ++n
    const read = ({ data }) => {
      const message = JSON.parse(data)
      if (message.id !== id) return
      ws.removeEventListener('message', read)
      resolve(message.result)
    }
    ws.addEventListener('message', read)
    ws.send(JSON.stringify({ id, method, params }))
  })
const run = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, replMode: true })).result.value
const shot = async (name) => writeFileSync(name + '.png', Buffer.from((await send('Page.captureScreenshot', {})).data, 'base64'))

await wait(8000)
await shot('1-avvio')
assert.equal(await run(`document.querySelector('iframe:not([hidden])').id`), 'poe2db')
await run(`document.querySelector('[data-tool=temple]').click(); 1`)
await wait(1000)
assert.match(await run(`document.querySelector('#temple').contentDocument.body.innerText`), /1 \/ 81/)
assert.equal(await run(`document.querySelector('#temple').classList.contains('ready')`), true)

// Anche per un file che non esiste (qui Tauri risponde con la pagina iniziale) c'è la regola di sicurezza
assert.match(await run(`await fetch('/temple/manca.mjs').then((r) => r.headers.get('content-security-policy'))`), /^default-src 'self'/)
await run(`document.querySelector('dialog[open]')?.close(); document.querySelector('#overlay-gear').click(); 1`)
await wait(1500)
await run(`document.querySelector('[data-update="check"]').click(); 1`)
await wait(6000)
await shot('2-impostazioni')
const settings = await run(`document.querySelector('dialog[open]').innerText`)
console.log(settings)
assert.match(settings, /Il solver si aggiorna insieme all’app/)
assert.doesNotMatch(settings, /git|node/i)
console.log('Tutto a posto')
process.exit(0)
