import { NextResponse } from 'next/server';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { db } from '@/lib/db/client';
import { profiles } from '@/lib/db/schema/profiles';
import { characters } from '@/lib/db/schema/server';
import { userProfiles } from '@/lib/db/schema/avatar';
import { userEquipment } from '@/lib/db/schema/equipment';
import { friendLinks } from '@/lib/db/schema/friends';
import { leaderboardRanks } from '@/lib/db/schema/leaderboard';
import { pieceCombatPower } from '@/lib/game/balance';
import { currentMeleePodium } from '@/lib/game/chat/service';
import { getGuildBriefsByUsers } from '@/lib/game/guild/badge';
import { resolveRepTitle } from '@/lib/game/titles/display';
import { parseFaceBox } from '@/components/faceCrop';
import { memoryRateLimited } from '@/lib/memory-ratelimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 채팅 유저 미니 프로필(0125) — 닉네임/아바타 탭 팝업용 공개 요약.
 * GET /api/chat/profile?uid=<userId> — 세션 필수, 서버는 세션 활성 서버 기준.
 * 전부 공개 정보(공개 프로필과 동일 범위) + 나와의 친구 상태.
 */
export async function GET(req: Request) {
  const me = await getSessionUserId();
  if (!me) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (memoryRateLimited(`chatProfile:${me}`, 20, 60_000)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }
  const uid = new URL(req.url).searchParams.get('uid');
  if (!uid || !/^[0-9a-f-]{36}$/i.test(uid)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const serverId = await getActiveServerId();
  // 요청자도 그 서버 사람이어야 한다(2026-09-21 ⑱) — 쿠키만 바꾸면 남의 서버 유저 카드를
  // 열어 볼 수 있었다. 채팅 쓰기(send·whisper)에는 이미 있던 검사.
  const mine = (await db.execute(
    sql`select 1 from characters where user_id = ${me}::uuid and server_id = ${serverId} limit 1`,
  )) as unknown as unknown[];
  if (mine.length === 0) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const [[row], equip, guilds, [fr], podium, metrics] = await Promise.all([
    db
      .select({
        nickname: characters.nickname,
        publicCode: profiles.publicCode,
        repTitleCode: characters.representativeTitleCode, // 서버별(0152)
        rotations: userProfiles.rotations,
        options: userProfiles.options,
      })
      .from(characters)
      .innerJoin(profiles, eq(profiles.id, characters.userId))
      .leftJoin(userProfiles, eq(userProfiles.id, characters.activeProfileId))
      .where(and(eq(characters.userId, uid), eq(characters.serverId, serverId)))
      .limit(1),
    db
      .select({ e: userEquipment.enhanceLevel, t: userEquipment.transcendLevel, mx: userEquipment.maxEnhanceLevel })
      .from(userEquipment)
      .where(and(eq(userEquipment.userId, uid), eq(userEquipment.serverId, serverId))),
    getGuildBriefsByUsers([uid], serverId).catch(() => new Map()),
    db
      .select({ status: friendLinks.status })
      .from(friendLinks)
      .where(
        and(
          eq(friendLinks.serverId, serverId),
          sql`((${friendLinks.requesterId} = ${me} and ${friendLinks.addresseeId} = ${uid}) or (${friendLinks.requesterId} = ${uid} and ${friendLinks.addresseeId} = ${me}))`,
        ),
      )
      .limit(1),
    currentMeleePodium(serverId).catch(() => new Map<string, number>()),
    // 레이드 처치·대난투 우승 누계 — 리더보드 카운터(v2) 재사용(PK 2행 조회).
    db
      .select({ metric: leaderboardRanks.metric, value: leaderboardRanks.value })
      .from(leaderboardRanks)
      .where(
        and(
          eq(leaderboardRanks.serverId, serverId),
          eq(leaderboardRanks.userId, uid),
          inArray(leaderboardRanks.metric, ['raid', 'melee']),
        ),
      ),
  ]);
  if (!row) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const rot = (row.rotations ?? {}) as Record<string, string>;
  const g = guilds.get(uid) as
    | { name?: string; emblemUrl?: string | null; executorZone?: string | null; executorZoneRegion?: string | null }
    | undefined;
  // 대표 칭호 — 표시 시점 경량 재검증(display.ts). 실패해도 프로필은 살린다.
  const repTitle = await resolveRepTitle(row.repTitleCode ?? null, uid, serverId, g?.executorZone ?? null).catch(
    () => null,
  );
  const combat = equip.reduce((acc, r) => acc + pieceCombatPower(r.e, r.t), 0);
  const maxEnhance = equip.reduce((acc, r) => Math.max(acc, r.mx), 0);
  const sumEnhance = equip.reduce((acc, r) => acc + r.e, 0);

  return NextResponse.json({
    userId: uid,
    nickname: row.nickname,
    publicCode: row.publicCode,
    avatar: rot.south ?? Object.values(rot)[0] ?? null,
    faceBox: parseFaceBox((row.options as Record<string, unknown> | null)?.faceBox),
    guildName: g?.name ?? null,
    guildEmblemUrl: g?.emblemUrl ?? null,
    executorZone: g?.executorZone ?? null,
    executorZoneRegion: g?.executorZoneRegion ?? null,
    repTitle,
    meleeRank: podium.get(uid) ?? null,
    raidKills: metrics.find((m) => m.metric === 'raid')?.value ?? 0,
    meleeWins: metrics.find((m) => m.metric === 'melee')?.value ?? 0,
    combat,
    maxEnhance,
    sumEnhance,
    friendStatus: fr?.status ?? null, // null=관계 없음 | pending | accepted
    isMe: uid === me,
  });
}
