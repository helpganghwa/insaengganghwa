import 'server-only';

/**
 * 길드 토벌 월드보스(0257) 화면용 읽기 — 보스 상세 한 번에(부위 순위표·길드 순위·내 상태).
 * 출현 중이면 지금 순위표로 '예상' 몫을, 끝났으면 정산 결과(world_boss_guild_results)를 보여 준다.
 * 마감 3시간 전부터는 물안개 — 순위(우리 길드 것 포함)와 다른 길드 피해를 서버에서 빼고 내려보낸다(화면에서만 가리면 들여다볼 수 있다).
 */
export { GUILD_FOG_MS } from './guild';
/** 우리 길드 공격 한 줄(상세 화면, 이 보스의 모든 날짜). */
export type GuildRunRow = {
  id: string;
  kstDate: string;
  /** 이 보스에서 그 길드원의 몇 번째 공격인지(0259 run_no) — 목록 왼쪽 표기. */
  runNo: number;
  userId: string;
  /** 내 줄. */
  me: boolean;
  nickname: string;
  part: GuildPart;
  status: GuildRunState['status'];
  ended: GuildRunEnd | null;
  baseDone: number;
  /** 급류에서 성공한 타 수(빗나감 포함, 반격 제외). */
  extraDone: number;
  banked: number;
  pending: number;
  /** 반격으로 잃은 급류 피해. */
  lost: number;
  avatar: string | null;
  faceBox: FaceBox | null;
  /** 공격을 시작한 시각(ms) — '최근순' 정렬. */
  at: number;
  /** 끝난 내 공격의 전체 기록 — 다시보기(12-04 사용자: 내 공격만). 남의 줄·진행 중이면 null. */
  replay: GuildRunState | null;
};
/** 길드 줄 꾸밈 — 참여 인원·가장 많이 넣은 길드원(줄 배경 아바타). */
export type GuildRowInfo = { members: number; leadAvatar: string | null; leadFaceBox: FaceBox | null };
import { sql } from 'drizzle-orm';

import { type FaceBox, parseFaceBox } from '@/components/faceCrop';
import { db } from '@/lib/db/client';

import { worldBossIsGuild } from './bosses';
import { GUILD_FOG_MS } from './guild';
import { type GuildExtraHit, type GuildHit, type GuildPart, type GuildRunEnd, GUILD_PARTS, GUILD_RANK_WEIGHTS, GUILD_RUNS_PER_BOSS, guildRecOf, isCounter, guildPartPhase, guildPartValue, guildPool, guildScores, guildServerPhase, guildShares, rankPart } from './guild';
import { attacksUsed, type GuildRunState, loadGuildBoard, openRunOf } from './guild-server';
import { avatarKeysOf } from './best-loadout';
import { type Loadout } from './loadout';
import { WEAK_SLOTS, type WeakSlot } from './weak';
import { pieceCombatPower } from '@/lib/game/balance';
import { spritePath } from '@/lib/game/equipment/sprite-manifest';
import { sortieProfileSql } from './sortie';

export type GuildRef = { id: string; name: string; emblemUrl: string | null; emblemColor: string | null };
export type GuildPartView = {
  part: GuildPart;
  total: number;
  stage: number;
  into: number;
  need: number;
  /** 피해 내림차순 상위 10(순위표 길이). 물안개 때는 우리 길드만, rank null. */
  standings: { guildId: string; damage: number; rank: number | null }[];
  /** 이 머리에서 지금 n등이면 받게 될 보상(지금 순위표·총량 기준, 1~10등). 보여 주기만 하는 값. */
  prize: { diamond: number; boxes: number }[];
  /** 물안개로 가려진 길드 수. */
  hidden: number;
  /** 이 머리 추천 장비(12-04) — 부위별, 장착하면 그 부위 +100%. 모두에게 공개. */
  rec: Record<WeakSlot, { code: string; name: string; src: string | null }[]>;
};
export type GuildBossDetail = {
  id: string;
  bossCode: string;
  zoneName: string;
  status: 'active' | 'settling' | 'left';
  spawnAt: string;
  leaveAt: string;
  /** 옛 아바타 규칙으로 소환된 보스(12-05 이전) — 추천 장비로 갈아입어도 아바타 보너스 유지. 새 보스는 같은 장비일 때만. */
  avatarLegacy: boolean;
  serverTotal: number;
  serverPhase: number;
  pool: { diamond: number; boxes: number };
  parts: GuildPartView[];
  /** 길드 줄 꾸밈(순위·머리 순위에 나오는 길드). */
  rowInfo: Record<string, GuildRowInfo>;
  /** 물안개 때 가려진 종합 순위 길드 수. */
  hiddenGuilds: number;
  /** 마감 3시간 전부터 true — standings는 우리 길드 줄만(순위 null), ranking은 빈 배열. */
  fogged: boolean;
  /** 종합 순위 — 출현 중이면 예상, 끝났으면 정산 결과. */
  ranking: { guildId: string; rank: number; share: number; diamond: number; boxes: number; firsts: number }[];
  guilds: Record<string, GuildRef>;
  me: null | {
    guildId: string | null;
    /** 이 보스에 남은 공격(보스마다 GUILD_RUNS_PER_BOSS번, 진행 중인 공격도 쓴 것으로 센다). */
    attacksLeft: number;
    loadout: Loadout | null;
    /** 추천 장착 시 전투력(지금이 가장 세면 null) — 공격 준비 화면. */
    bestPower: number | null;
    /** 가진 장비 전부(공격 준비의 칸별 교체). cp는 반올림한 장비 전투력. */
    owned: GuildOwnedPiece[];
    /** 보유 아바타(공격 준비의 아바타 고르기). keys = 만들 때 입은 장비(기본 아바타는 null). */
    avatars: GuildAvatarOpt[];
    /** 진행 중인 공격(없으면 null) — 이어서 치기. */
    current: GuildRunState | null;
    history: { id: string; part: GuildPart; score: number; kstDate: string; ended: GuildRunEnd | null }[];
  };
  /** 우리 길드 공격 — 이 보스의 모든 날짜(내 줄 포함, 최근 200개). 화면이 머리별로 묶는다. */
  guildRuns: GuildRunRow[];
};

export type GuildOwnedPiece = { ueid: string; slot: WeakSlot; code: string; name: string; level: number; transcend: number; cp: number; src: string | null; on: boolean };
export type GuildAvatarOpt = { id: string; south: string | null; isDefault: boolean; /** active = 카르나스 출전 아바타(#748), rep = 대표 아바타 */ active: boolean; rep: boolean; keys: Partial<Record<WeakSlot, string>> | null };

export async function getGuildBossDetail(bossId: string, serverId: number, userId: string | null): Promise<GuildBossDetail | null> {
  if (!/^\d{1,18}$/.test(bossId)) return null;
  const [b] = (await db.execute(sql`
    select b.id::text as id, b.boss_code::text as boss_code, b.status, b.spawn_at, b.leave_at, (b.leave_at <= now()) as past, z.name as zone_name, b.weak, b.avatar_strict
      from world_bosses b join zones z on z.id = b.zone_id
     where b.id = ${bossId}::bigint and b.server_id = ${serverId}`)) as unknown as { id: string; boss_code: string; status: string; spawn_at: string | Date; leave_at: string | Date; past: boolean; zone_name: string; weak: unknown; avatar_strict: boolean }[];
  // 예정 보스는 없는 보스와 같게(운영 소환 비노출).
  if (!b || b.status === 'scheduled' || !worldBossIsGuild(b.boss_code)) return null;
  const status: GuildBossDetail['status'] = b.status === 'left' ? 'left' : b.past ? 'settling' : 'active';
  const fogged = status === 'active' && new Date(b.leave_at).getTime() - Date.now() <= GUILD_FOG_MS;

  const [board, resultRows, myRows] = await Promise.all([
    loadGuildBoard(db, bossId),
    status === 'left'
      ? (db.execute(sql`select guild_id::text as gid, rank, share, diamond, boxes from world_boss_guild_results where boss_id = ${bossId}::bigint order by rank`) as unknown as Promise<{ gid: string; rank: number; share: number; diamond: number; boxes: number }[]>)
      : Promise.resolve([]),
    userId
      ? (db.execute(sql`
          select (select gm.guild_id::text from guild_members gm where gm.user_id = ${userId}::uuid and gm.server_id = ${serverId}) as gid,
                 coalesce((select json_agg(json_build_object('id', h.id::text, 'part', h.part, 'score', h.score, 'day', h.kst_date, 'ended', h.ended) order by h.kst_date desc)
                             from world_boss_guild_hits h where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid), '[]'::json) as hits,
                 exists (select 1 from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as has_char`) as unknown as Promise<{ gid: string | null; hits: { id: string; part: GuildPart; score: number; day: string; ended: GuildRunEnd | null }[]; has_char: boolean }[]>)
      : Promise.resolve([]),
  ]);

  // 머리별 추천 장비 이름(12-04) — 다섯 머리 묶음의 코드를 한 번에.
  const recCodes = [...new Set(GUILD_PARTS.flatMap((p) => WEAK_SLOTS.flatMap((sl) => guildRecOf(b.weak, p)[sl])))];
  const recNames = new Map<string, string>();
  if (recCodes.length) {
    const rows = (await db.execute(sql`select code, name from catalog_items where code = any(${`{${recCodes.join(',')}}`}::text[])`)) as unknown as { code: string; name: string }[];
    for (const r of rows) recNames.set(r.code, r.name);
  }
  const serverTotal = GUILD_PARTS.reduce((a, p) => a + board[p].reduce((s, r) => s + r.damage, 0), 0);
  const serverPhase = guildServerPhase(serverTotal);
  const parts: GuildPartView[] = GUILD_PARTS.map((part) => {
    const total = board[part].reduce((s, r) => s + r.damage, 0);
    const ph = guildPartPhase(total);
    const rec = guildRecOf(b.weak, part);
    const recView = Object.fromEntries(WEAK_SLOTS.map((sl) => [sl, rec[sl].map((code) => ({ code, name: recNames.get(code) ?? code, src: spritePath(code) }))])) as GuildPartView['rec'];
    return { part, total, stage: ph.stage, into: ph.into, need: ph.need, standings: rankPart(board[part]).slice(0, GUILD_RANK_WEIGHTS.length), prize: [] as { diamond: number; boxes: number }[], hidden: 0, rec: recView };
  });
  // 순위별 보상 미리 보기 — 이 머리 n등 점수(가중 × 부위 크기)가 지금 점수 합에서 차지할 몫. 총량이 아직 0이면 1페이즈 총량으로 보여 준다.
  {
    const scoreSum = [...guildScores(board).values()].reduce((a, b) => a + b, 0);
    const pool = guildPool(Math.max(1, serverPhase));
    for (const v of parts) {
      const value = Math.max(1, guildPartValue(v.total));
      v.prize = GUILD_RANK_WEIGHTS.map((w) => {
        const sc = w * value;
        const share = sc / Math.max(sc, scoreSum);
        // 정산과 같은 내림 — 💎는 정수, 📦는 3의 배수(guildShares).
        return { diamond: Math.floor(pool.diamond * share), boxes: Math.floor((pool.boxes * share) / 3) * 3 };
      });
    }
  }
  if (fogged) {
    // 물안개 — 다른 길드는 가리고 우리 길드 줄만 남긴다(순위는 숨김). 상위 칸 밖이어도 우리 피해는 보이게 전체 순위에서 찾는다(12-04 사용자).
    for (const p of parts) {
      p.hidden = p.standings.filter((s) => s.guildId !== myRows[0]?.gid).length;
      p.standings = rankPart(board[p.part])
        .filter((s) => s.guildId === myRows[0]?.gid)
        .map((s) => ({ ...s, rank: null }));
    }
  }
  const liveShares = status === 'left' ? [] : guildShares(guildScores(board), guildPool(serverPhase));
  const hiddenGuilds = fogged ? liveShares.length : 0;
  const firstsOf = (gid: string) => parts.filter((p) => p.standings[0]?.rank === 1 && p.standings[0].guildId === gid).length;
  const ranking =
    status === 'left'
      ? resultRows.map((r) => ({ guildId: r.gid, rank: Number(r.rank), share: Number(r.share), diamond: Number(r.diamond), boxes: Number(r.boxes), firsts: firstsOf(r.gid) }))
      : fogged
        ? []
        : liveShares.map((s, i) => ({ guildId: s.guildId, rank: i + 1, share: s.share, diamond: s.diamond, boxes: s.boxes, firsts: firstsOf(s.guildId) }));

  const my = myRows[0];
  const ids = new Set<string>([...ranking.map((r) => r.guildId), ...parts.flatMap((p) => p.standings.map((s) => s.guildId)), ...(my?.gid ? [my.gid] : [])]);
  const guilds: Record<string, GuildRef> = {};
  const rowInfo: Record<string, GuildRowInfo> = {};
  if (ids.size > 0) {
    // 길드마다 참여 인원과 가장 많이 넣은 길드원의 대표 아바타(순위 줄 배경, 여왕 순위 줄과 같은 방식).
    const info = (await db.execute(sql`
      with t as (
        select h.guild_id, h.user_id, sum(h.score + h.pending) as dmg
          from world_boss_guild_hits h where h.boss_id = ${bossId}::bigint and h.guild_id = any(${`{${[...ids].join(',')}}`}::bigint[])
         group by h.guild_id, h.user_id)
      select t.guild_id::text as gid, count(*)::int as members,
             (select up.rotations->>'south' from t t2 join characters c on c.user_id = t2.user_id and c.server_id = ${serverId} join user_profiles up on up.id = c.active_profile_id
               where t2.guild_id = t.guild_id order by t2.dmg desc limit 1) as avatar,
             (select up.options->'faceBox' from t t2 join characters c on c.user_id = t2.user_id and c.server_id = ${serverId} join user_profiles up on up.id = c.active_profile_id
               where t2.guild_id = t.guild_id order by t2.dmg desc limit 1) as fb
        from t group by t.guild_id`)) as unknown as { gid: string; members: number; avatar: string | null; fb: unknown }[];
    for (const r of info) rowInfo[r.gid] = { members: Number(r.members), leadAvatar: r.avatar, leadFaceBox: parseFaceBox(r.fb) };
    const rows = (await db.execute(sql`select id::text as id, name, emblem_url, emblem_color from guilds where id = any(${`{${[...ids].join(',')}}`}::bigint[])`)) as unknown as { id: string; name: string; emblem_url: string | null; emblem_color: string | null }[];
    for (const g of rows) guilds[g.id] = { id: g.id, name: g.name, emblemUrl: g.emblem_url, emblemColor: g.emblem_color };
  }

  let me: GuildBossDetail['me'] = null;
  let guildRuns: GuildRunRow[] = [];
  if (userId && my?.has_char) {
    // 전투력·최선 조합은 화면이 고른 머리의 추천 장비까지 넣어 직접 계산한다(meWith) — 여기서 따로 구하지 않는다(12-05 검수: 쓰이지 않는 쿼리 3~4번).
    const [used, current, mates, gearRows] = await Promise.all([
      attacksUsed(db, userId, bossId),
      status === 'active' ? openRunOf(userId, bossId) : Promise.resolve(null),
      my.gid
        ? (db.execute(sql`
            select h.id::text as id, h.kst_date::text as day, h.run_no as run_no, h.user_id::text as uid, c.nickname, h.part, h.status, h.ended, h.hits, h.extra, h.score::text as score, h.pending::text as pending,
                   h.power::text as power, h.step, (extract(epoch from h.created_at) * 1000)::bigint::text as at_ms,
                   up.rotations->>'south' as avatar, up.options->'faceBox' as fb
              from world_boss_guild_hits h join characters c on c.user_id = h.user_id and c.server_id = h.server_id
              left join user_profiles up on up.id = c.active_profile_id
             where h.boss_id = ${bossId}::bigint and h.guild_id = ${my.gid}::bigint
             order by h.created_at desc, h.id desc limit 200`) as unknown as Promise<{ id: string; day: string; run_no: number; uid: string; nickname: string | null; part: GuildPart; status: GuildRunState['status']; ended: GuildRunEnd | null; hits: GuildHit[]; extra: GuildExtraHit[]; score: string; pending: string; power: string; step: number; at_ms: string; avatar: string | null; fb: unknown }[]>)
        : Promise.resolve([]),
      status === 'active'
        ? (db.execute(sql`
            select coalesce((select json_agg(o) from (
                     select ue.id::text as ueid, ci.code, ci.name, ci.slot::text as slot, ue.enhance_level as el, ue.transcend_level as tl, (ue.equipped_slot is not null) as on_
                       from user_equipment ue join catalog_items ci on ci.id = ue.catalog_item_id
                      where ue.user_id = c.user_id and ue.server_id = c.server_id) o), '[]'::json) as owned,
                   coalesce((select json_agg(a) from (
                     select up.id::text as id, up.rotations->>'south' as south, up.equipment_snapshot as snap, coalesce((up.options->>'isDefault')::boolean, false) as is_default, (up.id = ${sortieProfileSql('guild')}) as active, (up.id = c.active_profile_id) as rep
                       from user_profiles up where up.user_id = c.user_id and up.server_id = c.server_id order by up.created_at) a), '[]'::json) as avatars
              from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}`) as unknown as Promise<
            { owned: { ueid: string; code: string; name: string; slot: string; el: number; tl: number; on_: boolean }[]; avatars: { id: string; south: string | null; snap: unknown; is_default: boolean; active: boolean; rep: boolean }[] }[]
          >)
        : Promise.resolve([]),
    ]);
    const gear = gearRows[0];
    me = {
      guildId: my.gid,
      attacksLeft: status === 'active' ? Math.max(0, GUILD_RUNS_PER_BOSS - used) : 0,
      bestPower: null,
      loadout: null,
      owned: (gear?.owned ?? [])
        .filter((r) => r.slot === 'weapon' || r.slot === 'armor' || r.slot === 'accessory')
        .map((r) => ({ ueid: r.ueid, slot: r.slot as WeakSlot, code: r.code, name: r.name, level: Number(r.el), transcend: Number(r.tl), cp: Math.round(pieceCombatPower(Number(r.el), Number(r.tl))), src: spritePath(r.code), on: !!r.on_ }))
        .sort((a, b) => Number(b.on) - Number(a.on) || b.cp - a.cp),
      avatars: (gear?.avatars ?? []).map((a) => ({ id: a.id, south: a.south, isDefault: !!a.is_default, active: !!a.active, rep: !!a.rep, keys: a.is_default ? null : avatarKeysOf(a.snap) })),
      current,
      history: (my.hits ?? []).map((h) => ({ id: h.id, part: h.part, score: Number(h.score), kstDate: String(h.day).slice(0, 10), ended: h.ended })),
    };
    guildRuns = mates.map((m) => {
      const ex = m.extra ?? [];
      const ctr = ex.find((h) => isCounter(h as never)) as { l?: number } | undefined;
      return {
        id: m.id, kstDate: String(m.day).slice(0, 10), runNo: Number(m.run_no) || 1, userId: m.uid, me: m.uid === userId, nickname: m.nickname ?? '', part: m.part, status: m.status, ended: m.ended, baseDone: (m.hits ?? []).length,
        extraDone: ex.filter((h) => !isCounter(h as never)).length, banked: Number(m.score), pending: Number(m.pending), lost: Number(ctr?.l ?? 0),
        avatar: m.avatar, faceBox: parseFaceBox(m.fb), at: Number(m.at_ms),
        replay:
          m.uid === userId && m.status === 'done'
            ? { id: m.id, part: m.part, base: m.hits ?? [], extra: ex, pending: 0, banked: Number(m.score), status: 'done', ended: m.ended, step: Number(m.step), power: Number(m.power), kstDate: String(m.day).slice(0, 10) }
            : null,
      };
    });
  }

  return {
    id: b.id,
    bossCode: b.boss_code,
    zoneName: b.zone_name,
    status,
    spawnAt: new Date(b.spawn_at).toISOString(),
    avatarLegacy: !b.avatar_strict,
    leaveAt: new Date(b.leave_at).toISOString(),
    serverTotal,
    serverPhase,
    pool: guildPool(serverPhase),
    parts,
    fogged,
    hiddenGuilds,
    rowInfo,
    ranking,
    guilds,
    me,
    guildRuns,
  };
}
