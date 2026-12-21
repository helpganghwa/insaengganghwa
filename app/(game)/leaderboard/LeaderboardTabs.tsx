'use client';

import { Tabs } from '@/components/ui/Tabs';
import { WikiLink } from '@/components/WikiLink';
import type { LeaderboardMetric } from '@/lib/game/leaderboard/queries';

const TABS: { key: LeaderboardMetric; label: string }[] = [
  { key: 'max', label: '최고 강화' },
  { key: 'sum', label: '합산 강화' },
  { key: 'combat', label: '전투력' },
  { key: 'raid', label: '레이드' },
  { key: 'melee', label: '대난투' },
  { key: 'tower', label: '무한의 탑' },
  { key: 'titles', label: '칭호' },
];

/**
 * 랭킹 탭 — 7지표 데이터를 페이지가 한 번에 받아두므로 여기서는 상태만 바꾼다.
 * 이전에는 `/leaderboard?tab=` 링크라 탭을 누를 때마다 페이지 전체를 다시 받았다
 * (layout 재렌더 포함) — 길드 랭킹과 같은 무왕복 전환으로 통일(2026-07-31).
 */
export function LeaderboardTabs({
  active,
  onChange,
  serverId,
}: {
  active: LeaderboardMetric;
  onChange: (m: LeaderboardMetric) => void;
  serverId: number;
}) {
  // 빈 8번째 칸 = 역사 위키 '왕좌의 계보'(2026-12-21 확정: 📜 + 역사 + 글자색 ↗). 보던 탭이 왕좌면 그 장을 펼친다.
  // 📜는 '게임 텍스트 이모지는 💎📦만' 규칙의 이 칸 한정 예외(사용자 확정).
  const q = [serverId !== 1 ? `s=${serverId}` : '', active !== 'titles' ? `m=${active}` : ''].filter(Boolean).join('&');
  const history = (
    <WikiLink
      path="/history/thrones"
      query={q ? `?${q}` : ''}
      className="relative flex min-w-0 flex-1 items-center justify-center gap-1 truncate rounded-lg py-1.5 text-[12.5px] font-bold text-amber-700 active:bg-zinc-200 dark:text-amber-200/80 dark:active:bg-zinc-800"
    >
      <span className="text-[15px] leading-none" aria-hidden="true">
        📜
      </span>
      <span>역사</span>
      <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true" className="absolute right-1.5 top-1.5">
        <path d="M2 6 6 2M3 2h3v3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </WikiLink>
  );
  // 한 줄은 빽빽해(360폭 한 칸 ≈50px) 2줄로(2026-09-30 3칸). 7개가 된 뒤(2026-11-06 칭호)는 3칸이면 마지막 줄에
  // 한 칸만 남아 4칸 2줄(4·3)로 — 한 칸 ≈90px라 '무한의 탑'도 줄이지 않는다.
  return <Tabs items={TABS} value={active} onChange={onChange} cols={4} trailing={history} />;
}
