import type { Metadata } from 'next';

import { ComingSoonBook } from '../ComingSoonBook';

/**
 * 역사 위키 · 왕좌의 계보(2026-12-21) — 책 화면을 엮는 동안의 임시 면. 랭킹 탭의 '역사' 칸이 여기로 온다.
 * 내용이 없어 검색 색인은 막는다.
 */
export const metadata: Metadata = {
  title: '왕좌의 계보',
  robots: { index: false, follow: true },
};

function Throne() {
  return (
    <svg viewBox="0 0 40 48" className="h-12 w-10" aria-hidden>
      <path d="M8 46V20l4-8 4 6 4-10 4 10 4-6 4 8v26z" fill="#e2d9c6" />
      <rect x="6" y="30" width="28" height="5" rx="1.5" fill="#d8ceb9" />
    </svg>
  );
}

export default function HistoryThronesPage() {
  return (
    <ComingSoonBook
      title="왕좌의 계보"
      lead="여섯 왕좌의 주인이 바뀌어 온 이야기를 엮고 있습니다."
      gallery={
        <div className="grid grid-cols-3 gap-x-6 gap-y-5">
          {Array.from({ length: 6 }, (_, i) => (
            <Throne key={i} />
          ))}
        </div>
      }
    />
  );
}
