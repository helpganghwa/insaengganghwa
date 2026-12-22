/**
 * 성탄 보드(크리스마스 2026 주사위 보드) 상수 — 서버·클라 공용 순수 모듈(server-only 없음). docs/CHRISTMAS.md §8.
 *
 * 2026-12-17 사용자 확정 규칙
 *  - 개인 보드 24칸·주사위 1개. 기간은 오너먼트 이벤트와 같다(적립 마감까지 굴리기, 남은 주사위는 마감에 사라진다).
 *  - 보드에서는 오너먼트가 나오지 않는다(12-18 사용자 확정) — 칸·양말·완주 보상은 💎, 상자 칸은 📦, 선물 고르기는 💎·📦·주사위.
 *    오너먼트는 강화 성공으로만 모인다(사다리 누적과 사용 가능이 늘 같은 출처).
 *  - 길드 세금 칸 둘 = 💎 칸(guilds.tax_pool_diamond)·📦 칸(guilds.tax_pool_boxes)에 직접 적립, 굴린 본인은 받지 않는다(12-18).
 *    길드가 없으면 받는 것이 없다. '다음 보상 2배'는 멈춰서 받는 모든 보상(세금 칸·주사위 포함)에 적용(12-18).
 *  - 주사위: 무료 = 오늘의 할 일 5종(접속·레이드 공격·파견 보내기·강화 성공·탑 도전) 각 1 + 보급 우편 동봉.
 *    구매 = 대난투 포인트(또는 마일리지 10배) 하루 10개, 오너먼트·💎 각 하루 5개(BOARD_BUY_*).
 *  - 보상 규모(12-17): 할로윈 총가치 순위 100~200위(평균 💎9,600 · 14일 중 9.5일 접속)가 보드만으로 비슷한 가치를
 *    받게 맞추고, 많이 도는 사람은 더 받도록 바퀴가 늘수록 완주 보상이 커진다(사용자: "상위권은 더, 하위권은 조금 덜").
 *    상자는 전부 3의 배수(3슬롯 균등).
 *
 * 게임산업법 §33 — 주사위 눈(1~6 균등)·산타의 편지 카드·선물 상자의 확률은 이 파일이 정본이고 공시와 1:1이어야 한다.
 */

export type BoardTileKind =
  | 'start' // 출발(모서리) — 지날 때마다 완주 보상
  | 'gem' // 💎(값으로 크기 구분)
  | 'box' // 📦(3슬롯 균등, 값으로 크기 구분)
  | 'dice' // 주사위 +1
  | 'tax' // 길드 세금 💎 — 내 길드 곳간으로(무길드면 없음)
  | 'taxBox' // 길드 세금 📦 — 내 길드 곳간 상자로(무길드면 없음)
  | 'letter' // 산타의 편지 — 카드 한 장
  | 'chim' // 굴뚝(모서리) — 맞은편 굴뚝으로
  | 'hill' // 눈썰매 — 앞으로 3칸
  | 'nose' // 순록 질주 — 다음 이동 2배
  | 'gift' // 선물 고르기 — 상자 셋 중 하나
  | 'sock'; // 양말(모서리) — 지날 때마다 쌓이고 정확히 멈추면 획득

export type BoardTile = { kind: BoardTileKind; value?: number };

/** 칸 수. 0 = 출발, 6·18 = 굴뚝, 12 = 양말(모서리 넷). */
export const BOARD_SIZE = 24;
export const BOARD_CHIMNEYS: readonly [number, number] = [6, 18];
export const BOARD_SOCK = 12;
export const BOARD_HILL_STEPS = 3;

/** 💎 칸 값(작음·중간·큼) + 처음부터 있던 💎150 칸 — 12-18 상향 확정(60/90/150/400 → 100/150/250/600). */
export const BOARD_GEM = { s: 100, m: 250, l: 600 } as const;
export const BOARD_GEM_EXTRA = 150;
/** 📦 칸 값(작음·중간) — 3의 배수. */
export const BOARD_BOX = { s: 9, m: 12 } as const;
/** 길드 세금 칸 — 💎 칸·📦 칸이 하나씩, 내 길드 곳간으로(12-18 확정 2,000/60). 무길드면 받는 것이 없다. 📦는 3의 배수. */
export const BOARD_TAX = { gem: 2_000, box: 60 } as const;
/** 양말 — 지나칠 때마다 쌓이는 💎(정확히 멈추면 쌓인 만큼 받고 비운다). 시작값 0. */
export const BOARD_SOCK_STEP = 50; // 12-21 20 → 50

/** 24칸 배치 — 시안(12-17 확정) 순서 그대로. */
export const BOARD_TILES: readonly BoardTile[] = [
  { kind: 'start' },
  { kind: 'gem', value: BOARD_GEM.s },
  { kind: 'letter' },
  { kind: 'box', value: BOARD_BOX.m },
  { kind: 'tax', value: BOARD_TAX.gem },
  { kind: 'box', value: BOARD_BOX.s },
  { kind: 'chim' },
  { kind: 'gem', value: BOARD_GEM.s },
  { kind: 'gem', value: BOARD_GEM_EXTRA },
  { kind: 'hill' },
  { kind: 'gem', value: BOARD_GEM.m },
  { kind: 'letter' },
  { kind: 'sock' },
  { kind: 'box', value: BOARD_BOX.s },
  { kind: 'dice' },
  { kind: 'gem', value: BOARD_GEM.l },
  { kind: 'taxBox', value: BOARD_TAX.box },
  { kind: 'nose' },
  { kind: 'chim' },
  { kind: 'gem', value: BOARD_GEM.s },
  { kind: 'gift' },
  { kind: 'box', value: BOARD_BOX.m },
  { kind: 'box', value: BOARD_BOX.s },
  { kind: 'letter' },
];

/**
 * 바퀴마다 칸 섞기(12-21 사용자 확정) — 모서리 넷(출발·굴뚝·양말)은 고정, 나머지 20칸만 바퀴마다 섞는다.
 * 첫 바퀴(lap 0)는 시안 배치 그대로. 배치는 (seed, lap)으로만 정해져 서버 엔진과 화면이 같은 판을 그린다.
 * 칸 구성은 그대로라 보상 기대값·확률 공시는 바뀌지 않는다.
 * 제약: 편지는 1번 칸에 오지 않는다 — '뒤로 2칸'이 출발을 거꾸로 넘으면 다시 지날 때 바퀴가 두 번 세진다.
 */
export const BOARD_CORNERS: readonly number[] = [0, BOARD_CHIMNEYS[0], BOARD_SOCK, BOARD_CHIMNEYS[1]];
const FREE_IDX = Array.from({ length: BOARD_SIZE }, (_, i) => i).filter((i) => !BOARD_CORNERS.includes(i));

/** 유저·서버별 고정 씨앗(FNV-1a 32비트). 서버가 계산해 화면에 내려 준다. */
export function boardSeed(userId: string, serverId: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${userId}:${serverId}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const layoutCache = new Map<string, readonly BoardTile[]>();
/** lap번째 바퀴(0부터)의 24칸 배치. */
export function boardLayout(lap: number, seed: number): readonly BoardTile[] {
  if (lap <= 0) return BOARD_TILES;
  const key = `${seed}:${lap}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const pool = FREE_IDX.map((i) => BOARD_TILES[i]!);
  const rnd = mulberry32((seed ^ Math.imul(lap, 0x9e3779b1)) >>> 0);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  if (pool[0]!.kind === 'letter') {
    const j = pool.findIndex((t) => t.kind !== 'letter');
    [pool[0], pool[j]] = [pool[j]!, pool[0]!];
  }
  const out: BoardTile[] = BOARD_TILES.slice();
  FREE_IDX.forEach((idx, k) => {
    out[idx] = pool[k]!;
  });
  if (layoutCache.size > 256) layoutCache.clear();
  layoutCache.set(key, out);
  return out;
}

/** 산타의 편지 카드 — weight 합 100(= 확률 %). 꽝은 편지에만 있다. */
export type BoardCard = 'double' | 'fwd3' | 'back2' | 'start' | 'dice' | 'sock' | 'gift' | 'none';
export const BOARD_CARDS: readonly { card: BoardCard; label: string; weight: number }[] = [
  { card: 'double', label: '다음 보상 2배', weight: 18 },
  { card: 'fwd3', label: '앞으로 3칸', weight: 14 },
  { card: 'back2', label: '뒤로 2칸', weight: 12 },
  { card: 'start', label: '바로 출발지', weight: 8 },
  { card: 'dice', label: '주사위 +1', weight: 14 },
  { card: 'sock', label: '양말로 이동', weight: 8 },
  { card: 'gift', label: '선물 고르기로 이동', weight: 8 },
  { card: 'none', label: '꽝', weight: 18 },
];

/** 선물 상자 — 셋 중 하나(균등 1/3). 고르는 상자와 무관하게 서버가 정한 결과가 나온다(세 결과 모두 같은 확률). */
export type BoardGift = { kind: 'gem' | 'box' | 'dice'; amount: number };
export const BOARD_GIFTS: readonly BoardGift[] = [
  { kind: 'gem', amount: 180 },
  { kind: 'box', amount: 9 },
  { kind: 'dice', amount: 2 },
];

/**
 * 완주 보상 — n바퀴째 완주마다 💎 250 + 50×(n−1)(12-18 상향 확정). 많이 도는 사람일수록 한 바퀴의 값이 커진다.
 */
export const BOARD_LAP_GEM_BASE = 250;
export const BOARD_LAP_GEM_STEP = 50;
export function boardLapGem(lap: number): number {
  return lap <= 0 ? 0 : BOARD_LAP_GEM_BASE + BOARD_LAP_GEM_STEP * (lap - 1);
}

/** 바퀴 이정표 — 도달 즉시 자동 지급. 칭호는 마지막 이정표(12-17 확정). */
export const BOARD_MILESTONES: readonly { lap: number; diamond?: number; boxes?: number; title?: string }[] = [
  // 5바퀴 간격 8단계(12-21). 칭호는 30바퀴(12-22 40→30 하향 — 모든 재화를 다 써도 40바퀴는 운에 따라 못 닿는 경우가 있어서.
  // 시뮬 2만 회: 주사위 165개(무료+다이아+오너먼트 전부) 30바퀴 54%·190개 93%·215개 99.6%). 35·40바퀴 보상은 더 도는 사람 몫으로 유지.
  { lap: 5, boxes: 30 },
  { lap: 10, diamond: 2_000 },
  { lap: 15, boxes: 60 },
  { lap: 20, diamond: 3_000 },
  { lap: 25, boxes: 120 },
  { lap: 30, diamond: 5_000, title: 'xmas26_board' },
  { lap: 35, boxes: 240 },
  { lap: 40, diamond: 8_000 },
];

/** 오늘의 할 일 — 각 하루 1개. 판정은 오늘(KST) 기록에서 파생한다(board.ts). */
export type BoardDailyTask = 'login' | 'raid' | 'expedition' | 'enhance' | 'tower';
export const BOARD_DAILY_TASKS: readonly { task: BoardDailyTask; label: string; dice: number }[] = [
  { task: 'login', label: '오늘 접속', dice: 1 },
  { task: 'raid', label: '레이드 공격', dice: 1 },
  { task: 'expedition', label: '파견 보내기', dice: 1 },
  { task: 'enhance', label: '강화 성공', dice: 1 },
  { task: 'tower', label: '무한의 탑 도전', dice: 1 },
];

/** 대난투 포인트로 사는 주사위 — 12-21 사용자 확정: 하루 10개, 값 고정 3pt(마일리지는 ×MILEAGE_PER_MELEE_POINT = 30). */
export const BOARD_BUY_POINT_PRICES: readonly number[] = Array.from({ length: 10 }, () => 3);
/** 오너먼트로 사는 주사위 — 1개 값·하루 상한. */
export const BOARD_BUY_ORN_PRICE = 500;
export const BOARD_BUY_ORN_DAILY = 5;
/** 💎로 사는 주사위(12-18 사용자 확정) — 그날 산 순서대로 값이 오르고 하루 5개까지. */
export const BOARD_BUY_GEM_PRICES: readonly number[] = [300, 400, 500, 700, 1_000];

/** 오늘 n번 산 뒤 다음 💎 값(못 사면 null). */
export function boardGemPrice(boughtToday: number): number | null {
  return boughtToday >= 0 && boughtToday < BOARD_BUY_GEM_PRICES.length ? BOARD_BUY_GEM_PRICES[boughtToday]! : null;
}

/** 보급 우편 동봉 주사위(12/24·25·26 저녁 8시 우편마다, payload.xmasDice — 수령은 grantMailDice). */
export const BOARD_MAIL_DICE = 5;

/** 연속 굴리기 횟수. */
export const BOARD_MULTI: readonly number[] = [1, 5, 10];

/** 오늘 n번 산 뒤 다음 포인트 값(못 사면 null). */
export function boardPointPrice(boughtToday: number): number | null {
  return boughtToday >= 0 && boughtToday < BOARD_BUY_POINT_PRICES.length ? BOARD_BUY_POINT_PRICES[boughtToday]! : null;
}

/** 다음 이정표(모두 받았으면 null). */
export function nextBoardMilestone(lap: number) {
  return BOARD_MILESTONES.find((m) => lap < m.lap) ?? null;
}
