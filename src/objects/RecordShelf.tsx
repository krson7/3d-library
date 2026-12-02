import type { ThreeEvent } from '@react-three/fiber'
import { works } from '../data/works'
import { view } from '../logic/camera'
import type { Layout } from '../logic/layout'
import { actions } from '../logic/store'
import { Decor } from './Decor'
import { IntroTitle } from './IntroTitle'
import { Lamp } from './Lamp'
import { Record } from './Record'
import { Room } from './Room'
import { Set } from './Set'

const block = (event: ThreeEvent<PointerEvent>) => event.stopPropagation()

/** 방 안의 모든 물체를 배치한다. 작업물만 반응하고 나머지는 배경이다. */
export function RecordShelf({ layout }: { layout: Layout }) {
  return (
    <>
      {/* 배경 소품: 클릭하면 "빈 곳 클릭"으로 처리하고, 뒤에 가려진 물체로 마우스가 새지 않게 막는다 */}
      <group onClick={() => !view.dragged && actions.deselect()} onPointerOver={block}>
        <Room compact={layout.compact} />
        <Set compact={layout.compact} />
        <Decor cabinet={layout.cabinet} compact={layout.compact} />
        <Lamp />
      </group>

      <IntroTitle layout={layout} />

      {works.map((work, i) => (
        <Record
          key={work.id}
          work={work}
          index={i}
          home={layout.homes[i]}
          layout={layout}
          neighborIds={[i - 1, i + 1]
            .filter((n) => works[n] && layout.homes[n][1] === layout.homes[i][1])
            .map((n) => works[n].id)}
        />
      ))}
    </>
  )
}
