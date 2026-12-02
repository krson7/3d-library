// 웹 코드의 치수와 배치를 Blender가 읽을 수 있게 layout.json 으로 내보낸다.
// 개발 서버(npm run dev)가 켜져 있어야 한다.  실행: node blender-workspace/scripts/export_layout.mjs
// constants.ts 나 logic/layout.ts 를 고쳤다면 Blender 에셋을 다시 만들기 전에 먼저 실행한다.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const output = path.join(here, '..', 'layout.json')
const server = process.argv[2] ?? 'http://localhost:5173'
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)
const port = 9340
const chrome = spawn(
  browser,
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'layout-'))}`, '--no-first-run', 'about:blank'],
  { stdio: 'ignore' },
)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pending = new Map()
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  }
}
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })

await send('Page.enable')
await send('Page.navigate', { url: server })
await sleep(2500)
// 개발 서버가 내주는 모듈을 그대로 불러 계산하므로 웹과 완전히 같은 값이 나온다
const expression = `(async () => {
  const constants = await import('/src/constants.ts')
  const { computeLayout } = await import('/src/logic/layout.ts')
  const { works } = await import('/src/data/works.ts')
  return JSON.stringify({
    constants: { ...constants },
    works: works.map((w) => ({ id: w.id, color: w.color })),
    layouts: {
      wide: computeLayout(works.length, 1440, 900),
      compact: computeLayout(works.length, 390, 844),
    },
  })
})()`
const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
ws.close()
chrome.kill()

const value = reply.result?.result?.value
if (!value) {
  console.error('내보내기 실패:', JSON.stringify(reply.result?.exceptionDetails ?? reply, null, 2))
  process.exit(1)
}
writeFileSync(output, JSON.stringify(JSON.parse(value), null, 2))
console.log('저장:', output)
process.exit(0)
