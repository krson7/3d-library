import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils } from 'three'
import { CAMERA } from '../constants'
import { cameraTarget } from '../logic/camera'
import type { Layout } from '../logic/layout'
import { getState } from '../logic/store'

/**
 * 카메라 연출.
 * - 자리는 logic/camera 가 정한다(첫 화면에서 다가가기, 드래그로 이동, 휠로 확대).
 *   첫 화면의 다가가기는 장면이 다 준비된 뒤 objects/IntroTitle 이 시작시킨다.
 * - 마우스 위치에 따라 최대 3도까지 고개를 돌리듯 기울이고, 같은 방향으로 아주 조금 움직여 깊이감을 준다.
 * - 물체에 마우스를 올리면 살짝 다가간다.
 * - 책을 꺼내 읽는 동안에는 기울임과 흔들림을 멈추고 정면을 본다(꺼낸 책이 펼쳐 읽는 화면과 꼭 겹쳐야 한다).
 */
export function CameraRig({ layout }: { layout: Layout }) {
  const current = useRef({ yaw: 0, pitch: 0, x: 0, y: 0, z: layout.cameraDistance })

  useFrame(({ camera, pointer }, delta) => {
    const c = current.current
    const dt = Math.min(delta, 0.1)
    const { selectedId, hoveredId, focusedId } = getState()
    const target = cameraTarget(layout, selectedId !== null)
    const dolly = !selectedId && (hoveredId || focusedId) ? CAMERA.hoverDolly : 1

    const sway = selectedId ? 0 : 1
    c.yaw = MathUtils.damp(c.yaw, -pointer.x * CAMERA.maxTilt * sway, CAMERA.damping, dt)
    c.pitch = MathUtils.damp(c.pitch, pointer.y * CAMERA.maxTilt * sway, CAMERA.damping, dt)
    c.x = MathUtils.damp(c.x, target.x + pointer.x * CAMERA.swayX * sway, CAMERA.damping, dt)
    c.y = MathUtils.damp(c.y, target.y + pointer.y * CAMERA.swayY * sway, CAMERA.damping, dt)
    c.z = MathUtils.damp(c.z, target.z * dolly, CAMERA.damping, dt)

    camera.position.set(c.x, c.y, c.z)
    camera.rotation.set(c.pitch, c.yaw, 0, 'YXZ')
  })

  return null
}
