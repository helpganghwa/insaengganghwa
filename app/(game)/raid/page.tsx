import { cookies } from 'next/headers';
import { and, desc, eq, gt, gte, inArray, isNull, ne, sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { db } from '@/lib/db/client';
import { characters } from '@/lib/db/schema/server';
import { withTimeout } from '@/lib/db/with-timeout';
import { raids, raidParticipants, raidRewards, raidDailyCounts, raidJoinRequests } from '@/lib/db/schema/raid';
import {
  RAID_BASE_ATTACKS,
  POINT_EXTRA_PRICES,
  RAID_DAILY_CAP,
  RAID_FREE_OPENS_PER_DAY,
  RAID_MAX_CONCURRENT_PER_USER,
  RAID_MAX_PARTICIPANTS,
  raidTierOf,
} from '@/lib/game/balance';
import { getFriendIds } from '@/lib/game/friends';
import { extrasToday } from '@/lib/game/points/spend';
import { kstDateString, kstStartOfDay } from '@/lib/kst';
import type { RaidBoss } from '@/lib/game/raid/bosses';
import { raidFreeOpenActive } from '@/lib/game/raid/free-open';
import { raidOpenPrefsFrom } from '@/lib/game/raid/open-prefs';
import { RAID_SEG_COOKIE, RAID_SORT_COOKIE } from '@/lib/game/raid/seg-cookie';

import { getReceivedInvites } from '@/lib/game/raid/invite';

import { RaidSlots, type RaidSlotCell, type FriendRaid } from './RaidSlots';

export default async function RaidPage() {
  const userId = await getSessionUserId();
  const serverId = await getActiveServerId();
  if (!userId) return null;

  // 콜드 DB 커넥션 hang 시 페이지 무한 대기 방지 — 실패 시 빈 결과로 degrade(2026-05-29).
  const _r = await withTimeout(
    Promise.all([
    db
      .select({
        id: raids.id,
        bossCode: raids.bossCode,
        tier: raids.tier,
        expireAt: raids.expireAt,
        phasesCleared: raids.phasesCleared,
        hostUserId: raids.hostUserId,
        myAttacksUsed: raidParticipants.attacksUsed,
        myExtraAttacks: raidParticipants.extraAttacks,
      })
      .from(raidParticipants)
      .innerJoin(raids, eq(raids.id, raidParticipants.raidId))
      .where(
        and(
          eq(raidParticipants.userId, userId),
          eq(raids.serverId, serverId),
          eq(raids.status, 'active'),
        ),
      ),
    db
      .select({ c: raidDailyCounts.startedCount })
      .from(raidDailyCounts)
      .where(
        and(
          eq(raidDailyCounts.userId, userId),
          eq(raidDailyCounts.serverId, serverId),
          eq(raidDailyCounts.kstDate, kstDateString()),
        ),
      )
      .limit(1),
    // 정산 완료(status='settled')되었지만 미수령(claimed_at IS NULL)인 내 보상.
    // 홈 hub 뱃지(raid_rewards.claimed_at IS NULL 카운트)와 동일 기준 — 뱃지 1이면
    // 여기 1행 노출돼야 사용자가 진입해서 수령 가능(2026-05-31 사용자 버그 리포트).
    db
      .select({
        raidId: raidRewards.raidId,
        bossCode: raids.bossCode,
        tier: raids.tier,
        boxes: raidRewards.boxes,
        phasesCleared: raids.phasesCleared,
      })
      .from(raidRewards)
      .innerJoin(raids, eq(raids.id, raidRewards.raidId))
      .where(
        and(
          eq(raidRewards.userId, userId),
          eq(raids.serverId, serverId),
          isNull(raidRewards.claimedAt),
        ),
      ),
    // 오늘(KST) 내가 소환한 수 — 하루 첫 소환 무료 표시(open.ts와 같은 기준, 참여 제외).
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(raids)
      .where(and(eq(raids.hostUserId, userId), eq(raids.serverId, serverId), gte(raids.openedAt, kstStartOfDay()))),
    // 오늘 산 '오늘 레이드 +1회'(10-06, POINT-SHOP §6) — 하루·동시 한도에 더한다.
    extrasToday(db, userId, serverId, 'raid'),
    // 마지막으로 직접 연 레이드의 설정(10-07) — 소환 화면이 그 난이도·시간·공개 범위로 시작한다(open-prefs.ts).
    db
      .select({
        tier: raids.tier,
        friendShare: raids.friendShare,
        guildShare: raids.guildShare,
        windowMs: sql<number>`(extract(epoch from (${raids.expireAt} - ${raids.openedAt})) * 1000)::float8`,
      })
      .from(raids)
      .where(and(eq(raids.hostUserId, userId), eq(raids.serverId, serverId)))
      .orderBy(sql`${raids.openedAt} desc`)
      .limit(1),
    ]),
    3500,
    'raid.page',
  ).catch(() => null);
  const rows = _r?.[0] ?? [];
  const dailyRow = _r?.[1] ?? [];
  const pendingClaims = _r?.[2] ?? [];
  const hostedToday = Number(_r?.[3]?.[0]?.n ?? 0);
  const raidExtra = Number(_r?.[4] ?? 0);
  const openPrefs = raidOpenPrefsFrom(_r?.[5]?.[0]);
  // DB 타임아웃(_r null)이면 유료 표시 쪽으로 — 서버가 권위라 잘못된 '무료' 라벨만 피한다(검토 지적).
  const freeOpenLeft = _r && raidFreeOpenActive() ? Math.max(0, RAID_FREE_OPENS_PER_DAY - hostedToday) : 0;

  // 내 활성 레이드들의 전체 참가자 데미지로 순위 산출.
  // 보통 RAID_MAX_CONCURRENT_PER_USER × 평균 참가자 수라 1 쿼리 batch면 충분.
  // 활성 + 정산 대기(미수령) 레이드 모두 — 정산 대기 셀에도 내 순위 노출(2026-06-01 피드백).
  const raidIds = [...rows.map((r) => r.id), ...pendingClaims.map((p) => p.raidId)];
  const allParts = raidIds.length
    ? await withTimeout(
        db
          .select({
            raidId: raidParticipants.raidId,
            userId: raidParticipants.userId,
            totalDamage: raidParticipants.totalDamage,
          })
          .from(raidParticipants)
          .where(inArray(raidParticipants.raidId, raidIds)),
        3500,
        'raid.participants',
      ).catch(() => [] as { raidId: bigint; userId: string; totalDamage: bigint }[])
    : [];
  const partsByRaid = new Map<string, { userId: string; totalDamage: bigint }[]>();
  for (const p of allParts) {
    const key = p.raidId.toString();
    const arr = partsByRaid.get(key);
    if (arr) arr.push({ userId: p.userId, totalDamage: p.totalDamage });
    else partsByRaid.set(key, [{ userId: p.userId, totalDamage: p.totalDamage }]);
  }

  // 활성 + 정산 대기를 동일 슬롯 목록으로 통합(grow 패턴). 사용자가 슬롯 하나에서
  // 진행 중/수령 대기 상태를 한 눈에 보고 카드 클릭으로 상세 진입(2026-05-31 결정).
  const activeCells: RaidSlotCell[] = rows.map((r) => {
    const parts = partsByRaid.get(r.id.toString()) ?? [];
    parts.sort((a, b) => (a.totalDamage < b.totalDamage ? 1 : a.totalDamage > b.totalDamage ? -1 : 0));
    const myRank = Math.max(1, parts.findIndex((p) => p.userId === userId) + 1);
    return {
      kind: 'active',
      raidId: r.id.toString(),
      bossCode: r.bossCode,
      tier: raidTierOf(r.tier),
      expireAtIso: r.expireAt.toISOString(),
      phasesCleared: r.phasesCleared,
      isHost: r.hostUserId === userId,
      attacksLeft: RAID_BASE_ATTACKS + r.myExtraAttacks - r.myAttacksUsed,
      myRank,
      participantCount: parts.length,
    };
  });
  const pendingCells: RaidSlotCell[] = pendingClaims.map((p) => {
    const parts = partsByRaid.get(p.raidId.toString()) ?? [];
    parts.sort((a, b) => (a.totalDamage < b.totalDamage ? 1 : a.totalDamage > b.totalDamage ? -1 : 0));
    const myRank = Math.max(1, parts.findIndex((x) => x.userId === userId) + 1);
    return {
      kind: 'pending_claim',
      raidId: p.raidId.toString(),
      bossCode: p.bossCode as RaidBoss,
      tier: raidTierOf(p.tier),
      boxes: {
        weapon: p.boxes.weapon ?? 0,
        armor: p.boxes.armor ?? 0,
        accessory: p.boxes.accessory ?? 0,
      },
      phasesCleared: p.phasesCleared,
      myRank,
      participantCount: parts.length,
    };
  });
  const cells: RaidSlotCell[] = [...activeCells, ...pendingCells];
  // 합계가 슬롯 한도 초과 시(정산 안 한 채 새 레이드 개설 등) 모두 노출 — 칸 수는 RaidSlots가 max(한도, 셀 수)로 센다.
  const concurrentCap = RAID_MAX_CONCURRENT_PER_USER + raidExtra;

  // 내가 보낸 참가 요청(pending) — 목록에 '요청중' 배지 표시용(2026-07-27 피드백 5).
  const myReqsP = withTimeout(
    db
      .select({ raidId: raidJoinRequests.raidId })
      .from(raidJoinRequests)
      .where(and(eq(raidJoinRequests.userId, userId), eq(raidJoinRequests.status, 'pending'))),
    3000,
    'raid.myReqs', { reset: false }
  ).catch(() => []);

  // 친구/길드 목록 상한(2026-10-23 핫픽스, 진주 문의) — 종전 정렬 없는 limit 20은 만료 이른 순으로 잘려,
  // 큰 길드가 하루 20건 넘게 소환하면 **가장 최근 소환한 레이드가 길드원에게 안 보였다**(Winners 21건째).
  // 최근 소환이 위로 오게 정렬하고, 친구 소환을 최근 순으로 충분히 보이도록 넉넉히 잡는다(만석 제외라 실제 행은 그보다 적다).
  const RAID_LIST_LIMIT = 60;

  // 친구가 소환한 레이드 — 친구 공개·활성·미만료, 내가 이미 참여 중인 건 제외.
  const friendRaidsP = (async () => {
    const friendIds = await withTimeout(getFriendIds(userId, serverId), 3500, 'raid.friendIds', { reset: false }).catch(
      () => [] as string[],
    );
    if (!friendIds.length) return [];
    return withTimeout(
      db
        .select({
          id: raids.id,
          bossCode: raids.bossCode,
          tier: raids.tier,
          shareCode: raids.shareCode,
          expireAt: raids.expireAt,
          openedAt: raids.openedAt,
          phasesCleared: raids.phasesCleared,
          hostNickname: characters.nickname,
          friendShare: raids.friendShare,
          participantCount: sql<number>`(select count(*) from raid_participants rp where rp.raid_id = ${raids.id})::int`,
        })
        .from(raids)
        // leftJoin(2026-08-27) — 호스트가 탈퇴해도 레이드는 계속 진행된다(표시만 "탈퇴한 대장장이").
        .leftJoin(
          characters,
          and(eq(characters.userId, raids.hostUserId), eq(characters.serverId, raids.serverId)),
        )
        .where(
          and(
            eq(raids.serverId, serverId),
            eq(raids.status, 'active'),
            ne(raids.friendShare, 'off'),
            gt(raids.expireAt, sql`now()`),
            // 만석(10/10) 제외 — 레이드는 자발적 탈퇴가 없어 자리가 다시 나지 않는다.
            // 남겨두면 눌러서 RAID_FULL을 만나는 헛걸음이 된다(2026-07-31).
            sql`(select count(*) from raid_participants rp where rp.raid_id = ${raids.id}) < ${RAID_MAX_PARTICIPANTS}`,
            inArray(raids.hostUserId, friendIds),
          ),
        )
        .orderBy(desc(raids.openedAt))
        .limit(RAID_LIST_LIMIT),
      3500,
      'raid.friendRaids', { reset: false }
    ).catch(() => [] as never[]);
  })();

  // 길드가 소환한 레이드 — guild_share != 'off' + 호스트가 나와 같은 길드. 내 레이드 제외.
  const guildRaidsP = withTimeout(
    db.execute(sql`
      select r.id::text as id, r.boss_code as boss_code, r.tier as tier, r.share_code as share_code,
             r.expire_at as expire_at, r.opened_at as opened_at, r.phases_cleared as phases_cleared,
             coalesce(hc.nickname, '탈퇴한 대장장이') as host_nickname, r.guild_share as guild_share,
             (select count(*) from raid_participants rp where rp.raid_id = r.id)::int as participant_count
      from raids r
      join guild_members hg on hg.user_id = r.host_user_id and hg.server_id = r.server_id
      join guild_members mg on mg.guild_id = hg.guild_id and mg.user_id = ${userId}::uuid and mg.server_id = ${serverId}
      left join characters hc on hc.user_id = r.host_user_id and hc.server_id = r.server_id
      where r.server_id = ${serverId} and r.status = 'active' and r.guild_share <> 'off' and r.expire_at > now()
        and (select count(*) from raid_participants rp2 where rp2.raid_id = r.id) < ${RAID_MAX_PARTICIPANTS}
      order by r.opened_at desc
      limit ${RAID_LIST_LIMIT}
    `),
    3500,
    'raid.guildRaids', { reset: false }
  ).catch(() => []);

  // 받은 지목 초대(0146) — 실패해도 목록은 떠야 하므로 폴백.
  const invitedP = withTimeout(getReceivedInvites(userId, serverId), 2000, 'raid.invites', { reset: false }).catch(() => []);

  // 위 네 조회는 서로 의존이 없어 함께 기다린다(2026-12-11) — 종전엔 차례로 4~5왕복. 화면은 모두 모인 뒤 한 번에 그린다.
  const [myReqs, fr, guildRaw, invited] = await Promise.all([myReqsP, friendRaidsP, guildRaidsP, invitedP]);
  const myPendingReqIds = new Set(myReqs.map((r) => r.raidId.toString()));
  let friendRaids: FriendRaid[] = [];
  {
    const myRaidIds = new Set(rows.map((r) => r.id.toString()));
    friendRaids = fr
      .filter((r) => !myRaidIds.has(r.id.toString()))
      .map((r) => ({
        raidId: r.id.toString(),
        bossCode: r.bossCode as RaidBoss,
        tier: raidTierOf(r.tier),
        shareCode: r.shareCode,
        expireAtIso: r.expireAt.toISOString(),
        openedAtIso: r.openedAt.toISOString(),
        phasesCleared: r.phasesCleared,
        hostNickname: r.hostNickname ?? '탈퇴한 대장장이',
        participantCount: r.participantCount,
        requested: myPendingReqIds.has(r.id.toString()),
        via: 'friend' as const,
        free: r.friendShare === 'free',
      }));
  }

  const myRaidIds2 = new Set(rows.map((r) => r.id.toString()));
  const guildRaids: FriendRaid[] = (
    (guildRaw as unknown) as {
      id: string;
      boss_code: string;
      tier: string;
      share_code: string;
      expire_at: Date;
      opened_at: Date;
      phases_cleared: number;
      host_nickname: string;
      guild_share: string;
      participant_count: number;
    }[]
  )
    .filter((r) => !myRaidIds2.has(r.id))
    .map((r) => ({
      raidId: r.id,
      bossCode: r.boss_code as RaidBoss,
      tier: raidTierOf(r.tier),
      shareCode: r.share_code,
      expireAtIso: new Date(r.expire_at).toISOString(),
      openedAtIso: new Date(r.opened_at).toISOString(),
      phasesCleared: r.phases_cleared,
      hostNickname: r.host_nickname,
      participantCount: r.participant_count,
      requested: myPendingReqIds.has(r.id),
      via: 'guild' as const,
      free: r.guild_share === 'free',
    }));

  const invitedRaids: FriendRaid[] = invited.map((i) => ({
    raidId: i.raidId,
    shareCode: i.shareCode,
    bossCode: i.bossCode as RaidBoss,
    tier: raidTierOf(i.tier),
    // 남은 시간은 서버 계산값(remainMs)을 절대시각으로 환산 — 카운트다운 컴포넌트가 ISO를 받는다.
    expireAtIso: new Date(Date.now() + i.remainMs).toISOString(),
    openedAtIso: i.openedAtIso,
    phasesCleared: 0,
    hostNickname: i.inviterNickname,
    participantCount: i.participants,
    requested: myPendingReqIds.has(i.raidId),
    via: 'invite' as const,
    free: true, // 초대는 항상 즉시 참여
  }));

  /**
   * 참여 가능한 레이드 — 초대·친구·길드를 **한 목록으로 모아 중복을 없애고 경로를 고른다**(2026-07-31 결정).
   *
   * 같은 레이드가 여러 경로로 보일 수 있고(친구이자 길드원인 개설자), 경로를 고정하면
   * **더 유리한 경로를 버린다**(친구=승인·길드=자유인데 친구로 두면 승인 대기가 된다).
   * 그래서 같은 레이드는 1회만, 경로는 초대 > 즉시참여(free) > 승인 순으로 **유리한 쪽을 자동 선택**한다.
   * 화면은 고른 경로(via)대로 초대·친구·길드 세 칸으로 나눠 보여 준다(유저 요청 2026-10-01) — 칸이 나뉘어도 중복·불리한 경로는 없다.
   */
  const rank = (r: FriendRaid) => (r.via === 'invite' ? 0 : r.free ? 1 : 2);
  const openRaids: FriendRaid[] = [];
  const bestByRaid = new Map<string, FriendRaid>();
  for (const r of [...invitedRaids, ...friendRaids, ...guildRaids]) {
    const prev = bestByRaid.get(r.raidId);
    if (!prev || rank(r) < rank(prev)) bestByRaid.set(r.raidId, r);
  }
  // 노출 순서 — 초대 먼저, 그다음 즉시참여, 그다음 승인 필요. 화면 정렬 '참여 방식순'이 이 순서를 그대로 쓴다(RaidSlots sortRaids).
  for (const r of [...bestByRaid.values()].sort((a, b) => rank(a) - rank(b))) openRaids.push(r);

  return (
    <div className="px-4 py-4">
      <RaidSlots
        cells={cells}
        cap={concurrentCap}
        dailyUsed={dailyRow[0]?.c ?? 0}
        dailyCap={RAID_DAILY_CAP + raidExtra}
        // ＋는 남은 횟수와 상관없이 오늘 더 살 수 있으면 늘 보인다(10-06).
        extraLeft={POINT_EXTRA_PRICES.raid.length - raidExtra}
        freeOpenLeft={freeOpenLeft}
        openPrefs={openPrefs}
        openRaids={openRaids}
        nowIso={new Date().toISOString()}
        savedSeg={(await cookies()).get(RAID_SEG_COOKIE)?.value}
        savedSort={(await cookies()).get(RAID_SORT_COOKIE)?.value}
      />
    </div>
  );
}
