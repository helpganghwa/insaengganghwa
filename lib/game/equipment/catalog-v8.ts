import type { CatalogItem } from './catalog';

/**
 * 8차 편성(2026-12) — 크리스마스 6종(docs/CHRISTMAS.md). 슬롯당 2종을 더해 44 → 46.
 *
 * 2026-12-21 확정 — 산타클로스(선물 자루·드레스·고깔모자) · 호두까기 병정(군도·제복·군모).
 *   그림은 scripts/gen-xmas-cand.ts 후보(xm10_santaA_wpn1 · xm16_santaA_arm3 · xm16_santaA_hat3 · xm7_nut1_wpn/arm/acc)에서 왔다.
 *   code는 뼈대 때의 christmas_s1_*(산타)·christmas_s2_*(호두까기)를 그대로 쓴다 — 스테이징 장착 행이 이 code를 가리킨다.
 * wornDesc는 아바타 시험(scripts/test-xmas-avatars.ts 1~4차)에서 사용자가 고른 묘사 그대로다(그림만 다시 만든 부위도 묘사는 유지).
 * 지역은 '일반'(파견 시너지·필터·위키 문구를 건드리지 않는다). 등급·성능 없음(GDD §3.1).
 *
 * DB 행은 seed-catalog가 active=false로 넣고, 시작 시각에 예약 발행 크론(lib/game/christmas/open.ts)이 켠다 —
 *   확률 공시(§33)는 그 24시간 전에 나간다. 노출·추첨은 서버 시각 게이트(christmasItemsOpen).
 */
export const CATALOG_V8: CatalogItem[] = [
  {
    key: 'christmas_s1_weapon',
    slot: 'weapon',
    nameKo: '밤새 안 비는 자루',
    region: '일반',
    tone: '위트',
    lore: '매끈한 빨간 천 자루의 목을 흰 끈으로 묶어 리본을 지었다. 입구 위로 초록 포장에 금 리본을 맨 선물 하나가 고개를 내민다. 하나를 꺼내면 어느새 다른 하나가 그 자리에 올라와 있어, 굴뚝을 다 돌 때까지 자루는 가벼워지지 않는다.',
    art: 'a simple Santa gift sack — a plain red cloth drawstring sack tied with a white cord, slightly bulging, one small wrapped present peeking out, simple and clean, bright red and pure white',
    wornDesc: 'a big plump red cloth Santa gift sack held by its gathered neck, cinched with a white rope tied in a bow, a small green-and-gold wrapped present peeking out of the top',
  },
  {
    key: 'christmas_s1_armor',
    slot: 'armor',
    nameKo: '털깃 산타 드레스',
    region: '일반',
    tone: '아름다운',
    lore: '몸에 맞게 떨어지는 빨간 드레스에 목깃과 소매, 넓게 퍼지는 치맛단까지 흰 털을 둘렀다. 허리는 금 버클 검은 벨트로 여미고, 털 달린 검은 부츠로 마무리했다. 눈밭을 한 바퀴 돌고 나면 털끝마다 별 같은 눈송이가 내려앉아 반짝인다.',
    art: "a women's Santa costume on its own: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops, soft velvet sheen, finely crafted",
    wornDesc:
      "a women's Santa costume: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops",
    // 남자 아바타가 원피스 느낌으로 나와 재킷+긴바지로 못 박았다(아바타 시험 2차).
    wornDescMale:
      "a men's Santa suit: a red belted jacket that ends at the hips with a fluffy white fur collar, white fur cuffs and a white fur trim along the jacket hem, a black belt with a gold buckle, full-length loose red trousers clearly visible on both legs, tucked into black boots with white fur tops",
  },
  {
    key: 'christmas_s1_acc',
    slot: 'accessory',
    nameKo: '솜방울 고깔모자',
    region: '일반',
    tone: '위트',
    lore: '도톰한 흰 털 챙 위로 빨간 벨벳 고깔이 길게 늘어진다. 끝에 달린 솜방울은 걸을 때마다 어깨 옆에서 통통 튄다. 이상하게도 이 모자를 쓰고 거울 앞에 서면, 가끔 턱 아래로 하얀 수염이 함께 비친다.',
    art: 'a classic red Santa hat with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side, soft velvet sheen and plush fur texture, finely crafted',
    wornDesc:
      'a classic red Santa hat worn on the head with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side',
    // 그림엔 없는 산타 수염을 아바타 생성 때 1/3로 더한다(사용자 제안 12-21). '의상 수염'이라 적어 검수 AI가 성별을 잘못 읽지 않게 한다.
    wornDescChance: {
      rate: 1 / 3,
      desc: 'a classic Santa costume set worn on the head and face: a red Santa hat with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side, together with a big fluffy white costume Santa beard and a curled white moustache covering the chin and jaw, the full round beard reaching down onto the chest',
    },
  },
  {
    key: 'christmas_s2_weapon',
    slot: 'weapon',
    nameKo: '호두 깨는 군도',
    region: '일반',
    tone: '영웅담',
    lore: '초승달처럼 휜 은빛 외날에 금빛 손등 가드가 주먹을 감싼다. 붉은 손잡이 끝에는 붉은 술이 매달려 흔들린다. 크리스마스 밤 자정이 되면, 장난감 상자의 병정들은 이 칼끝이 가리키는 쪽으로 일제히 행진을 시작한다.',
    art: 'a nutcracker soldier saber — a curved silver saber with a gold hilt and a red tassel, shown diagonally, toy soldier style and heroic',
    // 곧은 칼로 나오던 것을 휜 날로 못 박았다(아바타 시험 2차, weapon-kind에 saber).
    wornDesc:
      'a deeply curved silver cavalry saber: a single-edged blade that sweeps in one smooth crescent arc from the guard to an upturned point, an ornate gold stirrup-shaped knuckle-bow guard wrapping over the hand, a red wrapped grip and a red tassel hanging from the gold pommel',
  },
  {
    key: 'christmas_s2_armor',
    slot: 'armor',
    nameKo: '행진하는 붉은 제복',
    region: '일반',
    tone: '영웅담',
    lore: '붉은 군복 가슴에 금줄 장식이 층층이 가로놓이고, 어깨에는 금 술 견장이 얹혔다. 흰 벨트와 흰 장갑, 흰 바지에 긴 검은 부츠까지 단추 하나 흐트러짐이 없다. 생쥐 왕과 싸운 밤에도 이 제복은 주름 하나 지지 않았다고 한다.',
    art: 'a nutcracker soldier uniform — a bright red military jacket with gold braids, gold epaulettes and buttons, a white belt and white trousers, toy soldier style, smart',
    wornDesc:
      'a nutcracker soldier uniform: a red military tunic with gold braided frogging across the chest, gold fringed epaulettes and a high collar, a white belt with a gold buckle, white gloves, white trousers and tall black boots',
  },
  {
    key: 'christmas_s2_acc',
    slot: 'accessory',
    nameKo: '높다란 깃털 군모',
    region: '일반',
    tone: '장엄',
    lore: '높다란 검은 군모를 금 끈과 금 사슬이 두르고, 앞면에는 붉은 보석을 박은 금빛 햇살 문장이 빛난다. 꼭대기에는 흰 깃털이 곧게 솟았다. 키가 한 뼘쯤 커 보이는 덕분에, 쓰는 순간 누구든 대열의 맨 앞에 서고 싶어진다.',
    art: 'a nutcracker shako — a tall black soldier hat with a gold badge, a gold chin strap and a white feather plume, toy soldier style',
    wornDesc:
      'a tall black nutcracker shako hat worn on the head with gold rope trim and a gold chain band, a red band at the base, a gold sunburst badge with a red gem on the front and a white feather plume on top',
  },
];

/** 크리스마스 6종의 code — seed-catalog는 이 code를 active=false로 넣고, 개방은 lib/game/christmas/open.ts가 한다. */
export const CHRISTMAS_ITEM_KEYS: readonly string[] = CATALOG_V8.map((c) => c.key);
