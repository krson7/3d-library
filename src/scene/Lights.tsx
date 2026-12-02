import { Environment } from '@react-three/drei'
import { ENV } from '../constants'

const showSpheres = new URLSearchParams(window.location.search).has('probe')

/**
 * 웹에는 따로 켜는 조명이 없다. 빛은 두 가지에서 온다.
 * - 구운 조명: 방, 수납장, 책, 소품에 Blender가 계산해 넣은 빛과 그림자(각 물체의 재질에 들어 있다).
 * - 주변 사진(여기서 불러온다): Blender가 수납장 앞에서 사방을 찍은 사진. 표면의 광택(반사)과,
 *   뽑혀 나온 작업물 책·펜던트 조명의 실시간 조명에 쓴다. 밝기는 사진에 이미 들어 있어 그대로 쓴다.
 */
export function Lights({ compact }: { compact: boolean }) {
  return (
    <>
      <Environment files={compact ? ENV.files.compact : ENV.files.wide} />
      {showSpheres && <Spheres />}
    </>
  )
}

/** 빛 방향 확인용 공 두 개(거울, 흰 무광). Blender에서 --probe 로 렌더한 그림과 같은 자리에 놓여 비교할 수 있다. */
function Spheres() {
  const [x, y, z] = ENV.spheresAt
  return (
    <>
      <mesh position={[x, y, z]}>
        <sphereGeometry args={[0.3, 48, 32]} />
        <meshStandardMaterial color="#ffffff" metalness={1} roughness={0.03} />
      </mesh>
      <mesh position={[x + 0.75, y, z]}>
        <sphereGeometry args={[0.3, 48, 32]} />
        <meshStandardMaterial color="#cccccc" metalness={0} roughness={1} />
      </mesh>
    </>
  )
}
