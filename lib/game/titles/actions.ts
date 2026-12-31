'use server';

import { revalidatePath } from 'next/cache';

import { sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { db } from '@/lib/db/client';
import { getActiveServerId } from '@/lib/game/servers';
import { actionBlock } from '@/lib/game/action-gate';
import { rateLimited } from '@/lib/ratelimit';

import type { SupplySlot } from '@/lib/game/balance';

import { TITLE_BY_CODE } from './defs';
import { baseTitleCode, isValidTitleCode } from './variants';
import { representativeEligible } from './judge';
import { claimTitleRewards } from './rewards';

/**
 * 대표 칭호 장착/해제 — code=null이면 미장착. 색 변형 칭호는 변형 코드('pay_2000@p', variants.ts)로 받는다.
 * 자격(발견 + 조건부는 현재 활성)은 서버에서 재검증한다 — 클라 값 신뢰 금지(CLAUDE §3).
 */
export async function setRepresentativeTitleAction(
  code: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: 'UNAUTHENTICATED' };
  // 정지·점검·닫힌 서버(11-16 검수 C7).
  const blocked = await actionBlock();
  if (blocked) return { ok: false, error: blocked };

  const serverId = await getActiveServerId();
  if (code !== null) {
    if (!isValidTitleCode(code)) return { ok: false, error: 'UNKNOWN_TITLE' };
    const eligible = await representativeEligible(userId, serverId, baseTitleCode(code));
    if (!eligible) return { ok: false, error: 'NOT_ELIGIBLE' };
  }

  // 서버별 저장(2026-08-07 칭호 서버별화) — 이전엔 profiles 전역 컬럼이라 서버1 칭호가
  // 서버2 캐릭터에 표시됐다. 자격 검증(representativeEligible)도 같은 서버 원장 기준.
  const updated = (await db.execute(sql`
    update characters set representative_title_code = ${code}
    where user_id = ${userId}::uuid and server_id = ${serverId}
    returning user_id
  `)) as unknown as unknown[];
  // 0행 = 이 서버에 캐릭터 없음 — ok로 답하면 클라 낙관 반영이 영구히 남는다(감사 3-c).
  if (updated.length === 0) return { ok: false, error: 'NO_CHARACTER' };
  // 헤더(layout)·/me·유저 페이지 등 표시 지점 즉시 반영 — 저빈도 액션이라 layout 전체
  // 재검증 비용(§11.7) 허용. 없으면 다음 내비게이션까지 이전 칭호가 남는다(2026-08-05).
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** 즐겨찾기 상한 — 목록 최상단 ★ 섹션이 목록을 잡아먹지 않는 선(트랙 D 확정). */
const FAVORITE_CAP = 10;

/**
 * 칭호 즐겨찾기 토글(0169) — characters.favorite_titles(서버별) 배열에 추가/제거.
 * 발견한 칭호만 허용(미발견 즐겨찾기는 목록에 잠금 행을 상단 고정하게 됨).
 */
export async function toggleFavoriteTitleAction(
  code: string,
): Promise<{ ok: true; favorited: boolean } | { ok: false; error: string }> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: 'UNAUTHENTICATED' };
  const blocked = await actionBlock(); // 11-16 검수 C7
  if (blocked) return { ok: false, error: blocked };
  const serverId = await getActiveServerId();

  return db.transaction(async (tx) => {
    const rows = (await tx.execute(sql`
      select favorite_titles as favs,
             exists(select 1 from user_titles ut
                    where ut.user_id = ${userId}::uuid and ut.server_id = ${serverId}
                      and ut.title_code = ${code}) as discovered
      from characters where user_id = ${userId}::uuid and server_id = ${serverId}
      for update of characters
    `)) as unknown as { favs: string[]; discovered: boolean }[];
    const row = rows[0];
    if (!row) return { ok: false as const, error: 'NO_CHARACTER' };
    const favs = Array.isArray(row.favs) ? row.favs : [];
    const has = favs.includes(code);
    // 제거는 defs 존재와 무관하게 허용 — 칭호 회수 등으로 코드가 defs에서 사라져도 유령
    // 슬롯이 상한을 영구 잠식하지 않게(적대 검수 1). 추가만 실재+발견을 요구한다.
    if (!has) {
      if (!TITLE_BY_CODE.has(code)) return { ok: false as const, error: 'UNKNOWN_TITLE' };
      if (!row.discovered) return { ok: false as const, error: 'NOT_DISCOVERED' };
      // 상한은 **유효 코드만** 센다 — 회수된 칭호의 유령 코드가 슬롯을 점유하면 UI에 행이
      // 없어 해제 수단도 없이 상한이 잠긴다(통합 검수 3). 유령은 아래 정리 필터가 지운다.
      if (favs.filter((c) => TITLE_BY_CODE.has(c)).length >= FAVORITE_CAP)
        return { ok: false as const, error: 'FAVORITES_FULL' };
    }
    // 쓰는 김에 유령 코드 자가 정리 — 어떤 토글이든 한 번 지나가면 stale이 사라진다.
    // (추가되는 code는 위에서 실재 검증됨 — 이 필터가 삼키지 않는다.)
    const next = (has ? favs.filter((c) => c !== code) : [...favs, code]).filter((c) =>
      TITLE_BY_CODE.has(c),
    );
    await tx.execute(sql`
      update characters set favorite_titles = ${JSON.stringify(next)}::jsonb
      where user_id = ${userId}::uuid and server_id = ${serverId}
    `);
    return { ok: true as const, favorited: !has };
  });
}

/**
 * 칭호 발견 보상 수령(0191) — 칭호 화면 [모두 받기]. 미수령 발견 보상 전부 + 도달한 달성 상자를
 * 한 트랜잭션으로 지갑에. 멱등이라 연타·재호출은 0으로 돌아온다.
 */
export async function claimTitleRewardsAction(): Promise<
  | { ok: true; titles: number; diamond: number; boxes: Record<SupplySlot, number>; milestones: number[] }
  | { ok: false; error: string }
> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, error: 'UNAUTHENTICATED' };
  // 💎·상자를 실제로 지급하는 경제 액션인데 정지·점검 게이트도 레이트리밋도 없었다(2026-09-12 검수).
  // 지급 자체는 멱등이라 이중 지급은 없었지만, 정지 계정이 화면 없이 미수령 보상을 전부 수령할 수 있었다.
  if (await rateLimited(userId, 'challenge')) return { ok: false, error: 'RATE_LIMITED' };
  const blocked = await actionBlock();
  if (blocked) return { ok: false, error: blocked };
  const serverId = await getActiveServerId();
  try {
    const r = await claimTitleRewards(userId, serverId);
    // /me 배지(미수령 💎)·칭호 화면 갱신. 헤더 다이아는 액션 응답의 layout 재렌더가 실어 온다(§11.7).
    revalidatePath('/me');
    revalidatePath('/me/titles');
    return { ok: true, ...r };
  } catch (e) {
    console.error('[titles.claimRewards]', e);
    return { ok: false, error: 'UNKNOWN' };
  }
}
