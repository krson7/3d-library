import { useSyncExternalStore } from 'react'

// 어떤 책에 마우스가 올라가 있고, 키보드 포커스가 있고, 꺼내져 있는지를 담는 상태.
//
// 책을 꺼내 읽는 흐름
//   select        책이 책장에서 나와 화면 가운데로 온다(3D)
//   startReading  도착하면 펼쳐 읽는 화면(ui/Reader)이 그 자리에서 책을 넘겨받아 펼친다. 이때부터 3D 책은 숨는다
//   deselect      닫아 달라는 요청. 읽는 중이면 펼친 책이 먼저 덮이고(closing), 아니면 바로 돌아간다
//   finishReading 다 덮였다. 3D 책이 다시 나타나 책장으로 돌아간다
type State = {
  hoveredId: string | null
  focusedId: string | null
  selectedId: string | null
  reading: boolean
  closing: boolean
  muted: boolean
}

let state: State = { hoveredId: null, focusedId: null, selectedId: null, reading: false, closing: false, muted: false }
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  const next = { ...state, ...patch }
  if ((Object.keys(next) as (keyof State)[]).every((key) => next[key] === state[key])) return
  state = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLibrary<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state))
}

export const getState = () => state

export const actions = {
  hover: (id: string) => {
    // 책을 꺼내 읽는 동안에는 다른 책이 반응하지 않는다
    if (!state.selectedId) set({ hoveredId: id })
  },
  unhover: (id: string) => {
    if (state.hoveredId === id) set({ hoveredId: null })
  },
  focus: (id: string) => {
    if (!state.selectedId) set({ focusedId: id })
  },
  blur: (id: string) => {
    if (state.focusedId === id) set({ focusedId: null })
  },
  select: (id: string) => {
    // 다른 책을 읽는 중이면 그 책부터 덮는다
    if (state.selectedId && state.selectedId !== id) return actions.deselect()
    set({ selectedId: id })
  },
  deselect: () => {
    if (!state.selectedId) return
    if (state.reading) set({ closing: true })
    else set({ selectedId: null, closing: false })
  },
  startReading: () => {
    if (state.selectedId) set({ reading: true })
  },
  finishReading: () => set({ selectedId: null, reading: false, closing: false }),
  toggleMute: () => set({ muted: !state.muted }),
}

/** near: 마우스가 올라간 물체의 바로 옆 이웃 */
export type RecordStatus = 'idle' | 'near' | 'hovered' | 'selected'

export function useRecordStatus(id: string, neighborIds: string[]): RecordStatus {
  return useLibrary((s) => {
    if (s.selectedId === id) return 'selected'
    const pointed = s.focusedId ?? s.hoveredId
    if (pointed === id) return 'hovered'
    if (pointed && pointed !== s.selectedId && neighborIds.includes(pointed)) return 'near'
    return 'idle'
  })
}
