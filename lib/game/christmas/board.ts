import 'server-only';

import { randomInt } from 'node:crypto';

import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { MILEAGE_PER_MELEE_POINT } from '@/lib/game/balance';
import { spendPoints } from '@/lib/game/points/spend';
import type { WalletDb } from '@/lib/game/wallet';
import { walletAdd, walletTrySpend } from '@/lib/game/wallet';
import { kstDateString, kstStartOfDay } from '@/lib/kst';

import {
  BOARD_BUY_ORN_DAILY,
  boardGemPrice,
  BOARD_BUY_ORN_PRICE,
  BOARD_DAILY_TASKS,
  BOARD_MULTI,
  type BoardDailyTask,
  boardPointPrice,
  boardSeed,
} from './board-config';
import { emptyTotals, rollOnce, type BoardEvent, type BoardState } from './board-engine';
import { CHRISTMAS_START_MS, christmasPhase } from './config';

/**
 * 성탄 보드 — 조회·굴리기·주사위 받기/사기. 규칙은 board-config.ts, 엔진은 board-engine.ts(순수).
 * 모든 변경은 단일 트랜잭션: 보드 행(for update) → 지급(💎·📦·주사위·길드 곳간·칭호 — 보드에서 오너먼트는 나오지 않는다, 12-18) → 원장·기록(CLAUDE.md §3.3).
 * 잠금 순서: christmas_board → christmas_ornament → characters(지갑) → user_supply_boxes → guilds — 다른 오너먼트 경로(교환)도
 * christmas_ornament를 먼저 잡으므로 보드는 그보다 앞의 자기 행만 더 잡는다.
 */

type Dbx = Pick<typeof db, 'execute'>;
type DbLike = WalletDb;

export class BoardError extends Error {
  constructor(public code: 'CLOSED' | 'NO_DICE' | 'BAD_REQUEST' | 'NOT_DONE' | 'ALREADY' | 'MAX_REACHED' | 'INSUFFICIENT' | 'INSUFFICIENT_DIAMOND' | 'PRICE_CHANGED' | 'NO_CHARACTER') {
    super(code);
  }
}

export type BoardTaskState = { task: BoardDailyTask; label: string; dice: number; done: boolean; claimed: boolean };

export type BoardRollRow = { no: number; die: number; events: BoardEvent[] };

export type BoardOverview = {
  phase: ReturnType<typeof christmasPhase>;
  state: BoardState;
  dice: number;
  rolls: number;
  totals: { gem: number; box: number; tax: number; taxBox: number };
  tasks: BoardTaskState[];
  buy: { pointBought: number; nextPointPrice: number | null; gemBought: number; nextGemPrice: number | null; ornBought: number; ornPrice: number; ornDaily: number; melee: number; mileage: number; ornAvailable: number };
  guild: { id: string; name: string; total: number; totalBox: number; members: { nickname: string; tax: number; taxBox: number; me: boolean }[] } | null;
  recent: BoardRollRow[];
  /** 바퀴마다 칸 섞기 씨앗(boardSeed) — 화면이 엔진과 같은 배치를 그린다. */
  seed: number;
};

async function loadState(dbx: Dbx, userId: string, serverId: number, lock: boolean) {
  const [r] = (await dbx.execute(sql`
    select pos, lap, sock, next_double, next_move2, dice, rolls, gem::text gem, box, tax::text tax, tax_box
      from christmas_board where user_id = ${userId}::uuid and server_id = ${serverId}
      ${lock ? sql`for update` : sql``}
  `)) as unknown as {
    pos: number; lap: number; sock: number; next_double: boolean; next_move2: boolean; dice: number; rolls: number;
    gem: string; box: number; tax: string; tax_box: number;
  }[];
  return r ?? null;
}

async function ensureRow(dbx: Dbx, userId: string, serverId: number) {
  await dbx.execute(sql`
    insert into christmas_board (user_id, server_id) values (${userId}::uuid, ${serverId})
    on conflict (user_id, server_id) do nothing
  `);
}

async function ensureDaily(dbx: Dbx, userId: string, serverId: number, day: string) {
  await dbx.execute(sql`
    insert into christmas_board_daily (user_id, server_id, kst_day) values (${userId}::uuid, ${serverId}, ${day}::date)
    on conflict do nothing
  `);
}

/** 오늘(KST) 할 일 달성 여부 — 기록에서 파생(훅 없음). 접속은 늘 참. */
async function taskDone(dbx: Dbx, userId: string, serverId: number, at: Date): Promise<Record<BoardDailyTask, boolean>> {
  const from = kstStartOfDay(at).toISOString();
  const [r] = (await dbx.execute(sql`
    select
      exists(select 1 from raid_attacks a join raids r on r.id = a.raid_id
              where a.user_id = ${userId}::uuid and r.server_id = ${serverId} and a.created_at >= ${from}) raid,
      exists(select 1 from expeditions e where e.user_id = ${userId}::uuid and e.server_id = ${serverId} and e.started_at >= ${from}) expedition,
      -- 강화 성공 = 오늘 오너먼트 적립(강화 성공 수령 때만 쌓인다, ornament.ts accrueOrnament). 12-21 대난투 참가에서 바꿈.
      exists(select 1 from christmas_ornament_ledger l
              where l.user_id = ${userId}::uuid and l.server_id = ${serverId} and l.kind = 'earn' and l.created_at >= ${from}) enhance,
      exists(select 1 from tower_battles t where t.user_id = ${userId}::uuid and t.server_id = ${serverId} and t.created_at >= ${from}) tower
  `)) as unknown as { raid: boolean; expedition: boolean; enhance: boolean; tower: boolean }[];
  return { login: true, raid: !!r?.raid, expedition: !!r?.expedition, enhance: !!r?.enhance, tower: !!r?.tower };
}

/** 화면용 요약. */
export async function getBoardOverview(userId: string, serverId: number, at = new Date(), dbx: DbLike = db): Promise<BoardOverview> {
  const day = kstDateString(at);
  const [st, daily, done, bal, guild, recent] = await Promise.all([
    loadState(dbx, userId, serverId, false),
    dbx.execute(sql`
      select tasks, buy_point, buy_orn, buy_gem from christmas_board_daily
       where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date
    `) as unknown as Promise<{ tasks: string[]; buy_point: number; buy_orn: number; buy_gem: number }[]>,
    taskDone(dbx, userId, serverId, at),
    dbx.execute(sql`
      select coalesce((select melee_points from characters where user_id = ${userId}::uuid and server_id = ${serverId}), 0)::int mp,
             coalesce((select balance from mileage_wallets where user_id = ${userId}::uuid and server_id = ${serverId}), 0)::int ml,
             coalesce((select total + bonus - spent from christmas_ornament where user_id = ${userId}::uuid and server_id = ${serverId}), 0)::int orn
    `) as unknown as Promise<{ mp: number; ml: number; orn: number }[]>,
    loadGuild(dbx, userId, serverId),
    dbx.execute(sql`
      select roll_no, die, events from christmas_board_rolls
       where user_id = ${userId}::uuid and server_id = ${serverId} order by id desc limit 30
    `) as unknown as Promise<{ roll_no: number; die: number; events: BoardEvent[] }[]>,
  ]);
  const d = daily[0];
  const claimed = new Set(d?.tasks ?? []);
  const tasks: BoardTaskState[] = BOARD_DAILY_TASKS.map((t) => ({ task: t.task, label: t.label, dice: t.dice, done: done[t.task], claimed: claimed.has(t.task) }));
  const b = bal[0];
  return {
    phase: christmasPhase(at),
    state: st
      ? { pos: st.pos, lap: st.lap, sock: st.sock, nextDouble: st.next_double, nextMove2: st.next_move2 }
      : { pos: 0, lap: 0, sock: 0, nextDouble: false, nextMove2: false },
    dice: st?.dice ?? 0,
    rolls: st?.rolls ?? 0,
    totals: { gem: Number(st?.gem ?? 0), box: st?.box ?? 0, tax: Number(st?.tax ?? 0), taxBox: st?.tax_box ?? 0 },
    tasks,
    buy: {
      pointBought: d?.buy_point ?? 0,
      nextPointPrice: boardPointPrice(d?.buy_point ?? 0),
      gemBought: d?.buy_gem ?? 0,
      nextGemPrice: boardGemPrice(d?.buy_gem ?? 0),
      ornBought: d?.buy_orn ?? 0,
      ornPrice: BOARD_BUY_ORN_PRICE,
      ornDaily: BOARD_BUY_ORN_DAILY,
      melee: Number(b?.mp ?? 0),
      mileage: Number(b?.ml ?? 0),
      ornAvailable: Number(b?.orn ?? 0),
    },
    guild,
    recent: recent.reverse().map((r) => ({ no: r.roll_no, die: r.die, events: r.events })),
    seed: boardSeed(userId, serverId),
  };
}

async function loadGuild(dbx: Dbx, userId: string, serverId: number): Promise<BoardOverview['guild']> {
  const [g] = (await dbx.execute(sql`
    select g.id::text id, g.name from guild_members gm join guilds g on g.id = gm.guild_id
     where gm.user_id = ${userId}::uuid and gm.server_id = ${serverId} limit 1
  `)) as unknown as { id: string; name: string }[];
  if (!g) return null;
  // 기여는 이 길드가 실제로 받은 몫(길드 기록 xmas_board_tax)으로 센다 — christmas_board.tax는 개인 누적이라
  // 길드를 옮긴 사람의 이전 길드 몫까지 섞인다(12-21 검수). 떠난 길드원 몫도 길드 금고에 들어갔으니 합계에 넣는다.
  const rows = (await dbx.execute(sql`
    select c.nickname, a.uid, a.tax, a.tax_box
      from (select actor_user_id::text uid, sum((detail->>'diamond')::int)::int tax, sum((detail->>'boxes')::int)::int tax_box
              from guild_audit_log
             where guild_id = ${g.id}::bigint and action = 'xmas_board_tax' and created_at >= ${new Date(CHRISTMAS_START_MS).toISOString()}
             group by actor_user_id) a
      left join characters c on c.user_id = a.uid::uuid and c.server_id = ${serverId}
  `)) as unknown as { nickname: string | null; uid: string; tax: number; tax_box: number }[];
  const [me] = (await dbx.execute(sql`
    select nickname from characters where user_id = ${userId}::uuid and server_id = ${serverId} limit 1
  `)) as unknown as { nickname: string }[];
  const members = rows
    .filter((r) => r.nickname && (r.tax > 0 || r.tax_box > 0))
    .map((r) => ({ nickname: r.nickname as string, tax: Number(r.tax), taxBox: Number(r.tax_box), me: r.uid === userId }));
  if (me && !members.some((m) => m.me)) members.push({ nickname: me.nickname, tax: 0, taxBox: 0, me: true });
  members.sort((x, y) => y.tax - x.tax || y.taxBox - x.taxBox || x.nickname.localeCompare(y.nickname));
  return {
    id: g.id,
    name: g.name,
    total: rows.reduce((t, r) => t + Number(r.tax), 0),
    totalBox: rows.reduce((t, r) => t + Number(r.tax_box), 0),
    members,
  };
}

function requireOpen(at: Date) {
  if (christmasPhase(at) !== 'accrue') throw new BoardError('CLOSED');
}

async function addDice(dbx: Dbx, userId: string, serverId: number, n: number, reason: string, ref: string | null): Promise<boolean> {
  if (ref) {
    const ins = (await dbx.execute(sql`
      insert into christmas_board_dice_ledger (user_id, server_id, delta, reason, ref)
      values (${userId}::uuid, ${serverId}, ${n}, ${reason}, ${ref})
      on conflict (ref) where ref is not null do nothing returning id
    `)) as unknown as { id: string }[];
    if (ins.length === 0) return false;
  } else {
    await dbx.execute(sql`
      insert into christmas_board_dice_ledger (user_id, server_id, delta, reason) values (${userId}::uuid, ${serverId}, ${n}, ${reason})
    `);
  }
  await dbx.execute(sql`
    update christmas_board set dice = dice + ${n}, updated_at = now() where user_id = ${userId}::uuid and server_id = ${serverId}
  `);
  return true;
}

async function hasCharacter(dbx: Dbx, userId: string, serverId: number) {
  const [c] = (await dbx.execute(sql`select 1 from characters where user_id = ${userId}::uuid and server_id = ${serverId}`)) as unknown as unknown[];
  return !!c;
}

/** 오늘의 할 일 주사위 받기 — 달성은 서버가 기록에서 다시 판정. 보급 주사위는 우편으로 온다(grantMailDice). */
export async function claimBoardTask(userId: string, serverId: number, task: BoardDailyTask, at = new Date(), dbx: DbLike = db): Promise<{ dice: number; gained: number }> {
  requireOpen(at);
  const def = BOARD_DAILY_TASKS.find((t) => t.task === task);
  if (!def) throw new BoardError('BAD_REQUEST');
  const day = kstDateString(at);
  const done = await taskDone(dbx, userId, serverId, at);
  if (!done[task]) throw new BoardError('NOT_DONE');
  return dbx.transaction(async (tx) => {
    if (!(await hasCharacter(tx, userId, serverId))) throw new BoardError('NO_CHARACTER');
    await ensureRow(tx, userId, serverId);
    await loadState(tx, userId, serverId, true);
    await ensureDaily(tx, userId, serverId, day);
    const upd = (await tx.execute(sql`
      update christmas_board_daily set tasks = array_append(tasks, ${task})
       where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date and not (${task} = any(tasks))
       returning 1
    `)) as unknown as unknown[];
    if (upd.length === 0) throw new BoardError('ALREADY');
    await addDice(tx, userId, serverId, def.dice, 'task', `${task}:${day}:${userId}:${serverId}`);
    const st = await loadState(tx, userId, serverId, false);
    return { dice: st!.dice, gained: def.dice };
  });
}

/** 받을 수 있는 할 일 주사위를 한 번에. 받은 개수 합(0이면 받을 게 없음). */
export async function claimAllBoardTasks(userId: string, serverId: number, at = new Date(), dbx: DbLike = db): Promise<{ dice: number; gained: number }> {
  const ov = await getBoardOverview(userId, serverId, at, dbx);
  let gained = 0;
  let dice = ov.dice;
  for (const t of ov.tasks) {
    if (!t.done || t.claimed) continue;
    try {
      const r = await claimBoardTask(userId, serverId, t.task, at, dbx);
      gained += r.gained;
      dice = r.dice;
    } catch (e) {
      if (!(e instanceof BoardError && (e.code === 'ALREADY' || e.code === 'NOT_DONE'))) throw e;
    }
  }
  return { dice, gained };
}

/**
 * 주사위 사기 — 대난투 포인트·마일리지·💎(그날 산 순서대로 값이 오름) 또는 오너먼트(고정 값). 각 하루 5개.
 * key = 요청마다 클라가 만든 값(같은 요청 재전송은 한 번만). expectedPrice = 화면이 본 값(다르면 PRICE_CHANGED).
 */
export async function buyBoardDice(
  userId: string,
  serverId: number,
  input: { kind: 'melee' | 'mileage' | 'orn' | 'gem'; key: string; expectedPrice?: number },
  at = new Date(),
  dbx: DbLike = db,
): Promise<{ dice: number; spent: number }> {
  requireOpen(at);
  if (!/^[\w-]{8,64}$/.test(input.key)) throw new BoardError('BAD_REQUEST');
  const day = kstDateString(at);
  return dbx.transaction(async (tx) => {
    if (!(await hasCharacter(tx, userId, serverId))) throw new BoardError('NO_CHARACTER');
    await ensureRow(tx, userId, serverId);
    await loadState(tx, userId, serverId, true);
    await ensureDaily(tx, userId, serverId, day);
    const [d] = (await tx.execute(sql`
      select buy_point, buy_orn, buy_gem from christmas_board_daily
       where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date for update
    `)) as unknown as { buy_point: number; buy_orn: number; buy_gem: number }[];
    const ref = `buy:${userId}:${serverId}:${input.key}`;
    // 같은 키 재전송은 가격·한도 검사보다 먼저 ALREADY로(12-21 검수: 응답 유실 뒤 재전송이 PRICE_CHANGED로 보이던 문제).
    const dup = (await tx.execute(sql`select 1 from christmas_board_dice_ledger where ref = ${ref} limit 1`)) as unknown as unknown[];
    if (dup.length > 0) throw new BoardError('ALREADY');
    let spent = 0;
    if (input.kind === 'gem') {
      const price = boardGemPrice(d!.buy_gem);
      if (price === null) throw new BoardError('MAX_REACHED');
      if (input.expectedPrice !== undefined && input.expectedPrice !== price) throw new BoardError('PRICE_CHANGED');
      const fresh = await addDice(tx, userId, serverId, 1, 'buy_gem', ref);
      if (!fresh) throw new BoardError('ALREADY');
      // 💎 차감은 조건부(잔액 부족이면 false) — 같은 tx라 실패 시 주사위 지급도 함께 롤백된다.
      if (!(await walletTrySpend(tx, userId, serverId, price, 'christmas_board_dice', ref))) throw new BoardError('INSUFFICIENT_DIAMOND');
      await tx.execute(sql`
        update christmas_board_daily set buy_gem = buy_gem + 1 where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date
      `);
      spent = price;
    } else if (input.kind === 'orn') {
      if (d!.buy_orn >= BOARD_BUY_ORN_DAILY) throw new BoardError('MAX_REACHED');
      if (input.expectedPrice !== undefined && input.expectedPrice !== BOARD_BUY_ORN_PRICE) throw new BoardError('PRICE_CHANGED');
      const upd = (await tx.execute(sql`
        update christmas_ornament set spent = spent + ${BOARD_BUY_ORN_PRICE}, updated_at = now()
         where user_id = ${userId}::uuid and server_id = ${serverId} and total + bonus - spent >= ${BOARD_BUY_ORN_PRICE}
         returning 1
      `)) as unknown as unknown[];
      if (upd.length === 0) throw new BoardError('INSUFFICIENT');
      const fresh = await addDice(tx, userId, serverId, 1, 'buy_orn', ref);
      if (!fresh) throw new BoardError('ALREADY');
      await tx.execute(sql`
        insert into christmas_ornament_ledger (user_id, server_id, kind, delta, note, ref)
        values (${userId}::uuid, ${serverId}, 'exchange', ${-BOARD_BUY_ORN_PRICE}, '성탄 보드 주사위 1개', ${`ex:${ref}`})
      `);
      await tx.execute(sql`
        update christmas_board_daily set buy_orn = buy_orn + 1 where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date
      `);
      spent = BOARD_BUY_ORN_PRICE;
    } else {
      const price = boardPointPrice(d!.buy_point);
      if (price === null) throw new BoardError('MAX_REACHED');
      if (input.expectedPrice !== undefined && input.expectedPrice !== price) throw new BoardError('PRICE_CHANGED');
      const amount = input.kind === 'mileage' ? price * MILEAGE_PER_MELEE_POINT : price;
      const fresh = await addDice(tx, userId, serverId, 1, input.kind === 'mileage' ? 'buy_mileage' : 'buy_point', ref);
      if (!fresh) throw new BoardError('ALREADY');
      try {
        await spendPoints(tx, { userId, serverId, kind: input.kind, amount, note: '성탄 보드 주사위 1개', ref });
      } catch {
        throw new BoardError('INSUFFICIENT');
      }
      await tx.execute(sql`
        update christmas_board_daily set buy_point = buy_point + 1 where user_id = ${userId}::uuid and server_id = ${serverId} and kst_day = ${day}::date
      `);
      spent = amount;
    }
    const st = await loadState(tx, userId, serverId, false);
    return { dice: st!.dice, spent };
  });
}

async function grantBoxes(dbx: Dbx, userId: string, serverId: number, boxes: number): Promise<void> {
  const per = boxes / 3;
  for (const slot of ['weapon', 'armor', 'accessory'] as const) {
    await dbx.execute(sql`
      insert into user_supply_boxes (user_id, server_id, slot, count)
      values (${userId}::uuid, ${serverId}, ${slot}, ${per})
      on conflict (user_id, server_id, slot) do update set count = user_supply_boxes.count + ${per}
    `);
  }
}

export type BoardRollResult = {
  rolls: BoardRollRow[];
  state: BoardState;
  dice: number;
  gained: { gem: number; box: number; dice: number; tax: number; taxBox: number; titles: string[] };
  totals: BoardOverview['totals'];
  /** 이 길드가 받은 세금 합과 그중 내 몫(길드 기록 기준 — 길드를 옮기기 전 몫은 들어가지 않는다). */
  guildTotal: { gem: number; box: number; mineGem: number; mineBox: number } | null;
};

/**
 * 굴리기 — times(1·5·10)번을 한 트랜잭션에서. 주사위가 모자라면 있는 만큼만(0이면 NO_DICE).
 * 눈·편지·선물은 crypto 난수(CLAUDE.md §3.1). 칸에서 얻은 주사위는 같은 묶음 안에서 바로 쓰지 않는다(화면의 남은 수와 맞추려고).
 */
export async function rollBoard(userId: string, serverId: number, times: number, at = new Date(), dbx: DbLike = db): Promise<BoardRollResult> {
  requireOpen(at);
  if (!BOARD_MULTI.includes(times)) throw new BoardError('BAD_REQUEST');
  return dbx.transaction(async (tx) => {
    if (!(await hasCharacter(tx, userId, serverId))) throw new BoardError('NO_CHARACTER');
    await ensureRow(tx, userId, serverId);
    const row = (await loadState(tx, userId, serverId, true))!;
    const n = Math.min(times, row.dice);
    if (n <= 0) throw new BoardError('NO_DICE');
    const [gm] = (await tx.execute(sql`
      select guild_id::text gid from guild_members where user_id = ${userId}::uuid and server_id = ${serverId} limit 1
    `)) as unknown as { gid: string }[];
    const hasGuild = !!gm;

    let state: BoardState = { pos: row.pos, lap: row.lap, sock: row.sock, nextDouble: row.next_double, nextMove2: row.next_move2 };
    // 게임산업법 §33 — 공시 확률과 1:1. 3,000,000은 카드 가중치 합(100)과 선물 상자 수(3)로 모두 나누어떨어져
    // 카드 18%·선물 1/3이 근사가 아닌 정확한 값이 된다(1,000,000이면 선물이 333,334/333,333/333,333로 갈렸다).
    const rng = () => randomInt(0, 3_000_000) / 3_000_000;
    const sum = emptyTotals();
    const rolls: BoardRollRow[] = [];
    for (let i = 0; i < n; i++) {
      const die = randomInt(1, 7);
      const r = rollOnce(state, die, rng, hasGuild, boardSeed(userId, serverId));
      state = r.state;
      sum.gem += r.totals.gem;
      sum.box += r.totals.box;
      sum.dice += r.totals.dice;
      sum.tax += r.totals.tax;
      sum.taxBox += r.totals.taxBox;
      sum.titles.push(...r.totals.titles);
      rolls.push({ no: row.rolls + i + 1, die, events: r.events });
    }

    const ids = (await tx.execute(sql`
      insert into christmas_board_rolls (user_id, server_id, roll_no, die, events)
      select ${userId}::uuid, ${serverId}, x.no, x.die, x.ev
        from jsonb_to_recordset(${JSON.stringify(rolls.map((r) => ({ no: r.no, die: r.die, ev: r.events })))}::jsonb)
             as x(no int, die smallint, ev jsonb)
      returning id::text
    `)) as unknown as { id: string }[];
    const ref = `roll:${ids[0]!.id}`;

    await tx.execute(sql`
      insert into christmas_board_dice_ledger (user_id, server_id, delta, reason, ref) values (${userId}::uuid, ${serverId}, ${-n}, 'roll', ${ref})
    `);
    if (sum.dice > 0) {
      await tx.execute(sql`
        insert into christmas_board_dice_ledger (user_id, server_id, delta, reason, ref) values (${userId}::uuid, ${serverId}, ${sum.dice}, 'tile', ${`${ref}:tile`})
      `);
    }
    await tx.execute(sql`
      update christmas_board set pos = ${state.pos}, lap = ${state.lap}, sock = ${state.sock},
             next_double = ${state.nextDouble}, next_move2 = ${state.nextMove2},
             dice = dice - ${n} + ${sum.dice}, rolls = rolls + ${n},
             gem = gem + ${sum.gem}, box = box + ${sum.box}, tax = tax + ${sum.tax}, tax_box = tax_box + ${sum.taxBox}, updated_at = now()
       where user_id = ${userId}::uuid and server_id = ${serverId}
    `);

    // 잠금 순서 characters(지갑) → user_supply_boxes → guilds — 사다리 받기(ornament.ts)·우편 받기(mailbox/claim.ts)가
    // 지갑을 먼저 잡고, 세금 수금(collect.ts)이 characters → guilds 순이라 같은 순서로 맞춘다(12-21 검수: 교착 방지).
    if (sum.gem > 0) await walletAdd(tx, userId, serverId, sum.gem, 'christmas_board', ref);
    if (sum.box > 0) await grantBoxes(tx, userId, serverId, sum.box);
    let guildTotal: BoardRollResult['guildTotal'] = null;
    if ((sum.tax > 0 || sum.taxBox > 0) && gm) {
      // for no key update — 월드보스 정산과 같은 잠금(길드 해산과 교착 방지, world-boss/spawn.ts).
      const [g] = (await tx.execute(sql`select id from guilds where id = ${gm.gid}::bigint for no key update`)) as unknown as { id: string }[];
      if (g) {
        await tx.execute(sql`
          update guilds set tax_pool_diamond = tax_pool_diamond + ${sum.tax}::bigint, tax_pool_boxes = tax_pool_boxes + ${sum.taxBox}
           where id = ${gm.gid}::bigint
        `);
        // 길드 기록 — 길드원 1명·하루 1줄로 합산(굴릴 때마다 줄이 쌓이지 않게).
        const from = kstStartOfDay(at).toISOString();
        const upd = (await tx.execute(sql`
          update guild_audit_log
             set detail = jsonb_build_object('diamond', coalesce((detail->>'diamond')::int, 0) + ${sum.tax},
                                             'boxes', coalesce((detail->>'boxes')::int, 0) + ${sum.taxBox}), created_at = now()
           where id = (select id from guild_audit_log
                        where guild_id = ${gm.gid}::bigint and action = 'xmas_board_tax' and actor_user_id = ${userId}::uuid and created_at >= ${from}
                        order by id desc limit 1)
          returning 1
        `)) as unknown as unknown[];
        if (upd.length === 0) {
          await tx.execute(sql`
            insert into guild_audit_log (server_id, guild_id, actor_user_id, action, detail)
            values (${serverId}, ${gm.gid}::bigint, ${userId}::uuid, 'xmas_board_tax', ${JSON.stringify({ diamond: sum.tax, boxes: sum.taxBox })}::jsonb)
          `);
        }
        const [t] = (await tx.execute(sql`
          select coalesce(sum((detail->>'diamond')::int), 0)::int t, coalesce(sum((detail->>'boxes')::int), 0)::int tb,
                 coalesce(sum((detail->>'diamond')::int) filter (where actor_user_id = ${userId}::uuid), 0)::int mt,
                 coalesce(sum((detail->>'boxes')::int) filter (where actor_user_id = ${userId}::uuid), 0)::int mb
            from guild_audit_log
           where guild_id = ${gm.gid}::bigint and action = 'xmas_board_tax' and created_at >= ${new Date(CHRISTMAS_START_MS).toISOString()}
        `)) as unknown as { t: number; tb: number; mt: number; mb: number }[];
        guildTotal = { gem: Number(t?.t ?? 0), box: Number(t?.tb ?? 0), mineGem: Number(t?.mt ?? 0), mineBox: Number(t?.mb ?? 0) };
      }
    }
    for (const code of sum.titles) {
      await tx.execute(sql`
        insert into user_titles (user_id, server_id, title_code) values (${userId}::uuid, ${serverId}, ${code})
        on conflict (user_id, server_id, title_code) do nothing
      `);
    }

    const after = (await loadState(tx, userId, serverId, false))!;
    return {
      rolls,
      state,
      dice: after.dice,
      gained: sum,
      totals: { gem: Number(after.gem), box: after.box, tax: Number(after.tax), taxBox: after.tax_box },
      guildTotal,
    };
  });
}

/**
 * 보급 우편에 담긴 주사위 지급(12/24·25·26 보급 우편, 12-18 보드 받기에서 우편으로 옮김) — 우편 수령 트랜잭션 안에서 부른다.
 * 오너먼트 적립 기간(accrue)이 아니면 주사위는 쓸 데가 없어 지급하지 않는다(0 반환, 💎·📦은 우편 쪽에서 그대로 지급).
 * 멱등: 원장 ref `mail:<우편 id>` — 같은 우편으로 두 번 들어오지 않는다. 잠금 순서(머리말): 지갑(characters)보다 먼저 부를 것.
 */
export async function grantMailDice(tx: Dbx, userId: string, serverId: number, n: number, mailId: bigint | string, at = new Date()): Promise<number> {
  if (n <= 0 || christmasPhase(at) !== 'accrue') return 0;
  await ensureRow(tx, userId, serverId);
  return (await addDice(tx, userId, serverId, n, 'mail', `mail:${mailId}`)) ? n : 0;
}
