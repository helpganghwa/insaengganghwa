import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { computeAchievedTitles } from '@/lib/game/titles/judge';

import { endTestDb, sql, testDb } from '../db';

/**
 * 오두룡 카르나스 칭호 14종(2026-12-04) 판정 — 스테이징 DB에 정산된 보스 둘·출현 중 보스 하나와 공격 행·부위 순위를 직접 만들어
 * 판정 쿼리(wbh)가 조건대로 세는지 본다. 끝나면 보스를 지워 공격·부위 행까지 함께 지운다(cascade).
 *
 *  보스 A(정산): 왕관 = 우리 길드 1등 · 번개 = 다른 길드 1등
 *    - 우리가 왕관 공격: 급류 10번 끝까지(ended max)
 *    - 우리가 번개 공격: 급류 3번 성공 뒤 반격, 잃은 급류 20,000(전투력 1,000의 20배)
 *  보스 B(정산): 다섯 머리 모두 우리 길드 1등 — 우리는 물결만 공격, 급류 7번 성공 뒤 멈춤
 *  보스 C(출현 중): 서리 = 우리 길드 1등이지만 아직 정산 전 — 서리 칭호가 나오면 안 된다
 */
const T = process.env.TEST_USER_ID ?? '';
const S = 1;
const q = async <R,>(s: ReturnType<typeof sql>): Promise<R[]> => (await testDb.execute(s)) as unknown as R[];

const ok = (n: number) => Array.from({ length: n }, () => ({ d: 1000, c: false, r: null }));
/** 같은 보스 공격 번호(0259 run_no 유일) — 테스트는 판정 쿼리만 보므로 보스당 2번 제한을 넘겨 쌓아도 된다. */
const runs = new Map<string, number>();
const nextRun = (boss: string) => { const n = (runs.get(boss) ?? 0) + 1; runs.set(boss, n); return n; };
const base5 = JSON.stringify(Array.from({ length: 5 }, () => ({ d: 1000, c: false, r: null })));

describe.skipIf(!T)('오두룡 카르나스 칭호 판정(DB 통합)', () => {
  const bosses: string[] = [];
  let mine = '';
  let other = '';

  beforeAll(async () => {
    await testDb.execute(sql`delete from world_bosses where server_id=${S} and kst_day between '2000-03-01' and '2000-03-31'`);
    const [g] = await q<{ gid: string }>(sql`select guild_id::text as gid from guild_members where user_id=${T}::uuid and server_id=${S}`);
    expect(g, '테스트 계정이 길드에 있어야 한다').toBeTruthy();
    mine = g!.gid;
    const [o] = await q<{ id: string }>(sql`select id::text as id from guilds where server_id=${S} and id <> ${mine}::bigint order by id limit 1`);
    other = o!.id;
    const mk = async (zone: number, day: string, status: 'left' | 'active') => {
      const [b] = await q<{ id: string }>(sql`
        insert into world_bosses (server_id, zone_id, region, boss_code, kst_day, spawn_at, leave_at, status)
        values (${S}, ${zone}, 'volcano', 'hydra_karnas', ${day}::date,
                now() - interval '2 days', ${status === 'left' ? sql`now() - interval '1 day'` : sql`now() + interval '1 day'`}, ${status})
        returning id::text as id`);
      bosses.push(b!.id);
      return b!.id;
    };
    const A = await mk(5, '2000-03-01', 'left');
    const B = await mk(6, '2000-03-02', 'left');
    const C = await mk(7, '2000-03-03', 'active');
    const part = (boss: string, p: string, gid: string, dmg: number) =>
      testDb.execute(sql`insert into world_boss_guild_parts (boss_id, part, guild_id, server_id, damage) values (${boss}::bigint, ${p}, ${gid}::bigint, ${S}, ${dmg})`);
    await part(A, 'crown', mine, 9_000);
    await part(A, 'crown', other, 1_000);
    await part(A, 'bolt', other, 9_000);
    await part(A, 'bolt', mine, 1_000);
    for (const p of ['crown', 'ice', 'bolt', 'stone', 'wave']) await part(B, p, mine, 5_000);
    await part(C, 'ice', mine, 5_000);
    const hit = (boss: string, day: string, p: string, ended: string | null, status: string, extra: unknown[]) =>
      testDb.execute(sql`
        insert into world_boss_guild_hits (boss_id, user_id, server_id, guild_id, part, kst_date, run_no, power, score, hits, idem_key, extra, status, ended)
        values (${boss}::bigint, ${T}::uuid, ${S}, ${mine}::bigint, ${p}, ${day}::date, ${nextRun(boss)}, 1000, 5000, ${base5}::text::jsonb, gen_random_uuid(),
                ${JSON.stringify(extra)}::text::jsonb, ${status}, ${ended})`);
    await hit(A, '2000-03-01', 'crown', 'max', 'done', ok(10));
    await hit(A, '2000-03-02', 'bolt', 'counter', 'done', [...ok(3), { x: true, l: 20_000 }]);
    await hit(B, '2000-03-02', 'wave', 'stop', 'done', ok(7));
    await hit(C, '2000-03-03', 'ice', null, 'base', []);
  });

  afterAll(async () => {
    if (bosses.length) await testDb.execute(sql`delete from world_bosses where id = any(${`{${bosses.join(',')}}`}::bigint[])`);
    await endTestDb();
  });

  it('조건을 채운 칭호만 나온다', async () => {
    const r = await computeAchievedTitles(T, S, { skipOwned: false });
    const got = (c: string) => r.achieved.has(c);
    // 받는다
    expect(got('wb_first'), '첫 토벌').toBe(true);
    expect(got('wb_kind_hydra_karnas'), '물안개 너머 — 공격 1회').toBe(true);
    expect(got('wbh_max'), '격류일섬 — 10번 끝까지').toBe(true);
    expect(got('wbh_stop7'), '멈출 때를 안다 — 7번 성공 뒤 멈춤').toBe(true);
    expect(got('wbh_lostbig'), '물거품 — 반격으로 20배 잃음').toBe(true);
    expect(got('wbh_head_crown'), '부러진 왕관 — 보스 A 왕관 1등 길드로 공격').toBe(true);
    expect(got('wbh_head_wave'), '멎은 물결 — 보스 B 물결 1등 길드로 공격').toBe(true);
    expect(got('wbh_allheads'), '오두룡의 군주 — 보스 B 다섯 머리 모두 우리 1등').toBe(true);
    // 받지 않는다
    expect(got('wbh_head_bolt'), '잠든 번개 — 보스 A 번개는 다른 길드 1등').toBe(false);
    expect(got('wbh_head_ice'), '녹아내린 서리 — 보스 C는 아직 정산 전').toBe(false);
    expect(got('wbh_head_stone'), '갈라진 바위 — 바위는 공격 안 함').toBe(false);
    expect(got('wbh_20'), '용소지기 — 공격 4회뿐').toBe(false);
    expect(got('wbh_extra50'), '거센 물살 — 급류 성공 20번뿐').toBe(false);
    expect(got('wbh_counter10'), '물벼락 — 반격 1번뿐').toBe(false);
    expect(got('wbh_five'), '다섯 물길 — 머리 4종뿐').toBe(false);
  });

  it('누적 칭호는 문턱을 넘으면 나온다(급류 성공 50 · 반격 10 · 공격 20 · 머리 5종)', async () => {
    // 보스 C에 날짜를 바꿔 공격 행을 더한다 — 급류 10번 성공 3행(+30) · 반격 9행 · 바위 머리.
    const C = bosses[2]!;
    const add = (day: string, p: string, ended: string, extra: unknown[]) =>
      testDb.execute(sql`
        insert into world_boss_guild_hits (boss_id, user_id, server_id, guild_id, part, kst_date, run_no, power, score, hits, idem_key, extra, status, ended)
        values (${C}::bigint, ${T}::uuid, ${S}, ${mine}::bigint, ${p}, ${day}::date, ${nextRun(C)}, 1000, 5000, ${base5}::text::jsonb, gen_random_uuid(),
                ${JSON.stringify(extra)}::text::jsonb, 'done', ${ended})`);
    for (let i = 0; i < 3; i++) await add(`2000-03-${10 + i}`, 'stone', 'max', ok(10));
    for (let i = 0; i < 13; i++) await add(`2000-03-${13 + i}`, 'crown', 'counter', [{ x: true, l: 10 }]);
    const r = await computeAchievedTitles(T, S, { skipOwned: false });
    expect(r.achieved.has('wbh_extra50'), '거센 물살 — 20 + 30 = 50').toBe(true);
    expect(r.achieved.has('wbh_counter10'), '물벼락 — 반격 1 + 13 = 14').toBe(true);
    expect(r.achieved.has('wbh_20'), '용소지기 — 공격 4 + 16 = 20').toBe(true);
    expect(r.achieved.has('wbh_five'), '다섯 물길 — 바위까지 5종').toBe(true);
    expect(r.achieved.has('wbh_head_stone'), '갈라진 바위 — 보스 C는 정산 전이라 아직 없음').toBe(false);
  });
});
