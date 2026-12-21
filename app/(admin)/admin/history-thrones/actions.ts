'use server';

import { revalidatePath, revalidateTag } from 'next/cache';

import { requireAdmin } from '@/lib/auth/require-admin';
import { db } from '@/lib/db/client';
import { adminActions } from '@/lib/db/schema/ops';
import { applyThroneProposal, dismissThroneProposal, saveThroneTextManual, syncThroneTexts, THRONE_SERVER_IDS } from '@/lib/game/history/throne-store';

type Result = { status: 'success'; note?: string } | { status: 'error'; code: string };
const KEY_RE = /^(era:\d{4}-\d{2}-\d{2}|king|ending|throne:[a-z]+|former:[0-9a-f-]{36})$/;
const PATH = '/admin/history-thrones';
const okServer = (sid: number) => (THRONE_SERVER_IDS as readonly number[]).includes(sid);

/** 바뀐 조각 제안 받기 — 사실표가 바뀐 조각에만 이야기꾼 제안을 만든다(정본은 그대로). */
export async function syncThronesAction(serverId: number): Promise<Result> {
  await requireAdmin();
  if (!okServer(serverId)) return { status: 'error', code: 'BAD_SERVER' };
  try {
    const r = await syncThroneTexts(serverId);
    revalidatePath(PATH);
    return { status: 'success', note: `제안 ${r.proposed} · 유지 ${r.skipped} · 실패 ${r.failed} · 숨김 ${r.retired}` };
  } catch (e) {
    return { status: 'error', code: (e as Error).message.slice(0, 120) };
  }
}

/** 한 조각의 제안을 새로 받는다. 정본은 [제안 적용]을 눌러야 바뀐다. */
export async function regenerateThroneAction(serverId: number, key: string): Promise<Result> {
  await requireAdmin();
  if (!okServer(serverId) || !KEY_RE.test(key)) return { status: 'error', code: 'BAD_KEY' };
  try {
    const r = await syncThroneTexts(serverId, { force: true, only: key });
    revalidatePath(PATH);
    if (r.failed > 0) return { status: 'error', code: 'GENERATION_FAILED' };
    return { status: 'success' };
  } catch (e) {
    return { status: 'error', code: (e as Error).message.slice(0, 120) };
  }
}

export async function applyThroneAction(serverId: number, key: string): Promise<Result> {
  const adminUserId = await requireAdmin();
  if (!okServer(serverId) || !KEY_RE.test(key)) return { status: 'error', code: 'BAD_KEY' };
  const r = await applyThroneProposal(serverId, key);
  if (r !== 'ok') return { status: 'error', code: r };
  await db.insert(adminActions).values({ adminUserId, action: 'history_throne.apply', targetType: 'history_throne', targetId: `${serverId}:${key}`, payload: {} });
  revalidateTag('history-thrones', 'max');
  revalidatePath(PATH);
  return { status: 'success' };
}

export async function dismissThroneAction(serverId: number, key: string): Promise<Result> {
  await requireAdmin();
  if (!okServer(serverId) || !KEY_RE.test(key)) return { status: 'error', code: 'BAD_KEY' };
  await dismissThroneProposal(serverId, key);
  revalidatePath(PATH);
  return { status: 'success' };
}

/** 운영자 수정 저장 — 문단은 빈 줄로 나눈다. 표식({N|combat} 등)은 그대로 둔다. */
export async function saveThroneAction(serverId: number, key: string, title: string, text: string): Promise<Result> {
  const adminUserId = await requireAdmin();
  if (!okServer(serverId) || !KEY_RE.test(key)) return { status: 'error', code: 'BAD_KEY' };
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
  const t = title.trim();
  if (paras.length < 1 || paras.length > 4) return { status: 'error', code: 'PARAS 1~4' };
  if (paras.some((p) => p.length > 500)) return { status: 'error', code: 'PARA_LENGTH 500' };
  if (key.startsWith('era:') && (t.length < 2 || t.length > 12)) return { status: 'error', code: 'TITLE 2~12' };
  const saved = await saveThroneTextManual(serverId, key, { ...(key.startsWith('era:') ? { title: t } : {}), paras });
  if (saved !== 'ok') return { status: 'error', code: 'NO_ROW — 먼저 [바뀐 조각 제안 받기]로 행을 만드세요' };
  await db.insert(adminActions).values({
    adminUserId,
    action: 'history_throne.save',
    targetType: 'history_throne',
    targetId: `${serverId}:${key}`,
    payload: { paras: paras.length },
  });
  revalidateTag('history-thrones', 'max');
  revalidatePath(PATH);
  return { status: 'success' };
}
