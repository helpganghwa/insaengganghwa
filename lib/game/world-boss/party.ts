import 'server-only';

import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { randomUUID } from 'node:crypto';

import { pieceCombatPower } from '@/lib/game/balance';
import { WORLD_BOSS_PARTY_INTRO_MAX, WORLD_BOSS_PARTY_MAX, parseWorldBossTraits, worldBossLootFor, worldBossLootMult, worldBossStageFor, worldBossWeakPerSlot } from '@/lib/game/guild/balance';
import { containsProfanity } from '@/lib/game/moderation/profanity';
import { afterResponse } from '@/lib/push/defer';
import { rateLimited } from '@/lib/ratelimit';
import { filterByActiveServer, sendPushToUsers } from '@/lib/push/send';
import { formatCompactKR } from '@/lib/ui/format-number';

import { worldBossIsGuild, worldBossName } from './bosses';
import { WorldBossError } from './errors';
import { simulateWorldBoss, type WorldBossFinale, type WorldBossItem, type WorldBossUnit } from './simulate';
import type { WeakSlot } from './weak';
import { ensureBossWeak } from './weak-server';
import { sortieProfileSql } from './sortie';

/**
 * 원정대(docs/WORLD-BOSS.md §2·§3·§4) — 만들기·참가 신청·수락/거절·나가기·출발.
 * 잠금 순서: world_bosses → world_boss_parties → world_boss_party_members. 출발은 멱등 키 + 조건부 상태 전이.
 * "보스 하나에 1인 1번"은 members의 (boss_id, user_id) 유니크가 최후 방어선이다.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Dbx = Pick<typeof db, 'execute'>;

/** id 목록 → Postgres 배열 리터럴('{1,2}'). drizzle은 JS 배열을 튜플로 펼쳐 ::bigint[] 캐스트가 깨진다. 숫자 문자열만 받는다. */
function pgBigintArray(ids: readonly string[]): string {
  for (const id of ids) if (!/^\d+$/.test(id)) throw new Error(`bad id: ${id}`);
  return `{${ids.join(',')}}`;
}

type BossRow = { id: string; server_id: number; zone_id: number; region: string; status: string; leave_at: string; owner: string | null; zone_name: string };

/**
 * 보스 행 잠금 — 잠금 순서는 언제나 **보스 → 원정대**(출발·정산과 같은 순서, 어긋나면 교착). 보스 행 자체를 고치지 않는
 * 신청·수락·초대는 FOR SHARE로 잡아 서로는 막지 않고 출발(FOR UPDATE)과만 줄을 선다. 종료 판정은 DB 시계(now())로 — 정산과 같은 시계.
 */
/** 잠금 대기 상한(트랜잭션 범위 — 세션으로 새지 않는다). 출현 직후 몰릴 때 대기 tx가 풀러 연결을 2분씩 물고 있지 않게(10-11 3차 감사). */
async function lockTimeout(tx: Tx): Promise<void> {
  await tx.execute(sql`set local lock_timeout = '3s'`);
}
async function lockActiveBoss(tx: Tx, bossId: string, mode: 'update' | 'share' = 'update', requireActive = true): Promise<BossRow> {
  await lockTimeout(tx);
  // 개인 보스(0253)는 잠그기 전에 거른다 — 원정대 액션을 개인 보스 id로 반복해 불러 보스 행을 FOR UPDATE로 잡으면 거주자들의 도전(KEY SHARE)이 멈춘다(11-14 검수).
  // 길드 토벌 보스(0257)도 원정대가 없다 — 같은 이유로 잠그기 전에 거른다.
  const [pre] = (await tx.execute(sql`select (pool is not null) as solo, boss_code::text as code from world_bosses where id = ${bossId}::bigint`)) as unknown as { solo: boolean; code: string }[];
  if (pre?.solo || worldBossIsGuild(pre?.code)) throw new WorldBossError('NOT_FOUND');
  const lock = mode === 'share' ? sql`for share of b` : sql`for update of b`;
  const [b] = (await tx.execute(sql`
    select b.id::text as id, b.server_id, b.zone_id, b.region::text as region, b.status, b.leave_at, (b.leave_at > now()) as alive, z.owner_guild_id::text as owner, z.name as zone_name, (b.pool is not null) as solo
      from world_bosses b join zones z on z.id = b.zone_id where b.id = ${bossId}::bigint ${lock}
  `)) as unknown as (BossRow & { alive: boolean; solo: boolean })[];
  if (!b || b.status === 'scheduled') throw new WorldBossError('NOT_FOUND'); // 예정 보스는 없는 것처럼(존재 노출 방지, 10-11 3차 감사)
  if (b.solo) throw new WorldBossError('NOT_FOUND'); // 개인 보스(0253)엔 원정대가 없다 — 액션을 직접 불러도 만들 수 없게
  if (requireActive && (b.status !== 'active' || !b.alive)) throw new WorldBossError('BOSS_NOT_ACTIVE');
  return b;
}

/**
 * 보스 → 원정대 순서로 잠근다 — 신청·수락·초대·초대 응답이 전부 이 순서를 쓴다.
 * 대원을 넣는 수락 경로는 보스를 FOR UPDATE로(같은 사람을 두 대장이 동시에 수락하면 대원 insert와 신청 정리가 서로를 기다리는 교착 — 10-11 재검사),
 * 신청·초대·거절은 FOR SHARE로 서로 막지 않는다. 거절은 보스가 떠난 뒤(정산 전 최대 5분)에도 되게 requireActive=false.
 */
async function lockBossThenParty(tx: Tx, partyId: string, mode: 'update' | 'share' = 'share', requireActive = true): Promise<{ boss: BossRow; party: PartyRow }> {
  const [pre] = (await tx.execute(sql`select boss_id::text as b from world_boss_parties where id = ${partyId}::bigint`)) as unknown as { b: string }[];
  if (!pre) throw new WorldBossError('NOT_FOUND');
  const boss = await lockActiveBoss(tx, pre.b, mode, requireActive);
  const party = await lockParty(tx, partyId);
  return { boss, party };
}

/** 같은 보스에 걸어 둔 내 다른 신청·대기 초대를 지운다 — 한 원정대에 들어갔으면 다른 대장 화면에 남아 있으면 안 된다. */
async function clearOtherAsks(tx: Tx, bossId: string, userId: string, keepPartyId: string | null): Promise<void> {
  await tx.execute(sql`
    delete from world_boss_join_requests r using world_boss_parties p
     where p.id = r.party_id and p.boss_id = ${bossId}::bigint and r.user_id = ${userId}::uuid and r.status = 'pending'
       and (${keepPartyId}::bigint is null or r.party_id <> ${keepPartyId}::bigint)`); // kicked 표식은 남긴다(10-11 3차: 다른 원정대 수락으로 표식이 풀리던 우회)
  await tx.execute(sql`
    delete from world_boss_invites i using world_boss_parties p
     where p.id = i.party_id and p.boss_id = ${bossId}::bigint and i.user_id = ${userId}::uuid and i.status = 'pending'
       and (${keepPartyId}::bigint is null or i.party_id <> ${keepPartyId}::bigint)`);
}

/**
 * 응답 뒤 푸시 — 레이드 초대와 같은 경계(raid/notify.ts): 그 서버가 활성인 사람에게만, 받는 쪽이 보낸 쪽을 차단했으면 보내지 않는다(초대·신청 행은 남긴다 — 차단 사실이 드러나지 않게).
 * 받는 쪽이 그 서버에 있고 보낸 쪽을 차단하지 않았을 때만. cooldownKey가 있으면 같은 키로 10분 안에 또 보내지 않는다
 * (신청 → 취소 → 재신청 반복으로 대장 알림이 울리던 것, 10-11 사용자: 신청 자체는 허용하고 푸시만 생략).
 */
type PushPayload = Parameters<typeof sendPushToUsers>[1];
/** 받는 사람·문구를 응답 뒤에 정한다 — 닉네임 조회 같은 문구용 SELECT가 액션 응답을 붙잡지 않게(10-11 재검사). resolve가 null이면 보내지 않는다. */
function pushLaterWith(serverId: number, resolve: () => Promise<{ to: string; from: string; payload: PushPayload } | null>, cooldownKey?: string): void {
  afterResponse(async () => {
    if (cooldownKey && (await rateLimited(cooldownKey, 'worldBossPush'))) return;
    const r = await resolve();
    if (!r) return;
    const { to: toUserId, from: fromUserId, payload } = r;
    const [target] = await filterByActiveServer([toUserId], serverId);
    if (!target) return;
    const blocked = (await db.execute(sql`select 1 as x from chat_blocks where user_id = ${toUserId}::uuid and blocked_user_id = ${fromUserId}::uuid limit 1`)) as unknown as unknown[];
    if (blocked.length > 0) return;
    await sendPushToUsers([toUserId], { ...payload, serverId });
  });
}

async function hasCharacter(dbx: Dbx, userId: string, serverId: number): Promise<boolean> {
  const r = (await dbx.execute(sql`select 1 as x from characters where user_id = ${userId}::uuid and server_id = ${serverId} limit 1`)) as unknown as unknown[];
  return r.length > 0;
}

async function guildOf(dbx: Dbx, userId: string, serverId: number): Promise<string | null> {
  const [m] = (await dbx.execute(sql`select guild_id::text as g from guild_members where user_id = ${userId}::uuid and server_id = ${serverId}`)) as unknown as { g: string }[];
  return m?.g ?? null;
}

/** 이 보스에 이미 참가(모집 중 또는 출발)했는지 — 유니크 키와 같은 판정을 미리 해 알맞은 오류를 준다. */
async function participation(dbx: Dbx, bossId: string, userId: string): Promise<'none' | 'recruiting' | 'fought'> {
  const [r] = (await dbx.execute(sql`
    select p.status from world_boss_party_members m join world_boss_parties p on p.id = m.party_id
     where m.boss_id = ${bossId}::bigint and m.user_id = ${userId}::uuid limit 1`)) as unknown as { status: string }[];
  if (!r) return 'none';
  return r.status === 'departed' ? 'fought' : 'recruiting';
}

/** 소개글 정리 — 공백은 한 칸으로, WORLD_BOSS_PARTY_INTRO_MAX자까지, 비면 null(안 적은 것). */
function cleanIntro(raw: string | undefined): string | null {
  const s = (raw ?? '').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, WORLD_BOSS_PARTY_INTRO_MAX); // 공백(줄바꿈 포함)을 먼저 한 칸으로 만든 뒤 남은 제어·방향 문자를 지운다 // 제어·방향 문자(U+202E 등)로 금칙어를 숨기지 못하게(10-11 3차)
  return s.length > 0 ? s : null;
}

export async function createParty(input: { userId: string; serverId: number; bossId: string; intro?: string }): Promise<{ partyId: string }> {
  const intro = cleanIntro(input.intro);
  if (intro && containsProfanity(intro)) throw new WorldBossError('PROFANITY'); // 길드 소개·공지와 같은 금칙어 검사
  return db.transaction(async (tx) => {
    const boss = await lockActiveBoss(tx, input.bossId);
    if (boss.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (!(await hasCharacter(tx, input.userId, input.serverId))) throw new WorldBossError('NO_CHARACTER');
    const g = await guildOf(tx, input.userId, input.serverId);
    if (!boss.owner || !g || g !== boss.owner) throw new WorldBossError('NOT_OWNER_GUILD');
    const p = await participation(tx, boss.id, input.userId);
    if (p === 'fought') throw new WorldBossError('ALREADY_FOUGHT');
    if (p === 'recruiting') throw new WorldBossError('ALREADY_IN_PARTY');
    const [party] = (await tx.execute(sql`
      insert into world_boss_parties (boss_id, server_id, leader_user_id, guild_id, intro)
      values (${boss.id}::bigint, ${input.serverId}, ${input.userId}::uuid, ${boss.owner}::bigint, ${intro}) returning id::text as id`)) as unknown as { id: string }[];
    await tx.execute(sql`
      insert into world_boss_party_members (party_id, boss_id, user_id, server_id)
      values (${party!.id}::bigint, ${boss.id}::bigint, ${input.userId}::uuid, ${input.serverId})`);
    await clearOtherAsks(tx, boss.id, input.userId, party!.id); // 내가 걸어 둔 다른 신청·초대는 의미가 없다
    return { partyId: party!.id };
  });
}

type PartyRow = { id: string; boss_id: string; server_id: number; leader: string; guild_id: string | null; status: string; depart_key: string | null; damage: string; reward_diamond: number; reward_boxes: number; stage_from: number | null; stage_to: number | null; rounds: number };

async function lockParty(tx: Tx, partyId: string): Promise<PartyRow> {
  await lockTimeout(tx);
  const [p] = (await tx.execute(sql`
    select id::text as id, boss_id::text as boss_id, server_id, leader_user_id::text as leader, guild_id::text as guild_id, status, depart_key,
           damage::text as damage, reward_diamond, reward_boxes, stage_from, stage_to, rounds
      from world_boss_parties where id = ${partyId}::bigint for update`)) as unknown as PartyRow[];
  if (!p) throw new WorldBossError('NOT_FOUND');
  return p;
}

async function memberCount(tx: Tx, partyId: string): Promise<number> {
  const [r] = (await tx.execute(sql`select count(*)::int as n from world_boss_party_members where party_id = ${partyId}::bigint`)) as unknown as { n: number }[];
  return Number(r?.n ?? 0);
}

/** 참가 신청 — 누구나(다른 길드·무소속). 대장이 수락해야 참가. */
export async function requestJoin(input: { userId: string; serverId: number; partyId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const { boss, party } = await lockBossThenParty(tx, input.partyId);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    if (!(await hasCharacter(tx, input.userId, input.serverId))) throw new WorldBossError('NO_CHARACTER');
    const p = await participation(tx, boss.id, input.userId);
    if (p === 'fought') throw new WorldBossError('ALREADY_FOUGHT');
    if (p === 'recruiting') throw new WorldBossError('ALREADY_IN_PARTY');
    if ((await memberCount(tx, party.id)) >= WORLD_BOSS_PARTY_MAX) throw new WorldBossError('PARTY_FULL');
    // 대장이 내보낸 사람은 이 원정대에 다시 신청할 수 없다(10-11 사용자 결정 ⑨, 0239 'kicked'). 다른 원정대는 된다.
    const [prev] = (await tx.execute(sql`select status from world_boss_join_requests where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`)) as unknown as { status: string }[];
    if (prev?.status === 'kicked') throw new WorldBossError('KICKED');
    // 같은 보스의 여러 원정대에 동시에 신청할 수 있다(10-10 사용자 — 종전 '대기 중 신청 하나만'은 폐기). 한 곳에 수락되면
    // 나머지 신청은 decideJoin이 지운다. 같은 원정대에 두 번은 (party_id, user_id) 유니크가 막는다.
    const ins = (await tx.execute(sql`
      insert into world_boss_join_requests (party_id, user_id) values (${party.id}::bigint, ${input.userId}::uuid)
      on conflict (party_id, user_id) do nothing returning user_id`)) as unknown as unknown[];
    if (ins.length === 0) throw new WorldBossError('ALREADY_REQUESTED');
  });
  // 대장에게 알림(best-effort) — 누가 신청했는지 이름으로(10-11 사용자: 뒤 안내 문장 없음). 조회는 응답 뒤에.
  pushLaterWith(input.serverId, async () => {
    const [p] = (await db.execute(sql`
      select p.leader_user_id::text as leader, c.nickname
        from world_boss_parties p left join characters c on c.user_id = ${input.userId}::uuid and c.server_id = p.server_id
       where p.id = ${input.partyId}::bigint`)) as unknown as { leader: string; nickname: string | null }[];
    if (!p) return null;
    return { to: p.leader, from: input.userId, payload: {
      title: '원정대 참가 신청',
      body: p.nickname ? `${p.nickname}님이 내 원정대에 신청했어요.` : '내 원정대에 새 신청이 들어왔어요.',
      url: `/world-boss/party/${input.partyId}`,
      tag: `world-boss-party-${input.partyId}`,
      category: 'world_boss',
    } };
  }, `req:${input.partyId}:${input.userId}`);
}

/** 수락·거절 — 대장만. 수락은 인원·1인 1번을 다시 검사한다. */
export async function decideJoin(input: { leaderUserId: string; serverId: number; partyId: string; userId: string; accept: boolean }): Promise<void> {
  await db.transaction(async (tx) => {
    const { party } = await lockBossThenParty(tx, input.partyId, input.accept ? 'update' : 'share', input.accept);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.leader !== input.leaderUserId) throw new WorldBossError('NOT_LEADER');
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    const [req] = (await tx.execute(sql`
      select status from world_boss_join_requests where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid for update`)) as unknown as { status: string }[];
    if (!req || req.status !== 'pending') throw new WorldBossError('NO_REQUEST');
    if (!input.accept) {
      // 거절은 행을 지운다(10-11 재검사) — 남겨 두면 카드엔 '참가 신청'이 다시 켜지는데 누르면 유니크에 막혀 엉뚱한 오류가 났다. 다시 신청할 수 있고, 푸시는 10분 쿨다운이 거른다.
      await tx.execute(sql`delete from world_boss_join_requests where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
      return;
    }
    if ((await memberCount(tx, party.id)) >= WORLD_BOSS_PARTY_MAX) throw new WorldBossError('PARTY_FULL');
    // 그 사이 다른 원정대에 들어갔거나 이미 싸웠으면 유니크가 막는다 — 신청은 거절로 닫는다.
    const ins = (await tx.execute(sql`
      insert into world_boss_party_members (party_id, boss_id, user_id, server_id)
      values (${party.id}::bigint, ${party.boss_id}::bigint, ${input.userId}::uuid, ${party.server_id})
      on conflict (boss_id, user_id) do nothing returning user_id`)) as unknown as unknown[];
    if (ins.length === 0) throw new WorldBossError('ALREADY_IN_PARTY'); // 트랜잭션이 롤백되므로 신청 행은 그대로(pending) 남는다
    await tx.execute(sql`update world_boss_join_requests set status = 'accepted', decided_at = now() where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
    // 같은 보스의 다른 원정대에 걸어 둔 신청·대기 초대는 지운다 — 이미 들어갔으니 다른 대장 화면에 남아 있으면 안 된다(여러 곳 동시 신청, 10-10).
    await clearOtherAsks(tx, party.boss_id, input.userId, party.id);
    await tx.execute(sql`delete from world_boss_invites where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`); // 같은 원정대에 보내 둔 초대는 수락으로 끝났다(10-11 3차 낙관 감사: '대원'과 '초대 중'으로 두 번 보이던 것)
  });
  if (input.accept) {
    // 어느 원정대인지 대장 이름으로(10-11 사용자: 뒤 안내 문장 없음). 쿨다운 없음 — 신청 푸시와 키를 같이 쓰면 10분 안 수락 때 합류 알림이 빠졌다(10-11 재검사).
    pushLaterWith(input.serverId, async () => {
      const [l] = (await db.execute(sql`select c.nickname from world_boss_parties p join characters c on c.user_id = p.leader_user_id and c.server_id = p.server_id where p.id = ${input.partyId}::bigint`)) as unknown as { nickname: string }[];
      return { to: input.userId, from: input.leaderUserId, payload: {
        title: '원정대 합류',
        body: l?.nickname ? `${l.nickname} 원정대에 들어갔어요.` : '원정대에 들어갔어요.',
        url: `/world-boss/party/${input.partyId}`,
        tag: `world-boss-party-${input.partyId}`,
        category: 'world_boss',
      } };
    });
  }
}

/** 모집 중 원정대 해산(트랜잭션 안) — 참가자 행·신청을 지워 다시 참가할 수 있게. */
async function disbandInTx(tx: Tx, partyId: string, reason: 'leader' | 'leader_left' | 'boss_left'): Promise<void> {
  await tx.execute(sql`update world_boss_parties set status = 'disbanded', disband_reason = ${reason} where id = ${partyId}::bigint and status = 'recruiting'`);
  await tx.execute(sql`delete from world_boss_party_members where party_id = ${partyId}::bigint`);
  await tx.execute(sql`delete from world_boss_join_requests where party_id = ${partyId}::bigint`);
  await tx.execute(sql`delete from world_boss_invites where party_id = ${partyId}::bigint`);
}

/** 나가기 — 출발 전만. 대장이 나가면 해산. */
export async function leaveParty(input: { userId: string; serverId: number; partyId: string }): Promise<{ disbanded: boolean }> {
  return db.transaction(async (tx) => {
    const party = await lockParty(tx, input.partyId);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    if (party.leader === input.userId) {
      await disbandInTx(tx, party.id, 'leader');
      return { disbanded: true };
    }
    const del = (await tx.execute(sql`
      delete from world_boss_party_members where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid returning user_id`)) as unknown as unknown[];
    if (del.length === 0) throw new WorldBossError('NOT_MEMBER');
    // 신청 기록도 지운다 — 나갔다가 같은 원정대에 다시 신청할 수 있게.
    await tx.execute(sql`delete from world_boss_join_requests where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
    await tx.execute(sql`delete from world_boss_invites where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`); // 다시 초대받을 수 있게
    return { disbanded: false };
  });
}

/**
 * 대원 내보내기 — 대장만, 출발 전만(10-11 사용자 결정 ⑨, 확인 팝업 뒤). 내보내진 사람은 이 원정대에 다시 신청할 수 없고(신청 행 'kicked')
 * 다른 원정대에는 신청할 수 있다. 대장이 다시 초대해 상대가 수락하면 행이 지워져 풀린다. 알림은 보내지 않는다.
 */
export async function kickMember(input: { leaderUserId: string; serverId: number; partyId: string; userId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const { party } = await lockBossThenParty(tx, input.partyId, 'share', true); // 보스가 머무는 중에만(종료 뒤 정산 전 5분도 막는다, 10-11 3차)
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    if (party.leader !== input.leaderUserId) throw new WorldBossError('NOT_LEADER');
    if (input.userId === input.leaderUserId) throw new WorldBossError('NOT_MEMBER'); // 자기 자신은 해산으로
    const del = (await tx.execute(sql`
      delete from world_boss_party_members where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid returning user_id`)) as unknown as unknown[];
    if (del.length === 0) throw new WorldBossError('NOT_MEMBER');
    await tx.execute(sql`delete from world_boss_invites where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
    await tx.execute(sql`
      insert into world_boss_join_requests (party_id, user_id, status, decided_at) values (${party.id}::bigint, ${input.userId}::uuid, 'kicked', now())
      on conflict (party_id, user_id) do update set status = 'kicked', decided_at = now()`);
  });
}

/** 참가 신청 취소(본인). */
export async function cancelJoinRequest(input: { userId: string; partyId: string }): Promise<void> {
  await db.execute(sql`delete from world_boss_join_requests where party_id = ${input.partyId}::bigint and user_id = ${input.userId}::uuid and status = 'pending'`);
}

export type DepartResult = {
  partyId: string;
  duplicate: boolean;
  damage: number;
  rounds: number;
  stageFrom: number;
  stageTo: number;
  /** 원정대 전체가 공격마다 뽑은 보상의 합(원정대원마다 다르다 — 각자 몫은 finale.drops). */
  reward: { diamond: number; boxes: number };
  finale: WorldBossFinale | null;
};

/**
 * 출발 — 대장만. 점령전 잠금(23~01시)과 무관하다(주인을 읽지 않는다). 결과는 여기서 한 번에 정한다. 시드에 서버 난수를 섞는다 — 공격마다
 * 뽑는 보상(복권)을 원정대 id만으로 미리 계산해 출발 시점을 고르는 일을 막는다(CLAUDE §3.1).
 * 같은 departKey 재전송은 저장된 결과를 돌려준다(한 번만 출발).
 */
/** 보상 우편 본문 = 결과 푸시 본문(10-11 사용자 C안): "보스 · 내 공격 N번 · 피해 X". */
function resultLine(bossName: string, m: { attacks: number; damage: number }): string {
  return `${bossName} · 내 공격 ${m.attacks}번 · 피해 ${formatCompactKR(m.damage)}`;
}

export async function departParty(input: { leaderUserId: string; serverId: number; partyId: string; departKey: string }): Promise<DepartResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.departKey)) throw new WorldBossError('NOT_FOUND');
  const result = await db.transaction(async (tx): Promise<DepartResult & { members: { userId: string; attacks: number; damage: number }[]; zoneName: string; bossName: string }> => {
    // 잠금 순서: 보스 → 원정대. 보스를 먼저 잠가 같은 보스의 동시 출발이 단계 계산에서 직렬화되게.
    const [pre] = (await tx.execute(sql`select boss_id::text as b from world_boss_parties where id = ${input.partyId}::bigint`)) as unknown as { b: string }[];
    if (!pre) throw new WorldBossError('NOT_FOUND');
    const bossLocked = (await tx.execute(sql`select id::text as id, status, leave_at, (leave_at > now()) as alive, region::text as region, boss_code::text as boss_code, zone_id, total_damage::text as total_damage, weak, traits, avatar_strict from world_bosses where id = ${pre.b}::bigint for update`)) as unknown as { id: string; status: string; leave_at: string; alive: boolean; region: string; boss_code: string; zone_id: number; total_damage: string; weak: unknown; traits: unknown; avatar_strict: boolean }[];
    const party = await lockParty(tx, input.partyId);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.leader !== input.leaderUserId) throw new WorldBossError('NOT_LEADER');
    const [zone] = (await tx.execute(sql`select name from zones where id = ${bossLocked[0]?.zone_id ?? 0}`)) as unknown as { name: string }[];
    const bossName = worldBossName(bossLocked[0]?.boss_code);
    if (party.status === 'departed') {
      if (party.depart_key === input.departKey) {
        const [f] = (await tx.execute(sql`select finale from world_boss_parties where id = ${party.id}::bigint`)) as unknown as { finale: WorldBossFinale | null }[];
        return {
          partyId: party.id, duplicate: true, damage: Number(party.damage), rounds: party.rounds, stageFrom: party.stage_from ?? 0, stageTo: party.stage_to ?? 0,
          reward: { diamond: party.reward_diamond, boxes: party.reward_boxes }, finale: f?.finale ?? null, members: [], zoneName: zone?.name ?? '', bossName,
        };
      }
      throw new WorldBossError('PARTY_NOT_RECRUITING');
    }
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    const b = bossLocked[0];
    if (!b || b.status !== 'active' || !b.alive) throw new WorldBossError('BOSS_NOT_ACTIVE'); // DB 시계로 판정(정산과 같은 시계)

    // 참가자(참가 순) + 닉네임·길드 + 원정대 보스 출전 아바타(만들 때 입은 장비, #748 — 없으면 대표) — 전투력 규칙은 docs/WORLD-BOSS.md §3.
    const members = (await tx.execute(sql`
      select m.user_id::text as uid, c.nickname, gm.guild_id::text as gid, g.name as gname,
             up.equipment_snapshot as snap, coalesce((up.options->>'isDefault')::boolean, false) as is_default
        from world_boss_party_members m
        join characters c on c.user_id = m.user_id and c.server_id = m.server_id
        left join user_profiles up on up.id = ${sortieProfileSql('party')}
        left join guild_members gm on gm.user_id = m.user_id and gm.server_id = m.server_id
        left join guilds g on g.id = gm.guild_id
       where m.party_id = ${party.id}::bigint order by m.joined_at, m.user_id`)) as unknown as {
      uid: string; nickname: string; gid: string | null; gname: string | null; snap: unknown; is_default: boolean;
    }[];
    if (members.length === 0) throw new WorldBossError('NOT_MEMBER');
    // 출발 순간 장착한 장비(부위당 하나) — 전투력 스냅샷.
    const eqRows = (await tx.execute(sql`
      select ue.user_id::text as uid, ci.code, ci.name, ci.slot::text as slot, ue.enhance_level as el, ue.transcend_level as tl
        from user_equipment ue join catalog_items ci on ci.id = ue.catalog_item_id
       where ue.server_id = ${input.serverId} and ue.equipped_slot is not null
         and ue.user_id in (select user_id from world_boss_party_members where party_id = ${party.id}::bigint)`)) as unknown as {
      uid: string; code: string; name: string; slot: string; el: number; tl: number;
    }[];
    const equipped = new Map<string, { slot: WeakSlot; code: string; cp: number; name: string }[]>();
    for (const r of eqRows) {
      if (r.slot !== 'weapon' && r.slot !== 'armor' && r.slot !== 'accessory') continue;
      const arr = equipped.get(r.uid) ?? [];
      arr.push({ slot: r.slot, code: r.code, name: r.name, cp: Math.round(pieceCombatPower(Number(r.el), Number(r.tl))) });
      equipped.set(r.uid, arr);
    }
    const units: WorldBossUnit[] = members.map((m) => {
      const snap = (!m.is_default && m.snap && typeof m.snap === 'object' ? m.snap : null) as Record<string, unknown> | null;
      const avatarKey = (slot: WeakSlot) => (snap ? snap[`${slot}Key`] : undefined);
      const items: WorldBossItem[] = (equipped.get(m.uid) ?? []).map((it) => ({ ...it, av: !!snap && avatarKey(it.slot) === it.code }));
      return { userId: m.uid, nickname: m.nickname, items, hasAvatar: !!snap && typeof snap.weaponKey === 'string', guildId: m.gid, guildName: m.gname };
    });
    // 특성(소환 때 고정) — 약점 수·보너스, 구성 배율, 꽝 확률, 전리품 배율이 여기서 갈린다(docs/WORLD-BOSS.md §3.5).
    const traits = parseWorldBossTraits(b.traits);
    const weak = await ensureBossWeak(tx, b.id, b.weak, worldBossWeakPerSlot(traits));
    const sim = simulateWorldBoss(units, `worldboss:${party.id}:${randomUUID()}`, { startDamage: Number(b.total_damage), weak, traits, avatarLegacy: !b.avatar_strict });

    // 보스 누적 피해 → 단계·전리품(절대값으로 다시 계산 — 증분 누적의 어긋남 방지).
    const [tot] = (await tx.execute(sql`
      update world_bosses set total_damage = total_damage + ${sim.totalDamage}::bigint where id = ${b.id}::bigint returning total_damage::text as t, stage`)) as unknown as { t: string; stage: number }[];
    const stageFrom = Number(tot!.stage);
    const stageTo = worldBossStageFor(Number(tot!.t)).stage;
    if (stageTo !== stageFrom) {
      const loot = worldBossLootFor(stageTo, worldBossLootMult(traits));
      await tx.execute(sql`update world_bosses set stage = ${stageTo}, loot_diamond = ${loot.diamond}::bigint, loot_boxes = ${loot.boxes} where id = ${b.id}::bigint`);
    }
    const reward = sim.members.reduce((s, m) => ({ diamond: s.diamond + m.diamond, boxes: s.boxes + m.boxes }), { diamond: 0, boxes: 0 });

    // 처음 맞힌 약점 공개 — 보스 행을 잠근 채라 원정대끼리 순서가 정해지고, 이미 공개된 것은 그대로(먼저 맞힌 사람이 발견자).
    if (sim.reveals.length > 0) {
      await tx.execute(sql`
        insert into world_boss_weak_reveals (boss_id, phase, code, slot, finder_user_id, finder_nickname, party_id)
        values ${sql.join(sim.reveals.map((r) => { const who = units[r.unit]!; return sql`(${b.id}::bigint, 0, ${r.code}, ${r.slot}, ${who.userId}::uuid, ${who.nickname}, ${party.id}::bigint)`; }), sql`, `)}
        on conflict (boss_id, phase, code) do nothing`);
    }
    // 대원 결과는 한 문장으로(보스 행을 잠근 시간을 줄인다 — 10-11 감사).
    await tx.execute(sql`
      update world_boss_party_members m set attacks = v.attacks, damage = v.damage, fell_round = v.fell, diamond = v.dia, boxes = v.box
        from (values ${sql.join(sim.members.map((m) => sql`(${m.userId}::uuid, ${m.attacks}::int, ${m.damage}::bigint, ${m.fellRound}::int, ${m.diamond}::int, ${m.boxes}::int)`), sql`, `)}) as v(uid, attacks, damage, fell, dia, box)
       where m.party_id = ${party.id}::bigint and m.user_id = v.uid`);
    await tx.execute(sql`
      update world_boss_parties
         set status = 'departed', departed_at = now(), rounds = ${sim.rounds}, damage = ${sim.totalDamage}::bigint,
             stage_from = ${stageFrom}, stage_to = ${stageTo}, finale = ${JSON.stringify(sim.finale)}::jsonb,
             reward_diamond = ${reward.diamond}, reward_boxes = ${reward.boxes}, depart_key = ${input.departKey}::uuid
       where id = ${party.id}::bigint and status = 'recruiting'`);
    await tx.execute(sql`delete from world_boss_join_requests where party_id = ${party.id}::bigint`);
    await tx.execute(sql`delete from world_boss_invites where party_id = ${party.id}::bigint`);

    // 결과 우편 — 원정대원 **모두**에게(10-11 사용자: 아무것도 못 뽑아도 우편은 온다). 뽑은 만큼(복권)이 보상 줄에, 못 뽑았으면 본문에 한 줄 덧붙이고 보상 없음.
    // 제목 "○○ 원정 보상", 본문은 한 줄 요약(10-11 사용자: 보스 · 내 공격 N번 · 피해 X). 결과 푸시도 같은 줄을 쓴다.
    const mailTitle = `${zone?.name ?? '월드보스'} 원정 보상`;
    if (sim.members.length > 0) {
      await tx.execute(sql`
        insert into mailbox (user_id, server_id, type, title, body, sender_label, payload, expires_at)
        values ${sql.join(
          sim.members.map((m) => {
            const got = m.diamond > 0 || m.boxes > 0;
            const per = Math.floor(m.boxes / 3);
            const payload = got ? JSON.stringify({ diamond: m.diamond, boxes: { weapon: per, armor: per, accessory: per } }) : '{}';
            const body = got ? resultLine(bossName, m) : `${resultLine(bossName, m)}\n이번 원정에서는 보상을 얻지 못했어요.`;
            return sql`(${m.userId}::uuid, ${input.serverId}, 'world_boss'::mailbox_type, ${mailTitle}, ${body}, '월드보스', ${payload}::jsonb, now() + interval '30 days')`;
          }),
          sql`, `,
        )}`);
    }

    return {
      partyId: party.id, duplicate: false, damage: sim.totalDamage, rounds: sim.rounds, stageFrom, stageTo, reward, finale: sim.finale,
      members: sim.members.map((m) => ({ userId: m.userId, attacks: m.attacks, damage: m.damage })), zoneName: zone?.name ?? '', bossName,
    };
  });
  if (!result.duplicate && result.members.length > 0) {
    // 결과 알림 — 보상 우편과 같은 한 줄(10-11 사용자), 대원마다 제 숫자라 한 명씩. 응답(재생 시작) 뒤에 보낸다.
    const { members, bossName, partyId } = result;
    const serverId = input.serverId;
    afterResponse(async () => {
      // 경계규칙 1(SERVER.md) — 지금 다른 서버에 있는 사람에겐 보내지 않는다(누르면 그 서버에 없는 원정대라 404).
      const here = new Set(await filterByActiveServer(members.map((m) => m.userId), serverId));
      await Promise.all(members.filter((m) => here.has(m.userId)).map((m) =>
        sendPushToUsers([m.userId], {
          title: '원정대 결과',
          body: resultLine(bossName, m),
          url: `/world-boss/party/${partyId}`,
          serverId,
          tag: `world-boss-party-${partyId}`,
          category: 'world_boss',
        }).catch(() => {}),
      )); // 대원마다 제 숫자라 따로 보내되 한꺼번에(10-11 3차: 순차 2~3초)
    });
  }
  const { members: _m, zoneName: _z, bossName: _b, ...out } = result;
  return out;
}

/**
 * 구역 주인이 바뀌어도(자정 공개·중립화) 모집 중 원정대는 그대로 둔다(10-11 사용자 결정). 만들 자격은 만들 때만 보고,
 * 참가는 누구나이며 전리품은 떠나는 순간의 주인 길드 세금으로 가므로 새 주인이 손해 볼 게 없다. 출발도 주인을 읽지 않아
 * 점령전 잠금(23~01시)과 무관하다. 길드 해산은 모집 중 원정대만 정리하고 출발 기록은 남긴다(0236).
 */

/** 길드 이탈(탈퇴·추방) 또는 계정 탈퇴(serverId null = 전 서버) — 그 사람이 대장인 모집 중 원정대 해산. 참가자로 있는 건 그대로(참가는 누구나). */
export async function clearWorldBossOnExit(tx: Tx, userId: string, serverId: number | null): Promise<void> {
  const rows = (await tx.execute(sql`
    update world_boss_parties set status = 'disbanded', disband_reason = 'leader_left'
     where leader_user_id = ${userId}::uuid and status = 'recruiting' and (${serverId}::smallint is null or server_id = ${serverId}::smallint)
     returning id::text as id`)) as unknown as { id: string }[];
  if (rows.length > 0) {
    const ids = pgBigintArray(rows.map((r) => r.id));
    await tx.execute(sql`delete from world_boss_party_members where party_id = any(${ids}::bigint[])`);
    await tx.execute(sql`delete from world_boss_join_requests where party_id = any(${ids}::bigint[])`);
    await tx.execute(sql`delete from world_boss_invites where party_id = any(${ids}::bigint[])`);
  }
  if (serverId === null) {
    // 계정 탈퇴 — 남의 모집 중 원정대에 대원으로 있던 행(정원 차지·'알 수 없음')과 나에게/내가 보낸 대기 중 초대를 지운다(10-11 3차 감사). 출발한 기록은 보존.
    await tx.execute(sql`
      delete from world_boss_party_members m using world_boss_parties p
       where p.id = m.party_id and m.user_id = ${userId}::uuid and p.status = 'recruiting'`);
    await tx.execute(sql`delete from world_boss_invites where (user_id = ${userId}::uuid or from_user_id = ${userId}::uuid) and status = 'pending'`);
  }
}

/**
 * 초대(docs/WORLD-BOSS.md §2, 10-11 사용자 2안) — 원정대장이 친구·같은 길드원을 골라 초대하고, 상대가 수락하면 신청·수락 없이 바로 참가한다.
 * 초대 가능 = 같은 서버에 캐릭터가 있는 친구(friend_links accepted) 또는 같은 길드원. 보스 하나에 1번·10명 상한은 보낼 때와 수락할 때 모두 검사한다.
 * 거절한 사람은 다시 초대할 수 있다(같은 줄을 pending으로 되돌림). 대기 중 초대는 정원에 세지 않는다.
 */
async function isInvitable(tx: Tx, leaderUserId: string, serverId: number, userId: string): Promise<boolean> {
  const rows = (await tx.execute(sql`
    select 1 as x from friend_links
     where server_id = ${serverId} and status = 'accepted'
       and ((requester_id = ${leaderUserId}::uuid and addressee_id = ${userId}::uuid) or (requester_id = ${userId}::uuid and addressee_id = ${leaderUserId}::uuid))
    union all
    select 1 from guild_members a join guild_members b on b.guild_id = a.guild_id and b.server_id = a.server_id
     where a.server_id = ${serverId} and a.user_id = ${leaderUserId}::uuid and b.user_id = ${userId}::uuid
    limit 1`)) as unknown as unknown[];
  return rows.length > 0;
}

export async function inviteToParty(input: { leaderUserId: string; serverId: number; partyId: string; userId: string }): Promise<void> {
  if (input.userId === input.leaderUserId) throw new WorldBossError('NOT_INVITABLE');
  const party = await db.transaction(async (tx) => {
    const { party } = await lockBossThenParty(tx, input.partyId);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    if (party.leader !== input.leaderUserId) throw new WorldBossError('NOT_LEADER');
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    // 정원은 대원 + 대기 중 초대로 센다(10-11 3차: 남은 자리보다 많이 초대하면 패널에 안 보이는 초대가 생기고 수락 순서대로 PARTY_FULL).
    const [pend] = (await tx.execute(sql`select count(*)::int as n from world_boss_invites where party_id = ${party.id}::bigint and status = 'pending'`)) as unknown as { n: number }[];
    if ((await memberCount(tx, party.id)) + Number(pend?.n ?? 0) >= WORLD_BOSS_PARTY_MAX) throw new WorldBossError('PARTY_FULL');
    if (!(await hasCharacter(tx, input.userId, input.serverId))) throw new WorldBossError('NO_CHARACTER');
    if (!(await isInvitable(tx, input.leaderUserId, input.serverId, input.userId))) throw new WorldBossError('NOT_INVITABLE');
    const p = await participation(tx, party.boss_id, input.userId);
    if (p === 'fought') throw new WorldBossError('ALREADY_FOUGHT');
    if (p === 'recruiting') throw new WorldBossError('ALREADY_IN_PARTY');
    const ins = (await tx.execute(sql`
      insert into world_boss_invites (party_id, user_id, from_user_id)
      values (${party.id}::bigint, ${input.userId}::uuid, ${input.leaderUserId}::uuid)
      on conflict (party_id, user_id) do update
        set status = 'pending', created_at = now(), decided_at = null, from_user_id = excluded.from_user_id
        where world_boss_invites.status <> 'pending'
      returning user_id`)) as unknown as unknown[];
    if (ins.length === 0) throw new WorldBossError('ALREADY_INVITED');
    return party;
  });
  pushLaterWith(input.serverId, async () => {
    const [who] = (await db.execute(sql`select nickname from characters where user_id = ${input.leaderUserId}::uuid and server_id = ${input.serverId}`)) as unknown as { nickname: string }[];
    return { to: input.userId, from: input.leaderUserId, payload: {
      title: '원정대 초대',
      body: who?.nickname ? `${who.nickname} 원정대장이 초대했어요. 바로 참가할 수 있어요.` : '원정대장이 초대했어요. 바로 참가할 수 있어요.',
      url: `/world-boss/${party.boss_id}`,
      tag: `world-boss-invite-${party.id}`,
      category: 'world_boss',
    } };
  }, `inv:${party.id}:${input.userId}`);
}

/** 초대 취소 — 대장이, 대기 중인 것만. */
export async function cancelInvite(input: { leaderUserId: string; serverId: number; partyId: string; userId: string }): Promise<void> {
  await db.execute(sql`
    delete from world_boss_invites i using world_boss_parties p
     where p.id = i.party_id and i.party_id = ${input.partyId}::bigint and i.user_id = ${input.userId}::uuid and i.status = 'pending'
       and p.leader_user_id = ${input.leaderUserId}::uuid and p.server_id = ${input.serverId}`);
}

/** 초대 응답 — 수락하면 바로 참가(수락 검사는 decideJoin과 같다), 거절은 줄만 닫는다. 수락하면 대장에게 푸시. */
export async function respondInvite(input: { userId: string; serverId: number; partyId: string; accept: boolean }): Promise<void> {
  const done = await db.transaction(async (tx) => {
    const { party } = await lockBossThenParty(tx, input.partyId, input.accept ? 'update' : 'share', input.accept);
    if (party.server_id !== input.serverId) throw new WorldBossError('NOT_FOUND');
    const [inv] = (await tx.execute(sql`
      select status from world_boss_invites where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid for update`)) as unknown as { status: string }[];
    if (!inv || inv.status !== 'pending') throw new WorldBossError('NO_INVITE');
    if (!input.accept) {
      await tx.execute(sql`update world_boss_invites set status = 'declined', decided_at = now() where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
      return null;
    }
    if (party.status !== 'recruiting') throw new WorldBossError('PARTY_NOT_RECRUITING');
    if ((await memberCount(tx, party.id)) >= WORLD_BOSS_PARTY_MAX) throw new WorldBossError('PARTY_FULL');
    const ins = (await tx.execute(sql`
      insert into world_boss_party_members (party_id, boss_id, user_id, server_id)
      values (${party.id}::bigint, ${party.boss_id}::bigint, ${input.userId}::uuid, ${party.server_id})
      on conflict (boss_id, user_id) do nothing returning user_id`)) as unknown as unknown[];
    if (ins.length === 0) throw new WorldBossError('ALREADY_IN_PARTY'); // 롤백되므로 초대 행은 pending 그대로
    await tx.execute(sql`update world_boss_invites set status = 'accepted', decided_at = now() where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
    // 같은 보스의 다른 신청·대기 초대는 지운다 — 이미 들어갔으니 다른 대장 화면에 남아 있으면 안 된다. 이 원정대에 걸어 둔 내 신청도.
    await clearOtherAsks(tx, party.boss_id, input.userId, party.id);
    await tx.execute(sql`delete from world_boss_join_requests where party_id = ${party.id}::bigint and user_id = ${input.userId}::uuid`);
    return { leader: party.leader, bossId: party.boss_id };
  });
  if (done) {
    pushLaterWith(input.serverId, async () => {
      const [who] = (await db.execute(sql`select nickname from characters where user_id = ${input.userId}::uuid and server_id = ${input.serverId}`)) as unknown as { nickname: string }[];
      return { to: done.leader, from: input.userId, payload: {
        title: '초대 수락',
        body: who?.nickname ? `${who.nickname}님이 원정대 초대를 수락했어요.` : '누군가 원정대 초대를 수락했어요.',
        url: `/world-boss/${done.bossId}`,
        tag: `world-boss-party-${input.partyId}`,
        category: 'world_boss',
      } };
    });
  }
}
