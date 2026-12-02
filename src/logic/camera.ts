import gsap from 'gsap'
import { MathUtils } from 'three'
import { CAMERA, INTRO, PAN, ROOM } from '../constants'
import { works } from '../data/works'
import type { Layout, Vec3 } from './layout'
import { actions, getState } from './store'

/**
 * 사용자가 조절하는 시점.
 * zoom: 0이면 방 전체, 1이면 책 쪽으로 다가간 모습. pan: 드래그로 옮긴 거리.
 */
export const view = { zoom: 0, panX: 0, panY: 0, dragged: false }

const halfTan = Math.tan((CAMERA.fov * Math.PI) / 360)
let intro: gsap.core.Tween | null = null
let autoOpen = 0

/** 지금 시점에서 카메라가 있어야 할 자리. 선택 중에는 물체를 볼 거리가 나오도록 필요한 만큼만 물러난다. */
export function cameraTarget(layout: Layout, selected: boolean): { x: number; y: number; z: number } {
  const { closeUp, cameraDistance, inspectZ } = layout
  const z = MathUtils.lerp(cameraDistance, closeUp.z, view.zoom)
  return {
    x: closeUp.focus[0] * view.zoom + view.panX,
    y: closeUp.focus[1] * view.zoom + view.panY,
    z: selected ? Math.max(z, inspectZ) : z,
  }
}

/** 꺼낸 책이 놓일 자리: 지금 카메라 바로 앞(펼쳐 읽는 화면의 표지 자리). */
export function selectedPosition(layout: Layout): Vec3 {
  const camera = cameraTarget(layout, true)
  const [ox, oy, oz] = layout.selectedOffset
  return [camera.x + ox, camera.y + oy, camera.z + oz]
}

/** 드래그로 벗어날 수 있는 범위 안으로 되돌린다. 다가갈수록 더 멀리까지 둘러볼 수 있다. */
function clampPan(layout: Layout) {
  const reach = MathUtils.lerp(PAN.overviewReach, 1, view.zoom)
  // 벽 끝 너머의 빈 곳이 화면에 들어오지 않을 만큼만 옆으로 갈 수 있다
  const depthToWall = cameraTarget(layout, false).z - ROOM.wallZ
  const halfView = depthToWall * halfTan * (window.innerWidth / Math.max(window.innerHeight, 1))
  const room = Math.max(0, ROOM.halfWidth - PAN.wallMargin - halfView)
  const limitX = Math.min((layout.cabinet.outerWidth / 2 + PAN.marginX) * reach, room)
  const limitY = PAN.rangeY * reach
  const [fx, fy] = layout.closeUp.focus
  view.panX = MathUtils.clamp(view.panX, -limitX - fx * view.zoom, limitX - fx * view.zoom)
  view.panY = MathUtils.clamp(view.panY, -limitY - fy * view.zoom, limitY - fy * view.zoom)
}

/** 첫 화면에서 잠시 기다렸다가 책 쪽으로 다가가고, 이어서 첫 책을 꺼내 펼친다. 사용자가 먼저 움직이면 하지 않는다. */
export function startIntro() {
  if (intro || view.zoom > 0) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  intro = gsap.to(view, {
    zoom: 1,
    delay: INTRO.delay,
    duration: INTRO.duration,
    ease: INTRO.ease,
    // 다 다가간 뒤 잠시 있다가 첫 책을 저절로 꺼내 펼친다(그 사이 사용자가 직접 움직이거나 책을 고르면 하지 않는다)
    onComplete: () => {
      const book = works[INTRO.autoOpenBook]
      if (!book) return
      autoOpen = window.setTimeout(() => {
        if (!getState().selectedId) actions.select(book.id)
      }, INTRO.autoOpenDelay * 1000)
    },
  })
}

function cancelIntro() {
  window.clearTimeout(autoOpen)
  intro?.kill()
}

/**
 * 드래그로 좌우·상하 이동, 휠로 다가가기/물러나기.
 * isLocked가 참인 동안(물체를 선택해 보고 있을 때)은 시점을 고정한다.
 */
export function attachControls(element: HTMLElement, getLayout: () => Layout, isLocked: () => boolean) {
  let start: { x: number; y: number } | null = null
  let last = { x: 0, y: 0 }

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    view.dragged = false
    start = { x: event.clientX, y: event.clientY }
    last = { ...start }
  }

  const onMove = (event: PointerEvent) => {
    if (!start || isLocked()) return
    if (!view.dragged) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < PAN.threshold) return
      view.dragged = true
      cancelIntro()
      element.classList.add('stage--dragging')
    }
    // 화면에서 움직인 만큼 책장 앞면에서도 똑같이 움직이도록 환산한다
    const layout = getLayout()
    const depth = cameraTarget(layout, false).z - layout.closeUp.frontZ
    const unitsPerPixel = (2 * depth * halfTan) / element.clientHeight
    view.panX -= (event.clientX - last.x) * unitsPerPixel
    view.panY += (event.clientY - last.y) * unitsPerPixel
    last = { x: event.clientX, y: event.clientY }
    clampPan(layout)
  }

  const onUp = () => {
    start = null
    element.classList.remove('stage--dragging')
  }

  const onWheel = (event: WheelEvent) => {
    event.preventDefault()
    if (isLocked()) return
    cancelIntro()
    view.zoom = MathUtils.clamp(view.zoom - event.deltaY * PAN.wheelSpeed, 0, 1)
    clampPan(getLayout())
  }

  element.addEventListener('pointerdown', onDown)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  element.addEventListener('wheel', onWheel, { passive: false })
  return () => {
    element.removeEventListener('pointerdown', onDown)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    element.removeEventListener('wheel', onWheel)
  }
}
