'use client';

import { useCallback, useEffect, useState } from 'react';

import { PageHeader } from '@/components/ui/PageHeader';
import { assetUrl } from '@/lib/asset-versions';
import { Tabs } from '@/components/ui/Tabs';
import { CHRISTMAS_ACCRUE_END_LABEL, CHRISTMAS_ACCRUE_END_MS, CHRISTMAS_START_LABEL } from '@/lib/game/christmas/config';
import { fmtLeft } from '@/lib/game/christmas/countdown';
import { serverNow } from '@/lib/client/server-clock';
import type { ContestBoard } from '@/lib/game/christmas/contest';
import type { OrnamentOverview } from '@/lib/game/christmas/ornament';
import type { BoardOverview } from '@/lib/game/christmas/board';

import { BoardPanel } from './BoardPanel';

import { RankPanel } from './RankPanel';
import { OrnamentPanel } from './OrnamentPanel';

export type ChristmasTab = 'rank' | 'ornament' | 'board';


/**
 * 크리스마스 강화 이벤트 페이지 — 헤더 오른쪽에 초 단위 남은 시간(홈 배너와 같은 형식), 세그먼트 세 개(순위 | 오너먼트 | 성탄 보드).
 * 전환은 상태만 바꾼다(무왕복). 마감 뒤에는 '12/31 23:59 확정'.
 */
export function ChristmasEventClient({
  initialTab,
  ornament,
  board,
  dice,
}: {
  initialTab: ChristmasTab;
  ornament: OrnamentOverview;
  board: ContestBoard;
  dice: BoardOverview | null;
}) {
  const [tab, setTab] = useState<ChristmasTab>(initialTab);
  // 보드 탭 배지 = 받을 수 있는 주사위 할 일 수(보드 화면이 바뀌면 그 값으로).
  const initClaim = dice && dice.phase === 'accrue' ? dice.tasks.filter((t) => t.done && !t.claimed).length : 0;
  const [diceBadge, setDiceBadge] = useState(initClaim);
  const onDiceChange = useCallback((_d: number, c: number) => setDiceBadge(c), []);
  const [now, setNow] = useState<number | null>(null);
  const live = board.phase === 'accrue';
  useEffect(() => {
    if (!live) return;
    // 첫 값은 다음 프레임에(하이드레이션 불일치 회피), 이후 1초마다.
    const raf = requestAnimationFrame(() => setNow(serverNow()));
    const id = setInterval(() => setNow(serverNow()), 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [live]);
  // 페이지를 연 채 마감이 지나면 서버 국면(prop)은 그대로라 '00:00:00 남음'에 멈춘다 — 클라 시계로 0 이하면 확정 표기로 넘긴다(2026-10-27 최종 검수).
  const over = live && now !== null && CHRISTMAS_ACCRUE_END_MS - now <= 0;
  const rightText =
    board.phase === 'before' ? `${CHRISTMAS_START_LABEL} 시작` : live && !over ? (now === null ? ' ' : `${fmtLeft(CHRISTMAS_ACCRUE_END_MS - now)} 남음`) : `${CHRISTMAS_ACCRUE_END_LABEL} 확정`;
  // 남은 시간 칩 — 대회 중엔 주황 유리, 결과 기간엔 보라(2026-10-27 UI 시안 9).
  const chip = live && !over
    ? 'border-orange-400/50 bg-orange-500/25 text-amber-100 shadow-[0_0_12px_rgba(249,115,22,.35)]'
    : 'border-violet-400/50 bg-violet-500/25 text-violet-100 shadow-[0_0_12px_rgba(139,92,246,.35)]';
  const right = <span className={`inline-block min-w-[104px] rounded-lg border px-2 py-1 text-center font-mono text-[11px] font-extrabold tabular-nums backdrop-blur-sm ${chip}`}>{rightText}</span>;
  // 오너먼트 탭에 받을 도달 보상 수를 붉은 배지로(2026-09-23 UX 점검) — 순위 탭에 있다가 놓치지 않게. 기간 밖엔 없음.
  const claimable = ornament.phase === 'accrue' || ornament.phase === 'claim' ? ornament.claimable : 0;
  const tabs = [
    { key: 'rank' as const, label: '강화 순위' },
    { key: 'ornament' as const, label: '오너먼트 교환', badge: claimable > 0 ? claimable : undefined },
    { key: 'board' as const, label: '성탄 보드', badge: diceBadge > 0 ? diceBadge : undefined },
  ];
  return (
    // 이벤트 페이지만 밤보라 톤(2026-10-27 UI 시안 2) — 카드·테두리 색은 각 패널에서 같은 팔레트를 쓴다.
    // flex-1: main이 flex-col이라 내용이 짧아도 밤보라 배경이 화면 끝까지 간다. 하단 여백은 채팅 미니바 높이(--chat-dock-h)만큼 더한다.
    <div className="flex-1 bg-[#0f0b16] pb-[calc(24px+var(--chat-dock-h,0px))]">
      {/* 헤더 뒤에 탭별 배너 그림(대회·오너먼트·성탄 보드, 12-17 확정) + 아래로 녹는 그라데이션(시안 1). */}
      <div className="relative isolate overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetUrl(tab === 'board' ? '/sprites/christmas/banner-board.png' : tab === 'ornament' ? '/sprites/christmas/banner-ornament.png' : '/sprites/christmas/banner-contest.png')} alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full object-cover opacity-90" style={{ imageRendering: 'pixelated' }} />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/35 via-[#0f0b16]/55 to-[#0f0b16]" />
        <div className="relative px-4 pb-2 pt-3">
          <PageHeader title={<span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">크리스마스 강화 이벤트</span>} fallback="/" right={right} />
          <div className="mt-3">
            <Tabs items={tabs} value={tab} onChange={setTab} className="!bg-black/45 border border-violet-300/15 backdrop-blur-sm" />
          </div>
        </div>
      </div>
      <div className="px-4">
        {tab === 'rank' ? (
          <RankPanel board={board} />
        ) : tab === 'ornament' ? (
          <OrnamentPanel initial={ornament} />
        ) : dice ? (
          <BoardPanel initial={dice} onDiceChange={onDiceChange} />
        ) : (
          <p className="py-10 text-center text-sm text-zinc-500">잠시 후 다시 시도해 주세요.</p>
        )}
      </div>
    </div>
  );
}
