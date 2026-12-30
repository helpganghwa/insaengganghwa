import Link from 'next/link';

/**
 * 홈 §1 — 2026 결산 배너(12/31~1/7, 첫 대륙만). 배경은 막이 내린 무대(Pixellab c55c9807). 크리스마스 배너와 같은 틀(프레임리스 h-full, 테두리는 carousel outer).
 */
export function RecapBanner() {
  return (
    <Link prefetch={false} href="/recap" className="relative flex h-full w-full min-w-0 items-center isolate overflow-hidden transition active:scale-[0.99]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/recap/banner-stage-c55c.png" alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ imageRendering: 'pixelated', objectPosition: '50% 45%' }} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/50 to-transparent" />
      <div className="relative z-10 flex w-full items-center gap-2 px-3.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">인생강화 2026 결산</div>
          <div className="truncate text-[10.5px] text-[#f6e9c8]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">대륙을 채운 이름들을 만나 보세요</div>
        </div>
        <span className="shrink-0 rounded-full bg-amber-400 px-3 py-1.5 text-[11.5px] font-extrabold text-zinc-950 shadow-[0_1px_4px_rgba(0,0,0,0.6)]">보기</span>
      </div>
    </Link>
  );
}
