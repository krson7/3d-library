import { useEffect, useMemo, useState } from 'react'
import { BOOKS, CABINET, CAMERA, LAYOUT, PAN, READER, RECORD, ROOM } from '../constants'

export type Vec3 = [number, number, number]

/**
 * 작업물 책 말고 다른 책들을 꽂아 둘 구간. 웹은 구간만 정하고, 어떤 책을 몇 권 꽂을지는 Blender가 실제 책 모델의 두께를 보고 정한다.
 * align 은 책을 붙여 꽂는 쪽이다(작업물 옆 구간은 작업물 쪽으로 붙인다).
 */
export type Zone = {
  x0: number
  x1: number
  floorY: number
  align: 'left' | 'right'
  /** 마지막 권을 왼쪽 이웃에 기대어 세운다 */
  lean: boolean
}

export type CabinetDims = {
  innerWidth: number
  outerWidth: number
  /** 각 칸의 바닥면 높이(위 칸부터) */
  tierFloors: number[]
  bottomY: number
  topY: number
}

export type Layout = {
  compact: boolean
  cabinet: CabinetDims
  /** 각 작업물의 수납장 안 제자리 */
  homes: Vec3[]
  zones: Zone[]
  /** 책등이 놓이는 앞쪽 선의 z 위치 */
  shelfFrontZ: number
  /** 장면 전체가 화면에 들어오는 카메라 거리 */
  cameraDistance: number
  /** 책 쪽으로 다가간 모습: 카메라 거리, 시선이 향하는 곳, 수납장 앞면의 위치 */
  closeUp: { z: number; focus: [number, number]; frontZ: number }
  /** 꺼낸 책을 보려면 카메라가 적어도 이만큼은 떨어져 있어야 한다 */
  inspectZ: number
  /** 꺼낸 책이 놓이는 자리(카메라 기준). 펼쳐 읽는 화면의 표지 자리와 꼭 겹친다 */
  selectedOffset: Vec3
  /** 펼쳐 읽는 화면: 두 쪽을 나란히 펼치는지(좁은 화면은 한 쪽씩), 한 쪽의 크기(px) */
  reader: { spread: boolean; pageWidth: number; pageHeight: number }
}

/** 화면 크기에 맞춰 수납장, 작업물 자리, 다른 책을 꽂을 구간, 카메라 거리를 계산한다. */
export function computeLayout(count: number, widthPx: number, heightPx: number): Layout {
  const compact = widthPx <= LAYOUT.compactBreakpoint
  const aspect = widthPx / Math.max(heightPx, 1)

  // 수납장 치수
  const innerWidth = compact ? CABINET.compactInnerWidth : CABINET.innerWidth
  const outerWidth = innerWidth + CABINET.side * 2
  const bottomY = ROOM.floorY
  const tierFloors: number[] = []
  for (let t = 0; t < CABINET.tiers; t++) {
    const fromBottom = CABINET.tiers - 1 - t
    tierFloors.push(bottomY + CABINET.plinth + CABINET.board + fromBottom * (CABINET.tierHeight + CABINET.board))
  }
  const topY = tierFloors[0] + CABINET.tierHeight + CABINET.top
  const cabinet: CabinetDims = { innerWidth, outerWidth, tierFloors, bottomY, topY }

  // 좁은 화면은 칸마다 3권씩, 넓은 화면은 윗칸에 모두 꽂는다
  const perTier = compact ? LAYOUT.compactPerRow : count
  const shelfFrontZ = CABINET.depth / 2 - RECORD.inset
  const homes: Vec3[] = []
  const zones: Zone[] = []

  tierFloors.forEach((floorY, tier) => {
    const worksHere = Math.max(0, Math.min(perTier, count - tier * perTier))
    const reserve = compact ? 0 : tier === 0 ? CABINET.stackReserve : CABINET.crateReserve
    const left = -innerWidth / 2 + CABINET.padding
    const right = innerWidth / 2 - CABINET.padding - reserve
    if (worksHere === 0) {
      zones.push({ x0: left, x1: right, floorY, align: 'left', lean: false })
      return
    }
    // 작업물 앞에 몇 권, 그다음 작업물, 그 뒤로 남은 자리
    const lead = compact ? BOOKS.compactLeadWidth : BOOKS.leadWidth
    zones.push({ x0: left, x1: left + lead, floorY, align: 'right', lean: false })
    let x = left + lead + RECORD.gap
    for (let i = 0; i < worksHere; i++) {
      homes.push([x + RECORD.thickness / 2, floorY + RECORD.height / 2, shelfFrontZ - RECORD.width / 2])
      x += RECORD.thickness + RECORD.gap
    }
    zones.push({ x0: x, x1: right, floorY, align: 'left', lean: !compact })
  })

  // 세로 시야각 기준으로 장면의 가로·세로가 모두 들어오는 거리
  const halfTan = Math.tan((CAMERA.fov * Math.PI) / 360)
  const halfWidth = outerWidth / 2 + (compact ? CAMERA.compactFrameSideMargin : CAMERA.frameSideMargin)
  const cameraDistance = Math.max(
    CAMERA.minDistance,
    CAMERA.frameHalfHeight / halfTan,
    halfWidth / (halfTan * aspect),
  )

  // 펼쳐 읽는 화면: 쪽의 비율은 책 표지와 같다. 화면에 들어가는 가장 큰 크기로 잡는다
  const spread = !compact
  const ratio = RECORD.width / RECORD.height
  const pageHeight = Math.floor(
    Math.min(
      heightPx * (compact ? READER.compactHeightFraction : READER.heightFraction),
      (widthPx * (spread ? READER.spreadWidthFraction / 2 : READER.pageWidthFraction)) / ratio,
    ),
  )
  const pageWidth = Math.floor(pageHeight * ratio)
  // 꺼낸 책: 앞표지가 화면에서 꼭 한 쪽 크기로 보이는 거리까지 온다.
  // 두 쪽 펼침에서는 오른쪽 쪽 자리에(책등이 화면 가운데), 한 쪽 보기에서는 가운데에 선다
  const coverDistance = RECORD.height / (2 * halfTan * (pageHeight / Math.max(heightPx, 1)))
  const unitsPerPx = (2 * coverDistance * halfTan) / Math.max(heightPx, 1)
  const distance = coverDistance + RECORD.thickness / 2
  const inspectZ = CABINET.depth / 2 + READER.minGapFromShelf + distance
  const selectedOffset: Vec3 = [spread ? (pageWidth / 2) * unitsPerPx : 0, 0, -distance]
  const reader = { spread, pageWidth, pageHeight }

  // 다가간 모습: 정해진 폭이 화면에 꽉 차는 거리까지 가고, 시선은 작업물 책 쪽으로 조금 치우친다
  const closeWidth = compact ? outerWidth + PAN.compactCloseUpMargin * 2 : PAN.closeUpWidth
  const closeZ = Math.min(cameraDistance, CABINET.depth / 2 + closeWidth / 2 / (halfTan * aspect))
  const mean = (axis: number) => homes.reduce((sum, home) => sum + home[axis], 0) / Math.max(homes.length, 1)
  const closeUp = {
    z: closeZ,
    focus: [compact ? 0 : mean(0) * PAN.focusBias, compact ? 0 : mean(1) * PAN.focusBias] as [number, number],
    frontZ: CABINET.depth / 2,
  }

  return { compact, cabinet, homes, zones, shelfFrontZ, cameraDistance, closeUp, inspectZ, selectedOffset, reader }
}

export function useLayout(count: number): Layout {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return useMemo(() => computeLayout(count, size.w, size.h), [count, size.w, size.h])
}
