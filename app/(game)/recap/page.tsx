import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { characters, recap2026 } from '@/lib/db/schema';
import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { RECAP_SERVER_ID, recapOpen } from '@/lib/game/recap/period';

import { RecapPlayer } from './RecapPlayer';

export const metadata: Metadata = { title: '인생강화 2026 결산' };
export const dynamic = 'force-dynamic';

/**
 * 2026 결산(12/31 11시부터, 첫 대륙만). 1부·크레딧은 모두에게 같은 정적 문서(public/recap/2026),
 * 마지막 '그리고 오늘'만 본인 스냅샷(recap_2026.payload.today)으로 그린다 — 남의 행은 읽지 않는다.
 * 스냅샷이 없거나 줄이 5개 미만이면 today가 없어 공통 엔딩이 나온다. 스테이징은 날짜와 무관하게 연다.
 */
export default async function RecapPage() {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const serverId = await getActiveServerId();
  const preview = process.env.VERCEL_ENV !== 'production';
  if (serverId !== RECAP_SERVER_ID || (!preview && !recapOpen())) redirect('/');

  const [[row], [me]] = await Promise.all([
    db.select({ payload: recap2026.payload }).from(recap2026)
      .where(and(eq(recap2026.serverId, serverId), eq(recap2026.userId, userId))).limit(1),
    db.select({ nickname: characters.nickname }).from(characters)
      .where(and(eq(characters.serverId, serverId), eq(characters.userId, userId))).limit(1),
  ]);
  const today = (row?.payload as { today?: unknown } | undefined)?.today ?? null;
  return <RecapPlayer nick={me?.nickname ?? ''} today={today} />;
}
