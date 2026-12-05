import 'server-only';

import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { adminActions } from '@/lib/db/schema/ops';
import { WORLD_BOSS_STAY_MS, drawWorldBossTraits, worldBossWeakPerSlot } from '@/lib/game/guild/balance';
import { DEFAULT_WORLD_BOSS_KIND, type WorldBossKindCode, worldBossIsGuild, worldBossIsSolo, worldBossKind, worldBossName } from './bosses';
import { TOWER_POOL_PER_SLOT } from '@/lib/game/balance';
import { drawPool } from '@/lib/game/tower/engine';
import { kstDateString } from '@/lib/kst';

import { activateDueBosses } from './spawn';
import { cryptoRand, drawWeakForNewBoss, loadCatalogBySlot } from './weak-server';
import { drawWorldBossWeak } from './weak';
import { GUILD_PARTS, GUILD_REC_PER_SLOT } from './guild';

/**
 * 관리자 소환(docs/WORLD-BOSS.md §1, 10-11 사용자): 자동 추첨 없이 관리자가 구역을 지정해 **즉시** 또는 **예약**으로 소환한다.
 *  · 구역당 출현 중/예정은 한 마리(구역 행 FOR UPDATE + 같은 트랜잭션 검사).
 *  · 머무는 동안 겹치는 보스가 이미 있으면(동시에 2마리) allowOverlap 없이는 OVERLAP으로 멈춰 화면이 한 번 더 묻는다.
 *  · 즉시 소환은 '예정' 행을 넣고 바로 activateDueBosses를 돌려 출현 처리(월드 피드·주인 길드 푸시)를 크론과 같은 경로로 탄다.
 *  · 예약 취소는 '예정'일 때만(출현 전엔 원정대가 생길 수 없다).
 */

const HOUR = 60 * 60 * 1000;
/** 예약은 30일 안쪽까지만 — 그 너머는 입력 실수로 본다. */
export const WORLD_BOSS_SCHEDULE_MAX_MS = 30 * 24 * HOUR;

export type AdminBossRow = {
  id: string;
  serverId: number;
  zoneId: number;
  zoneName: string;
  region: string;
  bossCode: string;
  bossName: string;
  status: 'scheduled' | 'active' | 'left';
  stage: number;
  spawnAt: string;
  leaveAt: string;
  ownerName: string | null;
  traits: string[];
};
export type AdminZoneRow = {
  id: number;
  name: string;
  region: string;
  /** 세계지도 좌표(%) — 관리자 지도에서 게임 지도와 같은 자리에 찍는다. */
  mapX: number;
  mapY: number;
  ownerName: string | null;
  ownerEmblemUrl: string | null;
  ownerEmblemColor: string | null;
  /** 주인 길드 인원 — 소환 화면의 '원정대 최대 N팀 · 참가 상한 N명' 참고용(10-11 사용자). 주인 없으면 0. */
  ownerMembers: number;
  busy: boolean;
};
export type AdminWorldBossBoard = { serverId: number; zones: AdminZoneRow[]; bosses: AdminBossRow[] }[];

/** 관리자 화면 데이터 — 서버마다 구역(주인·보스 유무)과 보스(출현 중·예정 전부 + 최근 종료 5). */
export async function adminWorldBossBoard(serverIds: number[]): Promise<AdminWorldBossBoard> {
  const out: AdminWorldBossBoard = [];
  for (const serverId of serverIds) {
    const [zones, bosses] = await Promise.all([
      db.execute(sql`
        select z.id, z.name, z.region::text as region, z.map_x, z.map_y, g.name as owner_name, g.emblem_url as owner_emblem, g.emblem_color as owner_color,
               exists (select 1 from world_bosses b where b.zone_id = z.id and b.status in ('scheduled', 'active')) as busy,
               (select count(*)::int from guild_members gm where gm.guild_id = z.owner_guild_id and gm.server_id = z.server_id) as owner_members
          from zones z left join guilds g on g.id = z.owner_guild_id
         where z.server_id = ${serverId}
         order by z.region, z.name`) as unknown as Promise<{ id: number; name: string; region: string; map_x: number | string; map_y: number | string; owner_name: string | null; owner_emblem: string | null; owner_color: string | null; busy: boolean; owner_members: number }[]>,
      db.execute(sql`
        (select b.id::text as id, b.zone_id, z.name as zone_name, b.region::text as region, b.boss_code::text as boss_code, b.status, b.stage, b.spawn_at, b.leave_at, g.name as owner_name, b.traits
           from world_bosses b join zones z on z.id = b.zone_id left join guilds g on g.id = z.owner_guild_id
          where b.server_id = ${serverId} and b.status in ('scheduled', 'active'))
        union all
        (select b.id::text as id, b.zone_id, z.name as zone_name, b.region::text as region, b.boss_code::text as boss_code, b.status, b.stage, b.spawn_at, b.leave_at, g.name as owner_name, b.traits
           from world_bosses b join zones z on z.id = b.zone_id left join guilds g on g.id = b.settled_guild_id
          where b.server_id = ${serverId} and b.status = 'left'
          order by b.leave_at desc limit 5)
        order by spawn_at desc`) as unknown as Promise<{ id: string; zone_id: number; zone_name: string; region: string; boss_code: string; status: AdminBossRow['status']; stage: number; spawn_at: string | Date; leave_at: string | Date; owner_name: string | null; traits: unknown }[]>,
    ]);
    out.push({
      serverId,
      zones: zones.map((z) => ({ id: z.id, name: z.name, region: z.region, mapX: Number(z.map_x), mapY: Number(z.map_y), ownerName: z.owner_name, ownerEmblemUrl: z.owner_emblem, ownerEmblemColor: z.owner_color, ownerMembers: Number(z.owner_members ?? 0), busy: z.busy })),
      bosses: bosses.map((b) => ({
        id: b.id, serverId, zoneId: b.zone_id, zoneName: b.zone_name, region: b.region, bossCode: b.boss_code, bossName: worldBossName(b.boss_code), status: b.status, stage: Number(b.stage),
        spawnAt: new Date(b.spawn_at).toISOString(), leaveAt: new Date(b.leave_at).toISOString(), ownerName: b.owner_name,
        traits: Array.isArray(b.traits) ? (b.traits as string[]) : [],
      })),
    });
  }
  return out;
}

export type SpawnOverlap = { id: string; zoneName: string; status: 'scheduled' | 'active'; spawnAt: string; leaveAt: string };
export type SpawnResult =
  | { ok: true; bossId: string; status: 'scheduled' | 'active'; zoneName: string; spawnAt: string; leaveAt: string }
  | { ok: false; code: 'ZONE_NOT_FOUND' | 'ZONE_BUSY' | 'SOLO_BUSY' | 'GUILD_BUSY' | 'PAST' | 'TOO_FAR' }
  | { ok: false; code: 'OVERLAP'; overlapping: SpawnOverlap[] }
  /** 떠나는 시각이 점령전 자정 공개 창(23:50~00:10 KST)에 걸림 — allowOverlap(확인)으로 다시 부르면 소환한다. */
  | { ok: false; code: 'NEAR_MIDNIGHT'; leaveAt: string };

export async function spawnWorldBossByAdmin(input: {
  serverId: number;
  zoneId: number;
  /** null = 즉시. */
  spawnAt: Date | null;
  adminUserId: string;
  allowOverlap: boolean;
  /** 보스 종류(레지스트리 코드). 없으면 기본 종류. */
  bossCode?: WorldBossKindCode;
  /** 종료 시각이 자정 공개 창에 걸려도 소환(화면에서 확인을 거친 뒤 true). 겹침 확인(allowOverlap)과는 별개. */
  allowNearMidnight?: boolean;
}): Promise<SpawnResult> {
  const now = new Date();
  // 즉시는 1초 전으로 적어 activateDueBosses(spawn_at <= now())가 바로 집는다.
  const spawnAt = input.spawnAt ?? new Date(now.getTime() - 1000);
  if (input.spawnAt && input.spawnAt.getTime() < now.getTime() - 60_000) return { ok: false, code: 'PAST' };
  if (spawnAt.getTime() > now.getTime() + WORLD_BOSS_SCHEDULE_MAX_MS) return { ok: false, code: 'TOO_FAR' };
  // 머무는 시간은 종류별(길드 토벌 보스 24시간, 12-01) — 없으면 공통 48시간.
  const stayMs = worldBossKind(input.bossCode ?? DEFAULT_WORLD_BOSS_KIND).stayMs ?? WORLD_BOSS_STAY_MS;
  const guild = worldBossIsGuild(input.bossCode);
  const leaveAt = new Date(spawnAt.getTime() + stayMs);
  // 떠나는 시각이 점령전 자정 공개 창(23:50~00:10 KST)에 걸리면 정산 크론(5분 틱)이 공개 뒤에 돌아 새 주인이 전리품을 받을 수 있다(10-11 감사) — 확인을 거쳐야 소환.
  const kstMin = ((leaveAt.getTime() + 9 * HOUR) % (24 * HOUR)) / 60000;
  // 길드 토벌 보스는 구역 주인과 무관해 이 확인이 필요 없다.
  if (!guild && (kstMin >= 23 * 60 + 50 || kstMin < 10) && !input.allowNearMidnight) return { ok: false, code: 'NEAR_MIDNIGHT', leaveAt: leaveAt.toISOString() };

  const result = await db.transaction(async (tx): Promise<SpawnResult> => {
    // 서버 단위 잠금(10-11 사용자) — 어드민 화면을 둘 열고 다른 구역에 동시에 소환해도 겹침 확인을 차례로 거친다. 구역 행 잠금은 같은 구역 경쟁용.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'wb-spawn:' + input.serverId}, 0))`);
    const [zone] = (await tx.execute(sql`
      select z.id, z.name, z.region::text as region, z.owner_guild_id::text as owner
        from zones z where z.id = ${input.zoneId} and z.server_id = ${input.serverId} for update`)) as unknown as { id: number; name: string; region: string; owner: string | null }[];
    if (!zone) return { ok: false, code: 'ZONE_NOT_FOUND' };
    const live = (await tx.execute(sql`
      select b.id::text as id, b.zone_id, z.name as zone_name, b.status, b.spawn_at, b.leave_at
        from world_bosses b join zones z on z.id = b.zone_id
       where b.server_id = ${input.serverId} and b.status in ('scheduled', 'active')
         and b.spawn_at < ${leaveAt.toISOString()}::timestamptz and b.leave_at > ${spawnAt.toISOString()}::timestamptz
       order by b.spawn_at`)) as unknown as { id: string; zone_id: number; zone_name: string; status: 'scheduled' | 'active'; spawn_at: string | Date; leave_at: string | Date }[];
    // 구역당 출현 중·예정은 하나(10-11 사용자: 시간이 겹치지 않는 예약도 같은 구역엔 둘 수 없다).
    const inZone = (await tx.execute(sql`select 1 as x from world_bosses where server_id = ${input.serverId} and zone_id = ${input.zoneId} and status in ('scheduled', 'active') limit 1`)) as unknown as unknown[];
    if (inZone.length > 0) return { ok: false, code: 'ZONE_BUSY' };
    // 개인 보스(여왕)는 서버에 한 번에 하나만(출현 중·예정 포함, 11-14 사용자) — 재도전 구매·무료 판이 '하루 기준'으로 자연스럽게 맞도록.
    if (worldBossIsSolo(input.bossCode)) {
      const soloLive = (await tx.execute(sql`select 1 as x from world_bosses where server_id = ${input.serverId} and pool is not null and status in ('scheduled', 'active') limit 1`)) as unknown as unknown[];
      if (soloLive.length > 0) return { ok: false, code: 'SOLO_BUSY' };
    }
    // 길드 토벌 보스(0257)도 서버에 한 번에 하나(출현 중·예정 포함) — 공격 기회(보스마다 2번)·머리별 순위가 한 마리 기준.
    if (guild) {
      const guildLive = (await tx.execute(sql`select 1 as x from world_bosses where server_id = ${input.serverId} and boss_code = ${input.bossCode} and status in ('scheduled', 'active') limit 1`)) as unknown as unknown[];
      if (guildLive.length > 0) return { ok: false, code: 'GUILD_BUSY' };
    }
    if (live.length > 0 && !input.allowOverlap) {
      return {
        ok: false,
        code: 'OVERLAP',
        overlapping: live.map((b) => ({ id: b.id, zoneName: b.zone_name, status: b.status, spawnAt: new Date(b.spawn_at).toISOString(), leaveAt: new Date(b.leave_at).toISOString() })),
      };
    }
    // 특성(0~2개)과 약점 묶음은 소환 때 고정(§3) — 약점 수는 특성을 따른다.
    // 개인 보스(0253)는 특성·약점 대신 부위별 요구 장비(탑 규칙, 부위당 TOWER_POOL_PER_SLOT개)를 뽑는다.
    const solo = worldBossIsSolo(input.bossCode);
    // 길드 토벌 보스는 특성·약점·요구 장비가 없다.
    const traits = solo || guild ? [] : drawWorldBossTraits(cryptoRand);
    // 길드 토벌 보스(12-04): 약점 대신 머리마다 추천 장비 묶음 하나씩(GUILD_PARTS 순서 5묶음, 부위별 GUILD_REC_PER_SLOT개) — weak 칼럼에 함께 둔다.
    const weak = solo
      ? []
      : guild
        ? await (async () => {
            const catalog = await loadCatalogBySlot(tx);
            return GUILD_PARTS.map(() => drawWorldBossWeak(catalog, cryptoRand, GUILD_REC_PER_SLOT)[0]!);
          })()
        : await drawWeakForNewBoss(tx, worldBossWeakPerSlot(traits));
    const pool = solo ? drawPool((await loadCatalogBySlot(tx)) as { weapon: string[]; armor: string[]; accessory: string[] }, () => Math.floor(cryptoRand() * 10000), TOWER_POOL_PER_SLOT) : null;
    if (pool && (pool.weapon.length === 0 || pool.armor.length === 0 || pool.accessory.length === 0)) throw new Error('world boss solo pool empty');
    const [ins] = (await tx.execute(sql`
      insert into world_bosses (server_id, zone_id, region, boss_code, kst_day, spawn_at, leave_at, status, spawn_owner_guild_id, weak, traits, pool, avatar_strict)
      values (${input.serverId}, ${zone.id}, ${zone.region}, ${input.bossCode ?? DEFAULT_WORLD_BOSS_KIND}, ${kstDateString(spawnAt)}::date,
              ${input.spawnAt ? sql`${spawnAt.toISOString()}::timestamptz` : sql`now()`},
              ${input.spawnAt ? sql`${leaveAt.toISOString()}::timestamptz` : sql`now() + ${stayMs} * interval '1 millisecond'`}, 'scheduled',
              ${zone.owner}::bigint, ${JSON.stringify(weak)}::jsonb, ${JSON.stringify(traits)}::jsonb, ${pool ? JSON.stringify(pool) : null}::jsonb, true)
      returning id::text as id, spawn_at, leave_at`)) as unknown as { id: string; spawn_at: string | Date; leave_at: string | Date }[]; // 즉시 소환은 DB 시계(now())로 — 앱 시계가 빠르면 바로 이어지는 출현 처리가 못 집었다(10-11 재검사)
    await tx.insert(adminActions).values({
      adminUserId: input.adminUserId,
      action: 'world_boss_spawn',
      targetType: 'world_boss',
      targetId: ins!.id,
      payload: { serverId: input.serverId, zoneId: zone.id, zoneName: zone.name, immediate: !input.spawnAt, spawnAt: spawnAt.toISOString(), leaveAt: leaveAt.toISOString(), overlapped: live.length, traits },
    });
    return { ok: true, bossId: ins!.id, status: 'scheduled', zoneName: zone.name, spawnAt: new Date(ins!.spawn_at).toISOString(), leaveAt: new Date(ins!.leave_at).toISOString() };
  });
  if (result.ok && !input.spawnAt) {
    // 즉시 소환 — 출현 처리(월드 피드·푸시)는 크론과 같은 함수로. 실패해도 다음 크론 틱(5분)이 집는다.
    await activateDueBosses(input.serverId, { onlyBossIds: [result.bossId] }).catch((e) => console.warn('[world-boss] admin immediate activate failed', result.bossId, e));
    return { ...result, status: 'active' };
  }
  return result;
}

/** 예약 취소 — '예정'일 때만 행을 지운다(출현 전엔 원정대·약점 공개가 없다). 지운 행이 없으면 false. */
export async function cancelScheduledWorldBoss(input: { serverId: number; bossId: string; adminUserId: string }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = (await tx.execute(sql`
      delete from world_bosses where id = ${input.bossId}::bigint and server_id = ${input.serverId} and status = 'scheduled'
      returning id::text as id, zone_id, spawn_at`)) as unknown as { id: string; zone_id: number; spawn_at: string | Date }[];
    if (rows.length === 0) return false;
    await tx.insert(adminActions).values({
      adminUserId: input.adminUserId,
      action: 'world_boss_cancel',
      targetType: 'world_boss',
      targetId: rows[0]!.id,
      payload: { serverId: input.serverId, zoneId: rows[0]!.zone_id, spawnAt: new Date(rows[0]!.spawn_at).toISOString() },
    });
    return true;
  });
}
