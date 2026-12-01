import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { spawnWorldBossByAdmin } from '@/lib/game/world-boss/admin';
import { WorldBossError } from '@/lib/game/world-boss/errors';
import { getGuildBossDetail } from '@/lib/game/world-boss/guild-queries';
import { runGuildAttack } from '@/lib/game/world-boss/guild-server';
import { settleLeftBosses } from '@/lib/game/world-boss/spawn';

import { endTestDb, sql, testDb } from '../db';

/**
 * 길드 쟁탈 월드보스(0257) 통합 테스트(스테이징 DB) — 테스트 계정(테스트 길드 1375)과 다른 길드원 한 명이 각자 공격 →
 * 날짜마다 1번 → 원정대 차단 → 서버당 하나 → 정산(길드 세금 적립·결과 행·우편)을 실제 표에서 돌린다. 끝나면 되돌린다.
 */
const T = process.env.TEST_USER_ID ?? '';
const S = 1;
const ZONE = 4; // 다른 월드보스 DB 테스트(구역 1·2)와 겹치지 않게
const q = async <R,>(s: ReturnType<typeof sql>): Promise<R[]> => (await testDb.execute(s)) as unknown as R[];
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof WorldBossError ? e.code : `THROWN:${(e as Error).message}`;
  }
};

describe.skipIf(!T)('길드 쟁탈 월드보스 — 공격·정산(DB 통합)', () => {
  let bossId = '';
  let myGuild = '';
  let other: { uid: string; gid: string } | null = null;
  const tax: Record<string, { d: string; b: number }> = {};
  const t0 = new Date();

  beforeAll(async () => {
    await testDb.execute(sql`delete from world_bosses where server_id=${S} and kst_day < '2001-01-01'`);
    const [g] = await q<{ gid: string }>(sql`select guild_id::text as gid from guild_members where user_id=${T}::uuid and server_id=${S}`);
    expect(g, '테스트 계정이 길드에 있어야 한다').toBeTruthy();
    myGuild = g!.gid;
    const [o] = await q<{ uid: string; gid: string }>(sql`
      select gm.user_id::text as uid, gm.guild_id::text as gid from guild_members gm
       where gm.server_id=${S} and gm.guild_id <> ${myGuild}::bigint
         and exists (select 1 from user_equipment ue where ue.user_id = gm.user_id and ue.server_id = ${S} and ue.equipped_slot is not null)
       limit 1`);
    other = o ?? null;
    for (const gid of [myGuild, other?.gid].filter(Boolean) as string[]) {
      const [t] = await q<{ d: string; b: number }>(sql`select tax_pool_diamond::text as d, tax_pool_boxes as b from guilds where id=${gid}::bigint`);
      tax[gid] = t!;
    }
    const [b] = await q<{ id: string }>(sql`
      insert into world_bosses (server_id, zone_id, region, boss_code, kst_day, spawn_at, leave_at, status)
      values (${S}, ${ZONE}, 'volcano', 'hydra_karnas', '2000-01-07'::date, now() - interval '1 minute', now() + interval '1 day', 'active')
      returning id::text as id`);
    bossId = b!.id;
  });

  afterAll(async () => {
    for (const [gid, t] of Object.entries(tax)) await testDb.execute(sql`update guilds set tax_pool_diamond=${t.d}::bigint, tax_pool_boxes=${t.b} where id=${gid}::bigint`);
    await testDb.execute(sql`delete from mailbox where type='world_boss' and created_at >= ${t0.toISOString()}::timestamptz and title like '오두룡 카르나스%'`);
    await testDb.execute(sql`delete from guild_audit_logs where action='world_boss_loot' and created_at >= ${t0.toISOString()}::timestamptz`).catch(() => undefined);
    if (bossId) await testDb.execute(sql`delete from world_bosses where id=${bossId}::bigint`);
    await endTestDb();
  });

  it('공격 1번 → 부위 순위·서버 누적, 재전송은 같은 공격, 같은 날 두 번째는 NO_RUNS', async () => {
    const key = crypto.randomUUID();
    const r = await runGuildAttack(T, S, bossId, 'crown', key);
    expect(r.hits).toHaveLength(10);
    expect(r.score).toBe(r.hits.reduce((a, h) => a + h.d, 0));
    expect(r.guildId).toBe(myGuild);
    expect(r.rankBefore).toBeNull();
    expect(r.rankAfter).toBe(1);
    expect(r.partAfter).toBe(r.score);
    const again = await runGuildAttack(T, S, bossId, 'crown', key);
    expect(again.replayed).toBe(true);
    expect(again.hitId).toBe(r.hitId);
    expect(await code(runGuildAttack(T, S, bossId, 'ice', crypto.randomUUID()))).toBe('NO_RUNS');
    const [b] = await q<{ total: string }>(sql`select total_damage::text as total from world_bosses where id=${bossId}::bigint`);
    expect(Number(b!.total)).toBe(r.score);
    const d = await getGuildBossDetail(bossId, S, T);
    expect(d?.me).toMatchObject({ guildId: myGuild, attacksLeftToday: 0 });
    expect(d?.parts.find((p) => p.part === 'crown')?.standings[0]).toMatchObject({ guildId: myGuild, rank: 1 });
  }, 20_000);

  it('잘못된 부위·원정대 액션은 막힌다, 카르나스는 서버당 하나', async () => {
    expect(await code(runGuildAttack(T, S, bossId, 'tail', crypto.randomUUID()))).toBe('BAD_REQUEST');
    const r = await spawnWorldBossByAdmin({ serverId: S, zoneId: ZONE + 1, spawnAt: null, adminUserId: T, allowOverlap: true, allowNearMidnight: true, bossCode: 'hydra_karnas' });
    expect(r).toMatchObject({ ok: false, code: 'GUILD_BUSY' });
  }, 20_000);

  it('정산 — 서버 페이즈 × 💎1,500 📦150을 점수 비율로 길드 세금에, 결과 행·우편', async () => {
    if (other) await runGuildAttack(other.uid, S, bossId, 'stone', crypto.randomUUID());
    // 서버 페이즈가 1 이상이 되게 피해를 보탠다(테스트 계정 전투력이 작아도 정산 경로를 타게).
    await testDb.execute(sql`update world_boss_guild_parts set damage = damage + 30000000 where boss_id=${bossId}::bigint and guild_id=${myGuild}::bigint and part='crown'`);
    await testDb.execute(sql`update world_bosses set leave_at = now() - interval '1 second' where id=${bossId}::bigint`);
    const settled = await settleLeftBosses(S);
    const mine = settled.find((s) => s.id === bossId);
    expect(mine).toBeTruthy();
    expect(mine!.stage).toBeGreaterThan(0);
    const res = await q<{ gid: string; rank: number; diamond: number; boxes: number }>(sql`select guild_id::text as gid, rank, diamond, boxes from world_boss_guild_results where boss_id=${bossId}::bigint order by rank`);
    expect(res[0]!.gid).toBe(myGuild);
    expect(res.every((r) => r.boxes % 3 === 0)).toBe(true);
    expect(res.reduce((a, r) => a + r.diamond, 0)).toBeLessThanOrEqual(mine!.stage * 1500);
    const [t] = await q<{ d: string; b: number }>(sql`select tax_pool_diamond::text as d, tax_pool_boxes as b from guilds where id=${myGuild}::bigint`);
    expect(Number(t!.d) - Number(tax[myGuild]!.d)).toBe(res[0]!.diamond);
    expect(t!.b - tax[myGuild]!.b).toBe(res[0]!.boxes);
    const [m] = await q<{ n: number }>(sql`select count(*)::int as n from mailbox where user_id=${T}::uuid and type='world_boss' and created_at >= ${t0.toISOString()}::timestamptz and title like '오두룡 카르나스%'`);
    expect(m!.n).toBe(1);
    const d = await getGuildBossDetail(bossId, S, T);
    expect(d?.status).toBe('left');
    expect(d?.ranking[0]).toMatchObject({ guildId: myGuild, rank: 1 });
    expect(await code(runGuildAttack(T, S, bossId, 'crown', crypto.randomUUID()))).toBe('BOSS_NOT_ACTIVE');
  }, 30_000);
});
