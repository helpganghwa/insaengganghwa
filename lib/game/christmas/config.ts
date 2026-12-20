/**
 * 크리스마스 이벤트(2026) 상수 — 오너먼트(강화 성공 적립)·강화 대회 기간. 서버·클라 공용(순수 모듈, server-only 없음).
 * 추석(lib/game/chuseok/config.ts)과 같은 뼈대. docs/CHRISTMAS.md.
 *
 * 오너먼트 규칙(할로윈 2026-10-20 확정 규칙을 그대로 — 2026-12-15 사용자 확정):
 *  - 기간 중 **모든 아이템**의 강화 성공(mega 포함)마다 **도달 단계 = 오너먼트**(추석 송편과 같은 적립식). 상한 없음.
 *  - 도달 보상(사다리)은 **누적 총량** 기준 — 교환에 써도 줄지 않는다. 각 단계는 한 번만 받는다.
 *    끝 15만·9단계, 단계 오너먼트의 10%를 💎·0.3%를 📦로. 6만·15만 단계는 칭호도 준다(할로윈과 같이 4만·10만은 칭호 없이 💎·📦만).
 *  - 교환은 **사용 가능 오너먼트**(누적 − 교환에 쓴)을 쓴다. 추석과 같은 비율·한도 없음(2026-10-23 확정).
 *  - 적립은 대회 마감까지, 수령·교환은 결과 마감(1/3 23:59)까지. 그 뒤 남은 오너먼트는 소멸(화면에 안내).
 *
 * 시작 시각은 서버에서 env `CHRISTMAS_START_ISO`로 앞당길 수 있다(스테이징 검증용 — 프로덕션엔 두지 않는다).
 * 클라 번들에서는 env가 비어 상수로 떨어지지만, 국면 판정은 서버가 넘긴 값(overview.phase)을 쓰므로 무관.
 */
export const CHRISTMAS_START_ISO = process.env.CHRISTMAS_START_ISO || '2026-12-22T12:00:00+09:00';
/** 대회·적립 마감(이 시각 이후의 강화 성공은 오너먼트가 되지 않는다). */
export const CHRISTMAS_ACCRUE_END_ISO = '2026-12-31T23:59:59.999+09:00';
/** 결과 노출·도달 보상 수령·교환 마감. */
export const CHRISTMAS_CLAIM_END_ISO = '2027-01-03T23:59:59.999+09:00';

export const CHRISTMAS_START_MS = Date.parse(CHRISTMAS_START_ISO);
export const CHRISTMAS_ACCRUE_END_MS = Date.parse(CHRISTMAS_ACCRUE_END_ISO);
export const CHRISTMAS_CLAIM_END_MS = Date.parse(CHRISTMAS_CLAIM_END_ISO);

/** 화면 표기용 날짜(헤더·배너). */
export const CHRISTMAS_START_LABEL = '12/22 12:00';
export const CHRISTMAS_ACCRUE_END_LABEL = '12/31 23:59';
export const CHRISTMAS_CLAIM_END_LABEL = '1/3 23:59';
/** 교환 마감 안내(시각까지 적는다 — 할로윈 정오 마감 때 날짜만 쓰면 하루 종일로 읽혔다). */
export const CHRISTMAS_CLAIM_END_DAY = CHRISTMAS_CLAIM_END_LABEL;

export type ChristmasPhase = 'before' | 'accrue' | 'claim' | 'ended';

/** 시각 → 국면. accrue = 대회 중(적립·수령·교환 모두 가능), claim = 마감 뒤 수령·교환만. */
export function christmasPhase(at: number | Date = Date.now()): ChristmasPhase {
  const t = typeof at === 'number' ? at : at.getTime();
  if (t < CHRISTMAS_START_MS) return 'before';
  if (t <= CHRISTMAS_ACCRUE_END_MS) return 'accrue';
  if (t <= CHRISTMAS_CLAIM_END_MS) return 'claim';
  return 'ended';
}

/**
 * 오너먼트 도달 사다리(2026-10-20 확정) — 누적 오너먼트가 at 이상이면 받을 수 있다. 상자는 3슬롯 균등(전부 3의 배수).
 * 💎 = at의 10%, 📦 = at의 0.3%. 끝까지 💎40,100·📦1,203. title이 있는 단계는 칭호도 함께 준다.
 */
export const ORNAMENT_LADDER: readonly { step: number; at: number; diamond: number; boxes: number; title?: string }[] = [
  { step: 1, at: 1_000, diamond: 100, boxes: 3 },
  { step: 2, at: 3_000, diamond: 300, boxes: 9 },
  { step: 3, at: 7_000, diamond: 700, boxes: 21 },
  { step: 4, at: 15_000, diamond: 1_500, boxes: 45 },
  { step: 5, at: 25_000, diamond: 2_500, boxes: 75 },
  { step: 6, at: 40_000, diamond: 4_000, boxes: 120 },
  { step: 7, at: 60_000, diamond: 6_000, boxes: 180, title: 'xmas26_orn1' },
  { step: 8, at: 100_000, diamond: 10_000, boxes: 300 },
  { step: 9, at: 150_000, diamond: 15_000, boxes: 450, title: 'xmas26_orn2' },
];

/** 사다리 칭호 코드(지급 경로 = 도달 보상 수령). */
export const ORNAMENT_LADDER_TITLES: readonly string[] = ORNAMENT_LADDER.flatMap((l) => (l.title ? [l.title] : []));

/** 교환 상품 — 사용 가능 오너먼트로 바꾼다. 추석과 같은 비율·한도 없음(2026-10-23 확정). */
export const ORNAMENT_EXCHANGE = {
  /** 📦 상자 3개(3슬롯 1개씩) = 300오너먼트 → 상자 1개 = 💎25 등가. */
  box: { ornament: 300, boxes: 3 },
  /** 💎 100 = 400오너먼트. */
  diamond: { ornament: 400, diamond: 100 },
} as const;
export type OrnamentExchangeKind = keyof typeof ORNAMENT_EXCHANGE;

/** 한 번에 교환할 수 있는 최대 횟수(팝업 스텝퍼 상한 — 한도가 아니라 실수 방지). */
export const ORNAMENT_EXCHANGE_MAX_PER_ACTION = 99;

/** 다음 단계까지 남은 오너먼트(모두 받았으면 null). */
export function nextOrnamentStep(total: number): { at: number; remain: number } | null {
  const nxt = ORNAMENT_LADDER.find((l) => total < l.at);
  return nxt ? { at: nxt.at, remain: nxt.at - total } : null;
}

// ── 크리스마스 강화 대회(순위) ──────────────────────────────────────────────
/** 순위 칭호 3종 — 1위 CHRISTMAS · 2위 WINTER · 3위 POLARIS(2026-12-21 배정 확정). 변수 이름 R1·R2·R3은 코드 번호일 뿐. */
const R1 = 'xmas26_rank1';
const R2 = 'xmas26_rank2';
const R3 = 'xmas26_rank3';

/**
 * 대회 대상 6종(카탈로그 v8 — 뼈대는 임시 code christmas_s{1,2}_{weapon,armor,acc}, 세트 확정 때 code만 바꾼다). 순위는 아이템별·서버별로 따로 매긴다.
 */
export const CHRISTMAS_CONTEST_ITEMS: readonly { code: string; titles: readonly [string, string, string] }[] = [
  // titles = [1등, 2등, 3등] 칭호 — 3종의 여섯 가지 순서를 아이템마다 하나씩(2026-10-27 확정). 각 칭호가 1·2·3등에 두 번씩.
  { code: 'christmas_s1_weapon', titles: [R1, R2, R3] },
  { code: 'christmas_s1_armor', titles: [R2, R3, R1] },
  { code: 'christmas_s1_acc', titles: [R3, R1, R2] },
  { code: 'christmas_s2_weapon', titles: [R1, R3, R2] },
  { code: 'christmas_s2_armor', titles: [R2, R1, R3] },
  { code: 'christmas_s2_acc', titles: [R3, R2, R1] },
];
/** 6종 코드(카탈로그 key = DB code). 보급 풀·활성 카탈로그의 시각 게이트가 쓴다. */
export const CHRISTMAS_ITEM_CODES: readonly string[] = CHRISTMAS_CONTEST_ITEMS.map((i) => i.code);
/** 6종이 열렸는가 — **서버 시각** 기준(추석과 같은 이유: 크론 의존이면 12:02~12:07에 열려 오너먼트·배너와 어긋난다). */
export function christmasItemsOpen(now: number | Date = Date.now()): boolean {
  return (typeof now === 'number' ? now : now.getTime()) >= CHRISTMAS_START_MS;
}

/** 아이템당 순위 보상 — 추석과 같은 표(2026-10-20 확정). 상자는 3슬롯 균등(전부 3의 배수). */
export const CHRISTMAS_RANK_REWARDS: readonly { from: number; to: number; diamond: number; boxes: number }[] = [
  { from: 1, to: 1, diamond: 30_000, boxes: 600 },
  { from: 2, to: 2, diamond: 20_000, boxes: 300 },
  { from: 3, to: 3, diamond: 10_000, boxes: 150 },
  { from: 4, to: 5, diamond: 5_000, boxes: 90 },
  { from: 6, to: 10, diamond: 3_000, boxes: 60 },
];
export const CHRISTMAS_RANK_LIMIT = 10;

export function rankRewardFor(rank: number): { diamond: number; boxes: number } | null {
  const t = CHRISTMAS_RANK_REWARDS.find((r) => rank >= r.from && rank <= r.to);
  return t ? { diamond: t.diamond, boxes: t.boxes } : null;
}

/** 다음 보상 구간(더 좋은 구간)의 마지막 등수 — 현황판 "N등까지 +M"용. 1등이면 null. */
export function nextRewardTierEnd(rank: number): number | null {
  if (rank <= 1) return null;
  const cur = CHRISTMAS_RANK_REWARDS.find((r) => rank >= r.from && rank <= r.to);
  if (!cur) return CHRISTMAS_RANK_LIMIT;
  const idx = CHRISTMAS_RANK_REWARDS.indexOf(cur);
  return CHRISTMAS_RANK_REWARDS[idx - 1]?.to ?? null;
}

/** 순위 칭호 코드 3종(지급 경로 = 대회 정산). 코드의 숫자는 이름일 뿐, 등수와의 짝은 아이템마다 다르다. */
export const CHRISTMAS_RANK_TITLES: readonly string[] = [R1, R2, R3];
/**
 * 아이템·순위 → 칭호. 그 아이템의 칭호 순서에서 도달한 등수 이하 전부(1등이면 셋, 2등이면 2·3등 칭호, 3등이면 3등 칭호).
 * 누적 규칙은 추석과 같고(2026-10-27 유지 확정), 순서만 아이템마다 다르다. 같은 칭호 중복 지급은 없다(user_titles R1).
 */
export function contestTitlesFor(code: string, rank: number): string[] {
  if (rank < 1 || rank > 3) return [];
  const item = CHRISTMAS_CONTEST_ITEMS.find((i) => i.code === code);
  return item ? item.titles.slice(rank - 1) : [];
}
