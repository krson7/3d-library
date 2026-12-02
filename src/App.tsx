import { works } from './data/works'
import { useLayout } from './logic/layout'
import { useSoundEffects } from './logic/sound'
import { useEscape } from './logic/useEscape'
import { Stage } from './scene/Stage'
import { Overlay } from './ui/Overlay'
import { Reader } from './ui/Reader'

export function App() {
  const layout = useLayout(works.length)
  useEscape()
  useSoundEffects()

  return (
    <div className="app">
      <Stage layout={layout} />
      <Overlay compact={layout.compact} />
      <Reader layout={layout} />
    </div>
  )
}
