/**
 * 크리스마스 이벤트 화면 색 — 성탄 빨강·전나무 초록·금색. 할로윈 때 쓰던 주황·보라를 대신한다(12-18).
 * Tailwind가 클래스를 정적으로 찾도록 문자열 그대로 둔다.
 */
export const XMAS = {
  /** 이벤트 팝업 카드 바탕(전나무 밤색 + 금색 실선). */
  modalBody: 'border border-[#d9b45a]/25 bg-[#0f1f18] text-zinc-100',
  /** 받기(초록). */
  claimBtn: 'bg-[#1e7a46] text-white',
  /** 교환·구매 등 주 동작(빨강). */
  actBtn: 'bg-[#b8322a] text-white',
  /** 금색 글자. */
  gold: 'text-[#f3d98b]',
  goldSoft: 'text-[#e9cf86]/85',
  /** 금색 강조 테두리. */
  goldBorder: 'border-[#d9b45a]/60',
} as const;
