import { kpopPages } from './kpop'
import { leaderPages } from './leaders'

/** 책의 한 쪽. 종류마다 모양이 다르다(ui/Reader.tsx 가 그린다). brand 는 쪽 위에 작게 찍히는 책 이름이다. */
export type Page =
  /** 글로 된 안내 쪽: 제목, 문단들, 낱말 풀이, 맨 아래 작은 글 두 개 */
  | { kind: 'note'; brand: string; label: string; heading: string; body: string[]; words?: { word: string; meaning: string }[]; foot?: string[] }
  /** 차례. note 는 이름 옆에 작게 붙는 글, foot 은 맨 아래 작은 글 */
  | { kind: 'contents'; brand: string; label: string; heading: string; foot?: string; items: { name: string; note: string; page: number }[] }
  /** 한 팀(또는 한 주제)을 소개하는 쪽: 이름, 한 줄 요약, 이야기 문단들, 항목별 정보, 덧붙이는 한마디 */
  | {
      kind: 'profile'
      brand: string
      order: number
      name: string
      /** 이름 위에 작게 붙는 다른 이름(예: 한글 이름) */
      also: string
      summary: string
      story: string[]
      /** wide 인 항목은 한 줄을 다 쓴다(멤버 이름처럼 긴 것) */
      facts: { label: string; value: string; wide?: boolean }[]
      tipTitle: string
      tip: string
    }
  /** 읽기 글 쪽: 이름, 글의 제목, 문단들, 낱말 풀이(낱말과 우리말 뜻), 생각해 볼 질문 */
  | {
      kind: 'reading'
      brand: string
      order: number
      name: string
      summary: string
      title: string
      passage: string[]
      wordsTitle: string
      words: { word: string; meaning: string }[]
      questionTitle: string
      question: string
      /** 맞은편 사진들의 출처: 찍은 사람과 라이선스, 원본 주소 */
      credits: { text: string; source: string }[]
    }
  /** 사진 쪽: 글씨 없이 사진만으로 지면을 꽉 채운다(한두 장을 위아래로). 출처는 맞은편 글 쪽 아래에 적는다 */
  | { kind: 'photos'; order: number; name: string; shots: { src: string; size: [number, number]; alt: string }[] }
  /** 회사를 보여 주는 쪽: tone 색으로 채운 면에 큰 로고(plain 이 아니면 흰색으로 바꿔 올린다), 그 아래 왼쪽에 인물 사진, 오른쪽에 대표 상품 사진 */
  | {
      kind: 'brand'
      logo: string
      logoAlt: string
      tone: string
      plain?: boolean
      face: { src: string; alt: string }
      product: { src: string; alt: string }
    }
  /** 아직 내용이 없는 책의 쪽 */
  | { kind: 'coming'; heading: string; body: string }

export type Work = {
  id: string
  /** 표지와 책등에 찍히는 제목 */
  title: string
  /** 표지 위쪽의 작은 글(책의 갈래) */
  label: string
  /** 표지의 제목 아래 한 줄 */
  subtitle: string
  description: string
  /** 표지 색 */
  color: string
  /** 책 속 지면의 포인트 색(번호 블록, 본문 첫 글자, 질문 상자). 책 한 권은 한 가지 색으로 통일한다. 없으면 빨강 */
  accent?: string
  /**
   * 출판물처럼 꾸민 표지(선택): 종이 색(paper), 글자색(ink), 띠와 번호 블록의 색(band).
   * 주면 큰 세리프 제목과 색 띠가 들어간 디자인이 되고, 없으면 color 한 가지 색에 흰 글자인 기본 표지가 된다
   */
  style?: { paper: string; ink: string; band: string }
  /**
   * 앞표지에 넣을 그림(선택). public 폴더 기준 경로를 적는다. 예: '/covers/book-1.jpg'
   * 세로로 긴 그림(가로 2 : 세로 3 쯤)을 권한다. 표지를 꽉 채우도록 잘라 넣는다. 비워 두면 제목으로 꾸민 기본 표지가 쓰인다.
   */
  cover?: string
  /** 책의 쪽들. 두 쪽씩 왼쪽·오른쪽으로 펼쳐진다. 비워 두면 "준비 중" 쪽이 나온다 */
  pages?: Page[]
}

// 책 목록. 항목을 고치거나 추가하면 화면에 그대로 반영된다.
export const works: Work[] = [
  {
    id: 'book-1',
    title: 'K-POP STAR MAGAZINE',
    label: 'KIDS MAGAZINE',
    subtitle: 'Ten idol groups we love',
    description: '요즘 인기 있는 K-POP 그룹 열 팀을 사진과 함께 쉬운 영어로 소개해요.',
    color: '#d93a63',
    style: { paper: '#f4f1ea', ink: '#15120f', band: '#d5202a' },
    accent: '#d5202a',
    pages: kpopPages,
  },
  {
    id: 'book-2',
    title: 'WORLD BUSINESS LEADERS',
    label: 'KIDS MAGAZINE',
    subtitle: 'Eight people who lead big companies',
    description: '세계의 큰 회사를 이끄는 사람 여덟 명을 사진과 함께 영어로 소개해요.',
    color: '#2c66c9',
    style: { paper: '#111b33', ink: '#f2e9d5', band: '#c9a24e' },
    accent: '#1f4fd8',
    pages: leaderPages,
  },
  {
    id: 'book-3',
    title: '세 번째 책',
    label: '준비 중',
    subtitle: '곧 채워질 책이에요',
    description: '이 자리에 세 번째 책의 소개를 적습니다.',
    color: '#1f8f6b',
  },
  {
    id: 'book-4',
    title: '네 번째 책',
    label: '준비 중',
    subtitle: '곧 채워질 책이에요',
    description: '이 자리에 네 번째 책의 소개를 적습니다.',
    color: '#e0891f',
  },
  {
    id: 'book-5',
    title: '다섯 번째 책',
    label: '준비 중',
    subtitle: '곧 채워질 책이에요',
    description: '이 자리에 다섯 번째 책의 소개를 적습니다.',
    color: '#6a4cc2',
  },
  {
    id: 'book-6',
    title: '여섯 번째 책',
    label: '준비 중',
    subtitle: '곧 채워질 책이에요',
    description: '이 자리에 여섯 번째 책의 소개를 적습니다.',
    color: '#17889e',
  },
]

/** 책의 쪽들(내용이 없는 책은 "준비 중" 두 쪽). 언제나 짝수 쪽이다. */
export function pagesOf(work: Work): Page[] {
  const pages: Page[] = work.pages?.length
    ? [...work.pages]
    : [
        { kind: 'note', brand: work.title, label: work.label, heading: work.title, body: [work.description] },
        { kind: 'coming', heading: '곧 만나요', body: '이 책은 아직 만드는 중이에요.' },
      ]
  if (pages.length % 2) pages.push({ kind: 'coming', heading: '끝', body: '다 읽었어요!' })
  return pages
}
