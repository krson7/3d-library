// 색, 시간, 거리 등 조정 가능한 모든 숫자를 이 파일 한 곳에 모은다.

const DEG = Math.PI / 180

export const SITE = {
  /**
   * 사이트의 이름. 첫 화면에 익산시 로고와 학교 이름이 떠올랐다 사라지고(TITLE), 화면 구석과 책 표지에도 적힌다.
   * 학교 이름을 바꿨다면 첫 화면 글자용 글꼴을 다시 만들어야 한다: node blender-workspace/scripts/make_title_font.mjs
   */
  region: '익산시',
  school: '이리북초등학교',
} as const

export const COLORS = {
  /** 3D 화면이 뜨기 전에 보이는 바탕색 */
  background: '#b9b0a2',
  /** 수납장의 철제 받침 */
  steel: '#1b1b1d',
  /** 조명을 구울 때 쓰는 빛의 색: 펜던트 조명, 창으로 들어오는 낮 빛, 창밖 풍경이 내는 빛, 벽의 햇빛 무늬 */
  lampGlow: '#ffd9a0',
  daylight: '#e3e2dc',
  windowGlow: '#9fd0f4',
  sunlight: '#fff0d2',
} as const

export const CAMERA = {
  fov: 35,
  near: 0.1,
  far: 60,
  /** 카메라가 장면에 이보다 가까이 가지 않는다 */
  minDistance: 6,
  /** 마우스 위치에 따른 최대 기울기(라디안) */
  maxTilt: 3 * DEG,
  /** 기울기·거리 변화가 따라붙는 속도(클수록 빠름) */
  damping: 4,
  /** 화면에 담을 장면의 세로 절반 높이 */
  frameHalfHeight: 1.98,
  /** 수납장 양옆으로 보여 줄 벽의 폭(넓은 화면 / 좁은 화면) */
  frameSideMargin: 2.0,
  compactFrameSideMargin: 0.22,
  /** 마우스를 따라 카메라가 좌우·상하로 살짝 움직이는 거리(깊이감) */
  swayX: 0.12,
  swayY: 0.07,
  /** 마우스를 올렸을 때 다가가는 비율 */
  hoverDolly: 0.985,
} as const

/** Blender에서 만든 에셋(blender-workspace/scripts/build_assets.py 가 이 파일의 값을 읽어 만든다) */
export const ASSETS = {
  url: '/models/room.glb',
  anisotropy: 16,
  /** 창밖 풍경 그림(Blender가 실제 야외 사진에서 잘라 만든다)과 그 밝기 */
  windowView: '/models/window_view.jpg',
  windowViewBrightness: 2.0,
  /**
   * 광택 가리기의 기준 밝기. 구운 빛이 이보다 어두운 곳(수납장 안, 가구 밑)은 그만큼 주변 반사도 줄인다.
   * 가려진 곳에 밝은 방이 그대로 비쳐 뿌옇게 뜨는 것을 막는다
   */
  openLight: 0.5,
  /** 식물 잎의 색에 곱하는 값(빨강, 초록, 파랑). 사진 질감의 초록을 조금 더 생생하게 한다 */
  leafBoost: [0.9, 1.16, 0.8] as [number, number, number],
  glassOpacity: 0.05,
  /** 질감이 이음매 없이 반복되어야 하는 재질 */
  tiled: ['Wall', 'Cabinet_Wood', 'Cabinet_Back', 'Wood_Floor', 'Wainscot', 'Trim', 'Window_Trim'],
  /** 구운 조명 그림. 넓은 화면용과 좁은 화면용이 따로 있다(소품은 넓은 화면에만 있다) */
  lightmaps: {
    room: { wide: '/models/lightmap_room_wide.jpg', compact: '/models/lightmap_room_compact.jpg' },
    set: { wide: '/models/lightmap_set_wide.jpg', compact: '/models/lightmap_set_compact.jpg' },
    works: { wide: '/models/lightmap_works_wide.jpg', compact: '/models/lightmap_works_compact.jpg' },
    props: '/models/lightmap_props_wide.jpg',
  },
  /** 구운 조명 그림에 저장된 값의 최대 밝기(Blender 스크립트와 같은 값) */
  lightmapRange: 6,
  /** 구운 조명의 세기 조절(1이면 Blender에서 계산한 그대로) */
  lightmapStrength: 1,
  /** 조명을 구운 물체가 받는 주변 반사(광택)의 세기. 퍼지는 빛은 구운 그림에만 있다 */
  bakedEnvIntensity: 1,
} as const

/** 첫 화면: 방 전체 위로 이름이 조용히 떠올랐다 사라지고(TITLE), 그 뒤 책 쪽으로 다가간다 */
export const INTRO = {
  /** 다가가기 시작할 때까지 기다리는 시간(초). 이름이 사라지기 시작하는 때(TITLE 의 시간들을 더한 값)에 맞춘다 */
  delay: 3.3,
  /** 다가가는 데 걸리는 시간(초) */
  duration: 2.8,
  ease: 'power2.inOut',
  /** 다 다가간 뒤 이만큼(초) 지나면 책 한 권을 저절로 꺼내 첫 장을 펼친다: 몇 번째 책인지(0이 첫 책, -1이면 하지 않는다) */
  autoOpenDelay: 1.5,
  autoOpenBook: 0,
} as const

/**
 * 첫 화면의 이름: 익산시 로고(흰 판 위에 원래 색 그대로)와 그 아래 "이리북초등학교"(한 가지 색의 담백한 글자).
 * 요란한 움직임 없이 서서히 나타나 잠시 머물고 서서히 사라진다.
 */
export const TITLE = {
  /** 글꼴 파일(make_title_font.mjs 가 만든다)과 로고 그림(make_logo.mjs 가 만든다) */
  font: '/fonts/title.typeface.json',
  logo: '/brand/iksan.png',
  /** 떠 있는 자리: 수납장 앞으로 나온 거리(z)와, 로고와 글자를 합친 덩어리의 가운데 높이 */
  z: 2.6,
  y: 0.05,
  /** 학교 이름이 화면 폭에서 차지하는 비율(넓은 화면 / 좁은 화면)과, 글자 높이가 화면 높이에서 차지할 수 있는 최대 비율 */
  widthFraction: 0.3,
  compactWidthFraction: 0.62,
  maxHeightFraction: 0.08,
  /** 글자 사이 간격과 두께(글자 크기 대비). 두께는 얇게: 비스듬히 볼 때만 살짝 입체로 보인다 */
  spacing: 0.2,
  depth: 0.16,
  /** 글자의 색: 앞면 / 옆면 */
  color: '#fffaf0',
  sideColor: '#c9a24e',
  /** 글자 아래에 긋는 금색 밑줄: 글자 줄 폭에 대한 길이, 글자 높이에 대한 굵기와 글자와의 간격. 길이가 0이면 긋지 않는다 */
  underline: [0.22, 0.07, 0.55] as readonly [number, number, number],
  /** 로고를 올려 두는 흰 판: 높이(글자 높이 대비), 로고 둘레 여백과 모서리 둥글기(판 높이 대비), 글자와의 간격(글자 높이 대비) */
  badgeHeight: 1.75,
  badgePadding: 0.23,
  badgeRadius: 0.2,
  badgeGap: 0.8,
  badgeColor: '#ffffff',
  /** 이름이 떠 있는 동안 그 뒤의 방을 어둡게 누르는 정도(글자가 또렷이 읽히게). 0이면 누르지 않는다 */
  dim: 0.45,
  /** 시간(초): 시작 전 기다림, 나타나는 시간, 글자가 로고보다 늦게 나타나는 시간, 머무는 시간, 사라지는 시간 */
  startDelay: 0.4,
  fadeIn: 1.1,
  textDelay: 0.3,
  hold: 1.5,
  fadeOut: 1.1,
  /** 나타나고 사라지는 동안 앞으로 아주 천천히 다가오는 거리(0이면 제자리에서 나타났다 사라진다) */
  drift: 0.3,
} as const

/** 시계: 바늘이 가리키는 시각의 시간대(협정 세계시와의 차이, 시간 단위. 한국은 9)와, 초침이 한 칸 움직이는 데 걸리는 시간(초) */
export const CLOCK = {
  utcOffsetHours: 9,
  tick: 0.16,
} as const

/** 화분의 잎이 살랑이는 움직임: 잎 끝이 움직이는 폭(식물 크기 대비), 빠르기 */
export const SWAY = {
  amount: 0.045,
  speed: 1.1,
} as const

/** 다가간 모습과, 드래그·휠로 둘러보는 범위 */
export const PAN = {
  /** 다가갔을 때 화면에 담는 가로 폭(넓은 화면) */
  closeUpWidth: 4.3,
  /** 좁은 화면에서는 수납장 폭에 이만큼 여유를 더해 담는다 */
  compactCloseUpMargin: 0.12,
  /** 다가갔을 때 시선이 작업물 책 쪽으로 치우치는 정도(0이면 수납장 가운데, 1이면 작업물 책 한가운데) */
  focusBias: 0.55,
  /** 드래그로 수납장 옆면을 넘어 더 갈 수 있는 거리 */
  marginX: 0.9,
  /** 위아래로 움직일 수 있는 거리 */
  rangeY: 1.0,
  /** 방 전체를 볼 때는 범위를 이 비율로 줄인다 */
  overviewReach: 0.35,
  /** 이만큼(px) 움직여야 클릭이 아니라 드래그로 본다 */
  threshold: 6,
  /** 휠 한 칸에 확대되는 정도 */
  wheelSpeed: 0.0012,
  /** 화면 끝이 벽 끝에서 이만큼은 떨어져 있게 한다(벽 너머 빈 곳이 보이지 않도록) */
  wallMargin: 0.4,
} as const

export const RENDER = {
  minPixelRatio: 1,
  maxPixelRatio: 2,
} as const

/**
 * 방 전체를 비추는 빛: 실제 실내를 찍은 환경 사진(Poly Haven CC0 "lebombo", 창으로 햇빛이 드는 밝은 방).
 * Blender는 이 사진으로 조명을 굽는다. 웹에는 따로 켜는 조명이 없다. 값을 바꾸면 Blender에서 다시 구워야 한다.
 */
export const ENV = {
  source: 'lebombo',
  /** 사진을 가로로 돌리는 양(한 바퀴 = 1). 사진 속 창이 장면의 왼쪽 앞에 오도록 맞춘 값이다 */
  turn: 0.17,
  /** 밝기 배율 */
  strength: 1.0,
  /**
   * 웹에서 쓰는 주변 사진: Blender가 수납장 앞에 서서 사방을 찍은 것(이 방의 벽·수납장·마루와, 그 너머의 환경 사진).
   * 광택 반사와 뽑혀 나온 책의 조명에 쓴다. 화면 종류마다 장면이 달라 따로 있다
   */
  files: { wide: '/models/env_wide.hdr', compact: '/models/env_compact.hdr' },
  /** 그 사진을 찍는 자리 */
  probePosition: [0, 0.1, 2.0] as [number, number, number],
  /** 빛 방향 확인용 공의 자리(주소에 ?probe 를 붙이면 보인다) */
  spheresAt: [-2.75, -1.45, 1.2] as [number, number, number],
} as const

/**
 * 재질의 색과 윤기. Blender에서 에셋을 만들 때 적용되어 조명 굽기(반사광의 색)와 웹에 똑같이 쓰인다.
 * 값을 바꾸면 에셋을 다시 만들어야 한다.
 */
export const MATERIALS = {
  /** 페인트 색: 질감에서는 요철과 거칠기만 쓰고 색은 이것으로 칠한다 */
  paint: { Wall: '#eadcc0', Wainscot: '#a9b996', Trim: '#f0eadd', Window_Trim: '#f4f0e7' } as Record<string, string>,
  /** 질감에 곱하는 색 */
  tint: { Cabinet_Wood: '#8c7a6e', Cabinet_Back: '#5c524b', Wood_Floor: '#e4dccf' } as Record<string, string>,
  /** 거칠기 배율(작을수록 매끈). 칠한 나무는 벽보다 매끈하다 */
  gloss: { Wainscot: 0.62, Trim: 0.5, Window_Trim: 0.42 } as Record<string, number>,
  /** 요철의 세기(1이면 질감 그대로) */
  relief: { Wall: 0.25, Wainscot: 0.5, Trim: 0.4, Window_Trim: 0.4 } as Record<string, number>,
} as const

/** 조명을 구울 때만 쓰는, 장면 안의 광원(방 전체의 빛은 ENV가 맡는다). 바꾸면 Blender에서 다시 구워야 한다 */
export const BAKE = {
  /** 펜던트 조명의 세기(W) */
  lampPower: 70,
  /** 창으로 들어오는 낮 빛의 세기(W)와, 창밖 풍경이 내는 빛의 세기 */
  windowPower: 260,
  windowViewGlow: 3,
  /** 벽에 떨어지는 햇빛 무늬: 수납장 옆면에서의 거리, 높이, 창 모양 크기, 빛이 오는 방향, 세기, 가장자리 번짐, 창살 굵기 */
  sunPatch: {
    offset: 1.25,
    y: 0.15,
    width: 1.35,
    height: 2.0,
    direction: [0.39, -0.3, -0.87] as [number, number, number],
    distance: 16,
    power: 46,
    spread: 0.014,
    bar: 0.09,
  },
} as const

export const ROOM = {
  floorY: -1.75,
  /** 벽 앞면의 z 위치 */
  wallZ: -0.62,
  /** 방의 크기: 좌우 절반 폭, 벽 높이, 바닥 깊이 */
  halfWidth: 8,
  wallHeight: 5.6,
  depth: 4.8,
  /** 허리 벽판의 높이 */
  wainscotHeight: 1.45,
} as const

export const CABINET = {
  depth: 1.0,
  side: 0.08,
  board: 0.06,
  /** 다리 높이(수납장 몸통이 바닥에서 떠 있는 높이) */
  plinth: 0.42,
  top: 0.085,
  topOverhang: 0.03,
  back: 0.03,
  /** 한 칸의 안쪽 높이 */
  tierHeight: 1.12,
  tiers: 2,
  innerWidth: 3.1,
  compactInnerWidth: 1.56,
  /** 칸 양 끝에 남기는 여유 */
  padding: 0.05,
  /** 넓은 화면에서 윗칸·아랫칸 오른쪽에 소품을 두려고 비워 두는 폭 */
  stackReserve: 1.12,
  crateReserve: 0.86,
} as const

export const RECORD = {
  /**
   * 작업물 책 한 권의 크기: 높이, 책등에서 책배까지의 폭, 두께.
   * 원형으로 쓰는 실제 양장본(BOOKS.heroSource)의 크기에 BOOKS.scale 을 곱한 값이라, 다른 책들과 같은 비율로 보인다
   */
  height: 0.958,
  width: 0.647,
  thickness: 0.176,
  /** 옆 책과의 틈 */
  gap: 0.012,
  /** 수납장 앞면에서 안쪽으로 들어간 깊이 */
  inset: 0.05,
  /** 꽂혀 있을 때의 회전: 책등이 앞을 보도록 90도 */
  shelfAngle: 90 * DEG,
  /** 마우스를 올렸을 때 책이 밝아지는 정도(표지 색에 더해지는 빛) */
  hoverGlow: 0.3,
} as const

/**
 * 책장을 채우는 책: 실제 책을 본떠 만든 모델 세트(Poly Haven CC0 "decorative_book_set_01", 87권)를 쓴다.
 * 어떤 책을 어디에 꽂을지는 Blender가 정하고(구간은 logic/layout.ts 가 정한다), 꽂은 책들의 겉모습을 그림 한 장에 구워 내보낸다.
 * 값을 바꾸면 Blender에서 다시 만들어야 한다.
 */
export const BOOKS = {
  /** 모델의 1m 가 장면에서 차지하는 길이(이 장면은 책 높이가 1쯤 되도록 크게 잡혀 있다) */
  scale: 4.2,
  /** 작업물 책의 원형으로 쓰는 양장본 */
  heroSource: 'book_hardcover_01_cover02',
  /** 꽂아 둘 책의 종류(세트에는 잡지도 있지만 칸보다 키가 커서 뺀다) */
  kinds: ['book_hardcover_01', 'book_softcover_01', 'catalogue_hardcover_01', 'catalogue_softcover_01'] as readonly string[],
  /** 모델의 면을 한 번 더 잘게 나누는 횟수(둥근 책등이 각지지 않게): 꽂아 둔 책 / 작업물 책 */
  subdivision: 0,
  heroSubdivision: 1,
  /** 작업물 책 앞에 먼저 꽂아 두는 책의 자리 폭(넓은 화면 / 좁은 화면) */
  leadWidth: 0.21,
  compactLeadWidth: 0.13,
  /** 책 사이의 틈 */
  gap: 0.005,
  /** 꽂힌 책이 완벽히 줄 맞춰 있지 않도록: 안쪽으로 들어간 정도, 비틀린 각도(라디안)의 최대값 */
  depthJitter: 0.035,
  yawJitter: 0.018,
  /** 기대어 선 한 권의 기울기 */
  lean: 0.2,
  /** 책을 고르는 순서를 정하는 수. 바꾸면 다른 책들이 꽂힌다 */
  seed: 7,
  /**
   * 책등 글자가 아래에서 위로 읽히게 찍힌 책. 눕혀 쌓을 때 이 책들은 앞표지를 아래로 놓아야 글자가 바로 보인다.
   * seed 를 바꿔 다른 책이 쌓였는데 글자가 뒤집혀 보이면, Blender 실행 기록의 "stack" 줄에서 이름을 찾아 여기에 더한다
   */
  readsUpward: ['book_softcover_01_cover64', 'book_hardcover_01_cover07'] as readonly string[],
  /** 책들의 겉모습을 굽는 그림의 한 변(px): 넓은 화면 / 좁은 화면 */
  atlas: { wide: 4096, compact: 2048 },
  /** 옆 책에 가려 보이지 않는 표지 면은 그림에서 이 비율(한 변 기준)로 작게 담는다 */
  hiddenDensity: 0.3,
  /** 작업물 책의 바탕 그림(닳은 자국, 속지)의 한 변(px) */
  heroTexture: 1024,
  /**
   * 작업물 책의 닳은 정도(모서리가 해진 정도, 얼룩, 접힌 자국)와 표지의 거칠기. 세트의 책은 5.5 / 3 / 3 / 0.15 로 꽤 낡고 번들거리는데,
   * 작업물 책은 그보다 잘 간수한, 천으로 싼 듯 덜 번들거리는 책으로 둔다. 닳은 정도가 0에 가까우면 새 책이지만 너무 깨끗하면 가짜처럼 보인다
   */
  heroWear: { damage_amount: 4.2, stains: 2, folds: 2, roughness: 0.5 } as Record<string, number>,
  /** 닳은 무늬의 가짓수. 작업물 책들이 번갈아 써서, 나란히 꽂힌 책이 똑같이 닳아 보이지 않는다 */
  heroVariants: 3,
} as const

export const LAMP = {
  /** 갓의 중심 위치 */
  position: [0, 1.66, 0.95] as [number, number, number],
  shadeRadius: 0.44,
  shadeHeight: 0.24,
  cordLength: 6,
  /** 갓 안쪽과 전구가 빛나 보이는 정도(화면에서의 밝기일 뿐, 방을 비추는 세기는 BAKE.lampPower 다) */
  glowIntensity: 2.6,
  bulbIntensity: 12,
  /** 마우스 움직임에 조명이 흔들리는 정도와, 되돌아오는 힘·감쇠 */
  swayGain: 0.5,
  swayStiffness: 14,
  swayDamping: 1.6,
  swayMax: 0.14,
} as const

export const WINDOW = {
  /** 수납장 옆면에서 창 중심까지의 거리 */
  offsetFromCabinet: 1.05,
  centerY: 0.72,
  width: 1.05,
  height: 1.85,
  /** 벽 속으로 들어간 깊이 */
  reveal: 0.2,
  /** 창밖 풍경을 붙이는 면: 벽 뒤로 떨어진 거리, 한 변 크기, 창 중심에서 비켜난 정도 */
  viewDepth: 1.5,
  viewSize: 4.2,
  viewShift: [0.35, 0.25] as [number, number],
  /** 풍경 사진에서 잘라 낼 방향(도), 화각(도), 밝기 보정, 그림 크기(px) */
  viewYaw: 150,
  viewPitch: 6,
  viewFov: 58,
  viewExposure: -0.1,
  viewPixels: 1536,
} as const

export const DECOR = {
  /** 수납장 위의 스피커 */
  speaker: { x: 1.05, width: 0.36, height: 0.52, depth: 0.32 },
  /** 아랫칸의 보관 상자 */
  crate: { width: 0.7, height: 0.56, depth: 0.82 },
  /** 윗칸에 눕혀 쌓은 책: 권수, 수납장 앞면에서 들어간 깊이, 오른쪽 벽에서 떨어진 거리 */
  stack: { count: 3, inset: 0.08, margin: 0.05 },
  /** 수납장 위 탁상시계: 위치와 가로 크기 */
  clock: { x: 0.14, z: -0.14, width: 0.8 },
  /**
   * 수납장 오른쪽 바닥의 화분(토분에 심은 파키라): 수납장 옆면에서의 거리, 앞뒤 위치, 전체 높이.
   * variant 는 파키라 모델 네 그루 중 어느 것을 쓸지(_a 줄기를 땋은 것, _b 작은 것, _c 옆으로 퍼진 것, _d 키 큰 것),
   * sink 는 줄기 밑동을 흙에 묻는 깊이(모델 단위 m), lighten 은 화면에 작게 나오는 부분의 삼각형을 줄이는 비율이다
   */
  plant: {
    offset: 0.86,
    z: 0.3,
    height: 2.45,
    variant: '_a',
    sink: 0.02,
    lighten: { dirt: 0.08, bark: 0.4 } as Record<string, number>,
  },
  /** 수납장 위 왼쪽의 작은 화분 */
  topPlant: { x: -0.95, z: -0.05, height: 0.62 },
  /** 벽시계: 수납장 옆면에서의 거리, 아래쪽 높이, 지름, 벽에서 띄우는 거리 */
  wallClock: { offset: 1.15, y: 1.42, size: 0.62, gap: 0.0 },
} as const

/** 화면과 3D 글씨에 쓰는 글꼴(public/fonts 에 들어 있다) */
export const FONT = {
  family: 'Pretendard Variable',
  /** 3D 글씨를 그리기 전에 미리 받아 둘 글꼴(굵기와 이름) */
  preload: ['400 16px "Pretendard Variable"', '500 16px "Pretendard Variable"', '700 16px "Pretendard Variable"', '800 16px "Pretendard Variable"', '900 16px "Playfair Display"', 'italic 600 16px "Playfair Display"'],
  /** 글꼴을 기다리는 최대 시간(ms). 넘기면 시스템 글꼴로 먼저 그린다 */
  timeoutMs: 2500,
} as const

export const TEXTURE = {
  anisotropy: 16,
  /**
   * 책 표지 그림(뒤표지 · 책등 · 앞표지가 이어진 한 장)의 가로 크기(px): 넓은 화면 / 좁은 화면.
   * 그림에서 책등과 표지가 차지하는 자리는 에셋에 적혀 온다(Blender가 실제 책 모델에서 읽어 넣는다)
   */
  jacketWidth: 2048,
  compactJacketWidth: 1536,
  /** 펼쳐 읽는 화면에서 쓰는 앞표지 그림의 높이(px) */
  coverHeight: 1100,
  /** 표지 종이의 결을 내는 잡티의 세기 */
  grain: 6,
  /** 표지의 얼룩덜룩함: [얼룩의 가로 개수, 세기] 를 큰 것부터. 세기가 0이면 완전히 고른 색이 된다 */
  mottle: [[12, 0.045], [48, 0.03]] as readonly (readonly [number, number])[],
  /** 표지 가장자리의 손때와 책등 양 끝의 그늘: [면의 폭에 대한 깊이, 어두운 정도] */
  coverShade: [0.08, 0.14] as readonly [number, number],
  spineShade: [0.3, 0.26] as readonly [number, number],
  /** 금박 자리를 적어 두는 그림(지금 표지에는 금박이 없어 까맣게 비어 있다)의 크기와, 금박의 거칠기 */
  foilRoughness: 0.3,
  foilScale: 0.25,
  /** 표지와 책등에 찍는 글자의 글꼴과 색 */
  font: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
  ink: '#ffffff',
} as const

export const LAYOUT = {
  /** 이 폭(px) 이하에서는 3개씩 2줄로 배치 */
  compactBreakpoint: 768,
  compactPerRow: 3,
} as const

export const MOTION = {
  /** 마우스를 올렸을 때 앞으로 빠져나오는 거리 */
  hoverDistance: 0.15,
  /** 그때 살짝 들리는 높이 */
  hoverLift: 0.012,
  hoverDuration: 0.4,
  hoverEase: 'power3.out',
  /** 올린 물체의 양옆 이웃이 따라 나오는 거리 */
  nearDistance: 0.045,
  /**
   * 꺼내기. 손으로 책을 뽑아 드는 순서를 따른다.
   *   1) 책 윗부분이 앞으로 살짝 기울며(pullTilt) 책장에서 미끄러져 나온다(pullDistance, pullDuration)
   *   2) 손에 든 듯 살짝 기운 채(holdTilt) 돌아서며 읽는 자리로 온다(travelDuration). 1)이 끝나기 조금 전에 이어서 시작한다(blend)
   * 튕기거나 지나쳤다 돌아오는 움직임은 쓰지 않는다.
   */
  pullDistance: 0.92,
  pullDuration: 0.5,
  pullTilt: 0.03,
  pullEase: 'power2.inOut',
  travelDuration: 0.9,
  travelEase: 'power3.inOut',
  holdTilt: 0.02,
  blend: 0.16,
  /** 넣기: 책장 앞으로 돌아가며 방향을 맞춘 뒤(returnDuration), 살짝 기운 채 밀려 들어가 바로 선다(slideInDuration) */
  returnDuration: 0.85,
  returnEase: 'power3.inOut',
  slideInDuration: 0.5,
  slideInEase: 'power2.out',
  /**
   * 꺼내고 넣는 데 걸리는 전체 시간(초). 책은 하나의 곡선을 따라 움직이고(logic/useRecordMotion), 위의 값들 중
   * pullDistance, pullTilt, holdTilt 가 그 곡선의 모양과 기울기를 정한다. sag 는 손에 들려 오는 동안 살짝 처지는 깊이다
   */
  takeDuration: 1.9,
  putDuration: 2.6,
  sag: 0.04,
  /** 마우스를 올린 책의 옆 책이 따라 나오기까지의 늦음(초) */
  followDelay: 0.07,
  /** 화면 크기가 바뀌어 자리를 옮길 때 */
  relayoutDuration: 0.5,
  relayoutEase: 'power2.inOut',
} as const

export const EFFECTS = {
  /** 밝은 곳이 번지는 효과 */
  bloomThreshold: 1.05,
  bloomSmoothing: 0.25,
  bloomIntensity: 0.22,
  bloomRadius: 0.8,
  /** 전체 밝기 배율(카메라의 노출) */
  exposure: 0.8,
  /** 색 보정 */
  saturation: 0.1,
  contrast: 0.05,
  brightness: 0,
  /** 화면 가장자리 어둡게 */
  vignetteOffset: 0.26,
  vignetteDarkness: 0.3,
  /** 필름 입자 */
  grainOpacity: 0.02,
  multisampling: 4,
} as const

export const SOUND = {
  master: 0.5,
  hoverVolume: 0.1,
  pullVolume: 0.22,
  returnVolume: 0.18,
  thudVolume: 0.3,
} as const

/**
 * 책을 꺼내 펼쳐 읽는 모습. 꺼낸 책이 화면 가운데로 와서 펼쳐지고, 두 쪽씩(좁은 화면은 한 쪽씩) 넘겨 가며 읽는다.
 * 펼친 쪽들은 3D 화면 위에 따로 그린다(글자가 또렷하고, 사진의 색이 그대로 나온다). 꺼낸 책이 꼭 그 쪽 크기로 보이는 자리까지 온다.
 */
export const READER = {
  /** 한 쪽의 높이가 화면 높이에서 차지하는 비율(넓은 화면 / 좁은 화면) */
  heightFraction: 0.86,
  compactHeightFraction: 0.74,
  /** 펼친 두 쪽이 화면 폭에서 차지할 수 있는 최대 비율 / 좁은 화면에서 한 쪽이 차지할 수 있는 최대 비율 */
  spreadWidthFraction: 0.9,
  pageWidthFraction: 0.9,
  /** 카메라와 수납장 사이에 남겨 두는 최소 거리 */
  minGapFromShelf: 0.6,
  /** 책이 도착한 뒤 표지가 펼쳐지는 시간, 책장 한 장이 넘어가는 시간, 닫히는 시간(ms) */
  openMs: 1200,
  turnMs: 1000,
  closeMs: 1000,
  /** 3D 책과 펼친 책 화면이 서로 바뀔 때 겹쳐 보이는 시간(ms) */
  swapMs: 160,
  /** 펼쳐 둔 책이 마우스를 따라 기우는 최대 각도(도). 0이면 기울지 않는다 */
  tilt: 0,
} as const

