import type { Page } from './works'

// 두 번째 책 "WORLD BUSINESS LEADERS"의 내용. 큰 회사를 이끄는 사람 여덟 명을 영어 읽기 글로 소개한다.
// 한 사람이 두 쪽을 쓴다: 왼쪽에 읽기 글(제목, 문단 셋, 낱말 셋, 질문), 오른쪽은 잡지 광고면처럼, 회사 색으로 채운 면에 큰 로고, 그 아래 왼쪽에 인물 사진과 오른쪽에 대표 상품 사진.
//
// 사실 확인: 직함과 태어난 해, 회사에 들어온 때는 영어 위키백과의 각 인물 문서에서 확인했다(2026년 12월 기준).
// 애플은 2026년 9월 1일에 대표가 팀 쿡에서 존 터너스로 바뀌었다. 직함이 바뀌면 여기를 고치면 된다.
//
// 사진: 인물 사진 대신, 그 사람이 이끄는 회사의 대표 상품 사진을 싣는다.
// 각 회사가 뉴스룸에 언론 보도용으로 공개한 공식 사진이다(테슬라만 위키미디어 공용의 CC BY-SA 사진).
// 보도용 사진은 저작권이 회사에 있고 보도·소개 목적으로 쓰라고 내놓은 것이라, 사진마다 출처(뉴스룸 주소)를 적는다.
// file 이 http 로 시작하면 그 주소가 출처이고, 아니면 위키미디어 공용의 파일 이름이다.
// 로고도 위키미디어 공용의 것이다(logos 폴더, 출처는 logos/logos.json). 저작권은 없는 단순한 도안이지만 각 회사의 상표다.
// 파일은 public/magazine/leaders 에 있고, 원본 주소와 라이선스는 같은 폴더의 credits.json 에도 적혀 있다.

type Leader = {
  /** 사진 파일 이름(public/magazine/leaders/<id>.jpg). 사진은 인물이 아니라 그 회사의 대표 상품이다 */
  id: string
  /** 회사 로고 파일 이름(public/magazine/leaders/logos/<logo>.svg) */
  logo: string
  /** 로고를 올리는 면의 색(그 회사를 대표하는 색). plain 이 참이면 로고를 흰색으로 바꾸지 않고 원래 색 그대로 쓴다 */
  tone: string
  plain?: boolean
  name: string
  company: string
  role: string
  born: number
  title: string
  passage: string[]
  words: [string, string][]
  question: string
  photo: { size: [number, number]; alt: string; by: string; license: string; file: string }
  /** 인물 사진(public/magazine/leaders/<id>-face.jpg). 위키미디어 공용의 자유 이용 사진이고 file 은 그 파일 이름이다 */
  face: { by: string; license: string; file: string }
}

const leaders: Leader[] = [
  {
    id: 'lee',
    logo: 'samsung',
    tone: '#ffffff',
    plain: true,
    name: 'Lee Jae-yong',
    company: 'Samsung',
    role: 'Executive Chairman',
    born: 1968,
    title: 'From a Small Shop to Your Pocket',
    passage: [
      'In 1938, Lee Byung-chul opened a small trading shop in Daegu that sold dried fish and noodles. He named it Samsung, or "three stars," hoping it would be big, bright, and last forever.',
      'His grandson, Lee Jae-yong, joined the company in 1991 and now leads it as executive chairman. The shop has become one of the largest electronics makers on Earth, producing smartphones, televisions, and memory chips.',
      'Leading it means making huge decisions, such as where to build a factory that costs billions of dollars.',
    ],
    words: [['trading', '무역, 물건을 사고파는 일'], ['produce', '만들어 내다'], ['decision', '결정']],
    question: 'Why do you think the founder chose the name "three stars"?',
    photo: { size: [1400, 1050], alt: 'Four Samsung Galaxy S26 Ultra phones in different colors.', by: 'Samsung Newsroom', license: 'press image', file: 'https://news.samsung.com/us/samsung-unveils-galaxy-s26-series/' },
    face: { by: 'KBS', license: 'CC BY 3.0', file: 'Lee_Jae-yong_in_2016.jpg' },
  },
  {
    id: 'ternus',
    logo: 'apple',
    tone: '#111111',
    name: 'John Ternus',
    company: 'Apple',
    role: 'Chief Executive Officer',
    born: 1975,
    title: 'The Engineer in Charge',
    passage: [
      'Apple began in 1976, when Steve Jobs and Steve Wozniak built a computer by hand. Fifty years later, on September 1, 2026, the company chose a new leader: John Ternus.',
      'Ternus is not a salesperson. He is an engineer who joined Apple in 2001 and spent twenty-five years designing its hardware. He helped develop the iPad and AirPods, and he guided the difficult switch to chips that Apple designs itself for Mac computers.',
      'He took over from Tim Cook, who had led Apple for fifteen years. Many people are curious to see what a company does when the person in charge loves building things.',
    ],
    words: [['engineer', '기술자, 공학자'], ['hardware', '기계 장치'], ['curious', '궁금해하는']],
    question: 'Should the leader of a company know how to make its products? Why?',
    photo: { size: [1400, 788], alt: 'An orange Apple iPhone 17 Pro, front and back.', by: 'Apple Newsroom', license: 'press image', file: 'https://www.apple.com/newsroom/2025/09/apple-unveils-iphone-17-pro-and-iphone-17-pro-max/' },
    face: { by: 'Tessa Bury', license: 'CC BY 4.0', file: 'John_Ternus_at_the_Apple_50th_Anniversary_Kickoff.jpg' },
  },
  {
    id: 'chey',
    logo: 'sk',
    tone: '#ffffff',
    plain: true,
    name: 'Chey Tae-won',
    company: 'SK Group',
    role: 'Chairman',
    born: 1960,
    title: 'A Company That Keeps Changing',
    passage: [
      'SK did not start with technology. It began by weaving cloth. Over the decades it moved into oil, then mobile phones, and then computer chips.',
      'Chey Tae-won is the chairman of SK Group, the second largest business group in Korea. One of its companies, SK hynix, makes memory chips that powerful artificial intelligence computers need, so engineers around the world depend on them.',
      'Chey also leads the Korea Chamber of Commerce and Industry, where he speaks for thousands of Korean businesses. He often says a company should be measured not only by its profit but also by the good it does for society.',
    ],
    words: [['weave', '(천을) 짜다'], ['depend on', '~에 의존하다'], ['profit', '이익']],
    question: 'How can a company do good for society?',
    photo: { size: [1400, 933], alt: 'SK hynix HBM3E memory chips.', by: 'SK hynix Newsroom', license: 'press image', file: 'https://news.skhynix.com/sk-hynix-begins-volume-production-of-the-worlds-first-12-layer-hbm3e/' },
    face: { by: 'Republic of Korea', license: 'CC BY-SA 2.0', file: 'Korea_Portuguese_Business_Forum_01_(cropped).jpg' },
  },
  {
    id: 'musk',
    logo: 'tesla',
    tone: '#d81f2a',
    name: 'Elon Musk',
    company: 'Tesla and SpaceX',
    role: 'Chief Executive Officer',
    born: 1971,
    title: 'Rockets That Come Back',
    passage: [
      'Elon Musk was born in Pretoria, South Africa, in 1971. As a boy he read science fiction and taught himself to program. At seventeen he left for Canada and later moved to the United States.',
      'Today he leads two very different companies. Tesla builds electric cars that run on batteries. SpaceX builds rockets, and it solved a problem many experts called impossible: landing a rocket so it can fly again.',
      'His biggest goal sounds like one of the novels he read as a child. He wants humans to live on Mars one day. Whether or not that happens, his companies have pushed older ones to move faster.',
    ],
    words: [['science fiction', '공상 과학 소설'], ['expert', '전문가'], ['impossible', '불가능한']],
    question: 'Would you like to live on Mars? Why?',
    photo: { size: [1400, 1050], alt: 'A white Tesla Model Y in a showroom.', by: 'Dllu', license: 'CC BY-SA 4.0', file: 'Tesla_Model_Y_2025_at_Santana_Row_dllu_02.jpg' },
    face: { by: 'Gage Skidmore', license: 'CC BY-SA 4.0', file: 'Elon_Musk_-_54820081119_(3x4_cropped,_Rule_of_thirds).jpg' },
  },
  {
    id: 'huang',
    logo: 'nvidia',
    tone: '#76b900',
    name: 'Jensen Huang',
    company: 'Nvidia',
    role: 'Co-founder and CEO',
    born: 1963,
    title: 'A Plan Made at a Restaurant Table',
    passage: [
      'In 1993, three engineers sat in a Denny\'s restaurant in California, drawing plans over coffee. One was Jensen Huang, who had washed dishes at a Denny\'s as a teenager. That day they decided to start Nvidia.',
      'Huang was born in Taiwan and moved to the United States as a child. Nvidia first made chips that helped video games show realistic pictures, and it nearly ran out of money more than once.',
      'Later, scientists found that the same chips were perfect for artificial intelligence. Nvidia became one of the most valuable companies in the world, and Huang, in his black leather jacket, became its famous face.',
    ],
    words: [['teenager', '십 대'], ['realistic', '진짜 같은'], ['valuable', '가치 있는']],
    question: 'How can a game product help science?',
    photo: { size: [1400, 788], alt: 'Nvidia GeForce RTX 50 Series graphics cards, a monitor, and a laptop.', by: 'NVIDIA Newsroom', license: 'press image', file: 'https://nvidianews.nvidia.com/news/nvidia-blackwell-geforce-rtx-50-series-opens-new-world-of-ai-computer-graphics' },
    face: { by: 'Anderseidesvik', license: 'CC BY-SA 4.0', file: 'Jensen_Huang_Stanford_2026-04-30_010_(cropped).jpg' },
  },
  {
    id: 'chung',
    logo: 'hyundai',
    tone: '#002c5f',
    name: 'Chung Eui-sun',
    company: 'Hyundai Motor Group',
    role: 'Executive Chairman',
    born: 1970,
    title: 'More Than a Car Company',
    passage: [
      'Hyundai, Kia, and Genesis look like rivals on the road, but they belong to one family: Hyundai Motor Group. Since 2020, Chung Eui-sun has led it as executive chairman.',
      'He believes the future of moving people is bigger than cars. Under his leadership the group has invested in electric vehicles, hydrogen power, and even robots. In 2021 it bought Boston Dynamics, known for robots that walk, jump, and dance.',
      'Outside of work, Chung has an unusual second job. For many years he has led the Korea Archery Association, supporting the national team famous for its gold medals.',
    ],
    words: [['rival', '경쟁자'], ['invest', '투자하다'], ['unusual', '흔하지 않은']],
    question: 'How do you think people will travel fifty years from now?',
    photo: { size: [1400, 933], alt: 'A Hyundai IONIQ 5 electric car parked in front of a building.', by: 'Hyundai Newsroom', license: 'press image', file: 'https://www.hyundai.news/eu/models/electrified/ioniq-5/press-kit/the-new-hyundai-ioniq-5.html' },
    face: { by: 'The White House', license: 'Public domain', file: 'Chung_Eui-sun_(2025)_cropped_1.jpg' },
  },
  {
    id: 'nadella',
    logo: 'microsoft',
    tone: '#f2f2f2',
    plain: true,
    name: 'Satya Nadella',
    company: 'Microsoft',
    role: 'Chairman and CEO',
    born: 1967,
    title: 'Be a Learn-It-All',
    passage: [
      'Satya Nadella grew up in Hyderabad, India, dreaming of becoming a professional cricket player. Instead he studied engineering, moved to the United States, and joined Microsoft in 1992.',
      'When he became chief executive in 2014, many people thought Microsoft\'s best days were over. Nadella changed the mood inside the company with one simple idea. He told employees to stop acting like "know-it-alls" and to become "learn-it-alls."',
      'He meant that being curious matters more than being the smartest person in the room. Microsoft began working with old rivals, focused on cloud computing, and grew stronger than ever.',
    ],
    words: [['employee', '직원'], ['mood', '분위기'], ['focus on', '~에 집중하다']],
    question: 'What is the difference between a "know-it-all" and a "learn-it-all"?',
    photo: { size: [1400, 894], alt: 'A Microsoft Surface Laptop and Surface Pro.', by: 'Microsoft', license: 'press image', file: 'https://blogs.windows.com/devices/2024/05/20/introducing-the-ultimate-copilot-pcs-the-all-new-surface-pro-and-surface-laptop/' },
    face: { by: 'Brian Smale and Microsoft', license: 'CC BY-SA 4.0', file: 'MS-Exec-Nadella-Satya-2017-08-31-22_(cropped).jpg' },
  },
  {
    id: 'zuckerberg',
    logo: 'meta',
    tone: '#0866ff',
    name: 'Mark Zuckerberg',
    company: 'Meta',
    role: 'Co-founder and CEO',
    born: 1984,
    title: 'A Website Built in a College Bedroom',
    passage: [
      'Mark Zuckerberg started programming when he was a child. As a boy he built a simple message system so the computers in his father\'s dental office could talk to the ones at home.',
      'In 2004, while he was a student at Harvard University, he launched a website from his dormitory room with a few friends. It let students share photos and news with classmates. They called it Facebook, and within a few years people all over the world were using it.',
      'The company is now named Meta, and it also owns Instagram and WhatsApp. Zuckerberg left college early to run it, but he says he has never stopped being a student of how people connect.',
    ],
    words: [['launch', '시작하다, 내놓다'], ['dormitory', '기숙사'], ['connect', '연결하다']],
    question: 'What are the good and bad sides of social media?',
    photo: { size: [1200, 675], alt: 'A person wearing a Meta Quest 3 headset.', by: 'Meta Newsroom', license: 'press image', file: 'https://about.fb.com/news/2023/09/meet-meta-quest-3-mixed-reality-headset/' },
    face: { by: 'Jeff Sainlar / Meta', license: 'CC BY-SA 4.0', file: 'Mark_Zuckerberg_(2025)_(cropped).jpg' },
  },
]

const MAGAZINE = 'WORLD BUSINESS LEADERS'

/** 책의 쪽들. 두 쪽씩 한 장면(왼쪽 글, 오른쪽 사진)으로 펼쳐진다. */
export const leaderPages: Page[] = leaders.flatMap((leader, i): Page[] => [
  {
    kind: 'reading',
    brand: MAGAZINE,
    order: i + 1,
    name: leader.name,
    summary: `${leader.company} · ${leader.role} · Born ${leader.born}`,
    title: leader.title,
    passage: leader.passage,
    wordsTitle: 'WORDS TO KNOW',
    words: leader.words.map(([word, meaning]) => ({ word, meaning })),
    questionTitle: 'THINK ABOUT IT',
    question: leader.question,
    credits: [
      { text: `${leader.face.by} (${leader.face.license})`, source: `https://commons.wikimedia.org/wiki/File:${leader.face.file}` },
      {
        text: `${leader.photo.by} (${leader.photo.license})`,
        source: leader.photo.file.startsWith('http') ? leader.photo.file : `https://commons.wikimedia.org/wiki/File:${leader.photo.file}`,
      },
    ],
  },
  {
    kind: 'brand',
    logo: `/magazine/leaders/logos/${leader.logo}.svg`,
    logoAlt: `${leader.company} logo`,
    tone: leader.tone,
    plain: leader.plain,
    face: { src: `/magazine/leaders/${leader.id}-face.jpg`, alt: `Portrait of ${leader.name}` },
    product: { src: `/magazine/leaders/${leader.id}.jpg`, alt: leader.photo.alt },
  },
])
