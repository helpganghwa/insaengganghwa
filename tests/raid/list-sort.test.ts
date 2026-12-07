import { describe, expect, it } from 'vitest';

import { DEFAULT_RAID_LIST_SORT, RAID_LIST_SORTS, isRaidListSort, sortRaidList } from '@/lib/game/raid/list-sort';

// 레이드 '참여 가능한 레이드' 정렬(12-07, 소서 11-29 요청 · 사용자 확정)
type R = { id: string; bossName: string; tier: 'easy' | 'normal' | 'hard'; openedAtIso: string; expireAtIso: string };
const at = (min: number) => new Date(Date.UTC(2026, 11, 7, 12, 0) + min * 60000).toISOString();
// 배열 순서 = page.tsx가 만든 '참여 방식순'(초대 → 바로 참여 → 승인 필요)
const LIST: R[] = [
  { id: 'invite-taerak', bossName: '타락천사', tier: 'normal', openedAtIso: at(-200), expireAtIso: at(160) },
  { id: 'friend-griffin', bossName: '그리핀', tier: 'hard', openedAtIso: at(-300), expireAtIso: at(6) },
  { id: 'guild-dragon-hard', bossName: '드래곤', tier: 'hard', openedAtIso: at(-40), expireAtIso: at(20) },
  { id: 'friend-dragon-easy', bossName: '드래곤', tier: 'easy', openedAtIso: at(-60), expireAtIso: at(300) },
  { id: 'friend-slime', bossName: '슬라임킹', tier: 'easy', openedAtIso: at(-5), expireAtIso: at(355) },
];
const ids = (sort: Parameters<typeof sortRaidList>[1]) => sortRaidList(LIST, sort, (r) => r).map((r) => r.id);

describe('레이드 목록 정렬', () => {
  it('선택지는 최근 소환순·마감 임박순·이름순·참여 방식순, 기본은 최근 소환순', () => {
    expect(RAID_LIST_SORTS.map(([, l]) => l)).toEqual(['최근 소환순', '마감 임박순', '이름순', '참여 방식순']);
    expect(DEFAULT_RAID_LIST_SORT).toBe('recent');
    expect(isRaidListSort('deadline')).toBe(true);
    expect(isRaidListSort('legacy')).toBe(false);
    expect(isRaidListSort(undefined)).toBe(false);
  });

  it('최근 소환순 — 방금 열린 레이드부터, 받은 초대도 고정하지 않는다', () => {
    expect(ids('recent')).toEqual(['friend-slime', 'guild-dragon-hard', 'friend-dragon-easy', 'invite-taerak', 'friend-griffin']);
  });

  it('마감 임박순 — 남은 시간이 짧은 레이드부터', () => {
    expect(ids('deadline')).toEqual(['friend-griffin', 'guild-dragon-hard', 'invite-taerak', 'friend-dragon-easy', 'friend-slime']);
  });

  it('이름순 — 보스 이름 가나다순, 같은 보스는 쉬움부터', () => {
    expect(ids('name')).toEqual(['friend-griffin', 'friend-dragon-easy', 'guild-dragon-hard', 'friend-slime', 'invite-taerak']);
  });

  it('참여 방식순 — 정렬 전 순서 그대로, 원본 배열은 건드리지 않는다', () => {
    const before = LIST.map((r) => r.id);
    expect(ids('via')).toEqual(before);
    ids('recent');
    expect(LIST.map((r) => r.id)).toEqual(before);
  });
});
