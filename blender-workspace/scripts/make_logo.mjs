// 익산시 로고(public/brand/iksan.png)를 선명한 PNG 로 만든다. 한 번 만들어 두면 다시 실행할 일은 거의 없다.
//   node blender-workspace/scripts/make_logo.mjs blender-workspace/downloads/iksan/logo-capture.png blender-workspace/downloads/iksan/Flag_of_Iksan.svg public/brand/iksan.png
// logo-capture.png 는 쓰려는 로고 모양(심벌 왼쪽, 글자 오른쪽)을 보여 주는 작은 캡처이고, SVG 는 같은 공식 도안이 벡터로 든 파일(위키미디어 공용의 익산시 기)이다.
// 캡처에서 심벌과 글자의 자리를 재고, SVG 에서 심벌과 글자를 크게 그려 같은 배치로 다시 놓는다. 도안 자체는 고치지 않는다.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const [shotPath, svgPath, outPath] = process.argv.slice(2)
const shot = 'data:image/png;base64,' + readFileSync(shotPath).toString('base64')
// 흰 바탕 면을 빼서 투명하게 그린다
let svg = readFileSync(svgPath, 'utf8')
const rect = svg.match(/<path[^>]*id="rect826"[^>]*\/>/s)
if (!rect) throw new Error('SVG 에서 바탕 면을 찾지 못했습니다')
svg = svg.replace(rect[0], '')

const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync)
const port = 9500 + Math.floor(Math.random() * 40)
const chrome = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'logo-'))}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pending = new Map()
ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id) } }
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
await send('Runtime.enable')

const page = async (shot, svg) => {
  const load = (src) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src })
  const pixels = (image, width, height) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, width, height)
    return { canvas, ctx, data: ctx.getImageData(0, 0, width, height).data, width, height }
  }
  const box = (p, test, limit) => {
    const b = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 }
    for (let y = limit?.y0 ?? 0; y < (limit?.y1 ?? p.height); y++) {
      for (let x = limit?.x0 ?? 0; x < (limit?.x1 ?? p.width); x++) {
        const i = (y * p.width + x) * 4
        if (!test(p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3])) continue
        b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x + 1); b.y1 = Math.max(b.y1, y + 1)
      }
    }
    return { ...b, w: b.x1 - b.x0, h: b.y1 - b.y0 }
  }
  const saturation = (r, g, b) => (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b))

  // 1) 캡처: 색이 있는 곳이 심벌, 그 오른쪽의 짙은 회색이 글자
  const shotImage = await load(shot)
  const s = pixels(shotImage, shotImage.width, shotImage.height)
  const inner = { x0: 4, y0: 4, x1: s.width - 4, y1: s.height - 4 }
  const symbolShot = box(s, (r, g, b) => saturation(r, g, b) > 0.35 && Math.max(r, g, b) > 60, inner)
  const wordShot = box(s, (r, g, b) => saturation(r, g, b) < 0.12 && (r + g + b) / 3 < 150, { ...inner, x0: symbolShot.x1 + 2 })

  // 2) 벡터 원본을 크게 그린다. 위에서부터 심벌, 표어, 글자 순으로 떨어져 있으므로 빈 줄로 나눈다
  const vector = await load(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
  const v = pixels(vector, 3600, 2400)
  // 색이 있는 곳 전체가 심벌이다. 회색은 표어(작은 줄)와 글자(큰 줄)인데, 빈 줄로 나눠 가장 키가 큰 묶음을 글자로 본다
  const colored = (r, g, b, a) => a > 40 && saturation(r, g, b) > 0.3
  const grey = (r, g, b, a) => a > 40 && saturation(r, g, b) < 0.12
  const symbol = box(v, colored)
  const bands = []
  for (let y = symbol.y1; y < v.height; y++) {
    let any = false
    for (let x = 0; x < v.width && !any; x += 2) { const i = (y * v.width + x) * 4; any = grey(v.data[i], v.data[i + 1], v.data[i + 2], v.data[i + 3]) }
    if (any && (!bands.length || bands[bands.length - 1].y1 < y)) bands.push({ y0: y, y1: y + 1 })
    else if (any) bands[bands.length - 1].y1 = y + 1
  }
  const big = bands.slice().sort((p, q) => (q.y1 - q.y0) - (p.y1 - p.y0))
  const word = box(v, grey, { y0: big[0].y0, y1: big[0].y1, x0: 0, x1: v.width })

  // 3) 캡처와 같은 배치로 다시 놓는다(심벌 높이를 기준으로 비율을 맞춘다)
  const unit = symbol.h / symbolShot.h
  const wordScale = (wordShot.h * unit) / word.h
  const wordX = (wordShot.x0 - symbolShot.x0) * unit
  const wordY = (wordShot.y0 - symbolShot.y0) * unit
  const width = Math.ceil(Math.max(symbol.w, wordX + word.w * wordScale))
  const top = Math.min(0, wordY)
  const height = Math.ceil(Math.max(symbol.h, wordY + word.h * wordScale) - top)
  const out = document.createElement('canvas')
  const scale = 1400 / width
  out.width = 1400
  out.height = Math.ceil(height * scale)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.scale(scale, scale)
  ctx.drawImage(v.canvas, symbol.x0, symbol.y0, symbol.w, symbol.h, 0, -top, symbol.w, symbol.h)
  ctx.drawImage(v.canvas, word.x0, word.y0, word.w, word.h, wordX, wordY - top, word.w * wordScale, word.h * wordScale)
  return { png: out.toDataURL('image/png'), size: [out.width, out.height], symbolShot, wordShot, bands: bands.map((band) => band.y1 - band.y0), symbol, word, wordScale }
}
const reply = await send('Runtime.evaluate', { expression: `(${page})(${JSON.stringify(shot)}, ${JSON.stringify(svg)})`, returnByValue: true, awaitPromise: true })
const value = reply.result?.value
if (!value) console.log(JSON.stringify(reply).slice(0, 1500))
else {
  writeFileSync(outPath, Buffer.from(value.png.split(',')[1], 'base64'))
  delete value.png
  console.log(JSON.stringify(value))
}
ws.close(); chrome.kill(); process.exit(0)
