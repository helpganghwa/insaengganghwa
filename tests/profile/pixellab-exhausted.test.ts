import { describe, expect, it } from 'vitest';

import { isPixellabKeyExhausted, PIXELLAB_MIN_GENERATIONS, PIXELLAB_MIN_USD } from '@/lib/game/profile/pixellab-balance';

describe('다 쓴 Pixellab 키 판정', () => {
  it('생성 횟수·충전 잔액이 둘 다 바닥일 때만 뺀다', () => {
    expect(isPixellabKeyExhausted({ ok: true, remaining: 0, usd: 0 })).toBe(true);
    expect(isPixellabKeyExhausted({ ok: true, remaining: PIXELLAB_MIN_GENERATIONS - 1, usd: 0 })).toBe(true);
    expect(isPixellabKeyExhausted({ ok: true, remaining: PIXELLAB_MIN_GENERATIONS, usd: 0 })).toBe(false);
    expect(isPixellabKeyExhausted({ ok: true, remaining: 500, usd: 0 })).toBe(false); // 12-01 key4
    expect(isPixellabKeyExhausted({ ok: true, remaining: 0, usd: PIXELLAB_MIN_USD })).toBe(false); // 충전 잔액으로 생성 가능
  });
  it('조회 실패·값 없음은 빼지 않는다', () => {
    expect(isPixellabKeyExhausted({ ok: false, remaining: null, usd: null })).toBe(false);
    expect(isPixellabKeyExhausted({ ok: true, remaining: null, usd: 0 })).toBe(false);
  });
});
