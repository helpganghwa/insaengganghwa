'use server';

import { revalidatePath } from 'next/cache';

import { getSessionUserId } from '@/lib/auth/session';
import { actionBlock } from '@/lib/game/action-gate';
import { makeErr, type ActionResult, type ErrorResult } from '@/lib/game/action-result';
import { ORNAMENT_EXCHANGE, christmasPhase, type OrnamentExchangeKind } from '@/lib/game/christmas/config';
import { claimOrnamentStep, exchangeOrnament, exchangeOrnamentForItem, type OrnamentItemState } from '@/lib/game/christmas/ornament';
import {
  BoardError,
  buyBoardDice,
  claimAllBoardTasks,
  claimBoardTask,
  getBoardOverview,
  rollBoard,
  type BoardOverview,
  type BoardRollResult,
} from '@/lib/game/christmas/board';
import type { BoardDailyTask } from '@/lib/game/christmas/board-config';
import { getActiveServerId } from '@/lib/game/servers';
import { rateLimited } from '@/lib/ratelimit';

const MSG: Record<string, string> = {
  AUTH: '로그인이 필요해요.',
  BLOCKED: '지금은 이용할 수 없어요.',
  RATE: '잠시 후 다시 시도해 주세요.',
  CLOSED: '이벤트 기간이 끝났어요.',
  NOT_STARTED: '아직 이벤트가 시작되지 않았어요.',
  UNKNOWN_STEP: '없는 단계예요.',
  NOT_REACHED: '아직 도달하지 않은 단계예요.',
  ALREADY: '이미 받은 보상이에요.',
  BAD_COUNT: '개수를 다시 확인해 주세요.',
  INSUFFICIENT: '사용 가능한 오너먼트가 모자라요.',
  BAD_ITEM: '교환할 수 없는 장비예요.',
  CAP: '내 최고 초월 단계까지만 교환할 수 있어요.',
};
const baseErr = makeErr(MSG);
// 기간 밖 거절은 모두 CLOSED로 오므로, 시작 전에 열어 둔 탭에서 누른 경우는 문구만 갈라 준다(12-21 검수).
const err = (code: string): ErrorResult => baseErr(code === 'CLOSED' && christmasPhase() === 'before' ? 'NOT_STARTED' : code);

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

/** 교환 — 사용 가능 오너먼트 재검증은 서버에서. */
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

/** 장비 교환(2026-10-27) — 크리스마스 6종을 오너먼트 100개에 1개씩. 상한(내 최고 초월 단계)·사용 가능 오너먼트는 서버에서 재검증. */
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

// ─── 성탄 보드(12-17) ────────────────────────────────────────────────

const BOARD_MSG: Record<string, string> = {
  ...MSG,
  NO_DICE: '주사위가 없어요.',
  BAD_REQUEST: '다시 시도해 주세요.',
  NOT_DONE: '아직 받을 수 없어요.',
  MAX_REACHED: '오늘은 더 살 수 없어요.',
  INSUFFICIENT: '포인트나 오너먼트가 모자라요.',
  INSUFFICIENT_DIAMOND: '다이아가 모자라요.',
  PRICE_CHANGED: '가격이 바뀌었어요. 다시 확인해 주세요.',
  NO_CHARACTER: '이 서버에 캐릭터가 없어요.',
};
const boardErr = makeErr(BOARD_MSG);

async function boardGate(): Promise<{ error: ErrorResult } | { error: null; userId: string; serverId: number }> {
  const userId = await getSessionUserId();
  if (!userId) return { error: boardErr('AUTH') };
  const blocked = await actionBlock();
  if (blocked) return { error: boardErr(blocked) };
  if (await rateLimited(userId, 'christmas')) return { error: boardErr('RATE') };
  return { error: null, userId, serverId: await getActiveServerId() };
}

function boardFail(e: unknown) {
  if (e instanceof BoardError) return boardErr(e.code);
  throw e;
}

/** 보드 화면 다시 맞추기(읽기 전용) — 자정이 지나거나 앱에 돌아왔을 때 오늘 할 일·구매 횟수를 새로 받는다(12-21 검수). */
export async function boardOverviewAction(): Promise<ActionResult<{ overview: BoardOverview }>> {
  const userId = await getSessionUserId();
  if (!userId) return boardErr('AUTH');
  try {
    const overview = await getBoardOverview(userId, await getActiveServerId());
    return { status: 'success', overview };
  } catch (e) {
    return boardFail(e);
  }
}

/** 굴리기 — 1·5·10번. 결과(이벤트 목록)는 서버가 정하고 화면은 재생만 한다. */
export async function rollBoardAction(times: number): Promise<ActionResult<{ r: BoardRollResult }>> {
  const g = await boardGate();
  if (g.error) return g.error;
  try {
    // revalidatePath 하지 않는다(12-21): 다시 그리면 헤더 다이아가 서버 잔액(보상 포함)으로 먼저 맞춰지고,
    // 재생 끝의 optimisticAdjust(+보상)가 한 번 더 더해 두 번 반영됐다. 화면은 응답 값으로 맞춘다.
    const r = await rollBoard(g.userId, g.serverId, Math.floor(Number(times)));
    return { status: 'success', r };
  } catch (e) {
    return boardFail(e);
  }
}

/** 오늘의 할 일 주사위 받기. task 없으면 받을 수 있는 것 전부. */
export async function claimBoardDiceAction(task?: BoardDailyTask): Promise<ActionResult<{ dice: number; gained: number; overview: BoardOverview }>> {
  const g = await boardGate();
  if (g.error) return g.error;
  try {
    const r = task ? await claimBoardTask(g.userId, g.serverId, task) : await claimAllBoardTasks(g.userId, g.serverId);
    const overview = await getBoardOverview(g.userId, g.serverId);
    return { status: 'success', dice: r.dice, gained: r.gained, overview };
  } catch (e) {
    return boardFail(e);
  }
}

/** 주사위 사기 — 포인트·마일리지·오너먼트·💎, 각 하루 5개. */
export async function buyBoardDiceAction(
  kind: 'melee' | 'mileage' | 'orn' | 'gem',
  key: string,
  expectedPrice?: number,
): Promise<ActionResult<{ dice: number; spent: number; overview: BoardOverview }>> {
  const g = await boardGate();
  if (g.error) return g.error;
  if (kind !== 'melee' && kind !== 'mileage' && kind !== 'orn' && kind !== 'gem') return boardErr('BAD_REQUEST');
  try {
    const r = await buyBoardDice(g.userId, g.serverId, { kind, key: String(key), expectedPrice: expectedPrice === undefined ? undefined : Number(expectedPrice) });
    const overview = await getBoardOverview(g.userId, g.serverId);
    return { status: 'success', dice: r.dice, spent: r.spent, overview };
  } catch (e) {
    return boardFail(e);
  }
}
