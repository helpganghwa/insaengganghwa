'use server';

/**
 * 월드보스 원정대 서버 액션(docs/WORLD-BOSS.md §2) — 만들기·신청·신청 취소·수락/거절·나가기·출발.
 * 판정은 전부 lib/game/world-boss/party.ts(트랜잭션). 여기서는 인증·레이트리밋·점검 게이트·문구만.
 */
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';

import { getSessionUserId } from '@/lib/auth/session';
import { makeErr } from '@/lib/game/action-result';
import { actionBlock } from '@/lib/game/action-gate';
import { getActiveServerId } from '@/lib/game/servers';
import { rateLimited } from '@/lib/ratelimit';
import { WorldBossError, type WorldBossErrorCode } from '@/lib/game/world-boss/errors';
import { cancelInvite, cancelJoinRequest, createParty, decideJoin, departParty, inviteToParty, kickMember, leaveParty, requestJoin, respondInvite } from '@/lib/game/world-boss/party';
import { getWorldBossBattle, getWorldBossDepartedMore, getWorldBossInvitable, getWorldBossStatus } from '@/lib/game/world-boss/queries';
import { bestLoadoutOf, knownWeakOf, soloLoadoutForAvatar } from '@/lib/game/world-boss/loadout';
import { setSortieAvatar } from '@/lib/game/world-boss/sortie';
import { runSolo } from '@/lib/game/world-boss/solo-server';
import { guildStep } from '@/lib/game/world-boss/guild-server';
import { worldBossIsGuild } from '@/lib/game/world-boss/bosses';
import { GUILD_REC_BONUS, guildRecOf, isGuildPart } from '@/lib/game/world-boss/guild';
import { getSoloReplay } from '@/lib/game/world-boss/solo-queries';
import { WORLD_BOSS_PARTY_MAX, parseWorldBossTraits, worldBossWeakBonus } from '@/lib/game/guild/balance';
import { EquipError, equipItems } from '@/lib/game/equipment/equip';
import { grantEquipmentTitles } from '@/lib/game/titles/equipment-titles';
import { db } from '@/lib/db/client';
import { sql } from 'drizzle-orm';

const MSG = {
  NOT_FOUND: '원정대를 찾을 수 없어요.',
  BOSS_NOT_FOUND: '보스를 찾을 수 없어요.',
  BOSS_NOT_ACTIVE: '원정이 이미 종료됐어요.',
  NOT_OWNER_GUILD: '원정대는 이 구역을 가진 길드원만 만들 수 있어요.',
  NO_CHARACTER: '이 서버에 캐릭터가 없어요.',
  ALREADY_IN_PARTY: '이미 이 보스의 원정대에 들어가 있어요.',
  ALREADY_FOUGHT: '이 보스와는 이미 싸웠어요. 보스 하나에 1번만 참가할 수 있어요.',
  ALREADY_REQUESTED: '이미 이 원정대에 신청했어요.',
  KICKED: '내보내진 원정대에는 다시 신청할 수 없어요.',
  NO_REQUEST: '신청이 이미 처리됐어요.',
  PARTY_NOT_RECRUITING: '이미 출발했거나 해산된 원정대예요.',
  PARTY_FULL: `원정대가 가득 찼어요(최대 ${WORLD_BOSS_PARTY_MAX}명).`,
  PROFANITY: '소개글에 쓸 수 없는 말이 있어요.',
  SLOT_TAKEN: '다른 곳에서 장착이 바뀌었어요. 다시 시도해 주세요.',
  NOT_LEADER: '원정대장만 할 수 있어요.',
  NOT_MEMBER: '원정대원이 아니에요.',
  ALREADY_INVITED: '이미 초대했어요. 상대의 응답을 기다려요.',
  NO_INVITE: '초대가 이미 처리됐어요.',
  NOT_INVITABLE: '친구나 같은 길드원만 초대할 수 있어요.',
  NOT_SOLO: '혼자 도전하는 보스가 아니에요.',
  NOT_RESIDENT: '보스가 나타난 구역에 거주해야 도전할 수 있어요.',
  NO_RUNS: '오늘 도전을 모두 사용했어요.',
  NO_POWER: '요구 장비를 하나 이상 장착해야 도전할 수 있어요.',
  BAD_REQUEST: '잘못된 요청이에요.',
  NOT_GUILD_BOSS: '길드끼리 겨루는 보스가 아니에요.',
  NO_GUILD: '길드에 가입해야 공격할 수 있어요.',
  NO_EQUIPMENT: '장비를 하나 이상 장착해야 공격할 수 있어요.',
  // 카르나스는 날짜가 아니라 보스마다 2번 — '오늘'이라고 쓰면 내일 다시 생기는 줄 안다(12-05 검수).
  NO_ATTACKS: '이 보스의 공격 기회를 모두 썼어요.',
  UNAUTHENTICATED: '로그인이 필요해요.',
  RATE_LIMITED: '요청이 너무 빨라요. 잠시 후 다시 시도해 주세요.',
  MAINTENANCE: '서버 점검 중이에요. 잠시 후 다시 시도해 주세요.',
  BANNED: '이용이 제한된 계정이에요.',
  ALREADY_EQUIPPED: '이미 가장 좋은 조합으로 장착하고 있어요.',
  AVATAR_GONE: '추천한 아바타가 그사이 사라졌어요. 다시 시도해 주세요.',
  UNKNOWN: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
} satisfies Record<WorldBossErrorCode, string> & Record<string, string>; // 코드가 빠지면 컴파일러가 잡는다(10-11 재검사)
const err = makeErr(MSG);

async function gate(): Promise<{ u: string; sid: number } | ReturnType<typeof err>> {
  const u = await getSessionUserId();
  if (!u) return err('UNAUTHENTICATED');
  if (await rateLimited(u, 'worldBoss')) return err('RATE_LIMITED');
  const b = await actionBlock();
  if (b) return err(b);
  return { u, sid: await getActiveServerId() };
}
// 입력 모양 검사 — 잘못된 id는 DB 캐스트 오류(로그 소음)가 아니라 '찾을 수 없어요'로 끝낸다(10-11 감사).
const isId = (v: unknown): v is string => typeof v === 'string' && /^\d{1,18}$/.test(v);
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function rev(bossId: string) {
  revalidatePath(`/world-boss/${bossId}`);
  revalidatePath('/guild/map');
}
function fail(e: unknown, where: string) {
  if (e instanceof WorldBossError) return err(e.code);
  console.error(`[world-boss.${where}]`, e);
  return err('UNKNOWN');
}

export async function createPartyAction(bossId: string, intro?: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  try {
    const r = await createParty({ userId: g.u, serverId: g.sid, bossId, intro: typeof intro === 'string' ? intro : undefined });
    rev(bossId);
    return { status: 'success' as const, partyId: r.partyId };
  } catch (e) {
    return fail(e, 'create');
  }
}

export async function requestJoinAction(bossId: string, partyId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId)) return err('NOT_FOUND');
  try {
    await requestJoin({ userId: g.u, serverId: g.sid, partyId });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'request');
  }
}

export async function cancelRequestAction(bossId: string, partyId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId)) return err('NOT_FOUND');
  try {
    await cancelJoinRequest({ userId: g.u, partyId });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'cancel');
  }
}

export async function decideJoinAction(bossId: string, partyId: string, userId: string, accept: boolean) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId) || !isUuid(userId) || typeof accept !== 'boolean') return err('NOT_FOUND');
  try {
    await decideJoin({ leaderUserId: g.u, serverId: g.sid, partyId, userId, accept });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'decide');
  }
}

/** 대원 내보내기 — 대장만, 출발 전(10-11 사용자 결정 ⑨). */
export async function kickMemberAction(bossId: string, partyId: string, userId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId) || !isUuid(userId)) return err('NOT_FOUND');
  try {
    await kickMember({ leaderUserId: g.u, serverId: g.sid, partyId, userId });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'kick');
  }
}

export async function leavePartyAction(bossId: string, partyId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId)) return err('NOT_FOUND');
  try {
    const r = await leaveParty({ userId: g.u, serverId: g.sid, partyId });
    rev(bossId);
    return { status: 'success' as const, disbanded: r.disbanded };
  } catch (e) {
    return fail(e, 'leave');
  }
}

/** 출발 — departKey는 클라가 출발 버튼을 처음 누를 때 만든 uuid(재전송 = 같은 결과). */
export async function departPartyAction(bossId: string, partyId: string, departKey: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId) || typeof departKey !== 'string') return err('NOT_FOUND');
  try {
    const r = await departParty({ leaderUserId: g.u, serverId: g.sid, partyId, departKey });
    rev(bossId);
    // 기록(finale)의 명단 UUID는 내리지 않는다(10-11 사용자 결정 ②) — 다시 보기와 같은 재생 데이터(순번·얼굴·문양)를 서버가 만든다.
    const { finale: _finale, ...rest } = r;
    const battle = r.finale ? await getWorldBossBattle(partyId, g.sid, g.u) : null;
    return { status: 'success' as const, result: { ...rest, battle } };
  } catch (e) {
    return fail(e, 'depart');
  }
}

/** 종료 시각 타이머용 상태 1쿼리(10-11 3차) — 화면은 상태가 바뀌었을 때만 전체를 다시 읽는다. */
export async function bossStatusAction(bossId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('NOT_FOUND');
  const s = await getWorldBossStatus(bossId, g.sid).catch(() => null);
  if (!s) return err('BOSS_NOT_FOUND');
  return { status: 'success' as const, state: s.state, weak: s.weak };
}

/** 전투 다시 보기 — 저장된 전투 기록. 그 원정대원만, 같은 서버(10-11 사용자). */
export async function getBattleAction(partyId: string) {
  const g = await gate(); // 레이트리밋·점검 게이트 — 읽기 액션도 무제한 호출은 막는다(10-11 3차)
  if ('status' in g) return g;
  const u = g.u;
  if (!isId(partyId)) return err('NOT_FOUND');
  try {
    const b = await getWorldBossBattle(partyId, g.sid, u); // 그 원정대원만(10-11 사용자)
    if (!b) return err('NOT_FOUND');
    return { status: 'success' as const, battle: b };
  } catch (e) {
    return fail(e, 'battle');
  }
}

/**
 * 추천 장비 장착 — 가진 장비와 보유 아바타 전부를 후보로, 공개된 약점과 아바타 보너스까지 계산한 가장 좋은 조합(장비 3개 + 원정대 보스 출전 아바타)으로 한 번에
 * (docs/WORLD-BOSS.md §3, 무한의 탑 자동 장착과 같은 규칙, 10-12). 장착은 게임 전체에 적용되고, 아바타는 이 보스 종류의 출전 아바타만 바뀐다(대표 아바타는 그대로, #748). 판정은 서버가 다시 계산하므로 클라가 보낸 값은 없다.
 */
/** 제안 계산과 적용 사이에 그 아바타가 반환·삭제됨 — 트랜잭션을 되돌리기 위한 신호. */
class AvatarGoneError extends Error {
  constructor() { super('AVATAR_GONE'); this.name = 'AvatarGoneError'; }
}

export async function equipBestAction(bossId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  try {
    const [[b], knownRows] = await Promise.all([
      db.execute(sql`select server_id, status, traits, avatar_strict, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`) as unknown as Promise<{ server_id: number; status: string; traits: unknown; avatar_strict: boolean; alive: boolean }[]>,
      knownWeakOf(bossId),
    ]);
    if (!b || b.server_id !== g.sid) return err('BOSS_NOT_FOUND');
    if (b.status === 'scheduled') return err('BOSS_NOT_FOUND'); // 예정 보스는 없는 것처럼(운영자 소환 비노출 — 다른 액션의 lockActiveBoss와 같은 판정, 10-12)
    if (b.status !== 'active' || !b.alive) return err('BOSS_NOT_ACTIVE'); // 종료 판정은 DB 시계(정산과 같은 시계)
    const known = new Set(knownRows.map((w) => w.code));
    // 약점 보너스는 보스 특성(치명 약점)에 따라 다르다 — 제안 계산도 같은 값으로.
    const best = await bestLoadoutOf(g.sid, g.u, known, !b.avatar_strict, worldBossWeakBonus(parseWorldBossTraits(b.traits)), undefined, { kind: 'party' });
    if (!best) return err('ALREADY_EQUIPPED');
    // 장비와 출전 아바타(#748, 대표 아바타는 그대로)를 **한 트랜잭션**으로 — 출발 전투력은 출전 아바타 기준(party.ts)이라 둘이 따로 커밋되면 출발과 겹칠 때
    // 새 장비 + 옛 아바타로 계산될 수 있고, 제안 계산 뒤 아바타가 반환됐으면 장비만 바뀐 채 성공으로 알리게 된다(10-14 검수 M1·M2).
    const avatarId = best.avatarId;
    await equipItems(g.u, best.ueids.map((id) => BigInt(id)), g.sid, avatarId
      ? async (tx) => { if (!(await setSortieAvatar(g.u, g.sid, 'party', avatarId, tx))) throw new AvatarGoneError(); }
      : undefined);
    // 장비 칭호 즉시 확인(2026-11-06) — 인벤토리 장착과 같다(응답 뒤, 알림 없음).
    after(() => grantEquipmentTitles(g.u, g.sid));
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof AvatarGoneError) { rev(bossId); return err('AVATAR_GONE'); }
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'equipBest');
  }
}

/** 종료 목록 더 보기(10-11 사용자) — 상세에 실리지 않은 출발 원정대(피해 순). */
export async function moreDepartedAction(bossId: string, shownIds: string[]) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !Array.isArray(shownIds)) return err('BOSS_NOT_FOUND');
  try {
    const parties = await getWorldBossDepartedMore(bossId, g.sid, shownIds.filter((x) => typeof x === 'string'));
    return { status: 'success' as const, parties };
  } catch (e) {
    return fail(e, 'moreDeparted');
  }
}

/** 초대 후보 목록 — 대장이 초대 시트를 열 때(10-11 사용자 2안). */
export async function invitableAction(partyId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(partyId)) return err('NOT_FOUND');
  try {
    const people = await getWorldBossInvitable(g.sid, g.u, partyId);
    return { status: 'success' as const, people };
  } catch (e) {
    return fail(e, 'invitable');
  }
}

export async function inviteAction(bossId: string, partyId: string, userId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId) || !isUuid(userId)) return err('NOT_FOUND');
  try {
    await inviteToParty({ leaderUserId: g.u, serverId: g.sid, partyId, userId });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'invite');
  }
}

export async function cancelInviteAction(bossId: string, partyId: string, userId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId) || !isUuid(userId)) return err('NOT_FOUND');
  try {
    await cancelInvite({ leaderUserId: g.u, serverId: g.sid, partyId, userId });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'cancelInvite');
  }
}

/** 초대 응답 — 수락하면 바로 참가, 거절은 줄만 닫는다. */
export async function respondInviteAction(bossId: string, partyId: string, accept: boolean) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(partyId)) return err('NOT_FOUND');
  try {
    await respondInvite({ userId: g.u, serverId: g.sid, partyId, accept: accept === true });
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    return fail(e, 'respondInvite');
  }
}

// ── 개인 월드보스(0253) ─────────────────────────────────────────────────────

/** 도전 1판 — 서버가 10타를 한 번에 굴려 저장하고, 화면은 받은 10타를 공격 버튼으로 하나씩 보여 준다. key = 판마다 화면이 만든 uuid. */
export async function soloRunAction(bossId: string, key: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  if (!isUuid(key)) return err('BAD_REQUEST');
  try {
    const r = await runSolo(g.u, g.sid, bossId, key);
    // 순위표·페이즈는 결과 카드를 닫을 때 router.refresh로 다시 읽는다 — 여기서 revalidate하면 연출 도중 화면이 갈린다.
    return { status: 'success' as const, run: r };
  } catch (e) {
    return fail(e, 'soloRun');
  }
}

/** 다시 보기(11-16) — 내 지난 한 판을 그 판 시각 기준 값과 함께(읽기만, 아무것도 바꾸지 않는다). */
export async function soloReplayAction(bossId: string, runId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(runId)) return err('BOSS_NOT_FOUND');
  try {
    const r = await getSoloReplay(g.u, g.sid, bossId, runId);
    if (!r) return err('BOSS_NOT_FOUND');
    return { status: 'success' as const, run: r.run, ladder: r.ladder };
  } catch (e) {
    return fail(e, 'soloReplay');
  }
}

/** 도전 준비에서 요구 장비 하나 장착(탑의 착용 가능 장비 목록과 같은 방식). */
export async function soloEquipAction(bossId: string, ueid: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(ueid)) return err('BOSS_NOT_FOUND');
  try {
    await equipItems(g.u, [BigInt(ueid)], g.sid);
    after(() => grantEquipmentTitles(g.u, g.sid));
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'soloEquip');
  }
}

/** 아바타 고르기(무한의 탑처럼) — 그 아바타를 여왕 출전 아바타로 하고(대표 아바타는 그대로, #748), 그 아바타 기준 가장 센 요구 장비 조합으로 함께 맞춘다(한 트랜잭션). */
export async function soloPickAvatarAction(bossId: string, profileId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isUuid(profileId)) return err('BOSS_NOT_FOUND');
  try {
    const [b] = (await db.execute(sql`select server_id, status, pool, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`)) as unknown as {
      server_id: number; status: string; pool: { weapon: string[]; armor: string[]; accessory: string[] } | null; alive: boolean;
    }[];
    if (!b || b.server_id !== g.sid || b.status === 'scheduled') return err('BOSS_NOT_FOUND');
    if (!b.pool) return err('NOT_SOLO');
    if (b.status !== 'active' || !b.alive) return err('BOSS_NOT_ACTIVE');
    const allowed = new Set([...b.pool.weapon, ...b.pool.armor, ...b.pool.accessory]);
    const plan = await soloLoadoutForAvatar(g.sid, g.u, profileId, allowed);
    if (!plan) { rev(bossId); return err('AVATAR_GONE'); }
    await equipItems(g.u, plan.ueids.map((id) => BigInt(id)), g.sid, plan.activate
      ? async (tx) => { if (!(await setSortieAvatar(g.u, g.sid, 'solo', profileId, tx))) throw new AvatarGoneError(); }
      : undefined);
    after(() => grantEquipmentTitles(g.u, g.sid));
    revalidatePath('/me');
    revalidatePath('/me/profiles');
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof AvatarGoneError) { rev(bossId); return err('AVATAR_GONE'); }
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'soloPickAvatar');
  }
}

/** 추천 장착(탑 규칙) — 보스 요구 장비 중 가장 센 조합 + 그에 맞는 아바타. */
export async function soloEquipBestAction(bossId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  try {
    const [b] = (await db.execute(sql`select server_id, status, pool, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`)) as unknown as {
      server_id: number; status: string; pool: { weapon: string[]; armor: string[]; accessory: string[] } | null; alive: boolean;
    }[];
    if (!b || b.server_id !== g.sid || b.status === 'scheduled') return err('BOSS_NOT_FOUND');
    if (!b.pool) return err('NOT_SOLO');
    if (b.status !== 'active' || !b.alive) return err('BOSS_NOT_ACTIVE');
    const allowed = new Set([...b.pool.weapon, ...b.pool.armor, ...b.pool.accessory]);
    const best = await bestLoadoutOf(g.sid, g.u, new Set(), false, 0, { allowed }, { kind: 'solo' });
    if (!best) return err('ALREADY_EQUIPPED');
    const avatarId = best.avatarId;
    await equipItems(g.u, best.ueids.map((id) => BigInt(id)), g.sid, avatarId
      ? async (tx) => { if (!(await setSortieAvatar(g.u, g.sid, 'solo', avatarId, tx))) throw new AvatarGoneError(); }
      : undefined);
    after(() => grantEquipmentTitles(g.u, g.sid));
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof AvatarGoneError) { rev(bossId); return err('AVATAR_GONE'); }
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'soloEquipBest');
  }
}

// ── 길드 토벌 월드보스(0257) ────────────────────────────────────────────────

/**
 * 급류 공격 한 타 — action 'hit'(공격 5타 중 한 타, 첫 타가 오늘 공격의 시작) · 'more'(급류 한 번 더) · 'stop'(멈추고 확정).
 * step = 화면이 아는 지금까지의 타 수(두 번 누름·재전송이면 서버가 지금 상태만 돌려준다).
 */
export async function guildStepAction(bossId: string, input: { action: string; part: string; step: number }) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  if (!input || typeof input.action !== 'string' || typeof input.part !== 'string' || typeof input.step !== 'number') return err('BAD_REQUEST');
  try {
    const r = await guildStep(g.u, g.sid, bossId, { action: input.action, part: input.part, step: input.step });
    // 순위표는 전투를 닫을 때 router.refresh로 다시 읽는다 — 연출 도중 화면이 갈리지 않게(여왕과 같다).
    return { status: 'success' as const, ...r };
  } catch (e) {
    return fail(e, 'guildStep');
  }
}

/** 길드 보스 공격 준비 — 장착을 바꿔도 되는 보스인가(내 서버·출현 중·길드 보스). 고른 머리의 추천 장비 코드도 함께(12-04). */
async function guildPrepBoss(bossId: string, sid: number, part?: string): Promise<{ bad: WorldBossErrorCode } | { bad: null; rec: Set<string>; legacy: boolean }> {
  const [b] = (await db.execute(sql`select server_id, status, boss_code::text as code, weak, avatar_strict, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`)) as unknown as { server_id: number; status: string; code: string; weak: unknown; avatar_strict: boolean; alive: boolean }[];
  if (!b || b.server_id !== sid || b.status === 'scheduled') return { bad: 'BOSS_NOT_FOUND' };
  if (!worldBossIsGuild(b.code)) return { bad: 'NOT_GUILD_BOSS' };
  if (b.status !== 'active' || !b.alive) return { bad: 'BOSS_NOT_ACTIVE' };
  const rec = part && isGuildPart(part) ? guildRecOf(b.weak, part) : null;
  return { bad: null, rec: new Set(rec ? [...rec.weapon, ...rec.armor, ...rec.accessory] : []), legacy: !b.avatar_strict };
}

/** 길드 보스 추천 장착 — 고른 머리의 추천 장비(+100%)·아바타 보너스까지 계산한 가장 센 조합(장비 3개 + 카르나스 출전 아바타)으로 한 번에. */
export async function guildEquipBestAction(bossId: string, part: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || typeof part !== 'string' || !isGuildPart(part)) return err('BAD_REQUEST');
  try {
    const pb = await guildPrepBoss(bossId, g.sid, part);
    if (pb.bad) return err(pb.bad);
    const best = await bestLoadoutOf(g.sid, g.u, pb.rec, pb.legacy, GUILD_REC_BONUS, undefined, { kind: 'guild' });
    if (!best) return err('ALREADY_EQUIPPED');
    const avatarId = best.avatarId;
    await equipItems(g.u, best.ueids.map((id) => BigInt(id)), g.sid, avatarId
      ? async (tx) => { if (!(await setSortieAvatar(g.u, g.sid, 'guild', avatarId, tx))) throw new AvatarGoneError(); }
      : undefined);
    after(() => grantEquipmentTitles(g.u, g.sid));
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof AvatarGoneError) { rev(bossId); return err('AVATAR_GONE'); }
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'guildEquipBest');
  }
}

/**
 * 새 아바타 추천 장착(01-01, #747) — 이 장비로 아바타를 새로 만든다고 보고 가장 센 장비 3개로. 대표 아바타는 그대로(화면이 성공 뒤 아바타 만들기로 보낸다).
 * 카르나스·여왕·월드보스 공통 — 보스 종류별로 값 매기는 규칙만 다르다.
 */
async function equipFresh(g: { u: string; sid: number }, bossId: string, best: Awaited<ReturnType<typeof bestLoadoutOf>>, tag: string) {
  try {
    if (best && best.ueids.length) {
      await equipItems(g.u, best.ueids.map((id) => BigInt(id)), g.sid);
      after(() => grantEquipmentTitles(g.u, g.sid));
    }
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, tag);
  }
}

/** 카르나스 — 고른 머리 추천(+100%)까지 넣는다. */
export async function guildEquipFreshAction(bossId: string, part: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || typeof part !== 'string' || !isGuildPart(part)) return err('BAD_REQUEST');
  try {
    const pb = await guildPrepBoss(bossId, g.sid, part);
    if (pb.bad) return err(pb.bad);
    return equipFresh(g, bossId, await bestLoadoutOf(g.sid, g.u, pb.rec, pb.legacy, GUILD_REC_BONUS, undefined, { fresh: true, kind: 'guild' }), 'guildEquipFresh');
  } catch (e) {
    return fail(e, 'guildEquipFresh');
  }
}

/** 여왕(탑 규칙) — 요구 장비만, 아바타 장비 ×2. */
export async function soloEquipFreshAction(bossId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  try {
    const [b] = (await db.execute(sql`select server_id, status, pool, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`)) as unknown as {
      server_id: number; status: string; pool: { weapon: string[]; armor: string[]; accessory: string[] } | null; alive: boolean;
    }[];
    if (!b || b.server_id !== g.sid || b.status === 'scheduled') return err('BOSS_NOT_FOUND');
    if (!b.pool) return err('NOT_SOLO');
    if (b.status !== 'active' || !b.alive) return err('BOSS_NOT_ACTIVE');
    const allowed = new Set([...b.pool.weapon, ...b.pool.armor, ...b.pool.accessory]);
    return equipFresh(g, bossId, await bestLoadoutOf(g.sid, g.u, new Set(), false, 0, { allowed }, { fresh: true, kind: 'solo' }), 'soloEquipFresh');
  } catch (e) {
    return fail(e, 'soloEquipFresh');
  }
}

/** 월드보스 — 공개된 약점·보스 특성(치명 약점) 기준. */
export async function equipFreshAction(bossId: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId)) return err('BOSS_NOT_FOUND');
  try {
    const [[b], knownRows] = await Promise.all([
      db.execute(sql`select server_id, status, traits, avatar_strict, (leave_at > now()) as alive from world_bosses where id = ${bossId}::bigint`) as unknown as Promise<{ server_id: number; status: string; traits: unknown; avatar_strict: boolean; alive: boolean }[]>,
      knownWeakOf(bossId),
    ]);
    if (!b || b.server_id !== g.sid || b.status === 'scheduled') return err('BOSS_NOT_FOUND');
    if (b.status !== 'active' || !b.alive) return err('BOSS_NOT_ACTIVE');
    const known = new Set(knownRows.map((w) => w.code));
    return equipFresh(g, bossId, await bestLoadoutOf(g.sid, g.u, known, !b.avatar_strict, worldBossWeakBonus(parseWorldBossTraits(b.traits)), undefined, { fresh: true, kind: 'party' }), 'equipFresh');
  } catch (e) {
    return fail(e, 'equipFresh');
  }
}

/** 길드 보스 공격 준비에서 장비 한 칸 바꾸기(여왕 준비 화면과 같은 방식). 장착은 게임 전체에 적용된다. */
export async function guildEquipAction(bossId: string, ueid: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isId(ueid)) return err('BOSS_NOT_FOUND');
  try {
    const pb = await guildPrepBoss(bossId, g.sid);
    if (pb.bad) return err(pb.bad);
    await equipItems(g.u, [BigInt(ueid)], g.sid);
    after(() => grantEquipmentTitles(g.u, g.sid));
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'guildEquip');
  }
}

/** 길드 보스 아바타 고르기 — 그 아바타를 카르나스 출전 아바타로 하고(대표 아바타는 그대로, #748), 그 아바타 기준 가장 센 장비로 함께 맞춘다(한 트랜잭션, 여왕과 같은 흐름). */
export async function guildPickAvatarAction(bossId: string, profileId: string, part?: string) {
  const g = await gate();
  if ('status' in g) return g;
  if (!isId(bossId) || !isUuid(profileId)) return err('BOSS_NOT_FOUND');
  try {
    const pb = await guildPrepBoss(bossId, g.sid, part);
    if (pb.bad) return err(pb.bad);
    const plan = await soloLoadoutForAvatar(g.sid, g.u, profileId, null, pb.rec, pb.legacy);
    if (!plan) { rev(bossId); return err('AVATAR_GONE'); }
    await equipItems(g.u, plan.ueids.map((id) => BigInt(id)), g.sid, plan.activate
      ? async (tx) => { if (!(await setSortieAvatar(g.u, g.sid, 'guild', profileId, tx))) throw new AvatarGoneError(); }
      : undefined);
    after(() => grantEquipmentTitles(g.u, g.sid));
    revalidatePath('/me');
    revalidatePath('/me/profiles');
    rev(bossId);
    return { status: 'success' as const };
  } catch (e) {
    if (e instanceof AvatarGoneError) { rev(bossId); return err('AVATAR_GONE'); }
    if (e instanceof EquipError) return err(e.code === 'SLOT_TAKEN' ? 'SLOT_TAKEN' : 'UNKNOWN');
    return fail(e, 'guildPickAvatar');
  }
}
