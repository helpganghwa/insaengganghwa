import { describe, expect, it } from 'vitest';

import { pickWornDesc } from '@/lib/game/profile/compose-v3';

// 산타 모자 수염(2026-12-21) — 장비 그림엔 없는 요소를 아바타 생성 때 확률로 더한다.
describe('pickWornDesc', () => {
  const hat = { wornDesc: 'hat', art: 'art', wornDescChance: { rate: 1 / 3, desc: 'hat+beard' } };

  it('roll이 rate 미만이면 가끔 붙는 묘사를 쓴다', () => {
    expect(pickWornDesc(hat, false, 0)).toBe('hat+beard');
    expect(pickWornDesc(hat, true, 0.33)).toBe('hat+beard');
  });

  it('rate 이상이면 기본 묘사를 쓴다', () => {
    expect(pickWornDesc(hat, false, 1 / 3)).toBe('hat');
    expect(pickWornDesc(hat, true, 0.99)).toBe('hat');
  });

  it('가끔 붙는 묘사가 없으면 남성 정본 → wornDesc → art 순', () => {
    expect(pickWornDesc({ wornDesc: 'dress', wornDescMale: 'suit', art: 'a' }, true, 0)).toBe('suit');
    expect(pickWornDesc({ wornDesc: 'dress', wornDescMale: 'suit', art: 'a' }, false, 0)).toBe('dress');
    expect(pickWornDesc({ art: 'a' }, true, 0)).toBe('a');
  });
});
