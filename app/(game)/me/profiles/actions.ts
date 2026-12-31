'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { headers } from 'next/headers';
import { and, count, desc, eq, ne, sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { actionBlock } from '@/lib/game/action-gate';
import { gateMessage } from '@/lib/game/action-result';
import { activateProfile } from '@/lib/game/profile/active';
import { flipProfileImage } from '@/lib/game/profile/flip';
import { requestAvatarReturn, AvatarReturnError, type AvatarReturnReason } from '@/lib/game/profile/return';
import { equipItem, EquipError } from '@/lib/game/equipment/equip';
import { grantEquipmentTitles } from '@/lib/game/titles/equipment-titles';
import { reorderUserProfiles } from '@/lib/game/profile/reorder';
import { AvatarSlotError, expandAvatarSlots } from '@/lib/game/profile/slots';
import { rateLimited } from '@/lib/ratelimit';
import { db } from '@/lib/db/client';
import { characters } from '@/lib/db/schema/server';
import { getActiveServerId } from '@/lib/game/servers';
import { userProfiles } from '@/lib/db/schema/avatar';

/**
 * PROFILE §8.2 — 프로필 선택화면 액션. 모두 본인 소유 프로필만 대상.
 * 아바타는 정면(south) 고정 — 방향 회전 없음(대표 선택/삭제만).
 */
type ActionState = { status: 'ok' } | { status: 'error'; message: string };

/** 본인 소유 프로필인지 확인 — 아니면 null. serverId 지정 시 그 서버 자산인지도 검증. */
async function ownedProfileId(
  userId: string,
  profileId: string,
  serverId?: number,
): Promise<string | null> {
  const [row] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.id, profileId),
        eq(userProfiles.userId, userId),
        serverId != null ? eq(userProfiles.serverId, serverId) : undefined,
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/** 이 프로필을 대표(active) 프로필로 설정. */
export async function setActiveProfile(profileId: string): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.' };
  if (await rateLimited(userId, 'profileEdit'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', message: gateMessage(__b) };

  // 아바타는 서버별 자산(생성비도 그 서버 지갑에서 차감) — 다른 서버 아바타를 활성 서버 캐릭터 대표로 다는 교차 설정 차단.
  // 규칙(유지 시작 리셋·도전 과제 마킹)은 lib/game/profile/active.ts — 월드보스 추천 장착(장비+아바타 한 번에)과 같은 함수(10-12).
  const serverId = await getActiveServerId();
  if (!(await activateProfile(userId, serverId, profileId)))
    return { status: 'error', message: '아바타를 찾을 수 없습니다.' };

  revalidatePath('/me');
  revalidatePath('/me/profiles');
  return { status: 'ok' };
}

/** 아바타 좌우 반전(본인) — 반전 PNG 저장·URL 교체(flip.ts). 재탭은 원본으로 복귀. */
export async function flipProfile(
  profileId: string,
): Promise<{ status: 'ok'; south: string } | { status: 'error'; message: string }> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.' };
  if (await rateLimited(userId, 'profileEdit'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', message: gateMessage(__b) };
  const serverId = await getActiveServerId();
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? 'ganghwa.app'}`;
  const r = await flipProfileImage(userId, profileId, serverId, origin);
  if (r === 'NOT_FOUND') return { status: 'error', message: '아바타를 찾을 수 없습니다.' };
  if (r === 'FAILED') return { status: 'error', message: '반전에 실패했습니다. 잠시 후 다시 시도해 주세요.' };
  revalidatePath('/me');
  revalidatePath('/me/profiles');
  // 새 URL을 돌려준다 — 클라가 프리로드·디코드한 뒤 CSS 반전을 풀어 옛 비트맵이 반전 없이 비치는 구간을 없앤다.
  return { status: 'ok', south: r.south };
}

/** 프로필 삭제(본인). 대표였으면 대표 해제. (hidden 처리는 운영자 전용, 여긴 hard delete) */
/**
 * 아바타 반환(2026-09-01) — 삭제 버튼을 대체. 신청 즉시 회수(삭제)되고, 운영자 판단 후
 * 다이아가 우편으로 지급된다(전액=실지불/절반). 로직은 lib/game/profile/return.ts.
 */
export async function returnProfile(profileId: string, reason = 'etc'): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.' };
  if (await rateLimited(userId, 'profileEdit'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', message: gateMessage(__b) };

  const serverId = await getActiveServerId();
  const safeReason: AvatarReturnReason = ['equipment_mismatch', 'quality', 'etc'].includes(reason)
    ? (reason as AvatarReturnReason)
    : 'etc';
  try {
    await requestAvatarReturn({ userId, serverId, profileId, reason: safeReason });
  } catch (e) {
    if (e instanceof AvatarReturnError) {
      const msg: Record<typeof e.code, string> = {
        NOT_FOUND: '아바타를 찾을 수 없습니다.',
        DEFAULT_AVATAR: '기본 아바타는 반환할 수 없습니다.',
        REPORTED: '신고 처리 중인 아바타는 반환할 수 없습니다.',
        LAST_ONE: '아바타는 최소 1개 이상 보유해야 합니다.',
      };
      return { status: 'error', message: msg[e.code] };
    }
    throw e;
  }
  revalidatePath('/me');
  revalidatePath('/me/profiles');
  return { status: 'ok' };
}

export async function deleteProfile(profileId: string): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.' };
  if (await rateLimited(userId, 'profileEdit'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', message: gateMessage(__b) };
  if (!(await ownedProfileId(userId, profileId)))
    return { status: 'error', message: '아바타를 찾을 수 없습니다.' };

  // 신고 누적 아바타는 본인 삭제 불가(전수 감사 2026-08-21) — profile_reports가 이 행에
  // CASCADE로 매달려 있어, 삭제가 곧 신고 증거 인멸 + 어드민 신고 큐 이탈이었다.
  // 신고 처리(운영)가 끝나면 report_count가 0으로 리셋되어 다시 삭제할 수 있다.
  const [reported] = (await db.execute(sql`
    select 1 from user_profiles where id = ${profileId}::uuid and report_count > 0 limit 1
  `)) as unknown as unknown[];
  if (reported) return { status: 'error', message: '신고 처리 중인 아바타는 삭제할 수 없습니다.' };

  // 최소 1개 보유(같은 서버 내) — 마지막 프로필은 삭제 불가.
  const [target] = await db
    .select({ serverId: userProfiles.serverId, options: userProfiles.options })
    .from(userProfiles)
    .where(and(eq(userProfiles.id, profileId), eq(userProfiles.userId, userId)))
    .limit(1);
  // 지금 서버의 아바타만(11-16 검수 C7) — 다른 서버(닫힌 서버 포함, 자산 동결) 아바타를 id로 지우지 않게.
  if (!target || target.serverId !== (await getActiveServerId())) return { status: 'error', message: '아바타를 찾을 수 없습니다.' };
  // 기본 아바타(대장장이)는 삭제 불가 — 신고 처리 시 폴백으로 보존.
  if ((target.options as { isDefault?: boolean } | null)?.isDefault === true) {
    return { status: 'error', message: '기본 아바타는 삭제할 수 없습니다.' };
  }
  const [c] = await db
    .select({ n: count() })
    .from(userProfiles)
    .where(and(eq(userProfiles.userId, userId), eq(userProfiles.serverId, target.serverId)));
  if ((c?.n ?? 0) <= 1)
    return { status: 'error', message: '아바타는 최소 1개 이상 보유해야 합니다.' };

  await db.transaction(async (tx) => {
    // 활성 프로필을 지웠으면 같은 서버 남은 프로필(최신)로 자동 승계(감사 P5) — null 방치 시
    // 아바타 없음 상태가 됨. ⚠️ characters.active_profile_id FK가 on delete set null이라, 삭제를
    // 먼저 하면 활성이 자동 null로 풀려 승계 조건(activeProfileId=profileId)이 0행이 됨 → 반드시
    // 삭제 前 재할당. 삭제 대상은 ne로 제외(최소 1개 강제라 승계 대상 보통 존재, 마지막 1개면 null 폴백).
    const [next] = await tx
      .select({ id: userProfiles.id })
      .from(userProfiles)
      .where(
        and(
          eq(userProfiles.userId, userId),
          eq(userProfiles.serverId, target.serverId),
          ne(userProfiles.id, profileId),
        ),
      )
      .orderBy(desc(userProfiles.createdAt))
      .limit(1);
    await tx
      .update(characters)
      .set({ activeProfileId: next?.id ?? null, activeProfileSince: sql`now()` })
      .where(and(eq(characters.userId, userId), eq(characters.activeProfileId, profileId)));
    await tx
      .delete(userProfiles)
      .where(and(eq(userProfiles.id, profileId), eq(userProfiles.userId, userId)));
  });

  revalidatePath('/me');
  revalidatePath('/me/profiles');
  return { status: 'ok' };
}

/**
 * 아바타 생성 장비 장착(2026-09-14, 소규모 업데이트 6) — 아바타 관리 화면의 장비 칩·'이 세트 장착'.
 * 인벤토리 장착과 같은 equipItem(외형 전용, 강화·랭킹 무관)을 최대 3개 순서대로 적용한다.
 * 한 번의 왕복으로 세트를 처리하려고 배열을 받는다. 중간 실패 시 앞서 성공한 부위는 그대로 두고
 * 실패 사유와 성공 개수를 돌려준다(클라가 refresh로 실제 상태를 맞춘다).
 */
export async function equipSnapshotItems(
  ids: string[],
): Promise<{ status: 'ok'; equipped: number } | { status: 'error'; message: string; equipped: number }> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.', equipped: 0 };
  if (await rateLimited(userId, 'inventory'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.', equipped: 0 };
  const __b = await actionBlock();
  if (__b)
    return { status: 'error', message: gateMessage(__b), equipped: 0 };

  // bigint id 문자열만, 중복 제거, 부위 수(3) 상한 — 소유 검증은 equipItem(user_id 조건)이 한다.
  const uniq = [...new Set(ids.filter((s) => typeof s === 'string' && /^\d{1,19}$/.test(s)))].slice(0, 3);
  if (uniq.length === 0) return { status: 'error', message: '장착할 장비가 없습니다.', equipped: 0 };

  const MSG: Record<EquipError['code'], string> = {
    NOT_FOUND: '장비를 찾을 수 없습니다.',
    SLOT_TAKEN: '같은 부위를 방금 다른 곳에서 장착했어요. 다시 시도해 주세요.',
    SERVER_CLOSED: '운영을 종료한 서버의 장비예요.',
  };
  // 지금 서버 장비만(11-16 검수 L2) — 다른 서버의 내 장비 id를 보내도 그 서버 장착이 바뀌지 않게.
  const serverId = await getActiveServerId();
  let equipped = 0;
  let equippedSid: number | null = null;
  let failure: string | null = null;
  for (const id of uniq) {
    try {
      equippedSid = await equipItem(userId, BigInt(id), serverId);
      equipped += 1;
    } catch (e) {
      failure = e instanceof EquipError ? MSG[e.code] : '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.';
      if (!(e instanceof EquipError)) console.error('[profiles.equip]', e);
      break;
    }
  }
  if (equipped > 0) {
    // 장비 칭호 즉시 확인(2026-11-06) — 인벤토리 장착과 같다(응답 뒤, 알림 없음).
    if (equippedSid != null) { const sid = equippedSid; after(() => grantEquipmentTitles(userId, sid)); }
    // 장착 표시가 있는 화면 전부 — 인벤토리 액션의 revalidate와 같은 목록 + 이 화면·프로필 허브.
    revalidatePath('/');
    revalidatePath('/inventory');
    revalidatePath('/enhance');
    revalidatePath('/me');
    revalidatePath('/me/profiles');
  }
  if (failure) return { status: 'error', message: failure, equipped };
  return { status: 'ok', equipped };
}

/**
 * 아바타 관리 화면 순서 저장(2026-09-15, 0200) — 화면이 보여 주던 전체 id 배열을 한 번에 받는다(완료 시 1회).
 * 검증·갱신은 reorderUserProfiles. 다른 탭에서 방금 만든 아바타처럼 배열에 없는 것은 맨 앞(0)으로.
 */
export async function reorderProfiles(ids: string[]): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', message: '로그인이 필요합니다.' };
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string'))
    return { status: 'error', message: '잘못된 요청입니다.' };
  if (await rateLimited(userId, 'profileEdit'))
    return { status: 'error', message: '잠시 후 다시 시도해 주세요.' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', message: gateMessage(__b) };

  const serverId = await getActiveServerId();
  const r = await db.transaction((tx) => reorderUserProfiles(tx, userId, serverId, ids));
  if (r === 'INVALID') return { status: 'error', message: '잘못된 요청입니다.' };
  if (r === 'NOT_OWNED') return { status: 'error', message: '아바타 목록이 바뀌었어요. 다시 열어 주세요.' };

  revalidatePath('/me/profiles');
  return { status: 'ok' };
}

/** 아바타 보관함 늘리기(2026-10-06) — 10칸씩, 200칸 미만 💎1,000 · 200칸부터 💎1,500 · 300칸부터 💎2,000 · 400칸부터 💎2,500 · 500칸부터 💎3,000, 최대 600칸, 서버별. */
export async function expandAvatarSlotsAction(key: string, expectedCost?: number): Promise<
  { status: 'ok'; limit: number; diamondBalance: string } | { status: 'error'; code: string }
> {
  const userId = await getSessionUserId();
  if (!userId) return { status: 'error', code: 'UNAUTHENTICATED' };
  if (await rateLimited(userId, 'profileEdit')) return { status: 'error', code: 'RATE_LIMITED' };
  const __b = await actionBlock();
  if (__b) return { status: 'error', code: __b };
  try {
    if (expectedCost !== undefined && !Number.isSafeInteger(expectedCost)) return { status: 'error', code: 'BAD_REQUEST' };
    const r = await expandAvatarSlots(userId, await getActiveServerId(), key, expectedCost);
    revalidatePath('/me/profiles');
    revalidatePath('/me');
    return { status: 'ok', limit: r.limit, diamondBalance: r.diamondBalance };
  } catch (e) {
    if (e instanceof AvatarSlotError) return { status: 'error', code: e.code };
    console.error('[profile.expandSlots]', e);
    return { status: 'error', code: 'UNKNOWN' };
  }
}
