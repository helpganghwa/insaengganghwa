'use server';

import { revalidatePath } from 'next/cache';

import { getSessionUserId } from '@/lib/auth/session';
import { actionBlock } from '@/lib/game/action-gate';
import { makeErr, type ActionResult } from '@/lib/game/action-result';
import { ORNAMENT_EXCHANGE, type OrnamentExchangeKind } from '@/lib/game/christmas/config';
import { claimOrnamentStep, exchangeOrnament, exchangeOrnamentForItem, type OrnamentItemState } from '@/lib/game/christmas/ornament';
import { getActiveServerId } from '@/lib/game/servers';
import { rateLimited } from '@/lib/ratelimit';

const MSG: Record<string, string> = {
  AUTH: '로그인이 필요해요.',
  BLOCKED: '지금은 이용할 수 없어요.',
  RATE: '잠시 후 다시 시도해 주세요.',
  CLOSED: '이벤트 기간이 끝났어요.',
  UNKNOWN_STEP: '없는 단계예요.',
  NOT_REACHED: '아직 도달하지 않은 단계예요.',
  ALREADY: '이미 받은 보상이에요.',
  BAD_COUNT: '개수를 다시 확인해 주세요.',
  INSUFFICIENT: '사용 가능한 장식볼이 모자라요.',
  BAD_ITEM: '교환할 수 없는 장비예요.',
  CAP: '내 최고 초월 단계까지만 교환할 수 있어요.',
};
const err = makeErr(MSG);

/** 도달 보상 수령 — 서버 권위 재검증 + 멱등(PK). */
export async function claimOrnamentStepAction(
  step: number,
): Promise<ActionResult<{ step: number; diamond: number; boxes: number }>> {
  const userId = await getSessionUserId();
  if (!userId) return err('AUTH');
  const blocked = await actionBlock(); // 관문 코드 그대로 — 닫힌 서버·점검·정지 문구가 갈린다(11-16 검수 C6)
  if (blocked) return err(blocked);
  if (await rateLimited(userId, 'christmas')) return err('RATE');
  const serverId = await getActiveServerId();
  const r = await claimOrnamentStep(userId, serverId, Math.floor(Number(step)));
  if (!r.ok) return err(r.reason);
  revalidatePath('/event/christmas');
  revalidatePath('/');
  return { status: 'success', step: r.step, diamond: r.diamond, boxes: r.boxes };
}

/** 교환 — 사용 가능 장식볼 재검증은 서버에서. */
export async function exchangeOrnamentAction(
  kind: OrnamentExchangeKind,
  count: number,
): Promise<ActionResult<{ cost: number; diamond: number; boxes: number; available: number }>> {
  const userId = await getSessionUserId();
  if (!userId) return err('AUTH');
  const blocked = await actionBlock(); // 관문 코드 그대로 — 닫힌 서버·점검·정지 문구가 갈린다(11-16 검수 C6)
  if (blocked) return err(blocked);
  if (await rateLimited(userId, 'christmas')) return err('RATE');
  if (!(Object.hasOwn(ORNAMENT_EXCHANGE, kind))) return err('BAD_COUNT');
  const serverId = await getActiveServerId();
  const r = await exchangeOrnament(userId, serverId, kind, Math.floor(Number(count)));
  if (!r.ok) return err(r.reason);
  revalidatePath('/event/christmas');
  revalidatePath('/');
  return { status: 'success', cost: r.cost, diamond: r.diamond, boxes: r.boxes, available: r.available };
}

/** 장비 교환(2026-10-27) — 크리스마스 6종을 장식볼 100개에 1개씩. 상한(내 최고 초월 단계)·사용 가능 장식볼은 서버에서 재검증. */
export async function exchangeOrnamentItemAction(
  code: string,
  count: number,
): Promise<ActionResult<{ cost: number; available: number; item: OrnamentItemState; maxTranscend: number; transcended: number; acquired: boolean }>> {
  const userId = await getSessionUserId();
  if (!userId) return err('AUTH');
  const blocked = await actionBlock(); // 관문 코드 그대로 — 닫힌 서버·점검·정지 문구가 갈린다(11-16 검수 C6)
  if (blocked) return err(blocked);
  if (await rateLimited(userId, 'christmas')) return err('RATE');
  const serverId = await getActiveServerId();
  const r = await exchangeOrnamentForItem(userId, serverId, String(code), Math.floor(Number(count)));
  if (!r.ok) return err(r.reason);
  revalidatePath('/event/christmas');
  revalidatePath('/');
  revalidatePath('/inventory');
  return { status: 'success', cost: r.cost, available: r.available, item: r.item, maxTranscend: r.maxTranscend, transcended: r.transcended, acquired: r.acquired };
}
