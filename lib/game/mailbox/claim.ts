import 'server-only';

import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { walletAdd } from '@/lib/game/wallet';
import { userSupplyBoxes } from '@/lib/db/schema/supply';
import { mailbox, mailClaimLogs } from '@/lib/db/schema/mailbox';
import { SUPPLY_SLOTS, type SupplySlot } from '@/lib/game/balance';
import { grantMailDice } from '@/lib/game/christmas/board';
import { isServerClosedIn } from '@/lib/game/server-guard';

/**
 * 우편함 수령 — SCHEMA §7. 비동기 보상(레이드 정산·프로필 검토 결과 등) 지급.
 * payload: { diamond?, boxes?: { weapon?, armor?, accessory? }, xmasDice? }.
 * xmasDice = 크리스마스 성탄 보드 주사위(2026 보급 우편). 이벤트 적립 기간 밖이면 지급하지 않는다(grantMailDice).
 * 멱등: claimed_at is null 조건부. 다이아/보급상자 지급 + claimed_at 기록 = 단일 tx.
 */
export type MailPayload = {
  diamond?: number;
  boxes?: Partial<Record<SupplySlot, number>>;
  xmasDice?: number;
};
export type ClaimResult = {
  diamond: number;
  boxes: Record<SupplySlot, number>;
  /** 실제로 들어간 성탄 보드 주사위(이벤트 기간 밖이면 0). */
  xmasDice: number;
};

export class MailError extends Error {
  constructor(public code: 'MAIL_NOT_FOUND' | 'SERVER_CLOSED') {
    super(code);
    this.name = 'MailError';
  }
}

/**
 * jsonb payload의 diamond/box 수치는 number 또는 string(큰 수 인용 — 일부 생산자가
 * `::text`로 저장)일 수 있다. string을 누적기에 `+=`하면 JS 문자열 연결로 값이
 * 폭증(예: 1500 + "2000" = "15002000")하므로, 반드시 Number()로 강제 정수화한다.
 */
const toInt = (v: unknown): number => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function applyPayload(tx: Tx, userId: string, serverId: number, mailId: bigint, p: MailPayload, acc: ClaimResult) {
  // 주사위 먼저 — 보드 잠금 순서(christmas_board → … → characters 지갑)를 지키려고 지갑보다 앞에 둔다.
  const dice = toInt(p.xmasDice);
  if (dice > 0) acc.xmasDice += await grantMailDice(tx, userId, serverId, dice, mailId);
  const d = toInt(p.diamond);
  if (d > 0) {
    await walletAdd(tx, userId, serverId, d, 'mail_claim');
    acc.diamond += d;
  }
  for (const slot of SUPPLY_SLOTS) {
    const n = toInt(p.boxes?.[slot]);
    if (n > 0) {
      await tx
        .insert(userSupplyBoxes)
        .values({ userId, serverId, slot, count: BigInt(n) })
        .onConflictDoUpdate({
          target: [userSupplyBoxes.userId, userSupplyBoxes.serverId, userSupplyBoxes.slot],
          set: { count: sql`${userSupplyBoxes.count} + ${BigInt(n)}` },
        });
      acc.boxes[slot] += n;
    }
  }
}

const emptyResult = (): ClaimResult => ({
  diamond: 0,
  boxes: { weapon: 0, armor: 0, accessory: 0 },
  xmasDice: 0,
});

/** v1 갱신 — 만료(expires_at > now()) 체크 + mail_claim_logs 감사 insert. */
export function claimMail(input: { userId: string; serverId: number; mailId: bigint }): Promise<ClaimResult> {
  const { userId, mailId } = input;
  return db.transaction(async (tx) => {
    const [m] = await tx
      .select({ id: mailbox.id, serverId: mailbox.serverId, payload: mailbox.payload, createdAt: mailbox.createdAt })
      .from(mailbox)
      .where(
        and(
          eq(mailbox.id, mailId),
          eq(mailbox.userId, userId),
          isNull(mailbox.claimedAt),
          gt(mailbox.expiresAt, sql`now()`),
        ),
      )
      .for('update');
    if (!m) throw new MailError('MAIL_NOT_FOUND'); // 이미 수령 / 만료 / 본인 아님
    // 닫힌 서버 자산 완전 동결(10-12 결정 ⑤) — 우편이 귀속된 서버가 닫혔으면 수령하지 않는다(id로 찍어도).
    if (await isServerClosedIn(tx, m.serverId)) throw new MailError('SERVER_CLOSED');

    const payload = m.payload as MailPayload;
    const acc = emptyResult();
    // 보상은 메일이 귀속된 서버 지갑/상자로(발생 서버 — 활성 서버와 무관, SERVER.md).
    await applyPayload(tx, userId, m.serverId, mailId, payload, acc);
    await tx.update(mailbox).set({ claimedAt: new Date() }).where(eq(mailbox.id, mailId));
    // 감사 — diamond/boxes 분배 결과 기록(mailbox cron 삭제 후에도 추적 가능).
    await tx.insert(mailClaimLogs).values({
      mailId,
      userId,
      serverId: m.serverId,
      diamondGranted: BigInt(acc.diamond),
      boxesGranted: acc.boxes,
      // 신속 배달부 판정 박제(0171) — 우편 삭제 후에도 로그만으로 판정 가능해야 한다.
      fastClaim: Date.now() - m.createdAt.getTime() <= 5 * 60_000,
    });
    return acc;
  });
}

export function claimAllMail(input: { userId: string; serverId: number }): Promise<ClaimResult> {
  const { userId } = input;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: mailbox.id, payload: mailbox.payload, createdAt: mailbox.createdAt })
      .from(mailbox)
      .where(
        and(
          eq(mailbox.userId, userId),
          eq(mailbox.serverId, input.serverId),
          isNull(mailbox.claimedAt),
          gt(mailbox.expiresAt, sql`now()`),
        ),
      )
      // 잠금 순서 고정 — 동시 claimAll 2건이 서로 다른 순서로 행을 잠그면 데드락(한쪽 abort).
      .orderBy(mailbox.id)
      .for('update');

    if (rows.length === 0) return emptyResult();

    // N+1 제거: 메일별 4쿼리 → 합산 후 일괄. 메일별 지급액은 mailClaimLogs로 보존(감사),
    // 자원 반영(다이아 +, 슬롯 박스 +)은 합산해 1회씩만. claimed_at도 inArray로 일괄 마킹.
    const total = emptyResult();
    const claimedAt = new Date();
    const logValues = rows.map((m) => {
      const p = (m.payload as MailPayload | null) ?? {};
      const d = toInt(p.diamond); // string('::text') 안전 정수화 — 문자열 연결 폭증 방지
      const b = {
        weapon: toInt(p.boxes?.weapon),
        armor: toInt(p.boxes?.armor),
        accessory: toInt(p.boxes?.accessory),
      };
      total.diamond += d;
      total.boxes.weapon += b.weapon;
      total.boxes.armor += b.armor;
      total.boxes.accessory += b.accessory;
      return {
        mailId: m.id,
        userId,
        serverId: input.serverId,
        diamondGranted: BigInt(d),
        boxesGranted: b,
        // 신속 배달부 판정 박제(0171) — claimMail과 동일 기준(생성 5분 내).
        fastClaim: claimedAt.getTime() - m.createdAt.getTime() <= 5 * 60_000,
      };
    });

    // 주사위는 우편마다(원장 ref가 우편 id) — 지갑보다 먼저(잠금 순서, applyPayload와 같음).
    for (const m of rows) {
      const dice = toInt(((m.payload as MailPayload | null) ?? {}).xmasDice);
      if (dice > 0) total.xmasDice += await grantMailDice(tx, userId, input.serverId, dice, m.id);
    }
    if (total.diamond > 0) {
      await walletAdd(tx, userId, input.serverId, total.diamond, 'mail_claim');
    }
    for (const slot of SUPPLY_SLOTS) {
      const n = total.boxes[slot];
      if (n > 0) {
        await tx
          .insert(userSupplyBoxes)
          .values({ userId, serverId: input.serverId, slot, count: BigInt(n) })
          .onConflictDoUpdate({
            target: [userSupplyBoxes.userId, userSupplyBoxes.serverId, userSupplyBoxes.slot],
            set: { count: sql`${userSupplyBoxes.count} + ${BigInt(n)}` },
          });
      }
    }
    await tx
      .update(mailbox)
      .set({ claimedAt })
      .where(
        inArray(
          mailbox.id,
          rows.map((r) => r.id),
        ),
      );
    await tx.insert(mailClaimLogs).values(logValues);

    return total;
  });
}
