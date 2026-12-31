/**
 * ⚠ 임시(2026-12-31, 소규모 업데이트 29 스테이징 비교용) — 불멸의 화로 색 비교용 표시 전용 코드.
 * 칭호 목록·개수·판정에는 없다(TITLE_DEFS/TITLE_BY_CODE 밖). 채팅 대표 칭호 표시(resolveRepTitlesBatch)와 TitleTag만 읽는다.
 * 색을 고르면 이 파일과 참조 두 곳을 지우고 스테이징 대표 칭호를 되돌린다 — 프로덕션에 싣지 말 것.
 */
import type { TitleDef } from './defs';

const base = { kind: 'permanent', label: '불멸의 화로', hidden: false, cat: '후원' } as const;
export const TITLE_PREVIEW_BY_CODE: ReadonlyMap<string, TitleDef> = new Map(
  (
    [
      ['pay_2000_pv_p', 'patron8p', 'eP'],
      ['pay_2000_pv_j', 'patron8j', 'eJ'],
      ['pay_2000_pv_s', 'patron8s', 'eS'],
    ] as const
  ).map(([code, fx, pt]) => [code, { ...base, code, style: { fx, pt, pc: 6 } }]),
);
