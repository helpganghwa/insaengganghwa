/**
 * 길드 쟁탈 월드보스(오두룡 카르나스, docs/WORLD-BOSS-GUILD.md) 규칙 — 순수 모듈(서버·화면·테스트가 같이 쓴다).
 * 수치는 2026-12-01 사용자 확정(부위 1페이즈 체력·배율은 스테이징에서 조정).
 */
import { soloPhaseFor } from './solo';

export const GUILD_PARTS = ['crown', 'ice', 'bolt', 'stone', 'wave'] as const;
export type GuildPart = (typeof GUILD_PARTS)[number];
export const GUILD_PART_LABEL: Record<GuildPart, { name: string; short: string; react: string; desc: string }> = {
  crown: { name: '왕관 머리', short: '왕관', react: '맥동', desc: '세 번째 타격마다 크게 들어가요' },
  ice: { name: '서리 머리', short: '서리', react: '서리 바람', desc: '가끔 빗나가지만 맞으면 더 세요' },
  bolt: { name: '번개 머리', short: '번개', react: '번개', desc: '피해가 크게 오르내려요' },
  stone: { name: '바위 머리', short: '바위', react: '단단함', desc: '피해가 고르게 들어가요' },
  wave: { name: '물결 머리', short: '물결', react: '밀물', desc: '칠수록 점점 세져요' },
};
export function isGuildPart(v: unknown): v is GuildPart {
  return typeof v === 'string' && (GUILD_PARTS as readonly string[]).includes(v);
}

export const GUILD_HITS_PER_RUN = 10;
export const GUILD_SPREAD: readonly [number, number] = [0.8, 1.2];
export const GUILD_CRIT_CHANCE = 0.1;
export const GUILD_CRIT_MULT = 1.5;
/** 하루(KST) 공격 1번 — 추가 구매 없음. */
export const GUILD_RUNS_PER_DAY = 1;

/** r = 반응 이름표: 'miss'(서리 빗나감) · 'pulse'(왕관 맥동·번개 강타) · null. */
export type GuildHit = { d: number; c: boolean; r: 'miss' | 'pulse' | null };

/** 10타를 굴린다. rand = [0,1) 균등(서버는 crypto 기반). 다섯 부위 모두 1판 기대값이 같다(전투력 × 10 × 1.05). */
export function rollGuildRun(power: number, part: GuildPart, rand: () => number): GuildHit[] {
  const hits: GuildHit[] = [];
  for (let i = 0; i < GUILD_HITS_PER_RUN; i++) {
    let mult = 1;
    let spread: readonly [number, number] = GUILD_SPREAD;
    let r: GuildHit['r'] = null;
    if (part === 'crown') {
      const pulse = i % 3 === 2 && i < 9; // 3·6·9번째
      mult = pulse ? 1.7 : 0.7;
      if (pulse) r = 'pulse';
    } else if (part === 'ice') {
      if (rand() < 0.2) {
        hits.push({ d: 0, c: false, r: 'miss' });
        continue;
      }
      mult = 1.25;
    } else if (part === 'bolt') {
      spread = [0.5, 1.5];
    } else if (part === 'stone') {
      spread = [0.9, 1.1];
    } else if (part === 'wave') {
      mult = 0.775 + 0.05 * i;
    }
    const s = spread[0] + (spread[1] - spread[0]) * rand();
    if (part === 'bolt' && s >= 1.3) r = 'pulse';
    const base = power * mult * s;
    const crit = base > 0 && rand() < GUILD_CRIT_CHANCE;
    hits.push({ d: Math.round(base * (crit ? GUILD_CRIT_MULT : 1)), c: crit, r });
  }
  return hits;
}
export function guildRunScore(hits: readonly GuildHit[]): number {
  return hits.reduce((a, h) => a + h.d, 0);
}

// ── 부위 페이즈 ──────────────────────────────────────────────────────────────
export const GUILD_PART_BASE_HP = 3_000_000;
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
export const GUILD_RANK_WEIGHTS: readonly number[] = [1, 0.4, 0.2, 0.1, 0.05];
/** 부위 순위에 들려면 그 부위 피해의 5% 이상. */
export const GUILD_RANK_MIN_SHARE = 0.05;

/** 한 부위의 길드 기록. at = 마지막으로 피해를 넣은 시각(ms) — 동점이면 먼저 도달한 길드가 위. */
export type GuildPartRow = { guildId: string; damage: number; at: number };
export type GuildPartStanding = { guildId: string; damage: number; rank: number | null };

/** 한 부위의 순위 — 5% 미만은 rank null(순위 밖). 순서는 피해 내림차순. */
export function rankPart(rows: readonly GuildPartRow[]): GuildPartStanding[] {
  const total = rows.reduce((a, r) => a + r.damage, 0);
  const sorted = [...rows].filter((r) => r.damage > 0).sort((a, b) => b.damage - a.damage || a.at - b.at || (a.guildId < b.guildId ? -1 : 1));
  let rank = 0;
  return sorted.map((r) => {
    const ok = total > 0 && r.damage >= total * GUILD_RANK_MIN_SHARE && rank < GUILD_RANK_WEIGHTS.length;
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

/** 서버 페이즈 = 모든 부위 피해 합을 여왕과 같은 막대(1,000만 × 1.1)로 센 정수 페이즈. */
export function guildServerPhase(totalDamage: number): number {
  return soloPhaseFor(totalDamage).stage;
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
