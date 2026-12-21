import { afterAll, describe, expect, it } from 'vitest';

import {
  CHRISTMAS_ACCRUE_END_MS,
  CHRISTMAS_CLAIM_END_MS,
  CHRISTMAS_START_MS,
  ORNAMENT_EXCHANGE,
  ORNAMENT_LADDER,
  christmasPhase,
  nextOrnamentStep,
} from '@/lib/game/christmas/config';
import { accrueOrnament, claimOrnamentStep, exchangeOrnament, exchangeOrnamentForItem, getOrnamentOverview } from '@/lib/game/christmas/ornament';
import { allowedItemCopies } from '@/lib/game/christmas/item-exchange';
import { getWalletDiamond, type WalletDb } from '@/lib/game/wallet';

import { endTestDb, sql, testDb } from '../db';

/**
 * 크리스마스 오너먼트(2026-10-20 확정 규칙) — 순수 규칙 + DB 통합(롤백 tx, 커밋 0).
 * 통합 케이스는 테스트 계정(TEST_USER_ID)의 1서버 캐릭터를 쓰고, 모든 변경은 트랜잭션 롤백으로 사라진다.
 */
const TEST_USER_ID = process.env.TEST_USER_ID ?? '';
const skip = !TEST_USER_ID;
const SERVER_ID = 1;
/** 대회 중 시각(적립·수령·교환 모두 가능). */
const IN = new Date(CHRISTMAS_START_MS + 3_600_000);
/** 마감 뒤·결과 기간(수령·교환만). */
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

afterAll(async () => {
  await endTestDb();
});

describe('오너먼트 규칙(순수)', () => {
  it('사다리는 확정 수치 그대로(10-20: 끝 15만·9단계, 💎 10%·📦 0.3%)이고 상자는 3의 배수', () => {
    expect(ORNAMENT_LADDER.map((l) => [l.at, l.diamond, l.boxes])).toEqual([
      [1000, 100, 3],
      [3000, 300, 9],
      [7000, 700, 21],
      [15000, 1500, 45],
      [25000, 2500, 75],
      [40000, 4000, 120],
      [60000, 6000, 180],
      [100000, 10000, 300],
      [150000, 15000, 450],
    ]);
    for (const l of ORNAMENT_LADDER) {
      expect(l.boxes % 3).toBe(0);
      expect(l.diamond).toBe(l.at / 10);
      expect(l.boxes).toBe((l.at * 3) / 1000);
    }
    expect(ORNAMENT_LADDER.reduce((a, l) => a + l.diamond, 0)).toBe(40_100);
    expect(ORNAMENT_LADDER.reduce((a, l) => a + l.boxes, 0)).toBe(1_203);
    // 칭호는 6만·15만 단계(2026-10-26 확정).
    expect(ORNAMENT_LADDER.filter((l) => l.title).map((l) => [l.at, l.title])).toEqual([
      [60000, 'xmas26_orn2'],
      [150000, 'xmas26_orn1'],
    ]);
    expect(ORNAMENT_EXCHANGE.box).toEqual({ ornament: 300, boxes: 3 });
    expect(ORNAMENT_EXCHANGE.diamond).toEqual({ ornament: 400, diamond: 100 });
  });

  it('국면: 시작 전 → 대회(적립) → 결과(수령·교환) → 종료', () => {
    expect(CHRISTMAS_START_MS).toBeLessThan(CHRISTMAS_ACCRUE_END_MS);
    expect(CHRISTMAS_ACCRUE_END_MS).toBeLessThan(CHRISTMAS_CLAIM_END_MS);
    expect(christmasPhase(CHRISTMAS_START_MS - 1)).toBe('before');
    expect(christmasPhase(CHRISTMAS_START_MS)).toBe('accrue');
    expect(christmasPhase(CHRISTMAS_ACCRUE_END_MS)).toBe('accrue');
    expect(christmasPhase(CHRISTMAS_ACCRUE_END_MS + 1)).toBe('claim');
    expect(christmasPhase(CHRISTMAS_CLAIM_END_MS + 1)).toBe('ended');
  });

  it('다음 단계 안내', () => {
    expect(nextOrnamentStep(0)).toEqual({ at: 1000, remain: 1000 });
    expect(nextOrnamentStep(1000)).toEqual({ at: 3000, remain: 2000 });
    expect(nextOrnamentStep(40000)).toEqual({ at: 60000, remain: 20000 });
    expect(nextOrnamentStep(150000)).toBeNull();
  });
});

describe.skipIf(skip)('오너먼트 통합(롤백 tx)', () => {
  it('적립: 같은 잡은 한 번만, 기간 밖은 0, 누적은 도달 단계만큼', async () => {
    await inRollback(async (tx) => {
      const job = `t-${Date.now()}`;
      expect(await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: job, level: 347, at: IN }, tx)).toBe(347);
      expect(await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: job, level: 347, at: IN }, tx)).toBe(0);
      expect(await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: `${job}-b`, level: 200, at: AFTER }, tx)).toBe(0);
      expect(await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: `${job}-c`, level: 0, at: IN }, tx)).toBe(0);
      const o = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(o.total).toBe(347);
      expect(o.available).toBe(347);
      expect(o.claimable).toBe(0);
    });
  });

  it('수령: 미도달 거절 → 도달 후 지급(다이아·상자) → 같은 단계 재수령 거절, 종료 뒤 거절', async () => {
    await inRollback(async (tx) => {
      const job = `t-${Date.now()}`;
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 1, IN, tx)).toEqual({ ok: false, reason: 'NOT_REACHED' });
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: job, level: 1_200, at: IN }, tx);
      const before = await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID);
      const [bx] = (await tx.execute(sql`
        select coalesce(sum(count), 0)::int as c from user_supply_boxes where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { c: number }[];
      const r = await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 1, IN, tx);
      expect(r).toEqual({ ok: true, step: 1, diamond: 100, boxes: 3, title: null });
      expect(await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)).toBe(before + 100n);
      const [bx2] = (await tx.execute(sql`
        select coalesce(sum(count), 0)::int as c from user_supply_boxes where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { c: number }[];
      expect(bx2.c - bx.c).toBe(3);
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 1, IN, tx)).toEqual({ ok: false, reason: 'ALREADY' });
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 2, IN, tx)).toEqual({ ok: false, reason: 'NOT_REACHED' });
      // 결과 기간에도 받을 수 있고, 종료 뒤엔 안 된다.
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 10, AFTER, tx)).toEqual({ ok: false, reason: 'UNKNOWN_STEP' });
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 2, new Date(CHRISTMAS_CLAIM_END_MS + 1), tx)).toEqual({ ok: false, reason: 'CLOSED' });
      const o = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(o.claimed).toEqual([1]);
      // 수령은 누적을 줄이지 않는다.
      expect(o.total).toBe(1_200);
      expect(o.available).toBe(1_200);
    });
  });

  it('칭호 단계: 4만(6단계)은 칭호 없이, 정확히 6만이면 7단계(💎6,000·📦180)와 칭호를 함께 받고, 15만에서 9단계 칭호까지', async () => {
    await inRollback(async (tx) => {
      const job = `t-${Date.now()}`;
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: job, level: 60_000, at: IN }, tx);
      const before = await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID);
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 6, IN, tx)).toEqual({ ok: true, step: 6, diamond: 4_000, boxes: 120, title: null });
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 7, IN, tx)).toEqual({ ok: true, step: 7, diamond: 6_000, boxes: 180, title: 'xmas26_orn2' });
      expect(await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)).toBe(before + 10_000n);
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 8, IN, tx)).toEqual({ ok: false, reason: 'NOT_REACHED' });
      const titles = async () =>
        ((await tx.execute(sql`
          select title_code from user_titles
           where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID} and title_code like 'xmas26_%' order by title_code
        `)) as unknown as { title_code: string }[]).map((r) => r.title_code);
      expect(await titles()).toEqual(['xmas26_orn2']);
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: `${job}-b`, level: 90_000, at: IN }, tx);
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 8, IN, tx)).toEqual({ ok: true, step: 8, diamond: 10_000, boxes: 300, title: null });
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 9, AFTER, tx)).toEqual({ ok: true, step: 9, diamond: 15_000, boxes: 450, title: 'xmas26_orn1' });
      expect(await claimOrnamentStep(TEST_USER_ID, SERVER_ID, 9, AFTER, tx)).toEqual({ ok: false, reason: 'ALREADY' });
      expect(await titles()).toEqual(['xmas26_orn1', 'xmas26_orn2']);
    });
  });

  it('교환: 부족 거절 → 다이아 교환은 사용 가능만 줄고 누적은 그대로 → 상자 교환 → 개수 검증', async () => {
    await inRollback(async (tx) => {
      const job = `t-${Date.now()}`;
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: job, level: 1_000, at: IN }, tx);
      expect(await exchangeOrnament(TEST_USER_ID, SERVER_ID, 'diamond', 3, IN, tx)).toEqual({ ok: false, reason: 'INSUFFICIENT' });
      const before = await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID);
      const r = await exchangeOrnament(TEST_USER_ID, SERVER_ID, 'diamond', 2, AFTER, tx);
      expect(r).toEqual({ ok: true, kind: 'diamond', count: 2, cost: 800, diamond: 200, boxes: 0, available: 200 });
      expect(await getWalletDiamond(tx, TEST_USER_ID, SERVER_ID)).toBe(before + 200n);
      const o = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(o.total).toBe(1_000);
      expect(o.spent).toBe(800);
      expect(o.available).toBe(200);
      // 누적 1,000이라 1단계(1,000)를 받을 수 있다 — 교환은 도달 보상에 영향 없음.
      expect(o.claimable).toBe(1);
      expect(await exchangeOrnament(TEST_USER_ID, SERVER_ID, 'box', 1, IN, tx)).toEqual({ ok: false, reason: 'INSUFFICIENT' });
      expect(await exchangeOrnament(TEST_USER_ID, SERVER_ID, 'box', 0, IN, tx)).toEqual({ ok: false, reason: 'BAD_COUNT' });
      expect(await exchangeOrnament(TEST_USER_ID, SERVER_ID, 'box', 1, new Date(CHRISTMAS_CLAIM_END_MS + 1), tx)).toEqual({ ok: false, reason: 'CLOSED' });
      // 원장 합 = 지갑(정본 일치).
      const [led] = (await tx.execute(sql`
        select coalesce(sum(delta) filter (where kind = 'earn'), 0)::int as earn,
               coalesce(-sum(delta) filter (where kind = 'exchange'), 0)::int as spent
          from christmas_ornament_ledger where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { earn: number; spent: number }[];
      expect(led.earn).toBe(1_000);
      expect(led.spent).toBe(800);
    });
  });

  it('장비 교환: 오너먼트 100에 1개, 미보유 → 획득(T0), 상한(내 최고 초월) 초과·오너먼트 부족·잘못된 코드·기간 종료 거절', async () => {
    await inRollback(async (tx) => {
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: `t-${Date.now()}-item`, level: 1_000, at: IN }, tx);
      const o = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(o.items.map((i) => i.code)).toEqual([
        'christmas_s1_weapon', 'christmas_s1_armor', 'christmas_s1_acc', 'christmas_s2_weapon', 'christmas_s2_armor', 'christmas_s2_acc',
      ]);
      for (const it of o.items) expect(it.allowed).toBe(allowedItemCopies(o.maxTranscend, it.owned ? { level: it.level, progress: it.progress } : null));
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'nope', 1, IN, tx)).toEqual({ ok: false, reason: 'BAD_ITEM' });
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', 0, IN, tx)).toEqual({ ok: false, reason: 'BAD_COUNT' });
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', 10_001, IN, tx)).toEqual({ ok: false, reason: 'BAD_COUNT' });
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', 1, new Date(CHRISTMAS_CLAIM_END_MS + 1), tx)).toEqual({ ok: false, reason: 'CLOSED' });
      // 오너먼트 부족이 상한보다 먼저 걸린다(1,000 오너먼트 = 10개).
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', 11, IN, tx)).toEqual({ ok: false, reason: 'INSUFFICIENT' });
      const target = o.items.find((i) => !i.owned) ?? o.items[0]!;
      if (target.allowed === 0) {
        expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, target.code, 1, IN, tx)).toEqual({ ok: false, reason: 'CAP' });
        return;
      }
      const r = await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, target.code, 1, IN, tx);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.cost).toBe(100);
      expect(r.available).toBe(900);
      expect(r.item.owned).toBe(true);
      expect(r.acquired).toBe(!target.owned);
      expect(r.item.allowed).toBe(target.allowed - 1);
      const [row] = (await tx.execute(sql`
        select ue.transcend_level::int as level, ue.transcend_progress::int as progress from user_equipment ue
          join catalog_items ci on ci.id = ue.catalog_item_id
         where ue.user_id = ${TEST_USER_ID}::uuid and ue.server_id = ${SERVER_ID} and ci.code = ${target.code}
      `)) as unknown as { level: number; progress: number }[];
      expect(row).toBeDefined();
      expect(row!.level).toBe(r.item.level);
      expect(row!.progress).toBe(r.item.progress);
      // 상한을 넘기는 개수는 거절, 상한까지는 허용(오너먼트가 있으면).
      if (r.item.allowed + 1 <= 9) expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, target.code, r.item.allowed + 1, IN, tx)).toEqual({ ok: false, reason: 'CAP' });
      const o2 = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      expect(o2.available).toBe(900);
      expect(o2.total).toBe(1_000);
      const [led] = (await tx.execute(sql`
        select coalesce(sum(delta) filter (where kind = 'exchange'), 0)::int as ex from christmas_ornament_ledger
         where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
      `)) as unknown as { ex: number }[];
      expect(led!.ex).toBe(-100);
    });
  });

  it('장비 교환: 상한 경계 — 다른 장비를 T2로 두면 미보유 장비는 정확히 1+1+2개까지, 자동 초월·초월 로그 반영, 한 개 더는 CAP', async () => {
    await inRollback(async (tx) => {
      // 롤백 tx 안에서 상태를 만든다: 크리스마스 6종 보유 행을 비우고, 실크햇을 T2로 넣어 "내 최고 초월"을 최소 2로 만든다.
      await tx.execute(sql`
        delete from user_equipment where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}
          and catalog_item_id in (select id from catalog_items where code like 'christmas_%')
      `);
      await tx.execute(sql`
        insert into user_equipment (user_id, server_id, catalog_item_id, transcend_level, max_transcend_level)
        select ${TEST_USER_ID}::uuid, ${SERVER_ID}, id, 2, 2 from catalog_items where code = 'christmas_s2_acc'
      `);
      await accrueOrnament({ userId: TEST_USER_ID, serverId: SERVER_ID, jobId: `t-${Date.now()}-cap`, level: 30_000, at: IN }, tx);
      const o = await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx);
      const maxT = o.maxTranscend;
      expect(maxT).toBeGreaterThanOrEqual(2);
      const hammer = o.items.find((i) => i.code === 'christmas_s1_weapon')!;
      expect(hammer.owned).toBe(false);
      expect(hammer.allowed).toBe(allowedItemCopies(maxT, null));
      if (hammer.allowed * 100 > 30_000) return; // 테스트 계정의 최고 초월이 너무 높아 오너먼트가 모자라면 경계 검증은 건너뛴다.
      const r = await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', hammer.allowed, IN, tx);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.acquired).toBe(true);
      expect(r.item.level).toBe(maxT);
      expect(r.item.progress).toBe(0);
      expect(r.item.allowed).toBe(0);
      expect(r.transcended).toBe(maxT);
      const [lg] = (await tx.execute(sql`
        select count(*)::int as c from transcend_logs tl join catalog_items ci on ci.id = tl.catalog_item_id
         where tl.user_id = ${TEST_USER_ID}::uuid and tl.server_id = ${SERVER_ID} and ci.code = 'christmas_s1_weapon'
      `)) as unknown as { c: number }[];
      expect(lg!.c).toBe(maxT);
      expect(await exchangeOrnamentForItem(TEST_USER_ID, SERVER_ID, 'christmas_s1_weapon', 1, IN, tx)).toEqual({ ok: false, reason: 'CAP' });
      // 실크햇(T2·진행 0)은 maxT까지 Σ(3..maxT)개, maxT가 2면 0개.
      const hat = (await getOrnamentOverview(TEST_USER_ID, SERVER_ID, IN, tx)).items.find((i) => i.code === 'christmas_s2_acc')!;
      expect(hat.allowed).toBe(allowedItemCopies(maxT, { level: 2, progress: 0 }));
    });
  });
});
