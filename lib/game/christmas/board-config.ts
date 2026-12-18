/**
 * 성탄 보드(크리스마스 2026 주사위 보드) 상수 — 서버·클라 공용 순수 모듈(server-only 없음). docs/CHRISTMAS.md §8.
 *
 * 2026-12-17 사용자 확정 규칙
 *  - 개인 보드 24칸·주사위 1개. 기간은 오너먼트 이벤트와 같다(적립 마감까지 굴리기, 남은 주사위는 마감에 사라진다).
 *  - 칸 보상은 오너먼트 위주 + 💎📦 소량. 보드에서 받은 오너먼트는 **교환에만** 쓰이고 도달 보상(사다리) 누적에는 넣지 않는다.
 *  - 길드 세금 칸 = 내 길드 곳간(guilds.tax_pool_diamond)에 직접 적립, 굴린 본인은 받지 않는다. 길드가 없으면 일반 오너먼트 칸.
 *  - 주사위: 무료 = 접속 1 + 오늘의 할 일 4종(레이드 공격·파견 보내기·대난투 참가·탑 도전) 각 1 + 보급 우편 동봉.
 *    구매 = 대난투 포인트(또는 마일리지 10배)·오너먼트, 각각 하루 5개까지.
 *  - 보상 규모(12-17): 할로윈 총가치 순위 100~200위(평균 💎9,600 · 14일 중 9.5일 접속)가 보드만으로 비슷한 가치를
 *    받게 맞추고, 많이 도는 사람은 더 받도록 바퀴가 늘수록 완주 보상이 커진다(사용자: "상위권은 더, 하위권은 조금 덜").
 *    상자는 전부 3의 배수(3슬롯 균등).
 *
 * 게임산업법 §33 — 주사위 눈(1~6 균등)·산타의 편지 카드·선물 상자의 확률은 이 파일이 정본이고 공시와 1:1이어야 한다.
 */

export type BoardTileKind =
  | 'start' // 출발(모서리) — 지날 때마다 완주 보상
  | 'orn' // 오너먼트(작음·중간·큼은 값으로 구분)
  | 'gem' // 💎
  | 'box' // 📦(3슬롯 균등)
  | 'dice' // 주사위 +1
  | 'tax' // 길드 세금 — 내 길드 곳간으로(무길드면 orn 대체)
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
export const BOARD_GIFT = 20;
export const BOARD_HILL_STEPS = 3;

/** 오너먼트 칸 값(작음·중간·큼). */
export const BOARD_ORN = { s: 180, m: 480, l: 1_200 } as const;
export const BOARD_GEM = 90;
export const BOARD_BOX = 3;
/** 길드 세금 칸 — 내 길드 곳간 💎. 무길드면 같은 칸이 오너먼트(중간)이 된다. */
export const BOARD_TAX = 100;
/** 양말 — 지나칠 때마다 쌓이는 오너먼트(정확히 멈추면 쌓인 만큼 받고 비운다). 시작값 0. */
export const BOARD_SOCK_STEP = 60;

/** 24칸 배치 — 시안(12-17 확정) 순서 그대로. */
export const BOARD_TILES: readonly BoardTile[] = [
  { kind: 'start' },
  { kind: 'orn', value: BOARD_ORN.s },
  { kind: 'letter' },
  { kind: 'orn', value: BOARD_ORN.m },
  { kind: 'tax', value: BOARD_TAX },
  { kind: 'orn', value: BOARD_ORN.s },
  { kind: 'chim' },
  { kind: 'orn', value: BOARD_ORN.s },
  { kind: 'gem', value: BOARD_GEM },
  { kind: 'hill' },
  { kind: 'orn', value: BOARD_ORN.m },
  { kind: 'letter' },
  { kind: 'sock' },
  { kind: 'orn', value: BOARD_ORN.s },
  { kind: 'dice' },
  { kind: 'orn', value: BOARD_ORN.l },
  { kind: 'tax', value: BOARD_TAX },
  { kind: 'nose' },
  { kind: 'chim' },
  { kind: 'orn', value: BOARD_ORN.s },
  { kind: 'gift' },
  { kind: 'orn', value: BOARD_ORN.m },
  { kind: 'box', value: BOARD_BOX },
  { kind: 'letter' },
];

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
export type BoardGift = { kind: 'orn' | 'gem' | 'box'; amount: number };
export const BOARD_GIFTS: readonly BoardGift[] = [
  { kind: 'orn', amount: 900 },
  { kind: 'gem', amount: 180 },
  { kind: 'box', amount: 9 },
];

/**
 * 완주 보상 — n바퀴째 완주마다 오너먼트 1,000 + 200×(n−1). 많이 도는 사람일수록 한 바퀴의 값이 커진다.
 */
export function boardLapOrnament(lap: number): number {
  return lap <= 0 ? 0 : 1_000 + 200 * (lap - 1);
}

/** 바퀴 이정표 — 도달 즉시 자동 지급. 칭호는 마지막 이정표(12-17 확정). */
export const BOARD_MILESTONES: readonly { lap: number; diamond?: number; boxes?: number; title?: string }[] = [
  { lap: 3, boxes: 15 },
  { lap: 5, diamond: 1_000 },
  { lap: 7, boxes: 30 },
  { lap: 10, diamond: 2_000 },
  { lap: 13, boxes: 60 },
  { lap: 16, diamond: 4_000 },
  { lap: 20, diamond: 6_000, title: 'xmas26_board' },
];

/** 오늘의 할 일 — 각 하루 1개. 판정은 오늘(KST) 기록에서 파생한다(board.ts). */
export type BoardDailyTask = 'login' | 'raid' | 'expedition' | 'melee' | 'tower';
export const BOARD_DAILY_TASKS: readonly { task: BoardDailyTask; label: string; dice: number }[] = [
  { task: 'login', label: '오늘 접속', dice: 1 },
  { task: 'raid', label: '레이드 공격', dice: 1 },
  { task: 'expedition', label: '파견 보내기', dice: 1 },
  { task: 'melee', label: '대난투 참가', dice: 1 },
  { task: 'tower', label: '무한의 탑 도전', dice: 1 },
];

/** 대난투 포인트로 사는 주사위 — 그날 산 순서대로 값이 오른다(다른 추가 구매와 같은 방식). 마일리지는 ×MILEAGE_PER_MELEE_POINT. */
export const BOARD_BUY_POINT_PRICES: readonly number[] = [3, 4, 5, 7, 10];
/** 오너먼트로 사는 주사위 — 1개 값·하루 상한. */
export const BOARD_BUY_ORN_PRICE = 500;
export const BOARD_BUY_ORN_DAILY = 5;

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
