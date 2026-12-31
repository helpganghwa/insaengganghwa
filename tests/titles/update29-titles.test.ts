import { describe, expect, it } from 'vitest';

import { nextMilestone, patronMailBody, patronMailTitle, reachedMilestones } from '@/lib/game/patron/milestones';
import { TITLE_BY_CODE } from '@/lib/game/titles/defs';
import { TITLE_SECRET_BY_CODE } from '@/lib/game/titles/defs.server';
import { RULES, SKIPPABLE_QUERIES } from '@/lib/game/titles/judge';

// 소규모 업데이트 29(2026-12-31) — 소서 #726 대난투 100회 우승 · 지인 #694·#720 후원 2,000만.
const m = (x: Record<string, number>) => x;

describe('무신 — 대난투 우승 100회', () => {
  it('정의·판정·조건 문구', () => {
    expect(TITLE_BY_CODE.get('melee_100_win')).toMatchObject({ label: '무신', kind: 'permanent', cat: '대난투', hidden: false });
    expect(TITLE_SECRET_BY_CODE.get('melee_100_win')?.cond).toBe('대난투 우승 100회');
    expect(RULES.melee_100_win!(m({ m_wins: 99 }))).toBe(false);
    expect(RULES.melee_100_win!(m({ m_wins: 100 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.melee?.feeds).toContain('melee_100_win');
  });
});

describe('불멸의 화로 — 누적 결제 2,000만', () => {
  it('정의·판정·조건 문구', () => {
    expect(TITLE_BY_CODE.get('pay_2000')).toMatchObject({ label: '불멸의 화로', kind: 'permanent', cat: '후원', hidden: false });
    expect(TITLE_SECRET_BY_CODE.get('pay_2000')?.cond).toBe('누적 결제 2,000만원');
    expect(RULES.pay_2000!(m({ pay_sum: 19_999_999 }))).toBe(false);
    expect(RULES.pay_2000!(m({ pay_sum: 20_000_000 }))).toBe(true);
    expect(SKIPPABLE_QUERIES.money?.feeds).toContain('pay_2000');
  });

  it('보상은 그대로(50만마다 💎10,000·📦300), 2,000만 구간 우편에만 칭호가 붙는다', () => {
    const at = reachedMilestones(20_000_000).find((x) => x.krw === 20_000_000)!;
    expect(at).toMatchObject({ diamond: 10_000, boxes: 300, titleCode: 'pay_2000', titleLabel: '불멸의 화로' });
    expect(nextMilestone(19_600_000)).toMatchObject({ krw: 20_000_000, titleCode: 'pay_2000' });
    expect(patronMailTitle(at)).toBe('후원 감사 보급 — 누적 2,000만 · 불멸의 화로');
    expect(patronMailBody(at)).toContain('불멸의 화로 칭호를 전합니다.');
    // 그 밖의 생성 구간엔 칭호가 없다.
    expect(reachedMilestones(20_500_000).filter((x) => x.krw > 10_000_000 && x.titleCode).map((x) => x.krw)).toEqual([20_000_000]);
  });
});
