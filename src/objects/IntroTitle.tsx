import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal, useFrame, useLoader, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import gsap from 'gsap'
import { MeshBasicMaterial, Scene, ShaderMaterial, Shape, ShapeGeometry, SRGBColorSpace, type Group } from 'three'
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js'
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js'
import { ASSETS, CAMERA, SITE, TITLE } from '../constants'
import { startIntro } from '../logic/camera'
import type { Layout } from '../logic/layout'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 한 줄을 글자 하나씩의 얇은 입체로 만든다(글자 사이 간격을 직접 정하려고 한 자씩 나눈다). 줄의 가운데가 원점이다. */
function buildLine(font: Font, text: string, size: number) {
  const pieces = [...text].map((char) => {
    const geometry = new TextGeometry(char, { font, size, depth: size * TITLE.depth, curveSegments: 10, bevelEnabled: false })
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    geometry.translate(-(box.min.x + box.max.x) / 2, -(box.min.y + box.max.y) / 2, 0)
    return { geometry, width: box.max.x - box.min.x, height: box.max.y - box.min.y }
  })
  const gap = size * TITLE.spacing
  const width = pieces.reduce((sum, piece) => sum + piece.width, 0) + gap * (pieces.length - 1)
  const height = Math.max(...pieces.map((piece) => piece.height))
  let cursor = -width / 2
  const letters = pieces.map(({ geometry, width: w }) => {
    const x = cursor + w / 2
    cursor += w + gap
    return { geometry, x }
  })
  return { letters, width, height }
}

/** 모서리가 둥근 네모(로고를 올려 두는 흰 판). */
function roundedRect(width: number, height: number, radius: number) {
  const x = -width / 2
  const y = -height / 2
  const shape = new Shape()
  shape.moveTo(x + radius, y)
  shape.lineTo(x + width - radius, y)
  shape.absarc(x + width - radius, y + radius, radius, -Math.PI / 2, 0, false)
  shape.lineTo(x + width, y + height - radius)
  shape.absarc(x + width - radius, y + height - radius, radius, 0, Math.PI / 2, false)
  shape.lineTo(x + radius, y + height)
  shape.absarc(x + radius, y + height - radius, radius, Math.PI / 2, Math.PI, false)
  shape.lineTo(x, y + radius)
  shape.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false)
  return new ShapeGeometry(shape, 12)
}

/** 뒤의 방을 살짝 어둡게 누르는 막: 가운데가 진하고 가장자리로 갈수록 사라지는 둥근 그늘. */
function makeShade() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float fromCenter = length( vUv - 0.5 ) * 2.0;
        gl_FragColor = vec4( 0.03, 0.025, 0.02, smoothstep( 1.0, 0.25, fromCenter ) * uOpacity );
      }`,
  })
}

/**
 * 첫 화면의 이름: 익산시 로고와 "이리북초등학교"가 방 앞에 조용히 떠올랐다가 사라진다.
 * 서서히 나타나 잠시 머물고 서서히 사라지며, 사라지기 시작할 때 카메라가 책 쪽으로 다가간다.
 *
 * 방과는 따로, 방을 다 그린 뒤 그 위에 한 번 더 그린다. 그래서 방의 빛이나 색 보정(톤 매핑)의 영향을 받지 않아
 * 로고의 색이 원래 그대로 나온다. 같은 카메라로 그리므로 마우스를 움직이면 방과 함께 살짝 기울어, 방 안에 떠 있는 것으로 보인다.
 */
export function IntroTitle({ layout }: { layout: Layout }) {
  const [done, setDone] = useState(false)
  // 장면이 준비된 지금부터 시간을 잰다(이름이 사라지기 시작할 때에 맞춰 카메라가 다가간다)
  useEffect(() => startIntro(), [])
  return done ? null : <Title layout={layout} onDone={() => setDone(true)} />
}

function Title({ layout, onDone }: { layout: Layout; onDone: () => void }) {
  const font = useLoader(FontLoader, TITLE.font)
  const logo = useTexture(TITLE.logo)
  const aspect = useThree((state) => state.size.width / state.size.height)
  const overlay = useMemo(() => new Scene(), [])
  const root = useRef<Group>(null)
  const finish = useRef(onDone)
  finish.current = onDone

  useMemo(() => {
    logo.colorSpace = SRGBColorSpace
    logo.anisotropy = ASSETS.anisotropy
    logo.needsUpdate = true
  }, [logo])

  // 크기와 자리: 학교 이름이 화면 폭의 정해진 비율을 차지하게 하고, 그 위에 로고 판을 올린다
  const title = useMemo(() => {
    const distance = layout.cameraDistance - TITLE.z
    const visibleHeight = 2 * distance * Math.tan((CAMERA.fov * Math.PI) / 360)
    const visibleWidth = visibleHeight * aspect
    const fraction = layout.compact ? TITLE.compactWidthFraction : TITLE.widthFraction
    const unit = buildLine(font, SITE.school, 1)
    for (const letter of unit.letters) letter.geometry.dispose()
    const size = Math.min((visibleWidth * fraction) / unit.width, (visibleHeight * TITLE.maxHeightFraction) / unit.height)
    const name = buildLine(font, SITE.school, size)

    const badgeHeight = name.height * TITLE.badgeHeight
    const logoHeight = badgeHeight * (1 - TITLE.badgePadding * 2)
    const image = logo.image as { width: number; height: number }
    const logoWidth = (logoHeight * image.width) / image.height
    const badgeWidth = logoWidth + badgeHeight * TITLE.badgePadding * 3
    // 로고 판과 글자를 한 덩어리로 보고, 그 가운데가 정해진 높이에 오게 한다
    const gap = name.height * TITLE.badgeGap
    const total = badgeHeight + gap + name.height
    const nameY = TITLE.y - total / 2 + name.height / 2
    const [lineLength, lineThick, lineGap] = TITLE.underline
    const badgeY = TITLE.y + total / 2 - badgeHeight / 2
    return {
      letters: name.letters,
      nameY,
      underline: [name.width * lineLength, name.height * lineThick, nameY - name.height / 2 - name.height * lineGap] as [number, number, number],
      badgeY,
      badge: roundedRect(badgeWidth, badgeHeight, badgeHeight * TITLE.badgeRadius),
      logo: [logoWidth, logoHeight] as [number, number],
      shade: [visibleWidth * 1.6, visibleHeight * 1.6] as [number, number],
    }
  }, [font, logo, aspect, layout.cameraDistance, layout.compact])

  const materials = useMemo(() => {
    const flat = (color: string) => new MeshBasicMaterial({ color, transparent: true, opacity: 0, toneMapped: false })
    return {
      front: flat(TITLE.color),
      side: flat(TITLE.sideColor),
      badge: flat(TITLE.badgeColor),
      logo: new MeshBasicMaterial({ map: logo, transparent: true, opacity: 0, toneMapped: false }),
      shade: makeShade(),
    }
  }, [logo])

  useEffect(
    () => () => {
      for (const letter of title.letters) letter.geometry.dispose()
      title.badge.dispose()
    },
    [title],
  )
  useEffect(
    () => () => {
      for (const material of Object.values(materials)) material.dispose()
    },
    [materials],
  )

  // 움직임은 처음 한 번만 짠다: 서서히 나타나고(로고 먼저, 글자가 조금 뒤따라), 머물렀다가, 서서히 사라진다
  useEffect(() => {
    const group = root.current!
    const drift = reducedMotion() ? 0 : TITLE.drift
    const shade = materials.shade.uniforms.uOpacity
    const mark = [materials.badge, materials.logo]
    const name = [materials.front, materials.side]
    performance.mark('intro-title')

    const timeline = gsap.timeline({ delay: TITLE.startDelay, onComplete: () => finish.current() })
    timeline.fromTo(shade, { value: 0 }, { value: TITLE.dim, duration: TITLE.fadeIn, ease: 'sine.out' }, 0)
    timeline.fromTo(mark, { opacity: 0 }, { opacity: 1, duration: TITLE.fadeIn, ease: 'sine.inOut' }, 0)
    timeline.fromTo(name, { opacity: 0 }, { opacity: 1, duration: TITLE.fadeIn, ease: 'sine.inOut' }, TITLE.textDelay)
    const shown = TITLE.textDelay + TITLE.fadeIn
    // 나타나는 동안 아주 천천히 다가와 멈춘다
    timeline.fromTo(group.position, { z: TITLE.z - drift }, { z: TITLE.z, duration: shown + 0.6, ease: 'power2.out' }, 0)

    const leave = shown + TITLE.hold
    timeline.to([...mark, ...name], { opacity: 0, duration: TITLE.fadeOut, ease: 'sine.inOut' }, leave)
    timeline.to(shade, { value: 0, duration: TITLE.fadeOut, ease: 'sine.inOut' }, leave)
    timeline.to(group.position, { z: TITLE.z + drift, duration: TITLE.fadeOut, ease: 'power1.in' }, leave)
    return () => {
      timeline.kill()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 방을 다 그린 뒤(후처리까지 끝난 뒤) 그 위에 이름만 따로 그린다
  useFrame(({ gl, camera }) => {
    const autoClear = gl.autoClear
    gl.autoClear = false
    gl.setRenderTarget(null)
    gl.clearDepth()
    gl.render(overlay, camera)
    gl.autoClear = autoClear
  }, 2)

  return createPortal(
    <group ref={root} position={[0, 0, TITLE.z]}>
      <mesh material={materials.shade} renderOrder={0} position={[0, 0, -0.05]}>
        <planeGeometry args={title.shade} />
      </mesh>
      <mesh geometry={title.badge} material={materials.badge} renderOrder={1} position={[0, title.badgeY, 0]} />
      <mesh material={materials.logo} renderOrder={2} position={[0, title.badgeY, 0.002]}>
        <planeGeometry args={title.logo} />
      </mesh>
      {title.underline[0] > 0 && (
        <mesh material={materials.side} renderOrder={3} position={[0, title.underline[2], 0]}>
          <planeGeometry args={[title.underline[0], title.underline[1]]} />
        </mesh>
      )}
      {title.letters.map((letter, i) => (
        <mesh
          key={i}
          geometry={letter.geometry}
          material={[materials.front, materials.side]}
          renderOrder={3}
          position={[letter.x, title.nameY, 0]}
        />
      ))}
    </group>,
    overlay,
  )
}

useLoader.preload(FontLoader, TITLE.font)
useTexture.preload(TITLE.logo)
