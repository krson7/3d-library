import { useEffect, useMemo, useRef } from 'react'
import { MeshStandardMaterial, type Group } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { ASSETS, RECORD, TEXTURE } from '../constants'
import type { Work } from '../data/works'
import { view } from '../logic/camera'
import type { Layout, Vec3 } from '../logic/layout'
import { actions, useLibrary, useRecordStatus } from '../logic/store'
import { useBakeBlend } from '../logic/useBakeBlend'
import { usePicture } from '../logic/usePicture'
import { useRecordMotion } from '../logic/useRecordMotion'
import { BAKED_INTENSITY, useAsset, useLightmap, useWorkBook, workBookShader } from './assets'
import { makeJacketArt } from './textures'

type Props = {
  work: Work
  index: number
  home: Vec3
  layout: Layout
  /** 같은 칸에서 바로 옆에 꽂힌 작업물들 */
  neighborIds: string[]
}

/**
 * 꺼내 읽을 수 있는 책 한 권(파일 이름은 처음 콘셉트였던 "레코드판"에서 왔다).
 * 형태는 Blender 에셋 "Work_<화면>_<번호>"로, 실제 양장본을 본뜬 모델이다.
 * 표지(뒤표지 · 책등 · 앞표지)는 책마다 제목을 넣어 새로 그려 입히고,
 * 모서리의 닳은 자국과 속지는 실제 책에서 구워 온 것을 그 위에 얹는다(workBookShader).
 * 움직임과 마우스 반응은 바깥 <group>에 걸려 있다. 에셋의 +z 면이 앞표지, -x 쪽이 책장에서 보이는 책등이다.
 * 꺼내져 읽는 자리에 도착하면 펼쳐 읽는 화면(ui/Reader)이 그 자리에서 책을 넘겨받고, 그동안 이 3D 책은 숨는다.
 *
 * 조명: 꽂혀 있을 때는 그 자리에서 구운 조명을, 뽑혀 나오면 주변 사진의 실시간 조명을 받는다(useBakeBlend).
 */
export function Record({ work, index, home, layout, neighborIds }: Props) {
  const ref = useRef<Group>(null)
  const status = useRecordStatus(work.id, neighborIds)
  useRecordMotion(ref, status, home, layout)
  // 펼쳐 읽는 화면이 책을 넘겨받은 동안에는 숨는다
  const handedOver = useLibrary((s) => s.reading && s.selectedId === work.id)

  const compact = layout.compact
  const name = `Work_${compact ? 'Compact' : 'Wide'}_${index}`
  const lightmap = useLightmap(compact ? ASSETS.lightmaps.works.compact : ASSETS.lightmaps.works.wide)
  const { base, spans } = useWorkBook(name)
  const picture = usePicture(work.cover)
  const live = useMemo(() => ({ value: 0 }), [])

  const material = useMemo(() => {
    const art = makeJacketArt(work, index, spans, compact ? TEXTURE.compactJacketWidth : TEXTURE.jacketWidth, picture)
    const book = new MeshStandardMaterial({
      map: art.map,
      // 금박 자리만 금속처럼 반짝인다
      metalnessMap: art.foil,
      metalness: 1,
      // 거칠기와 요철은 실제 책의 것
      roughnessMap: base.roughnessMap,
      roughness: 1,
      normalMap: base.normalMap,
      normalScale: base.normalScale.clone(),
      // 마우스를 올리면 표지 색으로 살짝 밝아진다
      emissive: work.style?.band ?? work.color,
      emissiveIntensity: 0,
      lightMap: lightmap,
      lightMapIntensity: BAKED_INTENSITY,
    })
    book.name = base.name
    book.onBeforeCompile = workBookShader(live, base.map!)
    book.customProgramCacheKey = () => 'work-book'
    return book
  }, [work, index, spans, compact, picture, base, lightmap, live])

  const list = useMemo(() => [material], [material])
  useBakeBlend(status === 'selected', live, list, BAKED_INTENSITY)

  useEffect(
    () => () => {
      material.map?.dispose()
      material.metalnessMap?.dispose()
      material.dispose()
    },
    [material],
  )

  material.emissiveIntensity = status === 'hovered' ? RECORD.hoverGlow : 0

  const replacements = useMemo(() => ({ [material.name]: material }), [material])
  const book = useAsset(name, { materials: replacements })

  const onOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    actions.hover(work.id)
  }
  const onOut = () => {
    actions.unhover(work.id)
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // 드래그로 둘러보다 손을 뗀 것은 선택으로 치지 않는다
    if (view.dragged) return
    actions.select(work.id)
  }

  return (
    <group ref={ref} visible={!handedOver} onPointerOver={onOver} onPointerOut={onOut} onClick={onClick}>
      <primitive object={book} />
    </group>
  )
}
