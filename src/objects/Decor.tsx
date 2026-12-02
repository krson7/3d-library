import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { ASSETS, CLOCK, DECOR, ROOM, SWAY } from '../constants'
import type { CabinetDims } from '../logic/layout'
import { addSway, useAsset, useBaked, useLightmap } from './assets'

/**
 * 실제 물건을 찍어 만든 소품(Poly Haven CC0): 수납장 위의 탁상시계와 작은 화분, 벽시계, 바닥의 큰 화분.
 * 하나로 합쳐져 있고, Blender가 놓인 자리 그대로 조명을 구웠으므로 옮기지 않고 그대로 놓는다.
 * 살아 있는 것은 둘이다: 시곗바늘은 지금 시각을 가리키며 돌고, 화분의 잎은 바람에 살랑인다.
 * 넓은 화면에서만 둔다.
 */
export function Decor({ cabinet, compact }: { cabinet: CabinetDims; compact: boolean }) {
  return compact ? null : (
    <>
      <Props cabinet={cabinet} />
      <ClockHands name="Clock" />
      <ClockHands name="WallClock" second />
    </>
  )
}

function Props({ cabinet }: { cabinet: CabinetDims }) {
  const props = useAsset('Props_Wide')
  const lightmap = useLightmap(ASSETS.lightmaps.props)
  useBaked(props, lightmap)

  // 잎 재질에 살랑이는 움직임을 더한다. 화분마다 밑동 자리와 크기가 달라 따로 알려 준다
  const time = useMemo(() => ({ value: 0 }), [])
  useMemo(() => {
    const plants = [
      { prefix: 'Plant_', origin: new Vector3(cabinet.outerWidth / 2 + DECOR.plant.offset, ROOM.floorY + DECOR.plant.height * 0.3, DECOR.plant.z), reach: DECOR.plant.height * 0.28 },
      { prefix: 'TopPlant_', origin: new Vector3(DECOR.topPlant.x, cabinet.topY + DECOR.topPlant.height * 0.3, DECOR.topPlant.z), reach: DECOR.topPlant.height * 0.3 },
    ]
    const done = new Set<MeshStandardMaterial>()
    props.traverse((child) => {
      if (!(child instanceof Mesh)) return
      for (const material of [child.material].flat()) {
        if (!(material instanceof MeshStandardMaterial) || done.has(material) || !material.name.toLowerCase().includes('leaves')) continue
        const plant = plants.find((p) => material.name.startsWith(p.prefix))
        if (!plant) continue
        done.add(material)
        addSway(material, time, plant.origin, plant.reach, plant.reach * SWAY.amount)
      }
    })
  }, [props, cabinet.outerWidth, cabinet.topY, time])
  useFrame(({ clock }) => {
    time.value = clock.elapsedTime * SWAY.speed
  })

  return <primitive object={props} />
}

const TURN = Math.PI * 2

/**
 * 시곗바늘. 에셋의 바늘은 12시를 가리키며 서 있고 바늘 축이 원점이라, 앞을 보는 축(z)으로 돌리기만 하면 된다.
 * 시각은 보는 사람의 컴퓨터 시간대와 상관없이 CLOCK.utcOffsetHours(한국 시간)로 맞춘다.
 */
function ClockHands({ name, second = false }: { name: string; second?: boolean }) {
  const hour = useAsset(`${name}_Hour`, { keepPosition: true })
  const minute = useAsset(`${name}_Minute`, { keepPosition: true })
  const sweep = useAsset(second ? `${name}_Second` : `${name}_Minute`, { keepPosition: true })

  useFrame(() => {
    const seconds = ((Date.now() / 1000 + CLOCK.utcOffsetHours * 3600) % 86400 + 86400) % 86400
    hour.rotation.z = -TURN * ((seconds / 3600) % 12) / 12
    minute.rotation.z = -TURN * ((seconds / 60) % 60) / 60
    if (!second) return
    // 초침은 1초에 한 칸씩 "똑" 하고 넘어간다
    const whole = Math.floor(seconds)
    const step = Math.min((seconds - whole) / CLOCK.tick, 1)
    sweep.rotation.z = -TURN * ((whole % 60) + step * step * (3 - 2 * step)) / 60
  })

  return (
    <>
      <primitive object={hour} />
      <primitive object={minute} />
      {second && <primitive object={sweep} />}
    </>
  )
}
