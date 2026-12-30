// 2026 결산 공개 기간 — 순수 상수(클라 배너도 import하므로 서버 전용 값 금지).
// 12/31 11시(그날 대난투 발표 뒤)에 열고, 12/31~1/7 한 주는 홈 상단 배너, 그 뒤로는 설정 › 가이드의 '2026 결산' 줄로 들어온다(닫는 날 없음).
export const RECAP_SERVER_ID = 1;
export const RECAP_OPEN_ISO = '2026-12-31T11:00:00+09:00';
export const RECAP_BANNER_END_ISO = '2027-01-08T00:00:00+09:00';

const t = (iso: string) => new Date(iso).getTime();
export const recapOpen = (now = Date.now()) => now >= t(RECAP_OPEN_ISO);
export const recapBannerOn = (now = Date.now()) => now >= t(RECAP_OPEN_ISO) && now < t(RECAP_BANNER_END_ISO);
