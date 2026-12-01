import { describe, expect, it } from 'vitest';

import {
  GUILD_PARTS,
  GUILD_PART_BASE_HP,
  guildPartPhase,
  guildPartValue,
  guildPool,
  guildRunScore,
  guildScores,
  guildServerPhase,
  guildShares,
  rankPart,
  rollGuildRun,
} from '@/lib/game/world-boss/guild';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('길드 쟁탈 보스 — 10타', () => {
  it('다섯 부위 모두 1판 기대값이 같다(전투력 × 10 × 1.05, ±2%)', () => {
    for (const part of GUILD_PARTS) {
      const rand = seeded(7);
      let sum = 0;
      const N = 20_000;
      for (let i = 0; i < N; i++) sum += guildRunScore(rollGuildRun(1000, part, rand));
      expect(sum / N / (1000 * 10 * 1.05)).toBeGreaterThan(0.98);
      expect(sum / N / (1000 * 10 * 1.05)).toBeLessThan(1.02);
    }
  });
  it('왕관은 3·6·9번째가 맥동, 서리는 빗나감에 치명이 없다', () => {
    const hits = rollGuildRun(1000, 'crown', seeded(1));
    expect(hits).toHaveLength(10);
    expect(hits.map((h, i) => (h.r === 'pulse' ? i : -1)).filter((i) => i >= 0)).toEqual([2, 5, 8]);
    const ice = Array.from({ length: 200 }, (_, k) => rollGuildRun(1000, 'ice', seeded(k))).flat();
    const miss = ice.filter((h) => h.r === 'miss');
    expect(miss.length).toBeGreaterThan(0);
    expect(miss.every((h) => h.d === 0 && !h.c)).toBe(true);
  });
  it('바위는 폭이 좁고 번개는 넓다', () => {
    const range = (part: 'stone' | 'bolt') => {
      const ds = Array.from({ length: 300 }, (_, k) => rollGuildRun(1000, part, seeded(k)))
        .flat()
        .filter((h) => !h.c)
        .map((h) => h.d);
      return [Math.min(...ds), Math.max(...ds)];
    };
    const [smin, smax] = range('stone');
    expect(smin).toBeGreaterThanOrEqual(900);
    expect(smax).toBeLessThanOrEqual(1100);
    const [bmin, bmax] = range('bolt');
    expect(bmin).toBeLessThan(600);
    expect(bmax).toBeGreaterThan(1400);
  });
  it('전투력 0이면 피해 0', () => {
    expect(guildRunScore(rollGuildRun(0, 'bolt', seeded(3)))).toBe(0);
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
