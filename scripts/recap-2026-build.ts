/**
 * 2026 결산 집계(0267) — 1서버 전 유저의 결산 숫자를 한 번에 계산해 recap_2026에 저장한다.
 *
 * 기준: 2026-12-24 00:00 KST 이전 기록만(= 12/23 23:59 기준). 몇 시에 돌려도 같은 숫자가 나온다.
 *
 *   DATABASE_URL=... bun scripts/recap-2026-build.ts --nick 치즈     # 쓰지 않고 한 사람 결과만 출력
 *   DATABASE_URL=... bun scripts/recap-2026-build.ts --write         # 전 유저 저장(같은 키 덮어쓰기)
 *
 * 읽기는 한 번의 read only 트랜잭션, 쓰기는 별도 트랜잭션(500행 묶음 upsert).
 */
import postgres from 'postgres';

const SERVER = 1;
const CUT = '2026-12-24T00:00:00+09:00';
/** 대륙 순위에서 빼는 계정(매크로 의심·테스트) — 개인 결산 숫자에는 영향 없음. */
const EXCLUDE_NICKS = ['므무', '강화의신', '대장장이3fvs', '소울강', '다크앤다커', '악마', '규규', '제로', '군필여고생', '쫑꼬롱', '대장장이nqa9', '또자', '대장장이tcmi'];

const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const NICK = args.includes('--nick') ? args[args.indexOf('--nick') + 1] : null;
if (!WRITE && !NICK && !args.includes('--world')) {
  console.error('사용법: --nick <닉네임> | --write');
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 30 });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 집계 행은 쿼리마다 모양이 달라 느슨하게 받는다
type Row = Record<string, any>;
const byUser = (rows: Row[]) => new Map(rows.map((r) => [r.user_id as string, r]));
const groupUser = (rows: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.user_id as string;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
};

const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

const D = await sql.begin('read only', async (t) => {
  // 무거운 집계(수령 속도 중앙값 등)가 기본 시간 제한에 걸리지 않게 이 트랜잭션에서만 늘린다(SET LOCAL — 풀러로 새지 않음).
  await t`set local statement_timeout = '900s'`;
  const out: Record<string, Row[]> = {};
  const q = async (k: string, p: Promise<unknown>) => {
    out[k] = (await p) as Row[];
    log(`${k} ${out[k].length}`);
  };

  await q('chars', t`
    select c.user_id, c.nickname, to_char(c.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') joined,
      c.residence_move_count moves, (c.last_seen_at >= ${CUT}::timestamptz - interval '7 days') recent, p.public_code pcode, c.guild_donation_count donations, c.representative_title_code rep,
      z.name home, g.name guild, g.id guild_id, to_char(gm.joined_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') guild_joined,
      up.rotations->>'south' avatar
    from characters c
    left join zones z on z.id = c.residence_zone_id and z.server_id = c.server_id
    left join guild_members gm on gm.user_id = c.user_id and gm.server_id = c.server_id
    left join guilds g on g.id = gm.guild_id
    left join user_profiles up on up.id = c.active_profile_id
    left join profiles p on p.id = c.user_id
    where c.server_id = ${SERVER} and c.created_at < ${CUT}`);

  await q('enh', t`
    select user_id, count(*)::int n,
      count(*) filter (where result::text = 'success')::int s, count(*) filter (where result::text = 'mega')::int m,
      count(*) filter (where result::text = 'hold')::int h, count(*) filter (where result::text = 'down')::int d,
      count(distinct (created_at at time zone 'Asia/Seoul')::date)::int days,
      (coalesce(sum(duration_ms), 0) / 3600000.0)::float wait_h,
      (percentile_cont(0.5) within group (order by overdue_ms) filter (where overdue_ms is not null) / 1000.0)::float claim_s
    from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1`);

  await q('hours', t`
    select user_id, extract(hour from created_at at time zone 'Asia/Seoul')::int h, count(*)::int n
    from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2`);

  await q('firstEnh', t`
    select distinct on (e.user_id) e.user_id, ci.name, ci.code, ci.slot::text slot,
      to_char(e.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') at
    from enhancement_logs e join catalog_items ci on ci.id = e.catalog_item_id
    where e.server_id = ${SERVER} and e.created_at < ${CUT} order by e.user_id, e.created_at`);

  await q('fav', t`
    select distinct on (user_id) user_id, catalog_item_id, n from (
      select user_id, catalog_item_id, count(*)::int n from enhancement_logs
      where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2) x
    order by user_id, n desc, catalog_item_id`);

  await q('lucky', t`
    select distinct on (e.user_id) e.user_id, e.catalog_item_id, e.from_level, e.to_level, e.effective_rate_bp bp,
      to_char(e.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') at
    from enhancement_logs e
    where e.server_id = ${SERVER} and e.created_at < ${CUT} and e.result::text in ('success', 'mega') and e.effective_rate_bp > 0
    order by e.user_id, e.effective_rate_bp, e.to_level desc`);

  // 같은 장비 연속 '유지' 최장 — 장비별 줄 세우기(gaps and islands).
  await q('hold', t`
    with x as (
      select user_id, catalog_item_id, result::text r,
        row_number() over (partition by user_id, catalog_item_id order by created_at, id)
        - row_number() over (partition by user_id, catalog_item_id, (result::text = 'hold') order by created_at, id) grp
      from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT})
    select distinct on (user_id) user_id, catalog_item_id, c::int n from (
      select user_id, catalog_item_id, grp, count(*) c from x where r = 'hold' group by 1, 2, 3) s
    order by user_id, c desc`);

  // ── 3부 추가(v2) ──
  // 나의 벽: 한 장비의 한 단계에서 제일 많이 누른 곳.
  await q('wall', t`
    select distinct on (user_id) user_id, cid catalog_item_id, from_level, n, passed from (
      select user_id, user_equipment_id, max(catalog_item_id) cid, from_level, count(*)::int n,
        bool_or(result::text in ('success', 'mega')) passed
      from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2, 4) x
    order by user_id, n desc`);
  await q('runs', t`
    select user_id, succ_run_max s, hold_run_max h, down_run_max d, mega_run_max m, day_run_max dr
    from enhance_stats where server_id = ${SERVER}`);
  await q('dayMax', t`
    select distinct on (user_id) user_id, d::text d, n from (
      select user_id, (created_at at time zone 'Asia/Seoul')::date d, count(*)::int n from enhancement_logs
      where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2) x
    order by user_id, n desc, d`);
  await q('gem', t`
    select user_id, sum(gems_spent)::bigint gems, (sum(reduced_ms) / 3600000.0)::float h from gem_time_reductions
    where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('raidDmg', t`
    select a.user_id, sum(a.damage)::bigint dmg, max(a.damage)::bigint top from raid_attacks a join raids r on r.id = a.raid_id
    where r.server_id = ${SERVER} and a.created_at < ${CUT} group by 1`);
  await q('victims', t`
    select p.killer_user_id user_id, count(distinct p.user_id)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.killer_user_id is not null group by 1`);
  await q('myVictim', t`
    select distinct on (killer) killer user_id, victim, n from (
      select p.killer_user_id killer, p.user_id victim, count(*)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
      where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.killer_user_id is not null group by 1, 2) x
    order by killer, n desc, victim`);
  await q('soloTitles', t`
    select min(user_id::text)::uuid user_id, title_code from user_titles
    where server_id = ${SERVER} and earned_at < ${CUT} group by title_code having count(*) = 1`);
  await q('chron', t`
    select kst_day::text d, headline from world_chronicle
    where server_id = ${SERVER} and headline is not null and kst_day < ${CUT}::timestamptz order by kst_day`);

  await q('boxes', t`
    select user_id, count(*)::int n from supply_open_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('boxItem', t`
    select distinct on (user_id) user_id, catalog_item_id, n from (
      select user_id, catalog_item_id, count(*)::int n from supply_open_logs
      where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2) x
    order by user_id, n desc, catalog_item_id`);

  await q('equip', t`
    select user_id, count(*)::int owned,
      count(*) filter (where max_enhance_level >= 100)::int i100, count(*) filter (where max_enhance_level >= 200)::int i200,
      count(*) filter (where max_enhance_level >= 300)::int i300, max(max_enhance_level)::int top, max(max_transcend_level)::int ttop
    from user_equipment where server_id = ${SERVER} group by 1`);
  // 최고 강화 장비와, 같은 장비를 그 단계 이상 올린 사람 수.
  await q('best', t`
    with u as (
      select user_id, catalog_item_id, max_enhance_level lv, max_enhance_reached_at ra,
        count(*) over (partition by catalog_item_id order by max_enhance_level desc range between unbounded preceding and current row)::int same,
        row_number() over (partition by user_id order by max_enhance_level desc, max_enhance_reached_at) rk
      from user_equipment where server_id = ${SERVER})
    select user_id, catalog_item_id, lv, to_char(ra at time zone 'Asia/Seoul', 'YYYY-MM-DD') at, same from u where rk = 1 and lv > 0`);

  await q('raids', t`
    select p.user_id, count(*)::int n from raid_participants p join raids r on r.id = p.raid_id
    where r.server_id = ${SERVER} and r.opened_at < ${CUT} group by 1`);
  await q('raidBoss', t`
    select distinct on (user_id) user_id, boss, n from (
      select p.user_id, r.boss_code::text boss, count(*)::int n from raid_participants p join raids r on r.id = p.raid_id
      where r.server_id = ${SERVER} and r.opened_at < ${CUT} group by 1, 2) x
    order by user_id, n desc`);
  await q('raidBuddy', t`
    select user_id, buddy, n from (
      select a.user_id, b.user_id buddy, count(*)::int n,
        row_number() over (partition by a.user_id order by count(*) desc, b.user_id) rk
      from raid_participants a join raid_participants b on b.raid_id = a.raid_id and b.user_id <> a.user_id
      join raids r on r.id = a.raid_id
      where r.server_id = ${SERVER} and r.opened_at < ${CUT} group by 1, 2) x where rk <= 3`);

  await q('melee', t`
    select p.user_id, count(*)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} group by 1`);
  await q('meleeKills', t`
    select p.killer_user_id user_id, count(*)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.killer_user_id is not null group by 1`);
  await q('meleeBest', t`
    select distinct on (p.user_id) p.user_id, p.final_rank rk, b.id battle_id, b.battle_date::text d, b.participant_count pc
    from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.final_rank is not null
    order by p.user_id, p.final_rank, b.participant_count desc`);
  await q('killedMe', t`
    select distinct on (user_id) user_id, killer, n from (
      select p.user_id, p.killer_user_id killer, count(*)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
      where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.killer_user_id is not null group by 1, 2) x
    order by user_id, n desc, killer`);

  await q('tower', t`select user_id, best_floor f from tower_progress where server_id = ${SERVER} and best_floor > 0`);
  await q('towerWall', t`
    select distinct on (user_id) user_id, floor f, n from (
      select user_id, floor, count(*) filter (where not win)::int n from tower_battles
      where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2) x
    where n > 0 order by user_id, n desc, floor desc`);
  await q('wb', t`
    select user_id, sum(runs)::int runs, min(final_rank)::int rk from world_boss_solo_records
    where server_id = ${SERVER} group by 1`);
  await q('exped', t`
    select user_id, count(*)::int n, mode() within group (order by region::text) region from expeditions
    where server_id = ${SERVER} and started_at < ${CUT} group by 1`);

  await q('friends', t`
    select u user_id, count(*)::int n from (
      select requester_id u from friend_links where server_id = ${SERVER} and status::text = 'accepted'
      union all select addressee_id from friend_links where server_id = ${SERVER} and status::text = 'accepted') f group by 1`);
  await q('checkin', t`select user_id, count(*)::int n from checkin_claim_logs where server_id = ${SERVER} and claimed_at < ${CUT} group by 1`);
  await q('titles', t`select user_id, count(*)::int n from user_titles where server_id = ${SERVER} and earned_at < ${CUT} group by 1`);
  await q('avatars', t`select user_id, count(*)::int n from user_profiles where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('made', t`select user_id, count(*)::int n from profile_generation_jobs where server_id = ${SERVER} and status::text = 'accepted' and created_at < ${CUT} group by 1`);
  await q('mails', t`select user_id, count(*)::int n from mailbox where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('song', t`select user_id, sum(delta)::int n from chuseok_songpyeon_ledger where server_id = ${SERVER} and delta > 0 group by 1`);
  await q('candy', t`select user_id, sum(delta)::int n from halloween_candy_ledger where server_id = ${SERVER} and delta > 0 group by 1`);
  await q('orn', t`select user_id, sum(delta)::int n from christmas_ornament_ledger where server_id = ${SERVER} and delta > 0 and created_at < ${CUT} group by 1`);

  // ── 대륙(1부·2부) ── 제외 계정은 순위·분포에서 뺀다.
  const EX = t`(select user_id from characters where server_id = ${SERVER} and nickname in ${t(EXCLUDE_NICKS)} union select id from auth.users where email ilike '%@ganghwa.app')`;
  await q('wTotals', t`
    select (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX})::int enh,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} and result::text = 'success')::int s,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} and result::text = 'mega')::int m,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} and result::text = 'hold')::int h,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} and result::text = 'down')::int d,
      (select count(*) from supply_open_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX})::int boxes,
      (select count(*) from transcend_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX})::int transcend,
      (select coalesce(sum(delta), 0) from chuseok_songpyeon_ledger where server_id = ${SERVER} and delta > 0)::bigint song,
      (select coalesce(sum(delta), 0) from halloween_candy_ledger where server_id = ${SERVER} and delta > 0)::bigint candy,
      (select coalesce(sum(delta), 0) from christmas_ornament_ledger where server_id = ${SERVER} and delta > 0 and created_at < ${CUT})::bigint orn`);
  await q('wHours', t`select extract(hour from created_at at time zone 'Asia/Seoul')::int h, count(*)::int n from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} group by 1`);
  await q('wMonths', t`select to_char(created_at at time zone 'Asia/Seoul', 'FMMM') m, count(*)::int n from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} group by 1`);
  await q('wPyramid', t`
    select count(*) filter (where m >= 50)::int p50, count(*) filter (where m >= 100)::int p100, count(*) filter (where m >= 200)::int p200,
      count(*) filter (where m >= 300)::int p300, count(*) filter (where m >= 400)::int p400, count(*) filter (where m >= 500)::int p500
    from (select user_id, max(max_enhance_level) m from user_equipment where server_id = ${SERVER} and user_id not in ${EX} group by 1) x`);
  await q('wMaxEnh', t`select user_id, catalog_item_id, max_enhance_level lv, max_transcend_level tl from user_equipment where server_id = ${SERVER} and user_id not in ${EX} order by max_enhance_level desc, max_enhance_reached_at limit 1`);
  await q('wMaxT', t`select user_id, max_transcend_level tl from user_equipment where server_id = ${SERVER} and user_id not in ${EX} order by max_transcend_level desc, max_transcend_reached_at limit 1`);
  await q('wItemTop', t`select catalog_item_id, count(*)::int n from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX} group by 1 order by 2 desc limit 2`);
  await q('wRaidBoss', t`select boss_code::text code, count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT} group by 1 order by 2 desc`);
  await q('wTower', t`select user_id, best_floor f from tower_progress where server_id = ${SERVER} and user_id not in ${EX} order by best_floor desc, best_at limit 3`);
  await q('wTowerStuck', t`select floor f, count(*) filter (where not win)::int n from tower_battles where server_id = ${SERVER} and created_at < ${CUT} group by 1 order by 2 desc limit 1`);
  await q('wWb', t`select (select count(*) from world_bosses where server_id = ${SERVER} and created_at < ${CUT})::int n,
      (select user_id from world_boss_solo_records where server_id = ${SERVER} order by best desc limit 1) top_user,
      (select best::text from world_boss_solo_records where server_id = ${SERVER} order by best desc limit 1) top_best`);
  await q('wMelee', t`select count(*)::int n, max(participant_count)::int biggest from melee_battles where server_id = ${SERVER} and created_at < ${CUT} and champion_user_id is not null`);
  await q('wMeleeWins', t`select champion_user_id user_id, count(*)::int n from melee_battles where server_id = ${SERVER} and created_at < ${CUT} and champion_user_id is not null group by 1 order by 2 desc`);
  await q('wConqRival', t`
    with x as (select winner_guild_id wi, lag(winner_guild_id) over (partition by zone_id order by battle_kst_day, created_at) pi
      from conquest_battles where server_id = ${SERVER} and created_at < ${CUT})
    select (select name from guilds where id = x.wi) taker, (select name from guilds where id = x.pi) loser, count(*)::int n
    from x where pi is not null and pi <> wi group by wi, pi order by 3 desc limit 2`);
  await q('wConqDay', t`select battle_kst_day::text d, count(*)::int n from conquest_battles where server_id = ${SERVER} and created_at < ${CUT} group by 1 order by 2 desc limit 1`);
  await q('wLib', t`select count(distinct catalog_item_id)::int items from codex_champions where server_id = ${SERVER}`);
  // ── 1부·2부 추가(v2) ── 결산 후보 발굴(12/23)에서 고른 항목.
  const E0 = t`server_id = ${SERVER} and created_at < ${CUT}`;
  // 대륙 합계는 매크로 의심·테스트 계정을 뺀다(순위와 같은 기준).
  const E1 = t`server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX}`;
  await q('xFirstDay', t`select c.nickname from characters c where c.server_id = ${SERVER}
    and (c.created_at at time zone 'Asia/Seoul')::date = date '2026-08-24' and c.last_seen_at >= ${CUT}::timestamptz - interval '7 days'
    and c.user_id not in ${EX} order by c.created_at`);
  await q('xEnhAll', t`select user_id from enhancement_logs where ${E0} and user_id not in ${EX}
    group by 1 having count(distinct (created_at at time zone 'Asia/Seoul')::date) >= 122`);
  await q('xCheckAll', t`select user_id from checkin_claim_logs where server_id = ${SERVER} and claimed_at < ${CUT} and user_id not in ${EX}
    group by 1 having count(distinct kst_day) >= 122`);
  await q('xBusyMin', t`select to_char(date_trunc('minute', created_at) at time zone 'Asia/Seoul', 'MM-DD HH24:MI') m, count(*)::int n
    from enhancement_logs where ${E1} group by date_trunc('minute', created_at) order by n desc limit 1`);
  await q('xMegaHour', t`select extract(hour from created_at at time zone 'Asia/Seoul')::int h,
    (100.0 * count(*) filter (where result::text = 'mega') / count(*))::float p from enhancement_logs where ${E1} group by 1 order by 1`);
  await q('xWait', t`select (sum(duration_ms) / 3600000.0)::float h from enhancement_logs where ${E1}`);
  await q('xGem', t`select sum(gems_spent)::bigint gems, (sum(reduced_ms) / 3600000.0)::float h from gem_time_reductions where ${E1}`);
  await q('xOverdue', t`select user_id, catalog_item_id, (overdue_ms / 3600000.0)::float h, to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') at
    from enhancement_logs where ${E0} and user_id not in ${EX} and overdue_ms is not null order by overdue_ms desc limit 1`);
  await q('xLucky', t`select user_id, catalog_item_id, from_level, to_level, effective_rate_bp bp, to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') at
    from enhancement_logs where ${E0} and user_id not in ${EX} and result::text in ('success', 'mega') and effective_rate_bp > 0
    order by effective_rate_bp, from_level desc limit 1`);
  await q('xHighMega', t`select user_id, catalog_item_id, from_level, to_level, to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') at
    from enhancement_logs where ${E0} and user_id not in ${EX} and result::text = 'mega' order by from_level desc limit 1`);
  await q('xSuccRun', t`select user_id, succ_run_max n from enhance_stats where server_id = ${SERVER} and user_id not in ${EX} order by succ_run_max desc nulls last limit 2`);
  await q('xCodex', t`select user_id, count(distinct catalog_item_id)::int got,
    to_char(max(created_at) filter (where is_new) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') at
    from supply_open_logs where ${E0} and user_id not in ${EX} group by 1 order by got desc, max(created_at) filter (where is_new) limit 1`);
  await q('xEqChange', t`select user_id, count(*)::int n, sum(count(*)) over ()::bigint total from equipment_change_logs where ${E0}
    and user_id not in ${EX} group by 1 order by n desc limit 2`);
  await q('xUnopened', t`select user_id, sum(count)::int n, sum(sum(count)) over ()::bigint total from user_supply_boxes
    where server_id = ${SERVER} and user_id not in ${EX} group by 1 order by n desc limit 1`);
  await q('xDrop', t`(select 'common' k, catalog_item_id, count(*)::int n from supply_open_logs where ${E0} group by 2 order by 3 desc limit 1)
    union all (select 'rare', l.catalog_item_id, count(*)::int from supply_open_logs l join catalog_items ci on ci.id = l.catalog_item_id
    where l.server_id = ${SERVER} and l.created_at < ${CUT} and ci.active group by 2 order by 3 limit 1)`);
  await q('xBoxDay', t`select (created_at at time zone 'Asia/Seoul')::date::text d, count(*)::int n from supply_open_logs where ${E0} group by 1 order by 2 desc limit 2`);
  await q('xWorn', t`select catalog_item_id, count(*)::int n from user_equipment where server_id = ${SERVER} and equipped_slot is not null
    group by 1 order by 2 desc limit 4`);
  await q('xAvatar', t`select count(*) filter (where user_profile_id is not null)::int made, count(*)::int jobs
    from profile_generation_jobs where ${E0}`);
  await q('xAvatarTop', t`select user_id, count(*)::int n from user_profiles where ${E0} and user_id not in ${EX} group by 1 order by 2 desc limit 1`);
  await q('xAvatarGallery', t`select up.rotations->>'south' url from user_profiles up
    where up.server_id = ${SERVER} and up.created_at < ${CUT} and up.rotations->>'south' like 'https://%'
      and up.user_id = (select user_id from user_profiles where ${E0} and user_id not in ${EX} group by 1 order by count(*) desc limit 1)
    order by up.created_at desc limit 12`);
  await q('xRaid', t`select count(distinct r.id)::int raids, sum(a.damage)::text dmg, (100.0 * count(*) filter (where a.is_crit) / count(*))::float crit
    from raid_attacks a join raids r on r.id = a.raid_id where r.server_id = ${SERVER} and a.created_at < ${CUT}`);
  await q('xRaidHit', t`select a.user_id, r.boss_code::text boss, r.tier::text tier, a.damage::text dmg, to_char(a.created_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') at
    from raid_attacks a join raids r on r.id = a.raid_id where r.server_id = ${SERVER} and a.created_at < ${CUT} and a.user_id not in ${EX}
    order by a.damage desc limit 1`);
  await q('xRaidHour', t`select extract(hour from opened_at at time zone 'Asia/Seoul')::int h, count(*)::int n from raids
    where server_id = ${SERVER} and opened_at < ${CUT} group by 1 order by 1`);
  await q('xRaidMidnight', t`select count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT}
    and extract(hour from opened_at at time zone 'Asia/Seoul') = 0 and extract(minute from opened_at at time zone 'Asia/Seoul') < 5`);
  await q('xCritTop', t`select a.user_id, (100.0 * count(*) filter (where a.is_crit) / count(*))::float p from raid_attacks a join raids r on r.id = a.raid_id
    where r.server_id = ${SERVER} and a.created_at < ${CUT} and a.user_id not in ${EX} group by 1 having count(*) >= 3000 order by 2 desc limit 1`);
  await q('xTowerHard', t`select floor f, count(*)::int n, (100.0 * count(*) filter (where win) / count(*))::float p from tower_battles
    where ${E0} group by 1 having count(*) >= 150 order by p limit 4`);
  await q('xTowerGrind', t`select user_id, floor f, count(*)::int n, bool_or(win) cleared from tower_battles where ${E0} and user_id not in ${EX}
    group by 1, 2 order by n desc limit 1`);
  await q('xWeak', t`select w.finder_nickname nick, count(*)::int n from world_boss_weak_reveals w join world_bosses b on b.id = w.boss_id
    where b.server_id = ${SERVER} and w.finder_nickname not in ${t(EXCLUDE_NICKS)} group by 1 order by n desc limit 1`);
  await q('xMeleeSeq', t`select id, battle_date::text d, champion_user_id user_id from melee_battles
    where server_id = ${SERVER} and created_at < ${CUT} and champion_user_id is not null order by battle_date, id`);
  await q('xMeleeUser', t`select p.user_id, count(*)::int n, count(*) filter (where p.final_rank <= 10)::int top10 from melee_participants p
    join melee_battles b on b.id = p.battle_id where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.champion_user_id is not null group by 1`);
  await q('xMeleePairs', t`select p.killer_user_id a, p.user_id b, count(*)::int n from melee_participants p join melee_battles m on m.id = p.battle_id
    where m.server_id = ${SERVER} and m.created_at < ${CUT} and p.killer_user_id is not null group by 1, 2 having count(*) >= 4`);
  await q('xChampVictims', t`select distinct p.user_id from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.killer_user_id = (select champion_user_id from melee_battles
      where server_id = ${SERVER} and champion_user_id is not null group by 1 order by count(*) desc limit 1)`);
  await q('xConqDay', t`select battle_kst_day::text d, count(*)::int n from conquest_battles where ${E0} group by 1 order by 2 desc limit 2`);
  await q('xBigBattle', t`select d.battle_kst_day::text d, z.name zone, count(*)::int n, count(distinct d.guild_id)::int guilds
    from guild_battle_deployments d join zones z on z.id = d.zone_id where d.server_id = ${SERVER} and d.created_at < ${CUT} group by 1, 2 order by 3 desc limit 1`);
  await q('xZones', t`select z.id, z.name, z.region::text region, z.map_x x, z.map_y y,
    (select count(distinct b.winner_guild_id) from conquest_battles b where b.zone_id = z.id and b.created_at < ${CUT})::int owners,
    (select count(*) from characters c where c.server_id = z.server_id and c.residence_zone_id = z.id)::int pop
    from zones z where z.server_id = ${SERVER}`);
  await q('xDeploy', t`select user_id, count(*)::int n from guild_battle_deployments where ${E0} and user_id not in ${EX} group by 1 order by 2 desc limit 1`);
  await q('xHold', t`with s as (select zone_id, battle_kst_day d, winner_guild_id g,
      row_number() over (partition by zone_id order by battle_kst_day) - row_number() over (partition by zone_id, winner_guild_id order by battle_kst_day) grp
      from conquest_battles where ${E0})
    select (select name from zones where id = s.zone_id) zone, (select name from guilds where id = s.g) guild, count(*)::int days
    from s group by zone_id, g, grp order by days desc limit 8`);
  await q('xThrone', t`select user_id, to_char(started_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') d from throne_reigns
    where server_id = ${SERVER} and metric = 'raid' and started_at < ${CUT} order by started_at`);

  await q('items', t`select id, code, slot::text slot, name from catalog_items`);
  await q('excl', t`select user_id from characters where server_id = ${SERVER} and nickname in ${t(EXCLUDE_NICKS)}
    union select id from auth.users where email ilike '%@ganghwa.app'`);
  return out;
});
log('읽기 끝');

const item = new Map(D.items.map((r) => [Number(r.id), r]));
const it = (id: unknown) => {
  const r = item.get(Number(id));
  return r ? { id: Number(r.id), name: r.name as string, code: r.code as string, slot: r.slot as string } : null;
};
const nickOf = new Map(D.chars.map((r) => [r.user_id as string, r.nickname as string]));
const excl = new Set(D.excl.map((r) => r.user_id as string));

const M = Object.fromEntries(
  ['enh', 'firstEnh', 'fav', 'lucky', 'hold', 'boxes', 'boxItem', 'equip', 'best', 'raids', 'raidBoss', 'melee', 'meleeKills', 'meleeBest', 'killedMe', 'tower', 'towerWall', 'wb', 'exped', 'friends', 'checkin', 'titles', 'avatars', 'made', 'mails', 'song', 'candy', 'orn', 'wall', 'runs', 'dayMax', 'gem', 'raidDmg', 'victims', 'myVictim'].map((k) => [k, byUser(D[k])]),
) as Record<string, Map<string, Row>>;
const hours = groupUser(D.hours);
const buddies = groupUser(D.raidBuddy);

// 강화 횟수 순위 — 제외 계정은 줄에서 빼고 센다(본인이 제외 계정이면 순위 없음).
const enhRanked = D.enh.filter((r) => !excl.has(r.user_id)).sort((a, b) => b.n - a.n);
const enhRank = new Map(enhRanked.map((r, i) => [r.user_id as string, i + 1]));
const enhPeople = enhRanked.length;
const enhAvg = Math.round(enhRanked.reduce((a, r) => a + r.n, 0) / Math.max(1, enhPeople));

// ── 3부 v2 준비 ──
const soloTitles = groupUser(D.soloTitles);
// 연대기 헤드라인의 {u|닉네임|공개코드} — 닉네임이 바뀌어도 공개코드로 찾는다.
const chronBy = new Map<string, { d: string; headline: string }[]>();
for (const c of D.chron) for (const m of (c.headline as string).matchAll(/\{u\|[^|}]*\|([^}]+)\}/g)) {
  const k = m[1]!;
  if (!chronBy.has(k)) chronBy.set(k, []);
  if (!chronBy.get(k)!.some((x) => x.d === c.d)) chronBy.get(k)!.push({ d: c.d, headline: c.headline });
}
// 가입 순번·같은 날 들어와 아직 하는 사람(최근 7일 접속).
const joinOrder = new Map([...D.chars].sort((a, b) => (a.joined < b.joined ? -1 : 1)).map((r, i) => [r.user_id as string, i + 1]));
const sameDayStill = new Map<string, number>();
for (const r of D.chars) if (r.recent) sameDayStill.set(r.joined.slice(0, 10), (sameDayStill.get(r.joined.slice(0, 10)) ?? 0) + 1);
// 생활 리듬 쌍둥이: 시간대별 강화 비율이 제일 닮은 사람(300번 이상 누른 사람끼리, 제외 계정 빼고).
const hourVec = new Map<string, number[]>();
for (const [id, rows] of hours) {
  const e = M.enh.get(id);
  if (!e || e.n < 300 || excl.has(id)) continue;
  const v = new Array(24).fill(0);
  for (const h of rows) v[h.h] = h.n;
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
  hourVec.set(id, v.map((x) => x / norm));
}
const vecIds = [...hourVec.keys()];
const twinOf = new Map<string, { id: string; sim: number }>();
for (let i = 0; i < vecIds.length; i++) {
  const a = hourVec.get(vecIds[i]!)!;
  for (let j = i + 1; j < vecIds.length; j++) {
    const b = hourVec.get(vecIds[j]!)!;
    let d = 0;
    for (let k = 0; k < 24; k++) d += a[k]! * b[k]!;
    if (d > (twinOf.get(vecIds[i]!)?.sim ?? -1)) twinOf.set(vecIds[i]!, { id: vecIds[j]!, sim: d });
    if (d > (twinOf.get(vecIds[j]!)?.sim ?? -1)) twinOf.set(vecIds[j]!, { id: vecIds[i]!, sim: d });
  }
}
// 상위 %: 기록마다 대륙 순위(제외 계정 빼고, 0인 사람 제외). 순위표(F26)용 위아래 이웃도 담는다.
const CATS: [string, string, (id: string) => number][] = [
  ['enh', '강화 횟수', (id) => M.enh.get(id)?.n ?? 0],
  ['boxes', '연 보급상자', (id) => M.boxes.get(id)?.n ?? 0],
  ['raids', '레이드 참여', (id) => M.raids.get(id)?.n ?? 0],
  ['raidDmg', '레이드 피해 합계', (id) => Number(M.raidDmg.get(id)?.dmg ?? 0)],
  ['kills', '대난투 쓰러뜨린 횟수', (id) => M.meleeKills.get(id)?.n ?? 0],
  ['tower', '무한의 탑 최고층', (id) => M.tower.get(id)?.f ?? 0],
  ['titles', '칭호', (id) => M.titles.get(id)?.n ?? 0],
  ['friends', '친구', (id) => M.friends.get(id)?.n ?? 0],
  ['checkin', '출석', (id) => M.checkin.get(id)?.n ?? 0],
  ['avatars', '아바타', (id) => M.avatars.get(id)?.n ?? 0],
  ['succRun', '성공 연속', (id) => M.runs.get(id)?.s ?? 0],
  ['wall', '한 단계에서 누른 횟수', (id) => M.wall.get(id)?.n ?? 0],
];
const catRank = new Map<string, Map<string, { rank: number; of: number; v: number }>>();
const catList = new Map<string, { id: string; v: number }[]>();
for (const [k, , f] of CATS) {
  const list = D.chars.filter((r) => !excl.has(r.user_id)).map((r) => ({ id: r.user_id as string, v: f(r.user_id) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  catList.set(k, list);
  const m = new Map<string, { rank: number; of: number; v: number }>();
  let rank = 0, prev = -1;
  list.forEach((r, i) => { if (r.v !== prev) { rank = i + 1; prev = r.v; } m.set(r.id, { rank, of: list.length, v: r.v }); });
  catRank.set(k, m);
}
const claimRanked = D.enh.filter((r) => !excl.has(r.user_id) && r.n >= 1000 && r.claim_s != null).sort((a, b) => a.claim_s - b.claim_s);
const claimRank = new Map(claimRanked.map((r, i) => [r.user_id as string, i + 1]));

function build(u: Row) {
  const id = u.user_id as string;
  const g = (k: string) => M[k].get(id);
  const e = g('enh');
  const hr = new Array(24).fill(0);
  for (const h of hours.get(id) ?? []) hr[h.h] = h.n;
  const best = g('best');
  return {
    v: 2,
    nickname: u.nickname,
    joined: u.joined,
    avatar: u.avatar ?? null,
    guild: u.guild ? { id: Number(u.guild_id), name: u.guild, joined: u.guild_joined } : null,
    home: u.home ?? null,
    moves: u.moves ?? 0,
    donations: u.donations ?? 0,
    rep: u.rep ?? null,
    enh: e ? { n: e.n, s: e.s, m: e.m, h: e.h, d: e.d, days: e.days, rank: enhRank.get(id) ?? null, people: enhPeople, avg: enhAvg } : null,
    hours: e ? hr : null,
    firstEnh: g('firstEnh') ? { at: g('firstEnh')!.at, item: { name: g('firstEnh')!.name, code: g('firstEnh')!.code, slot: g('firstEnh')!.slot } } : null,
    fav: g('fav') ? { item: it(g('fav')!.catalog_item_id), n: g('fav')!.n } : null,
    lucky: g('lucky') ? { item: it(g('lucky')!.catalog_item_id), from: g('lucky')!.from_level, to: g('lucky')!.to_level, bp: g('lucky')!.bp, at: g('lucky')!.at } : null,
    hold: g('hold') ? { item: it(g('hold')!.catalog_item_id), n: g('hold')!.n } : null,
    boxes: g('boxes')?.n ?? 0,
    boxItem: g('boxItem') ? { item: it(g('boxItem')!.catalog_item_id), n: g('boxItem')!.n } : null,
    equip: g('equip') ? { owned: g('equip')!.owned, i100: g('equip')!.i100, i200: g('equip')!.i200, i300: g('equip')!.i300, ttop: g('equip')!.ttop } : null,
    best: best ? { item: it(best.catalog_item_id), lv: best.lv, at: best.at, same: best.same } : null,
    raids: g('raids')?.n ?? 0,
    raidBoss: g('raidBoss') ? { code: g('raidBoss')!.boss, n: g('raidBoss')!.n } : null,
    raidBuddies: (buddies.get(id) ?? []).map((b) => ({ nick: nickOf.get(b.buddy) ?? null, n: b.n })).filter((b) => b.nick),
    melee: g('melee') ? {
      n: g('melee')!.n,
      kills: g('meleeKills')?.n ?? 0,
      best: g('meleeBest') ? { rank: g('meleeBest')!.rk, battleId: Number(g('meleeBest')!.battle_id), date: g('meleeBest')!.d, people: g('meleeBest')!.pc } : null,
      killedMe: g('killedMe') && nickOf.get(g('killedMe')!.killer) ? { nick: nickOf.get(g('killedMe')!.killer), n: g('killedMe')!.n } : null,
    } : null,
    tower: g('tower') ? { best: g('tower')!.f, wall: g('towerWall') ? { floor: g('towerWall')!.f, n: g('towerWall')!.n } : null } : null,
    wb: g('wb') ? { runs: g('wb')!.runs, rank: g('wb')!.rk } : null,
    exped: g('exped') ? { n: g('exped')!.n, region: g('exped')!.region } : null,
    friends: g('friends')?.n ?? 0,
    checkin: g('checkin')?.n ?? 0,
    titles: g('titles')?.n ?? 0,
    avatars: g('avatars')?.n ?? 0,
    avatarsMade: g('made')?.n ?? 0,
    mails: g('mails')?.n ?? 0,
    events: { song: g('song')?.n ?? 0, candy: g('candy')?.n ?? 0, orn: g('orn')?.n ?? 0 },
    // ── v2 ──
    wall: g('wall') ? { item: it(g('wall')!.catalog_item_id), level: g('wall')!.from_level, n: g('wall')!.n, passed: g('wall')!.passed } : null,
    runs: g('runs') ? { s: g('runs')!.s ?? 0, h: g('runs')!.h ?? 0, d: g('runs')!.d ?? 0, m: g('runs')!.m ?? 0, days: g('runs')!.dr ?? 0,
      sRank: catRank.get('succRun')!.get(id)?.rank ?? null } : null,
    dayMax: g('dayMax') ? { d: g('dayMax')!.d, n: g('dayMax')!.n } : null,
    time: e ? { waitH: Math.round(e.wait_h ?? 0), gemH: Math.round(g('gem')?.h ?? 0), gems: Number(g('gem')?.gems ?? 0) } : null,
    claim: e && e.claim_s != null ? { sec: Math.round(e.claim_s * 10) / 10, rank: claimRank.get(id) ?? null, of: claimRanked.length } : null,
    twin: twinOf.get(id) && nickOf.get(twinOf.get(id)!.id) ? {
      nick: nickOf.get(twinOf.get(id)!.id)!, sim: Math.round(twinOf.get(id)!.sim * 1000) / 10,
      hours: (() => { const v = new Array(24).fill(0); for (const h of hours.get(twinOf.get(id)!.id) ?? []) v[h.h] = h.n; return v; })(),
    } : null,
    tops: CATS.map(([k, label]) => {
      const r = catRank.get(k)!.get(id);
      if (!r) return null;
      const list = catList.get(k)!;
      const i = list.findIndex((x) => x.id === id);
      const near = list.slice(Math.max(0, i - 2), i + 3).map((x) => ({ nick: nickOf.get(x.id) ?? '', v: x.v, me: x.id === id, rank: catRank.get(k)!.get(x.id)!.rank }));
      const top = list.slice(0, 3).map((x) => ({ nick: nickOf.get(x.id) ?? '', v: x.v, rank: catRank.get(k)!.get(x.id)!.rank }));
      return { k, label, rank: r.rank, of: r.of, v: r.v, pct: Math.max(0.1, Math.round((r.rank / r.of) * 1000) / 10), near, top };
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.pct - b.pct).slice(0, 3),
    soloTitles: (soloTitles.get(id) ?? []).map((r) => r.title_code as string),
    raidDmg: g('raidDmg') ? { total: String(g('raidDmg')!.dmg), top: String(g('raidDmg')!.top) } : null,
    victims: g('victims')?.n ?? 0,
    myVictim: g('myVictim') && nickOf.get(g('myVictim')!.victim) ? { nick: nickOf.get(g('myVictim')!.victim)!, n: g('myVictim')!.n } : null,
    chron: (u.pcode ? chronBy.get(u.pcode) ?? [] : []).filter((c) => c.d >= u.joined.slice(0, 10)),
    order: { n: joinOrder.get(id) ?? null, of: D.chars.length, sameDay: sameDayStill.get(u.joined.slice(0, 10)) ?? 0 },
  };
}

const W1 = D.wTotals[0]!;
const hrW = new Array(24).fill(0);
for (const r of D.wHours) hrW[r.h] = r.n;
const world = {
  v: 1,
  enh: { n: W1.enh, s: W1.s, m: W1.m, h: W1.h, d: W1.d },
  boxes: W1.boxes,
  transcend: W1.transcend,
  events: { song: Number(W1.song), candy: Number(W1.candy), orn: Number(W1.orn) },
  hours: hrW,
  months: Object.fromEntries(D.wMonths.map((r) => [r.m, r.n])),
  pyramid: D.wPyramid[0],
  maxEnh: D.wMaxEnh[0] ? { nick: nickOf.get(D.wMaxEnh[0].user_id) ?? null, item: it(D.wMaxEnh[0].catalog_item_id), lv: D.wMaxEnh[0].lv } : null,
  maxT: D.wMaxT[0] ? { nick: nickOf.get(D.wMaxT[0].user_id) ?? null, lv: D.wMaxT[0].tl } : null,
  itemTop: D.wItemTop.map((r) => ({ item: it(r.catalog_item_id), n: r.n })),
  raidBosses: D.wRaidBoss,
  tower: D.wTower.map((r) => ({ nick: nickOf.get(r.user_id) ?? null, floor: r.f })),
  towerStuck: D.wTowerStuck[0] ?? null,
  wb: { n: D.wWb[0]!.n, top: D.wWb[0]!.top_user ? { nick: nickOf.get(D.wWb[0]!.top_user) ?? null, best: D.wWb[0]!.top_best } : null },
  melee: { n: D.wMelee[0]!.n, biggest: D.wMelee[0]!.biggest, wins: D.wMeleeWins.map((r) => ({ nick: nickOf.get(r.user_id) ?? null, n: r.n })) },
  conq: { rival: D.wConqRival, busiest: D.wConqDay[0] ?? null },
  lib: D.wLib[0],
};

// ── 1부·2부 v2 ──
const nk = (id: unknown) => (id ? nickOf.get(id as string) ?? null : null);
const X = D;
const seq = X.xMeleeSeq;
const winsBy = new Map<string, number>();
for (const r of seq) winsBy.set(r.user_id, (winsBy.get(r.user_id) ?? 0) + 1);
const champ = [...winsBy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
let best = { user: null as string | null, n: 0, from: '', to: '', breakIdx: -1 };
for (let i = 0; i < seq.length; ) {
  let j = i;
  while (j + 1 < seq.length && seq[j + 1].user_id === seq[i].user_id) j++;
  if (j - i + 1 > best.n) best = { user: seq[i].user_id, n: j - i + 1, from: seq[i].d, to: seq[j].d, breakIdx: j + 1 < seq.length ? j + 1 : -1 };
  i = j + 1;
}
const breakers = new Map<string, number>();
for (let i = 1; i < seq.length; i++) if (seq[i - 1].user_id === champ && seq[i].user_id !== champ) breakers.set(seq[i].user_id, (breakers.get(seq[i].user_id) ?? 0) + 1);
const raceFrames = (rows: { user_id: string; d: string }[], _months: string[], top = 4) => {
  // 이름 없는 계정(탈퇴)은 빼고, 값이 실제로 바뀌는 구간을 8칸으로 나눠 보여 준다(한쪽에 몰려도 경주가 보이게).
  const named = rows.filter((r) => nk(r.user_id));
  const tot = new Map<string, number>();
  for (const r of named) tot.set(r.user_id, (tot.get(r.user_id) ?? 0) + 1);
  const ids = [...tot.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map((e) => e[0]);
  const ds = named.filter((r) => ids.includes(r.user_id)).map((r) => r.d.slice(0, 10)).sort();
  const cuts = ds.length ? Array.from({ length: 8 }, (_, i) => ds[Math.min(ds.length - 1, Math.round(((i + 1) / 8) * (ds.length - 1)))]!) : [];
  const uniq = [...new Set(cuts)];
  return {
    names: ids.map((id) => nk(id)!),
    frames: uniq.map((d) => ({ label: `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`, v: ids.map((id) => named.filter((r) => r.user_id === id && r.d.slice(0, 10) <= d).length) })),
  };
};
const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const mUser = new Map(X.xMeleeUser.map((r) => [r.user_id as string, r]));
const champVictims = new Set(X.xChampVictims.map((r) => r.user_id as string));
const pairMap = new Map(X.xMeleePairs.map((r) => [`${r.a}|${r.b}`, r.n as number]));
const rivals = X.xMeleePairs
  .filter((r) => r.a < r.b && pairMap.has(`${r.b}|${r.a}`) && !excl.has(r.a) && !excl.has(r.b))
  .map((r) => ({ a: nk(r.a), b: nk(r.b), ab: r.n as number, ba: pairMap.get(`${r.b}|${r.a}`)! }))
  .filter((r) => r.a && r.b && Math.min(r.ab, r.ba) >= 6)
  .sort((x, y) => Math.abs(x.ab - x.ba) - Math.abs(y.ab - y.ba) || y.ab + y.ba - (x.ab + x.ba));
const holdCount = new Map<string, number>();
for (const r of X.xHold) holdCount.set(r.guild, (holdCount.get(r.guild) ?? 0) + 1);
const topGuild = [...holdCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
const zoneTop = [...X.xZones].sort((a, b) => b.owners - a.owners || b.pop - a.pop);
const x = {
  firstDay: X.xFirstDay.map((r) => r.nickname as string),
  enhAll: X.xEnhAll.map((r) => nk(r.user_id)).filter(Boolean),
  checkAll: X.xCheckAll.map((r) => nk(r.user_id)).filter(Boolean),
  busyMin: X.xBusyMin[0] ?? null,
  megaHour: X.xMegaHour.map((r) => ({ h: r.h, p: Math.round(r.p * 100) / 100 })),
  waitH: Math.round(X.xWait[0]?.h ?? 0),
  gem: { gems: Number(X.xGem[0]?.gems ?? 0), h: Math.round(X.xGem[0]?.h ?? 0) },
  overdue: X.xOverdue[0] ? { nick: nk(X.xOverdue[0].user_id), item: it(X.xOverdue[0].catalog_item_id), h: Math.round(X.xOverdue[0].h), at: X.xOverdue[0].at } : null,
  lucky: X.xLucky[0] ? { nick: nk(X.xLucky[0].user_id), item: it(X.xLucky[0].catalog_item_id), from: X.xLucky[0].from_level, to: X.xLucky[0].to_level, bp: X.xLucky[0].bp, at: X.xLucky[0].at } : null,
  highMega: X.xHighMega[0] ? { nick: nk(X.xHighMega[0].user_id), item: it(X.xHighMega[0].catalog_item_id), from: X.xHighMega[0].from_level, to: X.xHighMega[0].to_level, at: X.xHighMega[0].at } : null,
  succRun: X.xSuccRun.map((r) => ({ nick: nk(r.user_id), n: r.n })),
  codex: X.xCodex[0] ? { nick: nk(X.xCodex[0].user_id), got: X.xCodex[0].got, at: X.xCodex[0].at } : null,
  eqChange: { top: X.xEqChange.map((r) => ({ nick: nk(r.user_id), n: r.n })), total: Number(X.xEqChange[0]?.total ?? 0) },
  unopened: X.xUnopened[0] ? { nick: nk(X.xUnopened[0].user_id), n: X.xUnopened[0].n, total: Number(X.xUnopened[0].total) } : null,
  drop: Object.fromEntries(X.xDrop.map((r) => [r.k, { item: it(r.catalog_item_id), n: r.n }])),
  boxDays: X.xBoxDay,
  worn: X.xWorn.map((r) => ({ item: it(r.catalog_item_id), n: r.n })),
  avatar: { made: X.xAvatar[0]?.made ?? 0, jobs: X.xAvatar[0]?.jobs ?? 0, top: X.xAvatarTop[0] ? { nick: nk(X.xAvatarTop[0].user_id), n: X.xAvatarTop[0].n } : null, gallery: X.xAvatarGallery.map((r) => r.url as string) },
  raid: { raids: X.xRaid[0]?.raids ?? 0, dmg: X.xRaid[0]?.dmg ?? '0', crit: Math.round((X.xRaid[0]?.crit ?? 0) * 100) / 100 },
  raidHit: X.xRaidHit[0] ? { nick: nk(X.xRaidHit[0].user_id), boss: X.xRaidHit[0].boss, tier: X.xRaidHit[0].tier, dmg: X.xRaidHit[0].dmg, at: X.xRaidHit[0].at } : null,
  raidHours: X.xRaidHour.map((r) => [r.h, r.n]),
  raidMidnight: X.xRaidMidnight[0]?.n ?? 0,
  critTop: X.xCritTop[0] ? { nick: nk(X.xCritTop[0].user_id), p: Math.round(X.xCritTop[0].p * 100) / 100 } : null,
  towerHard: X.xTowerHard.map((r) => ({ f: r.f, n: r.n, p: Math.round(r.p) })),
  towerGrind: X.xTowerGrind[0] ? { nick: nk(X.xTowerGrind[0].user_id), f: X.xTowerGrind[0].f, n: X.xTowerGrind[0].n, cleared: X.xTowerGrind[0].cleared } : null,
  weak: X.xWeak[0] ?? null,
  melee: {
    total: seq.length,
    champ: nk(champ),
    champTop10: champ ? mUser.get(champ)?.top10 ?? 0 : 0,
    champN: champ ? mUser.get(champ)?.n ?? 0 : 0,
    champVictims: champVictims.size,
    champKills: champ ? M.meleeKills.get(champ)?.n ?? 0 : 0,
    streak: { nick: nk(best.user), n: best.n, from: best.from, to: best.to, breakId: best.breakIdx >= 0 ? Number(seq[best.breakIdx].id) : null, breaker: best.breakIdx >= 0 ? nk(seq[best.breakIdx].user_id) : null },
    breakers: [...breakers.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ nick: nk(id), n })),
    neverKilled: [...mUser.values()].filter((r) => r.n >= 100 && r.user_id !== champ && !champVictims.has(r.user_id) && !excl.has(r.user_id))
      .sort((a, b) => b.n - a.n).slice(0, 4).map((r) => ({ nick: nk(r.user_id), n: r.n })),
    attendAll: [...mUser.values()].filter((r) => r.n >= seq.length && !excl.has(r.user_id)).map((r) => nk(r.user_id)).filter(Boolean),
    rival: rivals[0] ?? null,
    race: raceFrames(seq.map((r) => ({ user_id: r.user_id, d: r.d })), MONTHS),
  },
  conqDays: X.xConqDay,
  bigBattle: X.xBigBattle[0] ?? null,
  zones: X.xZones.map((z) => ({ id: z.id, name: z.name, region: z.region, x: z.x, y: z.y, owners: z.owners, pop: z.pop })),
  zoneTop: zoneTop[0] ? { name: zoneTop[0].name, owners: zoneTop[0].owners, pop: zoneTop[0].pop } : null,
  deploy: X.xDeploy[0] ? { nick: nk(X.xDeploy[0].user_id), n: X.xDeploy[0].n } : null,
  hold: X.xHold,
  holdOther: X.xHold.find((r) => r.guild !== topGuild) ?? null,
  throne: { n: X.xThrone.length, people: new Set(X.xThrone.map((r) => r.user_id)).size, race: raceFrames(X.xThrone as never, MONTHS) },
  chron: D.chron,
};
(world as Record<string, unknown>).v = 2;
(world as Record<string, unknown>).x = x;

if (args.includes('--world')) console.log(JSON.stringify(world, null, 1));

if (NICK) {
  const u = D.chars.find((r) => r.nickname === NICK);
  if (!u) throw new Error(`없는 닉네임: ${NICK}`);
  console.log(JSON.stringify(build(u), null, 1));
}

if (WRITE) {
  const rows = D.chars.map((u) => ({ server_id: SERVER, user_id: u.user_id as string, payload: build(u) }));
  await sql.begin(async (t) => {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map((r) => ({ ...r, payload: sql.json(r.payload as never) }));
      await t`insert into recap_2026 ${t(chunk, 'server_id', 'user_id', 'payload')}
        on conflict (server_id, user_id) do update set payload = excluded.payload, created_at = now()`;
    }
  });
  log(`저장 ${rows.length}행`);
  await sql`insert into recap_2026_world (server_id, payload) values (${SERVER}, ${sql.json(world as never)})
    on conflict (server_id) do update set payload = excluded.payload, created_at = now()`;
  log('대륙 저장');
}
await sql.end();
