/** 레이드 화면 '참여 가능한 레이드' 탭을 기기마다 기억하는 쿠키 이름(2026-11-28).
 * 서버(page.tsx)와 클라(RaidSlots)가 함께 쓰는 값이라 순수 모듈에 둔다 — 'use client' 파일의 export 값을 서버가 import하면 참조 객체가 된다. */
export const RAID_SEG_COOKIE = 'ig_raid_seg';

/** 같은 목록의 정렬을 기기마다 기억하는 쿠키 이름(2026-12-07, 소서 11-29 요청). 값은 list-sort.ts RAID_LIST_SORTS 키. */
export const RAID_SORT_COOKIE = 'ig_raid_sort';
