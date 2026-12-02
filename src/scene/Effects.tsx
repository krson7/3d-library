import { useMemo } from 'react'
import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { BlendFunction, Effect, ToneMappingMode } from 'postprocessing'
import { Uniform } from 'three'
import { EFFECTS } from '../constants'

// 문제를 찾을 때 쓰는 주소 옵션: ?msaa=off 는 계단 현상 제거를 끈다
const multisampling = new URLSearchParams(window.location.search).get('msaa') === 'off' ? 0 : EFFECTS.multisampling

/** 카메라의 노출처럼 화면 전체 밝기를 배율로 조절한다(톤 매핑 앞에서). */
class ExposureEffect extends Effect {
  constructor(exposure: number) {
    super(
      'ExposureEffect',
      'uniform float exposure;\nvoid mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {\n\toutputColor = vec4( inputColor.rgb * exposure, inputColor.a );\n}',
      { uniforms: new Map([['exposure', new Uniform(exposure)]]) },
    )
  }
}

/**
 * 화면 전체에 입히는 후처리: 빛 번짐 → 노출 → 톤 매핑 → 색 보정 → 가장자리 어둡게 → 필름 입자.
 * 톤 매핑은 대비와 색이 또렷한 ACES 를 쓴다(Blender의 확인용 그림도 같은 방식으로 렌더한다).
 * 구석의 그늘은 Blender가 구운 조명에 이미 들어 있어서, 화면에서 따로 만들어 덧씌우지 않는다.
 * lowPower일 때는 계단 현상 제거를 끈다.
 */
export function Effects({ lowPower }: { lowPower: boolean }) {
  const exposure = useMemo(() => new ExposureEffect(EFFECTS.exposure), [])

  return (
    <EffectComposer key={lowPower ? 'low' : 'high'} multisampling={lowPower ? 0 : multisampling}>
      <Bloom
        mipmapBlur
        luminanceThreshold={EFFECTS.bloomThreshold}
        luminanceSmoothing={EFFECTS.bloomSmoothing}
        intensity={EFFECTS.bloomIntensity}
        radius={EFFECTS.bloomRadius}
      />
      <primitive object={exposure} dispose={null} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={EFFECTS.saturation} />
      <BrightnessContrast brightness={EFFECTS.brightness} contrast={EFFECTS.contrast} />
      <Vignette offset={EFFECTS.vignetteOffset} darkness={EFFECTS.vignetteDarkness} />
      <Noise opacity={EFFECTS.grainOpacity} blendFunction={BlendFunction.SOFT_LIGHT} />
    </EffectComposer>
  )
}
