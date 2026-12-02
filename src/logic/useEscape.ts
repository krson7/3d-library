import { useEffect } from 'react'
import { actions } from './store'

/** Esc를 누르면 선택을 해제한다. */
export function useEscape() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') actions.deselect()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
