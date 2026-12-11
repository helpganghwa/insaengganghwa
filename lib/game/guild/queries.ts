import 'server-only';

import { and, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';

import { db } from '@/lib/db/client';
import { withTimeout } from '@/lib/db/with-timeout';
import { characters } from '@/lib/db/schema/server';
import {
  guilds,
  guildMembers,
  zones,
  conquestBattles,
  guildJoinRequests,
  zoneAdjacency,
} from '@/lib/db/schema/guild';
import { profiles } from '@/lib/db/schema/profiles';
import { userEquipment, catalogItems } from '@/lib/db/schema/equipment';
import { userProfiles } from '@/lib/db/schema/avatar';
import { leaderboardRanks } from '@/lib/db/schema/leaderboard';
import { combatPowerFromOwned } from '@/lib/game/equipment/combat-power';

import { kstDateString } from '@/lib/kst';

import {
  guildCapacity,
  GUILD_DONATION_TIERS,
  GUILD_JOIN_REQUEST_TTL_DAYS,
  taxReadyAtMs,
} from './balance';
import { taxCooldown48SinceMs, taxCooldownDoneSql } from './tax-cooldown';
import { REGION_META, type Region } from './region-meta';
import { nextBattleKstDay, isConquestLocked } from './conquest/schedule';

type DeployBoardMember = {
  uid: string;
  nickname: string;
  mrole: 'leader' | 'vice' | 'member';
  /** 길드원 등급 1~3(0244) — 길드장·부길드장은 역할이 곧 5·4. */
  mrank: number | null;
  dep_zone_id: number | null;
  dep_zone_name: string | null;
  dep_role: 'attack' | 'defend' | null;
  exec_zone_id: number | null;
  exec_zone_name: string | null;
};

/** 내 길드 소속(1유저 1길드) + 기여도·일일 기부 카운터. 미소속이면 null. */
export async function getMyMembership(userId: string, serverId: number) {
  const [m] = await db
    .select({
      guildId: guildMembers.guildId,
      role: guildMembers.role,
      contributionPoints: guildMembers.contributionPoints,
      dailyDonationCount: guildMembers.dailyDonationCount,
      lastDonationKstDay: guildMembers.lastDonationKstDay,
    })
    .from(guildMembers)
    .where(and(eq(guildMembers.userId, userId), eq(guildMembers.serverId, serverId)))
    .limit(1);
  return m ?? null;
}

/**
 * 길드 관리 허브 요약(2026-07-30) — 타일이 담지 못하는 점령전 수금 상태.
 *
 * 수금 조건은 구역마다 다르다(collect.ts): 집행관 존재 · 습득 후 쿨다운 · 직전 수금 후 쿨다운 · 세금 > 0.
 * 그래서 "다음 수금 시각" 하나로는 못 말하고, **지금 걷을 수 있는 곳이 몇 곳인지**를 센다.
 * 집행관이 없는 구역은 수금 자체가 불가라 이름까지 돌려준다(어디인지가 바로 필요한 정보).
 */
export async function getGuildHubStatus(guildId: bigint, serverId: number) {
  const rows = (await db.execute(sql`
    select z.name, z.region::text as region,
           z.executor_user_id is null as no_executor,
           (z.executor_user_id is not null
             and z.tax_diamond > 0
             and ${taxCooldownDoneSql('z', 'captured_at', sql`now()`)}
             and ${taxCooldownDoneSql('z', 'last_tax_collected_at', sql`now()`)}
           ) as collectable
      from zones z
     where z.server_id = ${serverId} and z.owner_guild_id = ${guildId}
     order by z.id
  `)) as unknown as { name: string; region: string; no_executor: boolean; collectable: boolean }[];

  const noExec = rows.filter((r) => r.no_executor);
  return {
    zoneCount: rows.length,
    collectableZones: rows.filter((r) => r.collectable).length,
    // 수금 가능도 아니고 집행관도 있는 구역 = 쿨타임 중이거나 걷을 세금이 없는 곳.
    waitingZones: rows.filter((r) => !r.collectable && !r.no_executor).length,
    noExecutorTotal: noExec.length,
    // 앞 2곳만 이름으로 — 그 이상은 화면에서 '외 N곳'으로 접는다.
    noExecutorZones: noExec.slice(0, 2).map((r) => ({
      name: r.name,
      color: REGION_META[r.region as Region]?.color ?? '#a1a1aa',
    })),
  };
}

/**
 * 부길드장 목록 + 각자 권한(0142) — 권한 화면(/guild/roles) 전용.
 * 임명 순서(joinedAt)가 아니라 **닉네임순**으로 정렬한다 — 목록에서 사람을 찾는 화면이라
 * 순서가 안정적이어야 한다(임명 시각은 화면에 쓰지 않는다).
 */
export async function getGuildVices(guildId: bigint) {
  return db
    .select({
      userId: guildMembers.userId,
      nickname: characters.nickname,
      permissions: guildMembers.permissions,
      avatar: sql<string | null>`${userProfiles.rotations} ->> 'south'`,
    })
    .from(guildMembers)
    .innerJoin(
      characters,
      and(
        eq(characters.userId, guildMembers.userId),
        eq(characters.serverId, guildMembers.serverId),
      ),
    )
    .leftJoin(userProfiles, eq(userProfiles.id, characters.activeProfileId))
    .where(and(eq(guildMembers.guildId, guildId), eq(guildMembers.role, 'vice')))
    .orderBy(characters.nickname);
}

/** 길드 기본 정보 + 현재 인원/수용. */
export async function getGuild(guildId: bigint) {
  const [g] = await db.select().from(guilds).where(eq(guilds.id, guildId)).limit(1);
  if (!g) return null;
  const [cnt] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(guildMembers)
    .where(eq(guildMembers.guildId, guildId));
  return { ...g, memberCount: cnt?.n ?? 0, capacity: guildCapacity(g.level) };
}

/** 가입 신청 만료 기준 시각 — 이보다 오래된 신청은 없는 것으로 본다. */
function joinRequestCutoff(): Date {
  return new Date(Date.now() - GUILD_JOIN_REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * 길드 가입 신청 목록(승인제) — 임원 UI용. 신청자 닉·신청시각.
 * GUILD_JOIN_REQUEST_TTL_DAYS(7일)이 지난 신청은 제외한다 — 방치된 신청이 영구 대기하며
 * 목록을 더럽히지 않게. 만료 행 삭제는 크론이 맡고, 조회는 시각 기준으로 즉시 정확하다.
 */
export async function getJoinRequests(guildId: bigint) {
  return db
    .select({
      userId: guildJoinRequests.userId,
      nickname: characters.nickname,
      createdAt: guildJoinRequests.createdAt,
    })
    .from(guildJoinRequests)
    .innerJoin(
      characters,
      and(
        eq(characters.userId, guildJoinRequests.userId),
        eq(characters.serverId, guildJoinRequests.serverId),
      ),
    )
    .where(
      and(
        eq(guildJoinRequests.guildId, guildId),
        gt(guildJoinRequests.createdAt, joinRequestCutoff()),
      ),
    )
    .orderBy(guildJoinRequests.createdAt);
}

/**
 * 가입 신청 목록 + 판단 근거(2026-07-30) — 전용 화면(/guild/join-requests)용.
 *
 * 승인 여부를 정하는 데 필요한 것만 붙인다 — 전투력 / 최고·합산 강화 / 최근 접속.
 * 최고만 보면 한 장비만 키운 사람과 두루 키운 사람이 구분되지 않아 합산을 함께 준다.
 * 만료 임박 판단은 화면이 createdAt으로 계산한다(서버 시각 왕복 없이).
 */
export async function getJoinRequestsRich(guildId: bigint, serverId: number) {
  const base = await db
    .select({
      userId: guildJoinRequests.userId,
      nickname: characters.nickname,
      publicCode: profiles.publicCode,
      createdAt: guildJoinRequests.createdAt,
      lastSeenAt: characters.lastSeenAt,
      avatar: sql<string | null>`${userProfiles.rotations} ->> 'south'`,
    })
    .from(guildJoinRequests)
    .innerJoin(profiles, eq(profiles.id, guildJoinRequests.userId))
    .innerJoin(
      characters,
      and(
        eq(characters.userId, guildJoinRequests.userId),
        eq(characters.serverId, guildJoinRequests.serverId),
      ),
    )
    .leftJoin(userProfiles, eq(userProfiles.id, characters.activeProfileId))
    .where(
      and(
        eq(guildJoinRequests.guildId, guildId),
        gt(guildJoinRequests.createdAt, joinRequestCutoff()),
      ),
    )
    .orderBy(guildJoinRequests.createdAt); // 오래된 신청 먼저 — 만료가 가까운 순
  if (base.length === 0) return [];

  const ids = base.map((b) => b.userId);
  const eqRows = await db
    .select({
      uid: userEquipment.userId,
      cid: userEquipment.catalogItemId,
      el: userEquipment.enhanceLevel,
      tl: userEquipment.transcendLevel,
    })
    .from(userEquipment)
    .where(and(eq(userEquipment.serverId, serverId), inArray(userEquipment.userId, ids)));

  const owned = new Map<string, { catalogItemId: number; enhanceLevel: number; transcendLevel: number }[]>();
  for (const r of eqRows) {
    (owned.get(r.uid) ?? owned.set(r.uid, []).get(r.uid)!).push({
      catalogItemId: r.cid,
      enhanceLevel: r.el,
      transcendLevel: r.tl,
    });
  }

  // 만료까지 남은 일수는 **서버에서** 센다 — 클라 렌더 중 Date.now()를 부르면 하이드레이션
  // 불일치·purity 위반이 된다. 일 단위 값이라 요청 시점 계산으로 충분하다(force-dynamic).
  const now = Date.now();
  const ttlMs = GUILD_JOIN_REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000;
  return base.map((b) => {
    const own = owned.get(b.userId) ?? [];
    const leftMs = ttlMs - (now - b.createdAt.getTime());
    return {
      userId: b.userId,
      nickname: b.nickname ?? '플레이어',
      publicCode: b.publicCode,
      /** 만료까지 남은 일수(올림, 최소 0) — 화면은 이 값만 쓴다. */
      expiresInDays: Math.max(0, Math.ceil(leftMs / (24 * 60 * 60 * 1000))),
      lastSeenAt: b.lastSeenAt ? b.lastSeenAt.toISOString() : null,
      avatar: b.avatar,
      combat: combatPowerFromOwned(own),
      maxEnhance: own.reduce((mx, o) => Math.max(mx, o.enhanceLevel), 0),
      totalEnhance: own.reduce((n, o) => n + o.enhanceLevel, 0),
    };
  });
}

/** 내 가입 신청(있으면 신청 길드 id) — 미가입 첫화면 '신청됨' 표시. 만료분은 없는 것으로 본다. */
export async function getMyJoinRequest(userId: string, serverId: number): Promise<bigint | null> {
  const [r] = await db
    .select({ guildId: guildJoinRequests.guildId })
    .from(guildJoinRequests)
    .where(
      and(
        eq(guildJoinRequests.userId, userId),
        eq(guildJoinRequests.serverId, serverId),
        gt(guildJoinRequests.createdAt, joinRequestCutoff()),
      ),
    )
    .limit(1);
  return r?.guildId ?? null;
}

/**
 * 길드별 전투력 합(길드원 전투력 합, BALANCE §3) — guildId→합산 CP. JS 공식(pieceCombatPower)이라
 * SQL 정렬 불가 → 멤버·장비 로드 후 합산. ⚠ 길드 수가 매우 커지면 비정규화 캐시 고려(현재 소규모라 라이브).
 */
type GuildMemberStat = { combat: number; memberCount: number };
/**
 * 길드별 전투력 합 + 멤버 수 — guild_members를 길드별 GROUP BY로 한 번 스캔해 둘 다 산출.
 * memberCount를 길드마다 상관 서브쿼리로 N번 세던 것을 이 집계 1회로 흡수(최적화, 2026-07-07).
 * 전투력 = 멤버 combat 스냅샷(leaderboard_ranks, cron 사전계산) 합 — 라이브 장비 스캔 제거(감사 S1).
 * 멤버 수는 count(distinct userId)로 세어 left join 중복행에 영향받지 않음. 스냅샷 미존재 멤버는 0.
 */
async function guildMemberStats(serverId: number, guildIds: bigint[]): Promise<Map<string, GuildMemberStat>> {
  const byGuild = new Map<string, GuildMemberStat>();
  if (guildIds.length === 0) return byGuild;
  for (const g of guildIds) byGuild.set(g.toString(), { combat: 0, memberCount: 0 }); // 0명 길드도 포함
  const rows = await db
    .select({
      gid: guildMembers.guildId,
      cp: sql<number>`coalesce(sum(${leaderboardRanks.value}), 0)::bigint`,
      cnt: sql<number>`count(distinct ${guildMembers.userId})::int`,
    })
    .from(guildMembers)
    .leftJoin(
      leaderboardRanks,
      and(
        eq(leaderboardRanks.userId, guildMembers.userId),
        eq(leaderboardRanks.serverId, guildMembers.serverId),
        eq(leaderboardRanks.metric, 'combat'),
      ),
    )
    .where(and(eq(guildMembers.serverId, serverId), inArray(guildMembers.guildId, guildIds)))
    .groupBy(guildMembers.guildId);
  for (const r of rows) byGuild.set(r.gid.toString(), { combat: Number(r.cp), memberCount: Number(r.cnt) });
  return byGuild;
}

/** 팝업 구역 칩용 최소 정보 — region은 지역색 표시 근거. */
type ZoneChip = { name: string; region: Region };

/**
 * 길드별 점령 구역 목록(이름+지역) — guildId→배열(zone.id 오름차순). 여러 길드 1쿼리(N+1 방지).
 * 리스트 카드의 점령 수 배지 + 상세 팝업의 구역 칩(지역색) 공용.
 */
async function guildZoneChips(serverId: number, guildIds: bigint[]): Promise<Map<string, ZoneChip[]>> {
  const byGuild = new Map<string, ZoneChip[]>();
  if (guildIds.length === 0) return byGuild;
  const rows = await db
    .select({ ownerGuildId: zones.ownerGuildId, name: zones.name, region: zones.region })
    .from(zones)
    .where(and(eq(zones.serverId, serverId), inArray(zones.ownerGuildId, guildIds)))
    .orderBy(zones.id);
  for (const r of rows) {
    if (r.ownerGuildId == null) continue;
    const key = r.ownerGuildId.toString();
    const chip = { name: r.name, region: r.region };
    const arr = byGuild.get(key);
    if (arr) arr.push(chip);
    else byGuild.set(key, [chip]);
  }
  return byGuild;
}

/** 랭킹 정렬 기준 — 전투력(길드원 전투력 합) | 레벨 | 점령지(구역 수). 랭킹은 서버 전체 대상이므로
 *  정렬은 반드시 전 길드 계산 후 slice 앞에서 수행(상위 N 재정렬은 다른 기준 1위를 누락시킴). */
export type GuildRankSort = 'combat' | 'level' | 'zones';

// 정렬 기준별 비교자 — 동률은 전투력 → 레벨 순으로 안정화(순위 흔들림 방지).
// level 탭의 1차 동률은 잔여 XP — 명가(guild_top) 판정의 (level, xp) 사전식과 화면을
// 통일(2026-08-25 칭호 감사 발견 4: 레벨 동률 시 UI 1위와 칭호 보유 길드가 갈렸다).
const RANKING_COMPARATORS: Record<
  GuildRankSort,
  (a: { combat: number; level: number; xp: number; zones: unknown[] }, b: { combat: number; level: number; xp: number; zones: unknown[] }) => number
> = {
  combat: (a, b) => b.combat - a.combat || b.level - a.level,
  level: (a, b) => b.level - a.level || b.xp - a.xp || b.combat - a.combat,
  zones: (a, b) => b.zones.length - a.zones.length || b.combat - a.combat || b.level - a.level,
};

/** 길드 랭킹 — 서버 전체 길드를 sort 기준으로 정렬 후 상위 limit. combat 필드 포함. 미가입 첫화면 랭킹 탭. */
/** 길드장 닉네임 스칼라 서브쿼리 — 카드/팝업 노출용(2026-07-13). 길드장 부재(이론상 없음)면 null. */
const leaderNicknameSql = sql<string | null>`(
  select c.nickname from guild_members gm
  join characters c on c.user_id = gm.user_id and c.server_id = gm.server_id
  where gm.guild_id = ${guilds.id} and gm.role = 'leader'
  limit 1
)`;

/**
 * 랭킹 base 계산 — 서버 전체 길드 + 멤버 stats(전투력·인원) + 점령 zones를 한 번에 산출(정렬 전).
 * 정렬 comparator는 이 결과에 in-memory로 적용하므로, 여러 지표 정렬을 원해도 DB 비용은 1회.
 */
async function buildGuildRankingBase(serverId: number) {
  const rows = await db
    .select({
      id: guilds.id,
      name: guilds.name,
      level: guilds.level,
      xp: guilds.xp,
      emblemUrl: guilds.emblemUrl,
      emblemColor: guilds.emblemColor,
      intro: guilds.intro,
      joinPolicy: guilds.joinPolicy,
      // URL 원문은 비길드원에 미전송(보안) — 배지용 boolean만. 링크는 GuildHome(길드원)에서만.
      hasOpenchat: sql<boolean>`(${guilds.openchatUrl} is not null)`,
      leaderNickname: leaderNicknameSql,
    })
    .from(guilds)
    .where(eq(guilds.serverId, serverId));
  const ids = rows.map((r) => r.id);
  const [stats, zoneChips] = await Promise.all([
    guildMemberStats(serverId, ids),
    guildZoneChips(serverId, ids),
  ]);
  return rows.map((r) => {
    const s = stats.get(r.id.toString());
    return {
      ...r,
      xp: Number(r.xp), // bigint → number(comparator 산술·직렬화 안전 — 잔여 XP라 정밀도 무관)
      memberCount: s?.memberCount ?? 0,
      combat: s?.combat ?? 0,
      zones: zoneChips.get(r.id.toString()) ?? [],
    };
  });
}

export async function getGuildRanking(serverId: number, limit = 50, sort: GuildRankSort = 'combat') {
  const base = await buildGuildRankingBase(serverId);
  return base.sort(RANKING_COMPARATORS[sort]).slice(0, limit);
}

/**
 * 랭킹 화면(R-1) 데이터 — DB 1회로 **3지표 순위를 서버에서 확정**해서 내려준다.
 *
 * 정렬을 클라에 맡기면 top-N만 받은 클라가 그 안에서만 재정렬해 **전 서버 순위가 아니게 된다**
 * (2026-07-30 사용자 지적). 그렇다고 지표마다 서버 왕복을 하면 전환이 느리다. 그래서
 * 전 길드를 한 번 읽어 지표별로 정렬한 뒤 top-N과 순위를 함께 내려보낸다 —
 * 클라는 왕복 없이 탭만 바꾸고, 순위는 항상 전 서버 기준이다.
 *
 * myRank는 top-N 밖이어도 진짜 순위를 준다(내 길드 고정 카드용).
 */
/**
 * 랭킹 화면용 base 60초 캐시(2026-12-11 렉 점검, 사용자 확정) — 길드 홈·랭킹·미가입 첫 화면이 열릴 때마다
 * 서버 전체 길드·멤버 전투력·점령 구역을 다시 셌다. 화면의 순위·전투력·이름은 최대 60초 늦을 수 있다.
 * 칭호·이벤트 판정(getGuildRanking)은 캐시를 거치지 않는다. bigint id는 캐시 직렬화가 안 돼 문자열로 넣고 되돌린다.
 */
const rankingBaseCached = unstable_cache(
  async (serverId: number) => ({
    rows: (await buildGuildRankingBase(serverId)).map((g) => ({ ...g, id: g.id.toString() })),
    at: Date.now(),
  }),
  ['guild-ranking-base-v2'],
  { revalidate: 60 },
);
/** unstable_cache는 기한이 지나도 낡은 값을 먼저 내준다 — 한동안 아무도 안 본 뒤 첫 조회가 몇 시간 전 순위를 보지 않게
 *  90초가 넘은 값이면 캐시 없이 다시 센다(검수 12-11). */
const RANKING_MAX_AGE_MS = 90_000;

export async function getGuildRankingBoard(
  serverId: number,
  myGuildId: bigint | null,
  limit = 50,
) {
  const hit = await rankingBaseCached(serverId);
  const base =
    Date.now() - hit.at > RANKING_MAX_AGE_MS
      ? await buildGuildRankingBase(serverId)
      : hit.rows.map((g) => ({ ...g, id: BigInt(g.id) }));
  const key = myGuildId?.toString() ?? null;
  const lists = {} as Record<GuildRankSort, typeof base>;
  const myRank = {} as Record<GuildRankSort, number | null>;
  for (const sort of ['level', 'combat', 'zones'] as GuildRankSort[]) {
    const sorted = [...base].sort(RANKING_COMPARATORS[sort]);
    lists[sort] = sorted.slice(0, limit);
    const i = key ? sorted.findIndex((g) => g.id.toString() === key) : -1;
    myRank[sort] = i >= 0 ? i + 1 : null;
  }
  return {
    lists,
    myRank,
    total: base.length,
    myRow: key ? (base.find((g) => g.id.toString() === key) ?? null) : null,
  };
}

/** 길드장 최근 접속 스칼라 서브쿼리 — 추천 정렬용(2026-08-31): 활동 중인 길드가 위로. */
const leaderLastSeenSql = sql<Date | null>`(
  select c.last_seen_at from guild_members gm
  join characters c on c.user_id = gm.user_id and c.server_id = gm.server_id
  where gm.guild_id = ${guilds.id} and gm.role = 'leader'
  limit 1
)`;

/** 길드 검색(이름 부분일치) — 가입 브라우즈용. combat(전투력 합) 포함.
 *  검색어 없으면 **길드장 최근 접속순** 10개(2026-08-31, 종전 랜덤 — 잠수 길드가 추천 상단에 뜨던 문제). */
export async function searchGuilds(serverId: number, q: string) {
  const term = q.trim().slice(0, 30);
  // LIKE 와일드카드 리터럴화(풀스캔 유발 방지, 기본 escape=\).
  const safeTerm = term.replace(/[\\%_]/g, '\\$&');
  const sel = {
    id: guilds.id,
    name: guilds.name,
    level: guilds.level,
    emblemUrl: guilds.emblemUrl,
    emblemColor: guilds.emblemColor,
    intro: guilds.intro,
    joinPolicy: guilds.joinPolicy,
    // URL 원문은 비길드원에 미전송(보안) — 배지용 boolean만.
    hasOpenchat: sql<boolean>`(${guilds.openchatUrl} is not null)`,
    leaderNickname: leaderNicknameSql,
  } as const;
  const rows = term
    ? await db
        .select(sel)
        .from(guilds)
        .where(and(eq(guilds.serverId, serverId), ilike(guilds.name, `%${safeTerm}%`)))
        .limit(20)
    : await db
        .select(sel)
        .from(guilds)
        .where(eq(guilds.serverId, serverId))
        // 길드장 접속이 같은 순간(대량 null 포함)은 랜덤 — 신생·동률 길드도 돌아가며 노출.
        .orderBy(sql`${leaderLastSeenSql} desc nulls last`, sql`random()`)
        .limit(10);
  const ids = rows.map((r) => r.id);
  const [stats, zoneChips] = await Promise.all([
    guildMemberStats(serverId, ids),
    guildZoneChips(serverId, ids),
  ]);
  return rows.map((r) => {
    const s = stats.get(r.id.toString());
    return {
      ...r,
      memberCount: s?.memberCount ?? 0,
      combat: s?.combat ?? 0,
      zones: zoneChips.get(r.id.toString()) ?? [],
    };
  });
}

/**
 * 길드 1건 요약 — 세계지도 연대기에서 길드명 클릭 팝업용. 없으면 null.
 *
 * guildId가 오면 **id로만** 찾는다(0141) — 연대기 마커의 3번째 필드가 그것이다. 이름으로 찾으면
 * 해산한 길드 이름을 다시 만든 **동명의 다른 길드**가 열려 옛 역사가 오귀속된다. 해산했으면
 * null(팝업 미오픈)이 정확한 동작이다. 이름 조회는 id 없는 레거시 마커의 폴백일 뿐이다.
 */
export async function getGuildSummaryRef(
  serverId: number,
  ref: { guildId?: number | null; name: string },
) {
  const [g] = await db
    .select({
      id: guilds.id,
      name: guilds.name,
      level: guilds.level,
      xp: guilds.xp,
      emblemUrl: guilds.emblemUrl,
      intro: guilds.intro,
      joinPolicy: guilds.joinPolicy,
      leaderUserId: guilds.leaderUserId,
    })
    .from(guilds)
    .where(
      and(
        eq(guilds.serverId, serverId),
        ref.guildId != null
          ? eq(guilds.id, BigInt(ref.guildId))
          : eq(guilds.name, ref.name),
      ),
    )
    .limit(1);
  if (!g) return null;
  const [stats, zoneRows, [leader]] = await Promise.all([
    guildMemberStats(serverId, [g.id]),
    // 점령 구역 목록 — 길드 목록 팝업과 동일 정보(세계지도 팝업 정보 격차 해소, 2026-07-06).
    db
      .select({ name: zones.name, region: zones.region })
      .from(zones)
      .where(and(eq(zones.serverId, serverId), eq(zones.ownerGuildId, g.id)))
      .orderBy(zones.id),
    // 길드장 닉/코드(2026-07-21) — 팝업에서 프로필 링크.
    db
      .select({ nickname: characters.nickname, code: profiles.publicCode })
      .from(characters)
      .innerJoin(profiles, eq(profiles.id, characters.userId))
      .where(and(eq(characters.userId, g.leaderUserId), eq(characters.serverId, serverId)))
      .limit(1),
  ]);
  const s = stats.get(g.id.toString());
  return {
    /** 팝업 복원(뒤로가기)에서 이름 대신 이 id로 다시 열어 동명 오귀속을 막는다. */
    guildId: Number(g.id),
    name: g.name,
    level: g.level,
    emblemUrl: g.emblemUrl,
    intro: g.intro,
    memberCount: s?.memberCount ?? 0,
    combat: s?.combat ?? 0,
    joinPolicy: g.joinPolicy,
    leaderNickname: leader?.nickname ?? null,
    leaderCode: leader?.code ?? null,
    zones: zoneRows.map((z) => ({ name: z.name, region: z.region })),
  };
}

/** 월드맵 50구역 + 소유 길드명/집행관 닉(중립=null). 읽기전용 뷰어용. */
export async function getWorldmapZones(serverId: number) {
  const ownerGuild = guilds;
  return db
    .select({
      id: zones.id,
      region: zones.region,
      name: zones.name,
      mapX: zones.mapX,
      mapY: zones.mapY,
      ownerGuildId: zones.ownerGuildId,
      ownerGuildName: ownerGuild.name,
      ownerEmblemUrl: ownerGuild.emblemUrl,
      ownerEmblemColor: ownerGuild.emblemColor,
      executorUserId: zones.executorUserId,
      executorNickname: characters.nickname,
      // 집행관 프로필 링크용(2026-07-21) — 구역 팝업에서 클릭 → /u/[code] 이동.
      executorCode: profiles.publicCode,
      taxDiamond: zones.taxDiamond,
      taxBonus: zones.taxBonus, // 독점 세금 보너스 배율(B안) — 세율 표시용
      abandonedDay: zones.abandonedDay, // 방치 구역(0180) — 세율 계산(구역 수·완전장악) 제외 표시용
      lastTaxCollectedAt: zones.lastTaxCollectedAt,
      capturedAt: zones.capturedAt, // 수금 타이머(습득 후 쿨다운) 계산용
      // 거주 인원 — 이 구역을 거주지로 둔 유저 수(상관 서브쿼리, executor 조인과 별개 스코프).
      residentCount: sql<number>`(select count(*)::int from characters rc where rc.residence_zone_id = ${zones.id})`,
    })
    .from(zones)
    .leftJoin(ownerGuild, eq(ownerGuild.id, zones.ownerGuildId))
    .leftJoin(
      characters,
      and(eq(characters.userId, zones.executorUserId), eq(characters.serverId, zones.serverId)),
    )
    .leftJoin(profiles, eq(profiles.id, zones.executorUserId))
    .where(eq(zones.serverId, serverId))
    .orderBy(zones.id);
}

/** 구역 인접 간선(무방향, 정규형 a<b) — 지도 연결선·인접 공격 규칙 표시용. */
export async function getZoneAdjacency(serverId: number): Promise<{ a: number; b: number }[]> {
  const rows = await db
    .select({ a: zoneAdjacency.zoneA, b: zoneAdjacency.zoneB })
    .from(zoneAdjacency)
    .innerJoin(zones, and(eq(zones.id, zoneAdjacency.zoneA), eq(zones.serverId, serverId)));
  return rows;
}

/**
 * 길드가 공격 가능한 구역 id 목록 — 소유 구역에 인접한 비소유 구역.
 *  소유 구역이 0개면 모든 구역 공격 가능(첫 상륙 자유). 배치 UI 필터용(서버 검증과 동일 규칙).
 */
export async function getAttackableZoneIds(guildId: bigint, serverId: number): Promise<number[]> {
  const owned = await db.select({ id: zones.id }).from(zones).where(eq(zones.ownerGuildId, guildId));
  if (owned.length === 0) {
    const all = await db.select({ id: zones.id }).from(zones).where(eq(zones.serverId, serverId));
    return all.map((z) => z.id); // 첫 상륙 자유
  }
  const ownedIds = owned.map((o) => o.id);
  const ownedSet = new Set(ownedIds);
  const adj = await db
    .select({ a: zoneAdjacency.zoneA, b: zoneAdjacency.zoneB })
    .from(zoneAdjacency)
    .where(or(inArray(zoneAdjacency.zoneA, ownedIds), inArray(zoneAdjacency.zoneB, ownedIds)));
  const set = new Set<number>();
  for (const e of adj) {
    if (ownedSet.has(e.a)) set.add(e.b);
    if (ownedSet.has(e.b)) set.add(e.a);
  }
  // 중립 구역(소유 없음)·방치 판정 구역(abandoned_day, 0180)은 인접 무관 공격 가능(서버 assertAttackable과 동일 규칙).
  const neutral = await db
    .select({ id: zones.id })
    .from(zones)
    .where(and(eq(zones.serverId, serverId), or(isNull(zones.ownerGuildId), isNotNull(zones.abandonedDay))));
  for (const z of neutral) set.add(z.id);
  for (const id of ownedIds) set.delete(id); // 자기 소유는 공격 대상 아님
  return [...set];
}

/** 구역의 최근 점령 전투 id(없으면 null) — 전투 기록 페이지 진입용. 공개된(published) 전투만. */
export async function getZoneLatestBattleId(zoneId: number) {
  const [b] = await db
    .select({ id: conquestBattles.id })
    .from(conquestBattles)
    // 23:00 정산분은 24:00 공개 전까지 비노출(published_at IS NULL) — 지연 공개(§5.8).
    .where(and(eq(conquestBattles.zoneId, zoneId), isNotNull(conquestBattles.publishedAt)))
    .orderBy(desc(conquestBattles.battleKstDay))
    .limit(1);
  return b?.id ?? null;
}

/** 점령 전투 1건(id) — 상세 전투 기록 페이지용. 구역/지역/승자(문양) + finale jsonb. 공개 읽기. */
export async function getConquestBattleById(id: bigint) {
  const [b] = await db
    .select({
      id: conquestBattles.id,
      serverId: conquestBattles.serverId,
      battleKstDay: conquestBattles.battleKstDay,
      zoneId: conquestBattles.zoneId,
      zoneName: zones.name,
      zoneRegion: zones.region,
      winnerGuildId: conquestBattles.winnerGuildId,
      winnerName: guilds.name,
      winnerEmblemUrl: guilds.emblemUrl,
      finale: conquestBattles.finale,
    })
    .from(conquestBattles)
    .innerJoin(zones, eq(zones.id, conquestBattles.zoneId))
    .leftJoin(guilds, eq(guilds.id, conquestBattles.winnerGuildId))
    // 공개 전(published_at IS NULL) 전투는 직접 id 접근으로도 비노출(지연 공개·§5.8).
    .where(and(eq(conquestBattles.id, id), isNotNull(conquestBattles.publishedAt)))
    .limit(1);
  return b ?? null;
}

/** 점령전 배치 보드(임원 배치/전원 조회) — 길드원별 현재 배치·집행관 + 구역 목록(픽커). */
export async function getDeployBoard(
  guildId: bigint,
  gServerId: number,
  opts: { onlyUserId?: string; maxRank?: number } = {},
) {
  // onlyUserId — 배치 정보 공개 범위(0204 · 0244)가 'RN 이상'인 길드에서 그에 못 미치는 길드원. 처음부터 **본인 행만** 읽는다:
  // 남의 배치를 읽었다가 지우는 것보다 안전하고, 길드원 전원의 장비를 읽어 전투력을 계산하는 비용도 없다.
  // 빈 문자열이 '제한 없음'으로 새면 전원이 읽힌다 — 값이 넘어왔는지만 본다(빈 값은 uuid 변환에서 실패해 닫힌 쪽으로 떨어진다).
  const onlyMe = opts.onlyUserId !== undefined ? sql`and gm.user_id = ${opts.onlyUserId}::uuid` : sql``;
  // maxRank — 등급별('rank') 공개에서 보는 사람 등급 **이하**의 행만 읽는다(길드장 5 · 부길드장 4 · 길드원 rank, rankOf와 같은 셈).
  // 지도 라벨 인원·전투력·현황 집계가 전부 이 행들로만 계산되고, 숨긴 사람의 장비도 읽지 않는다.
  const upTo =
    opts.maxRank !== undefined
      ? sql`and (case gm.role when 'leader' then 5 when 'vice' then 4 else gm.rank end) <= ${opts.maxRank}`
      : sql``;
  // 잠금 시간(23:00~23:59)엔 다음 전투(빈 보드) 대신 진행 중(오늘) 전투 배치를 그대로 노출.
  // 클라(DeployBoard)는 이미 자체 시계로 '진행 중·읽기전용'을 표시 → 여기선 데이터만 맞춤.
  const battleKstDay = isConquestLocked() ? kstDateString() : nextBattleKstDay();
  const members = (await db.execute(sql`
    select gm.user_id::text uid, c.nickname, gm.role::text mrole, gm.rank mrank,
           d.zone_id dep_zone_id, dz.name dep_zone_name, d.role::text dep_role,
           ez.id exec_zone_id, ez.name exec_zone_name
    from guild_members gm
    join characters c on c.user_id = gm.user_id and c.server_id = gm.server_id
    left join guild_battle_deployments d on d.user_id = gm.user_id and d.server_id = gm.server_id and d.battle_kst_day = ${battleKstDay}
    left join zones dz on dz.id = d.zone_id
    left join zones ez on ez.executor_user_id = gm.user_id and ez.server_id = gm.server_id
    where gm.guild_id = ${guildId} ${onlyMe} ${upTo}
    order by case gm.role when 'leader' then 0 when 'vice' then 1 else 2 end, gm.rank desc, c.nickname
  `)) as unknown as DeployBoardMember[];

  const zoneRows = await db
    .select({
      id: zones.id,
      name: zones.name,
      region: zones.region,
      mapX: zones.mapX,
      mapY: zones.mapY,
      ownerGuildId: zones.ownerGuildId,
      ownerEmblemUrl: guilds.emblemUrl,
    })
    .from(zones)
    .leftJoin(guilds, eq(guilds.id, zones.ownerGuildId))
    .where(eq(zones.serverId, gServerId))
    .orderBy(zones.id);

  // 길드원 전투력 — 보유 장비 1쿼리 → combatPowerFromOwned. userId→전투력.
  const ids = members.map((m) => m.uid);
  const combat: Record<string, number> = {};
  if (ids.length) {
    const eqRows = await db
      .select({
        uid: userEquipment.userId,
        cid: userEquipment.catalogItemId,
        el: userEquipment.enhanceLevel,
        tl: userEquipment.transcendLevel,
      })
      .from(userEquipment)
      .where(and(eq(userEquipment.serverId, gServerId), inArray(userEquipment.userId, ids)));
    const owned = new Map<string, { catalogItemId: number; enhanceLevel: number; transcendLevel: number }[]>();
    for (const r of eqRows) {
      (owned.get(r.uid) ?? owned.set(r.uid, []).get(r.uid)!).push({
        catalogItemId: r.cid,
        enhanceLevel: r.el,
        transcendLevel: r.tl,
      });
    }
    for (const id of ids) combat[id] = combatPowerFromOwned(owned.get(id) ?? []);
  }

  return { battleKstDay, members, zones: zoneRows, combat };
}

type EquippedIcon = {
  slot: 'weapon' | 'armor' | 'accessory';
  code: string;
  enhance: number;
  /** 초월 등급 — CSS 보더 색(rarityBorderStyle)용. */
  transcendLevel: number;
  catalogItemId: number;
  /** 해방 등수(강화랭킹 1~3위) — TranscendSprite 후광. 미해방=null. */
  championRank: number | null;
};

/**
 * 길드원 리치 목록 — 아바타·장착 3종·전투력/최고강화/합산강화/기여도. 정렬은 클라에서.
 * 멤버 기본(아바타) 1쿼리 + 보유 장비 1쿼리(전 멤버) → 앱에서 메트릭·장착 산출.
 */
export async function getGuildMembersRich(guildId: bigint) {
  const base = await db
    .select({
      userId: guildMembers.userId,
      serverId: guildMembers.serverId,
      nickname: characters.nickname,
      publicCode: profiles.publicCode,
      role: guildMembers.role,
      /** 길드원 등급 R1~R3(0244) — 목록 그룹 · 관리 시트. */
      rank: guildMembers.rank,
      /** 부길드장 권한 비트마스크(0142) — 목록에서 '권한 N/11' 배지로 보여준다. */
      permissions: guildMembers.permissions,
      contribution: guildMembers.contributionPoints,
      // 오늘 기여 파생용 — 기여도는 기부가 유일한 소스라 일일 카운터×티어 XP로 정확 계산(별도 로그 불필요).
      dailyDonationCount: guildMembers.dailyDonationCount,
      lastDonationKstDay: guildMembers.lastDonationKstDay,
      lastSeenAt: characters.lastSeenAt,
      // 아바타는 항상 정면(south) — 8방향 미사용.
      avatar: sql<string | null>`${userProfiles.rotations} ->> 'south'`,
    })
    .from(guildMembers)
    .innerJoin(profiles, eq(profiles.id, guildMembers.userId))
    .innerJoin(
      characters,
      and(eq(characters.userId, guildMembers.userId), eq(characters.serverId, guildMembers.serverId)),
    )
    .leftJoin(userProfiles, eq(userProfiles.id, characters.activeProfileId))
    .where(eq(guildMembers.guildId, guildId));

  const ids = base.map((b) => b.userId);
  // 길드는 서버 종속 → 전 멤버 동일 serverId. 장비를 그 서버로 스코프(멀티서버 유저 타서버 장비 합산 방지).
  const serverId = base[0]?.serverId;
  // 해방 등수(강화랭킹 1~3위) — 길드 전 멤버의 '장착' 아이템에 붙이는 후광. 사전계산 스냅샷(codex_champions)에서
  //   멤버 전원 1쿼리로 읽고, 장착 여부는 아래 eqRows에서 거른다(2026-11-06 업데이트 18 성능 정리). 종전엔 장착 장비마다
  //   같은 아이템의 앞선 사람 수를 상관 서브쿼리로 끝까지 세서(길드원 30명이면 90회) 프로덕션 DB 누적 1위 비용이었다.
  //   강화·인벤·/me의 liberatedItemRanks와 같은 원천이라 화면끼리 등수가 어긋나지 않는다(정지 계정 제외도 같다).
  //   장비 조회와 서로 독립이라 함께 보낸다. 타임아웃·실패 시 빈 맵(후광만 생략, 페이지 영향 X).
  const libRank = new Map<string, Map<number, number>>();
  const [eqRows] = await Promise.all([
    ids.length && serverId != null
      ? db
          .select({
            uid: userEquipment.userId,
            cid: userEquipment.catalogItemId,
            el: userEquipment.enhanceLevel,
            tl: userEquipment.transcendLevel,
            eslot: userEquipment.equippedSlot,
            code: catalogItems.code,
            slot: catalogItems.slot,
          })
          .from(userEquipment)
          .innerJoin(catalogItems, eq(catalogItems.id, userEquipment.catalogItemId))
          .where(and(eq(userEquipment.serverId, serverId), inArray(userEquipment.userId, ids)))
      : Promise.resolve([]),
    ids.length && serverId != null
      ? withTimeout(
          db.execute(sql`
            select cc.user_id::text as uid, cc.catalog_item_id as cid, cc.rank
            from codex_champions cc
            where cc.server_id = ${serverId} and cc.user_id = any(${`{${ids.join(',')}}`}::uuid[])
          `),
          3000,
          'guildLiberatedRanks',
        )
          .then((rows) => {
            for (const r of rows as unknown as { uid: string; cid: number; rank: number }[]) {
              const mm = libRank.get(r.uid) ?? libRank.set(r.uid, new Map()).get(r.uid)!;
              mm.set(Number(r.cid), Number(r.rank));
            }
          })
          .catch(() => {
            // 빈 맵 유지 — 후광만 생략.
          })
      : Promise.resolve(),
  ]);

  // uid별 보유 묶기 → 전투력/최고/합산/장착 3종.
  const owned = new Map<string, { catalogItemId: number; enhanceLevel: number; transcendLevel: number }[]>();
  const equipped = new Map<string, EquippedIcon[]>();
  for (const r of eqRows) {
    (owned.get(r.uid) ?? owned.set(r.uid, []).get(r.uid)!).push({
      catalogItemId: r.cid,
      enhanceLevel: r.el,
      transcendLevel: r.tl,
    });
    if (r.eslot) {
      (equipped.get(r.uid) ?? equipped.set(r.uid, []).get(r.uid)!).push({
        slot: r.eslot,
        code: r.code,
        enhance: r.el,
        transcendLevel: r.tl,
        catalogItemId: r.cid,
        championRank: libRank.get(r.uid)?.get(r.cid) ?? null,
      });
    }
  }

  const todayKst = kstDateString();
  return base.map((b) => {
    const own = owned.get(b.userId) ?? [];
    // 오늘 기여 = 오늘 기부한 회차들의 XP 합(KST 자정 리셋). 날짜 다르면 0.
    const donatedToday = b.lastDonationKstDay === todayKst ? b.dailyDonationCount : 0;
    const contributionToday = GUILD_DONATION_TIERS.slice(0, donatedToday).reduce((s, t) => s + t.xp, 0);
    return {
      userId: b.userId,
      nickname: b.nickname,
      publicCode: b.publicCode,
      role: b.role,
      rank: b.rank,
      permissions: b.permissions,
      avatar: b.avatar,
      lastSeenAt: b.lastSeenAt ? b.lastSeenAt.toISOString() : null,
      contribution: Number(b.contribution),
      contributionToday,
      combat: combatPowerFromOwned(own),
      maxEnhance: own.reduce((mx, o) => Math.max(mx, o.enhanceLevel), 0),
      totalEnhance: own.reduce((s, o) => s + o.enhanceLevel, 0),
      equipped: equipped.get(b.userId) ?? [],
    };
  });
}

/** 길드원 목록 — 기여도 내림차순(무임승차 판단·표시용). */
/**
 * 세금 분배용 길드원(2026-07-30) — 누적 기여 + **오늘 기부액**.
 *
 * 분배 판단의 실제 기준이 "오늘 기부했는가"인데(문의 #91) 종전 화면에는 그 값이 없어
 * 구성원 화면과 왕복해야 했다. 오늘 기여는 기부가 유일한 소스라 일일 카운터 × 티어 XP로
 * 정확히 복원된다(별도 로그 불필요) — getGuildMembersRich와 같은 방식.
 */
export async function getDistributeMembers(guildId: bigint) {
  const rows = await db
    .select({
      userId: guildMembers.userId,
      role: guildMembers.role,
      rank: guildMembers.rank,
      nickname: characters.nickname,
      contribution: guildMembers.contributionPoints,
      dailyDonationCount: guildMembers.dailyDonationCount,
      lastDonationKstDay: guildMembers.lastDonationKstDay,
    })
    .from(guildMembers)
    .innerJoin(
      characters,
      and(eq(characters.userId, guildMembers.userId), eq(characters.serverId, guildMembers.serverId)),
    )
    .where(eq(guildMembers.guildId, guildId))
    .orderBy(desc(guildMembers.contributionPoints));

  const todayKst = kstDateString();
  return rows.map((r) => {
    const donatedToday = r.lastDonationKstDay === todayKst ? r.dailyDonationCount : 0;
    return {
      userId: r.userId,
      nickname: r.nickname ?? '플레이어',
      role: r.role,
      // 길드원 등급(R1~R3) — 분배 화면에서 등급별로 나눠 줄 때 보이게(10-26 베르 #LtsIfpJb 건의).
      rank: r.rank,
      contribution: Number(r.contribution),
      todayDonation: GUILD_DONATION_TIERS.slice(0, donatedToday).reduce((n, t) => n + t.xp, 0),
    };
  });
}

export async function getGuildMembers(guildId: bigint) {
  return db
    .select({
      userId: guildMembers.userId,
      role: guildMembers.role,
      contributionPoints: guildMembers.contributionPoints,
      joinedAt: guildMembers.joinedAt,
      nickname: characters.nickname,
    })
    .from(guildMembers)
    .innerJoin(
      characters,
      and(eq(characters.userId, guildMembers.userId), eq(characters.serverId, guildMembers.serverId)),
    )
    .where(eq(guildMembers.guildId, guildId))
    .orderBy(desc(guildMembers.contributionPoints));
}


export type TaxZoneStatus = 'ready' | 'wait' | 'none';
export type TaxCollectZone = {
  id: number;
  name: string;
  region: Region;
  color: string;
  /** 미수금 누적 💎(문자열 — bigint 직렬화). */
  tax: string;
  executorUserId: string | null;
  executorNickname: string | null;
  /** ready = 지금 수금 가능 · wait = 쿨다운 중이거나 세금 0 · none = 집행관 공석(동결). */
  status: TaxZoneStatus;
  /** 쿨다운 중이면 수금 가능해지는 시각(ms) — 공석 구역도 시간은 흐르므로 채운다. 쿨다운이 아니면 null. */
  readyAt: number | null;
};

/**
 * 세금 수금 화면(2026-09-08, /guild/distribute 수금 탭) — 길드 점령지 전부를 수금 상태와 함께.
 * 정렬은 수금 가능 → 대기(가까운 순) → 집행관 공석. 판정은 collect.ts와 같은 네 조건.
 */
export async function getTaxCollectView(guildId: bigint, serverId: number) {
  const since48 = taxCooldown48SinceMs();
  const rows = await db
    .select({
      id: zones.id,
      name: zones.name,
      region: zones.region,
      tax: zones.taxDiamond,
      executorUserId: zones.executorUserId,
      executorNickname: characters.nickname,
      lastAt: zones.lastTaxCollectedAt,
      capturedAt: zones.capturedAt,
    })
    .from(zones)
    .leftJoin(
      characters,
      and(eq(characters.userId, zones.executorUserId), eq(characters.serverId, zones.serverId)),
    )
    .where(and(eq(zones.serverId, serverId), eq(zones.ownerGuildId, guildId)))
    .orderBy(zones.id);

  const now = Date.now();
  const list: TaxCollectZone[] = rows.map((r) => {
    const region = r.region as Region;
    // 서버(collect.ts)와 같은 판정 — 습득·직전 수금 쿨다운을 각자의 길이(시작 시각 기준 72h/48h)로 끝낸 뒤 늦은 쪽.
    const readyAt = taxReadyAtMs(r.capturedAt?.getTime() ?? null, r.lastAt?.getTime() ?? null, since48);
    const cooling = readyAt != null && readyAt > now;
    let status: TaxZoneStatus;
    if (!r.executorUserId) status = 'none';
    else if (!cooling && r.tax > 0n) status = 'ready';
    else status = 'wait';
    return {
      id: r.id,
      name: r.name,
      region,
      color: REGION_META[region]?.color ?? '#a1a1aa',
      tax: r.tax.toString(),
      executorUserId: r.executorUserId,
      executorNickname: r.executorNickname ?? null,
      status,
      readyAt: cooling ? readyAt : null,
    };
  });
  const order: Record<TaxZoneStatus, number> = { ready: 0, wait: 1, none: 2 };
  list.sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    if (a.status === 'wait') return (a.readyAt ?? Infinity) - (b.readyAt ?? Infinity) || a.id - b.id;
    if (a.status === 'ready') return Number(BigInt(b.tax) - BigInt(a.tax)) || a.id - b.id;
    return a.id - b.id;
  });
  const sum = (st: TaxZoneStatus) => list.filter((z) => z.status === st).reduce((n, z) => n + BigInt(z.tax), 0n);
  return {
    zones: list,
    readyCount: list.filter((z) => z.status === 'ready').length,
    readySum: sum('ready').toString(),
    waitCount: list.filter((z) => z.status === 'wait').length,
    waitSum: sum('wait').toString(),
    noneCount: list.filter((z) => z.status === 'none').length,
    noneSum: sum('none').toString(),
  };
}
