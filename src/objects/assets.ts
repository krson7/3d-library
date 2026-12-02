import { useMemo } from 'react'
import { useGLTF, useTexture } from '@react-three/drei'
import {
  Mesh,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { ASSETS, TEXTURE } from '../constants'

// Blender에서 만든 에셋 묶음(blender-workspace/scripts/build_assets.py 가 내보낸다).
// 물체 이름과 재질 이름으로 필요한 부분을 꺼내 쓴다.
//
// 들어 있는 물체
//   Room                      벽, 허리 벽판, 몰딩, 마루
//   Set_Wide / Set_Compact    수납장, 꽂아 둔 책(실제 책 모델), 상자, 스피커, 창을 하나로 합친 것
//   Props_Wide                사진으로 만든 소품(탁상시계, 화분 둘, 벽시계)을 합친 것
//   Clock_Hour, Clock_Minute, WallClock_Hour, WallClock_Minute, WallClock_Second
//                             시곗바늘. 12시를 가리키게 서 있고, 바늘 축이 원점이다(웹에서 시각에 맞춰 돌린다)
//   Work_Wide_0..5 / Work_Compact_0..5   작업물 책(웹에서 움직인다. 표지는 웹에서 그려 입힌다)
//   Lamp                      펜던트 조명
// Lamp 와 시곗바늘을 뺀 모두에 Blender가 계산한 조명이 구워져 있다(두 번째 UV + 조명 그림).

type Options = {
  /** 재질 이름 -> 바꿔 끼울 재질. 없는 이름은 원래 재질을 그대로 쓴다. */
  materials?: Record<string, Material>
  /** 에셋에 적힌 자리를 그대로 둔다(기본은 원점으로 옮긴다. 웹이 자리를 정하는 물체가 대부분이라서) */
  keepPosition?: boolean
}

const isGlass = (name: string) => name.toLowerCase().includes('glass')
const isLeaf = (name: string) => name.toLowerCase().includes('leaves')
const finished = new WeakSet<Material>()

/** 재질 이름에 따라 정해 둔 손질을 한다. 색과 윤기는 Blender에서 이미 정해져 오고, 여기서는 웹에서만 할 수 있는 것을 한다. */
function finish(material: Material) {
  if (finished.has(material) || !(material instanceof MeshStandardMaterial)) return
  finished.add(material)
  const name = material.name
  // 질감이 이음매 없이 반복되게
  if ((ASSETS.tiled as readonly string[]).includes(name)) {
    for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) {
      if (!map) continue
      map.wrapS = map.wrapT = MirroredRepeatWrapping
      map.anisotropy = ASSETS.anisotropy
      map.needsUpdate = true
    }
  }
  // 꽂아 둔 책들의 겉모습 그림: 비스듬히 봐도 책등의 글자가 뭉개지지 않게
  if (name.startsWith('Books_')) {
    for (const map of [material.map, material.roughnessMap]) {
      if (!map) continue
      map.anisotropy = ASSETS.anisotropy
      map.needsUpdate = true
    }
  }
  if (isLeaf(name)) material.color.setRGB(...ASSETS.leafBoost)
  if (isGlass(name)) {
    material.transparent = true
    material.opacity = ASSETS.glassOpacity
    material.roughness = 0.05
    material.depthWrite = false
  }
  material.needsUpdate = true
}

let prepared = false

/** 처음 한 번만: 장면의 모든 재질을 손질한다. */
function prepare(scene: Object3D) {
  if (prepared) return
  prepared = true
  scene.traverse((child) => {
    if (!(child instanceof Mesh)) return
    for (const material of [child.material].flat()) finish(material)
  })
}

/** 에셋 묶음에서 물체 하나를 복제해 가져온다(형태 데이터는 공유하므로 가볍다). */
export function useAsset(name: string, options: Options = {}): Object3D {
  const { scene } = useGLTF(ASSETS.url)
  const { materials, keepPosition } = options

  return useMemo(() => {
    prepare(scene)
    const source = scene.getObjectByName(name)
    if (!source) throw new Error(`에셋 파일에 "${name}" 물체가 없습니다.`)
    const copy = source.clone(true)
    if (!keepPosition) copy.position.set(0, 0, 0)
    copy.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const replacement = materials?.[(child.material as Material).name]
      if (replacement) child.material = replacement
    })
    return copy
  }, [scene, name, materials, keepPosition])
}

/**
 * 작업물 책 한 권의 에셋 정보.
 *   base   Blender가 실제 책에서 구워 온 재질: 바탕 그림(닳은 자국, 속지), 거칠기와 "표지가 비치는 정도", 요철
 *   spans  표지 그림(뒤표지 · 책등 · 앞표지가 이어진 한 장)에서 각 면이 차지하는 자리. textures.ts 의 makeJacketArt 참고
 */
export function useWorkBook(objectName: string): { base: MeshStandardMaterial; spans: number[] } {
  const { scene } = useGLTF(ASSETS.url)
  return useMemo(() => {
    prepare(scene)
    const source = scene.getObjectByName(objectName)
    let base: MeshStandardMaterial | undefined
    source?.traverse((child) => {
      if (child instanceof Mesh && child.material instanceof MeshStandardMaterial) base ??= child.material
    })
    const spans = source?.userData.jacket as number[] | undefined
    if (!base || !spans) throw new Error(`에셋 파일에 "${objectName}" 책이 없거나 표지 정보가 없습니다.`)
    return { base, spans }
  }, [scene, objectName])
}

/** 에셋 안의 재질 원본을 이름으로 찾는다. */
export function useAssetMaterial(name: string): MeshStandardMaterial {
  const { scene, materials } = useGLTF(ASSETS.url)
  prepare(scene)
  const material = materials[name] as MeshStandardMaterial | undefined
  if (!material) throw new Error(`에셋 파일에 "${name}" 재질이 없습니다.`)
  return material
}

/** Blender에서 구운 조명 그림을 불러온다. 에셋의 두 번째 UV에 맞춰 쓰도록 설정해 돌려준다. */
export function useLightmap(url: string): Texture {
  const texture = useTexture(url)
  return useMemo(() => {
    texture.flipY = false
    texture.channel = 1
    texture.colorSpace = SRGBColorSpace
    texture.needsUpdate = true
    return texture
  }, [texture])
}

/** 구운 조명 그림을 원래 밝기로 되돌리는 배율(그림에는 0~1로 눌러 담겨 있다. π는 three.js 의 조명 단위 환산). */
export const BAKED_INTENSITY = ASSETS.lightmapRange * Math.PI * ASSETS.lightmapStrength

const AFTER_MAPS = '#include <lights_fragment_maps>'

/**
 * 구운 조명을 쓰는 재질의 셰이더 조각. 주변 사진에서 빛을 읽은 직후에 끼워 넣는다.
 *
 * 1) 주변 사진에서 오는 "퍼지는 빛"을 envDiffuse 배로 줄인다(0이면 없앤다).
 *    그 빛은 Blender가 그림자와 반사광까지 계산해 구운 그림에 이미 들어 있다.
 * 2) 광택 가리기: 구운 빛이 어두운 곳은 무언가에 가려진 곳이므로, 그만큼 주변 반사도 줄인다.
 *    주변 사진은 한 자리에서 찍은 것이라, 이렇게 하지 않으면 수납장 안이나 가구 밑에도 밝은 방이 그대로 비쳐 뿌옇게 뜬다.
 *    unveil 을 주면 그 값만큼 가리기를 푼다(뽑혀 나온 책은 가려져 있지 않다).
 */
function bakedLighting(envDiffuse: string, unveil?: string) {
  const texelToLight = (BAKED_INTENSITY / Math.PI).toFixed(4)
  return `${AFTER_MAPS}
#if defined( RE_IndirectDiffuse )
	iblIrradiance *= ${envDiffuse};
#endif
#if defined( USE_LIGHTMAP ) && defined( RE_IndirectSpecular )
	float bakedLight = dot( lightMapTexel.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * ${texelToLight};
	float openness = smoothstep( 0.0, ${ASSETS.openLight.toFixed(3)}, bakedLight );
	${unveil ? `openness = mix( openness, 1.0, ${unveil} );` : ''}
	radiance *= openness;
	#ifdef USE_CLEARCOAT
		clearcoatRadiance *= openness;
	#endif
#endif`
}

/** 구운 물체의 셰이더: 퍼지는 빛은 구운 그림에서만 받고, 표면에 비치는 광택(반사)만 실시간으로 남긴다. */
function bakedShader(shader: WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace(AFTER_MAPS, bakedLighting('0.0'))
}

/**
 * 구운 조명과 실시간 조명 사이를 오가는 셰이더(작업물 책용).
 * live.value 가 0이면 구운 조명만, 1이면 주변 사진의 실시간 조명만 받는다.
 * 구운 쪽의 세기는 재질의 lightMapIntensity 로 따로 조절한다.
 */
export function liveBlendShader(live: { value: number }) {
  return (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uLive = live
    shader.fragmentShader = `uniform float uLive;\n${shader.fragmentShader.replace(AFTER_MAPS, bakedLighting('uLive', 'uLive'))}`
  }
}

/**
 * 작업물 책의 셰이더. 실제 책 모델의 겉모습을 웹에서 다시 조립한다.
 *   색 = 바탕 그림(모서리의 닳은 자국, 속지) + 표지 그림 x 표지가 비치는 정도
 * 표지 그림(map)은 웹에서 제목을 넣어 그린 것이고, 바탕 그림(base)과 비치는 정도(거칠기 그림의 파랑 칸)는
 * Blender가 실제 책의 재질에서 구워 온 것이다. 이 둘은 표지 그림과 다른 UV(세 번째)를 쓴다.
 * 금박 자리(metalnessMap 의 파랑 칸)는 금속처럼 반짝이되, 닳아서 벗겨진 곳에는 금박도 없다.
 * 조명은 liveBlendShader 와 같다(꽂혀 있을 때는 구운 조명, 뽑혀 나오면 실시간 조명).
 */
export function workBookShader(live: { value: number }, base: Texture) {
  const blend = liveBlendShader(live)
  const foilRoughness = TEXTURE.foilRoughness.toFixed(3)
  return (shader: WebGLProgramParametersWithUniforms) => {
    blend(shader)
    shader.uniforms.uBase = { value: base }
    const fragment = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
	float jacketShow = texture2D( roughnessMap, vRoughnessMapUv ).b;
	diffuseColor.rgb = texture2D( uBase, vRoughnessMapUv ).rgb + diffuseColor.rgb * jacketShow;
	float foil = texture2D( metalnessMap, vMetalnessMapUv ).b * jacketShow;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
	roughnessFactor = mix( roughnessFactor, ${foilRoughness}, foil );`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
	metalnessFactor = foil;`,
      )
    shader.fragmentShader = `uniform sampler2D uBase;\n${fragment}`
  }
}

/** 물체 안의 모든 재질을 구운 조명을 쓰는 재질로 바꾼다(유리와 창밖 풍경은 빼고). */
export function useBaked(object: Object3D, lightmap: Texture) {
  useMemo(() => {
    const converted = new Map<Material, Material>()
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const source = child.material as Material
      if (!(source instanceof MeshStandardMaterial) || isGlass(source.name)) return
      let baked = converted.get(source)
      if (!baked) {
        const copy = source.clone()
        copy.lightMap = lightmap
        copy.lightMapIntensity = BAKED_INTENSITY
        copy.envMapIntensity = ASSETS.bakedEnvIntensity
        copy.onBeforeCompile = bakedShader
        copy.customProgramCacheKey = () => 'baked'
        converted.set(source, copy)
        baked = copy
      }
      child.material = baked
    })
  }, [object, lightmap])
}

/**
 * 잎이 바람에 살랑이게 한다(화분의 잎 재질에 쓴다). 꼭짓점을 조금씩 밀어 움직이는 것이라 구운 조명은 그대로 남는다.
 * 줄기(origin 을 지나는 세로선)에서 멀고 높이 있는 잎일수록 많이 움직이고, 화분 가까이는 움직이지 않는다.
 *   time    흐르는 시간(초). 값을 매 장면 갱신해 주어야 한다
 *   origin  식물의 밑동 자리,  reach  잎이 퍼진 반지름,  amount  잎 끝이 움직이는 거리
 */
export function addSway(material: MeshStandardMaterial, time: { value: number }, origin: Vector3, reach: number, amount: number) {
  // 같은 재질에 두 번 넣지 않는다
  if (material.userData.sway) return
  material.userData.sway = true
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.uSwayTime = time
    shader.uniforms.uSwayOrigin = { value: origin }
    shader.uniforms.uSwayReach = { value: reach }
    shader.uniforms.uSwayAmount = { value: amount }
    // 방향마다 두 겹으로 흔든다: 큰 흔들림(가지째 천천히) + 잔떨림(잎 하나하나 빠르게)
    const vertex = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
	vec3 swayFrom = transformed - uSwayOrigin;
	float swayWeight = clamp( length( swayFrom.xz ) / uSwayReach, 0.0, 1.0 ) * smoothstep( 0.0, uSwayReach, swayFrom.y ) * uSwayAmount;
	transformed.x += ( sin( uSwayTime * 1.1 + swayFrom.y * 2.3 + swayFrom.z * 1.7 ) + 0.3 * sin( uSwayTime * 3.1 + swayFrom.x * 11.0 + swayFrom.y * 7.0 ) ) * swayWeight;
	transformed.z += ( cos( uSwayTime * 0.9 + swayFrom.x * 2.1 ) * 0.6 + 0.3 * sin( uSwayTime * 2.7 + swayFrom.z * 9.0 ) ) * swayWeight;
	transformed.y += sin( uSwayTime * 1.7 + swayFrom.x * 3.1 + swayFrom.z * 2.9 ) * 0.4 * swayWeight;`,
    )
    shader.vertexShader = `uniform float uSwayTime;
uniform vec3 uSwayOrigin;
uniform float uSwayReach;
uniform float uSwayAmount;
${vertex}`
  }
  material.customProgramCacheKey = () => `${key}-sway`
  material.needsUpdate = true
}

useGLTF.preload(ASSETS.url)
