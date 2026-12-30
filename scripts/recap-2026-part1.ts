/**
 * 2026 결산 1부(대륙 숫자) 집계 — 읽기 전용. 결과 JSON을 앱-변환 build.py가 읽어 1부 카드 숫자를 바꾼다.
 *
 *   DATABASE_URL=<prod> bun scripts/recap-2026-part1.ts --out f.json [--cut ISO] [--legacy-ex] [--melee-computed] [--require-melee YYYY-MM-DD]
 *
 * - 모든 카드를 같은 기준 시각(CUT, 기본 = 지금)으로 센다. '하루도 안 빠짐'류는 기준일 전날까지 꽉 찬 날(DAYS)만.
 * - 운영·테스트 계정(@ganghwa.app)은 늘 뺀다. 매크로 의심 계정(MACRO_NICKS)은 강화 기록(강화 로그·다이아 단축·연속 성공·
 *   행운/불운·매일 강화)에서만 뺀다 — 강화 수령 자동화가 의심되는 계정이라 그 밖의 기록(상자·대난투·레이드 등)은 그대로 센다(12-30 결정).
 * - --legacy-ex는 모든 카드에서 매크로 의심 계정을 빼서 12/23 판 숫자 재현 검증용.
 * - 지금 상태만 있는 값(연속 성공 최고·안 연 상자·장착 장비·거주지)은 기준 시각과 무관하게 실행 시점 값이다.
 */
import { writeFileSync } from 'node:fs';
import postgres from 'postgres';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const CUT_ARG = args.includes('--cut') ? args[args.indexOf('--cut') + 1] : null;
const LEGACY = args.includes('--legacy-ex');
// 대난투는 발표된 회차만 센다. 12/31처럼 9시대 계산 직후(발표 10시 전) 미리 모을 때만 --melee-computed로 계산 끝난 회차까지 넣는다
// — 결산 공개는 발표 뒤라 미리 알려지지 않는다.
const MELEE_OK = args.includes('--melee-computed') ? ['computed', 'revealed'] : ['revealed'];
// --require-melee YYYY-MM-DD: 그날 대난투가 집계 대상(위 상태)으로 들어오지 않으면 저장하지 않고 멈춘다(최종 수집 안전장치).
const REQUIRE_MELEE = args.includes('--require-melee') ? args[args.indexOf('--require-melee') + 1] : null;
if (!OUT) {
  console.error('사용법: --out f.json [--cut ISO] [--legacy-ex]');
  process.exit(1);
}
const SERVER = 1;
const OPEN = '2026-08-24T11:00:00+09:00';
const CUT = new Date(CUT_ARG ? Math.min(Date.parse(CUT_ARG), Date.now()) : Date.now()).toISOString();
const MACRO_NICKS = ['므무', '강화의신', '대장장이3fvs', '소울강', '다크앤다커', '악마', '규규', '제로', '군필여고생', '쫑꼬롱', '대장장이nqa9', '또자', '대장장이tcmi'];
const NICKS = LEGACY ? MACRO_NICKS : ['__none__'];

// KST 날짜 계산 — 기준일(CUT의 KST 날짜)과 그 전날까지의 꽉 찬 날 수.
const kstDate = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
const CUT_DAY = kstDate(CUT);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400_000);
const DAYS = dayDiff('2026-08-24', CUT_DAY); // 8/24 ~ 기준일 전날
const FULL_END = new Date(Date.parse(CUT_DAY + 'T00:00:00+09:00')).toISOString(); // 기준일 0시(꽉 찬 날의 끝)

const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 30 });
const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
type Row = Record<string, any>;

const D: Record<string, Row[]> = await sql.begin('read only', async (t) => {
  await t`set local statement_timeout = '600s'`;
  const out: Record<string, Row[]> = {};
  const q = async (k: string, p: Promise<Row[]>) => {
    out[k] = await p;
    log(`${k} ${out[k].length}`);
  };
  const EX = t`(select user_id from characters where server_id = ${SERVER} and nickname in ${t(NICKS)} union select id from auth.users where email ilike '%@ganghwa.app')`;
  const E = t`server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EX}`;
  // 강화 기록 전용 — 매크로 의심 계정까지 뺀다.
  const EXM = t`(select user_id from characters where server_id = ${SERVER} and nickname in ${t(MACRO_NICKS)} union select id from auth.users where email ilike '%@ganghwa.app')`;
  const EM = t`server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${EXM}`;
  const ACTIVE = (col: string) => t`exists (select 1 from enhancement_logs e where e.user_id = ${t(col)} and e.server_id = ${SERVER} and e.created_at > now() - interval '7 days')`;

  await q('chars', t`select user_id::text, nickname from characters where server_id = ${SERVER}`);
  await q('items', t`select id, name, code, slot::text slot from catalog_items`);
  // 수상자 그림 — 지금 대표 아바타의 정면(기본 아바타는 /sprites/default/… 상대 경로)
  await q('av', t`select c.nickname, p.rotations->>'south' south from characters c left join user_profiles p on p.id = c.active_profile_id where c.server_id = ${SERVER}`);
  await q('excl', t`select user_id::text from ${EX} x(user_id)`);
  await q('exclM', t`select user_id::text from ${EXM} x(user_id)`);

  // [1] 첫날 들어와 지금도 매주 오는 사람
  await q('firstDay', t`select c.nickname from characters c where c.server_id = ${SERVER}
    and (c.created_at at time zone 'Asia/Seoul')::date = date '2026-08-24' and c.last_seen_at >= ${CUT}::timestamptz - interval '7 days'
    and c.user_id not in ${EX} order by c.created_at`);
  // [2] 터줏대감상 — 지금 거주지에 제일 오래 산 사람(최근 7일 강화한 사람만)
  await q('home', t`select c.nickname, (c.residence_since at time zone 'Asia/Seoul')::date::text d, (select name from zones z where z.id = c.residence_zone_id) z
    from characters c where c.server_id = ${SERVER} and c.residence_since is not null and c.user_id not in ${EX} and ${ACTIVE('c.user_id')}
    order by c.residence_since limit 1`);
  // [4][5] 친구
  await q('friends', t`with f as (select requester_id a, addressee_id b from friend_links where server_id = ${SERVER} and status::text = 'accepted' and updated_at < ${CUT}),
      u as (select a x from f union all select b from f)
    select (select count(*) from f)::int pairs, (select count(distinct x) from u)::int people,
      (select count(*) from (select x from u group by 1 having count(*) > 10) s)::int p10,
      (select c.nickname from (select x, count(*) n from u where x not in ${EX} group by 1 order by 2 desc limit 1) m join characters c on c.user_id = m.x and c.server_id = ${SERVER}) top`);
  // [6] 개근 — 꽉 찬 날(8/24 ~ 기준일 전날)을 하루도 안 빠진 사람
  await q('checkAll', t`select c.nickname from (select user_id from checkin_claim_logs where server_id = ${SERVER} and claimed_at < ${FULL_END} and user_id not in ${EX}
    group by 1 having count(distinct kst_day) >= ${DAYS}) x join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  await q('enhAll', t`select c.nickname from (select user_id from enhancement_logs where server_id = ${SERVER} and created_at < ${FULL_END} and user_id not in ${EXM}
    group by 1 having count(distinct (created_at at time zone 'Asia/Seoul')::date) >= ${DAYS}) x join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [7] 합계
  await q('totals', t`select count(*)::int n, count(*) filter (where result::text = 'success')::int s, count(*) filter (where result::text = 'mega')::int m,
      count(*) filter (where result::text = 'hold')::int h, count(*) filter (where result::text = 'down')::int d,
      (sum(duration_ms) / 3600000.0)::float wait_h,
      count(*) filter (where effective_rate_bp >= 9800 and result::text in ('hold', 'down'))::int fail98
    from enhancement_logs where ${EM}`);
  await q('boxes', t`select count(*)::int n from supply_open_logs where ${E}`);
  await q('transcend', t`select count(*)::int n from transcend_logs where ${E}`);
  await q('gem', t`select sum(gems_spent)::bigint gems, (sum(reduced_ms) / 3600000.0)::float h from gem_time_reductions where ${EM}`);
  // [8] 행운·불운 — 3,000번 넘게 강화한 사람 중 기대 성공 대비
  await q('luck', t`select c.nickname, x.* from (select user_id, count(*)::int n, sum((result::text in ('success', 'mega'))::int)::int ok, (sum(effective_rate_bp) / 10000.0)::float exp
    from enhancement_logs where ${EM} group by 1 having count(*) >= 3000) x join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [9][11] 시간대·달
  await q('hours', t`select extract(hour from created_at at time zone 'Asia/Seoul')::int h, count(*)::int n from enhancement_logs where ${EM} group by 1`);
  await q('months', t`select extract(month from created_at at time zone 'Asia/Seoul')::int m, count(*)::int n from enhancement_logs where ${EM} group by 1`);
  // [10] 제일 바빴던 1분
  await q('busyMin', t`select to_char(date_trunc('minute', created_at) at time zone 'Asia/Seoul', 'MM-DD HH24:MI') m, count(*)::int n
    from enhancement_logs where ${EM} group by date_trunc('minute', created_at) order by n desc limit 1`);
  // [13] 제일 오래 묵힌 강화
  await q('overdue', t`select catalog_item_id, overdue_ms::float ms, to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') at,
      to_char((created_at - overdue_ms * interval '1 millisecond') at time zone 'Asia/Seoul', 'YYYY-MM-DD') full_at
    from enhancement_logs where ${EM} and overdue_ms is not null order by overdue_ms desc limit 1`);
  // [14][15] 제일 낮은 확률의 성공
  await q('rare', t`select (select nickname from characters c where c.user_id = l.user_id and c.server_id = ${SERVER}) nick, catalog_item_id, from_level, to_level, effective_rate_bp bp,
      to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') at
    from enhancement_logs l where ${EM} and result::text in ('success', 'mega') and effective_rate_bp > 0 order by effective_rate_bp, from_level desc limit 1`);
  // [16][17] 연속 성공(지금 값) · 꽉 찬 강화 성공률
  await q('succRun', t`select c.nickname, s.succ_run_max n from enhance_stats s join characters c on c.user_id = s.user_id and c.server_id = ${SERVER}
    where s.server_id = ${SERVER} and s.user_id not in ${EXM} order by s.succ_run_max desc nulls last limit 2`);
  await q('fullRate', t`select (100.0 * count(*) filter (where result::text in ('success', 'mega')) / count(*))::float p
    from enhancement_logs where ${EM} and duration_ms > 0 and elapsed_ms >= duration_ms`);
  // [18] 제일 많이 강화된 장비 10
  await q('itemTop', t`select catalog_item_id, count(*)::int n from enhancement_logs where ${EM} group by 1 order by 2 desc limit 10`);
  // [19] 한우물상 — 한 장비를 제일 많이 강화한 사람
  await q('oneItem', t`select c.nickname, x.catalog_item_id, x.n from (select user_id, catalog_item_id, count(*)::int n from enhancement_logs where ${EM} group by 1, 2 order by 3 desc limit 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [20] 지금 많이 끼고 있는 장비(지금 값)
  await q('worn', t`select ue.equipped_slot::text slot, ue.catalog_item_id, count(*)::int n from user_equipment ue
    where ue.server_id = ${SERVER} and ue.equipped_slot is not null group by 1, 2 order by 1, 3 desc`);
  // [21][22] 상자
  await q('boxDay', t`select (created_at at time zone 'Asia/Seoul')::date::text d, count(*)::int n from supply_open_logs where ${E} group by 1 order by 2 desc limit 2`);
  await q('boxUserDay', t`select c.nickname, x.d, x.n from (select user_id, (created_at at time zone 'Asia/Seoul')::date::text d, count(*)::int n from supply_open_logs where ${E} group by 1, 2 order by 3 desc limit 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [23][24] 안 연 상자(지금 값)
  await q('unopened', t`select c.nickname, x.n, x.total from (select user_id, sum(count)::bigint n, sum(sum(count)) over ()::bigint total from user_supply_boxes
    where server_id = ${SERVER} and user_id not in ${EX} group by 1 order by 2 desc limit 1) x join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [25][26] 아바타
  await q('avatars', t`select count(*)::int n from user_profiles where ${E} and rotations->>'south' like 'https://%'`);
  await q('avatarTop', t`select c.nickname, x.n from (select user_id, count(*)::int n from user_profiles where ${E} group by 1 order by 2 desc limit 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [27][28][29] 아바타 생성 — 성별·남자 최다·들고 태어난 장비
  await q('gender', t`select options->>'gender' g, count(*)::int n from profile_generation_jobs
    where server_id = ${SERVER} and created_at < ${CUT} and status::text = 'accepted' and options ? 'v3Appearance' group by 1`);
  await q('maleTop', t`select c.nickname, x.n from (select user_id, count(*)::int n from profile_generation_jobs
    where ${E} and status::text = 'accepted' and options->>'gender' = 'male' group by 1 order by 2 desc limit 1) x join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  for (const s of ['weaponKey', 'armorKey', 'accessoryKey']) {
    await q('avEq_' + s, t`select ci.name, ci.code, ci.slot::text slot, count(*)::int n from profile_generation_jobs j join catalog_items ci on ci.code = j.equipment_snapshot->>${s}
      where j.server_id = ${SERVER} and j.created_at < ${CUT} and j.status::text = 'accepted' and j.options ? 'v3Appearance' group by 1, 2, 3 order by 4 desc limit 3`);
  }
  // [30][31][32] 레이드
  await q('raidDmg', t`select sum(a.damage)::text dmg from raid_attacks a join raids r on r.id = a.raid_id where r.server_id = ${SERVER} and a.created_at < ${CUT}`);
  await q('raidBoss', t`select boss_code::text code, count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT} group by 1 order by 2 desc`);
  await q('raidHours', t`select extract(hour from opened_at at time zone 'Asia/Seoul')::int h, count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT} group by 1`);
  await q('raidMidnight', t`select count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT}
    and extract(hour from opened_at at time zone 'Asia/Seoul') = 0 and extract(minute from opened_at at time zone 'Asia/Seoul') < 5`);
  await q('raidPairs', t`with z as (select a.user_id a, b.user_id b, count(*) n from raid_participants a join raid_participants b on b.raid_id = a.raid_id and a.user_id < b.user_id
      join raids r on r.id = a.raid_id where r.server_id = ${SERVER} and r.opened_at < ${CUT} and a.user_id not in ${EX} and b.user_id not in ${EX} group by 1, 2)
    select max(n)::int top, count(*) filter (where n >= 100)::int p100, count(*) filter (where n >= 300)::int p300 from z`);
  // [33][34] 월드보스
  await q('wbBoss', t`select boss_code::text code, count(*)::int n from world_bosses where server_id = ${SERVER} and created_at < ${CUT} group by 1`);
  await q('weak', t`select w.finder_user_id::text uid, count(*)::int n, min((w.revealed_at at time zone 'Asia/Seoul')::date)::text d0, max((w.revealed_at at time zone 'Asia/Seoul')::date)::text d1
    from world_boss_weak_reveals w join world_bosses b on b.id = w.boss_id where b.server_id = ${SERVER} and w.revealed_at < ${CUT} and w.finder_user_id not in ${EX}
    group by 1 order by 2 desc, 4 limit 1`);
  // [35][36] 탑
  await q('towerFloors', t`select floor f, count(*)::int n, (100.0 * count(*) filter (where win) / count(*))::float p from tower_battles
    where server_id = ${SERVER} and created_at < ${CUT} and floor in (60, 70, 80, 90, 100) group by 1 order by 1 desc`);
  await q('towerGrind', t`select c.nickname, x.f, x.n from (select user_id, floor f, count(*)::int n from tower_battles where ${E} group by 1, 2 order by 3 desc limit 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [37]~[47] 대난투
  await q('meleeSeq', t`select id::int, battle_date::text d, champion_user_id::text uid, participant_count pc from melee_battles
    where server_id = ${SERVER} and created_at < ${CUT} and champion_user_id is not null and status::text in ${t(MELEE_OK)} order by battle_date, id`);
  await q('meleeUser', t`select p.user_id::text uid, count(*)::int n, count(*) filter (where p.final_rank <= 10)::int top10,
      count(*) filter (where p.final_rank = 1)::int r1, count(*) filter (where p.final_rank = 2)::int r2, count(*) filter (where p.final_rank = 3)::int r3
    from melee_participants p join melee_battles b on b.id = p.battle_id where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.champion_user_id is not null and b.status::text in ${t(MELEE_OK)} group by 1`);
  await q('meleeKills', t`select p.killer_user_id::text uid, p.user_id::text victim, count(*)::int n from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.status::text in ${t(MELEE_OK)} and p.killer_user_id is not null group by 1, 2`);
  // 라이벌 카드 연출 — 누가 누구를 언제 쓰러뜨렸는지(같은 회차 안에서는 탈락 라운드 순)
  await q('meleeKillEv', t`select b.battle_date::text d, p.killer_user_id::text k, p.user_id::text v from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.status::text in ${t(MELEE_OK)} and p.killer_user_id is not null order by b.battle_date, p.eliminated_round`);
  await q('zeroKill', t`with k as (select p.battle_id, p.killer_user_id uid from melee_participants p join melee_battles b on b.id = p.battle_id
      where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.status::text in ${t(MELEE_OK)} and p.killer_user_id is not null group by 1, 2)
    select (select nickname from characters c where c.user_id = p.user_id and c.server_id = ${SERVER}) nick, p.user_id::text uid, b.id::int battle_id, b.battle_date::text d,
      b.participant_count pc, b.total_rounds rounds, p.final_rank rk, p.eliminated_round er
    from melee_participants p join melee_battles b on b.id = p.battle_id left join k on k.battle_id = p.battle_id and k.uid = p.user_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.status::text in ${t(MELEE_OK)} and k.uid is null and p.final_rank <= 10 order by p.final_rank, b.participant_count desc`);
  // [41] 미꾸라지상 — 최다 우승자와 같은 회차에 제일 많이 나서고 한 번도 그에게 안 잡힌 사람
  await q('neverCaught', t`with ch as (select champion_user_id uid from melee_battles where server_id = ${SERVER} and created_at < ${CUT} and champion_user_id is not null and status::text in ${t(MELEE_OK)}
      group by 1 order by count(*) desc limit 1)
    select c.nickname, x.n from (select p.user_id, count(*)::int n, count(*) filter (where p.killer_user_id = (select uid from ch))::int k
      from melee_participants p join melee_battles b on b.id = p.battle_id
      where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.status::text in ${t(MELEE_OK)} and p.user_id <> (select uid from ch) and p.user_id not in ${EX}
        and exists (select 1 from melee_participants q where q.battle_id = b.id and q.user_id = (select uid from ch)) group by 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER} where x.k = 0 order by x.n desc limit 1`);
  // [48]~[51] 점령전
  await q('conq', t`select b.zone_id, z.name zone, b.battle_kst_day::text d, b.created_at, b.winner_guild_id::text gid, coalesce(g.name, b.winner_guild_name) guild
    from conquest_battles b join zones z on z.id = b.zone_id left join guilds g on g.id = b.winner_guild_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} order by b.zone_id, b.battle_kst_day, b.created_at`);
  // 제일 큰 전투 — 전투 당시 참가자 명단(finale.units: 신청자 전원 + 자동 수비 집행관, 쓰러진 사람 포함) 기준(12-31).
  // 신청 기록(guild_battle_deployments)은 집행관이 없고 나중에 지워진 행도 있어 인원이 모자랐다(12-02 58명 → 실제 60명).
  // 참가자 명단은 9-19부터 남았다(그 전 전투는 7명 안팎이라 순위에 영향 없음). 같은 인원이면 먼저 열린 전투.
  await q('bigBattle', t`select b.battle_kst_day::text d, z.name zone, b.zone_id, count(distinct x->>'userId')::int n,
      coalesce(g.name, b.winner_guild_name) winner
    from conquest_battles b join zones z on z.id = b.zone_id left join guilds g on g.id = b.winner_guild_id, jsonb_array_elements(b.finale->'units') x
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and b.published_at is not null
    group by b.id, 1, 2, 3, 5 order by 4 desc, 1 limit 1`);
  const bb = out.bigBattle[0];
  await q('bigUnits', bb ? t`select x->>'nickname' nick, x->>'role' role, (x->>'guildId')::int gid, x->>'guildName' gname, (x->>'survived')::boolean survived,
      p.rotations->>'south' south, coalesce(g.emblem_url, (select e.emblem_url from guild_emblems e where e.guild_id = g.id and e.emblem_url is not null order by e.created_at desc limit 1)) emblem
    from conquest_battles b, jsonb_array_elements(b.finale->'units') x
    left join characters c on c.user_id::text = x->>'userId' and c.server_id = ${SERVER}
    left join user_profiles p on p.id = c.active_profile_id
    left join guilds g on g.id = (x->>'guildId')::bigint
    where b.server_id = ${SERVER} and b.zone_id = ${bb.zone_id} and b.battle_kst_day = ${bb.d}::date` : t`select 1 where false`);
  await q('deployTop', t`select c.nickname, x.n from (select user_id, count(*)::int n from guild_battle_deployments where ${E} group by 1 order by 2 desc limit 1) x
    join characters c on c.user_id = x.user_id and c.server_id = ${SERVER}`);
  // [52] 연대기
  await q('chron', t`select kst_day::text d, headline from world_chronicle where server_id = ${SERVER} and headline is not null and kst_day < ${CUT_DAY}::date order by kst_day`);
  return out;
});
await sql.end();
log('읽기 끝');

const nick = new Map(D.chars.map((r) => [r.user_id as string, r.nickname as string]));
const itemName = new Map(D.items.map((r) => [Number(r.id), r.name as string]));
const itemCode = new Map(D.items.map((r) => [Number(r.id), r.code as string]));
const itemSlot = new Map(D.items.map((r) => [Number(r.id), r.slot as string]));
const excl = new Set(D.excl.map((r) => r.user_id as string));
const exclM = new Set(D.exclM.map((r) => r.user_id as string));
const nk = (u: string | null) => (u ? nick.get(u) ?? null : null);

// 대난투 — 우승 순서, 연승, 끊은 사람, 라이벌
const seq = D.meleeSeq;
if (REQUIRE_MELEE && !seq.some((r) => r.d === REQUIRE_MELEE)) {
  console.error(`멈춤: ${REQUIRE_MELEE} 대난투가 아직 집계 대상이 아니다(상태 ${MELEE_OK.join('/')} 아님 또는 기준 시각 전). 저장하지 않았다.`);
  process.exit(2);
}
const wins = new Map<string, number>();
for (const r of seq) wins.set(r.uid, (wins.get(r.uid) ?? 0) + 1);
const winList = [...wins].sort((a, b) => b[1] - a[1]).map(([u, n]) => ({ nick: nk(u), n }));
const champ = [...wins].sort((a, b) => b[1] - a[1])[0]![0];
let best = { n: 0, from: '', to: '', breakId: 0, breaker: null as string | null };
for (let i = 0; i < seq.length; ) {
  let j = i;
  while (j + 1 < seq.length && seq[j + 1]!.uid === seq[i]!.uid) j++;
  if (j - i + 1 > best.n) best = { n: j - i + 1, from: seq[i]!.d, to: seq[j]!.d, breakId: seq[j + 1]?.id ?? 0, breaker: nk(seq[j + 1]?.uid ?? null) };
  i = j + 1;
}
const bestNick = nk(seq.find((r) => r.d === best.from)!.uid);
// 챔피언(최다 우승자)의 연승을 끊은 기록 — 끊은 사람별 [날짜, 끊긴 연승]
const breaks = new Map<string, [string, number][]>();
let run = 0;
for (const r of seq) {
  if (r.uid === champ) run++;
  else {
    if (run > 0) breaks.set(r.uid, [...(breaks.get(r.uid) ?? []), [r.d, run]]);
    run = 0;
  }
}
const breakers = [...breaks].map(([u, l]) => ({ nick: nk(u), times: l.length, runs: l })).sort((a, b) => b.times - a.times || b.runs.reduce((s, x) => s + x[1], 0) - a.runs.reduce((s, x) => s + x[1], 0));
const mUser = new Map(D.meleeUser.map((r) => [r.uid as string, r]));
const champRow = mUser.get(champ)!;
const killsBy = new Map<string, number>();
const victims = new Set<string>();
const pair = new Map<string, number>();
for (const r of D.meleeKills) {
  killsBy.set(r.uid, (killsBy.get(r.uid) ?? 0) + r.n);
  if (r.uid === champ) victims.add(r.victim);
  pair.set(r.uid + '>' + r.victim, r.n);
}
const rivals: { a: string; b: string; ab: number; ba: number }[] = [];
for (const [k, ab] of pair) {
  const [a, b] = k.split('>') as [string, string];
  if (a >= b) continue;
  const ba = pair.get(b + '>' + a) ?? 0;
  if (Math.min(ab, ba) < 6 || excl.has(a) || excl.has(b) || !nk(a) || !nk(b)) continue;
  rivals.push({ a: nk(a)!, b: nk(b)!, ab, ba });
}
rivals.sort((x, y) => Math.abs(x.ab - x.ba) - Math.abs(y.ab - y.ba) || y.ab + y.ba - (x.ab + x.ba));
// 1 = a가 b를 쓰러뜨림, 0 = b가 a를 — 카드의 data-score 형식(날짜는 'M월 D일')
const kd = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const rivalSeq: [number, string][] = [];
if (rivals[0]) {
  const ua = [...nick].find(([, n]) => n === rivals[0]!.a)![0];
  const ub = [...nick].find(([, n]) => n === rivals[0]!.b)![0];
  for (const r of D.meleeKillEv) {
    if (r.k === ua && r.v === ub) rivalSeq.push([1, kd(r.d)]);
    else if (r.k === ub && r.v === ua) rivalSeq.push([0, kd(r.d)]);
  }
}
const noWin = [...mUser.values()].filter((r) => r.r1 === 0 && !excl.has(r.uid) && nk(r.uid)).sort((a, b) => b.r2 + b.r3 - (a.r2 + a.r3))[0]!;

// 점령전 — 주인이 제일 많이 바뀐 땅, 그 땅의 보유 일수, 최대 라이벌
const byZone = new Map<number, Row[]>();
for (const r of D.conq) byZone.set(r.zone_id, [...(byZone.get(r.zone_id) ?? []), r]);
const segsOf = (rows: Row[]) => {
  const segs: { guild: string; gid: string | null; from: string }[] = [];
  for (const r of rows) if (!segs.length || segs[segs.length - 1]!.gid !== r.gid) segs.push({ guild: r.guild, gid: r.gid, from: r.d });
  return segs;
};
let topZone = { id: 0, name: '', changes: -1 };
for (const [id, rows] of byZone) {
  const c = segsOf(rows).length - 1;
  if (c > topZone.changes) topZone = { id, name: rows[0]!.zone, changes: c };
}
const endDay = CUT_DAY; // 기준일까지 보유한 것으로 센다(옛 판은 12-24)
const zsegs = segsOf(byZone.get(topZone.id)!);
const held = new Map<string, number>();
zsegs.forEach((s, i) => {
  const to = zsegs[i + 1]?.from ?? endDay;
  held.set(s.guild, (held.get(s.guild) ?? 0) + dayDiff(s.from, to));
});
const takes = new Map<string, { n: number; m: Record<string, number> }>();
for (const rows of byZone.values()) {
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1]!, x = rows[i]!;
    if (!p.gid || !x.gid || p.gid === x.gid) continue;
    const k = x.guild + '>' + p.guild;
    const e = takes.get(k) ?? { n: 0, m: {} };
    e.n++;
    const mo = x.d.slice(5, 7);
    e.m[mo] = (e.m[mo] ?? 0) + 1;
    takes.set(k, e);
  }
}
let rivalG = { a: '', b: '', ab: 0, ba: 0, months: {} as Record<string, [number, number]>, seq: [] as [number, string][] };
for (const [k, e] of takes) {
  const [a, b] = k.split('>') as [string, string];
  const r = takes.get(b + '>' + a);
  if (!r || a > b) continue;
  if (e.n + r.n > rivalG.ab + rivalG.ba) {
    const months: Record<string, [number, number]> = {};
    for (const mo of new Set([...Object.keys(e.m), ...Object.keys(r.m)])) months[mo] = [e.m[mo] ?? 0, r.m[mo] ?? 0];
    rivalG = { a, b, ab: e.n, ba: r.n, months, seq: [] };
  }
}

// 라이벌 두 길드가 땅을 주고받은 순서(0 = a가 가져감, 1 = b가 가져감)
{
  const ev: { d: string; at: number; who: number }[] = [];
  for (const rows of byZone.values()) for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1]!, x = rows[i]!;
    if (!p.gid || !x.gid || p.gid === x.gid) continue;
    if (x.guild === rivalG.a && p.guild === rivalG.b) ev.push({ d: x.d, at: +new Date(x.created_at), who: 0 });
    else if (x.guild === rivalG.b && p.guild === rivalG.a) ev.push({ d: x.d, at: +new Date(x.created_at), who: 1 });
  }
  ev.sort((a, b) => a.at - b.at);
  rivalG.seq = ev.map((e) => [e.who, e.d]);
}
const T = D.totals[0]!;
const luck = D.luck.filter((r) => !exclM.has(r.user_id));
const lucky = [...luck].sort((a, b) => b.ok - b.exp - (a.ok - a.exp))[0]!;
const unlucky = [...luck].sort((a, b) => a.ok - a.exp - (b.ok - b.exp))[0]!;
const ov = D.overdue[0]!;
const rare = D.rare[0]!;
const zk = D.zeroKill;
const mins = (Date.parse(CUT) - Date.parse(OPEN)) / 60000;

const R = {
  cut: CUT,
  cutDay: CUT_DAY,
  days: DAYS,
  legacy: LEGACY,
  firstDay: D.firstDay.map((r) => r.nickname),
  home: D.home[0] ?? null,
  friends: D.friends[0],
  checkAll: D.checkAll.map((r) => r.nickname),
  enhAll: D.enhAll.map((r) => r.nickname),
  enh: { n: T.n, s: T.s, m: T.m, h: T.h, d: T.d },
  boxes: D.boxes[0]!.n,
  transcend: D.transcend[0]!.n,
  lucky: { nick: lucky.nickname, n: lucky.n, ok: lucky.ok, exp: Math.round(lucky.exp), pct: (100 * (lucky.ok - lucky.exp)) / lucky.exp },
  unlucky: { nick: unlucky.nickname, n: unlucky.n, ok: unlucky.ok, exp: Math.round(unlucky.exp), pct: (100 * (unlucky.n - unlucky.ok - (unlucky.n - unlucky.exp))) / (unlucky.n - unlucky.exp) },
  hours: Array.from({ length: 24 }, (_, h) => D.hours.find((r) => r.h === h)?.n ?? 0),
  months: Object.fromEntries(D.months.map((r) => [r.m, r.n])),
  busyMin: { ...D.busyMin[0], avg: Math.round(T.n / mins) },
  waitH: Math.round(T.wait_h),
  gem: { gems: Number(D.gem[0]!.gems), h: Math.round(D.gem[0]!.h) },
  overdue: { item: itemName.get(Number(ov.catalog_item_id)), days: dayDiff(ov.full_at, ov.at), at: ov.at, fullAt: ov.full_at },
  rare: { nick: rare.nick, item: itemName.get(Number(rare.catalog_item_id)), from: rare.from_level, to: rare.to_level, bp: rare.bp, at: rare.at },
  fail98: T.fail98,
  succRun: D.succRun.map((r) => ({ nick: r.nickname, n: r.n })),
  fullRate: D.fullRate[0]!.p,
  itemTop: D.itemTop.map((r) => ({ name: itemName.get(Number(r.catalog_item_id)), code: itemCode.get(Number(r.catalog_item_id)), slot: itemSlot.get(Number(r.catalog_item_id)), n: r.n })),
  oneItem: { nick: D.oneItem[0]!.nickname, item: itemName.get(Number(D.oneItem[0]!.catalog_item_id)), n: D.oneItem[0]!.n },
  worn: Object.fromEntries(['weapon', 'armor', 'accessory'].map((s) => [s, D.worn.filter((r) => r.slot === s).slice(0, 3).map((r) => ({ name: itemName.get(Number(r.catalog_item_id)), code: itemCode.get(Number(r.catalog_item_id)), slot: s, n: r.n }))])),
  boxDay: D.boxDay,
  boxUserDay: D.boxUserDay[0],
  unopened: { total: Number(D.unopened[0]!.total), top: D.unopened[0]!.nickname },
  avatars: D.avatars[0]!.n,
  avatarTop: D.avatarTop[0]!.nickname,
  gender: Object.fromEntries(D.gender.map((r) => [r.g, r.n])),
  maleTop: D.maleTop[0]!.nickname,
  avEq: { weapon: D.avEq_weaponKey, armor: D.avEq_armorKey, accessory: D.avEq_accessoryKey },
  raidDmg: D.raidDmg[0]!.dmg,
  raidBoss: D.raidBoss,
  raidHours: Array.from({ length: 24 }, (_, h) => D.raidHours.find((r) => r.h === h)?.n ?? 0),
  raidMidnight: D.raidMidnight[0]!.n,
  raidPairs: D.raidPairs[0],
  wbBoss: Object.fromEntries(D.wbBoss.map((r) => [r.code, r.n])),
  weak: D.weak[0] ? { nick: nk(D.weak[0].uid), n: D.weak[0].n, from: D.weak[0].d0, to: D.weak[0].d1 } : null,
  towerFloors: D.towerFloors,
  towerGrind: D.towerGrind[0],
  melee: {
    n: seq.length,
    wins: winList,
    champ: nk(champ),
    champTop10: champRow.top10,
    champN: champRow.n,
    champVictims: victims.size,
    champKills: killsBy.get(champ) ?? 0,
    podium: [...mUser.values()].filter((r) => r.r1 + r.r2 + r.r3 > 0).length,
    winners: wins.size,
    noWin: { nick: nk(noWin.uid), r2: noWin.r2, r3: noWin.r3 },
    streak: { nick: bestNick, ...best },
    breakers: breakers.map((b) => ({ nick: b.nick, times: b.times, runs: b.runs })),
    seq: seq.map((r) => nk(r.uid)),
    rival: rivals[0] ? { ...rivals[0], seq: rivalSeq } : null,
    attendAll: [...mUser.values()].filter((r) => r.n >= seq.length && !excl.has(r.uid)).map((r) => nk(r.uid)).filter(Boolean),
    zeroKill: { n: zk.length, best: zk[0] ?? null },
    neverCaught: D.neverCaught[0] ?? null,
  },
  conq: {
    zone: topZone.name,
    changes: topZone.changes,
    held: [...held].sort((a, b) => b[1] - a[1]),
    big: D.bigBattle[0] ? { ...D.bigBattle[0], units: D.bigUnits } : null,
    rival: rivalG,
  },
  deployTop: D.deployTop[0],
  chron: D.chron.map((r) => ({ d: r.d, h: String(r.headline).replace(/\{[guz]\|([^|}]+)(\|[^}]*)?\}/g, '$1') })),
};
// 상 수상자들의 대표 아바타 — 수상자가 바뀌면 build가 이 그림을 받아 쓴다.
const awardNicks = new Set<string>(
  [R.home?.nickname, R.friends?.top, R.lucky.nick, R.unlucky.nick, R.rare.nick, R.succRun[0]?.nick, R.oneItem.nick, R.boxUserDay?.nickname, R.unopened.top,
    R.avatarTop, R.maleTop, R.weak?.nick, R.towerGrind?.nickname, R.melee.noWin.nick, R.melee.neverCaught?.nickname, R.melee.breakers[0]?.nick,
    R.melee.zeroKill.best?.nick, R.deployTop?.nickname, R.melee.champ,
    R.melee.streak?.nick, R.melee.rival?.a, R.melee.rival?.b] // 최다 연승·라이벌 카드 아바타(12-31).filter((x): x is string => !!x),
);
const av = Object.fromEntries(D.av.filter((r) => awardNicks.has(r.nickname)).map((r) => [r.nickname as string, (r.south as string | null) ?? null]));
writeFileSync(OUT, JSON.stringify({ ...R, av }, null, 1));
log(`저장 ${OUT} · 기준 ${CUT} (기준일 ${CUT_DAY}, 꽉 찬 날 ${DAYS})`);
