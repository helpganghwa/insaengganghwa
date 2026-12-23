import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { recap2026 } from '@/lib/db/schema';
import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { buildPersonalCards, type RecapCard, type RecapPayload } from '@/lib/game/recap/cards';
import { RECAP_SERVER_ID, recapOpen } from '@/lib/game/recap/period';
import worldCards from '@/lib/game/recap/world-cards.json';

import { RecapPlayer } from './RecapPlayer';

export const metadata: Metadata = { title: '인생강화 2026 결산' };
export const dynamic = 'force-dynamic';

/**
 * 2026 결산(12/24~1/14, 첫 대륙만). 1부·2부는 정적 카드, 3부는 recap_2026 스냅샷으로 사람마다 만든다.
 * 스냅샷 행이 없으면(12/23 뒤 가입 등) 1부·2부만 본다. 스테이징은 날짜와 무관하게 열어 미리 확인한다.
 */
export default async function RecapPage() {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const serverId = await getActiveServerId();
  const preview = process.env.VERCEL_ENV !== 'production';
  if (serverId !== RECAP_SERVER_ID || (!preview && !recapOpen())) redirect('/');

  const [row] = await db
    .select({ payload: recap2026.payload })
    .from(recap2026)
    .where(and(eq(recap2026.serverId, serverId), eq(recap2026.userId, userId)))
    .limit(1);

  const mine = row ? buildPersonalCards(row.payload as RecapPayload) : [];
  const cards: RecapCard[] = [...(worldCards as RecapCard[]), ...mine];
  return <RecapPlayer cards={cards} />;
}
