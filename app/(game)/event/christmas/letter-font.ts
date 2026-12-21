import { Nanum_Pen_Script } from 'next/font/google';

// 산타의 편지 손글씨(12-21). preload 안 함 — 편지 칸에 멈췄을 때만 쓴다.
// 한글은 Google이 unicode-range로 나눠 주어 실제로는 쓰인 글자 블록만 받는다(layout의 명조와 같은 방식).
export const penFont = Nanum_Pen_Script({ weight: '400', subsets: ['latin'], preload: false, display: 'swap' });
