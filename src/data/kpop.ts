import type { Page } from './works'

// 첫 번째 책 "K-POP STAR MAGAZINE"의 내용. 책 속 글은 영어로 쓴다.
// 초등학생이 읽는 영어라서 문장은 짧게, 현재형 위주로, 쉬운 낱말만 쓴다.
// 한 팀이 두 쪽을 쓴다: 왼쪽에 영어 읽기 글(제목, 문단, 낱말, 질문), 오른쪽에 지면을 꽉 채운 사진 두 장.
//
// 사실 확인: 데뷔 날짜, 소속사, 멤버는 한국어 위키백과의 각 그룹 문서에서 확인했다(2026년 12월 기준).
// 멤버가 바뀌거나 새 노래가 나오면 여기를 고치면 된다.
//
// 사진: 모두 위키미디어 공용(commons.wikimedia.org)에 "저작자 표시(CC BY)" 조건으로 공개된 것을 크기만 줄여 실었다.
// 이 조건은 누가 찍었는지와 라이선스를 함께 밝히면 쓸 수 있다는 뜻이라, 사진마다 출처를 적는다.
// 파일은 public/magazine/kpop 에 있고(<id>.jpg, <id>-2.jpg), 원본 주소와 라이선스는 같은 폴더의 credits.json 에도 적혀 있다.

type Shot = {
  /** 사진의 가로, 세로(px). 지면에 자리를 미리 잡는 데 쓴다 */
  size: [number, number]
  alt: string
  caption: string
  by: string
  license: string
  /** 위키미디어 공용의 파일 이름 */
  file: string
}

type Group = {
  /** 사진 파일 이름(public/magazine/kpop/<id>.jpg, <id>-2.jpg) */
  id: string
  kind: 'Boy group' | 'Girl group'
  name: string
  korean: string
  /** 소개 글: 어떤 팀인지(lead), 조금 더 알아보기(more) */
  lead: string
  more: string
  debut: string
  agency: string
  members: string[]
  songs: string[]
  tip: string
  photos: [Shot, Shot]
}

const groups: Group[] = [
  {
    id: 'cortis',
    kind: 'Boy group',
    name: 'CORTIS',
    korean: '코르티스',
    lead: 'CORTIS is a boy group with five members. They started in 2025.',
    more: 'They make their own songs, dances, and videos. Their first album is COLOR OUTSIDE THE LINES.',
    debut: 'August 18, 2025',
    agency: 'BigHit Music',
    members: ['Martin', 'James', 'Juhoon', 'Seonghyeon', 'Keonho'],
    songs: ['What You Want', 'GO!'],
    tip: 'The name CORTIS comes from the words COLOR OUTSIDE THE LINES. It means: think freely and try new things.',
    photos: [
      { size: [1400, 788], alt: 'The five members of CORTIS stand in a row and wave.', caption: 'At a photo event, August 2026', by: 'K-POPIT', license: 'CC BY 4.0', file: 'Cortis,_August_2026.jpg' },
      { size: [1400, 882], alt: 'The five members of CORTIS pose on a red carpet.', caption: 'At the TikTok Awards Korea, October 2025', by: 'TenAsia', license: 'CC BY 4.0', file: 'Cortis_at_TikTok_Awards_Korea.jpg' },
    ],
  },
  {
    id: 'ive',
    kind: 'Girl group',
    name: 'IVE',
    korean: '아이브',
    lead: 'IVE is a girl group with six members. Their songs are bright and full of confidence.',
    more: 'The leader is An Yujin. Their first song, ELEVEN, was a big hit. Their fans are called DIVE.',
    debut: 'December 1, 2021',
    agency: 'Starship Entertainment',
    members: ['An Yujin', 'Gaeul', 'Rei', 'Jang Wonyoung', 'Liz', 'Leeseo'],
    songs: ['ELEVEN', 'LOVE DIVE', 'I AM'],
    tip: 'IVE comes from the words I HAVE. It means: we show what we have with confidence.',
    photos: [
      { size: [1400, 708], alt: 'The six members of IVE stand in a row in white dresses.', caption: 'At the Golden Disc Awards, January 2026', by: 'TV10', license: 'CC BY 4.0', file: 'Ive_at_the_2026_Golden_Disc_Awards.png' },
      { size: [1400, 835], alt: 'The six members of IVE performing on a large stage.', caption: 'At the World Scout Jamboree concert, August 2023', by: 'Korea.net', license: 'CC BY-SA 2.0', file: 'IVE_(아이브)_performing_at_the_2023_World_Scout_Jamboree_K-POP_Super_Live_Concert.jpg' },
    ],
  },
  {
    id: 'riize',
    kind: 'Boy group',
    name: 'RIIZE',
    korean: '라이즈',
    lead: 'RIIZE is a boy group with six members. They sing fresh songs and dance very well.',
    more: 'Their first song is Get A Guitar. It has a fun guitar sound. Their fans are called BRIIZE.',
    debut: 'September 4, 2023',
    agency: 'SM Entertainment',
    members: ['Shotaro', 'Eunseok', 'Sungchan', 'Wonbin', 'Sohee', 'Anton'],
    songs: ['Get A Guitar', 'Love 119', 'Boom Boom Bass'],
    tip: 'RIIZE is made from two words: rise and realize. It means: we grow together and make our dreams come true.',
    photos: [
      { size: [1400, 674], alt: 'The six members of RIIZE stand in a row in black and white outfits.', caption: 'At the Melon Music Awards, November 2024', by: 'TenAsia', license: 'CC BY 3.0', file: 'Riize_at_the_2024_Melon_Music_Awards.png' },
      { size: [1280, 782], alt: 'The six members of RIIZE stand in a row in dark suits.', caption: 'At the Melon Music Awards, December 2023', by: 'TenAsia', license: 'CC BY 3.0', file: 'MMA_2023_Riize_1.jpg' },
    ],
  },
  {
    id: 'aespa',
    kind: 'Girl group',
    name: 'aespa',
    korean: '에스파',
    lead: 'aespa is a girl group with four members. They are famous for strong dances and a story about a future world.',
    more: 'The leader is Karina. Supernova and Whiplash were big hits in 2024. Their fans are called MY.',
    debut: 'November 17, 2020',
    agency: 'SM Entertainment',
    members: ['Karina', 'Giselle', 'Winter', 'Ningning'],
    songs: ['Next Level', 'Supernova', 'Whiplash'],
    tip: 'The fan name MY means my precious friend. The members think of their fans as their best friends.',
    photos: [
      { size: [1400, 933], alt: 'The four members of aespa on stage under purple lights.', caption: 'At the K-Link Festival, October 2024', by: 'plumflower snow', license: 'CC BY-SA 2.0', file: '241005_aespa_K-Link_Festival.jpg' },
      { size: [1400, 788], alt: 'The four members of aespa standing on stage.', caption: 'At the K-Link Festival, October 2024', by: 'plumflower snow', license: 'CC BY-SA 2.0', file: '241005_aespa_K-Link_Festival_02.jpg' },
    ],
  },
  {
    id: 'tws',
    kind: 'Boy group',
    name: 'TWS',
    korean: '투어스',
    lead: 'TWS is a boy group with six members. Their songs feel clean and fresh, like a sunny day.',
    more: 'The leader is Shinyu. Their first song, Plot Twist, is about meeting a new friend. Their fans are called 42.',
    debut: 'January 22, 2024',
    agency: 'Pledis Entertainment',
    members: ['Shinyu', 'Dohoon', 'Youngjae', 'Hanjin', 'Jihoon', 'Kyungmin'],
    songs: ['Plot Twist', "If I'm S, Can You Be My N?"],
    tip: 'TWS means TWENTY FOUR SEVEN WITH US. It means: we are with you all day, every day.',
    photos: [
      { size: [1400, 712], alt: 'The six members of TWS stand in a row in suits.', caption: 'At the Melon Music Awards, November 2024', by: 'TenAsia', license: 'CC BY 3.0', file: 'TWS_at_the_2024_Melon_Music_Awards.png' },
      { size: [1400, 699], alt: 'The six members of TWS stand in a row in winter jackets.', caption: 'On the way to a music show, February 2024', by: 'TenAsia', license: 'CC BY 3.0', file: 'TWS_at_Music_Bank_20240202.jpg' },
    ],
  },
  {
    id: 'lesserafim',
    kind: 'Girl group',
    name: 'LE SSERAFIM',
    korean: '르세라핌',
    lead: 'LE SSERAFIM is a girl group with five members. Their songs say: do not be afraid, keep going.',
    more: 'The leader is Kim Chaewon. They are famous for powerful dances. Their fans are called FEARNOT.',
    debut: 'May 2, 2022',
    agency: 'Source Music',
    members: ['Kim Chaewon', 'Sakura', 'Huh Yunjin', 'Kazuha', 'Hong Eunchae'],
    songs: ['FEARLESS', 'ANTIFRAGILE', 'Perfect Night'],
    tip: "Mix the letters of LE SSERAFIM and you get I'M FEARLESS. It means: I am not afraid.",
    photos: [
      { size: [1400, 830], alt: 'The five members of LE SSERAFIM stand in a row in dresses.', caption: 'At the Golden Disc Awards, January 2026', by: 'TV10', license: 'CC BY 3.0', file: 'Le_Sserafim_at_the_2026_Golden_Disc_Awards.png' },
      { size: [1400, 1052], alt: 'The five members of LE SSERAFIM together on stage.', caption: 'In concert in Tacoma, September 2026', by: 'David Lee', license: 'CC BY 4.0', file: 'Le_Sserafim_in_Tacoma.jpg' },
    ],
  },
  {
    id: 'boynextdoor',
    kind: 'Boy group',
    name: 'BOYNEXTDOOR',
    korean: '보이넥스트도어',
    lead: 'BOYNEXTDOOR is a boy group with six members. Their songs feel friendly, like boys who live next door.',
    more: 'The leader is Jaehyun. The singer Zico made their company. Their fans are called ONEDOOR.',
    debut: 'May 30, 2023',
    agency: 'KOZ Entertainment',
    members: ['Sungho', 'Riwoo', 'Jaehyun', 'Taesan', 'Leehan', 'Woonhak'],
    songs: ['Earth, Wind & Fire', 'Nice Guy', 'IF I SAY, I LOVE YOU'],
    tip: 'The members help write their own songs. They turn their own stories into music.',
    photos: [
      { size: [1400, 698], alt: 'The six members of BOYNEXTDOOR make heart shapes with their hands.', caption: 'At KCON Japan, May 2024', by: 'TenAsia', license: 'CC BY 3.0', file: 'BoyNextDoor_at_KCON_Japan_2024,_(20240511).png' },
      { size: [1400, 625], alt: 'The six members of BOYNEXTDOOR in front of a crowd of fans.', caption: 'On the way to a music show, April 2024', by: 'TenAsia', license: 'CC BY 3.0', file: 'BoyNextDoor_at_Music_Bank,_2024_(20240426).jpg' },
    ],
  },
  {
    id: 'illit',
    kind: 'Girl group',
    name: 'ILLIT',
    korean: '아일릿',
    lead: 'ILLIT is a girl group with five members. Their first song, Magnetic, was loved by many people.',
    more: 'Many kids copied the finger dance in Magnetic. Their stage is bright and cute. Their fans are called GLLIT.',
    debut: 'March 25, 2024',
    agency: 'Belift Lab',
    members: ['Yunah', 'Minju', 'Moka', 'Wonhee', 'Iroha'],
    songs: ['Magnetic', 'Cherish (My Love)'],
    tip: 'The members were chosen on a TV show called R U Next? They sang and danced to win a place in the team.',
    photos: [
      { size: [1400, 708], alt: 'The five members of ILLIT stand in a row in white outfits.', caption: 'At a photo event, January 2026', by: 'TV10', license: 'CC BY 4.0', file: 'Illit_in_January_2026.png' },
      { size: [1353, 1079], alt: 'The five members of ILLIT stand in a row outside.', caption: 'One day after their debut, March 2024', by: 'TV10', license: 'CC BY 3.0', file: 'Illit_240326.jpg' },
    ],
  },
  {
    id: 'nctwish',
    kind: 'Boy group',
    name: 'NCT WISH',
    korean: '엔시티 위시',
    lead: 'NCT WISH is a boy group with six members. They work in both Korea and Japan.',
    more: 'The leader is Sion. The members come from Korea and Japan. They are part of a big group called NCT. Their fans are called NCTzen.',
    debut: 'February 21, 2024',
    agency: 'SM Entertainment',
    members: ['Sion', 'Riku', 'Yushi', 'Jaehee', 'Ryo', 'Sakuya'],
    songs: ['WISH', 'Songbird', 'poppop'],
    tip: "WISH means a hope for something good. They want to cheer for everyone's wishes and dreams with their songs.",
    photos: [
      { size: [1016, 571], alt: 'The six members of NCT WISH stand on a stage in blue outfits.', caption: 'On stage, April 2025', by: 'K-POPIT', license: 'CC BY 3.0', file: 'NCT_Wish_Poppop_250430.jpg' },
      { size: [1400, 788], alt: 'The six members of NCT WISH hold microphones at a fan event.', caption: 'At a fan event, February 2026', by: 'numbuzin', license: 'CC BY 4.0', file: '2026_NCT_WISH_fansigning_09.jpg' },
    ],
  },
  {
    id: 'babymonster',
    kind: 'Girl group',
    name: 'BABYMONSTER',
    korean: '베이비몬스터',
    lead: 'BABYMONSTER is a girl group with seven members. They are great at singing, rapping, and dancing.',
    more: 'They said hello in 2023 with BATTER UP. In 2024, all seven members sang SHEESH together. Their fans are called MONSTIEZ.',
    debut: 'November 27, 2023',
    agency: 'YG Entertainment',
    members: ['Ruka', 'Pharita', 'Asa', 'Ahyeon', 'Rami', 'Rora', 'Chiquita'],
    songs: ['SHEESH', 'DRIP'],
    tip: 'The members come from Korea, Japan, and Thailand. They came from different countries and became one team.',
    photos: [
      { size: [1400, 788], alt: 'Members of BABYMONSTER performing on stage in pink outfits.', caption: 'In concert in Seattle, September 2025', by: 'David Lee', license: 'CC BY 4.0', file: 'BABYMONSTER_in_Seattle.jpg' },
      { size: [1400, 821], alt: 'Members of BABYMONSTER standing in a row at the airport.', caption: 'At Incheon Airport, May 2025', by: 'K-POPIT', license: 'CC BY 3.0', file: 'Babymonster_at_Incheon_Airport.jpg' },
    ],
  },
]

/**
 * 왼쪽 지면에 싣는 영어 읽기 글. 팀마다 제목, 문단 셋, 낱말 셋(영어와 우리말 뜻), 생각해 볼 질문 하나.
 * 팀마다 다른 이야기를 다룬다(이름의 뜻, 팀이 만들어진 과정, 노래에 담긴 생각 등). 같은 틀에 이름만 바꿔 넣지 않는다.
 */
const readings: Record<string, { title: string; passage: string[]; words: [string, string][]; question: string }> = {
  cortis: {
    title: 'Five Boys Who Make Everything Themselves',
    passage: [
      'Most idol groups receive finished songs and dances from professionals. CORTIS works differently. Martin, James, Juhoon, Seonghyeon, and Keonho write their own music, create their own choreography, and even film and edit their own videos.',
      'Their debut album in August 2025 was called COLOR OUTSIDE THE LINES, and the group name is built from letters in that phrase. When children color a picture, adults often tell them to stay inside the lines. CORTIS believes the most interesting ideas appear when you ignore that rule.',
      'Because they make everything together, their songs GO! and What You Want feel like a diary of five friends.',
    ],
    words: [['professional', '전문가'], ['choreography', '안무'], ['ignore', '무시하다']],
    question: 'When is it good to break a rule, and when is it not?',
  },
  ive: {
    title: 'Why IVE Sings About Loving Yourself',
    passage: [
      'Many love songs are about another person. IVE became famous for a different kind of love song: one about yourself. In LOVE DIVE and I AM, the singer looks in the mirror and likes what she sees.',
      'The group debuted on December 1, 2021, with ELEVEN, and it quickly became one of the biggest girl groups of its generation. The name is short for "I have," which means the six members want to show confidently what they already have.',
      'Leader An Yujin often says that confidence is not the same as being perfect. It means accepting your weak points and still walking forward with your head up.',
    ],
    words: [['generation', '세대'], ['confidently', '자신 있게'], ['accept', '받아들이다']],
    question: 'What is the difference between being confident and being perfect?',
  },
  riize: {
    title: 'A Team That Promises to Grow',
    passage: [
      'The name RIIZE joins two English verbs, "rise" and "realize." The six members chose a clear promise: they will grow step by step and turn their dreams into something real, and their fans, called BRIIZE, will watch every step.',
      'Not everyone started at the same place. Shotaro and Sungchan had already performed in another group, NCT, before joining, while younger members like Anton were standing on a stage for the first time.',
      'Their debut song, Get A Guitar, arrived in September 2023 with a cheerful guitar riff. The company calls their style "emotional pop," because each song tries to capture a real feeling from the members\' own lives.',
    ],
    words: [['promise', '약속'], ['perform', '공연하다'], ['capture', '담아내다']],
    question: 'What is one thing you are slowly getting better at?',
  },
  aespa: {
    title: 'The Group With a Second World',
    passage: [
      'What if another version of you lived inside the internet? That question is the center of aespa\'s story. In their songs, each member has a digital twin called an "ae," and together they travel between the real world and a virtual one.',
      'Even the name follows this idea. It mixes "ae," from "avatar" and "experience," with the word "aspect," which means one side of something. Karina, Giselle, Winter, and Ningning debuted in November 2020 with Black Mamba.',
      'Their sound is bold and metallic, and hits like Next Level, Supernova, and Whiplash made that style famous. They call their fans MY, meaning "my precious friend."',
    ],
    words: [['virtual', '가상의'], ['version', '판, 또 다른 모습'], ['bold', '대담한']],
    question: 'If you had a digital twin, what would you want it to do?',
  },
  tws: {
    title: 'A Song About an Awkward First Day',
    passage: [
      'Do you remember the first day in a new classroom? You plan to say something cool, but the words come out wrong. TWS turned that exact moment into their debut song, Plot Twist, in January 2024.',
      'A "plot twist" is a sudden surprise in a story. In the song, a first meeting does not go as planned, yet it still becomes the start of a friendship. Listeners felt it was honest, and it became one of the most loved songs of that year.',
      'The name TWS stands for "Twenty Four Seven With Us," a promise to stay beside their fans, who are called 42, every hour of every day.',
    ],
    words: [['awkward', '어색한'], ['sudden', '갑작스러운'], ['honest', '솔직한']],
    question: 'Describe a time when something went wrong but ended well.',
  },
  lesserafim: {
    title: 'A Secret Message Hidden in a Name',
    passage: [
      'Take the letters of LE SSERAFIM and move them around. You can spell "I\'M FEARLESS." A word puzzle like this is called an anagram, and the group hid its whole message inside one.',
      'Being fearless did not come easily. Kim Chaewon and Sakura had already been in another group that ended, so they were starting again from zero. Kazuha studied ballet for most of her life before she changed her dream to singing.',
      'Since their debut in May 2022, songs like FEARLESS and ANTIFRAGILE have repeated one idea: difficult times do not break you. They can make you stronger. Their fans are called FEARNOT.',
    ],
    words: [['fearless', '두려움이 없는'], ['anagram', '글자 순서 바꾸기 놀이'], ['repeat', '되풀이하다']],
    question: 'What hard experience made you stronger?',
  },
  boynextdoor: {
    title: 'Ordinary Days, Turned Into Music',
    passage: [
      'Some groups sing about faraway worlds. BOYNEXTDOOR sings about the street outside your house. Their name describes the kind of boy who lives next door: friendly, familiar, and a little bit funny.',
      'The six members debuted in May 2023 under a company started by the rapper and producer Zico. From the beginning, they have taken part in writing lyrics and melodies, using small moments from daily life, such as waiting for a text message or walking home after school.',
      'That is why songs like Earth, Wind & Fire and Nice Guy sound more like a chat with a friend than a speech. Their fans are called ONEDOOR.',
    ],
    words: [['ordinary', '평범한'], ['familiar', '친숙한'], ['lyrics', '노랫말']],
    question: 'Which small moment from your day could become a song?',
  },
  illit: {
    title: 'From a Competition to the World Charts',
    passage: [
      'Before ILLIT existed, there was a contest. In 2023, a television show called R U Next? followed a group of trainees as they sang, danced, and were judged week after week. Only a few of them earned a place in the final team.',
      'Yunah, Minju, Moka, Wonhee, and Iroha debuted in March 2024 with Magnetic. Its simple finger dance spread quickly online, and the song even entered a famous music chart in the United States, which is rare for a debut song.',
      'Their music is light and dreamy, as if it describes the feeling of having a crush for the first time. Their fans are called GLLIT.',
    ],
    words: [['trainee', '연습생'], ['judge', '심사하다'], ['rare', '드문']],
    question: 'Would you enjoy a competition, or would it make you nervous? Why?',
  },
  nctwish: {
    title: 'The Last Piece of a Giant Puzzle',
    passage: [
      'NCT is not one group but a large family of teams based in different places. NCT WISH, which debuted in February 2024, was announced as the final team to join that family.',
      'Its six members, Sion, Riku, Yushi, Jaehee, Ryo, and Sakuya, come from Korea and Japan. They were chosen through a survival program, and they now work in both countries, so most of them have had to study a second language while training.',
      'A wish is a hope that something good will happen. With bright songs such as WISH, Songbird, and poppop, the group says it wants to support the wishes of everyone who listens.',
    ],
    words: [['announce', '발표하다'], ['survival', '살아남기, 서바이벌'], ['support', '응원하다, 돕다']],
    question: 'What would be difficult about working in a second language?',
  },
  babymonster: {
    title: 'Seven Voices From Three Countries',
    passage: [
      'Ruka and Asa grew up in Japan. Pharita and Chiquita came from Thailand. Ahyeon, Rami, and Rora are from Korea. Before they could become one team, they had to learn to understand each other.',
      'BABYMONSTER first appeared in November 2023 with BATTER UP, and in April 2024 all seven members performed SHEESH together. People noticed that the group could sing live while dancing hard, and that several members could also rap.',
      'Later that year, their first full album, DRIP, sold more than a million copies in Korea. Their fans are called MONSTIEZ, and the members sometimes shorten their own name to "Baemon."',
    ],
    words: [['appear', '나타나다'], ['notice', '알아차리다'], ['shorten', '줄이다']],
    question: 'How can teammates understand each other when they speak different languages?',
  },
}

const MAGAZINE = 'K-POP STAR MAGAZINE'

/** 책의 쪽들. 두 쪽씩 한 장면(왼쪽, 오른쪽)으로 펼쳐진다. */
export const kpopPages: Page[] = [
  ...groups.flatMap((group, i): Page[] => [
    {
      kind: 'reading',
      brand: MAGAZINE,
      order: i + 1,
      name: group.name,
      summary: `${group.kind} · Debut ${group.debut.slice(-4)} · ${group.agency}`,
      title: readings[group.id].title,
      passage: readings[group.id].passage,
      wordsTitle: 'WORDS TO KNOW',
      words: readings[group.id].words.map(([word, meaning]) => ({ word, meaning })),
      questionTitle: 'THINK ABOUT IT',
      question: readings[group.id].question,
      // 오른쪽 사진의 출처(사진에는 글씨를 얹지 않으므로 여기 맨 아래에 적는다)
      credits: group.photos.map((photo) => ({ text: `${photo.by} (${photo.license})`, source: `https://commons.wikimedia.org/wiki/File:${photo.file}` })),
    },
    {
      kind: 'photos',
      order: i + 1,
      name: group.name,
      shots: group.photos.map((photo, n) => ({
        src: `/magazine/kpop/${group.id}${n ? '-2' : ''}.jpg`,
        size: photo.size,
        alt: photo.alt,
      })),
    },
  ]),
]
