import { describe, expect, it } from 'vitest';

import { transcendStyle } from '@/lib/game/equipment/transcend';

describe('초월 외관 등급', () => {
  it('+50까지 10단계마다 색, 구간 후반 5단계는 위성 별', () => {
    expect(transcendStyle(0)).toMatchObject({ tier: 'none', hasFrame: false, sub: null });
    expect(transcendStyle(1)).toMatchObject({ tier: 'normal', sub: 0 });
    expect(transcendStyle(6)).toMatchObject({ tier: 'normal', sub: 1 });
    expect(transcendStyle(11)).toMatchObject({ tier: 'rare', sub: 0 });
    expect(transcendStyle(41)).toMatchObject({ tier: 'mythic', labelKo: '신화', sub: 0 });
    expect(transcendStyle(50)).toMatchObject({ tier: 'mythic', sub: 1 });
  });

  it('+51부터 천공(청록) 무한 — +56부터 위성 별 고정(+61·+71에서 줄어 보이지 않게, 2026-12-01)', () => {
    expect(transcendStyle(51)).toMatchObject({ tier: 'celestial', labelKo: '천공', sub: 0, colorRgb: [45, 212, 191] });
    expect(transcendStyle(55).sub).toBe(0);
    for (const l of [56, 60, 61, 65, 71, 100, 500]) {
      expect(transcendStyle(l)).toMatchObject({ tier: 'celestial', sub: 1 });
    }
  });
});
