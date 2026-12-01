import 'server-only';

/**
 * 길드 쟁탈 월드보스(0257) 화면용 읽기 — 보스 상세 한 번에(부위 순위표·길드 순위·내 상태).
 * 출현 중이면 지금 순위표로 '예상' 몫을, 끝났으면 정산 결과(world_boss_guild_results)를 보여 준다.
 */
import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { kstDateString } from '@/lib/kst';

import { worldBossIsGuild } from './bosses';
import { type GuildHit, type GuildPart, GUILD_PARTS, guildPartPhase, guildPool, guildScores, guildServerPhase, guildShares, rankPart } from './guild';
import { attacksLeftToday, loadGuildBoard } from './guild-server';
import { loadoutsOf, type Loadout } from './loadout';

export type GuildRef = { id: string; name: string; emblemUrl: string | null; emblemColor: string | null };
export type GuildPartView = {
  part: GuildPart;
  total: number;
  stage: number;
  into: number;
  need: number;
  /** 피해 내림차순 상위(순위 밖 포함, 최대 6) — rank null = 5% 미만. */
  standings: { guildId: string; damage: number; rank: number | null }[];
};
export type GuildBossDetail = {
  id: string;
  bossCode: string;
  zoneName: string;
  status: 'active' | 'settling' | 'left';
  spawnAt: string;
  leaveAt: string;
  serverTotal: number;
  serverPhase: number;
  pool: { diamond: number; boxes: number };
  parts: GuildPartView[];
  /** 종합 순위 — 출현 중이면 예상, 끝났으면 정산 결과. */
  ranking: { guildId: string; rank: number; share: number; diamond: number; boxes: number; firsts: number }[];
  guilds: Record<string, GuildRef>;
  me: null | {
    guildId: string | null;
    attacksLeftToday: number;
    loadout: Loadout | null;
    hits: { id: string; part: GuildPart; score: number; at: string; hits: GuildHit[] }[];
  };
};

export async function getGuildBossDetail(bossId: string, serverId: number, userId: string | null): Promise<GuildBossDetail | null> {
  if (!/^\d{1,18}$/.test(bossId)) return null;
  const [b] = (await db.execute(sql`
    select b.id::text as id, b.boss_code::text as boss_code, b.status, b.spawn_at, b.leave_at, (b.leave_at <= now()) as past, z.name as zone_name
      from world_bosses b join zones z on z.id = b.zone_id
     where b.id = ${bossId}::bigint and b.server_id = ${serverId}`)) as unknown as { id: string; boss_code: string; status: string; spawn_at: string | Date; leave_at: string | Date; past: boolean; zone_name: string }[];
  // 예정 보스는 없는 보스와 같게(운영 소환 비노출).
  if (!b || b.status === 'scheduled' || !worldBossIsGuild(b.boss_code)) return null;
  const status: GuildBossDetail['status'] = b.status === 'left' ? 'left' : b.past ? 'settling' : 'active';

  const [board, resultRows, myRows] = await Promise.all([
    loadGuildBoard(db, bossId),
    status === 'left'
      ? (db.execute(sql`select guild_id::text as gid, rank, share, diamond, boxes from world_boss_guild_results where boss_id = ${bossId}::bigint order by rank`) as unknown as Promise<{ gid: string; rank: number; share: number; diamond: number; boxes: number }[]>)
      : Promise.resolve([]),
    userId
      ? (db.execute(sql`
          select (select gm.guild_id::text from guild_members gm where gm.user_id = ${userId}::uuid and gm.server_id = ${serverId}) as gid,
                 coalesce((select json_agg(json_build_object('id', h.id::text, 'part', h.part, 'score', h.score, 'at', h.created_at, 'hits', h.hits) order by h.created_at desc)
                             from world_boss_guild_hits h where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid), '[]'::json) as hits,
                 exists (select 1 from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as has_char`) as unknown as Promise<{ gid: string | null; hits: { id: string; part: GuildPart; score: number; at: string; hits: GuildHit[] }[]; has_char: boolean }[]>)
      : Promise.resolve([]),
  ]);

  const serverTotal = GUILD_PARTS.reduce((a, p) => a + board[p].reduce((s, r) => s + r.damage, 0), 0);
  const serverPhase = guildServerPhase(serverTotal);
  const parts: GuildPartView[] = GUILD_PARTS.map((part) => {
    const total = board[part].reduce((s, r) => s + r.damage, 0);
    const ph = guildPartPhase(total);
    return { part, total, stage: ph.stage, into: ph.into, need: ph.need, standings: rankPart(board[part]).slice(0, 6) };
  });
  const firstsOf = (gid: string) => parts.filter((p) => p.standings[0]?.rank === 1 && p.standings[0].guildId === gid).length;
  const ranking =
    status === 'left'
      ? resultRows.map((r) => ({ guildId: r.gid, rank: Number(r.rank), share: Number(r.share), diamond: Number(r.diamond), boxes: Number(r.boxes), firsts: firstsOf(r.gid) }))
      : guildShares(guildScores(board), guildPool(serverPhase)).map((s, i) => ({ guildId: s.guildId, rank: i + 1, share: s.share, diamond: s.diamond, boxes: s.boxes, firsts: firstsOf(s.guildId) }));

  const my = myRows[0];
  const ids = new Set<string>([...ranking.map((r) => r.guildId), ...parts.flatMap((p) => p.standings.map((s) => s.guildId)), ...(my?.gid ? [my.gid] : [])]);
  const guilds: Record<string, GuildRef> = {};
  if (ids.size > 0) {
    const rows = (await db.execute(sql`select id::text as id, name, emblem_url, emblem_color from guilds where id = any(${`{${[...ids].join(',')}}`}::bigint[])`)) as unknown as { id: string; name: string; emblem_url: string | null; emblem_color: string | null }[];
    for (const g of rows) guilds[g.id] = { id: g.id, name: g.name, emblemUrl: g.emblem_url, emblemColor: g.emblem_color };
  }

  let me: GuildBossDetail['me'] = null;
  if (userId && my?.has_char) {
    const [left, loadouts] = await Promise.all([
      status === 'active' ? attacksLeftToday(db, userId, bossId, kstDateString()) : Promise.resolve(0),
      loadoutsOf(serverId, [userId], new Set()),
    ]);
    me = { guildId: my.gid, attacksLeftToday: left, loadout: loadouts.get(userId) ?? null, hits: (my.hits ?? []).map((h) => ({ ...h, score: Number(h.score), at: new Date(h.at).toISOString() })) };
  }

  return {
    id: b.id,
    bossCode: b.boss_code,
    zoneName: b.zone_name,
    status,
    spawnAt: new Date(b.spawn_at).toISOString(),
    leaveAt: new Date(b.leave_at).toISOString(),
    serverTotal,
    serverPhase,
    pool: guildPool(serverPhase),
    parts,
    ranking,
    guilds,
    me,
  };
}
