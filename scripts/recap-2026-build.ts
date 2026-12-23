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
  const out: Record<string, Row[]> = {};
  const q = async (k: string, p: Promise<any>) => {
    out[k] = (await p) as Row[];
    log(`${k} ${out[k].length}`);
  };

  await q('chars', t`
    select c.user_id, c.nickname, to_char(c.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') joined,
      c.residence_move_count moves, c.guild_donation_count donations, c.representative_title_code rep,
      z.name home, g.name guild, g.id guild_id, to_char(gm.joined_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') guild_joined,
      up.rotations->>'south' avatar
    from characters c
    left join zones z on z.id = c.residence_zone_id and z.server_id = c.server_id
    left join guild_members gm on gm.user_id = c.user_id and gm.server_id = c.server_id
    left join guilds g on g.id = gm.guild_id
    left join user_profiles up on up.id = c.active_profile_id
    where c.server_id = ${SERVER} and c.created_at < ${CUT}`);

  await q('enh', t`
    select user_id, count(*)::int n,
      count(*) filter (where result::text = 'success')::int s, count(*) filter (where result::text = 'mega')::int m,
      count(*) filter (where result::text = 'hold')::int h, count(*) filter (where result::text = 'down')::int d,
      count(distinct (created_at at time zone 'Asia/Seoul')::date)::int days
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
    select (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT})::int enh,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and result::text = 'success')::int s,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and result::text = 'mega')::int m,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and result::text = 'hold')::int h,
      (select count(*) from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} and result::text = 'down')::int d,
      (select count(*) from supply_open_logs where server_id = ${SERVER} and created_at < ${CUT})::int boxes,
      (select count(*) from transcend_logs where server_id = ${SERVER} and created_at < ${CUT})::int transcend,
      (select coalesce(sum(delta), 0) from chuseok_songpyeon_ledger where server_id = ${SERVER} and delta > 0)::bigint song,
      (select coalesce(sum(delta), 0) from halloween_candy_ledger where server_id = ${SERVER} and delta > 0)::bigint candy,
      (select coalesce(sum(delta), 0) from christmas_ornament_ledger where server_id = ${SERVER} and delta > 0 and created_at < ${CUT})::bigint orn`);
  await q('wHours', t`select extract(hour from created_at at time zone 'Asia/Seoul')::int h, count(*)::int n from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('wMonths', t`select to_char(created_at at time zone 'Asia/Seoul', 'FMMM') m, count(*)::int n from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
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
  ['enh', 'firstEnh', 'fav', 'lucky', 'hold', 'boxes', 'boxItem', 'equip', 'best', 'raids', 'raidBoss', 'melee', 'meleeKills', 'meleeBest', 'killedMe', 'tower', 'towerWall', 'wb', 'exped', 'friends', 'checkin', 'titles', 'avatars', 'made', 'mails', 'song', 'candy', 'orn'].map((k) => [k, byUser(D[k])]),
) as Record<string, Map<string, Row>>;
const hours = groupUser(D.hours);
const buddies = groupUser(D.raidBuddy);

// 강화 횟수 순위 — 제외 계정은 줄에서 빼고 센다(본인이 제외 계정이면 순위 없음).
const enhRanked = D.enh.filter((r) => !excl.has(r.user_id)).sort((a, b) => b.n - a.n);
const enhRank = new Map(enhRanked.map((r, i) => [r.user_id as string, i + 1]));
const enhPeople = enhRanked.length;
const enhAvg = Math.round(enhRanked.reduce((a, r) => a + r.n, 0) / Math.max(1, enhPeople));

function build(u: Row) {
  const id = u.user_id as string;
  const g = (k: string) => M[k].get(id);
  const e = g('enh');
  const hr = new Array(24).fill(0);
  for (const h of hours.get(id) ?? []) hr[h.h] = h.n;
  const best = g('best');
  return {
    v: 1,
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
