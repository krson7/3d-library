import { useLayoutEffect, useRef, type RefObject } from 'react'
import gsap from 'gsap'
import type { Group } from 'three'
import { MOTION, READER, RECORD } from '../constants'
import { selectedPosition } from './camera'
import type { Layout, Vec3 } from './layout'
import type { RecordStatus } from './store'

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** 천천히 쥐고 출발해서, 길게 속도를 줄이며 도착하는 가감속(앞뒤가 다르다). */
const handEase = (u: number) => {
  const head = u * u
  return head / (head + Math.pow(1 - u, 2.6))
}

/**
 * 책의 상태(대기·이웃·호버·꺼냄)에 따라 위치와 회전을 움직인다. 바깥 그룹만 움직이므로 모델이 바뀌어도 그대로 쓸 수 있다.
 *
 * 꺼내고 넣는 움직임은 사람 손이 하는 것처럼 보이게 짠다.
 *   - 길: 직선 두 개를 잇지 않고 하나의 곡선을 따라간다. 책장에서 똑바로 빠져나온 뒤 살짝 처졌다가 들리며 읽는 자리로 휘어 들어온다
 *   - 박자: 이동, 돌아서기, 기울기가 저마다 다른 때에 시작하고 끝난다(한꺼번에 움직이면 기계처럼 보인다)
 *   - 매번 조금씩 다르다: 기우는 정도와 방향이 꺼낼 때마다 살짝 달라진다
 * 넣을 때는 같은 길을 되짚되, 책등이 먼저 책장을 향하고 마지막에 밀려 들어가며 바로 선다.
 *
 * 회전값: y 는 책등이 앞을 보게 도는 각도, x 는 윗부분이 앞뒤로 기우는 각도, z 는 좌우로 기우는 각도다.
 */
export function useRecordMotion(
  ref: RefObject<Group | null>,
  status: RecordStatus,
  home: Vec3,
  layout: Layout,
) {
  const mounted = useRef(false)
  const prevStatus = useRef<RecordStatus>('idle')
  const tween = useRef<gsap.core.Tween | gsap.core.Timeline | null>(null)
  // 꺼내는 길 위의 위치(0 = 책장 안, 1 = 읽는 자리)와 이번 움직임의 버릇(기우는 정도·방향)
  const travel = useRef({ t: 0, roll: 1, sag: 1, tilt: 1 })

  const [hx, hy, hz] = home

  useLayoutEffect(() => {
    const group = ref.current
    if (!group) return

    const selected = status === 'selected'
    // 꺼낸 책은 지금 카메라가 보고 있는 자리 바로 앞으로 온다
    const [sx, sy, sz] = selectedPosition(layout)
    const out = status === 'hovered' ? MOTION.hoverDistance : status === 'near' ? MOTION.nearDistance : 0
    const rest = { x: hx, y: hy + (status === 'hovered' ? MOTION.hoverLift : 0), z: hz + out }

    const wasSelected = prevStatus.current === 'selected'
    const statusChanged = prevStatus.current !== status
    prevStatus.current = status

    // 꺼내는 길: 책장 안(p0) → 똑바로 앞으로(p1) → 읽는 자리 조금 아래·뒤(p2) → 읽는 자리(p3)를 잇는 곡선
    const p0 = [hx, hy, hz]
    const p1 = [hx, hy - 0.03, hz + MOTION.pullDistance * 1.5]
    const p3 = [sx, sy, sz]
    const place = (t: number) => {
      const state = travel.current
      const p2 = [hx + (sx - hx) * 0.2, sy - MOTION.sag * state.sag, sz - (sz - hz) * 0.22]
      const u = 1 - t
      const at = (i: number) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]
      group.position.set(at(0), at(1), at(2))
      // 윗부분이 먼저 앞으로 기울었다가, 빠져나오며 다시 선다
      const tip = Math.sin(Math.PI * clamp01(t / 0.3)) * MOTION.pullTilt * state.tilt
      // 책장을 다 빠져나온 뒤에야 돌아서기 시작하고, 도착하기 조금 전에 다 돈다
      const turn = smooth(0.26, 0.9, t)
      // 손에 든 동안 옆으로 살짝 기울었다가 도착하며 바로 선다
      const roll = Math.sin(Math.PI * smooth(0.22, 1, t)) * MOTION.holdTilt * state.roll * state.tilt
      group.rotation.set(tip, RECORD.shelfAngle * (1 - turn), roll)
    }

    if (!mounted.current) {
      mounted.current = true
      travel.current.t = selected ? 1 : 0
      if (selected) place(1)
      else {
        group.position.set(rest.x, rest.y, rest.z)
        group.rotation.set(0, RECORD.shelfAngle, 0)
      }
      return
    }

    tween.current?.kill()
    gsap.killTweensOf([group.position, group.rotation, travel.current])
    const vary = () => {
      // 매번 조금씩 다르게: 기우는 방향과 정도, 처지는 정도
      travel.current.roll = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.4)
      travel.current.sag = 0.8 + Math.random() * 0.4
    }

    if (selected && statusChanged) {
      vary()
      travel.current.tilt = 1
      // 지금 자리(마우스를 올려 조금 나와 있던 자리)에서 곡선의 출발점으로 부드럽게 이어 간다
      const from = { x: group.position.x, y: group.position.y, z: group.position.z }
      travel.current.t = 0
      tween.current = gsap.to(travel.current, {
        t: 1,
        duration: MOTION.takeDuration,
        ease: handEase,
        onUpdate: () => {
          const t = travel.current.t
          place(t)
          // 출발 직후에는 원래 있던 자리의 어긋남을 조금씩 지운다
          const blend = 1 - smooth(0, 0.25, t)
          group.position.x += (from.x - hx) * blend
          group.position.y += (from.y - hy) * blend
          group.position.z += (from.z - hz) * blend
        },
      })
    } else if (wasSelected && statusChanged) {
      // 넣을 때는 기울거나 처지지 않고, 곧게 돌아서 천천히 밀려 들어간다(가장 가벼운 움직임)
      travel.current.tilt = 0
      travel.current.sag = 0
      // 펼쳐 읽는 화면의 표지가 다 사라질 때까지 잠깐 제자리에 있다가, 같은 길을 되짚어 돌아간다
      travel.current.t = 1
      tween.current = gsap.to(travel.current, {
        t: 0,
        delay: READER.swapMs / 1000,
        duration: MOTION.putDuration,
        ease: handEase,
        onUpdate: () => place(travel.current.t),
        onComplete: () => {
          // 다 들어간 뒤, 지금 상태(마우스가 올라가 있으면 조금 나온 자리)로 가볍게 자리 잡는다
          tween.current = gsap.to(group.position, { ...rest, duration: MOTION.hoverDuration, ease: MOTION.hoverEase })
        },
      })
    } else if (selected) {
      // 꺼낸 채로 화면 크기가 바뀐 경우
      tween.current = gsap.to(group.position, { x: sx, y: sy, z: sz, duration: MOTION.relayoutDuration, ease: MOTION.relayoutEase })
    } else {
      // 마우스를 올린 책은 바로, 옆 책은 한 박자 늦게 더 느긋하게 따라 나온다(함께 움직이면 줄 맞춘 것처럼 보인다)
      const follower = status === 'near' || (status === 'idle' && statusChanged)
      const timing = statusChanged
        ? { duration: MOTION.hoverDuration * (follower ? 1.5 : 1), delay: follower ? MOTION.followDelay : 0, ease: MOTION.hoverEase }
        : { duration: MOTION.relayoutDuration, ease: MOTION.relayoutEase }
      const timeline = gsap.timeline()
      timeline.to(group.position, { ...rest, ...timing }, 0)
      timeline.to(group.rotation, { x: 0, y: RECORD.shelfAngle, z: 0, ...timing }, 0)
      tween.current = timeline
    }
  }, [ref, status, hx, hy, hz, layout])

  useLayoutEffect(
    () => () => {
      tween.current?.kill()
    },
    [],
  )
}

/** 책을 고른 뒤 읽는 자리에 도착할 때까지 걸리는 시간(초). 펼쳐 읽는 화면이 이때 책을 넘겨받는다. */
export const ARRIVAL = MOTION.takeDuration
