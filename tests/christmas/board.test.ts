import { afterAll, describe, expect, it } from 'vitest';

import { BOARD_BUY_ORN_PRICE } from '@/lib/game/christmas/board-config';
import { BoardError, buyBoardDice, claimBoardTask, getBoardOverview, grantMailDice, rollBoard } from '@/lib/game/christmas/board';
import { CHRISTMAS_ACCRUE_END_MS, CHRISTMAS_START_MS } from '@/lib/game/christmas/config';
import { getWalletDiamond, type WalletDb } from '@/lib/game/wallet';

import { endTestDb, sql, testDb } from '../db';

/**
 * 성탄 보드 DB 통합(롤백 tx, 커밋 0) — 테스트 계정(TEST_USER_ID) 1서버 캐릭터.
 * 서버가 정한 결과가 지갑·오너먼트(bonus)·원장·보드 행에 한 트랜잭션으로 맞게 들어가는지 본다.
 */
const TEST_USER_ID = process.env.TEST_USER_ID ?? '';
const skip = !TEST_USER_ID;
const SERVER_ID = 1;
const IN = new Date(CHRISTMAS_START_MS + 3_600_000);
const AFTER = new Date(CHRISTMAS_ACCRUE_END_MS + 3_600_000);

class Rollback extends Error {}
async function inRollback(fn: (tx: WalletDb) => Promise<void>): Promise<void> {
  try {
    await testDb.transaction(async (tx) => {
      await fn(tx as WalletDb);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'OK';
  } catch (e) {
    if (e instanceof BoardError) return e.code;
    throw e;
  }
}

afterAll(async () => {
  await endTestDb();
});

describe.skipIf(skip)('성탄 보드 통합(롤백 tx)', () => {
  it('보급 우편 주사위: 기간 안엔 우편당 한 번만, 기간 밖엔 0', async () => {
    await inRollback(async (tx) => {
      await tx.execute(sql`delete from christmas_board where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      const MAIL = 'test-mail-dice-1';
      expect(await grantMailDice(tx, TEST_USER_ID, SERVER_ID, 5, MAIL, IN)).toBe(5);
      expect(await grantMailDice(tx, TEST_USER_ID, SERVER_ID, 5, MAIL, IN)).toBe(0); // 같은 우편 두 번 → 멱등
      expect(await grantMailDice(tx, TEST_USER_ID, SERVER_ID, 5, 'test-mail-dice-2', AFTER)).toBe(0); // 적립 마감 뒤
      const [b] = (await tx.execute(
        sql`select dice from christmas_board where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`,
      )) as unknown as { dice: number }[];
      expect(b!.dice).toBe(5);
      const led = (await tx.execute(
        sql`select delta, reason from christmas_board_dice_ledger where ref = ${'mail:' + MAIL}`,
      )) as unknown as { delta: number; reason: string }[];
      expect(led).toEqual([{ delta: 5, reason: 'mail' }]);
    });
  });

  it('접속 주사위: 한 번만, 굴리기: 주사위 차감·결과가 지갑·오너먼트 bonus·보드 행에 일치', async () => {
    await inRollback(async (tx) => {
      await tx.execute(sql`delete from christmas_board where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      await tx.execute(sql`delete from christmas_board_daily where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      expect(await code(rollBoard(TEST_USER_ID, SERVER_ID, 1, IN, tx))).toBe('NO_DICE');

      const a = await claimBoardTask(TEST_USER_ID, SERVER_ID, 'login', IN, tx);
      expect(a.gained).toBe(1);
      expect(await code(claimBoardTask(TEST_USER_ID, SERVER_ID, 'login', IN, tx))).toBe('ALREADY');

      // 넉넉히 채워 두고 10번.
      await tx.execute(sql`update christmas_board set dice = dice + 20 where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      const [o0] = (await tx.execute(sql`
        select coalesce((select total from christmas_ornament where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}), 0)::int total,
               coalesce((select bonus from christmas_ornament where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}), 0)::int bonus
      `)) as unknown as { total: number; bonus: number }[];
      const gem0 = await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID);

      const r = await rollBoard(TEST_USER_ID, SERVER_ID, 10, IN, tx);
      expect(r.rolls).toHaveLength(10);
      expect(r.dice).toBe(21 - 10 + r.gained.dice);
      expect(r.totals.gem).toBe(r.gained.gem);

      const [o1] = (await tx.execute(sql`
        select coalesce((select total from christmas_ornament where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}), 0)::int total,
               coalesce((select bonus from christmas_ornament where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}), 0)::int bonus
      `)) as unknown as { total: number; bonus: number }[];
      // 보드에서는 오너먼트가 나오지 않는다(12-18) — 누적·보너스 모두 그대로.
      expect(o1!.total).toBe(o0!.total);
      expect(o1!.bonus).toBe(o0!.bonus);
      expect((await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)) - gem0).toBe(BigInt(r.gained.gem));

      const [led] = (await tx.execute(sql`
        select coalesce(sum(delta), 0)::int d from christmas_board_dice_ledger where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { d: number }[];
      // 원장 합 = 받은 1 + 굴림 −10 + 칸 주사위(직접 채운 20은 원장 밖).
      expect(led!.d).toBe(1 - 10 + r.gained.dice);

      const ov = await getBoardOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(ov.rolls).toBe(10);
      expect(ov.recent).toHaveLength(10);
      expect(ov.state).toEqual(r.state);
    });
  });

  it('오너먼트로 사기: 하루 5개·잔액 부족 거절·같은 요청 키는 한 번만', async () => {
    await inRollback(async (tx) => {
      await tx.execute(sql`delete from christmas_board_daily where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      await tx.execute(sql`
        insert into christmas_ornament (user_id, server_id, total, spent, bonus) values (${TEST_USER_ID}::uuid, ${SERVER_ID}, 0, 0, 0)
        on conflict (user_id, server_id) do update set total = 0, spent = 0, bonus = 0
      `);
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'orn', key: 'k-orn-000a' }, IN, tx))).toBe('INSUFFICIENT');
      await tx.execute(sql`update christmas_ornament set bonus = ${BOARD_BUY_ORN_PRICE * 10} where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      for (let i = 0; i < 5; i++) expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'orn', key: `k-orn-00${i}b` }, IN, tx))).toBe('OK');
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'orn', key: 'k-orn-006b' }, IN, tx))).toBe('MAX_REACHED');
      const [w] = (await tx.execute(sql`
        select spent::int spent from christmas_ornament where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { spent: number }[];
      expect(w!.spent).toBe(BOARD_BUY_ORN_PRICE * 5);
    });
  });

  it('포인트로 사기: 값 3pt 고정, 화면 값과 다르면 거절', async () => {
    await inRollback(async (tx) => {
      await tx.execute(sql`delete from christmas_board_daily where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      await tx.execute(sql`update characters set melee_points = 100 where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      const a = await buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'melee', key: 'k-pt-0001', expectedPrice: 3 }, IN, tx);
      expect(a.spent).toBe(3);
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'melee', key: 'k-pt-0002', expectedPrice: 4 }, IN, tx))).toBe('PRICE_CHANGED');
      const b = await buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'melee', key: 'k-pt-0003', expectedPrice: 3 }, IN, tx);
      expect(b.spent).toBe(3);
      const [c] = (await tx.execute(sql`
        select melee_points::int mp from characters where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { mp: number }[];
      expect(c!.mp).toBe(94);
    });
  });

  it('💎로 사기: 300→400으로 오르고, 하루 5개 뒤 MAX_REACHED, 잔액 부족은 INSUFFICIENT_DIAMOND(주사위도 안 늘어남)', async () => {
    await inRollback(async (tx) => {
      await tx.execute(sql`delete from christmas_board_daily where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      await tx.execute(sql`update characters set diamond = 300 where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      const a = await buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'gem', key: 'k-gem-0001', expectedPrice: 300 }, IN, tx);
      expect(a.spent).toBe(300);
      expect(await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)).toBe(0n);
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'gem', key: 'k-gem-0002', expectedPrice: 400 }, IN, tx))).toBe('INSUFFICIENT_DIAMOND');
      const ov = await getBoardOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(ov.dice).toBe(a.dice);
      expect(ov.buy.gemBought).toBe(1);
      expect(ov.buy.nextGemPrice).toBe(400);
      await tx.execute(sql`update characters set diamond = 10000 where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
      for (const [i, pr] of [400, 500, 700, 1000].entries()) {
        await buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'gem', key: `k-gem-01${i}0`, expectedPrice: pr }, IN, tx);
      }
      expect(await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)).toBe(10000n - 2600n);
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'gem', key: 'k-gem-0200' }, IN, tx))).toBe('MAX_REACHED');
    });
  }, 20_000); // 스테이징 DB 왕복이 많아 5초를 넘기곤 한다(12-21).

  it('적립 마감 뒤에는 굴리기·받기·사기 모두 CLOSED', async () => {
    await inRollback(async (tx) => {
      expect(await code(rollBoard(TEST_USER_ID, SERVER_ID, 1, AFTER, tx))).toBe('CLOSED');
      expect(await code(claimBoardTask(TEST_USER_ID, SERVER_ID, 'login', AFTER, tx))).toBe('CLOSED');
      expect(await code(buyBoardDice(TEST_USER_ID, SERVER_ID, { kind: 'orn', key: 'k-closed-01' }, AFTER, tx))).toBe('CLOSED');
    });
  });
});
