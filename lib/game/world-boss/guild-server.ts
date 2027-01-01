import 'server-only';

/**
 * 길드 토벌 월드보스(0257·0258, docs/WORLD-BOSS-GUILD.md) 서버 판정 — 급류 공격을 **한 타씩** 굴리고 저장한다.
 *
 * - 공격 1번 = 공격 5타(한 타씩, 바로 확정) + 급류 추가 공격 최대 10타(한 타씩 '한 번 더'·'멈추기', 반격이면 쌓인 급류를 잃음).
 * - 한 타마다 저장 — 중간에 나가도 그 자리부터 이어 친다. 날짜가 바뀌어도 이어 치고, 보스 마감 정산 때 쌓인 급류까지 확정된다.
 * - 참가: 그 서버에서 길드에 속한 길드원. 피해는 **공격을 시작한 길드**에 쌓인다.
 * - 횟수: 보스마다 GUILD_RUNS_PER_BOSS번(추가 구매 없음) — (보스, 유저, run_no) 유일·진행 중 하나(0259)가 최종 방어선.
 * - 힘: 기존(원정대) 월드보스와 같은 식(piecePower, 약점 없음), 첫 타 때 정해져 그 공격 내내 같다.
 * - 잠금: 유저별 권고 잠금(같은 사람의 연타 직렬화) → 보스 행 KEY SHARE(정산 FOR UPDATE와 줄 세우기)
 *   → 공격 길드 행 KEY SHARE → 공격 행 FOR UPDATE. 길드 해산(길드 행 → 공격 행 cascade)과 같은 순서라 교착하지 않는다.
 * - 두 번 누름·재전송: 화면이 보낸 step(지금까지 처리한 타 수)이 저장된 step과 다르면 아무것도 굴리지 않고 지금 상태만 돌려준다.
 */
import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { pieceCombatPower } from '@/lib/game/balance';
import { kstDateString } from '@/lib/kst';

import { worldBossIsGuild } from './bosses';
import { WorldBossError } from './errors';
import {
  type GuildExtraHit,
  type GuildHit,
  type GuildPart,
  type GuildPartRow,
  type GuildRunEnd,
  GUILD_BASE_HITS,
  GUILD_EXTRA_MAX,
  GUILD_PARTS,
  GUILD_RUNS_PER_BOSS,
  type GuildRecSet,
  guildPiecePower,
  guildPool,
  guildRecHas,
  guildRecOf,
  guildScores,
  guildServerPhase,
  guildShares,
  isCounter,
  isGuildPart,
  rollGuildBaseHit,
  rollGuildExtraHit,
} from './guild';
import { cryptoRand } from './weak-server';
import { sortieProfileSql } from './sortie';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type GuildPartsBoard = Record<GuildPart, GuildPartRow[]>;

/** 오늘 공격 하나의 상태 — 화면은 이 값만으로 전투 화면을 다시 그린다. */
export type GuildRunState = {
  id: string;
  part: GuildPart;
  base: GuildHit[];
  extra: GuildExtraHit[];
  /** 아직 확정되지 않은 급류 피해(반격이면 잃는다). */
  pending: number;
  /** 확정된 피해(공격 5타 + 확정된 급류). */
  banked: number;
  status: 'base' | 'push' | 'done';
  ended: GuildRunEnd | null;
  step: number;
  power: number;
  kstDate: string;
};
export type GuildStepAction = 'hit' | 'more' | 'stop';
export type GuildStepResult = { run: GuildRunState; /** step이 어긋나 아무것도 하지 않음(이미 처리된 요청). */ stale: boolean };

type RunRow = { id: string; part: GuildPart; hits: GuildHit[]; extra: GuildExtraHit[]; pending: string; score: string; status: GuildRunState['status']; ended: GuildRunEnd | null; step: number; power: string; gid: string | null; day: string };
const RUN_COLS = sql`h.id::text as id, h.part, h.hits, h.extra, h.pending::text as pending, h.score::text as score, h.status, h.ended, h.step, h.power::text as power, h.guild_id::text as gid, h.kst_date::text as day`;
export function runStateOf(r: RunRow): GuildRunState {
  return {
    id: r.id, part: r.part, base: r.hits ?? [], extra: r.extra ?? [], pending: Number(r.pending), banked: Number(r.score),
    status: r.status, ended: r.ended, step: Number(r.step), power: Number(r.power), kstDate: r.day,
  };
}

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

/** 카르나스 전투력 — 장비 3개 + 아바타 보너스(+50%, 아바타가 입은 장비와 같을 때만 — 옛 보스는 추천 장비도 유지) + 그 머리 추천 장비 보너스(+100%, 12-04). 화면 미리 보기와 판정이 같은 식(guildPiecePower). */
export function guildPowerOf(eq: { key: string; slot: string; level: number; transcend: number }[], avatar: { snap: unknown; isDefault: boolean } | null, rec: GuildRecSet | undefined, legacy: boolean): number {
  const snap = avatar && !avatar.isDefault && avatar.snap && typeof avatar.snap === 'object' ? (avatar.snap as Record<string, unknown>) : null;
  const has = !!snap && typeof snap.weaponKey === 'string';
  return Math.round(
    eq
      .filter((r) => r.slot === 'weapon' || r.slot === 'armor' || r.slot === 'accessory')
      .reduce((s, r) => s + guildPiecePower(pieceCombatPower(Number(r.level), Number(r.transcend)), has && snap![`${r.slot}Key`] === r.key, has, !!rec && guildRecHas(rec, r.slot, r.key), legacy), 0),
  );
}

/** 이 보스에서 쓴 공격 수(진행 중 포함). 남은 공격 = GUILD_RUNS_PER_BOSS − 이 값. */
export async function attacksUsed(tx: Tx | typeof db, userId: string, bossId: string): Promise<number> {
  const [r] = (await tx.execute(sql`select count(*)::int as n from world_boss_guild_hits where boss_id = ${bossId}::bigint and user_id = ${userId}::uuid`)) as unknown as { n: number }[];
  return Number(r?.n ?? 0);
}

/** 확정된 피해를 순위표(공격을 시작한 길드)와 서버 누적에 더한다. requireActive면 정산이 끝난 보스에는 넣지 않고 실패시킨다. */
async function credit(tx: Tx, bossId: string, serverId: number, part: GuildPart, gid: string | null, amount: number, requireActive: boolean) {
  if (amount <= 0) return;
  if (gid) {
    await tx.execute(sql`
      insert into world_boss_guild_parts (boss_id, part, guild_id, server_id, damage, updated_at)
      select ${bossId}::bigint, ${part}, g.id, ${serverId}, ${amount}, now() from guilds g where g.id = ${gid}::bigint
      on conflict (boss_id, part, guild_id) do update set damage = world_boss_guild_parts.damage + excluded.damage, updated_at = now()`);
  }
  const [tot] = (await tx.execute(sql`
    update world_bosses set total_damage = total_damage + ${amount}::bigint
     where id = ${bossId}::bigint and server_id = ${serverId} ${requireActive ? sql`and status = 'active'` : sql``}
    returning total_damage::text as total, stage`)) as unknown as { total: string; stage: number }[];
  if (!tot) {
    if (requireActive) throw new WorldBossError('BOSS_NOT_ACTIVE');
    return;
  }
  // 페이즈가 오를 때만 한 번 더 쓴다 — 모든 길드원이 한 타마다 같은 보스 행을 두 번 쓰지 않게(12-05 검수).
  const phase = guildServerPhase(Number(tot.total));
  if (phase > Number(tot.stage)) await tx.execute(sql`update world_bosses set stage = greatest(stage, ${phase}) where id = ${bossId}::bigint`);
}

/**
 * 끝나지 않은 공격을 확정한다 — 쌓인 급류(pending)를 확정 피해로 옮긴다. 보스 정산 때 전부(ended 'settle').
 * 자정 확정은 없다(12-04: 공격 기회가 날짜가 아니라 보스마다 2번) — 하다 나온 공격은 마감까지 이어 칠 수 있다.
 */
export async function finalizeGuildRuns(tx: Tx, bossId: string, serverId: number): Promise<number> {
  const rows = (await tx.execute(sql`
    select h.id::text as id, h.part, h.guild_id::text as gid, h.pending::text as pending
      from world_boss_guild_hits h
     where h.boss_id = ${bossId}::bigint and h.status <> 'done'
     order by h.id
     for update`)) as unknown as { id: string; part: GuildPart; gid: string | null; pending: string }[];
  for (const r of rows) {
    await credit(tx, bossId, serverId, r.part, r.gid, Number(r.pending), false);
    await tx.execute(sql`
      update world_boss_guild_hits set score = score + pending, pending = 0, status = 'done', ended = 'settle', updated_at = now()
       where id = ${r.id}::bigint`);
  }
  return rows.length;
}

/**
 * 한 타. action: 'hit' = 공격 5타 중 다음 한 타(첫 타가 오늘 공격의 시작, part는 첫 타 때만 쓴다) ·
 * 'more' = 급류 한 번 더 · 'stop' = 멈추고 확정. step = 화면이 아는 지금까지의 타 수(첫 타는 0).
 */
export async function guildStep(
  userId: string,
  serverId: number,
  bossId: string,
  input: { action: string; part: string; step: number },
  rand: () => number = cryptoRand,
): Promise<GuildStepResult> {
  if (!/^\d{1,18}$/.test(bossId)) throw new WorldBossError('BOSS_NOT_FOUND');
  const { action, part, step } = input;
  if (action !== 'hit' && action !== 'more' && action !== 'stop') throw new WorldBossError('BAD_REQUEST');
  if (!Number.isInteger(step) || step < 0 || step > GUILD_BASE_HITS + GUILD_EXTRA_MAX + 1) throw new WorldBossError('BAD_REQUEST');
  if (action === 'hit' && step === 0 && !isGuildPart(part)) throw new WorldBossError('BAD_REQUEST');
  const day = kstDateString();
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '3s'`);
    await lockUser(tx, userId);

    // ① 보스·캐릭터·길드. 보스 행 KEY SHARE — 정산(FOR UPDATE)과 줄을 세워 마감 직전 한 타가 정산 뒤에 끼지 않게.
    const [boss] = (await tx.execute(sql`
      select b.id::text as id, b.status, b.boss_code::text as boss_code, b.weak, b.avatar_strict, (b.status = 'active' and b.leave_at > now()) as open,
             exists (select 1 from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as has_char,
             (select (${sortieProfileSql('guild')})::text from characters c where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as profile, -- 카르나스 출전 아바타(#748)
             (select gm.guild_id::text from guild_members gm where gm.user_id = ${userId}::uuid and gm.server_id = ${serverId}) as gid
        from world_bosses b where b.id = ${bossId}::bigint and b.server_id = ${serverId} for key share of b`)) as unknown as {
      id: string; status: string; boss_code: string; weak: unknown; avatar_strict: boolean; open: boolean; has_char: boolean; profile: string | null; gid: string | null;
    }[];
    // 예정 보스는 없는 보스와 같은 답 — 운영 소환 비노출.
    if (!boss || boss.status === 'scheduled') throw new WorldBossError('BOSS_NOT_FOUND');
    if (!worldBossIsGuild(boss.boss_code)) throw new WorldBossError('NOT_GUILD_BOSS');
    if (!boss.has_char) throw new WorldBossError('NO_CHARACTER');
    if (!boss.open) throw new WorldBossError('BOSS_NOT_ACTIVE');

    // ② 진행 중인 공격(한 사람에 하나, 0259 부분 유일) — 없으면 방금 끝난 공격(두 번 누름·재전송이면 그 상태를 돌려준다).
    // 공격 행보다 그 공격의 길드 행을 먼저 잡는다(KEY SHARE) — 해산은 길드 행 → 공격 행(cascade) 순서라, 반대로 잡으면 교착한다(12-05 검수).
    const [og] = (await tx.execute(sql`
      select h.guild_id::text as gid from world_boss_guild_hits h
       where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid and h.status <> 'done'`)) as unknown as { gid: string | null }[];
    const lockGid = og ? og.gid : boss.gid;
    if (lockGid) await tx.execute(sql`select 1 from guilds where id = ${lockGid}::bigint for key share`);
    const [open] = (await tx.execute(sql`
      select ${RUN_COLS} from world_boss_guild_hits h
       where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid and h.status <> 'done' for update`)) as unknown as RunRow[];

    // ③ 새 공격 — 첫 타가 공격 기회를 하나 쓴다(보스마다 GUILD_RUNS_PER_BOSS번).
    if (!open && action === 'hit' && step === 0) {
      if (!isGuildPart(part)) throw new WorldBossError('BAD_REQUEST');
      if (!boss.gid) throw new WorldBossError('NO_GUILD');
      const used = await attacksUsed(tx, userId, bossId);
      if (used >= GUILD_RUNS_PER_BOSS) throw new WorldBossError('NO_ATTACKS');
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
      const power = guildPowerOf(g!.eq, g!.avatar, guildRecOf(boss.weak, part), !boss.avatar_strict);
      if (power <= 0) throw new WorldBossError('NO_EQUIPMENT');
      const h = rollGuildBaseHit(power, rand);
      const [ins] = (await tx.execute(sql`
        insert into world_boss_guild_hits (boss_id, user_id, server_id, guild_id, part, kst_date, run_no, power, score, hits, idem_key, status, step)
        values (${bossId}::bigint, ${userId}::uuid, ${serverId}, ${boss.gid}::bigint, ${part}, ${day}::date, ${used + 1}, ${power}, ${h.d}, ${JSON.stringify([h])}::text::jsonb, gen_random_uuid(), 'base', 1)
        on conflict do nothing
        returning id::text as id`)) as unknown as { id: string }[];
      if (!ins) throw new WorldBossError('NO_ATTACKS'); // 다른 탭에서 먼저 열었다(사용자 잠금 뒤라 드물다)
      await credit(tx, bossId, serverId, part, boss.gid, h.d, true);
      const [fresh] = (await tx.execute(sql`select ${RUN_COLS} from world_boss_guild_hits h where h.id = ${ins.id}::bigint`)) as unknown as RunRow[];
      return { run: runStateOf(fresh!), stale: false };
    }

    const latest = open
      ? null
      : ((await tx.execute(sql`
          select ${RUN_COLS} from world_boss_guild_hits h
           where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid order by h.run_no desc limit 1`)) as unknown as RunRow[]);
    const row = open ?? latest?.[0];
    if (!row) throw new WorldBossError('BAD_REQUEST');
    const run = runStateOf(row);
    if (run.step !== step) return { run, stale: true };
    if (run.status === 'done') return { run, stale: true };
    const save = async (patch: { base?: GuildHit[]; extra?: GuildExtraHit[]; pending: number; banked: number; status: GuildRunState['status']; ended: GuildRunEnd | null }) => {
      const [u] = (await tx.execute(sql`
        update world_boss_guild_hits h set
          hits = ${JSON.stringify(patch.base ?? run.base)}::text::jsonb, extra = ${JSON.stringify(patch.extra ?? run.extra)}::text::jsonb,
          pending = ${patch.pending}, score = ${patch.banked}, status = ${patch.status}, ended = ${patch.ended}, step = step + 1, updated_at = now()
         where h.id = ${run.id}::bigint and h.step = ${step}
        returning ${RUN_COLS}`)) as unknown as RunRow[];
      return { run: runStateOf(u!), stale: false };
    };

    if (run.status === 'base') {
      if (action !== 'hit') return { run, stale: true };
      const h = rollGuildBaseHit(run.power, rand);
      await credit(tx, bossId, serverId, run.part, row.gid, h.d, true);
      const base = [...run.base, h];
      return save({ base, pending: 0, banked: run.banked + h.d, status: base.length >= GUILD_BASE_HITS ? 'push' : 'base', ended: null });
    }

    // 급류(status 'push')
    if (action === 'stop') {
      await credit(tx, bossId, serverId, run.part, row.gid, run.pending, true);
      return save({ pending: 0, banked: run.banked + run.pending, status: 'done', ended: 'stop' });
    }
    if (action !== 'more') return { run, stale: true };
    const i = run.extra.length;
    if (i >= GUILD_EXTRA_MAX) return { run, stale: true };
    const h = rollGuildExtraHit(run.power, run.part, i, rand);
    if (isCounter(h)) {
      return save({ extra: [...run.extra, { x: true, l: run.pending }], pending: 0, banked: run.banked, status: 'done', ended: 'counter' });
    }
    const extra = [...run.extra, h];
    const pending = run.pending + h.d;
    if (extra.length >= GUILD_EXTRA_MAX) {
      await credit(tx, bossId, serverId, run.part, row.gid, pending, true);
      return save({ extra, pending: 0, banked: run.banked + pending, status: 'done', ended: 'max' });
    }
    return save({ extra, pending, banked: run.banked, status: 'push', ended: null });
  });
}

/** 진행 중인 내 공격(없으면 null) — 하다 나왔으면 '이어서 공격'. */
export async function openRunOf(userId: string, bossId: string): Promise<GuildRunState | null> {
  const [r] = (await db.execute(sql`select ${RUN_COLS} from world_boss_guild_hits h where h.boss_id = ${bossId}::bigint and h.user_id = ${userId}::uuid and h.status <> 'done'`)) as unknown as RunRow[];
  return r ? runStateOf(r) : null;
}
