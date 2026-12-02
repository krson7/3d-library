import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group } from 'three'
import { LAMP } from '../constants'
import { useAsset, useAssetMaterial } from './assets'

/**
 * 천장에서 내려온 펜던트 조명(Blender 에셋 "Lamp"). 이 조명이 방에 드리우는 빛은 구운 조명에 들어 있다.
 * 마우스를 휙 움직이면 바람을 맞은 듯 살짝 흔들렸다가 잦아든다.
 */
export function Lamp() {
  const lamp = useAsset('Lamp')
  const inner = useAssetMaterial('Lamp_Inner')
  const bulb = useAssetMaterial('Bulb')

  // 밝기는 constants에서 조절한다
  useEffect(() => {
    inner.emissiveIntensity = LAMP.glowIntensity
    bulb.emissiveIntensity = LAMP.bulbIntensity
  }, [inner, bulb])

  const swing = useRef<Group>(null)
  const motion = useRef({ angle: 0, velocity: 0, lastX: 0 })

  useFrame(({ pointer }, delta) => {
    const m = motion.current
    const dt = Math.min(delta, 0.05)
    // 마우스가 움직인 만큼 밀리고, 용수철처럼 제자리로 돌아온다
    m.velocity += (pointer.x - m.lastX) * LAMP.swayGain
    m.lastX = pointer.x
    m.velocity += (-LAMP.swayStiffness * m.angle - LAMP.swayDamping * m.velocity) * dt
    m.angle = MathUtils.clamp(m.angle + m.velocity * dt, -LAMP.swayMax, LAMP.swayMax)
    if (swing.current) swing.current.rotation.z = m.angle
  })

  const hang = LAMP.shadeHeight / 2 + LAMP.cordLength
  const [x, y, z] = LAMP.position

  return (
    // 회전축을 줄이 매달린 천장 쪽에 둔다
    <group ref={swing} position={[x, y + hang, z]}>
      <primitive object={lamp} position={[0, -hang, 0]} />
    </group>
  )
}
