import { describe, expect, it } from 'vitest';

import { BOARD_CARDS, BOARD_GIFTS } from '@/lib/game/christmas/board-config';
import { CHRISTMAS_CLAIM_END_MS } from '@/lib/game/christmas/config';
import { buildProbabilityPayloadCore } from '@/lib/game/probability-payload';

// 게임산업법 §33 — 성탄 보드 공시 전문이 코드 상수와 1:1이고, 교환 마감 뒤에는 빠지는지.
describe('성탄 보드 확률 공시', () => {
  it('교환 마감 전에는 주사위·카드·선물이 상수 그대로 들어간다', () => {
    const p = buildProbabilityPayloadCore([], CHRISTMAS_CLAIM_END_MS - 1) as { christmasBoard?: { dieFaces: number; cards: { weight: number }[]; gifts: unknown[] } };
    expect(p.christmasBoard?.dieFaces).toBe(6);
    expect(p.christmasBoard?.cards.map((c) => c.weight)).toEqual(BOARD_CARDS.map((c) => c.weight));
    expect(p.christmasBoard?.cards.reduce((a, c) => a + c.weight, 0)).toBe(100);
    expect(p.christmasBoard?.gifts).toHaveLength(BOARD_GIFTS.length);
  });
  it('교환 마감 뒤에는 빠진다', () => {
    expect('christmasBoard' in buildProbabilityPayloadCore([], CHRISTMAS_CLAIM_END_MS)).toBe(false);
  });
  it('추첨 단위 3,000,000이 카드 가중치 합과 선물 수로 나누어떨어진다', () => {
    expect(3_000_000 % BOARD_CARDS.reduce((a, c) => a + c.weight, 0)).toBe(0);
    expect(3_000_000 % BOARD_GIFTS.length).toBe(0);
  });
});
