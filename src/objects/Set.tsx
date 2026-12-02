import { useEffect, useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import { Color, MeshBasicMaterial, SRGBColorSpace } from 'three'
import { ASSETS } from '../constants'
import { useAsset, useBaked, useLightmap } from './assets'

/**
 * 움직이지 않는 것들을 하나로 합친 묶음: 수납장, 꽂아 둔 책(실제 책 모델), 눕힌 책 더미, 상자, 스피커, 창.
 * Blender가 이 자리 그대로 조명을 계산해 구웠으므로, 위치를 옮기지 않고 그대로 놓는다.
 * 넓은 화면과 좁은 화면은 배치가 달라 묶음과 구운 그림이 따로 있다.
 */
export function Set({ compact }: { compact: boolean }) {
  // 창밖 풍경: 실제 야외 사진에서 잘라 낸 그림을 창 뒤쪽 면에 붙이고, 스스로 빛나게 한다
  const view = useTexture(ASSETS.windowView)
  const materials = useMemo(() => {
    view.flipY = false
    view.colorSpace = SRGBColorSpace
    view.needsUpdate = true
    const color = new Color().setScalar(ASSETS.windowViewBrightness)
    return { Window_View: new MeshBasicMaterial({ map: view, color, toneMapped: false }) }
  }, [view])
  useEffect(() => () => materials.Window_View.dispose(), [materials])

  const set = useAsset(compact ? 'Set_Compact' : 'Set_Wide', { materials })
  const lightmap = useLightmap(compact ? ASSETS.lightmaps.set.compact : ASSETS.lightmaps.set.wide)
  useBaked(set, lightmap)

  return <primitive object={set} />
}
