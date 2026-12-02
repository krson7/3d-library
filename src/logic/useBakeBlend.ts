import { useEffect, useLayoutEffect } from 'react'
import gsap from 'gsap'
import type { MeshStandardMaterial } from 'three'
import { MOTION } from '../constants'

/**
 * 작업물 책의 조명을 바꿔 준다.
 * 꽂혀 있을 때는 Blender가 그 자리에서 구운 조명을 쓰고(옆 책들과 똑같이 그늘진다),
 * 뽑혀 나올 때는 환경 사진의 실시간 조명으로 넘어간다. 돌아와 꽂힐 때 다시 구운 조명으로 돌아간다.
 *
 * live.value: 0 = 구운 조명, 1 = 실시간 조명. 셰이더(liveBlendShader)가 같은 값을 읽는다.
 */
export function useBakeBlend(
  selected: boolean,
  live: { value: number },
  materials: MeshStandardMaterial[],
  bakedIntensity: number,
) {
  useLayoutEffect(() => {
    for (const material of materials) material.lightMapIntensity = bakedIntensity * (1 - live.value)
  }, [materials, live, bakedIntensity])

  useEffect(() => {
    const apply = () => {
      for (const material of materials) material.lightMapIntensity = bakedIntensity * (1 - live.value)
    }
    // 나갈 때: 책장에서 뽑히는 동안 넘어간다. 돌아올 때: 책장 앞에 도착한 뒤 밀려 들어가는 동안 넘어간다
    const tween = selected
      ? gsap.to(live, { value: 1, duration: MOTION.pullDuration, ease: 'power1.in', onUpdate: apply })
      : gsap.to(live, {
          value: 0,
          duration: MOTION.slideInDuration,
          delay: live.value > 0 ? MOTION.returnDuration : 0,
          ease: 'power1.out',
          onUpdate: apply,
        })
    return () => {
      tween.kill()
    }
  }, [selected, live, materials, bakedIntensity])
}
