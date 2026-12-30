/**
 * 2026 결산 엔딩 크레딧 집계 — 읽기 전용. 1부 집계(recap-2026-part1.ts)가 다루지 않는 크레딧 줄만 센다.
 * 결과 JSON을 앱-변환 build.py(RECAP_CREDITS)가 읽어 크레딧을 바꾼다.
 *
 *   DATABASE_URL=<prod> bun scripts/recap-2026-credits.ts --out f.json [--cut ISO]
 *
 * - 기준 시각(CUT)은 1부와 같게 준다(기본 = 지금). 운영·테스트 계정(@ganghwa.app)은 늘 뺀다.
 * - 매크로 의심 계정은 강화 기록(제일 높은 강화·제일 높은 확률의 실패)에서만 뺀다(12-30 결정, 1부와 같다).
 * - 길드 목록은 해산된 길드까지 이름 이력(연대기·점령전·개명 기록)으로 되살린다 — 이름이 하나도 안 남은 길드는 뺀다.
 * - 지금 상태만 있는 값(탑 최고 층·장비 최고 강화)은 실행 시점 값이다.
 */
import { writeFileSync } from 'node:fs';
import postgres from 'postgres';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const CUT_ARG = args.includes('--cut') ? args[args.indexOf('--cut') + 1] : null;
if (!OUT) {
  console.error('사용법: --out f.json [--cut ISO]');
  process.exit(1);
}
const SERVER = 1;
const CUT = new Date(CUT_ARG ? Math.min(Date.parse(CUT_ARG), Date.now()) : Date.now()).toISOString();
const MACRO_NICKS = ['므무', '강화의신', '대장장이3fvs', '소울강', '다크앤다커', '악마', '규규', '제로', '군필여고생', '쫑꼬롱', '대장장이nqa9', '또자', '대장장이tcmi'];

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
  const OPS = t`(select id from auth.users where email ilike '%@ganghwa.app')`;
  const EXM = t`(select user_id from characters where server_id = ${SERVER} and nickname in ${t(MACRO_NICKS)} union select id from auth.users where email ilike '%@ganghwa.app')`;

  // 대륙의 기록 — 제일 높은 강화(지금 장비 최고 레벨), 제일 높은 확률의 실패
  await q('maxEnh', t`select c.nickname, ci.name item, ue.max_enhance_level lv from user_equipment ue
    join characters c on c.user_id = ue.user_id and c.server_id = ue.server_id join catalog_items ci on ci.id = ue.catalog_item_id
    where ue.server_id = ${SERVER} and ue.user_id not in ${EXM}
    order by ue.max_enhance_level desc, ue.max_enhance_reached_at limit 1`);
  await q('failMax', t`select c.nickname, ci.name item, e.to_level, e.from_level, e.effective_rate_bp bp from enhancement_logs e
    join characters c on c.user_id = e.user_id and c.server_id = e.server_id join catalog_items ci on ci.id = e.catalog_item_id
    where e.server_id = ${SERVER} and e.created_at < ${CUT} and e.result in ('hold', 'down') and e.user_id not in ${EXM}
    order by e.effective_rate_bp desc, e.created_at limit 1`);
  // 무한의 탑
  await q('tower', t`select (select count(*) from tower_battles where server_id = ${SERVER} and created_at < ${CUT} and user_id not in ${OPS})::int battles,
    (select max(best_floor) from tower_progress where server_id = ${SERVER} and user_id not in ${OPS})::int top`);
  // 파견
  await q('exp', t`select count(*)::int started, count(*) filter (where crit)::int crit, round(sum(duration_ms) / 3600000.0)::int hours
    from expeditions where server_id = ${SERVER} and started_at < ${CUT} and user_id not in ${OPS}`);
  // 칭호
  await q('titles', t`select count(*)::int earned, count(distinct title_code)::int kinds from user_titles
    where server_id = ${SERVER} and earned_at < ${CUT} and user_id not in ${OPS}`);
  await q('titleSolo', t`select count(*)::int n from (select title_code from user_titles
    where server_id = ${SERVER} and earned_at < ${CUT} and user_id not in ${OPS} group by 1 having count(*) = 1) z`);
  await q('titleCommon', t`select title_code code, count(*)::int n from user_titles
    where server_id = ${SERVER} and earned_at < ${CUT} and user_id not in ${OPS} group by 1 order by 2 desc limit 1`);
  // 상자에서 제일 많이 나온 장비
  await q('dropTop', t`select ci.name item, ci.code, ci.slot::text slot, count(*)::int n from supply_open_logs l join catalog_items ci on ci.id = l.catalog_item_id
    where l.server_id = ${SERVER} and l.created_at < ${CUT} and l.user_id not in ${OPS} group by 1, 2, 3 order by 4 desc limit 1`);
  // 크리스마스 오너먼트(적립 중이면 기준 시각까지)
  await q('xmas', t`select coalesce(sum(delta), 0)::text n from christmas_ornament_ledger
    where server_id = ${SERVER} and kind = 'earn' and created_at < ${CUT} and user_id not in ${OPS}`);
  // 레이드 수(끝 문단)
  await q('raids', t`select count(*)::int n from raids where server_id = ${SERVER} and opened_at < ${CUT}`);
  // 땅을 제일 오래 지킨 길드 — 실제 보유 기간(점령한 날부터 주인이 바뀌거나 비워진 날까지, 지금도 쥐고 있으면 기준일까지).
  // 연대기 사실표(chronicle.ts loadOwnershipEvents)와 같은 소유 이력: 점령전 승자 + 방치 중립화 + 길드 해산(KST+1시간 날짜).
  // 옛 판은 '같은 길드가 이어 이긴 전투일 수'를 세어 왕국을 석 달 넘게 쥔 Winners가 23일로 나왔다(12-30 점검).
  await q('own', t`select b.battle_kst_day::text d, z.name zone, b.winner_guild_id::int gid, coalesce(g.name, b.winner_guild_name) gname
    from conquest_battles b join zones z on z.id = b.zone_id left join guilds g on g.id = b.winner_guild_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and (b.winner_guild_id is not null or b.winner_guild_name is not null)`);
  await q('ownNeutral', t`select we.detail->>'battleDay' d, zn zone from world_events we, jsonb_array_elements_text(coalesce(we.detail->'zones', '[]'::jsonb)) zn
      where we.server_id = ${SERVER} and we.type = 'zone_neutralized' and we.created_at < ${CUT}
    union all
    select to_char(((we.created_at at time zone 'Asia/Seoul') + interval '1 hour')::date, 'YYYY-MM-DD') d, zn zone
      from world_events we, jsonb_array_elements_text(coalesce(we.detail->'zones', '[]'::jsonb)) zn
      where we.server_id = ${SERVER} and we.type = 'guild_disband' and we.created_at < ${CUT}`);
  // 대륙의 길드 — 이름 이력 원자료
  await q('gIds', t`select guild_id::int id, min(created_at) f, bool_or(action = 'disband') dis from guild_audit_log
    where server_id = ${SERVER} and guild_id is not null and created_at < ${CUT} group by 1 order by 2`);
  await q('gCur', t`select id::int, name, emblem_url e from guilds where server_id = ${SERVER}`);
  await q('gRefs', t`select (r->>'id')::int id, r->>'name' name, r->>'emblemUrl' e from world_chronicle, jsonb_array_elements(guild_refs) r
    where server_id = ${SERVER} and r->>'id' is not null order by kst_day`);
  await q('gCb', t`select winner_guild_id::int id, winner_guild_name name from conquest_battles
    where server_id = ${SERVER} and winner_guild_name is not null and created_at < ${CUT} group by 1, 2 order by min(battle_kst_day)`);
  await q('gRen', t`select guild_id::int id, detail->>'before' b, detail->>'after' a from guild_audit_log
    where server_id = ${SERVER} and action = 'rename' and created_at < ${CUT} order by created_at`);
  await q('gEm', t`select distinct on (guild_id) guild_id::int id, emblem_url e from guild_emblems where emblem_url is not null order by guild_id, created_at desc`);
  // 대륙을 채운 이름들 — 강화를 한 번이라도 한 대장장이, 첫 강화 순(기본 닉네임 대장장이xxxx는 build에서 뺀다)
  await q('names', t`select c.nickname from characters c join enhancement_logs e on e.user_id = c.user_id and e.server_id = c.server_id
    where c.server_id = ${SERVER} and e.created_at < ${CUT} and c.user_id not in ${OPS} group by c.user_id, c.nickname order by min(e.created_at)`);
  return out;
});
await sql.end();

// 길드 이름 이력 조립 — 이름이 남은 길드만, 처음 기록 순.
type G = { id: number; names: string[]; first: string | null; dis: boolean; cur: boolean; e: string | null };
const G = new Map<number, G>();
const g = (id: number) => G.get(id) ?? (G.set(id, { id, names: [], first: null, dis: false, cur: false, e: null }), G.get(id)!);
const addn = (x: G, n: string | null) => { if (n && !x.names.includes(n)) x.names.push(n); };
for (const r of D.gIds!) Object.assign(g(r.id), { first: new Date(r.f).toISOString(), dis: r.dis });
for (const r of D.gRefs!) { const x = g(r.id); addn(x, r.name); if (r.e) x.e = r.e; }
for (const r of D.gCb!) addn(g(r.id), r.name);
for (const r of D.gRen!) { const x = g(r.id); addn(x, r.b); addn(x, r.a); }
for (const r of D.gCur!) { const x = g(r.id); x.cur = true; addn(x, r.name); if (r.e) x.e = r.e; }
for (const r of D.gEm!) { const x = G.get(r.id); if (x && !x.e) x.e = r.e; }
const guilds = [...G.values()].filter((x) => x.names.length && x.first && x.first < CUT).sort((a, b) => a.first!.localeCompare(b.first!) || a.id - b.id);

// 소유 이력 재생 — 날마다 중립화 먼저, 그다음 그날 전투 승자(chronicle-history replayOwnership과 같은 순서).
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);
const CUT_DAY = kstDay(CUT);
const dd = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400_000);
type Ev = { d: string; zone: string; key: string | null; name: string | null };
const evs: Ev[] = [
  ...D.ownNeutral!.filter((r) => r.d && r.d <= CUT_DAY).map((r) => ({ d: r.d as string, zone: r.zone as string, key: null, name: null })),
  ...D.own!.map((r) => ({ d: r.d as string, zone: r.zone as string, key: r.gid != null ? 'g' + r.gid : 'n' + r.gname, name: r.gname as string })),
];
const days = [...new Set(evs.map((e) => e.d))].sort();
const cur = new Map<string, { key: string | null; name: string | null; from: string }>();
const holds: { zone: string; guild: string; days: number; from: string; to: string | null }[] = [];
const close = (zone: string, c: { key: string | null; name: string | null; from: string }, to: string | null) => {
  if (c.key) holds.push({ zone, guild: c.name!, from: c.from, to, days: dd(c.from, to ?? CUT_DAY) });
};
for (const d of days) {
  const today = evs.filter((e) => e.d === d);
  const next = new Map<string, { key: string | null; name: string | null }>();
  for (const e of today) if (!e.key) next.set(e.zone, { key: null, name: null });
  for (const e of today) if (e.key) next.set(e.zone, { key: e.key, name: e.name });
  for (const [zone, n] of next) {
    const c = cur.get(zone);
    if (c && c.key === n.key) continue;
    if (c) close(zone, c, d);
    cur.set(zone, { ...n, from: d });
  }
}
for (const [zone, c] of cur) close(zone, c, null);
holds.sort((a, b) => b.days - a.days || a.from.localeCompare(b.from));

const r0 = (k: string) => D[k]![0] ?? null;
const result = {
  cut: CUT,
  maxEnh: r0('maxEnh'),
  failMax: r0('failMax'),
  tower: r0('tower'),
  exp: r0('exp'),
  titles: { ...r0('titles'), solo: r0('titleSolo')!.n, common: r0('titleCommon') },
  dropTop: r0('dropTop'),
  xmas: Number(r0('xmas')!.n),
  raids: r0('raids')!.n,
  // ongoing = 기준일에도 그 길드가 쥐고 있음
  hold: holds.slice(0, 3).map((h) => ({ zone: h.zone, guild: h.guild, days: h.days, from: h.from, ongoing: h.to === null })),
  guilds: guilds.map((x) => ({ id: x.id, names: x.names, first: x.first, cur: x.cur, e: x.e })),
  names: D.names!.map((r) => r.nickname as string),
};
writeFileSync(OUT!, JSON.stringify(result, null, 1));
log(`저장 ${OUT} — 길드 ${result.guilds.length} · 이름 ${result.names.length}`);
