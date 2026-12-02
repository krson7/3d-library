import { CanvasTexture, SRGBColorSpace } from 'three'
import { RECORD, SITE, TEXTURE } from '../constants'
import type { Work } from '../data/works'

// 책 표지를 이미지 파일 없이 캔버스에 직접 그린다.
// 여섯 권이 한 시리즈로 보이도록 같은 짜임을 쓴다: 표지 색 한 가지 + 흰 글자.
//   앞표지  위쪽에 책의 갈래와 학교 이름, 큰 제목과 한 줄 설명, 아래쪽에 큰 번호
//   책등    번호, 제목, 짧은 줄
//   뒤표지  학교 이름
// 같은 그림을 두 군데서 쓴다: 3D 책에 입히는 표지 그림(makeJacketArt)과, 펼쳐 읽는 화면의 표지(makeCoverImage).

export type JacketArt = { map: CanvasTexture; foil: CanvasTexture }

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return [canvas, canvas.getContext('2d')!] as const
}

/** 캔버스를 질감으로 바꾼다. Blender 에셋에 붙이므로 그 UV 방향(glTF 규칙)에 맞춰 뒤집지 않는다. */
function toTexture(canvas: HTMLCanvasElement, color: boolean) {
  const texture = new CanvasTexture(canvas)
  if (color) texture.colorSpace = SRGBColorSpace
  texture.anisotropy = TEXTURE.anisotropy
  texture.flipY = false
  return texture
}

/** 종이의 결: 완전히 고른 색은 가짜처럼 보여서, 가는 올 무늬와 미세한 잡티를 얹는다. */
function grain(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const [tile, tileCtx] = createCanvas(3, 3)
  tileCtx.fillStyle = 'rgba(255,255,255,0.03)'
  tileCtx.fillRect(0, 0, 1, 3)
  tileCtx.fillStyle = 'rgba(0,0,0,0.045)'
  tileCtx.fillRect(0, 2, 3, 1)
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')!
  ctx.fillRect(0, 0, width, height)

  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * TEXTURE.grain
    data[i] += n
    data[i + 1] += n
    data[i + 2] += n
  }
  ctx.putImageData(image, 0, 0)
}

/** 오래 꽂아 둔 책의 얼룩덜룩함: 넓게 번진 밝고 어두운 얼룩을 옅게 얹는다(큰 얼룩과 작은 얼룩 두 겹). */
function mottle(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  for (const [cells, strength] of TEXTURE.mottle) {
    const rows = Math.max(2, Math.round((cells * height) / width))
    const [small, smallCtx] = createCanvas(cells, rows)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cells; x++) {
        const v = Math.random() * 2 - 1
        smallCtx.fillStyle = v < 0 ? `rgba(0,0,0,${-v * strength})` : `rgba(255,255,255,${v * strength * 0.6})`
        smallCtx.fillRect(x, y, 1, 1)
      }
    }
    // 작은 그림을 크게 늘려 그리면 칸들이 부드럽게 번져 얼룩이 된다
    ctx.drawImage(small, 0, 0, width, height)
  }
}

/** 네모난 면의 가장자리를 안쪽으로 갈수록 옅어지게 어둡힌다(손때, 둥근 면의 그늘). sides 로 어느 변에 넣을지 고른다. */
function shadeEdges(
  ctx: CanvasRenderingContext2D,
  [x, y, w, h]: readonly [number, number, number, number],
  depth: number,
  alpha: number,
  sides = 'lrtb',
) {
  const strip = (x0: number, y0: number, x1: number, y1: number, rect: readonly [number, number, number, number]) => {
    const shade = ctx.createLinearGradient(x0, y0, x1, y1)
    shade.addColorStop(0, `rgba(0,0,0,${alpha})`)
    shade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = shade
    ctx.fillRect(...rect)
  }
  if (sides.includes('l')) strip(x, 0, x + depth, 0, [x, y, depth, h])
  if (sides.includes('r')) strip(x + w, 0, x + w - depth, 0, [x + w - depth, y, depth, h])
  if (sides.includes('t')) strip(0, y, 0, y + depth, [x, y, w, depth])
  if (sides.includes('b')) strip(0, y + h, 0, y + h - depth, [x, y + h - depth, w, depth])
}

const pad = (n: number) => String(n).padStart(2, '0')
const font = (weight: number, size: number) => `${weight} ${size}px ${TEXTURE.font}`

/** 한글·한자·숫자로만 된 제목인지. 그런 제목은 책등에 한 글자씩 세로로 쌓아 쓴다(우리나라 책의 책등처럼). */
const isStackable = (title: string) => /^[ㄱ-ㆎ가-힣一-鿿\d\s]+$/.test(title)

/** 낱말 단위로 줄을 나눈다. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last && ctx.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

const DISPLAY = '"Playfair Display", "Nanum Myeongjo", serif'

/** 꾸민 표지의 앞면: 위에 색 띠(갈래와 학교 이름), 큰 세리프 제목, 아래에 번호 블록. */
function drawStyledFront(ctx: CanvasRenderingContext2D, w: number, work: Work, index: number) {
  const { ink, band } = work.style!
  const margin = 66
  ctx.fillStyle = band
  ctx.fillRect(0, 0, w, 168)
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.font = font(800, 27)
  ctx.fillText(work.label, margin, 102)
  ctx.textAlign = 'right'
  ctx.font = font(500, 24)
  ctx.fillText(SITE.school, w - margin, 102)

  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  let size = 124
  let lines: string[] = []
  for (; size >= 60; size -= 6) {
    ctx.font = `900 ${size}px ${DISPLAY}`
    lines = wrap(ctx, work.title, w - margin * 2)
    if (lines.length <= 3 && lines.every((line) => ctx.measureText(line).width <= w - margin * 2)) break
  }
  let y = 232 + size
  for (const line of lines) {
    ctx.fillText(line, margin, y)
    y += size * 1.04
  }
  ctx.fillRect(margin, y - size * 0.62, 120, 6)
  ctx.font = `italic 600 36px ${DISPLAY}`
  ctx.fillText(work.subtitle, margin, y + 22)

  ctx.fillStyle = band
  ctx.fillRect(margin, 716, 218, 218)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.font = `900 132px ${DISPLAY}`
  ctx.fillText(pad(index + 1), margin + 109, 872)
  ctx.fillStyle = ink
  ctx.fillRect(margin + 240, 928, w - margin * 2 - 240, 6)
}

/** 꾸민 표지의 책등: 위에 가는 색 띠, 눕힌 큰 세리프 제목, 아래에 번호가 든 색 블록. */
function drawStyledSpine(ctx: CanvasRenderingContext2D, w: number, work: Work, index: number) {
  const { ink, band } = work.style!
  ctx.fillStyle = band
  ctx.fillRect(0, 0, w, 40)
  ctx.fillRect(0, 806, w, 194)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `900 ${w * 0.46}px ${DISPLAY}`
  ctx.fillText(pad(index + 1), w / 2, 905)

  ctx.fillStyle = ink
  ctx.save()
  ctx.translate(w / 2, 40 + (806 - 40) / 2)
  ctx.rotate(Math.PI / 2)
  ctx.font = `900 ${w * 0.5}px ${DISPLAY}`
  const fit = Math.min(1, 690 / ctx.measureText(work.title).width)
  ctx.scale(fit, fit)
  ctx.fillText(work.title, 0, w * 0.03)
  ctx.restore()
}

// 아래 세 함수는 한 면을 "높이 1000, 폭 w"인 좌표로 그린다. 바탕색은 이미 칠해져 있다.

/** 앞표지. picture 를 주면 그 그림으로 꽉 채우고 글자는 찍지 않는다. */
function drawFront(ctx: CanvasRenderingContext2D, w: number, work: Work, index: number, picture?: CanvasImageSource | null) {
  if (picture) {
    const size = picture as { width: number; height: number }
    const scale = Math.max(w / size.width, 1000 / size.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, w, 1000)
    ctx.clip()
    ctx.drawImage(picture, (w - size.width * scale) / 2, (1000 - size.height * scale) / 2, size.width * scale, size.height * scale)
    ctx.restore()
    return
  }
  if (work.style) return drawStyledFront(ctx, w, work, index)
  const margin = 66
  ctx.fillStyle = TEXTURE.ink
  ctx.textBaseline = 'alphabetic'

  // 위쪽: 책의 갈래(왼쪽)와 학교 이름(오른쪽), 그 아래 가는 줄
  ctx.textAlign = 'left'
  ctx.font = font(700, 27)
  ctx.fillText(work.label, margin, 108)
  ctx.textAlign = 'right'
  ctx.globalAlpha = 0.8
  ctx.font = font(500, 24)
  ctx.fillText(SITE.school, w - margin, 108)
  ctx.globalAlpha = 0.55
  ctx.fillRect(margin, 134, w - margin * 2, 2)
  ctx.globalAlpha = 1

  // 큰 제목: 세 줄 안에 들어오도록 글자 크기를 맞춘다
  ctx.textAlign = 'left'
  let size = 112
  let lines: string[] = []
  for (; size >= 60; size -= 6) {
    ctx.font = font(800, size)
    lines = wrap(ctx, work.title, w - margin * 2)
    if (lines.length <= 3 && lines.every((line) => ctx.measureText(line).width <= w - margin * 2)) break
  }
  const pitch = size * 1.16
  let y = 300
  for (const line of lines) {
    ctx.fillText(line, margin, y)
    y += pitch
  }
  ctx.globalAlpha = 0.9
  ctx.font = font(500, 33)
  ctx.fillText(work.subtitle, margin, y - pitch + size * 0.72)
  ctx.globalAlpha = 1

  // 아래쪽: 옅은 큰 번호
  ctx.textAlign = 'right'
  ctx.globalAlpha = 0.24
  ctx.font = font(800, 330)
  ctx.fillText(pad(index + 1), w - margin + 14, 938)
  ctx.globalAlpha = 1
}

/** 책등: 위에서부터 번호, 제목, 짧은 줄. */
function drawSpine(ctx: CanvasRenderingContext2D, w: number, work: Work, index: number) {
  if (work.style) return drawStyledSpine(ctx, w, work, index)
  const cx = w / 2
  ctx.fillStyle = TEXTURE.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font(800, w * 0.4)
  ctx.fillText(pad(index + 1), cx, 112)
  ctx.globalAlpha = 0.55
  ctx.fillRect(w * 0.26, 168, w * 0.48, 2.5)
  ctx.globalAlpha = 1

  const start = 214
  const room = 840 - start
  if (isStackable(work.title)) {
    // 한 글자씩 세로로 쌓는다. 띄어쓰기는 반 칸만 띈다
    const chars = [...work.title.trim()]
    const steps = chars.reduce((sum, ch) => sum + (ch === ' ' ? 0.45 : 1), 0)
    const size = Math.min(w * 0.5, room / (steps * 1.14))
    const pitch = size * 1.14
    ctx.font = font(800, size)
    let y = start + (room - steps * pitch) / 2 + pitch / 2
    for (const ch of chars) {
      if (ch === ' ') {
        y += pitch * 0.45
        continue
      }
      ctx.fillText(ch, cx, y)
      y += pitch
    }
  } else {
    // 눕혀서 위에서 아래로 읽히게 쓴다
    ctx.save()
    ctx.translate(cx, start + room / 2)
    ctx.rotate(Math.PI / 2)
    ctx.font = font(800, w * 0.4)
    const fit = Math.min(1, room / ctx.measureText(work.title).width)
    ctx.scale(fit, fit)
    ctx.fillText(work.title, 0, w * 0.02)
    ctx.restore()
  }

  ctx.globalAlpha = 0.8
  ctx.fillRect(w * 0.34, 902, w * 0.32, 5)
  ctx.globalAlpha = 1
}

/** 뒤표지: 아래쪽에 학교 이름만. */
function drawBack(ctx: CanvasRenderingContext2D, w: number, work: Work) {
  ctx.fillStyle = work.style?.ink ?? TEXTURE.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.globalAlpha = 0.75
  ctx.font = font(600, 26)
  ctx.fillText(`${SITE.region} ${SITE.school}`, w / 2, 920)
  ctx.globalAlpha = 1
}

/**
 * 3D 책에 입히는 표지 그림: 뒤표지 · 책등 · 앞표지가 이어진 한 장(책을 펼쳐 엎어 놓은 모양).
 * 실제 책 모델의 표지 자리에 이 그림이 입혀지고, 그 위에 모서리의 닳은 자국이 얹힌다(objects/assets.ts 의 workBookShader).
 *
 * spans 는 그림에서 각 면이 차지하는 자리로, Blender가 책 모델에서 읽어 에셋에 적어 준다:
 *   [뒤표지 시작, 끝, 책등 시작, 끝, 앞표지 시작, 끝, 책 아래쪽, 위쪽]  (가로·세로 모두 0~1)
 * picture 를 주면 앞표지를 그 그림으로 채운다.
 */
export function makeJacketArt(
  work: Work,
  index: number,
  spans: readonly number[],
  width: number,
  picture?: CanvasImageSource | null,
): JacketArt {
  const [back0, back1, spine0, spine1, front0, front1, bottom, top] = spans
  // 책에 입혔을 때 가로세로가 같은 비율로 찍히도록 세로 크기를 정한다(앞표지의 실제 크기 기준)
  const height = Math.round((width * (front1 - front0) * RECORD.height) / ((top - bottom) * RECORD.width))
  const y0 = (1 - top) * height
  const tall = (top - bottom) * height
  // 각 면 안에서는 책 높이를 1000으로 본 좌표로 그린다
  const unit = tall / 1000
  const [canvas, ctx] = createCanvas(width, height)

  ctx.fillStyle = work.style?.paper ?? work.color
  ctx.fillRect(0, 0, width, height)
  mottle(ctx, width, height)
  // 표지는 가장자리로 갈수록 손때가 묻어 어둡고, 책등은 둥글어서 양 끝이 그늘진다
  for (const [u0, u1] of [[back0, back1], [front0, front1]]) {
    const w = (u1 - u0) * width
    shadeEdges(ctx, [u0 * width, y0, w, tall], w * TEXTURE.coverShade[0], TEXTURE.coverShade[1])
  }
  const spineWidth = (spine1 - spine0) * width
  shadeEdges(ctx, [spine0 * width, y0, spineWidth, tall], spineWidth * TEXTURE.spineShade[0], TEXTURE.spineShade[1], 'lr')
  grain(ctx, width, height)

  /** 한 면을 그린다. draw 가 받는 w 는 그 면의 폭이다(높이는 언제나 1000). */
  const area = (u0: number, u1: number, draw: (w: number) => void) => {
    ctx.save()
    ctx.translate(u0 * width, y0)
    ctx.scale(unit, unit)
    draw(((u1 - u0) * width) / unit)
    ctx.restore()
  }
  area(back0, back1, (w) => drawBack(ctx, w, work))
  area(spine0, spine1, (w) => drawSpine(ctx, w, work, index))
  area(front0, front1, (w) => drawFront(ctx, w, work, index, picture))

  // 금박 자리 그림: 지금 표지에는 금박이 없어 전부 비어 있다(셰이더가 이 그림을 읽으므로 자리는 남겨 둔다)
  const [foil, foilCtx] = createCanvas(Math.max(4, Math.round(width * TEXTURE.foilScale)), Math.max(4, Math.round(height * TEXTURE.foilScale)))
  foilCtx.fillStyle = '#000000'
  foilCtx.fillRect(0, 0, foil.width, foil.height)
  return { map: toTexture(canvas, true), foil: toTexture(foil, false) }
}

const coverImages = new Map<string, string>()

/**
 * 펼쳐 읽는 화면에서 쓰는 앞표지 그림(주소 문자열). 3D 책의 앞표지와 같은 그림이라,
 * 3D 책이 도착한 자리에서 이 그림으로 바뀌어도 이어져 보인다.
 */
export function makeCoverImage(work: Work, index: number, picture?: CanvasImageSource | null): string {
  const key = `${work.id}|${work.title}|${work.color}|${work.style?.paper ?? ''}|${work.style?.band ?? ''}|${picture ? 'picture' : ''}`
  const cached = coverImages.get(key)
  if (cached) return cached
  const height = TEXTURE.coverHeight
  const width = Math.round((height * RECORD.width) / RECORD.height)
  const [canvas, ctx] = createCanvas(width, height)
  ctx.fillStyle = work.style?.paper ?? work.color
  ctx.fillRect(0, 0, width, height)
  mottle(ctx, width, height)
  shadeEdges(ctx, [0, 0, width, height], width * TEXTURE.coverShade[0], TEXTURE.coverShade[1])
  grain(ctx, width, height)
  ctx.scale(height / 1000, height / 1000)
  drawFront(ctx, (width / height) * 1000, work, index, picture)
  const url = canvas.toDataURL('image/jpeg', 0.9)
  coverImages.set(key, url)
  return url
}
