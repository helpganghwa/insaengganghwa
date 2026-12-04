import 'server-only';

/**
 * 길드 토벌 월드보스(0257) 정산 — 보스가 사라질 때(settleOne 안, 보스 행을 잠근 트랜잭션) 부위 순위로 길드 점수를 매기고,
 * 서버 페이즈 × 💎1,500 📦150을 점수 비율로 **길드 세금**에 넣는다(개인 보상 없음, docs/WORLD-BOSS-GUILD.md §5).
 * 해산한 길드는 부위 행이 FK cascade로 이미 지워져 비율 계산에서 빠진다. 받은 길드의 길드원에게 안내 우편(보상 없음)을 보낸다.
 */
import { sql } from 'drizzle-orm';
import { josa } from 'josa';

import type { db } from '@/lib/db/client';
import { logGuildAudit } from '@/lib/game/guild/audit';

import { GUILD_PART_LABEL, GUILD_PARTS, guildPool, guildScores, guildServerPhase, guildShares, rankPart } from './guild';
import { finalizeGuildRuns, loadGuildBoard } from './guild-server';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const fmt = (n: number) => n.toLocaleString('ko-KR');

export type GuildSettleOut = { serverPhase: number; guilds: number; topGuildId: string | null; diamond: number; boxes: number };

export async function settleGuildBoss(tx: Tx, input: { serverId: number; bossId: string; bossName: string; zoneName: string; leavePolite: string }): Promise<GuildSettleOut> {
  // 끝나지 않은 공격(쌓인 급류 포함)을 먼저 확정한다 — 자정 확정과 같은 규칙, 마감이 자정 전이어도 쌓인 만큼은 들어간다.
  await finalizeGuildRuns(tx, input.bossId, input.serverId);
  const board = await loadGuildBoard(tx, input.bossId);
  const total = GUILD_PARTS.reduce((a, p) => a + board[p].reduce((s, r) => s + r.damage, 0), 0);
  const serverPhase = guildServerPhase(total);
  const shares = guildShares(guildScores(board), guildPool(serverPhase));
  if (shares.length === 0 || serverPhase <= 0) return { serverPhase, guilds: 0, topGuildId: null, diamond: 0, boxes: 0 };

  // 우편에 쓰는 머리별 순위(10위 안만)와 이번 보스를 친 길드원 수(12-04 사용자: '종합 N위' 대신 화면과 같은 머리별 순위).
  const headRanks = new Map<string, string[]>();
  for (const part of GUILD_PARTS) for (const st of rankPart(board[part])) if (st.rank != null) headRanks.set(st.guildId, [...(headRanks.get(st.guildId) ?? []), `${GUILD_PART_LABEL[part].short} ${st.rank}위`]);
  const crew = new Map(((await tx.execute(sql`select guild_id::text as gid, count(distinct user_id)::int as n from world_boss_guild_hits where boss_id = ${input.bossId}::bigint group by guild_id`)) as unknown as { gid: string; n: number }[]).map((r) => [r.gid, Number(r.n)]));

  // 길드 행을 실제로 잡은 길드에만 넣는다(정산 중 해산 경쟁) — 원정대 보스 정산과 같은 for no key update(해산과 잠금 순서 교착 방지).
  let rank = 0;
  let given = { diamond: 0, boxes: 0 };
  let top: string | null = null;
  for (const s of shares) {
    const [g] = (await tx.execute(sql`select id, name from guilds where id = ${s.guildId}::bigint and server_id = ${input.serverId} for no key update`)) as unknown as { id: string; name: string }[];
    if (!g) continue;
    rank++;
    if (rank === 1) top = s.guildId;
    await tx.execute(sql`
      insert into world_boss_guild_results (boss_id, guild_id, server_id, rank, score, share, diamond, boxes)
      values (${input.bossId}::bigint, ${s.guildId}::bigint, ${input.serverId}, ${rank}, ${s.score}, ${s.share}, ${s.diamond}, ${s.boxes})
      on conflict (boss_id, guild_id) do nothing`);
    if (s.diamond <= 0 && s.boxes <= 0) continue;
    await tx.execute(sql`
      update guilds set tax_pool_diamond = tax_pool_diamond + ${s.diamond}::bigint, tax_pool_boxes = tax_pool_boxes + ${s.boxes}
       where id = ${s.guildId}::bigint`);
    given = { diamond: given.diamond + s.diamond, boxes: given.boxes + s.boxes };
    await logGuildAudit(tx, { serverId: input.serverId, guildId: BigInt(s.guildId), actorUserId: null, action: 'world_boss_loot', detail: { bossId: input.bossId, bossName: input.bossName, stage: serverPhase, rank, diamond: s.diamond, boxes: s.boxes } });
    // 📦는 '개'를 붙여 조사를 숫자와 무관하게(12-04 사용자 우편 점검). 세금 메뉴 안내 줄은 뺐다(사용자).
    const n = crew.get(s.guildId) ?? 0;
    const body =
      josa(`${input.zoneName}의 ${input.bossName}#{이} ${input.leavePolite}.\n`) +
      `우리 길드 머리별 순위: ${(headRanks.get(s.guildId) ?? []).join(' · ')}\n` +
      `${n > 0 ? `길드원 ${fmt(n)}명이 함께했고, ` : ''}길드 세금으로 💎${fmt(s.diamond)}, 📦${fmt(s.boxes)}개를 받았어요.`;
    await tx.execute(sql`
      insert into mailbox (user_id, server_id, type, title, body, sender_label, payload, expires_at)
      select gm.user_id, ${input.serverId}, 'world_boss'::mailbox_type, ${`${input.bossName} 토벌 결과`}, ${body}, '월드보스', '{}'::jsonb, now() + interval '30 days'
        from guild_members gm where gm.guild_id = ${s.guildId}::bigint and gm.server_id = ${input.serverId}`);
  }
  return { serverPhase, guilds: rank, topGuildId: top, diamond: given.diamond, boxes: given.boxes };
}
