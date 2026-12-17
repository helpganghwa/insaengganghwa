import { redirect } from 'next/navigation';

import { getSessionUserId } from '@/lib/auth/session';
import { withTimeout } from '@/lib/db/with-timeout';
import { christmasPhase } from '@/lib/game/christmas/config';
import { getBoardOverview } from '@/lib/game/christmas/board';
import { getContestBoard } from '@/lib/game/christmas/contest';
import { getOrnamentOverview } from '@/lib/game/christmas/ornament';
import { getActiveServerId } from '@/lib/game/servers';

import { ChristmasEventClient, type ChristmasTab } from './ChristmasEventClient';

/**
 * 크리스마스 강화 대회 · 오너먼트 · 성탄 보드 — 한 페이지 세 세그먼트(순위 | 오너먼트 | 보드). `?tab=`은 홈 배너 깊은 링크의
 * **초기** 세그먼트로만 쓰인다(전환은 클라, 무왕복). 두 데이터는 독립이라 병렬 조회(§11.4).
 */
export const dynamic = 'force-dynamic';

function parseTab(t: string | undefined): ChristmasTab {
  return t === 'ornament' ? 'ornament' : t === 'board' ? 'board' : 'rank';
}

export default async function ChristmasEventPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const userId = await getSessionUserId();
  if (!userId) return null;
  // 시작 전(12/22 12:00 KST 이전)엔 홈으로 — 배포 직후 URL로 들어와도 빈 화면이 새지 않게(2026-09-23 점검).
  // 스테이징은 CHRISTMAS_START_ISO를 앞당겨 두므로 영향 없음.
  if (christmasPhase() === 'before') redirect('/');
  const initial = parseTab((await searchParams).tab);
  const serverId = await getActiveServerId();
  const [ornament, board, dice] = await Promise.all([
    withTimeout(getOrnamentOverview(userId, serverId), 3500, 'christmas.ornament').catch((e: unknown) => {
      console.warn('[christmas.page] ornament overview failed', e);
      return null;
    }),
    withTimeout(getContestBoard(serverId, userId), 4000, 'christmas.board').catch((e: unknown) => {
      console.warn('[christmas.page] board failed', e);
      return null;
    }),
    // 성탄 보드(12-17) — 실패해도 나머지 두 탭은 열리게 null로 둔다(보드 탭만 안내 문구).
    withTimeout(getBoardOverview(userId, serverId), 3500, 'christmas.dice').catch((e: unknown) => {
      console.warn('[christmas.page] dice board failed', e);
      return null;
    }),
  ]);

  if (!ornament || !board) {
    return <p className="px-4 py-10 text-center text-sm text-zinc-500">잠시 후 다시 시도해 주세요.</p>;
  }
  return <ChristmasEventClient initialTab={initial} ornament={ornament} board={board} dice={dice} />;
}
