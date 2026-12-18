'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { assetUrl } from '@/lib/asset-versions';
import { CHRISTMAS_ACCRUE_END_LABEL, CHRISTMAS_ACCRUE_END_MS, CHRISTMAS_CLAIM_END_LABEL } from '@/lib/game/christmas/config';
import { fmtLeft } from '@/lib/game/christmas/countdown';
import { serverNow } from '@/lib/client/server-clock';

/**
 * 홈 §1 — 크리스마스 배너(캐러셀 슬라이드). 평소엔 대회(대회 배경, 초 단위 남은 시간), 받을 도달 보상이 있으면
 * 오너먼트 문구·배경(오너먼트 바구니)으로 바뀌고 오너먼트 세그먼트로 간다. 추석 배너(ChuseokBanner)와 같은 틀.
 * 프레임리스(h-full) — 테두리/라운드는 carousel outer가 제공.
 */
export function ChristmasBanner({ claimable, phase }: { claimable: number; phase: 'accrue' | 'claim' }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // 첫 값은 다음 프레임에(하이드레이션 불일치·효과 안 동기 setState 회피), 이후 1초마다.
    const raf = requestAnimationFrame(() => setNow(serverNow()));
    const id = setInterval(() => setNow(serverNow()), 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, []);
  const hot = claimable > 0;
  const href = hot ? '/event/christmas?tab=ornament' : '/event/christmas';
  // 배경(2026-10-27 확정, pixflux 384×128): 평소 대회 배경(12-17 확정: 마을 광장 트리), 받을 보상이 있으면 오너먼트 배경.
  const bg = hot ? '/sprites/christmas/banner-ornament.png' : '/sprites/christmas/banner-contest.png';
  const right =
    hot ? '받기' : phase === 'accrue' && !(now !== null && CHRISTMAS_ACCRUE_END_MS - now <= 0) ? (now === null ? '' : fmtLeft(CHRISTMAS_ACCRUE_END_MS - now)) : `${CHRISTMAS_ACCRUE_END_LABEL} 확정`;
  return (
    <Link prefetch={false} href={href} className="relative flex h-full w-full min-w-0 items-center isolate overflow-hidden transition active:scale-[0.99]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={assetUrl(bg)} alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ imageRendering: 'pixelated' }} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
      <div className="relative z-10 flex w-full items-center gap-2 px-3.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            {hot ? '오너먼트 보상을 받을 수 있어요' : '크리스마스 강화 이벤트'}
          </div>
          <div className="truncate text-[10.5px] text-[#f6e9c8]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            {hot ? `크리스마스 강화 이벤트 · 받을 보상 ${claimable}개` : phase === 'claim' ? `남은 오너먼트는 ${CHRISTMAS_CLAIM_END_LABEL}까지 바꿀 수 있어요` : '크리스마스 장비 6종, 장비마다 10등까지 보상'}
          </div>
        </div>
        {/* 받기는 오너먼트 그림 위에 얹혀 묻혀 보여서(12-18 검수) 성탄 빨강 단색 칩으로, 남은 시간은 진한 바탕 칩으로. */}
        <span
          className={`shrink-0 rounded-full font-extrabold shadow-[0_1px_4px_rgba(0,0,0,0.6)] ${
            hot ? 'bg-[#b8322a] px-3 py-1.5 text-[11.5px] text-white ring-1 ring-[#f3d98b]/60' : 'bg-black/70 px-2 py-1 font-mono text-[10.5px] tabular-nums text-[#f3d98b]'
          }`}
        >
          {right}
        </span>
      </div>
    </Link>
  );
}
