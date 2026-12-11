import { notFound, redirect } from 'next/navigation';
import { and, eq, sql } from 'drizzle-orm';
import { preload } from 'react-dom';

import { getSessionUserId } from '@/lib/auth/session';
import { db } from '@/lib/db/client';
import { RAID_LEAVE_WINDOW_MS, raidTierOf } from '@/lib/game/balance';
import { kstStartOfDay } from '@/lib/kst';
import { characters } from '@/lib/db/schema/server';
import { withTimeout, withTimeoutRetry } from '@/lib/db/with-timeout';
import { profiles } from '@/lib/db/schema/profiles';
import { raids, raidParticipants, raidRewards, raidJoinRequests } from '@/lib/db/schema/raid';
import { raidPhasesCleared, getPendingJoinRequests } from '@/lib/game/raid';
import { getGuildBriefsByUsers } from '@/lib/game/guild';
import { getBossBg, getBossSprite } from '@/lib/game/raid/boss-sprites';
import { assetUrl } from '@/lib/asset-versions';

import { settleRaid } from '@/lib/game/raid/settle';
import { RaidSessionCard, type RaidView } from '../RaidSessionCard';

export default async function RaidDetail({
  params,
  searchParams,
}: {
  params: Promise<{ raidId: string }>;
  /** c=공유코드(비참가 관전 게이트), s=참가 scope(friend|guild|invite|link — 참가 버튼용). */
  searchParams: Promise<{ c?: string; s?: string }>;
}) {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const { raidId } = await params;
  // 숫자 검증 — /raid/abc 같은 비정수는 BigInt() throw로 에러 바운더리에 떨어지므로
  // 멜리(battle/[id])와 동일하게 404 처리.
  if (!/^\d+$/.test(raidId)) notFound();

  async function loadRaid() {
    const [r] = await db
      .select({
        id: raids.id,
        serverId: raids.serverId,
        bossCode: raids.bossCode,
        phase1Hp: raids.phase1Hp,
        tier: raids.tier,
        openedAt: raids.openedAt,
        shareCode: raids.shareCode,
        hostShareCode: raids.hostShareCode,
        expireAt: raids.expireAt,
        status: raids.status,
        hostUserId: raids.hostUserId,
        friendShare: raids.friendShare,
        guildShare: raids.guildShare,
      })
      .from(raids)
      .where(eq(raids.id, BigInt(raidId)))
      .limit(1);
    return r;
  }

  // 콜드 hang 시 무한 대기 방지 — 3s 가드 + 1회 재시도(풀러 콜드 스파이크 흡수, 2026-07-16).
  // 재시도도 초과 시 throw → (game)/error.tsx("다시 시도").
  let raid = await withTimeoutRetry(loadRaid, 3000, 'raid.load');
  if (!raid) notFound();

  // LCP 우선 — 보스 배경 + 보스 sprite(또는 APNG) preload 시그널 주입.
  // RSC가 직렬화한 헤더에 `Link: <url>; rel=preload; as=image; fetchpriority=high`로
  // 변환되어 브라우저가 HTML 파싱 전부터 fetch 시작 → 진입 즉시 표시(첫 페인트 빨라짐).
  const bgPath = getBossBg(raid.bossCode);
  if (bgPath) {
    preload(assetUrl(bgPath), { as: 'image', fetchPriority: 'high' });
  }
  const entry = getBossSprite(raid.bossCode);
  if (entry) {
    preload(assetUrl(entry.apng ?? entry.static), { as: 'image', fetchPriority: 'high' });
  }

  // 만료된 active → lazy 정산(멱등) 후 재조회. 콜드 시 정산 tx가 hang하면 페이지가
  // 막히므로 가드 — 실패 시 settle-raid cron(*/5)이 정산을 담당하고 현재 상태로 진행.
  // ⚠ 서버 액션(settleRaidAction)이 아니라 도메인 함수 직접 호출 — 액션의 revalidatePath가
  // 렌더 중 실행돼 Next 미지원 에러를 냈다(런타임 로그 검출, 2026-07-22). cron과 동일 경로.
  if (raid.status === 'active' && raid.expireAt.getTime() <= Date.now()) {
    try {
      await withTimeout(settleRaid({ raidId: BigInt(raidId) }), 4000, 'raid.settle');
      raid = (await withTimeout(loadRaid(), 3000, 'raid.reload'))!;
    } catch {
      // 정산 hang/실패 → cron 백업. raid는 직전 active 상태로 표시.
    }
  }

  // 참가자·내 결산 보상·참가 요청(개설자)은 서로 의존이 없어 함께 띄운다(2026-12-11) — 종전엔 차례로 기다렸다.
  // 화면은 모두 모인 뒤 한 번에 그린다.
  const isHost = raid.hostUserId === userId;
  const rewardP =
    raid.status === 'settled'
      ? withTimeout(
          db
            .select({
              boxes: raidRewards.boxes,
              claimedAt: raidRewards.claimedAt,
            })
            .from(raidRewards)
            .where(and(eq(raidRewards.raidId, BigInt(raidId)), eq(raidRewards.userId, userId)))
            .limit(1),
          3000,
          'raid.reward', { reset: false }
        ).catch(() => [])
      : Promise.resolve([]);
  // 개설자만 — pending 참가요청(수락/거절 UI).
  const pendingP = isHost ? getPendingJoinRequests(BigInt(raidId)).catch(() => []) : Promise.resolve([]);

  const parts = await withTimeout(
    db
      .select({
        userId: raidParticipants.userId,
        totalDamage: raidParticipants.totalDamage,
        attacksUsed: raidParticipants.attacksUsed,
        extraAttacks: raidParticipants.extraAttacks,
        joinedAt: raidParticipants.joinedAt,
        nickname: characters.nickname,
        publicCode: profiles.publicCode,
      })
      .from(raidParticipants)
      .innerJoin(profiles, eq(profiles.id, raidParticipants.userId))
      .innerJoin(raids, eq(raids.id, raidParticipants.raidId))
      // leftJoin(2026-08-27) — 탈퇴자는 characters가 없어도 참가 기록은 남는다(피해 합이 페이즈 원천).
      .leftJoin(
        characters,
        and(eq(characters.userId, raidParticipants.userId), eq(characters.serverId, raids.serverId)),
      )
      .where(eq(raidParticipants.raidId, BigInt(raidId))),
    3000,
    'raid.parts', { reset: false }
  ).catch(() => [] as {
    userId: string;
    totalDamage: bigint;
    attacksUsed: number;
    extraAttacks: number;
    joinedAt: Date;
    nickname: string | null;
    publicCode: string;
  }[]);

  // 참가자 길드 문양 일괄(닉네임 옆 노출용) — 실패해도 레이드는 표시.
  // 레이드의 서버 기준(감사 B5) — 관전자(활성 서버가 다를 수 있음) 기준이면 참가자 길드가
  // 안 뜨거나 동명 유저의 타 서버 길드 문양이 잘못 붙는다.
  const guildBriefsP = getGuildBriefsByUsers(parts.map((p) => p.userId), raid.serverId).catch(
    () => new Map<string, { emblemUrl: string | null; name: string }>(),
  );

  const total = parts.reduce((s, p) => s + Number(p.totalDamage), 0);
  const me = parts.find((p) => p.userId === userId) ?? null;

  // 비참가자 — 공유코드(?c=)가 맞으면 관전 모드 허용(참가/요청 버튼 노출, 횟수 차감 없음.
  // 2026-07-27 문의 #30: 구경만 해도 참가·차감되던 동선 개선). 코드 불일치/부재는 기존대로
  // 초대 랜딩으로(raidId 열거 무단 열람 방지 — shareCode가 기존 권한 토큰).
  let join: RaidView['join'] = null;
  if (!me) {
    const sp = await searchParams;
    // 개설자 전용 코드(0195)도 관전 게이트를 통과한다 — 그 코드로 온 참가는 수락 없이 즉시(scope 'host').
    const viaHost = raid.hostShareCode != null && sp.c === raid.hostShareCode;
    // 코드 없이 온 비참가자는 목록으로(10-12 2차 검사 L1) — 종전엔 초대 랜딩으로 보내며 공유 코드를 URL에 실어 줘, raidId를 훑기만 해도 모든 레이드의 코드·명단을 볼 수 있었다.
    if ((sp.c ?? '') !== raid.shareCode && !viaHost) redirect('/raid');
    const scope =
      viaHost && sp.s === 'host'
        ? ('host' as const)
        : sp.s === 'friend' || sp.s === 'guild' || sp.s === 'invite'
          ? sp.s
          : 'link';
    // 버튼 라벨용 예상 모드 — 서버(joinOrRequestRaid)가 재검증하므로 어긋나도 요청으로 처리될 뿐.
    // invite(0146)는 초대 기록이 있으면 즉시 참여라 'free'로 본다(기록 없으면 서버가 요청 처리).
    const mode =
      scope === 'host' ||
      scope === 'invite' ||
      (scope === 'friend' && raid.friendShare === 'free') ||
      (scope === 'guild' && raid.guildShare === 'free')
        ? ('free' as const)
        : ('approval' as const);
    const [req] = await withTimeout(
      db
        .select({ status: raidJoinRequests.status })
        .from(raidJoinRequests)
        .where(and(eq(raidJoinRequests.raidId, BigInt(raidId)), eq(raidJoinRequests.userId, userId)))
        .limit(1),
      3000,
      'raid.joinReq',
    ).catch(() => []);
    join = { scope, mode, requested: req?.status === 'pending' };
  }

  const [guildBriefs, [rw], pendingRequests] = await Promise.all([guildBriefsP, rewardP, pendingP]);
  // 정산된 레이드면 내 결산 보상(미수령/수령 여부 포함).
  let myReward: RaidView['myReward'] = null;
  if (rw) {
    myReward = {
      boxes: rw.boxes,
      claimed: rw.claimedAt != null,
    };
  }

  // 취소(11-16) — 서버가 지금 취소할 수 있는지만 정해 넘긴다(공격하면 카드가 낙관적으로 숨긴다).
  // 참여 취소: 남의 레이드·참여 10분 안·공격 0회 / 소환 취소: 다른 참가자 0명·내 공격 0회(시간 제한 없음).
  let cancel: RaidView['cancel'] = null;
  const live = raid.status === 'active' && raid.expireAt.getTime() > Date.now();
  const untouched = !!me && me.attacksUsed === 0 && me.extraAttacks === 0 && Number(me.totalDamage) === 0;
  if (live && untouched && me) {
    if (isHost) {
      if (parts.length === 1) {
        // 돌려받을 소환비 — 원장의 이 레이드 소환 지출(11-16부터 ref, 그 전엔 같은 시각의 소환 지출).
        // 시각은 DB 값끼리 비교한다 — JS Date는 밀리초까지라 마이크로초 시각과 같아지지 않는다(cancel.ts와 같은 조건).
        // freeAgain = 취소하면 오늘 무료 소환이 다시 생기는지 — 오늘 연 소환이 이 레이드 하나뿐일 때만(무료 판정은
        // 오늘 raids 행 수로 센다). 어제 연 레이드이거나 오늘 다른 소환이 남아 있으면 무료 기회는 돌아오지 않는다.
        const [row] = (await withTimeout(
          db.execute(sql`
            select coalesce((select -sum(delta) from diamond_ledger
               where user_id = ${userId}::uuid and server_id = ${raid.serverId} and reason = 'raid_open'
                 and (ref = ${`raid_open:${raidId}`} or (ref is null and created_at = (select opened_at from raids where id = ${raidId}::bigint)))), 0)::int as paid,
                   (select count(*)::int from raids where host_user_id = ${userId}::uuid and server_id = ${raid.serverId}
                     and opened_at >= ${kstStartOfDay().toISOString()}::timestamptz) as today,
                   (${raid.openedAt.toISOString()}::timestamptz >= ${kstStartOfDay().toISOString()}::timestamptz) as opened_today`),
          3000,
          'raid.cancelCost',
        ).catch(() => [])) as unknown as { paid: number; today: number; opened_today: boolean }[];
        // 조회가 실패하면 금액을 모른다(null) — 팝업은 금액 없이 안내한다(실제 환불은 서버가 다시 계산).
        cancel = row
          ? { kind: 'host', refund: Math.max(0, Number(row.paid ?? 0)), freeAgain: !!row.opened_today && Number(row.today) === 1 }
          : { kind: 'host', refund: null, freeAgain: false };
      }
    } else {
      const deadline = me.joinedAt.getTime() + RAID_LEAVE_WINDOW_MS;
      if (deadline > Date.now()) cancel = { kind: 'leave', deadlineIso: new Date(deadline).toISOString() };
    }
  }

  const view: RaidView = {
    cancel,
    raidId,
    bossCode: raid.bossCode,
    status: raid.status,
    expireAtIso: raid.expireAt.toISOString(),
    shareCode: raid.shareCode,
    // 전용 코드는 개설자(공유용)와 그 코드로 들어온 관전자(참여용)에게만 — 일반 링크 유입자에게 새지 않게.
    hostShareCode: isHost || join?.scope === 'host' ? (raid.hostShareCode ?? null) : null,
    isHost,
    pendingRequests,
    tier: raidTierOf(raid.tier),
    openedAtIso: raid.openedAt.toISOString(),
    phase1Hp: Number(raid.phase1Hp),
    totalDamage: total,
    phasesCleared: raidPhasesCleared(Number(raid.phase1Hp), total),
    isParticipant: !!me,
    join,
    myAttacksUsed: me?.attacksUsed ?? 0,
    myExtraAttacks: me?.extraAttacks ?? 0,
    myReward,
    participants: parts
      .map((p) => ({
        nickname: p.nickname ?? '탈퇴한 대장장이',
        publicCode: p.publicCode,
        totalDamage: Number(p.totalDamage),
        isMe: p.userId === userId,
        guildEmblemUrl: guildBriefs.get(p.userId)?.emblemUrl ?? null,
      }))
      .sort((a, b) => b.totalDamage - a.totalDamage),
  };

  return (
    <div className="flex-1">
      {/* 참가자 프로필 링크는 **레이드의 서버**로(2026-09-21 F3) — 보는 사람의 활성 서버를 쓰면 다른
          서버 레이드에서 참가자를 눌렀을 때 그 사람의 다른 서버 캐릭터(또는 404)가 열린다. */}
      <RaidSessionCard view={view} serverId={raid.serverId} />
    </div>
  );
}
