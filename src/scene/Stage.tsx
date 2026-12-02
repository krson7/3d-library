import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { CAMERA, COLORS, RENDER } from '../constants'
import type { Layout } from '../logic/layout'
import { attachControls, view } from '../logic/camera'
import { actions, getState, useLibrary } from '../logic/store'
import { RecordShelf } from '../objects/RecordShelf'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { Lights } from './Lights'

// 주소 뒤에 ?quality=high 또는 ?quality=low 를 붙이면 자동 조절을 끄고 품질을 고정한다
const forcedQuality = new URLSearchParams(window.location.search).get('quality')

/** 3D 화면 전체: 캔버스, 카메라, 환경, 물체, 후처리를 조립한다. 그림자는 구운 조명에 들어 있어 실시간으로 계산하지 않는다. */
export function Stage({ layout }: { layout: Layout }) {
  // 프레임이 떨어지면 픽셀 비율을 낮추고 계단 현상 제거를 꺼서 60fps를 지킨다
  const [lowPower, setLowPower] = useState(forcedQuality === 'low')
  const maxDpr = lowPower ? RENDER.minPixelRatio : RENDER.maxPixelRatio

  // 드래그로 둘러보기, 휠로 다가가기. 물체를 선택해 보고 있는 동안은 시점을 고정한다
  const stage = useRef<HTMLDivElement>(null)
  const latest = useRef(layout)
  latest.current = layout
  useEffect(
    () => attachControls(stage.current!, () => latest.current, () => getState().selectedId !== null),
    [],
  )
  const pointing = useLibrary((s) => s.hoveredId !== null)
  const inspecting = useLibrary((s) => s.selectedId !== null)
  const cursor = pointing ? 'pointer' : inspecting ? 'default' : undefined

  return (
    <div ref={stage} className="stage" style={{ cursor }}>
    <Canvas
      dpr={[RENDER.minPixelRatio, maxDpr]}
      camera={{
        fov: CAMERA.fov,
        near: CAMERA.near,
        far: CAMERA.far,
        position: [0, 0, layout.cameraDistance],
      }}
      onPointerMissed={() => !view.dragged && actions.deselect()}
    >
      <color attach="background" args={[COLORS.background]} />
      {!forcedQuality && (
        <PerformanceMonitor onDecline={() => setLowPower(true)} onIncline={() => setLowPower(false)} />
      )}
      <CameraRig layout={layout} />
      {/* 에셋과 환경 사진을 내려받는 동안에는 아무것도 그리지 않는다 */}
      <Suspense fallback={null}>
        <Lights compact={layout.compact} />
        <RecordShelf layout={layout} />
      </Suspense>
      <Effects lowPower={lowPower} />
    </Canvas>
    </div>
  )
}
