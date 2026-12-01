import 'server-only';

/**
 * 길드 쟁탈 월드보스(0257, docs/WORLD-BOSS-GUILD.md) 서버 판정 — 공격 1번(부위 하나에 10타)을 한 트랜잭션에서 굴리고 저장한다.
 *
 * - 참가: 그 서버에서 길드에 속한 길드원. 피해는 공격 순간의 길드에 쌓인다.
 * - 횟수: KST 날짜마다 1번(추가 구매 없음) — (보스, 유저, 날짜) 유니크가 최종 방어선.
 * - 힘: 기존(원정대) 월드보스와 같은 식(piecePower, 약점 없음) — 장착 3개 + 대표 아바타 장비와 같으면 그 부위 +50%.
 * - 잠금: 유저별 권고 잠금(같은 사람의 연타 직렬화) → 보스 행 KEY SHARE(정산 FOR UPDATE와 줄 세우기) → 부위 행 upsert.
 */
import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { pieceCombatPower } from '@/lib/game/balance';
import { kstDateString } from '@/lib/kst';

import { worldBossIsGuild } from './bosses';
import { WorldBossError } from './errors';
import { type GuildHit, type GuildPart, type GuildPartRow, GUILD_PARTS, GUILD_RUNS_PER_DAY, guildPool, guildRunScore, guildScores, guildServerPhase, guildShares, isGuildPart, rankPart, rollGuildRun } from './guild';
import { piecePower } from './weak';
import { cryptoRand } from './weak-server';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type GuildPartsBoard = Record<GuildPart, GuildPartRow[]>;

export type GuildRunResult = {
  hitId: string;
  part: GuildPart;
  hits: GuildHit[];
  score: number;
  power: number;
  guildId: string;
  /** 이 공격 전·후 고른 부위의 우리 길드 순위(순위 밖 null)·피해, 부위 누적. */
  rankBefore: number | null;
  rankAfter: number | null;
  partBefore: number;
  partAfter: number;
  /** 이 공격 전·후 우리 길드의 예상 몫(💎). */
  diamondBefore: number;
  diamondAfter: number;
  /** 공격 뒤 부위 순위표(고른 부위, 피해 내림차순 — 화면 막대). */
  standings: { guildId: string; damage: number; rank: number | null }[];
  attacksLeftToday: number;
  replayed?: boolean;
};

async function lockUser(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`wb_guild:${userId}`}, 0))`);
}

/** 보스의 부위 순위표 전부(해산한 길드는 FK cascade로 이미 빠진다). */
export async function loadGuildBoard(tx: Tx | typeof db, bossId: string): Promise<GuildPartsBoard> {
  const rows = (await tx.execute(sql`
    select part, guild_id::text as gid, damage::text as dmg, (extract(epoch from updated_at) * 1000)::bigint::text as at
      from world_boss_guild_parts where boss_id = ${bossId}::bigint`)) as unknown as { part: string; gid: string; dmg: string; at: string }[];
  const board = Object.fromEntries(GUILD_PARTS.map((p) => [p, [] as GuildPartRow[]])) as GuildPartsBoard;
  for (const r of rows) if (isGuildPart(r.part)) board[r.part].push({ guildId: r.gid, damage: Number(r.dmg), at: Number(r.at) });
  return board;
}

/** 우리 길드 예상 💎 — 지금 순위표·서버 페이즈 그대로 정산한다면. */
export function estimateDiamond(board: GuildPartsBoard, guildId: string): number {
  const total = GUILD_PARTS.reduce((a, p) => a + board[p].reduce((s, r) => s + r.damage, 0), 0);
  const shares = guildShares(guildScores(board), guildPool(guildServerPhase(total)));
  return shares.find((s) => s.guildId === guildId)?.diamond ?? 0;
}

/** 기존 월드보스 식 전투력 — 화면 미리 보기와 판정이 같은 함수. */
export function guildPowerOf(eq: { key: string; slot: string; level: number; transcend: number }[], avatar: { snap: unknown; isDefault: boolean } | null): number {
  const snap = avatar && !avatar.isDefault && avatar.snap && typeof avatar.snap === 'object' ? (avatar.snap as Record<string, unknown>) : null;
  const has = !!snap && typeof snap.weaponKey === 'string';
  return Math.round(
    eq
      .filter((r) => r.slot === 'weapon' || r.slot === 'armor' || r.slot === 'accessory')
      .reduce((s, r) => s + piecePower(pieceCombatPower(Number(r.level), Number(r.transcend)), has && snap![`${r.slot}Key`] === r.key, has, false), 0),
  );
}

/** 오늘(KST) 이 보스에 남은 공격. */
export async function attacksLeftToday(tx: Tx | typeof db, userId: string, bossId: string, day: string = kstDateString()): Promise<number> {
  const [r] = (await tx.execute(sql`select count(*)::int as n from world_boss_guild_hits where boss_id = ${bossId}::bigint and user_id = ${userId}::uuid and kst_date = ${day}::date`)) as unknown as { n: number }[];
  return Math.max(0, GUILD_RUNS_PER_DAY - Number(r?.n ?? 0));
}

/** 공격 1번. idemKey = 화면이 공격마다 만든 uuid(재전송이면 저장된 공격을 돌려준다). */
export async function runGuildAttack(userId: string, serverId: number, bossId: string, part: string, idemKey: string, rand: () => number = cryptoRand): Promise<GuildRunResult> {
  if (!/^\d{1,18}$/.test(bossId)) throw new WorldBossError('BOSS_NOT_FOUND');
  if (!isGuildPart(part)) throw new WorldBossError('BAD_REQUEST');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idemKey)) throw new WorldBossError('BAD_REQUEST');
  const day = kstDateString();
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '3s'`);
    await lockUser(tx, userId);

    // ① 재전송 — 같은 키의 공격이 있으면 그대로(순위·몫은 지금 값).
    const [prev] = (await tx.execute(sql`
      select h.id::text as id, h.part, h.hits, h.score::text as score, h.power::text as power, h.guild_id::text as gid
        from world_boss_guild_hits h where h.idem_key = ${idemKey}::uuid and h.user_id = ${userId}::uuid and h.boss_id = ${bossId}::bigint`)) as unknown as {
      id: string; part: GuildPart; hits: GuildHit[]; score: string; power: string; gid: string | null;
    }[];
    if (prev) {
      const board = await loadGuildBoard(tx, bossId);
      const st = rankPart(board[prev.part]);
      const mine = prev.gid ? st.find((s) => s.guildId === prev.gid) : undefined;
      const partAfter = board[prev.part].reduce((a, r) => a + r.damage, 0);
      const est = prev.gid ? estimateDiamond(board, prev.gid) : 0;
      return {
        hitId: prev.id, part: prev.part, hits: prev.hits, score: Number(prev.score), power: Number(prev.power), guildId: prev.gid ?? '',
        rankBefore: mine?.rank ?? null, rankAfter: mine?.rank ?? null, partBefore: Math.max(0, partAfter - Number(prev.score)), partAfter,
        diamondBefore: est, diamondAfter: est, standings: st, attacksLeftToday: await attacksLeftToday(tx, userId, bossId, day), replayed: true,
      };
    }

    // ② 보스·캐릭터·길드. 보스 행 KEY SHARE — 정산(FOR UPDATE)과 줄을 세워 마감 직전 공격이 정산 뒤에 끼지 않게.
    const [boss] = (await tx.execute(sql`
      select b.id::text as id, b.status, b.boss_code::text as boss_code, (b.status = 'active' and b.leave_at > now()) as open,
             exists (select 1 from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as has_char,
             (select c.active_profile_id::text from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as profile,
             (select gm.guild_id::text from guild_members gm where gm.user_id = ${userId}::uuid and gm.server_id = ${serverId}) as gid
        from world_bosses b where b.id = ${bossId}::bigint and b.server_id = ${serverId} for key share of b`)) as unknown as {
      id: string; status: string; boss_code: string; open: boolean; has_char: boolean; profile: string | null; gid: string | null;
    }[];
    // 예정 보스는 없는 보스와 같은 답 — 운영 소환 비노출.
    if (!boss || boss.status === 'scheduled') throw new WorldBossError('BOSS_NOT_FOUND');
    if (!worldBossIsGuild(boss.boss_code)) throw new WorldBossError('NOT_GUILD_BOSS');
    if (!boss.open) throw new WorldBossError('BOSS_NOT_ACTIVE');
    if (!boss.has_char) throw new WorldBossError('NO_CHARACTER');
    if (!boss.gid) throw new WorldBossError('NO_GUILD');
    if ((await attacksLeftToday(tx, userId, bossId, day)) <= 0) throw new WorldBossError('NO_RUNS');

    // ③ 힘 — 장착(활성 카탈로그) + 대표 아바타 장비.
    const [g] = (await tx.execute(sql`
      select
        (select json_build_object('snap', up.equipment_snapshot, 'isDefault', coalesce((up.options->>'isDefault')::boolean, false))
           from user_profiles up where up.id = ${boss.profile}::uuid and up.user_id = ${userId}::uuid) as avatar,
        coalesce((select json_agg(e) from (
          select ci.code as key, ci.slot::text as slot, ue.enhance_level as level, ue.transcend_level as transcend
            from user_equipment ue join catalog_items ci on ci.id = ue.catalog_item_id
           where ue.user_id = ${userId}::uuid and ue.server_id = ${serverId} and ue.equipped_slot is not null) e), '[]'::json) as eq`)) as unknown as { // 비활성 장비도 친다 — 원정대 보스 출발 전투력과 같은 기준
      avatar: { snap: unknown; isDefault: boolean } | null;
      eq: { key: string; slot: string; level: number; transcend: number }[];
    }[];
    const power = guildPowerOf(g!.eq, g!.avatar);
    if (power <= 0) throw new WorldBossError('NO_EQUIPMENT');

    // ④ 굴리고 저장.
    const before = await loadGuildBoard(tx, bossId);
    const rankBefore = rankPart(before[part]).find((s) => s.guildId === boss.gid)?.rank ?? null;
    const partBefore = before[part].reduce((a, r) => a + r.damage, 0);
    const diamondBefore = estimateDiamond(before, boss.gid);
    const hits = rollGuildRun(power, part, rand);
    const score = guildRunScore(hits);
    const [hit] = (await tx.execute(sql`
      insert into world_boss_guild_hits (boss_id, user_id, server_id, guild_id, part, kst_date, power, score, hits, idem_key)
      values (${bossId}::bigint, ${userId}::uuid, ${serverId}, ${boss.gid}::bigint, ${part}, ${day}::date, ${power}, ${score}, ${JSON.stringify(hits)}::jsonb, ${idemKey}::uuid)
      on conflict (boss_id, user_id, kst_date) do nothing
      returning id::text as id`)) as unknown as { id: string }[];
    if (!hit) throw new WorldBossError('NO_RUNS'); // 같은 날 다른 탭에서 먼저 쳤다
    await tx.execute(sql`
      insert into world_boss_guild_parts (boss_id, part, guild_id, server_id, damage, updated_at)
      values (${bossId}::bigint, ${part}, ${boss.gid}::bigint, ${serverId}, ${score}, now())
      on conflict (boss_id, part, guild_id) do update set damage = world_boss_guild_parts.damage + excluded.damage, updated_at = now()`);

    // ⑤ 서버 누적·서버 페이즈 — 아직 머무는 보스에만(정산이 끝났으면 이 공격 전체를 되돌린다).
    const [tot] = (await tx.execute(sql`
      update world_bosses set total_damage = total_damage + ${score}::bigint
       where id = ${bossId}::bigint and server_id = ${serverId} and status = 'active'
      returning total_damage::text as total`)) as unknown as { total: string }[];
    if (!tot) throw new WorldBossError('BOSS_NOT_ACTIVE');
    await tx.execute(sql`update world_bosses set stage = greatest(stage, ${guildServerPhase(Number(tot.total))}) where id = ${bossId}::bigint`);

    const after = await loadGuildBoard(tx, bossId);
    const standings = rankPart(after[part]);
    return {
      hitId: hit.id, part, hits, score, power, guildId: boss.gid,
      rankBefore, rankAfter: standings.find((s) => s.guildId === boss.gid)?.rank ?? null,
      partBefore, partAfter: after[part].reduce((a, r) => a + r.damage, 0),
      diamondBefore, diamondAfter: estimateDiamond(after, boss.gid),
      standings, attacksLeftToday: 0,
    };
  });
}
