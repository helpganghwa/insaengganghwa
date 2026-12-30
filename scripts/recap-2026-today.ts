/**
 * 2026 결산 '그리고 오늘' 집계 — 1서버 유저마다 처음 기록과 오늘 기록(장면 한 편 분량)을 만들어
 * recap_2026.payload.today에 저장한다. 줄이 5개 미만이면 저장하지 않는다(그 유저는 공통 엔딩).
 *
 * 기준: --cut 이전 기록만(기본 2026-12-31 10:30 KST = 그날 대난투 발표 뒤, 공개 11시 전. 지금이 그보다 이르면 지금까지).
 *
 *   DATABASE_URL=... bun scripts/recap-2026-today.ts --nick <닉네임> [--out f.json]  # 쓰지 않고 한 사람 결과만 출력
 *   DATABASE_URL=... bun scripts/recap-2026-today.ts --write           # 전 유저 저장(같은 키 덮어쓰기)
 *   DATABASE_URL=... bun scripts/recap-2026-today.ts --save f.json     # 쓰지 않고 전 유저 결과를 파일로(리허설·예비본)
 *   DATABASE_URL=... bun scripts/recap-2026-today.ts --write --from f.json  # 읽기 없이 예비본 파일을 그대로 저장
 *
 * 읽기는 한 번의 read only 트랜잭션, 쓰기는 별도 트랜잭션(한 사람씩 upsert, 기존 payload에 today만 합친다).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import postgres from 'postgres';

import { RAID_BOSSES, type RaidBoss } from '../lib/game/raid/bosses';
import { REGION_META, type Region } from '../lib/game/guild/region-meta';
import { TITLE_BY_CODE } from '../lib/game/titles/defs';

const SERVER = 1;
const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const NICK = args.includes('--nick') ? args[args.indexOf('--nick') + 1] : null;
const SAVE = args.includes('--save') ? args[args.indexOf('--save') + 1] : null;
const FROM = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const CUT_ARG = args.includes('--cut') ? args[args.indexOf('--cut') + 1] : '2026-12-31T10:30:00+09:00';
if ((!WRITE && !NICK && !SAVE) || (FROM && !WRITE)) {
  console.error('사용법: --nick <닉네임> | --save f.json | --write [--cut ISO] | --write --from f.json');
  process.exit(1);
}
const CUT = new Date(Math.min(new Date(CUT_ARG).getTime(), Date.now())).toISOString();
/** 장면 줄이 이보다 적으면 공통 엔딩(사용자 확정 12-30). */
const MIN_ROWS = 5;
/** 아바타 교차 전환에 쓰는 그림 수 상한 — 장면 데이터를 가볍게. */
const MAX_AV = 30;

const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 30 });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 집계 행은 쿼리마다 모양이 달라 느슨하게 받는다
type Row = Record<string, any>;
const group = (rows: Row[], key = 'user_id') => {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = String(r[key]);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return m;
};
const first = (rows: Row[], key = 'user_id') => new Map(rows.map((r) => [String(r[key]), r]));

const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

if (FROM) {
  // 예비본으로 저장 — 리허설 때 --save로 받아 둔 결과를 읽기 없이 그대로 쓴다.
  const saved = JSON.parse(readFileSync(FROM, 'utf8')) as { cut: string; results: { uid: string; today: unknown }[] };
  log(`예비본 ${FROM} · 기준 ${saved.cut} · 장면 ${saved.results.length}명`);
  await writeAll(saved.results);
  await sql.end();
  process.exit(0);
}

const D = await sql.begin('read only', async (t) => {
  await t`set local statement_timeout = '900s'`;
  const out: Record<string, Row[]> = {};
  const q = async (k: string, p: Promise<unknown>) => {
    out[k] = (await p) as Row[];
    log(`${k} ${out[k].length}`);
  };
  const kst = (col: string) => t.unsafe(`to_char(${col} at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI')`);
  const day = (col: string) => t.unsafe(`to_char(${col} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`);

  await q('chars', t`select user_id, nickname, ${kst('created_at')} at from characters
    where server_id = ${SERVER} and created_at < ${CUT}`);
  await q('items', t`select id, name from catalog_items`);

  // 첫 상자와 그 장비의 날마다 마지막 단계·지금 단계
  await q('box', t`select distinct on (user_id) user_id, catalog_item_id cid, ${kst('created_at')} at
    from supply_open_logs where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at`);
  await q('boxLv', t`with fb as (select distinct on (user_id) user_id, catalog_item_id cid from supply_open_logs
      where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at)
    select e.user_id, ${day('e.created_at')} d, (array_agg(e.to_level order by e.created_at desc))[1] v
    from enhancement_logs e join fb on fb.user_id = e.user_id and fb.cid = e.catalog_item_id
    where e.server_id = ${SERVER} and e.created_at < ${CUT} group by 1, 2`);
  await q('equip', t`select user_id, catalog_item_id cid, enhance_level lv, transcend_level tl from user_equipment where server_id = ${SERVER}`);

  // 첫 망치와 날마다 강화 횟수
  await q('enh', t`select distinct on (user_id) user_id, from_level f, to_level l, result::text r, ${kst('created_at')} at
    from enhancement_logs where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at`);
  await q('enhDay', t`select user_id, ${day('created_at')} d, count(*)::int n from enhancement_logs
    where server_id = ${SERVER} and created_at < ${CUT} group by 1, 2`);

  // 첫 초월과 그 장비의 날마다 최고 초월
  await q('tr', t`select distinct on (user_id) user_id, catalog_item_id cid, to_t, ${kst('created_at')} at
    from transcend_logs where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at`);
  await q('trDay', t`with ft as (select distinct on (user_id) user_id, catalog_item_id cid from transcend_logs
      where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at)
    select l.user_id, ${day('l.created_at')} d, max(l.to_t)::int v from transcend_logs l
    join ft on ft.user_id = l.user_id and ft.cid = l.catalog_item_id
    where l.server_id = ${SERVER} and l.created_at < ${CUT} group by 1, 2`);

  // 길드 들고 남(활동 로그) + 해산 + 이름
  await q('gev', t`select action, actor_user_id actor, target_user_id target, guild_id gid, ${kst('created_at')} at
    from guild_audit_log where server_id = ${SERVER} and created_at < ${CUT}
      and action in ('join', 'leave', 'kick', 'disband') order by created_at`);
  await q('guilds', t`select id, name from guilds where server_id = ${SERVER}`);
  await q('gmem', t`select user_id, guild_id gid from guild_members where server_id = ${SERVER}`);

  // 아바타
  await q('av', t`select user_id, ${kst('created_at')} at, rotations->>'south' img from user_profiles
    where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at`);

  // 레이드 참여(친구와 함께한 판을 세려고 판 단위로 받는다)
  await q('raid', t`select p.user_id, p.raid_id, r.boss_code boss, ${kst('p.joined_at')} at from raid_participants p
    join raids r on r.id = p.raid_id where r.server_id = ${SERVER} and p.joined_at < ${CUT}`);

  // 친구(수락 시각 = 마지막 갱신)
  await q('fr', t`select requester_id a, addressee_id b, ${kst('updated_at')} at from friend_links
    where server_id = ${SERVER} and status = 'accepted' and updated_at < ${CUT}`);

  await q('title', t`select user_id, title_code code, ${kst('earned_at')} at from user_titles
    where server_id = ${SERVER} and earned_at < ${CUT} and title_code not like 'pay%' order by user_id, earned_at, title_code`);

  await q('melee', t`select p.user_id, b.participant_count cnt, p.final_rank rk, p.guild_name gn, ${kst('b.created_at')} at
    from melee_participants p join melee_battles b on b.id = p.battle_id
    where b.server_id = ${SERVER} and b.created_at < ${CUT} and p.final_rank is not null order by p.user_id, b.created_at`);

  await q('exp', t`select user_id, region, ${kst('started_at')} at from expeditions
    where server_id = ${SERVER} and started_at < ${CUT} order by user_id, started_at`);

  await q('tower', t`select user_id, floor, win, ${kst('created_at')} at from tower_battles
    where server_id = ${SERVER} and created_at < ${CUT} order by user_id, created_at`);
  await q('towerBest', t`select user_id, best_floor v from tower_progress where server_id = ${SERVER}`);

  await q('wb', t`select x.user_id, x.at, b.stage from (
      select user_id, boss_id, ${kst('joined_at')} at from world_boss_party_members where server_id = ${SERVER} and joined_at < ${CUT}
      union all
      select user_id, boss_id, ${kst('created_at')} at from world_boss_guild_hits where server_id = ${SERVER} and created_at < ${CUT}
    ) x join world_bosses b on b.id = x.boss_id where b.server_id = ${SERVER} order by x.user_id, x.at`);
  return out;
});

// ── 날짜 도우미 ──
const dayOf = (at: string) => at.slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const END_DAY = new Date(Date.parse(CUT) - 1 + 9 * 3600000).toISOString().slice(0, 10); // KST 기준 마지막 날
const md = (at: string) => `${Number(at.slice(5, 7))}.${Number(at.slice(8, 10))} ${at.slice(11, 16)}`;
const fmt = (n: number) => n.toLocaleString('ko-KR');

const items = new Map(D.items.map((r) => [String(r.id), r.name as string]));
const guildName = new Map(D.guilds.map((r) => [String(r.id), r.name as string]));
const nickOf = new Map(D.chars.map((r) => [String(r.user_id), r.nickname as string]));
const equipBy = new Map(D.equip.map((r) => [`${r.user_id}|${r.cid}`, r]));
const box = first(D.box), enh = first(D.enh), tr = first(D.tr);
const boxLv = group(D.boxLv), enhDay = group(D.enhDay), trDay = group(D.trDay);
const avBy = group(D.av), raidBy = group(D.raid), titleBy = group(D.title), meleeBy = group(D.melee), expBy = group(D.exp);
const towerBy = group(D.tower), wbBy = group(D.wb);
const towerBest = new Map(D.towerBest.map((r) => [String(r.user_id), Number(r.v)]));
const gmem = new Map(D.gmem.map((r) => [String(r.user_id), String(r.gid)]));

// 판마다 참여자 — 첫 친구와 함께한 레이드 수
const raidUsers = new Map<string, Set<string>>();
for (const r of D.raid) {
  const k = String(r.raid_id);
  if (!raidUsers.has(k)) raidUsers.set(k, new Set());
  raidUsers.get(k)!.add(String(r.user_id));
}
const friendsBy = new Map<string, { other: string; at: string }[]>();
for (const f of D.fr) {
  for (const [me, other] of [[String(f.a), String(f.b)], [String(f.b), String(f.a)]]) {
    if (!friendsBy.has(me)) friendsBy.set(me, []);
    friendsBy.get(me)!.push({ other, at: f.at });
  }
}
// 길드 해산 시각(길드별)
const disbandAt = new Map<string, string>();
for (const e of D.gev) if (e.action === 'disband') disbandAt.set(String(e.gid), e.at);
const gevBy = new Map<string, Row[]>();
for (const e of D.gev) {
  const who = e.action === 'kick' ? e.target : e.actor;
  if (e.action === 'disband' || !who) continue;
  const k = String(who);
  if (!gevBy.has(k)) gevBy.set(k, []);
  gevBy.get(k)!.push(e);
}

const ENH_LABEL: Record<string, string> = { success: '성공', mega: '대성공', hold: '유지', down: '하락' };

type SceneRow = [string, string, string, string, string, number | null, number | null, string, string];
type Today = { v: 1; nick: string; start: string; n: number; R: SceneRow[]; SER: (number | string | null)[][]; AV: string[]; AT: string[] };

function build(uid: string, joinedAt: string): Today | null {
  const nick = nickOf.get(uid) ?? '';
  const start = dayOf(joinedAt);
  const N = diffDays(start, END_DAY) + 1;
  if (N < 1) return null;
  const idx = (at: string) => Math.max(0, Math.min(N - 1, diffDays(start, dayOf(at))));
  /** 날마다 값(없으면 null) — 사건 목록을 날짜 순서로 접어 이어 간다. */
  const series = (events: { at: string; v: number | string | null }[], fold: (prev: number | string | null, v: number | string | null) => number | string | null, init: number | string | null = null) => {
    const out: (number | string | null)[] = new Array(N).fill(null);
    const byDay = new Map<number, (number | string | null)[]>();
    for (const e of events) {
      const i = idx(e.at);
      if (!byDay.has(i)) byDay.set(i, []);
      byDay.get(i)!.push(e.v);
    }
    let cur = init;
    let started = false;
    for (let i = 0; i < N; i++) {
      for (const v of byDay.get(i) ?? []) {
        cur = fold(cur, v);
        started = true;
      }
      out[i] = started ? cur : null;
    }
    return out;
  };
  const cum = (ats: string[]) => series(ats.map((at) => ({ at, v: 1 })), (p, v) => Number(p ?? 0) + Number(v));
  const cummax = (ev: { at: string; v: number }[]) => series(ev, (p, v) => Math.max(Number(p ?? 0), Number(v)));

  const rows: { at: string; r: SceneRow; s: (number | string | null)[] }[] = [];

  // 1 대륙에 첫발
  rows.push({ at: joinedAt, r: [md(joinedAt), '대륙에 첫발', '1일째', '', `${fmt(N)}일째`, 1, N, '', '일째'], s: Array.from({ length: N }, (_, i) => i + 1) });

  // 2 첫 상자
  const b = box.get(uid);
  if (b) {
    const name = items.get(String(b.cid)) ?? '';
    const now = Number(equipBy.get(`${uid}|${b.cid}`)?.lv ?? 0);
    const s = series([{ at: b.at, v: 0 }, ...(boxLv.get(uid) ?? []).map((x) => ({ at: `${x.d} 23:59`, v: Number(x.v) }))], (_p, v) => v);
    s[N - 1] = now;
    if (name) rows.push({ at: b.at, r: [md(b.at), '첫 상자', `${name} +0`, name, `+${fmt(now)}`, 0, now, '+', ''], s });
  }

  // 3 첫 망치
  const e = enh.get(uid);
  if (e) {
    const days = enhDay.get(uid) ?? [];
    const total = days.reduce((a, x) => a + Number(x.n), 0);
    const lv = e.r === 'hold' ? e.f : e.l;
    const s = series(days.map((x) => ({ at: `${x.d} 00:00`, v: Number(x.n) })), (p, v) => Number(p ?? 0) + Number(v));
    rows.push({ at: e.at, r: [md(e.at), '첫 망치', `+${lv} ${ENH_LABEL[e.r] ?? ''}`.trim(), '강화', `${fmt(total)}번`, 1, total, '', '번'], s });
  }

  // 4 첫 초월
  const t = tr.get(uid);
  if (t) {
    const name = items.get(String(t.cid)) ?? '';
    const now = Number(equipBy.get(`${uid}|${t.cid}`)?.tl ?? t.to_t);
    const s = cummax([{ at: t.at, v: Number(t.to_t) }, ...(trDay.get(uid) ?? []).map((x) => ({ at: `${x.d} 23:59`, v: Number(x.v) }))]);
    s[N - 1] = now;
    if (name) rows.push({ at: t.at, r: [md(t.at), '첫 초월', `${name} 초월 ${t.to_t}`, name, `초월 ${fmt(now)}`, Number(t.to_t), now, '초월 ', ''], s });
  }

  // 5 첫 길드 — 들고 난 기록을 날짜 순으로 따라가며 그날 마지막 소속 이름
  const gev = (gevBy.get(uid) ?? []).slice();
  // 해산한 길드는 guilds에 없다 — 그 길드에 있던 동안 나간 대난투에 남은 길드 이름으로 찾는다.
  const nameAt = (x: Row, i: number) => {
    const known = guildName.get(String(x.gid));
    if (known) return known;
    const until = gev.slice(i + 1).find((y) => y.action !== 'join')?.at ?? disbandAt.get(String(x.gid)) ?? '9999';
    return (meleeBy.get(uid) ?? []).find((m) => m.gn && m.at >= x.at && m.at < until)?.gn as string | undefined;
  };
  const joinIdx = gev.findIndex((x) => x.action === 'join');
  const firstJoin = joinIdx >= 0 ? gev[joinIdx] : undefined;
  const firstName = firstJoin ? nameAt(firstJoin, joinIdx) : undefined;
  if (firstJoin && firstName) {
    const ev: { at: string; v: string | null }[] = [];
    for (const [i, x] of gev.entries()) {
      if (x.action === 'join') {
        ev.push({ at: x.at, v: nameAt(x, i) ?? null });
        const dis = disbandAt.get(String(x.gid));
        if (dis && dis > x.at) ev.push({ at: dis, v: null });
      } else ev.push({ at: x.at, v: null });
    }
    ev.sort((a, c) => (a.at < c.at ? -1 : a.at > c.at ? 1 : 0));
    const s = series(ev, (_p, v) => v);
    const curG = gmem.get(uid);
    const curName = curG ? guildName.get(curG) ?? null : null;
    s[N - 1] = curName;
    rows.push({ at: firstJoin.at, r: [md(firstJoin.at), '첫 길드', firstName, '길드', curName ?? '쉬는 중', null, null, '', ''], s });
  }

  // 6 첫 아바타
  const av = avBy.get(uid) ?? [];
  if (av.length) {
    rows.push({ at: av[0].at, r: [md(av[0].at), '첫 아바타', '1개', '아바타', `${fmt(av.length)}개`, 1, av.length, '', '개'], s: cum(av.map((x) => x.at)) });
  }

  // 7 첫 레이드
  const raids = (raidBy.get(uid) ?? []).slice().sort((a, c) => (a.at < c.at ? -1 : 1));
  if (raids.length) {
    const boss = RAID_BOSSES[raids[0].boss as RaidBoss]?.name ?? '';
    if (boss) rows.push({ at: raids[0].at, r: [md(raids[0].at), '첫 레이드', boss, '레이드', `${fmt(raids.length)}번`, 1, raids.length, '', '번'], s: cum(raids.map((x) => x.at)) });
  }

  // 8 첫 친구 — 지금 닉네임으로, 함께한 레이드가 있으면 그 수, 없으면 친구 수
  const fr = (friendsBy.get(uid) ?? []).slice().sort((a, c) => (a.at < c.at ? -1 : 1));
  const f0 = fr.find((x) => nickOf.has(x.other));
  if (f0) {
    const fn = nickOf.get(f0.other)!;
    const together = raids.filter((x) => raidUsers.get(String(x.raid_id))?.has(f0.other));
    if (together.length) {
      rows.push({ at: f0.at, r: [md(f0.at), '첫 친구', fn, `${fn}님과 레이드`, `${fmt(together.length)}번`, 0, together.length, '', '번'], s: series([{ at: f0.at, v: 0 }, ...together.map((x) => ({ at: x.at, v: 1 }))], (p, v) => Number(p ?? 0) + Number(v)) });
    } else {
      rows.push({ at: f0.at, r: [md(f0.at), '첫 친구', fn, '친구', `${fmt(fr.length)}명`, 1, fr.length, '', '명'], s: cum(fr.map((x) => x.at)) });
    }
  }

  // 9 첫 칭호(결제 칭호 제외)
  const titles = (titleBy.get(uid) ?? []).filter((x) => TITLE_BY_CODE.has(x.code));
  if (titles.length) {
    const label = TITLE_BY_CODE.get(titles[0].code)!.label;
    rows.push({ at: titles[0].at, r: [md(titles[0].at), '첫 칭호', label, '칭호', `${fmt(titles.length)}개`, 1, titles.length, '', '개'], s: cum(titles.map((x) => x.at)) });
  }

  // 10 첫 대난투 — 우승이 있으면 우승 수, 없으면 최고 순위
  const mel = meleeBy.get(uid) ?? [];
  if (mel.length) {
    const wins = mel.filter((x) => Number(x.rk) === 1);
    const best = Math.min(...mel.map((x) => Number(x.rk)));
    const head = `${fmt(Number(mel[0].cnt))}명 중 ${mel[0].rk}위`;
    if (wins.length) {
      rows.push({ at: mel[0].at, r: [md(mel[0].at), '첫 대난투', head, '대난투 우승', `${fmt(wins.length)}번`, 0, wins.length, '', '번'], s: series([{ at: mel[0].at, v: 0 }, ...wins.map((x) => ({ at: x.at, v: 1 }))], (p, v) => Number(p ?? 0) + Number(v)) });
    } else {
      rows.push({ at: mel[0].at, r: [md(mel[0].at), '첫 대난투', head, '대난투 최고', `${best}위`, Number(mel[0].rk), best, '', '위'], s: series(mel.map((x) => ({ at: x.at, v: Number(x.rk) })), (p, v) => (p == null ? Number(v) : Math.min(Number(p), Number(v)))) });
    }
  }

  // 11 첫 파견
  const ex = expBy.get(uid) ?? [];
  if (ex.length) {
    const region = REGION_META[ex[0].region as Region]?.label ?? '';
    if (region) rows.push({ at: ex[0].at, r: [md(ex[0].at), '첫 파견', region, '파견', `${fmt(ex.length)}번`, 1, ex.length, '', '번'], s: cum(ex.map((x) => x.at)) });
  }

  // 12 무한의 탑 — 첫 도전 층 → 지금 최고 층
  const tw = towerBy.get(uid) ?? [];
  if (tw.length) {
    const best = towerBest.get(uid) ?? Math.max(0, ...tw.filter((x) => x.win).map((x) => Number(x.floor)));
    const s = cummax([{ at: tw[0].at, v: Number(tw[0].floor) }, ...tw.filter((x) => x.win).map((x) => ({ at: x.at, v: Number(x.floor) }))]);
    s[N - 1] = best;
    rows.push({ at: tw[0].at, r: [md(tw[0].at), '무한의 탑', `${tw[0].floor}층`, '무한의 탑', `${fmt(best)}층`, Number(tw[0].floor), best, '', '층'], s });
  }

  // 13 첫 월드보스 — 그 보스의 마지막 단계 → 함께한 보스 중 최고 단계
  const wb = wbBy.get(uid) ?? [];
  if (wb.length) {
    const s = cummax(wb.map((x) => ({ at: x.at, v: Number(x.stage) })));
    const best = Math.max(...wb.map((x) => Number(x.stage)));
    rows.push({ at: wb[0].at, r: [md(wb[0].at), '첫 월드보스', `${wb[0].stage}단계`, '월드보스', `${fmt(best)}단계`, Number(wb[0].stage), best, '', '단계'], s });
  }

  if (rows.length < MIN_ROWS) return null;
  const [head, ...rest] = rows;
  // 사전등록 계정은 가입 시각이 문 연 시각(8/24 11:00)으로 맞춰져 있어 그보다 이른 기록(컷오버 때 만든 기본 아바타 등)이 있다.
  // 가입보다 앞선 줄은 가입 시각으로 당겨 '대륙에 첫발'보다 앞 날짜가 뒤에 나오지 않게 한다.
  for (const x of rest) {
    if (x.at < joinedAt) {
      x.at = joinedAt;
      x.r[0] = md(joinedAt);
    }
  }
  rest.sort((a, c) => (a.at < c.at ? -1 : a.at > c.at ? 1 : 0));
  const all = [head, ...rest];

  // 아바타 그림 — 많으면 고르게 골라 MAX_AV장(첫 장·마지막 장은 꼭)
  let pick = av.filter((x) => x.img);
  if (pick.length > MAX_AV) {
    const step = (pick.length - 1) / (MAX_AV - 1);
    pick = Array.from({ length: MAX_AV }, (_, i) => pick[Math.round(i * step)]);
  }
  return {
    v: 1,
    nick,
    start: joinedAt,
    n: N,
    R: all.map((x) => x.r),
    SER: all.map((x) => x.s),
    AV: pick.map((x) => x.img as string),
    AT: pick.map((x) => dayOf(x.at < joinedAt ? joinedAt : x.at)),
  };
}

const results: { uid: string; today: Today }[] = [];
let skipped = 0;
for (const c of D.chars) {
  if (NICK && c.nickname !== NICK) continue;
  const today = build(String(c.user_id), c.at);
  if (today) results.push({ uid: String(c.user_id), today });
  else skipped++;
}
log(`장면 ${results.length}명 · 공통 엔딩 ${skipped}명 · 기준 ${CUT} (마지막 날 ${END_DAY})`);

if (NICK) {
  const r = results[0]?.today;
  if (!r) console.log('공통 엔딩 대상(줄 5개 미만)');
  else if (args.includes('--out')) writeFileSync(args[args.indexOf('--out') + 1], JSON.stringify(r));
  else console.log(JSON.stringify({ ...r, SER: r.SER.map((s) => [s[0], s[Math.floor(s.length / 2)], s[s.length - 1]]), AV: `${r.AV.length}장` }, null, 1));
}

if (SAVE) {
  writeFileSync(SAVE, JSON.stringify({ cut: CUT, results }));
  log(`예비본 저장 ${SAVE} (${results.length}명)`);
}
if (WRITE) await writeAll(results);
await sql.end();

async function writeAll(results: { uid: string; today: unknown }[]) {
  await sql.begin(async (t) => {
    // 다시 돌면 오늘 장면만 새로 고친다(줄이 5개 밑으로 내려간 사람은 지운다).
    await t`update recap_2026 set payload = payload - 'today' where server_id = ${SERVER} and payload ? 'today'`;
    let n = 0;
    for (const r of results) {
      // jsonb는 sql.json으로만 넘긴다(문자열 이중 인코딩 방지).
      await t`insert into recap_2026 (server_id, user_id, payload) values (${SERVER}, ${r.uid}, ${t.json({ today: r.today } as postgres.JSONValue)})
        on conflict (server_id, user_id) do update set payload = recap_2026.payload || excluded.payload`;
      if (++n % 500 === 0 || n === results.length) log(`저장 ${n}/${results.length}`);
    }
  });
}
