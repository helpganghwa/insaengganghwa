/**
 * 길드 토벌 월드보스(오두룡 카르나스, docs/WORLD-BOSS-GUILD.md) 규칙 — 순수 모듈(서버·화면·테스트가 같이 쓴다).
 * 수치는 2026-12-01 사용자 확정(부위 1페이즈 체력·배율은 스테이징에서 조정).
 */
import { WEAK_SLOTS, type WeakSlot, parseWeak, piecePower } from './weak';

export const GUILD_PARTS = ['crown', 'ice', 'bolt', 'stone', 'wave'] as const;
export type GuildPart = (typeof GUILD_PARTS)[number];
export const GUILD_PART_LABEL: Record<GuildPart, { name: string; short: string; react: string; desc: string }> = {
  crown: { name: '왕관 머리', short: '왕관', react: '치명타', desc: '3·6·9번째 급류에서 치명타 발동' },
  ice: { name: '서리 머리', short: '서리', react: '서리 바람', desc: '강한 공격이 가능하지만 가끔 빗나감' },
  bolt: { name: '번개 머리', short: '번개', react: '번개', desc: '한 방이 가장 강하지만 성공 확률이 낮음' },
  stone: { name: '바위 머리', short: '바위', react: '단단함', desc: '성공 확률이 높지만 한 방이 약함' },
  wave: { name: '물결 머리', short: '물결', react: '밀물', desc: '칠수록 한 방이 점점 강해짐' },
};
/** 머리별 짧은 이야기(12-04 사용자) — 머리 안내 팝업. 공격 성격이 이야기에서 읽히게. 위키는 같은 내용을 ~다 문체로. */
export const GUILD_PART_LORE: Record<GuildPart, string> = {
  crown: '다섯 머리 중 맏이예요. 금관을 쓰고 다른 머리들을 이끌어요.',
  ice: '입김이 닿는 곳마다 물안개가 얼어요. 얼음 비늘에 공격이 자주 미끄러지지만, 제대로 맞으면 크게 들어가요.',
  bolt: '머리 위로 늘 먹구름을 몰고 다녀요. 빈틈이 잘 안 보이지만, 한 번 맞으면 크게 흔들려요.',
  stone: '온몸에 바위가 붙어 있는 머리예요. 공격은 잘 들어가지만 단단해서 피해가 적어요.',
  wave: '가장 어린 머리예요. 맞을수록 화가 나서 물살이 거세지고, 그만큼 빈틈도 커져요.',
};
export function isGuildPart(v: unknown): v is GuildPart {
  return typeof v === 'string' && (GUILD_PARTS as readonly string[]).includes(v);
}

/** 공격 1번 = 공격 5타(한 타씩, 바로 확정) + 급류 추가 공격 최대 10타(한 타씩 '한 번 더'·'멈추기'). */
export const GUILD_BASE_HITS = 5;
export const GUILD_EXTRA_MAX = 10;
export const GUILD_SPREAD: readonly [number, number] = [0.8, 1.2];
export const GUILD_CRIT_CHANCE = 0.1;
export const GUILD_CRIT_MULT = 1.5;
/** 하루(KST) 공격 1번 — 추가 구매 없음. */
/** 보스 하나에 공격 기회(12-04 사용자: 날짜마다 1번 → 보스마다 2번, 날짜 무관). */
export const GUILD_RUNS_PER_BOSS = 2;
/** 물안개 — 마감 이 시간 전부터 다른 길드와 우리 길드 순위를 가린다(화면·위키가 같은 값). */
export const GUILD_FOG_MS = 3 * 60 * 60 * 1000;

/** r = 반응 이름표: 'miss'(서리 빗나감) · 'pulse'(왕관 맥동) · null. */
export type GuildHit = { d: number; c: boolean; r: 'miss' | 'pulse' | null };
/** 급류 한 타 — 반격이면 x(쌓인 급류 피해를 잃고 공격이 끝난다). */
export type GuildExtraHit = GuildHit | { x: true; l?: number };
/** 공격이 끝난 까닭 — 멈춤·10타 채움·반격·자정 확정·보스 정산 때 확정. */
export type GuildRunEnd = 'stop' | 'max' | 'counter' | 'midnight' | 'settle';
export function isCounter(h: GuildExtraHit): h is { x: true; l?: number } {
  return 'x' in h;
}

/**
 * 급류 n번째(0부터) 성공 확률·한 방 배율·빗나감 — 2026-12-03 사용자 확정.
 * 최선으로 치면 다섯 머리 모두 급류 기대값 ≈ 전투력 × 5.25(공격 5타와 같다) → 한 번 공격 평균 = 예전 10타와 같다.
 */
const BASE_P = [0.97, 0.94, 0.9, 0.85, 0.79, 0.72, 0.64, 0.55, 0.45, 0.35] as const;
export const GUILD_EXTRA: Record<GuildPart, { p: readonly number[]; mult: (i: number) => number; miss: number }> = {
  crown: { p: BASE_P, mult: (i) => (i % 3 === 2 ? 3.43 : 1.25), miss: 0 },
  ice: { p: BASE_P, mult: () => 2.33, miss: 0.25 },
  bolt: { p: BASE_P.map((x) => Math.round((x - 0.1) * 100) / 100), mult: () => 2.85, miss: 0 },
  stone: { p: BASE_P.map((x) => Math.min(0.99, Math.round((x + 0.03) * 100) / 100)), mult: () => 1.55, miss: 0 },
  wave: { p: BASE_P, mult: (i) => Math.round((1.09 + 0.364 * i) * 1000) / 1000, miss: 0 },
};

function dmg(power: number, mult: number, rand: () => number, r: GuildHit['r']): GuildHit {
  const s = GUILD_SPREAD[0] + (GUILD_SPREAD[1] - GUILD_SPREAD[0]) * rand();
  const base = power * mult * s;
  const crit = base > 0 && rand() < GUILD_CRIT_CHANCE;
  return { d: Math.round(base * (crit ? GUILD_CRIT_MULT : 1)), c: crit, r };
}

/** 공격 5타 중 한 타 — 부위와 무관하게 ×1(폭 ×0.8~1.2, 치명 10% ×1.5). rand = [0,1) 균등(서버는 crypto 기반). */
export function rollGuildBaseHit(power: number, rand: () => number): GuildHit {
  return dmg(power, 1, rand, null);
}

/** 급류 i번째(0부터) 한 타 — 먼저 성공 판정(실패 = 반격), 그다음 서리 빗나감, 그다음 피해. */
export function rollGuildExtraHit(power: number, part: GuildPart, i: number, rand: () => number): GuildExtraHit {
  const e = GUILD_EXTRA[part];
  if (i < 0 || i >= GUILD_EXTRA_MAX) throw new Error('extra index out of range');
  if (rand() >= e.p[i]!) return { x: true };
  if (e.miss > 0 && rand() < e.miss) return { d: 0, c: false, r: 'miss' };
  return dmg(power, e.mult(i), rand, part === 'crown' && i % 3 === 2 ? 'pulse' : null);
}

export function guildHitsScore(hits: readonly GuildExtraHit[]): number {
  return hits.reduce((a, h) => a + (isCounter(h) ? 0 : h.d), 0);
}

// ── 부위 페이즈 ──────────────────────────────────────────────────────────────
/** 머리 1페이즈 체력 — 12-04 머리별 추천 장비(+100%)로 늘어나는 피해만큼 1.5배(300만 → 450만, 보상 총량 유지). */
export const GUILD_PART_BASE_HP = 4_500_000;
export const GUILD_PART_GROWTH = 1.1;
/** 부위 크기 배율 — 페이즈 하나에 ×1.127(체력 ×1.1보다 빠르게, 몰아치기 유도, 12-01). */
export const GUILD_PART_VALUE_GROWTH = 1.127;
export function guildPartHp(phase: number): number {
  return Math.round(GUILD_PART_BASE_HP * GUILD_PART_GROWTH ** (phase - 1));
}
/** 누적 피해 → 넘긴 페이즈(stage), 지금 페이즈에 들어간 양(into), 지금 페이즈 체력(need). 화면의 '현재 페이즈'는 stage + 1. */
export function guildPartPhase(total: number): { stage: number; into: number; need: number } {
  let rest = Math.max(0, Math.floor(total));
  let stage = 0;
  while (stage < 10_000) {
    const need = guildPartHp(stage + 1);
    if (rest < need) return { stage, into: rest, need };
    rest -= need;
    stage++;
  }
  return { stage, into: 0, need: guildPartHp(stage + 1) };
}
/** 부위 크기 = 1.127^(페이즈, 소수 포함). 피해 0이면 0. */
export function guildPartValue(total: number): number {
  if (total <= 0) return 0;
  const p = guildPartPhase(total);
  return GUILD_PART_VALUE_GROWTH ** (p.stage + p.into / p.need);
}

// ── 순위 ────────────────────────────────────────────────────────────────────
/** 머리 순위 점수 — 10위까지 완만하게(12-04 사용자: 1~5등 → 1~10등, 5% 하한 삭제). */
export const GUILD_RANK_WEIGHTS: readonly number[] = [1, 0.6, 0.4, 0.3, 0.22, 0.16, 0.12, 0.09, 0.06, 0.04];

/** 한 부위의 길드 기록. at = 마지막으로 피해를 넣은 시각(ms) — 동점이면 먼저 도달한 길드가 위. */
export type GuildPartRow = { guildId: string; damage: number; at: number };
export type GuildPartStanding = { guildId: string; damage: number; rank: number | null };

/** 한 부위의 순위 — 피해가 있으면 순위에 들고, 10위 밖은 rank null. 순서는 피해 내림차순. */
export function rankPart(rows: readonly GuildPartRow[]): GuildPartStanding[] {
  const total = rows.reduce((a, r) => a + r.damage, 0);
  const sorted = [...rows].filter((r) => r.damage > 0).sort((a, b) => b.damage - a.damage || a.at - b.at || (a.guildId < b.guildId ? -1 : 1));
  let rank = 0;
  return sorted.map((r) => {
    const ok = total > 0 && rank < GUILD_RANK_WEIGHTS.length;
    if (ok) rank++;
    return { guildId: r.guildId, damage: r.damage, rank: ok ? rank : null };
  });
}

/** 길드별 순위 점수 합 = Σ 부위(순위 가중 × 부위 크기). */
export function guildScores(parts: Partial<Record<GuildPart, readonly GuildPartRow[]>>): Map<string, number> {
  const out = new Map<string, number>();
  for (const part of GUILD_PARTS) {
    const rows = parts[part] ?? [];
    const value = guildPartValue(rows.reduce((a, r) => a + r.damage, 0));
    for (const s of rankPart(rows)) {
      if (s.rank == null) continue;
      out.set(s.guildId, (out.get(s.guildId) ?? 0) + GUILD_RANK_WEIGHTS[s.rank - 1]! * value);
    }
  }
  return out;
}

// ── 보상 ────────────────────────────────────────────────────────────────────
export const GUILD_POOL_PER_PHASE = { diamond: 1_500, boxes: 150 } as const;

/** 서버 페이즈 1페이즈 체력 — 12-04 추천 장비 보너스만큼 1.5배(1,000만 → 1,500만), 페이즈마다 ×1.1. */
export const GUILD_SERVER_PHASE_BASE_HP = 15_000_000;
export const GUILD_SERVER_PHASE_GROWTH = 1.1;
export function guildServerPhaseFor(totalDamage: number): { stage: number; into: number; need: number } {
  let rest = Math.max(0, Math.floor(totalDamage));
  let stage = 0;
  const hp = (n: number) => Math.round(GUILD_SERVER_PHASE_BASE_HP * GUILD_SERVER_PHASE_GROWTH ** (n - 1));
  while (stage < 10_000) {
    const need = hp(stage + 1);
    if (rest < need) return { stage, into: rest, need };
    rest -= need;
    stage++;
  }
  return { stage, into: 0, need: hp(stage + 1) };
}
/** 서버 페이즈 = 모든 머리 피해 합으로 센 정수 페이즈(보상 총량의 배수). */
export function guildServerPhase(totalDamage: number): number {
  return guildServerPhaseFor(totalDamage).stage;
}

// ── 머리별 추천 장비(12-04 사용자) ────────────────────────────────────────────
/** 머리마다 부위별 추천 장비 수(나타날 때 뽑아 보스 행 weak 칼럼에 머리 순서대로 5묶음). */
export const GUILD_REC_PER_SLOT = 5;
/** 그 머리 추천 장비를 장착한 부위 보너스(+100%) — 아바타 보너스(+50%)와 합산, 불사조 약점과 같은 식(piecePower). */
export const GUILD_REC_BONUS = 1.0;
export type GuildRecSet = Record<WeakSlot, readonly string[]>;
/** 보스 행 weak(jsonb) → 그 머리 추천 장비. 옛 행(추천 장비 없음)은 빈 묶음. */
export function guildRecOf(weak: unknown, part: GuildPart): GuildRecSet {
  const set = parseWeak(weak)[GUILD_PARTS.indexOf(part)];
  return set ?? { weapon: [], armor: [], accessory: [] };
}
export function guildRecHas(rec: GuildRecSet, slot: string, code: string): boolean {
  return (WEAK_SLOTS as readonly string[]).includes(slot) && rec[slot as WeakSlot].includes(code);
}
/** 부위 하나의 카르나스 전투력 — 서버(공격 첫 타)·화면(공격 준비)이 같은 식. */
export function guildPiecePower(cp: number, avatarMatch: boolean, hasAvatar: boolean, rec: boolean): number {
  return piecePower(cp, avatarMatch, hasAvatar, rec, GUILD_REC_BONUS);
}
export function guildPool(serverPhase: number): { diamond: number; boxes: number } {
  return { diamond: serverPhase * GUILD_POOL_PER_PHASE.diamond, boxes: serverPhase * GUILD_POOL_PER_PHASE.boxes };
}

export type GuildShare = { guildId: string; score: number; share: number; diamond: number; boxes: number };
/** 길드 몫 — 점수 비율, 💎 내림, 📦 3의 배수 내림. 점수 0인 길드는 빠진다. 순서는 점수 내림차순. */
export function guildShares(scores: ReadonlyMap<string, number>, pool: { diamond: number; boxes: number }): GuildShare[] {
  const sum = [...scores.values()].reduce((a, b) => a + b, 0);
  if (sum <= 0) return [];
  return [...scores.entries()]
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([guildId, score]) => {
      const share = score / sum;
      return { guildId, score, share, diamond: Math.floor(pool.diamond * share), boxes: Math.floor((pool.boxes * share) / 3) * 3 };
    });
}
