import { useEffect, useRef } from 'react'
import { MOTION, SOUND } from '../constants'
import { getState, useLibrary } from './store'

// 효과음은 파일 없이 브라우저에서 직접 합성한다(종이가 스치는 소리는 걸러 낸 잡음으로 만든다).
// 브라우저 정책상 사용자가 한 번 클릭하거나 키를 누른 뒤부터 소리가 난다.

let context: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null

function unlock() {
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = SOUND.master
    master.connect(context.destination)

    noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (context.state === 'suspended') void context.resume()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

/** 걸러 낸 잡음 한 줄기: 주파수가 from에서 to로 움직이며 스치는 소리를 낸다. */
function swish(from: number, to: number, duration: number, volume: number, delay = 0) {
  if (!context || !master || !noise) return
  const start = context.currentTime + delay
  const source = context.createBufferSource()
  source.buffer = noise
  source.loop = true

  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 1.1
  filter.frequency.setValueAtTime(from, start)
  filter.frequency.exponentialRampToValueAtTime(to, start + duration)

  const gain = context.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + duration * 0.25)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

  source.connect(filter).connect(gain).connect(master)
  source.start(start)
  source.stop(start + duration + 0.05)
}

/** 낮고 짧은 "툭" 소리. */
function thud(volume: number, delay = 0) {
  if (!context || !master) return
  const start = context.currentTime + delay
  const osc = context.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(110, start)
  osc.frequency.exponentialRampToValueAtTime(48, start + 0.12)
  const gain = context.createGain()
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16)
  osc.connect(gain).connect(master)
  osc.start(start)
  osc.stop(start + 0.2)
}

const sounds = {
  hover: () => swish(2600, 3400, 0.07, SOUND.hoverVolume),
  pull: () => {
    swish(700, 2200, MOTION.pullDuration + 0.1, SOUND.pullVolume)
    swish(1600, 900, 0.34, SOUND.pullVolume * 0.45, MOTION.pullDuration + 0.25)
  },
  return: () => {
    const total = MOTION.returnDuration + MOTION.slideInDuration
    swish(2000, 600, MOTION.slideInDuration, SOUND.returnVolume, MOTION.returnDuration - 0.05)
    thud(SOUND.thudVolume, total - 0.03)
  },
}

/** 책장이 넘어가는 소리(종이가 스치는 짧은 소리). */
export function playPageSound() {
  if (getState().muted) return
  swish(1500, 3200, 0.22, SOUND.pullVolume * 0.7)
  swish(2600, 1200, 0.3, SOUND.pullVolume * 0.4, 0.16)
}

function play(name: keyof typeof sounds) {
  if (getState().muted) return
  sounds[name]()
}

/** 상태 변화를 지켜보다가 알맞은 효과음을 낸다. */
export function useSoundEffects() {
  const selectedId = useLibrary((s) => s.selectedId)
  const pointedId = useLibrary((s) => s.focusedId ?? s.hoveredId)
  const prevSelected = useRef(selectedId)

  useEffect(() => {
    if (selectedId && selectedId !== prevSelected.current) play('pull')
    else if (!selectedId && prevSelected.current) play('return')
    prevSelected.current = selectedId
  }, [selectedId])

  useEffect(() => {
    if (pointedId && pointedId !== getState().selectedId) play('hover')
  }, [pointedId])
}
