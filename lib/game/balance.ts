/**
 * 수치 단일 진실 원천 (Single Source of Truth).
 *
 * `docs/BALANCE.md` 와 **1:1 일치 필수** — 불일치는 게임산업법 §33 형사처벌 위험
 * (CLAUDE §3.5). 게임 내 표시·확률 공시(/probability)·서버 판정 모두 이 모듈만 참조.
 * 변경 시: BALANCE.md 동시 수정 + `probability_snapshots` 영구 기록 + 24h 사전 공지.
 *
 * 확률·성공률은 **bp(basis points / 만분율)**: 10000 = 100%.
 *
 * 본 파일 §번호 = BALANCE.md §번호.
 */

// ─────────────────────────────────────────────────────────────────────────────
// §1. 강화 — 사이클(100단위) 시간 곡선 & 3분기 outcome 확률
// ─────────────────────────────────────────────────────────────────────────────

const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

/** 단조 증가 앵커 보간 헬퍼. anchors는 x 오름차순 `[x, y]`. 범위 밖은 양끝 클램프. */
function lerpAnchors(anchors: ReadonlyArray<readonly [number, number]>, x: number): number {
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i]!;
    if (x <= x1) {
      const [x0, y0] = anchors[i - 1]!;
      const t = (x - x0) / (x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return last[1];
}

/**
 * §1.0 사이클(cycle) — 100단위로 강화 곡선이 리셋되고 시도 시간이 2배씩 증가.
 * cycle = floor(L / 100), cycleLevel ℓ = L mod 100 ∈ [0, 99].
 * 사이클 시간 배수 = 2^cycle (cycle0 = 1배, cycle1 = 2배, cycle2 = 4배 …).
 * 모든 확률(성공·하락)은 ℓ만의 함수. 사이클 무한 진행 — 도달할수록 시간만 지수 증가.
 */
export const CYCLE_LEN = 100;
export const CYCLE_TIME_BASE = 2;

export function cycleIndex(level: number): number {
  return Math.max(0, Math.floor(level / CYCLE_LEN));
}
export function cycleLevel(level: number): number {
  const lv = Math.max(0, Math.floor(level));
  return lv % CYCLE_LEN;
}
export function cycleTimeMultiplier(level: number): number {
  return Math.pow(CYCLE_TIME_BASE, cycleIndex(level));
}

/**
 * §1.1 1회 강화 시도 소요 시간 d(L) — `L → L+1` (ms).
 *
 * 사이클 0 곡선은 **piecewise 선형**(초반 온보딩 가속):
 *   ℓ ∈ [0, 10]  : D_MIN(10s)  → D_AT_10(10분)  — 가파른 진입 가속
 *   ℓ ∈ [10, 99]: D_AT_10(10분) → D_MAX(215분) — 후반 본 곡선
 * 사이클 시간 배수 2^cycle 적용:
 *   d(L) = d₀(ℓ) × 2^cycle
 *
 * +99 도달 ≈ 14일(2026-05-31 시도시간 2배 적용 후). 곡선 형태는 유지, 끝점 시간만 단축.
 */
export const ENHANCE_BASE_DURATION_MIN_MS = 10 * SEC;
export const ENHANCE_BASE_DURATION_AT_10_MS = 10 * MIN;
export const ENHANCE_BASE_DURATION_MAX_MS = 215 * MIN;
const EARLY_BREAKPOINT_LV = 10;

/** 사이클 0 기준 ℓ → 한 시도 시간. 사이클 시간 배수는 enhanceDurationMs에서 곱함. */
export function baseAttemptDurationMs(cycleLv: number): number {
  const lv = Math.max(0, Math.min(CYCLE_LEN - 1, Math.floor(cycleLv)));
  if (lv <= EARLY_BREAKPOINT_LV) {
    const span = ENHANCE_BASE_DURATION_AT_10_MS - ENHANCE_BASE_DURATION_MIN_MS;
    return Math.round(ENHANCE_BASE_DURATION_MIN_MS + (span * lv) / EARLY_BREAKPOINT_LV);
  }
  const span = ENHANCE_BASE_DURATION_MAX_MS - ENHANCE_BASE_DURATION_AT_10_MS;
  return Math.round(
    ENHANCE_BASE_DURATION_AT_10_MS +
      (span * (lv - EARLY_BREAKPOINT_LV)) / (CYCLE_LEN - 1 - EARLY_BREAKPOINT_LV),
  );
}

/** 전체 진행 속도 2배 — 시도 시간만 ÷ 2 (사용자 결정 2026-05-31).
 *  확률(baseRate/downRate/mega)은 불변, 도달 시간만 정확히 반으로. */
export const ATTEMPT_DURATION_SCALE = 0.5;

export function enhanceDurationMs(fromLevel: number): number {
  return Math.round(
    baseAttemptDurationMs(cycleLevel(fromLevel)) *
      cycleTimeMultiplier(fromLevel) *
      ATTEMPT_DURATION_SCALE,
  );
}

/**
 * §1.1 누적 도달 시간 설계 목표(full-wait 평균). 2026-05-31 속도 2배 적용으로
 * 직전 anchors의 ÷ 2 (30: 24→12h / 50: 3일→36h / 99: 28일→14일).
 * `bun run scripts/analyze-enhance.ts`가 실제 평균 산출.
 */
export const CUMULATIVE_REACH_ANCHORS_MS = {
  30: 12 * HOUR,
  50: 36 * HOUR,
  99: 14 * 24 * HOUR,
} as const;


/**
 * §1.3 사이클 내 공시 성공률 baseRate(ℓ) — bp. 모든 사이클 동일 곡선(ℓ만의 함수).
 * 안전 구간(ℓ 0~51)은 종전 곡선(100→50%). 위험 구간(ℓ 52~99)은 high-level up 상향:
 * +99 = 25%·+90 = 30%·+75 = 40%. 사이클 0에서 +99 도달 평균 ≈ 14일(BALANCE §1.1).
 */
const BASE_RATE_ANCHORS = [
  [10, 10000],
  [20, 8500],
  [30, 7000],
  [40, 5800],
  [51, 5000],
  [52, 4800],
  [60, 4200],
  [75, 4000],
  [90, 3000],
  [99, 2500],
] as const;

export function baseSuccessRateBp(level: number): number {
  const lv = cycleLevel(level);
  if (lv <= 9) return 10000;
  return Math.round(lerpAnchors(BASE_RATE_ANCHORS, lv));
}

/** §1.3 안전 구간 상한 — 사이클 내 이 이하 ℓ는 하락 0%(=실패=유지). */
export const SAFE_MAX_LEVEL = 51;

/**
 * §1.3 사이클 내 하락 확률 downRate(ℓ) — bp **고정**(시간에 무관).
 * ℓ ≤ 51 = 0%(안전). 위험 구간은 +52=8% → +99=15% — up 곡선과 독립으로 설계해
 * 모든 ℓ에서 drift(up−down) > 0 유지(=+99 도달 평균 ≈ 14일). 불변식: up+down ≤ 100%.
 */
const DOWN_RATE_ANCHORS = [
  [52, 800],
  [60, 1200],
  [75, 1500],
  [90, 1500],
  [99, 1500],
] as const;

export function downRateBp(level: number): number {
  const lv = cycleLevel(level);
  if (lv <= SAFE_MAX_LEVEL) return 0;
  return Math.round(lerpAnchors(DOWN_RATE_ANCHORS, lv));
}

export type EnhanceFailOutcome = 'hold' | 'down';

/**
 * §1.3 (레거시) 실패 결과 분기 — 사이클 내 ℓ 기준. ℓ≤51 hold, ℓ>51 down.
 * 새 3분기 모델에선 effectiveOutcomeProbsBp가 진실 — 본 함수는 down이 *가능한지* 만 표현.
 */
export function failOutcome(fromLevel: number): EnhanceFailOutcome {
  return downRateBp(fromLevel) > 0 ? 'down' : 'hold';
}

/**
 * 실패(하락) 시 결과 레벨. 항상 −1, **하한 = 사이클 내 +51**(=cycle_start+51).
 * 사이클 경계를 가로지르지 않음(예: +152→+151 OK, +100→+99 불가 — +100은 안전구간이라 그 자체로 down 발생 0%).
 */
export function levelAfterFail(fromLevel: number): number {
  if (downRateBp(fromLevel) === 0) return fromLevel;
  const cycleStart = cycleIndex(fromLevel) * CYCLE_LEN;
  return Math.max(cycleStart + SAFE_MAX_LEVEL, fromLevel - 1);
}

// ─────────────────────────────────────────────────────────────────────────────
// §1.2 시간 비례 3분기 outcome 확률
// ─────────────────────────────────────────────────────────────────────────────

/**
 * §1.2 (레거시) 시간 비례 effective success rate.
 * `p_eff = baseRate × clamp(elapsed/total, 0, 1)`. 완료 대기 시 공시 baseRate 도달.
 * resolve.ts 3분기 분기는 effectiveOutcomeProbsBp 사용 — 본 함수는 로깅·표시용.
 */
/**
 * 완료 유예(2026-08-28) — 클라이언트 시계가 서버보다 앞서면 화면은 "100%·강화 가능"인데 서버는 몇 초 덜 찼다고
 * 판정해 실패하는 사고(오픈 후 2초 이내 근소 미달 실패 77건/56명). complete_at 도달 `GRACE` 이내면 만기로 간주해
 * 공시 base 확률을 적용한다. 짧은 잡(5~10초)은 총시간의 30%로 상한 — 유예로 얻는 시간 이득은 무시할 수준.
 */
export const ENHANCE_READY_GRACE_MS = 2500;
export const ENHANCE_READY_GRACE_FRAC = 0.3;
export function enhanceReadyGraceMs(totalMs: number): number {
  return Math.min(ENHANCE_READY_GRACE_MS, Math.round(totalMs * ENHANCE_READY_GRACE_FRAC));
}

export function effectiveRateBp(baseRateBp: number, elapsedMs: number, totalMs: number): number {
  if (totalMs <= 0) return baseRateBp;
  const frac = Math.min(1, Math.max(0, elapsedMs / totalMs));
  return Math.round(baseRateBp * frac);
}

/** §1.2.1 메가 강화 — success 확률 안에서 5% 분리. +2 단계 상승. */
export const MEGA_OF_SUCCESS_BP = 500;

export type OutcomeProbsBp = {
  /** 성공 확률 bp — 시간에 따라 0 → baseRate 선형 상승(mega 제외 분량). */
  success: number;
  /** 메가 확률 bp — success_total의 MEGA_OF_SUCCESS_BP%. +2. */
  mega: number;
  /** 유지 확률 bp — 시간에 따라 (1−down) → (1−base−down)으로 선형 감소. */
  hold: number;
  /** 하락 확률 bp — 시간 무관 고정(downRate). */
  down: number;
};

/**
 * §1.2 시간 t에서의 4분기 확률 (bp 합 = 10000).
 *   p_success_total(t) = baseRate(ℓ) × clamp(elapsed/total)
 *   p_mega(t)          = p_success_total × MEGA_OF_SUCCESS_BP / 10000
 *   p_success(t)       = p_success_total − p_mega
 *   p_down             = downRate(ℓ)
 *   p_hold(t)          = 10000 − p_success_total − p_down
 * 불변식: baseRate + downRate ≤ 10000 → p_hold ≥ 0.
 */
export function effectiveOutcomeProbsBp(
  baseRateBp: number,
  downBp: number,
  elapsedMs: number,
  totalMs: number,
): OutcomeProbsBp {
  const successFrac = totalMs <= 0 ? 1 : Math.min(1, Math.max(0, elapsedMs / totalMs));
  const successTotal = Math.round(baseRateBp * successFrac);
  const mega = Math.floor((successTotal * MEGA_OF_SUCCESS_BP) / 10000);
  const success = successTotal - mega;
  const down = Math.max(0, Math.min(10000 - successTotal, downBp));
  const hold = Math.max(0, 10000 - successTotal - down);
  return { success, mega, hold, down };
}

// ─────────────────────────────────────────────────────────────────────────────
// §2. 초월 — 제물 수 & 전투력 % 배수
// ─────────────────────────────────────────────────────────────────────────────

/**
 * §2 초월 — **무한 진행**. 제물 수는 선형(T단계 = T개), 전투력 보너스는 T11부터 레벨당
 * +10%p 무한 증가. 시각 등급만 T10 프레임에서 클램프(transcend.ts) — 레벨/수치 상한 아님.
 * MAX_TRANSCEND = 시각 등급 사다리 최상단(0..10 LADDER 인덱스) 전용 상수. **초월 레벨 상한 아님.**
 */
export const MAX_TRANSCEND = 10;

/**
 * §2.1 `toLevel` 단계(=T-1 → T) 달성에 필요한 같은 카탈로그 아이템 제물 수.
 * 선형 무한 — T단계에 T개(0→1:1, 9→10:10, 10→11:11 … 상한 없음).
 * 제물: 같은 카탈로그 아이템이면 강화·초월 레벨 무관(+0 가능, GDD §3.3).
 */
export function transcendFodderForStep(toLevel: number): number {
  if (toLevel < 1) throw new Error(`INVALID_TRANSCEND_STEP:${toLevel}`);
  return toLevel;
}

/** §2.1 0 → targetT 까지 누적 제물 수 (검증/표시용) = 1+2+…+T = T(T+1)/2. */
export function transcendFodderCumulative(targetT: number): number {
  let sum = 0;
  for (let t = 1; t <= targetT; t++) sum += transcendFodderForStep(t);
  return sum;
}

/**
 * §2.2 초월 레벨 T의 전투력 % 배수 — bp. T0~T10은 가속 곡선(T10 = +100%/×2.0),
 * T11부터는 레벨당 +1000bp(+10%p) 선형 무한 증가(T20=+200%, T50=+500% …).
 */
const TRANSCEND_BONUS_BP: readonly number[] = [
  0, 500, 1100, 1800, 2600, 3500, 4500, 5600, 6800, 8200, 10000,
] as const;

/** §2.2 T11 이상 레벨당 추가 전투력 보너스(bp). +10%p = 1000bp. */
const TRANSCEND_BONUS_BP_PER_LEVEL_ABOVE_MAX = 1000;

export function transcendBonusBp(transcendLevel: number): number {
  const t = Math.max(0, Math.floor(transcendLevel));
  if (t <= MAX_TRANSCEND) return TRANSCEND_BONUS_BP[t]!;
  return (
    TRANSCEND_BONUS_BP[MAX_TRANSCEND]! +
    (t - MAX_TRANSCEND) * TRANSCEND_BONUS_BP_PER_LEVEL_ABOVE_MAX
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// §3. 전투력
// ─────────────────────────────────────────────────────────────────────────────

/**
 * §3.1 강화 레벨 → 기반 전투력 P(L) = round(10 × (1+L)^1.5). 초선형.
 * 모든 카탈로그 아이템 동일(베이스 차등 없음, GDD §3.1).
 */
export function enhanceBasePower(enhanceLevel: number): number {
  const lv = Math.max(0, Math.floor(enhanceLevel));
  return Math.round(10 * Math.pow(1 + lv, 1.5));
}

/** §3.2 개별 장비 전투력 = P(L) × (1 + transcendBonus[T]). */
export function pieceCombatPower(enhanceLevel: number, transcendLevel: number): number {
  const base = enhanceBasePower(enhanceLevel);
  return Math.round(base * (1 + transcendBonusBp(transcendLevel) / 10000));
}

// 총 전투력(보유 카탈로그 중복 제외 합)은 dedup 그룹핑이 필요해
// `lib/game/equipment/combat-power.ts`에서 pieceCombatPower로 계산한다.

// ─────────────────────────────────────────────────────────────────────────────
// §4. 보급 (보급 상자)
// ─────────────────────────────────────────────────────────────────────────────

export const SUPPLY_SLOTS = ['weapon', 'armor', 'accessory'] as const;
export type SupplySlot = (typeof SUPPLY_SLOTS)[number];

/**
 * §4.2 슬롯 박스 내 아이템 균등 확률 = 1 / (해당 슬롯 현재 활성 카탈로그 종수).
 * 종수 가변 → 고정 수치 아님, **규칙**. 천장 없음. 게임산업법 §33 공시.
 */
export function supplyItemProbability(slotActiveCatalogCount: number): number {
  if (slotActiveCatalogCount <= 0) return 0;
  return 1 / slotActiveCatalogCount;
}

// ─────────────────────────────────────────────────────────────────────────────
// §5. 레이드 (플레이어 호스팅 co-op)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 개설비는 RAID_TIERS.openCost(개설자만 낸다 — 참가자는 무료로 기본 공격 10회). 개설자 한 명이
 * 최대 9명의 플레이 기회를 만드는 구조라, 여기가 비싸면 레이드 컨텐츠 전체가 돌지 않는다.
 * 2026-08-10 유입 리밸런싱(930→454💎/일)에 맞춰 300→200. 2026-09-03 난이도 개편 때 100/200/300
 * 차등을 검토했으나 **전 난이도 200 통일**(사용자 결정, 실기기 피드백) — 개설비 sink는 개편 전과
 * 같고, 난이도 경계(권장 총합)는 상자 수로 결정되어 개설비 차등이 없어도 유지된다.
 */
export const RAID_MAX_PARTICIPANTS = 10; // 호스트 포함
export const RAID_MAX_CONCURRENT_PER_USER = 5; // 호스팅+참여 합산 — 2026-09-07 3→5(일일 한도와 동일, 길드 자금 레이드 5연속 개설 건의)
export const RAID_DAILY_CAP = 5; // 유저당 1일(KST)
/** 참여 취소 가능 시간(2026-11-16, 11-10 사용자 확정) — 참여한 뒤 10분 안·공격 전. 빈자리를 붙잡아 두는 악용을 막는다. 소환 취소는 시간 제한 없음. */
export const RAID_LEAVE_WINDOW_MS = 10 * 60_000;
/**
 * 하루 첫 소환 무료(2026-09-08 결정, 문의 "누군가 열겠지 기다리다 하루가 간다" 대응) — **소환(호스팅)만** 센다(참여 제외).
 * 1회 근거: 14일 실측 소환자-일의 71%가 하루 1회, 2회 이상은 결제 상위 소수(5회 소환자-일 35 중 결제자 30).
 * 상자 유입(레이드 상자 ↑·상점 상자 판매 ↓ 조짐)을 소환자 수에 묶어 통제. 2주 관찰 후 2회 검토.
 * 적용 판정은 lib/game/raid/free-open.ts(서버 전용 — 스테이징 즉시·프로덕션 SINCE부터).
 */
export const RAID_FREE_OPENS_PER_DAY = 1;
/** 프로덕션 적용 시작 = 업데이트 다음 날 KST 0시(2026-09-10 00:00). 배포일 소환자 소급 보상 대신 이 방식(사용자 결정). 배포가 밀리면 옮긴다. */
export const RAID_FREE_OPEN_SINCE_ISO = '2026-09-09T15:00:00.000Z';
export const RAID_WINDOW_MS = 6 * HOUR; // 개설 후 기본 공격창(선택 미지정 시)
// 개설 시 선택 가능한 공격창 길이(1/6/12시간). 서버가 이 목록만 허용(그 외는 기본값).
export const RAID_DURATION_OPTIONS_MS = [1 * HOUR, 6 * HOUR, 12 * HOUR] as const; // 2026-09-07 1/3/6 → 1/6/12(3구간 유지, 점심 개설→퇴근 후 참여 건의로 상한 12h)
export const RAID_BASE_ATTACKS = 10; // 참여자당 기본

/**
 * §5.5 n번째 추가 공격 비용(다이아) — 10번 단위 단계 상승.
 * 1~10번째: 25, 11~20: 50, 21~30: 75, 31~40: 100, …
 * = 25 × ceil(n / 10). n ≥ 1.
 */
export function raidExtraAttackCost(nth: number): number {
  const n = Math.max(1, Math.floor(nth));
  return 25 * Math.ceil(n / 10);
}

/**
 * §5.2 phase1 HP 기본 범위(쉬움 기준). phase n HP = phase1 × 1.5^(n-1).
 * 난이도는 저장되는 phase1_hp에 RAID_TIERS.hpMult를 곱해 반영한다 — 페이즈 수식·돌파 판정·
 * 게이지 계산은 난이도를 몰라도 되게(개편 전 코드 경로 그대로).
 */
export const RAID_PHASE1_HP_MIN = 8000;
export const RAID_PHASE1_HP_MAX = 12000;
export const RAID_PHASE_HP_MULT = 1.5;

export function raidPhaseHp(phase1Hp: number, phaseNumber: number): number {
  const n = Math.max(1, Math.floor(phaseNumber));
  return Math.round(phase1Hp * Math.pow(RAID_PHASE_HP_MULT, n - 1));
}

/** §5.3 데미지. 미스 없음. 크리 5%/×1.5. 분산 ±30%. 캡 없음. */
export const RAID_CRIT_RATE_BP = 500; // 5%
export const RAID_CRIT_MULT = 1.5;
export const RAID_DAMAGE_VARIANCE = 0.3; // ±30% → 분산 계수 ∈ [0.7, 1.3]
export const RAID_DAMAGE_K = 1.0; // 추천 시작값(시뮬 조정)

/**
 * §5.3 1회 공격 데미지 = round(총전투력 × K × varFactor × (crit?1.5:1)).
 * RNG는 호출자(서버)에서 결정해 주입 — varFactor∈[0.7,1.3], isCrit (CLAUDE §3.1).
 */
export function computeRaidDamage(totalCP: number, varFactor: number, isCrit: boolean): number {
  const v = Math.min(1 + RAID_DAMAGE_VARIANCE, Math.max(1 - RAID_DAMAGE_VARIANCE, varFactor));
  return Math.round(totalCP * RAID_DAMAGE_K * v * (isCrit ? RAID_CRIT_MULT : 1));
}

/**
 * §5.4 난이도·보상(2026-09-03 개편) — 개설자가 쉬움/보통/어려움 중 고른다. 난이도마다 개설비·
 * phase1 HP 배수·돌파 페이즈당 상자·마일스톤이 다르고, 보상은 여전히 1회+ 공격 전원 동일
 * (기여도 무관, 기본 참가 보상 없음, 다이아 드롭 없음).
 *
 * 설계 의도 — "파티 총합 전투력에 맞는 난이도를 고르는 것이 이득"이 되게. 권장 총합 미만이면
 * 한 단계 낮은 난이도가 더 많이 준다. 실서버 30일 재현(394건)으로 경계를 맞췄다: 혼자면 쉬움,
 * 총합 600만 근처부터 보통(+27%), 1,200만부터 어려움(+11%)이 유리. 어려움을 미달 파티가 열면
 * 쉬움 대비 약 💎1,000 상당 손해라 개설 화면에서 권장 총합을 경고한다.
 *
 * 마일스톤은 **상자만**(사용자 결정). 어려움 20/25는 현 전투력으로 도달 불가(누적 80억+)지만 세
 * 난이도의 양식(10/15/20/25)을 맞추려 둔다 — 값은 15의 ×2, ×4(45/90/180/360; 같은 페이즈에서
 * 상위 난이도가 더 많다는 단조성 유지). 마지막 달성 뒤 반복 규칙은 없다(2026-09-03 결정).
 * 월간 상자 유입 +21%(상위 파티 집중) — 관찰 항목: 레이드 상자 지급량·상위 20명 초월 속도·
 * 상자 팩 판매. 조정 레버는 20/25 마일스톤부터 낮춘다.
 */
export type RaidTier = 'easy' | 'normal' | 'hard';
export const RAID_TIER_CODES = ['easy', 'normal', 'hard'] as const;
export type RaidTierRule = {
  label: string;
  /** 개설비(다이아) — 개설자만, 즉시 차감·환불 없음. 현재 전 난이도 동일(200). */
  openCost: number;
  /** phase1 HP 배수 — 개설 시 U(8000,12000)×배수를 저장(페이즈 수식은 공통). */
  hpMult: number;
  /** 돌파 페이즈 1개당 보급 상자(전원 동일, 슬롯은 결정론 해시). */
  boxesPerPhase: number;
  /** 마일스톤 — 누적 돌파 페이즈가 키에 도달하면 값만큼 보급 상자 추가(각 1회, 전원 동일). */
  milestones: Readonly<Record<number, number>>;
  /** 권장 파티 총합 전투력 — 이 미만이면 한 단계 낮은 난이도가 유리(개설 화면 안내). */
  recommendedTotalCp: number;
};
export const RAID_TIERS: Readonly<Record<RaidTier, RaidTierRule>> = {
  easy: {
    label: '쉬움',
    openCost: 200,
    hpMult: 1,
    boxesPerPhase: 1,
    milestones: { 10: 5, 15: 10, 20: 15, 25: 30 },
    recommendedTotalCp: 0,
  },
  normal: {
    label: '보통',
    openCost: 200,
    hpMult: 8,
    boxesPerPhase: 2,
    milestones: { 10: 5, 15: 30, 20: 60, 25: 120 },
    recommendedTotalCp: 6_000_000,
  },
  hard: {
    label: '어려움',
    openCost: 200,
    hpMult: 120,
    boxesPerPhase: 3,
    milestones: { 10: 45, 15: 90, 20: 180, 25: 360 },
    recommendedTotalCp: 12_000_000,
  },
};

export function isRaidTier(v: unknown): v is RaidTier {
  return typeof v === 'string' && (RAID_TIER_CODES as readonly string[]).includes(v);
}
/** DB text 컬럼 → 난이도(알 수 없는 값은 쉬움 — 개편 전 규칙과 동일). */
export function raidTierOf(v: unknown): RaidTier {
  return isRaidTier(v) ? v : 'easy';
}
/** 마일스톤 페이즈 오름차순 [phase, boxes][]. */
/**
 * 레이드 개편(난이도·달성 보상) 적용 시작 시각 — 2026-09-05 08:00 KST 배포. 그 전에 소환된 레이드는 0189가
 * tier 'easy'로 표시하지만(HP ×1·페이즈당 상자 1 = 개편 전과 동일) **달성 보상은 주지 않는다** — "업데이트 전
 * 소환분은 기존 규칙 그대로"(사용자 결정 2026-09-04). 정산·상세 카드·정산 내역 재계산이 모두 이 시각을 본다.
 */
export const RAID_TIERS_SINCE_ISO = '2026-09-04T23:00:00.000Z';
export function raidHasMilestones(openedAt: Date | string | number | null | undefined): boolean {
  if (openedAt == null) return true;
  return new Date(openedAt).getTime() >= Date.parse(RAID_TIERS_SINCE_ISO);
}
/** 난이도의 달성 보상 목록 — openedAt을 주면 개편 전 소환분([])을 거른다. 소환 시트처럼 레이드가 없으면 생략. */
export function raidMilestoneList(tier: RaidTier, openedAt?: Date | string | number | null): [number, number][] {
  if (!raidHasMilestones(openedAt)) return [];
  return Object.entries(RAID_TIERS[tier].milestones)
    .map(([p, b]) => [Number(p), b] as [number, number])
    .sort((a, b) => a[0] - b[0]);
}
/** 누적 돌파 페이즈까지 달성한 마일스톤 상자 합. */
export function raidMilestoneBoxes(tier: RaidTier, phasesCleared: number, openedAt?: Date | string | number | null): number {
  let n = 0;
  for (const [p, b] of raidMilestoneList(tier, openedAt)) if (phasesCleared >= p) n += b;
  return n;
}
/** 다음 마일스톤(아직 미달성 중 가장 가까운 것) — 전부 달성했으면 null. */
export function raidNextMilestone(
  tier: RaidTier,
  phasesCleared: number,
  openedAt?: Date | string | number | null,
): { phase: number; boxes: number } | null {
  for (const [p, b] of raidMilestoneList(tier, openedAt)) if (phasesCleared < p) return { phase: p, boxes: b };
  return null;
}
/** 1..N 페이즈 누적 HP(돌파 N에 필요한 누적 데미지) = phase1·(1.5^N − 1)/(1.5 − 1). */
export function raidCumulativeHp(phase1Hp: number, phases: number): number {
  const n = Math.max(0, Math.floor(phases));
  return Math.round((phase1Hp * (Math.pow(RAID_PHASE_HP_MULT, n) - 1)) / (RAID_PHASE_HP_MULT - 1));
}

// ─────────────────────────────────────────────────────────────────────────────
// §6. 경제 — 단일 프리미엄 재화 (다이아 ≡ 보석)
// ─────────────────────────────────────────────────────────────────────────────

/** §6.2 강화 시간 단축 환산: 1 다이아 = 1분. (등록 시점 값 영구 — 소급 금지, CLAUDE §6.3) */
export const GEM_TO_MS = 1 * MIN;

/** 남은 시간 ms 를 즉시 완료하는 데 필요한 다이아 (올림). */
export function diamondToFinishMs(remainingMs: number): number {
  return Math.max(1, Math.ceil(remainingMs / GEM_TO_MS));
}

/** §6.5 닉네임 변경 — 첫 변경 무료, 이후 매 변경마다 차감. */
export const NICKNAME_CHANGE_COST_DIAMOND = 300;

/**
 * §6.6 캐릭터 프로필 생성 — Pixellab v2 Pro + Claude vision 자동 검토 비용 포함.
 * 1,000 다이아. AI 검토 거절 시 100% 환불(PROFILE §5.1·§6).
 * 첫 아바타(아직 성공한 커스텀 아바타가 0개)는 50% 할인(500) — 신규를 플래그십 기능에 훅킹.
 * 거절·환불은 성공이 아니라 할인 미소진(다음 시도도 할인가).
 *
 * ⚠ 여기와 길드 문양만 **외부 유료 API를 호출하는** 지출처다. 가격을 내리면 요청 수가 늘어
 * 실비뿐 아니라 **동시 생성 슬롯(키당 상한)**을 먹는다. 큐가 막히면 생성 실패 → 환불 급증으로
 * 이어지므로, 인하 시 처리량을 함께 본다(2026-08-10 유입 리밸런싱에 맞춰 1,500→1,000).
 */
export const PROFILE_GENERATION_DIAMOND = 1_000;

/** 첫 아바타 50% 할인가(첫 성공 전까지 적용). */
export const PROFILE_FIRST_GEN_DIAMOND = 500;

/** 생성 가격 — 성공한 커스텀 아바타 보유 여부로 첫생성 할인 여부 결정. 서버 권위. */
export function profileGenPrice(hasCustomAvatar: boolean): number {
  return hasCustomAvatar ? PROFILE_GENERATION_DIAMOND : PROFILE_FIRST_GEN_DIAMOND;
}

/**
 * 보급 상자 한 번에 열기(2026-11-09 100개 열기 추가) — 버튼은 1회·10회·100회.
 * 상자가 모자라면 보유 수만큼(예: 37회). 서버 openAction도 이 값으로 클램프한다.
 */
export const GACHA_OPEN_MULTI = 10;
export const GACHA_OPEN_MAX = 100;

/**
 * 아바타 보관함(2026-10-06 확정, 2026-10-16 상한 300칸·구간 가격, 2026-11-09 상한 400칸, 2026-12-05 상한 500칸, 2026-12-31 상한 600칸) — 서버별 기본 100칸, 10칸씩 늘려 최대 600칸.
 * 가격은 **지금 한도** 기준: 200칸 미만 💎1,000 · 200~300칸 💎1,500(10-16) · 300~400칸 💎2,000(11-09) · 400~500칸 💎2,500(사용자 확정 12-05, 글라시안 문의) · 500칸 이상(500→600 구간) 💎3,000(사용자 확정 12-31, 글라시안 #738).
 * 보관 한도 = PROFILE_BASE_SLOTS + characters.avatar_slot_bonus(구매로 늘린 칸). 초과 시 생성 차단.
 * PROFILE_MAX는 절대 상한(늘린 뒤에도 넘을 수 없는 값 — 순서 편집 등의 입력 검증에도 쓴다).
 * 300칸에 닿으면 칭호 '환영술사'(avatar_slot_300 — titles/judge.ts, 기준은 보유 수가 아니라 한도).
 */
export const PROFILE_BASE_SLOTS = 100;
export const PROFILE_MAX = 600;
export const PROFILE_SLOT_STEP = 10;
/** 이 한도부터는 비싼 구간. */
export const PROFILE_SLOT_TIER2_FROM = 200;
export const PROFILE_SLOT_COST_DIAMOND = 1_000;
export const PROFILE_SLOT_COST_DIAMOND_TIER2 = 1_500;
/** 이 한도부터는 세 번째 구간(11-09). */
export const PROFILE_SLOT_TIER3_FROM = 300;
export const PROFILE_SLOT_COST_DIAMOND_TIER3 = 2_000;
/** 이 한도부터는 가장 비싼 구간(12-05). */
export const PROFILE_SLOT_TIER4_FROM = 400;
export const PROFILE_SLOT_COST_DIAMOND_TIER4 = 2_500;
/** 이 한도부터는 다섯 번째 구간(12-31) — 100칸마다 💎500씩 오르는 흐름 유지. */
export const PROFILE_SLOT_TIER5_FROM = 500;
export const PROFILE_SLOT_COST_DIAMOND_TIER5 = 3_000;
/** 지금 보관 한도(늘린 칸 반영, 최대 PROFILE_MAX). */
export function profileSlotLimit(bonus: number): number {
  return Math.min(PROFILE_MAX, PROFILE_BASE_SLOTS + Math.max(0, Math.floor(bonus)));
}
/** 지금 한도(limit)에서 10칸 더 늘리는 값 — 200칸 미만 💎1,000 · 200칸 이상 💎1,500 · 300칸 이상 💎2,000 · 400칸 이상 💎2,500 · 500칸 이상 💎3,000. */
export function profileSlotCost(limit: number): number {
  if (limit >= PROFILE_SLOT_TIER5_FROM) return PROFILE_SLOT_COST_DIAMOND_TIER5;
  if (limit >= PROFILE_SLOT_TIER4_FROM) return PROFILE_SLOT_COST_DIAMOND_TIER4;
  if (limit >= PROFILE_SLOT_TIER3_FROM) return PROFILE_SLOT_COST_DIAMOND_TIER3;
  return limit >= PROFILE_SLOT_TIER2_FROM ? PROFILE_SLOT_COST_DIAMOND_TIER2 : PROFILE_SLOT_COST_DIAMOND;
}

/**
 * 아바타 동시 생성 상한 — **Pixellab 키 1개당**. 키풀(key1~key4) 각각 이 값까지 동시 생성.
 * 서버 전체 상한 = 이 값 × 활성 키 수(profileGenConcurrency — 키 3개면 4×3=12, 4개면 4×4=16). 보수적 4.
 * 'starting'+'downloading'을 키별로 카운트(ai_reviewing은 Claude·수초라 미포함).
 */
export const PROFILE_GEN_PER_KEY = 4;

/**
 * 슬롯 회전 시간(분) — 대기열 ETA 계산용. prod 실측(2026-07-02, n=97): created→resolved
 * 평균 6.4 · p50 5.8 · p90 7.8분. 보수적으로 8분(≈p90). resolvedAt 누적되면 재보정.
 */
export const PROFILE_GEN_SLOT_MINUTES = 8;

// §6.4 광고 보상 — v1 미도입(사용자 결정). 모바일 웹은 보상형 광고 SDK SSV
// 인프라가 약해 치트 방어가 어렵고 1인 운영 부담이 큼. 상점에 광고 제거 IAP는
// 향후 도입 검토(광고 노출 자체 OFF). 향후 네이티브 wrapper 도입 시 재검토.

// ─────────────────────────────────────────────────────────────────────────────
// §7. 출석 캘린더 — 28일 누적·반복
// ─────────────────────────────────────────────────────────────────────────────

/** §7.1 28일 1사이클 길이. 28칸 완료 후 다음 접속일 1칸으로 롤. */
export const CHECKIN_CYCLE_DAYS = 28;

export type CheckinReward =
  | { kind: 'diamond'; amount: number }
  | { kind: 'supply'; slot: SupplySlot; count: number }
  | { kind: 'supply_set'; perSlot: number };

/**
 * §7.1 출석 캘린더 보상 — 1-index(1~28). BALANCE.md §7.1 표와 1:1.
 * 평일 6일 순환(무기→💎100→방어구→💎100→장신구→💎100) + 7일째마다 마일스톤 4종 순환
 * (보급세트 30 → 💎500 → 보급세트 60 → 💎1,000).
 * 상자 칸(보급권)은 불변 — 무과금 반복 유입 조정은 **다이아 칸만** 인하한다(장비 수급 곡선 보존).
 */
export const CHECKIN_CALENDAR: readonly CheckinReward[] = [
  { kind: 'supply', slot: 'weapon', count: 10 }, // 1
  { kind: 'diamond', amount: 100 }, // 2
  { kind: 'supply', slot: 'armor', count: 10 }, // 3
  { kind: 'diamond', amount: 100 }, // 4
  { kind: 'supply', slot: 'accessory', count: 10 }, // 5
  { kind: 'diamond', amount: 100 }, // 6
  { kind: 'supply_set', perSlot: 10 }, // 7 ★
  { kind: 'supply', slot: 'weapon', count: 10 }, // 8
  { kind: 'diamond', amount: 100 }, // 9
  { kind: 'supply', slot: 'armor', count: 10 }, // 10
  { kind: 'diamond', amount: 100 }, // 11
  { kind: 'supply', slot: 'accessory', count: 10 }, // 12
  { kind: 'diamond', amount: 100 }, // 13
  { kind: 'diamond', amount: 500 }, // 14 ★
  { kind: 'supply', slot: 'weapon', count: 10 }, // 15
  { kind: 'diamond', amount: 100 }, // 16
  { kind: 'supply', slot: 'armor', count: 10 }, // 17
  { kind: 'diamond', amount: 100 }, // 18
  { kind: 'supply', slot: 'accessory', count: 10 }, // 19
  { kind: 'diamond', amount: 100 }, // 20
  { kind: 'supply_set', perSlot: 20 }, // 21 ★
  { kind: 'supply', slot: 'weapon', count: 10 }, // 22
  { kind: 'diamond', amount: 100 }, // 23
  { kind: 'supply', slot: 'armor', count: 10 }, // 24
  { kind: 'diamond', amount: 100 }, // 25
  { kind: 'supply', slot: 'accessory', count: 10 }, // 26
  { kind: 'diamond', amount: 100 }, // 27
  { kind: 'diamond', amount: 1000 }, // 28 ★
] as const;

/**
 * §7.2 완주 보너스 — 28번째 칸 수령(한 바퀴 완주) 시 그 칸 보상에 **더해 별도 1회** 지급.
 * "완주 보상이 칸 보상과 중복인지" 혼동 해소(2026-07-22 사용자 확정): 28일째 = 칸 💎1,000 + 보너스 💎1,000.
 */
export const CHECKIN_COMPLETE_BONUS_DIAMOND = 1000;

/** §7.1 7일째 마일스톤 칸(1-index)인지 — UI 강조용. */
export function isCheckinMilestone(cycleDay1Indexed: number): boolean {
  return cycleDay1Indexed > 0 && cycleDay1Indexed % 7 === 0;
}

/**
 * §7.3 state.dayProgress(0~27 = 마지막 수령 칸의 0-index) → 다음 수령 칸 1-index(1~28).
 * 초기값 0 / 막 수령 직후 1 → 다음 칸은 ((dp) % 28) + 1.
 */
export function nextCheckinDay1Indexed(dayProgress: number): number {
  const dp = Math.max(0, Math.min(CHECKIN_CYCLE_DAYS - 1, Math.floor(dayProgress)));
  return dp + 1;
}

/** §7.3 수령 직후 advance — `(dp + 1) % 28`. 28번째 수령하면 0으로 롤(다음 사이클 D1 대기). */
export function advanceCheckinDayProgress(dayProgress: number): number {
  return (Math.max(0, Math.floor(dayProgress)) + 1) % CHECKIN_CYCLE_DAYS;
}

/** §7.1 day(1~28) → 보상. 범위 밖은 throw. */
export function checkinRewardForDay(day1Indexed: number): CheckinReward {
  const d = Math.floor(day1Indexed);
  if (d < 1 || d > CHECKIN_CYCLE_DAYS) throw new Error(`INVALID_CHECKIN_DAY:${d}`);
  return CHECKIN_CALENDAR[d - 1]!;
}

// ─────────────────────────────────────────────────────────────────────────────
// §8. 대난투 (Grand Melee) — MELEE.md. 단일 글로벌 결정론 난투.
// ─────────────────────────────────────────────────────────────────────────────

/** 시작 HP = 전투력 × 배수. */
export const MELEE_HP_MULT = 2;
/** 1회 타격 데미지 = 공격자 전투력 × U(MIN, MAX). 항상 명중. */
export const MELEE_DMG_MIN = 0.5;
export const MELEE_DMG_MAX = 1.2;
/**
 * 리플레이 보존 라운드 — 총 라운드 ≤ 이 값이면 전체, 초과면 **마지막 이 라운드만**(클라이맥스).
 * 링 버퍼로 O(이 값) 메모리 → N(참가자)=1천만이어도 재생/저장 일정. MELEE §8.
 */
export const MELEE_REPLAY_ROUNDS = 1000;
/**
 * "내 전투" 미니로그 — 참가자별 본인 관여 이벤트 최대 보존 수(등수·규모 무관 항상 조회).
 * 유저당 실제 ~5~10전이라 거의 안 닿는 안전 상한.
 */
export const MELEE_MY_EVENTS_MAX = 40;

export type MeleeReward = { diamond: number; boxes: number };

/**
 * 대난투 구간 테이블(2026-07-22 개편) — 보상 + 랭킹 포인트의 단일 진실 원천.
 * 설계: 1위만 특별(2위의 2배), 이후 완만한 균등 곡선(순위 스트레스 최소화 — 경쟁
 * 동기는 포인트가 담당: 1위 20 vs 2위 10). 절대 순위 구간(1~200) 우선, 퍼센타일은
 * 참가자 667명+부터 실효(그 전엔 절대 구간이 선매칭). 상자는 3의 배수(distributeBoxes).
 * 랭킹 = 감쇠 포인트(leaderboard metric 'melee', 반감기 14일) — 우승 횟수는 통계·마일스톤으로 유지.
 *  - maxRank: 절대 순위 상한 / pct: 퍼센타일 상한(ceil(n*pct)) / 아무것도 없으면 참가(전원).
 */
export type MeleeTier = {
  label: string;
  diamond: number;
  boxes: number;
  points: number;
  maxRank?: number;
  pct?: number;
};

export const MELEE_REWARD_TIERS: readonly MeleeTier[] = [
  { label: '1위', diamond: 1000, boxes: 60, points: 20, maxRank: 1 },
  { label: '2위', diamond: 500, boxes: 45, points: 10, maxRank: 2 },
  { label: '3위', diamond: 500, boxes: 36, points: 9, maxRank: 3 },
  { label: '4~10위', diamond: 450, boxes: 27, points: 8, maxRank: 10 },
  { label: '11~25위', diamond: 400, boxes: 24, points: 7, maxRank: 25 },
  { label: '26~50위', diamond: 300, boxes: 21, points: 6, maxRank: 50 },
  { label: '51~100위', diamond: 250, boxes: 18, points: 5, maxRank: 100 },
  { label: '101~200위', diamond: 200, boxes: 15, points: 4, maxRank: 200 },
  { label: '상위 30%', diamond: 120, boxes: 15, points: 3, pct: 0.3 },
  { label: '상위 50%', diamond: 80, boxes: 12, points: 2, pct: 0.5 },
  { label: '상위 70%', diamond: 0, boxes: 12, points: 1, pct: 0.7 },
  { label: '그 외', diamond: 0, boxes: 9, points: 0 },
];

/**
 * 다이아 지급 백분위 컷오프 — 상위 이 비율까지만 다이아를 받는다(상자·포인트는 무관).
 *
 * **왜 필요한가**: 위 표는 절대순위 구간(1~200위)을 퍼센타일 구간보다 **먼저** 매칭한다.
 * 그래서 참가자가 200명 이하인 서버에서는 '상위 70%'·'그 외'(=다이아 0) 구간이 **아예
 * 매칭되지 않아** 전원이 절대순위 구간에 걸려 **모두 다이아를 받는다** — 100명 서버 평균
 * 311💎 = 1,000명 서버(≈86💎)의 3.6배. 서버 규모가 작을수록 1인당 유입이 폭증하는 역설.
 * 컷오프는 구간 매칭과 독립적으로 "하위 절반은 다이아 0"을 강제해 규모 무관하게 유입을 고정한다.
 * 상자는 게이트와 무관하게 지급한다(초월 연료 = 성장 곡선이라 참가 보상 성격 유지).
 */
export const MELEE_DIAMOND_PCT_CUTOFF = 0.5;

/** 등수(1-base) + 총 참가자 N → 구간(배타 — 스캔 순서 첫 매칭). */
export function meleeTierForRank(rank: number, n: number): MeleeTier {
  for (const t of MELEE_REWARD_TIERS) {
    if (t.maxRank != null && rank <= t.maxRank) return t;
    if (t.pct != null && rank <= Math.ceil(n * t.pct)) return t;
  }
  return MELEE_REWARD_TIERS[MELEE_REWARD_TIERS.length - 1]!;
}

export function meleeRewardForRank(rank: number, n: number): MeleeReward {
  const t = meleeTierForRank(rank, n);
  const diamond = rank > Math.ceil(n * MELEE_DIAMOND_PCT_CUTOFF) ? 0 : t.diamond;
  return { diamond, boxes: t.boxes };
}

/**
 * 공격·방어 보너스(2026-09-04 확정, 0192) — 순위 운과 별개로 "그날 잘 싸운 만큼" 돌려준다.
 * 공격 성공 = 내 공격으로 상대가 쓰러진 횟수(킬) → 1회 💎20. 방어 성공 = 피격에서 버틴 횟수(탈락 피격
 * 제외) → 1회 📦1. 순위 다이아 컷오프(상위 50%)와 무관하게 전원. 결과 우편 한 통에 순위 보상과 합산.
 * 실서버 하루(892명): 처치 891 → 💎17,820(순위 다이아 7.4만의 +24%, 유입의 1.9%), 방어 성공 839 →
 * 📦839(전체 상자의 +2.8%). 참가자 65%는 처치 0이라 상위 10%가 다이아의 절반을 가져간다(의도 — 고투력의
 * 운 나쁜 날 보정). 💎25(상자 1개 값)·📦3안은 상위 겹침·상자 인플레로 기각. 확정 보상 — 확률공시 비대상.
 */
export const MELEE_KILL_DIAMOND = 20;
export const MELEE_DEFENSE_BOX = 1;
export function meleeBonus(kills: number, defenseSuccess: number): { diamond: number; boxes: number } {
  return {
    diamond: Math.max(0, kills) * MELEE_KILL_DIAMOND,
    boxes: Math.max(0, defenseSuccess) * MELEE_DEFENSE_BOX,
  };
}

/** 랭킹 포인트 — 발표 시 참가자 전원 적립(리더보드 'melee'). */
export function meleePointsForRank(rank: number, n: number): number {
  return meleeTierForRank(rank, n).points;
}

/**
 * 대난투 랭킹 포인트 반감기(일) — 획득 포인트의 랭킹 반영 가치가 이 일수마다 절반으로
 * 지수 감쇠한다(가중치 = 0.5^(경과일/14)). 누적제의 구조적 문제(운영 기간에 비례해
 * 자라는 고인물 벽 — 후발 유저가 아무리 잘해도 격차 고정) 해소: 수렴 상한이
 * "일평균 성적 × 상수"라 언제 시작해도 최근 성적만 좋으면 반드시 역전한다.
 * 하드 컷(롤링 창) 대신 감쇠 — 창 밖 이탈로 순위가 하루아침에 꺼지는 절벽 없음.
 * 통산 누적 포인트(이력서 표시)는 감쇠 없이 별도 유지.
 */
export const MELEE_POINT_HALF_LIFE_DAYS = 14;

/**
 * 대난투 자동 참가 — 최근 이 일수 안에 그 서버에 접속한 캐릭터만(characters.last_seen_at, 2026-09-25 사용자 결정).
 * 가입 당일 떠난 계정이 매일 참가해 순위·다이아 구간을 차지하던 문제(09-25 1서버 1,638명 중 257명, 그중 242명은
 * 가입 당일 이후 미접속). 돌아오면 접속 기록이 갱신돼 다음 회차부터 다시 참가한다.
 */
export const MELEE_ACTIVE_DAYS = 30;

// ─────────────────────────────────────────────────────────────────────────────
// §9. 배틀패스 (성장 패스 — 만료 없음)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * §9 배틀패스 — 계정 '최고 도달'(lifetime max) 기준 단계 보상. 만료 없음(시즌제 아님).
 * 두 종류: 강화(보상=다이아) / 초월(보상=보급상자 무작위 슬롯). 구간별 독립 결제.
 * 매 단계 지급. 무료 라인 = 전 구간 항상 수령. 프리미엄 라인 = 산 구간만(소급 포함).
 */
export type BattlePassType = 'enhance' | 'transcend';

/** 구간 크기 — 강화 100단위, 초월 10단위. */
export const BP_SEGMENT_SIZE: Record<BattlePassType, number> = { enhance: 100, transcend: 10 };

/**
 * 보상 마일스톤 간격 — 강화는 10단위(+10,+20,…,+100 = 구간당 10개), 초월은 1단위(매 단계).
 * 보상은 마일스톤에서만 지급되며, 간격만큼 ×step 해서 **구간 총량은 보존**(10개×10배 = 100개×1배).
 */
export const BP_TIER_STEP: Record<BattlePassType, number> = { enhance: 10, transcend: 1 };

/** level이 보상 마일스톤(step 배수)인가. */
export function bpIsTierLevel(type: BattlePassType, level: number): boolean {
  return level >= 1 && level % BP_TIER_STEP[type] === 0;
}

/** 단계(1-index level) → 구간 인덱스(0부터). level<1이면 0. */
export function bpSegmentIndex(type: BattlePassType, level: number): number {
  if (level < 1) return 0;
  return Math.floor((level - 1) / BP_SEGMENT_SIZE[type]);
}

/** 구간 c의 마지막 단계(level). 강화 c0=100, c1=200; 초월 c0=10, c1=20. */
export function bpSegmentEndLevel(type: BattlePassType, segmentIndex: number): number {
  return (segmentIndex + 1) * BP_SEGMENT_SIZE[type];
}

/**
 * §9.1 마일스톤 1개당 기준값 — 패스 종류별로 분리한다.
 *
 * 강화 트랙은 보상이 **다이아**라 아무 값이나 쓸 수 있지만, 초월 트랙은 보상이 **보급상자**라
 * 3슬롯 균등 분배 제약(전 지급처 상자는 3의 배수) 아래 놓인다. 두 트랙이 기준값을 공유하던
 * 시절(무료 10 / 프리미엄 50)에는 초월 보상이 10·20·30… / 50·100·150…이 되어 구간 셋 중 둘에서
 * 3의 배수를 위반했다(×(c+1) 스케일이 3의 배수성을 보존하지 않음). 초월 기준값을 **3의 배수**
 * (무료 9 / 프리미엄 51)로 잡으면 ×(c+1)·×step 이후에도 전 구간이 3으로 나누어떨어진다.
 */
const BP_BASE_FREE: Record<BattlePassType, number> = { enhance: 5, transcend: 9 };
const BP_BASE_PREMIUM: Record<BattlePassType, number> = { enhance: 50, transcend: 51 };

/**
 * §9.1 **마일스톤 1개당** 보상량. 구간 스케일: 강화·초월 동일 ×(c+1) 선형
 * (가격이 선형이라 보상도 선형 — 구간별 다이아/원 ≈ 일정). 간격(step)만큼 ×해서 마일스톤에 몰아줌
 * (구간 총량 보존). 강화 = 다이아, 초월 = 보급상자. (c=구간)
 */
export function bpTierReward(type: BattlePassType, level: number, premium: boolean): number {
  const c = bpSegmentIndex(type, level);
  const base = premium ? BP_BASE_PREMIUM[type] : BP_BASE_FREE[type];
  const perLevel = base * (c + 1);
  return perLevel * BP_TIER_STEP[type];
}

/**
 * §9.1 (fromLevelExclusive, toLevelInclusive] 범위 보상 합 — 클레임용.
 * **마일스톤(step 배수)에서만** 지급되므로 그 단계들만 합산.
 */
export function bpRangeReward(
  type: BattlePassType,
  fromLevelExclusive: number,
  toLevelInclusive: number,
  premium: boolean,
): number {
  const step = BP_TIER_STEP[type];
  const from = Math.max(0, Math.floor(fromLevelExclusive));
  const to = Math.floor(toLevelInclusive);
  if (to <= from) return 0;
  let total = 0;
  // (from, to] 안의 첫 마일스톤부터 step 간격으로.
  let lv = (Math.floor(from / step) + 1) * step;
  while (lv <= to) {
    total += bpTierReward(type, lv, premium);
    lv += step;
  }
  return total;
}

/**
 * 프리미엄 구간 단일 결제 상한(원) — PG(이니시스) 등록 최고가 = mega 다이아팩 68,000원 이내.
 * 성장패스는 만료 없는 무한 패스라 가격이 무한 상승하면 안 됨 → 이 값에서 평탄화.
 */
export const BP_SEGMENT_PRICE_CAP_KRW = 59_900;

/**
 * §9.2 프리미엄 구간 가격(원, 현금/포트원) — no-brainer(보상가치 ~2.1배). 상한 59,900원.
 * 강화·초월 동일 선형: 9,900 / 19,900 / 29,900 / 39,900 / 49,900 / 59,900 … = 9900 + c×10000.
 * 둘 다 c5에서 상한 도달 — 강화 +501~600, 초월 +51~60. 이후 구간은 59,900 평탄(무한 패스).
 */
export function bpSegmentPriceKrw(_type: BattlePassType, segmentIndex: number): number {
  const c = Math.max(0, Math.floor(segmentIndex));
  return Math.min(9900 + c * 10000, BP_SEGMENT_PRICE_CAP_KRW);
}

/* ═══════════════════════ 최초 이정표 (정본: docs/TITLES.md "최초 이정표 칭호", 2026-09-26) ═══════════════════════ */
/**
 * 서버에서 처음 넘은 세 사람에게 칭호(first_<key>_1~3 = 금·은·동, 서버별). 값은 리더보드 증분 갱신이 계산하는 유저 값과 같은 정의:
 * max = 보유 장비 최고 강화, combat = 전투력(combatPowerFromOwned), transcend = 장비 최고 초월 단계, sum = 합산 강화.
 * 기준 4종·이름은 2026-09-26 사용자 확정(일기당천·절대무적·천외천·천하제일). 배포 전 도달분은 소급(scripts/first-milestones-backfill.ts).
 */
export type FirstMilestoneMetric = 'max' | 'combat' | 'transcend' | 'sum';
export const FIRST_MILESTONES: readonly { key: string; metric: FirstMilestoneMetric; value: number }[] = [
  { key: 'enh500', metric: 'max', value: 500 },
  { key: 'sum20k', metric: 'sum', value: 20_000 },
  { key: 't30', metric: 'transcend', value: 30 },
  { key: 'combat10m', metric: 'combat', value: 10_000_000 },
] as const;

/* ═══════════════════════ 파견 (정본: docs/EXPEDITION.md, v1) ═══════════════════════ */
/* 모든 수치는 확률 공시(/probability §파견)와 1:1 — 변경 시 BALANCE.md·공시 동기(§33). */

/** 동시 파견 슬롯 수(유저×서버) — 전부 합산 강화로 해금(EXPEDITION_SLOT_UNLOCKS). 일일 시작 상한 없음(2026-08-28). 5칸째는 2026-09-09, 6칸째는 2026-10-29, 7~10칸은 2026-11-27, 11~12칸은 2026-11-29 추가.
 * 해금 칸은 EXPEDITION_EXTRA_SLOT_BASE(100)까지 늘릴 수 있다 — 추가 파견 칸 번호는 0256이 101번부터로 옮겼다. */
export const EXPEDITION_SLOTS = 12;
/**
 * 추가 파견 칸(2026-10-10, POINT-SHOP §6) — 대난투 포인트·마일리지로 산 '오늘만 쓰는' 칸. 번호는 해금 칸과 분리된 구역
 * **EXPEDITION_EXTRA_SLOT_BASE+1(=101)부터**, 산 순서가 아니라 그때 비어 있는 가장 작은 번호(어제 산 칸의 진행 중 파견이 번호를 쥐고 있을 수 있다).
 * 화면에는 번호 대신 '추가 파견'. 2026-10-29 6칸 추가 때 "해금 칸 바로 뒤(6부터)"에서 분리 — 해금 칸이 늘 때마다 번호가 겹치지 않게
 * 해금 칸 예약 구역을 비워 둔다. 옛 6~8번 추가 칸 행은 0248이 +5 renumber(11번부터), 2026-11-29 12칸 확장 때 0256이 11~100번을 +90
 * renumber(101번부터) — 둘 다 코드보다 먼저 적용. 100까지 예약해 두어 앞으로 해금 칸을 늘려도 번호 이동이 필요 없다.
 */
export const EXPEDITION_EXTRA_SLOT_BASE = 100;
export const isExtraExpeditionSlot = (slot: number): boolean => slot > EXPEDITION_EXTRA_SLOT_BASE;

/** 파견지 6종 — zones.region 코드 재사용(전부 즉시 개방, 게이트 없음). */
export type ExpeditionRegion = 'swamp' | 'orc' | 'kingdom' | 'temple' | 'volcano' | 'angel';
export const EXPEDITION_REGIONS: readonly ExpeditionRegion[] = [
  'swamp', 'orc', 'kingdom', 'temple', 'volcano', 'angel',
] as const;

/**
 * 파견 시간 — **단일 8시간**. 슬롯당 하루 1회 체제에서 시간은 선택지가 아니라 귀환 시각일 뿐이라
 * 시간 타입(2/4/8/12h)과 그에 딸린 스케일·난이도 출현·파견 레벨을 모두 없앴다(2026-09-03 간소화).
 * 8h인 이유: 출발 피크(0시·7시·11시·16시)의 귀환이 같은 날 안에 떨어지고 귀환 푸시 1회로 두 번째 접속을 만든다.
 * 12h는 저녁 출발분이 새벽 귀환, 2·4h는 "빨리 다시 와야 하는" 숙제가 된다.
 */
export const EXPEDITION_HOURS = 8;
export const EXPEDITION_DURATION_MS = EXPEDITION_HOURS * 3_600_000;

/**
 * 슬롯당 하루 1회 규칙의 **적용 시작 시각**(2026-09-01 10:29:30 KST 배포 완료 시점 — 사용자 확정). 이 시각 전에 출발한 파견(구 규칙 무제한)은
 * 그날 횟수에 세지 않고 '오늘 완료' 카드로도 남기지 않는다 — 전환일에 "아침에 보낸 파견 때문에 못 보냄" 방지(사용자 확정).
 * 이후엔 무해한 상수.
 */
export const EXPEDITION_DAILY_LIMIT_SINCE_ISO = '2026-09-01T01:29:30.000Z';

/**
 * 슬롯 해금(2026-08-28 개편) — **계정 합산 강화**(보유 장비 enhance_level 합, 리더보드 'sum'과 동일 정의)
 * 도달 시 오픈. 파견 레벨·다이아 해금 없음: 강화가 파견의 유일한 입구이자 규모다.
 * 2026-08-30 사용자 확정 0/3k/6k/9k(전날 0/4k/8k/12k에서 재하향) — 1칸은 **처음부터 열림**(합산 강화 ≥500이 8%뿐이라 잠긴 콘텐츠로만 보이던
 * 문제, 무강화 1칸 풀가동 ≈ 83💎/일이 경제 바닥값), 3·4칸은 도달자 0~2명이던 10k/15k에서 하향.
 * 합산 강화는 현재 레벨 합이라 하락하면 줄 수 있다 — 진행 중 파견은 유지, **새 배정만** 잠긴다.
 * 2026-09-09 5칸(12k) 추가 — 상위권 "앞서나간 보상" 요청. 4칸 도달자가 2명(15.9k·15.4k)뿐이고 3위가 8.1k라 12k는 그 둘만
 * 즉시 열리고 다음 사람은 합산을 갑절 올려야 닿는다. 파견 다이아는 그들 경제의 0.5% 미만이라 실질 증분은 상자 하루 ≈28개.
 * 다이아 해금·시간 단축은 계속 없음 — 3,000 간격 유지.
 * 2026-10-29 6칸(15k) 추가 — 지인(24.9k) 반복 요청(9/8·10/17·10/23)과 9/9 답변 약속분. 12k 도달자가 2명(24.9k·14.5k)이라 15k는 즉시 1명,
 * 그다음(10.8k)은 한참 뒤. "3천마다 무한 해금"은 지인 속도(월 +5.4k)면 17일마다 1칸이라 기각 — 7칸(20k)은 다음 경제 점검 때.
 * 2026-11-27 7~10칸 추가(18k/21k/24k/27k, 3,000 간격 유지 — 사용자 A안) — 지인(26.3k) 재요청. 7일 활동 440명 중 15k 이상은
 * 지인·세이렌느(16.7k)뿐이라 즉시 효과는 지인 +3칸(≈ 💎3,000/일, 전체 파견 유입의 약 3%). 대성공 식은 그대로(상한 35%).
 * 파견 화면은 잠긴 칸 중 **다음 1칸만** 보여 준다(lib/game/expedition/queries.ts) — 10칸이면 초반 유저에게 잠긴 카드 9장이 늘어서던 것.
 * 2026-11-29 11·12칸 추가(30k/33k, 3,000 간격 유지 — 사용자 지시 '최대 12칸까지 일단'). 실측(11-29 prod): 합산 1.2만대가 3k를 올리는 데
 * 20일→40일로 구간마다 약 두 배, 지인 24k→26.3k는 32일 — 간격 고정이어도 칸 증가가 저절로 느려진다. 공지에는 칸 수를 적지 않는다(사용자).
 */
export const EXPEDITION_SLOT_UNLOCKS: readonly { slot: number; enhanceSum: number }[] = [
  { slot: 1, enhanceSum: 0 },
  { slot: 2, enhanceSum: 3_000 },
  { slot: 3, enhanceSum: 6_000 },
  { slot: 4, enhanceSum: 9_000 },
  { slot: 5, enhanceSum: 12_000 },
  { slot: 6, enhanceSum: 15_000 },
  { slot: 7, enhanceSum: 18_000 },
  { slot: 8, enhanceSum: 21_000 },
  { slot: 9, enhanceSum: 24_000 },
  { slot: 10, enhanceSum: 27_000 },
  { slot: 11, enhanceSum: 30_000 },
  { slot: 12, enhanceSum: 33_000 },
] as const;
/** 합산 강화 → 열린 슬롯 수(0~EXPEDITION_SLOTS). */
export function expeditionSlotsFor(enhanceSum: number): number {
  let n = 0;
  for (const u of EXPEDITION_SLOT_UNLOCKS) if (enhanceSum >= u.enhanceSum) n = Math.max(n, u.slot);
  return Math.min(EXPEDITION_SLOTS, n);
}

/** 미션 새로고침 — 슬롯 단위 리롤(보상까지). 무료 소진 후 다이아(sink). */
export const EXPEDITION_REFRESH_FREE_PER_DAY = 3;
export const EXPEDITION_REFRESH_COST = 20;

// 지역별 상자 슬롯 가중(주력 60/20/20)은 2026-08-31 폐기 — 상자는 부위 3종 균등 랜덤.
// 지역 선택의 의미는 아바타 시너지(장비 지역 일치 ×1.3) 하나로 단순화.

/** 본상 3분기(bp, 합 10000) — **미션 생성(오퍼) 시** 1회 롤·카드에 확정 표기(A′). 수령 롤은 대성공뿐. */
export const EXPEDITION_MAIN_ROLL_BP = { boxOnly: 5500, diamondOnly: 2000, both: 2500 } as const;

/**
 * 본상 수량(파견 1회분·배율 적용 전) — min~max 균등. 시간 스케일 없음(단일 8h).
 * 세 분기의 기대가치는 상자 1개 = 25💎(견습의 주머니 일간 300/12) 기준으로 정렬: 상자만 9×25=225 · 다이아만 220 · 둘 다 6.5×25+42.5=205.
 * 종전 시간별 스케일(2.2~2.8)의 실제 출발 가중 평균 2.48을 1회분에 접어 넣은 값(2026-09-03) — 유입 총량 중립.
 * 무강화 1슬롯 하루 기대 ≈ 💎57 · 📦8, 4슬롯 ≈ 💎229. 여기에 아바타 강화 합 배율(§3.3)이 곱해진다.
 */
export const EXPEDITION_BASE_AMOUNTS = {
  boxOnly: { boxMin: 8, boxMax: 10 },
  diamondOnly: { diaMin: 150, diaMax: 290 },
  both: { boxMin: 5, boxMax: 8, diaMin: 25, diaMax: 60 },
} as const;

/* ── 성장축 ③ 아바타 강화 합(EXPEDITION §3.3, 2026-08-27 사용자 확정 — 전투력 아닌 강화 합, 권장치·최소치 없음, 상한 없음) ── */
/**
 * 배율은 **배정 아바타의 강화 합(AS)** 만으로 정한다 — AS = 생성에 쓴 장비 3종의 현재 enhance_level 합.
 * M(AS) = 1 + COEF × (AS/1000)^EXP, 상한 없음(C안 2026-08-27). 100→×1.35 · 300→×1.84 · 666→×2.59 · 1,000→×3.20 · 2,000→×4.83.
 * 조절 손잡이는 COEF 하나(실측 후). bp 정수 반환(레벨·시너지와 합산).
 */
export const EXPEDITION_AS_MULT_COEF = 2.2;
export const EXPEDITION_AS_MULT_EXP = 0.8;
export function expeditionAsBonusBp(avatarSum: number): number {
  if (avatarSum <= 0) return 0;
  return Math.round(EXPEDITION_AS_MULT_COEF * Math.pow(avatarSum / 1000, EXPEDITION_AS_MULT_EXP) * 10000);
}

/** 대성공 — **수령 시** 기본 5% 확률로 확정 보상 수량 2배. */
export const EXPEDITION_CRIT_BP = 500;
/**
 * 계정 합산 강화 → 대성공 가산: 합산 1,000당 +1%p(= 합산/10 bp), 상한 +30%p(합산 30,000 — 2026-10-29 A안: +20%p에서 상향. 20k 이상만 영향(당시 지인 1명 25%→29.9%), 기울기 유지라 중위권 유입 변화 0).
 * 강화가 파견의 질(대성공)로도 이어지는 매출 연결 축. 총 상한 = 5% + 20%p = 25%.
 * 파견 레벨(레벨당 +0.1%p)은 2026-09-03 간소화로 폐지 — 성장축은 합산 강화 하나.
 */
export const EXPEDITION_CRIT_SUM_BP_MAX = 3000;
export function expeditionCritBp(enhanceSum: number): number {
  const sum = Math.min(EXPEDITION_CRIT_SUM_BP_MAX, Math.floor(Math.max(0, enhanceSum) / 10));
  return EXPEDITION_CRIT_BP + sum;
}
export const EXPEDITION_CRIT_MULT = 2;

/** 파견 상자 부위 — 배분 순서 고정(나머지 배분 동률 처리). */
export const EXPEDITION_BOX_SLOTS = ['weapon', 'armor', 'accessory'] as const;
export type ExpeditionBoxes = { weapon: number; armor: number; accessory: number };

/**
 * 상자 배율 적용(2026-09-18 개편) — **기본 상자 총량에 배율을 먼저 곱해 최종 총량을 확정**하고,
 * 그 총량을 기본 배분 비율대로 부위에 나눈다(최대 나머지 배분, 동률은 무기→방어구→장신구 순).
 *
 * 종전에는 부위마다 곱하고 각각 반올림해, 같은 배율·같은 기본 총량이어도 부위 배분에 따라 총합이
 * 1~2개씩 달라졌다(09-18 '세이렌느' 문의: 같은 장비 아바타 두 파견이 10상자·같은 배율인데 32와 31).
 * 이제 총합은 배분과 무관하게 round(기본 총량 × 배율)로 일정하다.
 */
export function expeditionScaleBoxes(boxes: ExpeditionBoxes, totalBp: number): ExpeditionBoxes {
  const base = boxes.weapon + boxes.armor + boxes.accessory;
  const out: ExpeditionBoxes = { weapon: 0, armor: 0, accessory: 0 };
  if (base <= 0) return out;
  const target = Math.max(1, Math.round(base * (1 + totalBp / 10000)));
  const shares = EXPEDITION_BOX_SLOTS.map((s) => (boxes[s] / base) * target);
  let used = 0;
  EXPEDITION_BOX_SLOTS.forEach((s, i) => {
    out[s] = Math.floor(shares[i]!);
    used += out[s];
  });
  // 나머지는 소수부가 큰 부위부터. 기본 배분이 0인 부위는 계속 0으로 둔다(없던 부위를 만들지 않는다).
  const rest = EXPEDITION_BOX_SLOTS.map((s, i) => ({ s, frac: shares[i]! - Math.floor(shares[i]!) }))
    .filter((r) => boxes[r.s] > 0)
    .sort((a, b) => b.frac - a.frac || EXPEDITION_BOX_SLOTS.indexOf(a.s) - EXPEDITION_BOX_SLOTS.indexOf(b.s));
  for (let i = 0; used < target && rest.length > 0; i++) {
    out[rest[i % rest.length]!.s] += 1;
    used += 1;
  }
  return out;
}

/**
 * 아바타 지역 시너지(본상 기대값 배율, bp) — 활성 아바타 장비 스냅샷 3종 기준.
 * 지역 일치 개당 +10%(최대 +30%) / "일반" 장비는 어느 파견지든 개당 +5%(최대 +15%).
 * 불일치 감소 없음. 시간 단축이 아닌 보상업인 이유는 EXPEDITION §3.2.
 */
/**
 * 지역 시너지(2026-08-28 개편, 사용자 확정 B안) — 고정 가산(+10%p/+5%p)이 아니라 **장비 강화 수치에 가중**:
 * 미션 지역 일치 장비의 강화 레벨 ×1.3, 일반 장비 ×1.15, 불일치 ×1.0 → 가중 합을 M(AS)에 넣는다.
 * "화산 장비를 강화할수록 화산 파견이 좋아진다"가 수치로 이어지고, 고강 아바타일수록 시너지 효과가 커진다.
 */
export const EXPEDITION_SYNERGY_MATCH_MULT = 1.3;
export const EXPEDITION_SYNERGY_GENERAL_MULT = 1.15;
/** 장비별 (강화 레벨, 파견 지역) → 미션 지역 기준 가중 합(아바타 강화 합 AS의 시너지 적용판). */
export function expeditionWeightedSum(
  items: readonly { level: number; region: ExpeditionRegion | 'general' | null }[],
  mission: ExpeditionRegion,
): number {
  let sum = 0;
  for (const it of items) {
    const w = it.region === mission ? EXPEDITION_SYNERGY_MATCH_MULT : it.region === 'general' ? EXPEDITION_SYNERGY_GENERAL_MULT : 1;
    sum += it.level * w;
  }
  return Math.round(sum);
}

// ─────────────────────────────────────────────────────────────────────────────
// §12. 칭호 발견 보상 (2026-09-04, 유저 건의 — "칭호를 찾을 동기")
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 칭호 1개 발견(user_titles 최초 기록)마다 다이아. 자동 지급이 아니라 칭호 화면 "받을 보상"에서
 * [모두 받기]로 수령 — 쌓았다가 한 번에 받는 감각(사용자 결정). 실서버 하루 발견 ≈185개 → ≈3,700💎/일
 * (유입의 0.4%). 조건부 칭호도 원장 행은 최초 1회만 생기므로 잃었다 되찾아도 중복 지급 없음.
 * 확정 보상만 — 확률공시(§33) 비대상.
 */
export const TITLE_DISCOVERY_DIAMOND = 20;
/** 발견 개수 달성 보상 — STEP개마다 그 개수만큼 보급 상자(50→📦50, 100→📦100 …), 같은 자리에서 수령. */
export const TITLE_MILESTONE_STEP = 50;
/** 발견 수로 도달한 달성 단계 목록(오름차순). */
export function titleMilestonesReached(discovered: number): number[] {
  const out: number[] = [];
  for (let m = TITLE_MILESTONE_STEP; m <= discovered; m += TITLE_MILESTONE_STEP) out.push(m);
  return out;
}
/** 달성 단계의 상자 수 = 그 개수. */
export function titleMilestoneBoxes(milestone: number): number {
  return milestone;
}
/** 다음 달성 단계(아직 못 닿은 첫 STEP 배수). */
export function titleNextMilestone(discovered: number): number {
  return (Math.floor(discovered / TITLE_MILESTONE_STEP) + 1) * TITLE_MILESTONE_STEP;
}

// ── 친구 (§SOCIAL) ──
/** 친구 요청 거절 후 같은 상대에게 재요청까지 대기(시간) — 길드 가입 재신청(24h)과 동일 기준(2026-09-07 문의). */
export const FRIEND_REAPPLY_COOLDOWN_HOURS = 24;

// ── 포인트 지갑(2026-09-08 확정, docs/POINT-SHOP.md) ──
/** 마일리지 적립 — 결제 100원당 1점(= 결제액의 1%). 소수점 이하 버림. 잔액 카드 문구(POINTS_COPY.mileage)와 1:1. */
export const MILEAGE_KRW_PER_POINT = 100;
export function mileageForKrw(krw: number): number {
  if (!Number.isFinite(krw) || krw <= 0) return 0;
  return Math.floor(krw / MILEAGE_KRW_PER_POINT);
}

/**
 * 포인트 쓰기(2026-10-05 확정, docs/POINT-SHOP.md §5·§6) — 대난투 포인트 1 = 마일리지 10.
 * 교환: 1pt = 💎25 = 📦1(부위 직접 선택), 고정 수량 10·50·100pt, 월 한도 없음.
 */
export const MILEAGE_PER_MELEE_POINT = 10;
export const POINT_EXCHANGE_DIAMOND = 25;
export const POINT_EXCHANGE_BOX = 1;
export const POINT_EXCHANGE_PACKS = [10, 50, 100] as const;
export type PointExchangePack = (typeof POINT_EXCHANGE_PACKS)[number];

/**
 * 추가 횟수 — 그날 산 순서대로 값이 오른다(1 : 2 : 4). 많이 살수록 손해가 되게 해 쏠림을 막고, 월 한도는 두지 않는다.
 * 가격은 실서버 7일 가치(파견 1회·레이드 참여 1회·탑 막힌 층 재도전)를 교환 대비 배수로 맞췄다 — 최상위 3번째까지 이득,
 * 상위 2번째까지, 중위 1번째만, 하위는 손해(10-05 검증 보고서). 다음 날 0시(KST)에 처음 값으로.
 * - expedition: 오늘 다녀온 칸을 한 번 더(칸마다 하루 1회 → 1 + 산 횟수)
 * - raid: 하루 한도(RAID_DAILY_CAP)와 동시 진행 한도(RAID_MAX_CONCURRENT_PER_USER)를 함께 +1
 * - tower: 오늘 도전 +1(오르기·토벌 공통, TOWER_DAILY_ATTEMPTS에 더함)
 * - tower_reroll: 무한의 탑 한 층의 요구 장비를 나에게만 다시 뽑기(2026-10-16, 유저 건의 — 모든 층, 3부위 동시, 즉시 교체).
 *   값은 탑 추가 도전의 두 배부터(벽을 바꾸는 일이라 도전 한 번보다 무겁다). 몬테카를로(10-15): 포인트 잔액이 묶여 실효는 하루 1회와
 *   같고 4주 중앙 +8층·첫 돌파 💎 1.9배·대난투 포인트 소모는 적립의 약 38%.
 */
export const POINT_EXTRA_PRICES = {
  expedition: [5, 10, 20],
  raid: [20, 40, 80],
  tower: [5, 10],
  tower_reroll: [10, 20, 40],
  /** 개인 월드보스 재도전(0253, 11-11 확정) — 하루 무료 1판 뒤 2번까지. 기록은 더 높을 때만 갱신, 점수는 공동 페이즈에 쌓인다. */
  wb_retry: [10, 20],
} as const;
export type PointExtraItem = keyof typeof POINT_EXTRA_PRICES;
/** 오늘 n번 산 뒤 다음 값(대난투 포인트). 더 못 사면 null. */
export function pointExtraPrice(item: PointExtraItem, boughtToday: number): number | null {
  const list = POINT_EXTRA_PRICES[item] as readonly number[];
  return boughtToday >= 0 && boughtToday < list.length ? list[boughtToday]! : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// §14. 무한의 탑 (docs/TOWER.md · BALANCE.md §14) — 2026-09-29 확정
// ─────────────────────────────────────────────────────────────────────────────

/** 데이터가 준비된 층 수(확장 시 늘린다 — 2026-10-12 100→110, 2026-11-09 110→120). 지금 열린 층은 towerOpenFloors(). 10층마다 특별층. */
export const TOWER_FLOORS = 120;
export const TOWER_SECTION = 10;
/**
 * 11구간(101~110층) 개방 시각 — 2026-10-15 00:00 KST(2026-10-13 사용자 결정: 코드는 낮에 배포, 개방은 자정 자동).
 * 추석 6종과 같은 방식 — 노출·도전·공시는 **서버 시각**으로 정각에 열린다. 공시 스냅샷은 일회성 크론 훅이 개방 정각 뒤 기록했고(2026-10-15, id 9) 훅은 제거했다.
 */
export const TOWER_SECTION_11_OPEN_ISO = '2026-10-14T15:00:00.000Z';
export const TOWER_SECTION_11_OPEN_MS = Date.parse(TOWER_SECTION_11_OPEN_ISO);
/**
 * 12구간(111~120층) 개방 시각 — 2026-11-11 00:00 KST(2026-11-09 사용자 결정: 업데이트 19와 함께 11-10 오전 배포, 개방은 다음 날 자정 자동).
 * 11구간과 같은 서버 시각 게이트. 공시 스냅샷은 lib/game/tower/open.ts 훅이 정각 뒤 한 건 남긴다.
 */
export const TOWER_SECTION_12_OPEN_ISO = '2026-11-10T15:00:00.000Z';
export const TOWER_SECTION_12_OPEN_MS = Date.parse(TOWER_SECTION_12_OPEN_ISO);
/**
 * 지금 열린 맨 위 층 — 11구간 개방 전 100, 12구간 개방 전 110, 그 뒤 TOWER_FLOORS. 화면·도전·공시가 전부 이 값을 본다.
 * 스테이징(Vercel preview)·로컬 dev는 **시각과 상관없이 전부 연다**(2026-10-13 사용자: 스테이징에서 110층까지 검수) —
 * 레이드 무료 개설(raid/free-open.ts)과 같은 허용 목록 방식이라 VERCEL_ENV가 비어 있는 프로덕션 빌드에서 조기 개방되지 않는다.
 * env·nodeEnv는 서버에서만 넘긴다(towerOpenFloorsNow) — 클라에는 VERCEL_ENV가 없으니 서버가 내려 준 값과 serverNow() 판정 중 큰 쪽을 쓴다.
 */
export function towerOpenFloors(now: number | Date = Date.now(), env?: string, nodeEnv?: string): number {
  if (env === 'preview' || env === 'development' || nodeEnv === 'development') return TOWER_FLOORS;
  const t = typeof now === 'number' ? now : now.getTime();
  if (t >= TOWER_SECTION_12_OPEN_MS) return TOWER_FLOORS;
  return t >= TOWER_SECTION_11_OPEN_MS ? TOWER_FLOORS - TOWER_SECTION : TOWER_FLOORS - 2 * TOWER_SECTION;
}
/** 서버에서 '지금 열린 층' — 배포 환경(VERCEL_ENV)·NODE_ENV를 넣어 판정한다. 클라이언트 컴포넌트에는 props로 내려 준다. */
export function towerOpenFloorsNow(now: number | Date = Date.now()): number {
  return towerOpenFloors(now, process.env.VERCEL_ENV, process.env.NODE_ENV);
}
/** 하루 도전(진 판만 차감) — KST 자정 초기화. */
export const TOWER_DAILY_ATTEMPTS = 3;
/** 층별 요구 장비 수(부위당, 11층부터 층마다 매주) — 일반 층 10개, 특별층 1개. 1구간(1~10층)은 모든 장비. */
export const TOWER_POOL_PER_SLOT = 10;
export const TOWER_SPECIAL_POOL_PER_SLOT = 1;
/** 요구 장비이면서 고른 아바타를 만들 때도 쓴 장비의 배율. */
export const TOWER_AVATAR_MULT = 2;

/**
 * 전투(TOWER.md §4, 대난투 문법) — 체력 = 전투력 × TOWER_HP_MULT, 한 번 피해 = 공격자 전투력 × U(DMG_MIN, DMG_MAX).
 * 배수 8 = 비슷한 상대(요구치 1배)와 평균 9턴(최대 15턴 안팎) — 전투력 차이가 있어도 볼 만큼 싸우게(09-30 결정).
 * 피해 범위는 대난투와 같은 값이지만 탑 전용 상수 — 바꾸면 승률 곡선이 바뀌어 요구치를 다시 맞춰야 한다.
 */
export const TOWER_HP_MULT = 8;
export const TOWER_DMG_MIN = 0.5;
export const TOWER_DMG_MAX = 1.2;

/**
 * 층 요구치 — 구간 계단식(TOWER.md §3). 구간 첫 층 = 62 × 2.613^(구간−1), 구간 안 일반층은 한 층마다 ×1.07로 완만하게,
 * 특별층(10의 배수)은 바로 앞 층의 ×1.45로 가파르게. 특별층이 구간의 벽이 되고, 다음 구간 첫 층은 다시 그 위(약 ×1.05).
 * 1층 62 — 실서버 장비 분포 몬테카를로로 층 도달 분포를 맞춘 값(09-30). 대난투식 전투(TOWER_HP_MULT)는 승률 곡선이 완만해
 * 곡선 전체를 올렸고(60→64), 몬스터 급소를 넣으면서(같은 날) 몬스터가 세진 만큼 ÷1.035 낮췄다(64→62, 승률 곡선 동일 확인).
 * ⚠ 전투 변수(급소·광폭화·몬스터 특성·배수)를 바꾸면 이 값을 다시 맞춘다.
 * 100층은 앞 층 × 1.16 — 1.45면 1위도 그 주 특별층 요구 장비 운이 따라야 넘는 벽이라, 1위가 닿을 수 있게 낮췄던 값(09-29)을
 * 110층 확장 뒤에도 그대로 둔다(TOWER_REQ_EASED_FLOORS, 이미 넘은 사람의 벽을 소급해 올리지 않는다).
 * 11구간(101~110층)은 완화된 100층 값에서 다른 구간과 같은 비율로 잇는다(2026-10-13 사용자 확정): 101층 = 100층 × (2.613 ÷ (1.07^8 × 1.45)) ≈ ×1.049,
 * 그 뒤 ×1.07, 110층은 ×1.45 — 10-12판처럼 완화분이 풀려 101층이 ×1.31로 튀지 않고, 구간 안 상승이 다른 구간과 같은 2.49배가 된다.
 * 그 결과 101층 735,996 · 109층 1,264,578 · 110층 1,833,640(10-12판과 같은 맨 위 값).
 */
export const TOWER_REQ_BASE = 62;
export const TOWER_REQ_SECTION_RATIO = 2.613;
export const TOWER_REQ_FLOOR_RATIO = 1.07;
export const TOWER_REQ_SPECIAL_MULT = 1.45;
export const TOWER_REQ_TOP_MULT = 1.16;
/** ×1.16이 적용되는 층 — 확장 전 맨 위였던 100층만(110층은 ×1.45, 10-13). */
export const TOWER_REQ_EASED_FLOORS: ReadonlySet<number> = new Set([100]);
/** 구간 첫 층 ÷ 앞 구간 수문장 — 1~10구간 곡선에 내재된 비율(≈1.049). 11구간부터는 앞 구간 수문장(완화 포함) 실제 값에 이 비율을 곱해 잇는다. */
const TOWER_REQ_NEXT_SECTION_RATIO = TOWER_REQ_SECTION_RATIO / (Math.pow(TOWER_REQ_FLOOR_RATIO, TOWER_SECTION - 2) * TOWER_REQ_SPECIAL_MULT);
function towerSectionStart(sectionIndex: number): number {
  // 0~9(1~10구간) = 닫힌 식. 10부터(11구간~) = 앞 구간 수문장 실제 값 × 비율(100층 완화가 그대로 이어진다).
  if (sectionIndex < 10) return TOWER_REQ_BASE * Math.pow(TOWER_REQ_SECTION_RATIO, sectionIndex);
  return towerRequirement(sectionIndex * TOWER_SECTION) * TOWER_REQ_NEXT_SECTION_RATIO;
}
export function towerRequirement(floor: number): number {
  const f = Math.max(1, floor);
  const k = (f - 1) % TOWER_SECTION; // 구간 안 위치 0~9(9 = 특별층)
  const start = towerSectionStart(Math.floor((f - 1) / TOWER_SECTION));
  const v = k < TOWER_SECTION - 1
    ? start * Math.pow(TOWER_REQ_FLOOR_RATIO, k)
    : start * Math.pow(TOWER_REQ_FLOOR_RATIO, TOWER_SECTION - 2) * (TOWER_REQ_EASED_FLOORS.has(f) ? TOWER_REQ_TOP_MULT : TOWER_REQ_SPECIAL_MULT);
  return Math.round(v);
}
export function towerIsSpecial(floor: number): boolean {
  return floor % TOWER_SECTION === 0;
}
/** 층 → 구간 번호(1부터). 1~10층 = 1. */
export function towerSection(floor: number): number {
  return Math.floor((floor - 1) / TOWER_SECTION) + 1;
}

/** 구간별 첫 돌파 보상(TOWER.md §5) — 인덱스 = 구간 − 1. 📦는 3의 배수(부위당 ⅓). 11구간(101~110층)은 10구간의 1.4배(2026-10-12 사용자 확정), 12구간(111~120층)은 11구간의 1.4배(2026-11-09 사용자 확정, 토벌 상자 93). */
const TOWER_NORMAL_DIA = [20, 40, 60, 100, 150, 250, 420, 700, 1050, 1500, 2100, 2940] as const;
const TOWER_FIFTH_BOX = [6, 6, 12, 12, 18, 30, 42, 60, 120, 180, 270, 378] as const;
const TOWER_SPECIAL_DIA = [200, 400, 600, 1000, 1600, 2800, 4800, 8000, 12500, 30000, 42000, 58800] as const;
const TOWER_SPECIAL_BOX = [12, 12, 18, 24, 36, 60, 90, 180, 360, 720, 1080, 1512] as const;

export type TowerReward = { diamond: number; boxes: number };
/**
 * 토벌(돌파한 층 재도전) 보상 — 이긴 판마다 💎. 구간 기준값 = 그 구간 일반층 첫 돌파 💎의 10분의 1(10-01 사용자 확정)이고,
 * 구간 안에서 층마다 조금씩 오른다(`TOWER_HUNT_FLOOR_FACTORS`: 첫 층 0.8 → 9번째 층 1.2, 특별층 1.3 — 구간 평균은 기준값과 거의 같다).
 * 100층을 하루 3번 토벌하면 평균 585💎(더블 기대 포함 644) — 무료 유입(하루 약 454💎) 언저리. 110층(11구간 기준값 210, 특별층 ×1.3)은 273💎 × 3 = 819(더블 포함 약 900). 오르기와 같은 하루 도전 횟수를 쓰고 토벌은 이겨도 1회를 쓴다(TOWER.md §5.1).
 */
export const TOWER_HUNT_FLOOR_FACTORS = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.3] as const;
export function towerHuntReward(floor: number): number {
  const f = Math.max(1, floor);
  const i = Math.min(TOWER_NORMAL_DIA.length, towerSection(f)) - 1;
  const pos = ((f - 1) % TOWER_SECTION) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  return Math.round((TOWER_NORMAL_DIA[i]! / 10) * TOWER_HUNT_FLOOR_FACTORS[pos]);
}
/** 토벌 💎 범위 — 평균의 ±20%(`TOWER_HUNT_SPREAD`), 반올림. 그 안에서 고르게 굴린다(10-01 사용자 확정). */
export const TOWER_HUNT_SPREAD = 0.2;
export function towerHuntRange(floor: number): { min: number; max: number } {
  const avg = towerHuntReward(floor);
  return { min: Math.round(avg * (1 - TOWER_HUNT_SPREAD)), max: Math.round(avg * (1 + TOWER_HUNT_SPREAD)) };
}
/** 토벌 💎 더블 확률(만분율) — 굴린 💎 ×2. */
export const TOWER_HUNT_DOUBLE_BP = 1000;
/** 토벌 상자 확률(만분율)과 구간별 상자 수(3의 배수, 부위마다 3분의 1) — 구간 5번째 층 첫 돌파 📦의 약 4분의 1. */
export const TOWER_HUNT_BOX_BP = 500;
const TOWER_HUNT_BOX = [3, 3, 3, 3, 6, 9, 12, 15, 30, 45, 66, 93] as const;
export function towerHuntBox(floor: number): number {
  return TOWER_HUNT_BOX[Math.min(TOWER_HUNT_BOX.length, towerSection(Math.max(1, floor))) - 1]!;
}
/** 층의 첫 돌파 보상. 일반 층 💎, 구간 5번째 층은 💎+📦, 특별층 💎+📦. */
export function towerReward(floor: number): TowerReward {
  const i = Math.min(TOWER_NORMAL_DIA.length, towerSection(floor)) - 1;
  if (towerIsSpecial(floor)) return { diamond: TOWER_SPECIAL_DIA[i]!, boxes: TOWER_SPECIAL_BOX[i]! };
  const inSection = ((floor - 1) % TOWER_SECTION) + 1;
  return { diamond: TOWER_NORMAL_DIA[i]!, boxes: inSection === 5 ? TOWER_FIFTH_BOX[i]! : 0 };
}
