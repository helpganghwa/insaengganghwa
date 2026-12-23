// 2026 결산 공개 기간 — 순수 상수(클라 배너도 import하므로 서버 전용 값 금지).
// 12/23 23:59 기준 스냅샷을 12/24 0시 뒤에 한 번 계산해 저장하고(scripts/recap-2026-build.ts --write),
// 12/24~12/31은 홈 상단 배너, 배너가 내려간 1/1~1/14는 내 정보(/me)의 '2026 결산' 항목으로 들어온다.
export const RECAP_SERVER_ID = 1;
export const RECAP_OPEN_ISO = '2026-12-24T00:00:00+09:00';
export const RECAP_BANNER_END_ISO = '2027-01-01T00:00:00+09:00';
export const RECAP_CLOSE_ISO = '2027-01-15T00:00:00+09:00';

const t = (iso: string) => new Date(iso).getTime();
export const recapOpen = (now = Date.now()) => now >= t(RECAP_OPEN_ISO) && now < t(RECAP_CLOSE_ISO);
export const recapBannerOn = (now = Date.now()) => now >= t(RECAP_OPEN_ISO) && now < t(RECAP_BANNER_END_ISO);
export const recapMeItemOn = (now = Date.now()) => now >= t(RECAP_BANNER_END_ISO) && now < t(RECAP_CLOSE_ISO);
