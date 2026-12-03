import { describe, expect, it } from 'vitest';

import {
  GUILD_PARTS,
  GUILD_PART_BASE_HP,
  guildPartPhase,
  guildPartValue,
  guildPool,
  GUILD_EXTRA,
  GUILD_EXTRA_MAX,
  guildHitsScore,
  isCounter,
  guildScores,
  guildServerPhase,
  guildShares,
  rankPart,
  rollGuildBaseHit,
  rollGuildExtraHit,
} from '@/lib/game/world-boss/guild';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** k번째에서 멈추는 정해진 방식의 기대값(전투력 1 기준) — 반격이면 급류분을 모두 잃는다. */
function fixedStopEv(part: (typeof GUILD_PARTS)[number], k: number) {
  const e = GUILD_EXTRA[part];
  let alive = 1;
  let sum = 0;
  for (let i = 0; i < k; i++) {
    alive *= e.p[i]!;
    sum += (1 - e.miss) * e.mult(i) * 1.05;
  }
  return alive * sum;
}

describe('길드 쟁탈 보스 — 공격 5타 + 급류', () => {
  it('공격 한 타 평균 = 전투력 × 1.05(±2%)', () => {
    const rand = seeded(7);
    let sum = 0;
    const N = 40_000;
    for (let i = 0; i < N; i++) sum += rollGuildBaseHit(1000, rand).d;
    expect(sum / N / 1050).toBeGreaterThan(0.98);
    expect(sum / N / 1050).toBeLessThan(1.02);
  });
  it('머리마다 "n타에서 멈추기" 최고 기대값이 공격 5타(5.25)에 가깝고 넘지 않는다', () => {
    for (const part of GUILD_PARTS) {
      const best = Math.max(...Array.from({ length: GUILD_EXTRA_MAX }, (_, k) => fixedStopEv(part, k + 1)));
      expect(best, part).toBeGreaterThan(4.3);
      expect(best, part).toBeLessThan(5.3);
    }
  });
  it('끝까지 밀어붙이면 크게 손해(최고의 15% 미만)', () => {
    for (const part of GUILD_PARTS) {
      const best = Math.max(...Array.from({ length: GUILD_EXTRA_MAX }, (_, k) => fixedStopEv(part, k + 1)));
      expect(fixedStopEv(part, GUILD_EXTRA_MAX) / best, part).toBeLessThan(0.15);
    }
  });
  it('실제 굴림이 식과 맞는다(3타에서 멈추기, ±3%)', () => {
    for (const part of GUILD_PARTS) {
      const rand = seeded(11);
      let sum = 0;
      const N = 60_000;
      for (let n = 0; n < N; n++) {
        const hits = [];
        for (let i = 0; i < 3; i++) {
          const h = rollGuildExtraHit(1000, part, i, rand);
          hits.push(h);
          if (isCounter(h)) break;
        }
        sum += hits.some(isCounter) ? 0 : guildHitsScore(hits);
      }
      expect(sum / N / (1000 * fixedStopEv(part, 3)), part).toBeGreaterThan(0.97);
      expect(sum / N / (1000 * fixedStopEv(part, 3)), part).toBeLessThan(1.03);
    }
  });
  it('왕관은 3·6·9번째가 맥동, 서리 빗나감은 피해 0·치명 없음', () => {
    const always = () => 0; // 성공 판정 통과·빗나감 판정 통과(서리)·폭 최소·치명
    for (const i of [2, 5, 8]) expect(rollGuildExtraHit(1000, 'crown', i, () => 0.3)).toMatchObject({ r: 'pulse' });
    expect(rollGuildExtraHit(1000, 'crown', 3, () => 0.3)).toMatchObject({ r: null });
    expect(rollGuildExtraHit(1000, 'ice', 0, always)).toEqual({ d: 0, c: false, r: 'miss' });
    expect(rollGuildExtraHit(1000, 'stone', 9, () => 0.999)).toEqual({ x: true });
  });
  it('전투력 0이면 피해 0', () => {
    expect(rollGuildBaseHit(0, seeded(3)).d).toBe(0);
  });
});

describe('부위 페이즈·크기', () => {
  it('1페이즈 체력을 넘기면 1페이즈 통과', () => {
    expect(guildPartPhase(GUILD_PART_BASE_HP - 1).stage).toBe(0);
    expect(guildPartPhase(GUILD_PART_BASE_HP).stage).toBe(1);
  });
  it('크기는 체력보다 빨리 커진다(피해 2배 → 크기 2배 초과)', () => {
    const a = guildPartValue(100_000_000);
    const b = guildPartValue(200_000_000);
    expect(b / a).toBeGreaterThan(2);
    expect(guildPartValue(0)).toBe(0);
  });
});

describe('부위 순위', () => {
  it('5% 미만은 순위 밖, 5등까지만', () => {
    const rows = [
      { guildId: 'A', damage: 600, at: 1 },
      { guildId: 'B', damage: 200, at: 1 },
      { guildId: 'C', damage: 100, at: 1 },
      { guildId: 'D', damage: 60, at: 1 },
      { guildId: 'E', damage: 30, at: 1 }, // 3% → 순위 밖
      { guildId: 'F', damage: 10, at: 1 },
    ];
    const r = rankPart(rows);
    expect(r.map((x) => [x.guildId, x.rank])).toEqual([
      ['A', 1],
      ['B', 2],
      ['C', 3],
      ['D', 4],
      ['E', null],
      ['F', null],
    ]);
  });
  it('동점이면 먼저 도달한 길드가 위', () => {
    const r = rankPart([
      { guildId: 'late', damage: 500, at: 20 },
      { guildId: 'early', damage: 500, at: 10 },
    ]);
    expect(r[0]!.guildId).toBe('early');
  });
});

describe('보상', () => {
  it('서버 페이즈 × 💎1,500 📦150', () => {
    expect(guildPool(23)).toEqual({ diamond: 34_500, boxes: 3_450 });
    expect(guildServerPhase(0)).toBe(0);
    expect(guildServerPhase(10_000_000)).toBe(1);
  });
  it('점수 비율로 나누고 📦는 3의 배수, 합은 총량을 넘지 않는다', () => {
    const scores = guildScores({
      crown: [
        { guildId: 'W', damage: 500_000_000, at: 1 },
        { guildId: 'R', damage: 80_000_000, at: 2 },
      ],
      ice: [{ guildId: 'P', damage: 90_000_000, at: 1 }],
      stone: [
        { guildId: 'W', damage: 60_000_000, at: 1 },
        { guildId: 'T', damage: 18_000_000, at: 2 },
      ],
    });
    const pool = guildPool(23);
    const shares = guildShares(scores, pool);
    expect(shares[0]!.guildId).toBe('W');
    expect(shares.every((s) => s.boxes % 3 === 0)).toBe(true);
    expect(shares.reduce((a, s) => a + s.diamond, 0)).toBeLessThanOrEqual(pool.diamond);
    expect(shares.reduce((a, s) => a + s.boxes, 0)).toBeLessThanOrEqual(pool.boxes);
    expect(shares.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 9);
  });
  it('점수가 없으면 몫도 없다', () => {
    expect(guildShares(new Map(), guildPool(10))).toEqual([]);
  });
});
