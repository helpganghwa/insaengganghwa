/**
 * 레이드 화면 '참여 가능한 레이드' 정렬(2026-12-07, 소서 11-29 요청 · 사용자 확정: 선택 상자 A안, 기본 최근 소환순, 초대 고정 없음).
 * 서버(page.tsx 쿠키 읽기)와 클라(RaidSlots)가 함께 쓰는 순수 모듈.
 * - recent: 최근 소환순(기본) · deadline: 마감 임박순 · name: 보스 이름 가나다순(같은 보스는 쉬움→어려움)
 * - via: 참여 방식순 = 정렬을 붙이기 전 순서 그대로(받은 초대 → 바로 참여 → 승인 필요, page.tsx가 만든 배열 순서)
 */
import type { RaidTier } from '@/lib/game/balance';

export const RAID_LIST_SORTS = [
  ['recent', '최근 소환순'],
  ['deadline', '마감 임박순'],
  ['name', '이름순'],
  ['via', '참여 방식순'],
] as const;
export type RaidListSort = (typeof RAID_LIST_SORTS)[number][0];
export const DEFAULT_RAID_LIST_SORT: RaidListSort = 'recent';

export function isRaidListSort(v: unknown): v is RaidListSort {
  return typeof v === 'string' && RAID_LIST_SORTS.some(([k]) => k === v);
}

const TIER_ORDER: Record<RaidTier, number> = { easy: 0, normal: 1, hard: 2 };

type Sortable = { bossName: string; tier: RaidTier; openedAtIso: string; expireAtIso: string };

/** 정렬된 새 배열. 동률은 원래 순서(참여 방식순)를 지킨다(Array.prototype.sort는 안정 정렬). */
export function sortRaidList<T>(list: readonly T[], sort: RaidListSort, key: (r: T) => Sortable): T[] {
  if (sort === 'via') return [...list];
  const t = (iso: string) => Date.parse(iso);
  const cmp: Record<Exclude<RaidListSort, 'via'>, (a: Sortable, b: Sortable) => number> = {
    recent: (a, b) => t(b.openedAtIso) - t(a.openedAtIso),
    deadline: (a, b) => t(a.expireAtIso) - t(b.expireAtIso),
    name: (a, b) => a.bossName.localeCompare(b.bossName, 'ko') || TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || t(a.expireAtIso) - t(b.expireAtIso),
  };
  const c = cmp[sort];
  return [...list].sort((a, b) => c(key(a), key(b)));
}
