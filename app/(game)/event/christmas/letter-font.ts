import { Nanum_Pen_Script } from 'next/font/google';

// 산타의 편지 손글씨(12-21). 앱 전체에 preload하지 않고, 보드 탭이 그려질 때 편지 글자를 숨겨 깔아(.ltWarm) 미리 받는다.
// 한글은 Google이 unicode-range로 나눠 주어 실제로는 쓰인 글자 블록만 받는다(layout의 명조와 같은 방식).
// block — 그래도 늦으면 기본 글꼴로 먼저 그렸다가 바뀌는 대신 잠깐 비워 둔다(12-21 검수: 뒤늦게 바뀌어 이상함).
export const penFont = Nanum_Pen_Script({ weight: '400', subsets: ['latin'], preload: false, display: 'block' });
