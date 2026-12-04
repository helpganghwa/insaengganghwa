import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { spawnWorldBossByAdmin } from '@/lib/game/world-boss/admin';
import { WorldBossError } from '@/lib/game/world-boss/errors';
import { getGuildBossDetail } from '@/lib/game/world-boss/guild-queries';
import { guildStep } from '@/lib/game/world-boss/guild-server';
import { settleLeftBosses } from '@/lib/game/world-boss/spawn';

import { endTestDb, sql, testDb } from '../db';

/**
 * 길드 쟁탈 월드보스(0257·0258) 통합 테스트(스테이징 DB) — 테스트 계정(테스트 길드 1375)과 다른 길드원 한 명이
 * 급류 공격을 한 타씩 치고(공격 5타 → 급류 → 멈춤·반격), 자정 확정·물안개·정산(끝나지 않은 공격 확정 → 길드 세금·결과 행·우편)을
 * 실제 표에서 돌린다. 끝나면 되돌린다.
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
    await testDb.execute(sql`delete from guild_audit_log where action='world_boss_loot' and created_at >= ${t0.toISOString()}::timestamptz`);
    if (bossId) await testDb.execute(sql`delete from world_bosses where id=${bossId}::bigint`);
    await endTestDb();
  });

  const step = (uid: string, action: string, part: string, n: number, rand?: () => number) => guildStep(uid, S, bossId, { action, part, step: n }, rand);
  const partDmg = async (gid: string, part: string) =>
    Number((await q<{ d: string }>(sql`select coalesce(sum(damage),0)::text as d from world_boss_guild_parts where boss_id=${bossId}::bigint and guild_id=${gid}::bigint and part=${part}`))[0]!.d);

  it('공격 5타는 한 타씩 바로 확정, 두 번 누름은 그대로, 급류는 멈춰야 확정', async () => {
    let r = await step(T, 'hit', 'crown', 0);
    expect(r.run).toMatchObject({ part: 'crown', status: 'base', step: 1, pending: 0 });
    expect(r.run.base).toHaveLength(1);
    const again = await step(T, 'hit', 'crown', 0);
    expect(again.stale).toBe(true);
    expect(again.run.step).toBe(1);
    for (let n = 1; n < 5; n++) r = await step(T, 'hit', 'ice', n); // 부위는 첫 타 때만 쓴다
    expect(r.run).toMatchObject({ part: 'crown', status: 'push', step: 5 });
    const base = r.run.base.reduce((a, h) => a + h.d, 0);
    expect(r.run.banked).toBe(base);
    expect(await partDmg(myGuild, 'crown')).toBe(base);
    const [tj] = await q<{ a: string; b: string }>(sql`select jsonb_typeof(hits) as a, jsonb_typeof(extra) as b from world_boss_guild_hits where id=${r.run.id}::bigint`);
    expect(tj).toEqual({ a: 'array', b: 'array' });

    r = await step(T, 'more', '', 5, () => 0.5); // 성공(97%)·폭 1.0·치명 없음
    expect(r.run.status).toBe('push');
    expect(r.run.pending).toBeGreaterThan(0);
    expect(await partDmg(myGuild, 'crown')).toBe(base); // 급류는 아직 확정 전
    const pend = r.run.pending;
    r = await step(T, 'stop', '', 6);
    expect(r.run).toMatchObject({ status: 'done', ended: 'stop', pending: 0, banked: base + pend });
    expect(await partDmg(myGuild, 'crown')).toBe(base + pend);
    expect((await step(T, 'more', '', 7)).stale).toBe(true);
    const [b] = await q<{ total: string }>(sql`select total_damage::text as total from world_bosses where id=${bossId}::bigint`);
    expect(Number(b!.total)).toBe(base + pend);
    const d = await getGuildBossDetail(bossId, S, T);
    expect(d?.me).toMatchObject({ guildId: myGuild, attacksLeft: 1 }); // 보스마다 2번(12-04)
    expect(d?.me?.current).toBeNull(); // 끝난 공격은 '진행 중'이 아니다
    expect(d?.guildRuns.find((g) => g.userId === T)).toMatchObject({ part: 'crown', baseDone: 5, extraDone: 1, banked: base + pend });
    expect(d?.parts.find((p) => p.part === 'crown')?.standings[0]).toMatchObject({ guildId: myGuild, rank: 1 });
  }, 30_000);

  it('같은 날 두 번째 공격 · 반격이면 쌓인 급류만 잃는다(공격 5타는 남음) · 세 번째는 막힌다', async () => {
    const before = await partDmg(myGuild, 'stone');
    let r = await step(T, 'hit', 'stone', 0);
    for (let n = 1; n < 5; n++) r = await step(T, 'hit', 'stone', n);
    r = await step(T, 'more', '', 5, () => 0.5);
    const pend = r.run.pending;
    r = await step(T, 'more', '', 6, () => 0.999); // 반격
    expect(r.run).toMatchObject({ status: 'done', ended: 'counter', pending: 0 });
    expect(r.run.extra.at(-1)).toEqual({ x: true, l: pend });
    expect(await partDmg(myGuild, 'stone')).toBe(before + r.run.banked);
    expect(r.run.banked).toBe(r.run.base.reduce((a, h) => a + h.d, 0));
    const [rn] = await q<{ n: number }>(sql`select run_no as n from world_boss_guild_hits where id=${r.run.id}::bigint`);
    expect(rn!.n).toBe(2);
    expect(await code(step(T, 'hit', 'ice', 0))).toBe('NO_ATTACKS');
    expect((await getGuildBossDetail(bossId, S, T))?.me?.attacksLeft).toBe(0);
  }, 30_000);

  it('잘못된 부위·원정대 액션은 막힌다, 카르나스는 서버당 하나', async () => {
    expect(await code(step(T, 'hit', 'tail', 0))).toBe('BAD_REQUEST');
    expect(await code(step(T, 'jump', 'crown', 0))).toBe('BAD_REQUEST');
    // 출현 중 보스가 없는 구역으로(스테이징에 수동 테스트 보스가 떠 있으면 그 구역은 ZONE_BUSY가 먼저 나온다).
    const [{ z }] = await q<{ z: number }>(sql`select z.id as z from zones z where z.server_id = ${S} and z.id <> ${ZONE} and not exists (select 1 from world_bosses b where b.zone_id = z.id and b.status in ('scheduled', 'active')) order by z.id limit 1`);
    const r = await spawnWorldBossByAdmin({ serverId: S, zoneId: z, spawnAt: null, adminUserId: T, allowOverlap: true, allowNearMidnight: true, bossCode: 'hydra_karnas' });
    expect(r).toMatchObject({ ok: false, code: 'GUILD_BUSY' });
  }, 20_000);

  it('하다 나온 공격은 날짜가 바뀌어도 이어 친다(자정 확정 없음), 마감 3시간 전은 물안개', async () => {
    if (!other) return;
    let r = await step(other.uid, 'hit', 'wave', 0);
    for (let n = 1; n < 5; n++) r = await step(other.uid, 'hit', 'wave', n);
    r = await step(other.uid, 'more', '', 5, () => 0.5);
    const total = r.run.banked + r.run.pending;
    await testDb.execute(sql`update world_boss_guild_hits set kst_date = kst_date - 1 where id=${r.run.id}::bigint`);
    const od = await getGuildBossDetail(bossId, S, other.uid);
    expect(od?.me?.current).toMatchObject({ id: r.run.id, status: 'push' }); // 어제 시작한 공격도 그대로 진행 중
    r = await step(other.uid, 'stop', '', 6);
    expect(r.run).toMatchObject({ status: 'done', ended: 'stop', banked: total, pending: 0 });
    expect(await partDmg(other.gid, 'wave')).toBe(total);

    await testDb.execute(sql`update world_bosses set leave_at = now() + interval '2 hours' where id=${bossId}::bigint`);
    const d = await getGuildBossDetail(bossId, S, T);
    expect(d?.fogged).toBe(true);
    expect(d?.ranking).toEqual([]);
    for (const p of d!.parts) expect(p.standings.every((s) => s.guildId === myGuild && s.rank === null)).toBe(true);
    await testDb.execute(sql`update world_bosses set leave_at = now() + interval '1 day' where id=${bossId}::bigint`);
  }, 30_000);

  it('정산 — 끝나지 않은 공격 확정 → 서버 페이즈 × 💎1,500 📦150을 점수 비율로 길드 세금에, 결과 행·우편', async () => {
    let open: Awaited<ReturnType<typeof step>> | null = null;
    if (other) {
      open = await step(other.uid, 'hit', 'stone', 0);
      for (let n = 1; n < 5; n++) open = await step(other.uid, 'hit', 'stone', n);
      open = await step(other.uid, 'more', '', 5, () => 0.5);
    }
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
    const mails = await q<{ title: string; body: string }>(sql`select title, body from mailbox where user_id=${T}::uuid and type='world_boss' and created_at >= ${t0.toISOString()}::timestamptz and title like '오두룡 카르나스%'`);
    expect(mails).toHaveLength(1);
    // 우편(12-04 점검): 머리별 순위·참여 인원·📦 '개' 표기, '종합 N위'·세금 메뉴 안내 없음.
    expect(mails[0]!.title).toBe('오두룡 카르나스 토벌 결과');
    expect(mails[0]!.body).toMatch(/우리 길드 머리별 순위: .+ \d+위/);
    expect(mails[0]!.body).toMatch(/길드 세금으로 💎[\d,]+, 📦[\d,]+개를 받았어요\.$/);
    expect(mails[0]!.body).not.toMatch(/종합|길드 관리/);
    const d = await getGuildBossDetail(bossId, S, T);
    expect(d?.status).toBe('left');
    expect(d?.ranking[0]).toMatchObject({ guildId: myGuild, rank: 1 });
    if (open) {
      const [row] = await q<{ status: string; ended: string; score: string }>(sql`select status, ended, score::text as score from world_boss_guild_hits where id=${open.run.id}::bigint`);
      expect(row).toEqual({ status: 'done', ended: 'settle', score: String(open.run.banked + open.run.pending) });
    }
    expect(await code(step(T, 'hit', 'crown', 0))).toBe('BOSS_NOT_ACTIVE');
  }, 30_000);
});
