import { describe, expect, it } from 'vitest';

import { buildThroneBook, dayCount, mergeReigns, type RawReign } from '@/lib/game/history/throne-facts';

const T = (s: string) => new Date(s);
const R = (metric: string, userId: string, a: string, b: string | null): RawReign => ({ metric, userId, startedAt: T(a), endedAt: b ? T(b) : null });

describe('왕좌의 계보 사실 계산', () => {
  const now = T('2026-12-21T03:00:00Z');

  it('하루 미만 재위는 빼고 같은 사람은 이어 붙인다(지금 주인은 예외)', () => {
    const m = mergeReigns(
      [
        R('raid', 'a', '2026-09-01T00:00:00Z', '2026-09-05T00:00:00Z'),
        R('raid', 'b', '2026-09-05T00:00:00Z', '2026-09-05T03:00:00Z'),
        R('raid', 'a', '2026-09-05T03:00:00Z', '2026-09-10T00:00:00Z'),
        R('raid', 'c', '2026-09-10T00:00:00Z', null),
      ],
      T('2026-09-10T01:00:00Z'),
    );
    expect(m.map((r) => r.userId)).toEqual(['a', 'c']);
    expect(m[0]!.to?.toISOString()).toBe('2026-09-10T00:00:00.000Z');
    expect(m[1]!.to).toBeNull();
  });

  it('N일째는 KST 날짜 기준, 시작 당일이 1일째', () => {
    expect(dayCount(T('2026-09-16T16:00:00Z'), T('2026-09-17T14:00:00Z'))).toBe(1); // 둘 다 KST 9/17
    expect(dayCount(T('2026-09-17T01:00:00Z'), T('2026-09-18T01:00:00Z'))).toBe(2);
  });

  it('시대: 가장 많은 왕좌의 주인으로 묶고, 7일 미만 구간은 다음 구간에 붙인다', () => {
    const raw = [
      R('combat', 'a', '2026-08-24T00:00:00Z', '2026-08-27T00:00:00Z'),
      R('combat', 'b', '2026-08-27T00:00:00Z', '2026-09-24T00:00:00Z'),
      R('combat', 'a', '2026-09-24T00:00:00Z', null),
      R('max', 'b', '2026-08-24T00:00:00Z', '2026-09-24T00:00:00Z'),
      R('max', 'a', '2026-09-24T00:00:00Z', null),
      R('melee', 'a', '2026-08-24T00:00:00Z', null),
    ];
    const b = buildThroneBook(raw, now);
    expect(b.eras.map((e) => [e.leader, e.from, e.ongoing])).toEqual([
      ['b', '2026-08-24', false],
      ['a', '2026-09-24', true],
    ]);
    expect(b.king).toBe('a');
    expect(b.formerHolders.map((f) => f.userId)).toEqual(['b']);
  });
});
