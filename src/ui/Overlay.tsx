import { useProgress } from '@react-three/drei'
import { SITE } from '../constants'
import { works } from '../data/works'
import { actions, useLibrary } from '../logic/store'

/** 3D 화면 위에 얹는 HTML: 사이트 이름, 키보드용 책 목록, 안내 문구. 책을 펼쳐 읽는 화면은 ui/Reader 가 따로 그린다. */
export function Overlay({ compact }: { compact: boolean }) {
  const selectedId = useLibrary((s) => s.selectedId)
  const pointedId = useLibrary((s) => s.focusedId ?? s.hoveredId)
  // 3D 에셋을 내려받는 동안에는 안내 문구 자리에 진행 상황을 보여 준다
  const { active: loading, progress } = useProgress()

  const selected = works.find((w) => w.id === selectedId)
  const pointed = works.find((w) => w.id === pointedId)

  return (
    <div className={`overlay${compact ? ' overlay--compact' : ''}${selected ? ' overlay--inspecting' : ''}`}>
      {/* 책을 펼쳐 읽는 동안 뒤의 장면을 어둡게 누르는 막 */}
      <div className={`scrim${selected ? ' scrim--on' : ''}`} aria-hidden="true" />
      <h1 className="brand">
        {SITE.region} {SITE.school}
      </h1>

      {/* 화면에는 보이지 않지만 Tab으로 이동하고 Enter로 선택할 수 있는 버튼 목록 */}
      <nav className="sr-only" aria-label="책 목록">
        {works.map((work) => (
          <button
            key={work.id}
            type="button"
            aria-pressed={work.id === selectedId}
            onFocus={() => actions.focus(work.id)}
            onBlur={() => actions.blur(work.id)}
            onClick={() => actions.select(work.id)}
          >
            {work.title}
          </button>
        ))}
      </nav>

      <p className={`hint${selected ? ' hint--hidden' : ''}`} aria-hidden="true">
        {loading ? `불러오는 중 ${Math.round(progress)}%` : pointed ? pointed.title : '드래그로 둘러보고, 책을 골라 보세요'}
      </p>
    </div>
  )
}
