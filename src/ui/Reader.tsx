import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { READER } from '../constants'
import { pagesOf, works, type Page, type Work } from '../data/works'
import type { Layout } from '../logic/layout'
import { playPageSound } from '../logic/sound'
import { actions, useLibrary } from '../logic/store'
import { usePicture } from '../logic/usePicture'
import { ARRIVAL } from '../logic/useRecordMotion'
import { makeCoverImage } from '../objects/textures'

const pad = (n: number) => String(n).padStart(2, '0')

/** 큰 제목 글자의 크기(em): 이름이 한 줄에 꽉 차도록 글자 수에 맞춘다. 대문자뿐인 이름은 글자가 넓어 더 작게 잡는다. */
const nameSize = (name: string) => Math.min(4.6, 23.2 / (name.length * (/[a-z]/.test(name) ? 0.56 : 0.74)))

/**
 * 펼쳐 읽는 화면. 3D 책이 읽는 자리에 도착하면 그 자리에서 책을 넘겨받아 표지를 펼치고, 책장을 넘겨 가며 읽게 한다.
 * 3D 화면 위에 HTML 로 그린다: 글자가 또렷하고, 사진의 색이 그대로 나오고, 화면 낭독기도 읽을 수 있다.
 *
 * 넓은 화면은 두 쪽을 나란히 펼치고(왼쪽 글, 오른쪽 사진), 좁은 화면은 한 쪽씩 넘긴다.
 *
 * 책장은 손으로 잡아 끌 수 있다: 끄는 만큼 종이가 따라오고, 놓으면 넘어가거나 제자리로 돌아간다.
 * 첫 장에서 뒤로 끌면 표지가 덮인다. 책 바깥을 누르거나 Esc 를 눌러도 덮인다.
 * 펼쳐 둔 책은 마우스를 따라 아주 조금 기울어, 손에 든 물건처럼 보인다.
 */
export function Reader({ layout }: { layout: Layout }) {
  const selectedId = useLibrary((s) => s.selectedId)
  const index = works.findIndex((w) => w.id === selectedId)
  // 다 덮은 뒤에도 3D 책이 다시 나타날 때까지 잠깐 남아 있어야 해서, 보여 줄 책을 따로 기억해 둔다
  const [shown, setShown] = useState(-1)
  // 표지 그림과 첫 펼침면의 사진을 한가할 때 미리 준비해 둔다(책을 꺼내는 순간에 만들면 움직임이 끊긴다)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      works.forEach((work, i) => {
        makeCoverImage(work, i, null)
        for (const page of pagesOf(work).slice(0, 4)) {
          const sources = page.kind === 'photos' ? page.shots.map((shot) => shot.src) : page.kind === 'brand' ? [page.logo, page.face.src, page.product.src] : []
          for (const src of sources) new Image().src = src
        }
      })
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [])
  if (index >= 0 && shown !== index) setShown(index)
  if (shown < 0) return null
  return <Book key={works[shown].id} work={works[shown]} index={shown} layout={layout} onGone={() => setShown(-1)} />
}

type Motion = { kind: 'open' | 'close' } | { kind: 'next' | 'prev'; to: number }
type Sheet = { side: 'right' | 'left' | 'single'; move: 'forward' | 'backward' | 'return'; front: ReactNode; back: ReactNode }

function Book({ work, index, layout, onGone }: { work: Work; index: number; layout: Layout; onGone: () => void }) {
  const { spread, pageWidth, pageHeight } = layout.reader
  const pages = useMemo(() => pagesOf(work), [work])
  const picture = usePicture(work.cover)
  const cover = useMemo(() => makeCoverImage(work, index, picture), [work, index, picture])
  const closing = useLibrary((s) => s.closing)
  const stillSelected = useLibrary((s) => s.selectedId === work.id)

  // at: 지금 펼친 자리(두 쪽 펼침에서는 몇 번째 펼침인지, 한 쪽 보기에서는 몇 번째 쪽인지)
  const [at, setAt] = useState(0)
  const [motion, setMotion] = useState<Motion | null>(null)
  const [stage, setStage] = useState<'waiting' | 'reading' | 'leaving'>('waiting')
  const last = (spread ? pages.length / 2 : pages.length) - 1
  const wantsClose = useRef(false)

  // 넘어가는 한 장의 진행 정도(0 = 아직 그대로, 1 = 다 넘어감). 끄는 동안 자주 바뀌므로 화면에 직접 적용한다
  const sheetRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const progress = useRef(0)
  const frame = useRef(0)
  const byHand = useRef(false)
  const grab = useRef<{ x: number; turning: boolean } | null>(null)
  const latest = useRef({ motion, at })
  latest.current = { motion, at }

  const duration = (kind: Motion['kind']) => (kind === 'open' ? READER.openMs : kind === 'close' ? READER.closeMs : READER.turnMs)

  const paint = (p: number) => {
    progress.current = p
    const sheet = sheetRef.current
    if (!sheet) return
    const move = sheet.dataset.move
    const angle = move === 'forward' ? -180 * p : move === 'backward' ? 180 * p : -180 * (1 - p)
    sheet.style.transform = `rotateY(${angle}deg)`
    // 종이가 서 있을수록 그늘지고, 그 아래 지면에도 그림자가 진다
    const lift = Math.sin(Math.PI * p)
    sheet.style.setProperty('--shade', lift.toFixed(3))
    bookRef.current?.style.setProperty('--lift', lift.toFixed(3))
  }

  /** 움직임을 시작한다. hand 가 참이면 손으로 끄는 중이라 저절로 넘어가지 않는다. */
  const begin = (next: Motion, hand = false) => {
    progress.current = 0
    byHand.current = hand
    playPageSound()
    setMotion(next)
  }

  const finishMotion = () => {
    const current = latest.current.motion
    if (!current) return
    if (current.kind === 'close') {
      // 다 덮였다: 3D 책을 다시 보이게 하고, 겹쳐 있던 표지는 서서히 지운다
      actions.finishReading()
      setStage('leaving')
      window.setTimeout(onGone, READER.swapMs)
      return
    }
    if ('to' in current) setAt(current.to)
    if (wantsClose.current) begin({ kind: 'close' })
    else setMotion(null)
    wantsClose.current = false
  }

  /** 지금 진행 정도에서 끝(1)까지, 또는 처음(0)으로 부드럽게 움직인다. */
  const run = (to: 0 | 1, ms: number) => {
    cancelAnimationFrame(frame.current)
    const from = progress.current
    const span = Math.max(160, ms * Math.abs(to - from))
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / span)
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      paint(from + (to - from) * eased)
      if (t < 1) frame.current = requestAnimationFrame(step)
      else if (to === 1) finishMotion()
      else setMotion(null)
    }
    frame.current = requestAnimationFrame(step)
  }

  // 새 움직임이 시작되면: 넘어갈 장을 지금 진행 정도로 그려 놓고, 손으로 끄는 게 아니면 끝까지 넘긴다
  useLayoutEffect(() => {
    if (!motion) {
      bookRef.current?.style.setProperty('--lift', '0')
      return
    }
    paint(progress.current)
    if (!byHand.current) run(1, duration(motion.kind))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // 3D 책이 읽는 자리에 도착하면 표지를 그 위에 겹쳐 띄우고, 다 겹쳐진 뒤 3D 책을 숨기며 펼치기 시작한다
  useEffect(() => {
    const arrive = window.setTimeout(() => {
      setStage('reading')
      begin({ kind: 'open' })
    }, ARRIVAL * 1000)
    const swap = window.setTimeout(() => actions.startReading(), ARRIVAL * 1000 + READER.swapMs)
    return () => {
      window.clearTimeout(arrive)
      window.clearTimeout(swap)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 도착하기 전에 취소되면(선택이 풀리면) 그냥 사라진다
  useEffect(() => {
    if (!stillSelected && stage === 'waiting') onGone()
  }, [stillSelected, stage, onGone])

  // 닫기 요청: 움직이는 중이면 끝난 뒤에 덮는다
  useEffect(() => {
    if (!closing || stage !== 'reading') return
    if (motion) {
      if (motion.kind !== 'close') wantsClose.current = true
    } else begin({ kind: 'close' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing, stage, motion])

  const go = useCallback(
    (to: number) => {
      if (motion || stage !== 'reading' || closing) return
      const target = Math.max(0, Math.min(last, to))
      if (target !== at) begin({ kind: target > at ? 'next' : 'prev', to: target })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [motion, stage, closing, last, at],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
        event.preventDefault()
        go(at + 1)
      } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
        event.preventDefault()
        go(at - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, at])

  // 책장을 잡아 끌기: 왼쪽으로 끌면 다음 장, 오른쪽으로 끌면 앞 장(첫 장에서는 표지가 덮인다)
  const reach = pageWidth * (spread ? 1.5 : 0.9)
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (motion || stage !== 'reading' || closing) return
    grab.current = { x: event.clientX, turning: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const held = grab.current
    if (!held) return
    const moved = event.clientX - held.x
    if (!held.turning) {
      if (Math.abs(moved) < 10) return
      const next: Motion | null =
        moved < 0 ? (at < last ? { kind: 'next', to: at + 1 } : null) : at > 0 ? { kind: 'prev', to: at - 1 } : { kind: 'close' }
      if (!next) {
        grab.current = null
        return
      }
      held.turning = true
      // 끄는 방향을 기준점으로 삼는다(반대로 되돌리면 진행 정도가 0으로 돌아간다)
      held.x = event.clientX - Math.sign(moved)
      begin(next, true)
      return
    }
    const forward = latest.current.motion?.kind === 'next'
    paint(Math.max(0, Math.min(1, ((forward ? -1 : 1) * (event.clientX - held.x)) / reach)))
  }
  const onPointerUp = () => {
    const held = grab.current
    grab.current = null
    if (!held?.turning || !latest.current.motion) return
    byHand.current = false
    run(progress.current > 0.25 ? 1 : 0, duration(latest.current.motion.kind))
  }

  // 펼쳐 둔 책은 마우스를 따라 아주 조금 기운다(넘기는 중이거나 덮을 때는 바로 선다)
  const settledRef = useRef(false)
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const book = bookRef.current
      if (!book) return
      const on = settledRef.current && event.pointerType === 'mouse'
      book.style.setProperty('--tilt-x', `${on ? (0.5 - event.clientY / window.innerHeight) * READER.tilt : 0}deg`)
      book.style.setProperty('--tilt-y', `${on ? (event.clientX / window.innerWidth - 0.5) * READER.tilt : 0}deg`)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  if (stage === 'waiting') return null

  const view = (n: number, side: 'left' | 'right' | 'single') => (
    <PageView page={pages[n]} number={n + 1} side={side} onJump={(page) => go(spread ? Math.floor((page - 1) / 2) : page - 1)} />
  )
  const coverFace = (
    <div className="page page--cover">
      <img src={cover} alt={`${work.title} 표지`} draggable={false} />
    </div>
  )
  const blank = <div className="page page--blank" />

  // 지금 움직임에 따라: 바닥에 깔린 쪽들과, 그 위에서 넘어가는 한 장(sheet)
  let baseLeft: ReactNode = null
  let baseRight: ReactNode = null
  let sheet: Sheet | null = null
  if (spread) {
    const left = (i: number) => view(i * 2, 'left')
    const right = (i: number) => view(i * 2 + 1, 'right')
    if (!motion) {
      baseLeft = left(at)
      baseRight = right(at)
    } else if (motion.kind === 'open') {
      baseRight = right(0)
      sheet = { side: 'right', move: 'forward', front: coverFace, back: left(0) }
    } else if (motion.kind === 'next') {
      baseLeft = left(at)
      baseRight = right(motion.to)
      sheet = { side: 'right', move: 'forward', front: right(at), back: left(motion.to) }
    } else if (motion.kind === 'prev') {
      baseLeft = left(motion.to)
      baseRight = right(at)
      sheet = { side: 'left', move: 'backward', front: left(at), back: right(motion.to) }
    } else {
      baseRight = right(at)
      sheet = { side: 'left', move: 'backward', front: left(at), back: coverFace }
    }
  } else {
    const page = (i: number) => view(i, 'single')
    if (!motion) baseRight = page(at)
    else if (motion.kind === 'open') {
      baseRight = page(0)
      sheet = { side: 'single', move: 'forward', front: coverFace, back: blank }
    } else if (motion.kind === 'next') {
      baseRight = page(motion.to)
      sheet = { side: 'single', move: 'forward', front: page(at), back: blank }
    } else if (motion.kind === 'prev') {
      baseRight = page(at)
      sheet = { side: 'single', move: 'return', front: page(motion.to), back: blank }
    } else {
      baseRight = page(at)
      sheet = { side: 'single', move: 'return', front: coverFace, back: blank }
    }
  }
  // 다 덮은 뒤 사라지는 동안에는 표지만 남긴다
  if (stage === 'leaving') {
    baseLeft = null
    baseRight = coverFace
    sheet = null
  }

  const style = {
    '--page-w': `${pageWidth}px`,
    '--page-h': `${pageHeight}px`,
    '--swap': `${READER.swapMs}ms`,
    '--accent': work.color,
    '--board': work.style?.paper ?? work.color,
    '--book-accent': work.accent,
  } as CSSProperties
  const settled = stage === 'reading' && !motion
  settledRef.current = settled && !closing
  if (!settledRef.current) {
    bookRef.current?.style.setProperty('--tilt-x', '0deg')
    bookRef.current?.style.setProperty('--tilt-y', '0deg')
  }
  const first = spread ? at * 2 + 1 : at + 1
  const where = spread ? `${first}–${first + 1}` : `${first}`

  return (
    <div
      className={`reader${spread ? '' : ' reader--single'}${stage === 'leaving' ? ' reader--leaving' : ''}`}
      style={style}
      data-book={work.id}
      role="dialog"
      aria-label={`${work.title} 읽기`}
    >
      <div
        ref={bookRef}
        className="reader__book"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {spread && <div className="reader__half reader__half--left">{baseLeft}</div>}
        <div className="reader__half reader__half--right">{baseRight}</div>
        {sheet && (
          <div ref={sheetRef} key={`${motion?.kind}-${at}`} data-move={sheet.move} className={`sheet sheet--${sheet.side}`}>
            <div className="sheet__face sheet__face--front">{sheet.front}</div>
            <div className="sheet__face sheet__face--back">{sheet.back}</div>
          </div>
        )}
      </div>

      <div className={`reader__controls${settled ? ' reader__controls--on' : ''}`}>
        <button type="button" className="reader__nav reader__nav--prev" onClick={() => go(at - 1)} disabled={at === 0} aria-label="앞 장으로">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button type="button" className="reader__nav reader__nav--next" onClick={() => go(at + 1)} disabled={at === last} aria-label="다음 장으로">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
        <p className="reader__where" aria-live="polite">
          {where} <span>/ {pages.length}쪽</span>
        </p>
      </div>
    </div>
  )
}

/**
 * 책의 한 쪽. 잡지 지면처럼 짠다: 위에 작은 책 이름과 번호, 넉넉한 여백, 아래에 가는 줄과 쪽 번호.
 * 글 쪽은 밝은 지면, 사진 쪽은 어두운 지면에 큰 사진을 위아래로 쌓는다. 글자 크기는 쪽 높이에 비례한다(styles.css 의 .page).
 */
function PageView({ page, number, side, onJump }: { page: Page; number: number; side: 'left' | 'right' | 'single'; onJump: (page: number) => void }) {
  const mark = page.kind === 'profile' || page.kind === 'reading' ? pad(page.order) : 'label' in page ? page.label : ''
  return (
    <article className={`page page--${page.kind} page--${side}`}>
      {'brand' in page && (
        <header className="page__head">
          <p className="page__brand">{page.brand}</p>
          <p className="page__mark">{mark}</p>
        </header>
      )}

      {page.kind === 'note' && (
        <>
          <h2 className="page__title">{page.heading}</h2>
          {page.body.map((text) => (
            <p key={text} className="page__text">
              {text}
            </p>
          ))}
          {page.words && (
            <dl className="page__words">
              {page.words.map(({ word, meaning }) => (
                <div key={word}>
                  <dt>{word}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          )}
          <footer className="page__foot">
            <span>{page.foot?.[0]}</span>
            <span>{page.foot?.[1] ?? number}</span>
          </footer>
        </>
      )}

      {page.kind === 'contents' && (
        <>
          <h2 className="page__title">{page.heading}</h2>
          <ol className="page__contents">
            {page.items.map((item, i) => (
              <li key={item.name}>
                <button type="button" onClick={() => onJump(item.page)} onPointerDown={(event) => event.stopPropagation()}>
                  <span className="page__contents-number">{pad(i + 1)}</span>
                  <span className="page__contents-name">{item.name}</span>
                  <span className="page__contents-english">{item.note}</span>
                  <span className="page__contents-page">{item.page}</span>
                </button>
              </li>
            ))}
          </ol>
          <footer className="page__foot">
            <span>{page.foot}</span>
            <span>{number}</span>
          </footer>
        </>
      )}

      {page.kind === 'profile' && (
        <>
          <p className="page__english">{page.also}</p>
          <h2 className="page__name">{page.name}</h2>
          <p className="page__summary">{page.summary}</p>
          {page.story.map((text) => (
            <p key={text} className="page__text">
              {text}
            </p>
          ))}
          <dl className="page__facts">
            {page.facts.map(({ label, value, wide }) => (
              <div key={label} className={wide ? 'page__fact page__fact--wide' : 'page__fact'}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <aside className="page__tip">
            <p className="page__tip-title">{page.tipTitle}</p>
            <p>{page.tip}</p>
          </aside>
          <footer className="page__foot">
            <span>{page.name}</span>
            <span>{number}</span>
          </footer>
        </>
      )}

      {page.kind === 'reading' && (
        <>
          <h2 className="mag__name" style={{ fontSize: `${nameSize(page.name)}em` }}>
            {page.name}
          </h2>
          <p className="mag__deck">{page.summary}</p>
          <h3 className="mag__title">{page.title}</h3>
          <div className="mag__body">
            {page.passage.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
          <div className="mag__bottom">
            <aside className="mag__quote">
              <p className="mag__kicker">{page.questionTitle}</p>
              <p>{page.question}</p>
            </aside>
            <dl className="mag__words">
              <p className="mag__kicker">{page.wordsTitle}</p>
              {page.words.map(({ word, meaning }) => (
                <div key={word}>
                  <dt>{word}</dt>
                  <dd lang="ko">{meaning}</dd>
                </div>
              ))}
            </dl>
          </div>
          <footer className="page__foot">
            <span>
              Photos:{' '}
              {page.credits.map((credit, i) => (
                <span key={credit.source}>
                  {i > 0 && ', '}
                  <a href={credit.source} target="_blank" rel="noreferrer" onPointerDown={(event) => event.stopPropagation()}>
                    {credit.text}
                  </a>
                </span>
              ))}
            </span>
            <span>{number}</span>
          </footer>
        </>
      )}

      {page.kind === 'photos' && (
        <>
          <figure className="mag__hero">
            <img src={page.shots[0].src} alt={page.shots[0].alt} draggable={false} />
          </figure>
          <div className="mag__row">
            <div className="mag__block">
              <p className="mag__num">{pad(page.order)}</p>
              <p className="mag__label">{page.name}</p>
            </div>
            {page.shots[1] && (
              <figure className="mag__second">
                <img src={page.shots[1].src} alt={page.shots[1].alt} draggable={false} />
              </figure>
            )}
          </div>
        </>
      )}

      {page.kind === 'brand' && (
        <>
          <div className={`page__plate${page.plain ? ' page__plate--plain' : ''}`} style={{ background: page.tone }}>
            <img className="page__logo" src={page.logo} alt={page.logoAlt} draggable={false} />
          </div>
          <div className="mag__row">
            <figure className="mag__second mag__face">
              <img src={page.face.src} alt={page.face.alt} draggable={false} />
            </figure>
            <figure className="mag__second">
              <img src={page.product.src} alt={page.product.alt} draggable={false} />
            </figure>
          </div>
        </>
      )}

      {page.kind === 'coming' && (
        <div className="page__coming">
          <h2 className="page__title">{page.heading}</h2>
          <p className="page__text">{page.body}</p>
        </div>
      )}
    </article>
  )
}
