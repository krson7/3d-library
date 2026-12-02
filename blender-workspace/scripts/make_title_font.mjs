// 첫 화면의 3D 글자에 쓸 글꼴 파일(public/fonts/title.typeface.json)을 만든다.
// 실행: node blender-workspace/scripts/make_title_font.mjs
//
// 한글 글꼴은 통째로 쓰기엔 너무 커서(수 MB), 화면에 띄울 글자만 골라 담는다.
// 글자는 src/constants.ts 의 SITE 에 적힌 글에서 모으므로, 그 글을 바꿨다면 이 스크립트를 다시 실행해야 한다.
// 글꼴: 나눔명조 ExtraBold (SIL Open Font License. 라이선스 전문은 public/fonts/NanumMyeongjo-OFL.txt)
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import opentype from 'opentype.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const project = path.join(here, '..', '..')
const source = path.join(project, 'public', 'fonts', 'NanumMyeongjo-ExtraBold.ttf')
const output = path.join(project, 'public', 'fonts', 'title.typeface.json')

const constants = readFileSync(path.join(project, 'src', 'constants.ts'), 'utf8')
const site = constants.match(/export const SITE = \{[\s\S]*?\n\} as const/)
if (!site) throw new Error('src/constants.ts 에서 SITE 를 찾지 못했습니다.')
const wanted = new Set([...site[0].matchAll(/'([^']*)'/g)].flatMap((m) => [...m[1]]))
wanted.delete(' ')

// 글자의 윤곽선을 three.js 가 읽는 형식(typeface.json)으로 옮긴다. three.js 의 TTFLoader 와 같은 방식이다
const file = readFileSync(source)
const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
const scale = 100000 / ((font.unitsPerEm || 2048) * 72)
const round = Math.round
const glyphs = {}
const missing = []
for (const char of wanted) {
  const glyph = font.charToGlyph(char)
  if (!glyph || glyph.index === 0) {
    missing.push(char)
    continue
  }
  let outline = ''
  for (const command of glyph.path.commands) {
    const type = command.type.toLowerCase()
    outline += (type === 'c' ? 'b' : type) + ' '
    if (command.x !== undefined) outline += round(command.x * scale) + ' ' + round(command.y * scale) + ' '
    if (command.x1 !== undefined) outline += round(command.x1 * scale) + ' ' + round(command.y1 * scale) + ' '
    if (command.x2 !== undefined) outline += round(command.x2 * scale) + ' ' + round(command.y2 * scale) + ' '
  }
  glyphs[char] = { ha: round(glyph.advanceWidth * scale), x_min: round(glyph.xMin * scale), x_max: round(glyph.xMax * scale), o: outline }
}
if (missing.length) throw new Error('글꼴에 없는 글자: ' + missing.join(' '))
const subset = {
  glyphs,
  familyName: font.getEnglishName('fullName'),
  ascender: round(font.ascender * scale),
  descender: round(font.descender * scale),
  underlinePosition: font.tables.post.underlinePosition,
  underlineThickness: font.tables.post.underlineThickness,
  boundingBox: { xMin: font.tables.head.xMin, xMax: font.tables.head.xMax, yMin: font.tables.head.yMin, yMax: font.tables.head.yMax },
  resolution: 1000,
}
writeFileSync(output, JSON.stringify(subset))
console.log(`저장: ${output} (${Object.keys(glyphs).join('')}, ${Math.round(JSON.stringify(subset).length / 1024)}KB)`)
