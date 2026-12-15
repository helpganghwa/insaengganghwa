'use server';

import { revalidatePath } from 'next/cache';

import { requireAdmin } from '@/lib/auth/require-admin';
import { CHRISTMAS_ACCRUE_END_LABEL } from '@/lib/game/christmas/config';
import { settleContest } from '@/lib/game/christmas/contest';

export type SettleState = { ok: true; already: boolean; rows: number; mails: number; titles: number } | { ok: false; message: string };

/** 크리스마스 강화 대회 정산(마감 뒤) — 마감 시각 기준 최종 순위 확정 → 우편·칭호 지급. 서버당 한 번(멱등). */
export async function settleChristmasAction(serverId: number): Promise<SettleState> {
  const adminId = await requireAdmin();
  const sid = Math.floor(Number(serverId));
  if (!Number.isInteger(sid) || sid < 1) return { ok: false, message: '서버 번호가 잘못됐어요.' };
  try {
    const r = await settleContest(sid, adminId);
    if (!r.ok) return { ok: false, message: `아직 대회가 끝나지 않았어요. 마감(${CHRISTMAS_ACCRUE_END_LABEL}) 뒤에 정산할 수 있습니다.` };
    revalidatePath('/admin/christmas');
    revalidatePath('/event/christmas');
    return r;
  } catch (e) {
    console.error('[admin.christmas.settle]', e);
    return { ok: false, message: '정산 중 오류가 났어요. 로그를 확인해 주세요.' };
  }
}
