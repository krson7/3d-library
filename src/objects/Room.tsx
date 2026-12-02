import { useMemo } from 'react'
import { ASSETS } from '../constants'
import { useAsset, useBaked, useLightmap } from './assets'

/**
 * 방(Blender 에셋 "Room": 벽, 허리 벽판, 몰딩, 마루).
 * 방에는 Blender에서 구운 조명을 입힌다. 수납장 폭과 창 유무가 달라 화면 종류마다 그림이 다르다.
 */
export function Room({ compact }: { compact: boolean }) {
  const room = useAsset('Room')
  const lightmap = useLightmap(compact ? ASSETS.lightmaps.room.compact : ASSETS.lightmaps.room.wide)
  useBaked(room, lightmap)
  // 벽은 두 가지가 들어 있다: 창 자리가 뚫린 것(넓은 화면)과 막힌 것(좁은 화면)
  // 그리기 전에 바로 정해야 한다(나중에 바꾸면 막힌 벽이 창을 가린 채 한두 장면 보인다)
  useMemo(() => {
    const open = room.getObjectByName('Room_Wall_Open')
    const solid = room.getObjectByName('Room_Wall_Solid')
    if (open) open.visible = !compact
    if (solid) solid.visible = compact
  }, [room, compact])

  return <primitive object={room} />
}
