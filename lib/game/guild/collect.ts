import 'server-only';

import { and, eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { guilds, guildMembers, zones } from '@/lib/db/schema/guild';
import { mailbox } from '@/lib/db/schema/mailbox';
import { characters } from '@/lib/db/schema/server';

import { GUILD_EXECUTOR_TAX_CUT, taxReadyAtMs } from './balance';
import { taxCooldown48SinceMs, taxCooldownDoneSql } from './tax-cooldown';
import { logGuildAudit } from './audit';
import { GuildError } from './errors';
import { EXECUTOR_FEE_MAIL_TITLE, executorFeeMailBody } from './executor-fee-mail';
import { hasGuildPerm, type GuildRole } from './permissions';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** `db` 또는 그와 같은 모양의 실행기(테스트에서는 바깥 트랜잭션을 넘겨 세이브포인트로 돌린다). */
type TxRunner = { transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>; execute: Tx['execute'] };

/**
 * 집행관 수수료 우편 묶음(일괄 수금용) — 같은 집행관의 구역을 여러 곳 걷으면 우편 한 통에 합친다.
 * 구역마다 별도 트랜잭션이라, 앞 구역이 만든 우편을 다음 구역 트랜잭션이 금액·본문을 키워 덮어쓴다
 * (구역 수금과 우편 반영이 늘 같은 커밋 — 사이에 실패해도 몫이 사라지지 않는다).
 */
export type FeeMailCarry = { mailId: bigint; amount: bigint; zoneNames: string[] };

export type CollectResult = {
  zoneId: number;
  /** 집행관 몫(10%, floor) — 집행관에게 받기형 우편으로(2026-12-21, 지갑 직접 입금에서 변경). */
  executorGain: bigint;
  /** 길드 곳간 입금(잔여 90%+). */
  guildGain: bigint;
  /** 집행관 몫을 받은 사람 — 대리 수금이면 행위자와 다르다. */
  executorUserId: string;
  /** 이번 수금 뒤의 집행관 수수료 우편 상태 — 일괄 수금이 같은 집행관의 다음 구역에 넘긴다. */
  feeMail: FeeMailCarry;
};

/**
 * 구역 세금 수금 — GUILD §5.5. 2일(48h) 쿨다운(전환 전 시작분은 72h — balance.taxReadyAtMs). 구역 누적 💎 → 집행관 10% + 소유 길드 곳간 90%.
 *
 * 수금 주체(2026-09-08 일괄 수금 도입):
 *  - 그 구역 **집행관 본인**(종전 그대로), 또는
 *  - 소유 길드의 **수금 권한자**(길드장 · taxCollect 부길드장, 2026-09-20 분배 권한에서 분리)의 **대리 수금** — 집행관 몫 10%는
 *    그래도 집행관에게 간다(집행관은 방어를 맡은 대가로 받는 것이지 버튼을 누른 대가가 아니다).
 *  - 집행관 몫은 **받기형 우편**(💎 첨부)으로 준다(2026-12-21) — 지갑에 바로 넣으면 대리 수금 때 집행관이 받은 줄
 *    몰랐다. 본인 수금도 같은 우편으로 통일. 금액은 그대로(10% floor), 만료 30일(우편 기본).
 *  - **집행관 공석 구역은 누구도 수금 불가**(💎 동결 유지 — 집행관 지정 유인).
 *
 * 단일 트랜잭션 안에서 실행되도록 tx를 받는다(일괄 수금·테스트 공용). 락 순서 characters → zones.
 */
export async function collectZoneTaxTx(
  tx: Tx,
  input: { userId: string; zoneId: number },
  /** 같은 일괄 수금에서 이 집행관에게 이미 보낸 수수료 우편(있으면 합친다). */
  prevFeeMail?: FeeMailCarry | null,
): Promise<CollectResult> {
  // 소유·집행관을 먼저 읽는다(락 없이) — 잠글 characters 행이 **집행관**의 것이기 때문. 집행관 몫이 우편으로 바뀐 뒤(12-21)에도
  // 락 순서(characters → zones)는 그대로 둔다 — 지출 세금 훅과 같은 순서라 교착 걱정이 없는 검증된 경로.
  const [pre] = await tx
    .select({ executor: zones.executorUserId, owner: zones.ownerGuildId, serverId: zones.serverId })
    .from(zones)
    .where(eq(zones.id, input.zoneId));
  if (!pre) throw new GuildError('ZONE_NOT_FOUND');
  if (!pre.owner || !pre.executor) throw new GuildError('NOT_EXECUTOR');

  // 락 순서 통일(characters → zones): 지출 세금 훅(walletTrySpend가 characters를 잠근 뒤 거주 구역 zones 갱신)과
  // 반대 순서로 잠그면 집행관 본인의 강화 단축·구매와 교착한다. 집행관 = 그 구역 거주자라 같은 두 행이 겹친다.
  // **그 구역 서버의 캐릭터만** 잠근다 — 서버 조건이 없으면 집행관의 다른 서버 캐릭터까지 잠겨, 수금하는
  // 동안 그 사람의 다른 서버 다이아 사용이 기다린다(구역의 서버는 바뀌지 않는 값).
  await tx.execute(
    sql`select 1 from characters where user_id = ${pre.executor}::uuid and server_id = ${pre.serverId} for update`,
  );
  const [z] = await tx
    .select({
      executor: zones.executorUserId,
      owner: zones.ownerGuildId,
      serverId: zones.serverId,
      tax: zones.taxDiamond,
      lastAt: zones.lastTaxCollectedAt,
      capturedAt: zones.capturedAt,
      name: zones.name,
    })
    .from(zones)
    .where(eq(zones.id, input.zoneId))
    .for('update');
  if (!z) throw new GuildError('ZONE_NOT_FOUND');
  // 락 대기 중 집행관·소유가 바뀌었으면 처음부터 다시(드문 경합 — 호출자가 재시도하거나 실패로 본다).
  if (!z.owner || !z.executor || z.executor !== pre.executor || z.owner !== pre.owner) {
    throw new GuildError('NOT_EXECUTOR');
  }

  // 행위자 판정 — 집행관 본인이 아니면 소유 길드의 수금 권한자여야 한다(분배 권한과는 별개, 2026-09-20).
  let proxyRole: GuildRole | null = null;
  if (z.executor !== input.userId) {
    const [actor] = await tx
      .select({ guildId: guildMembers.guildId, role: guildMembers.role, permissions: guildMembers.permissions })
      .from(guildMembers)
      .where(and(eq(guildMembers.userId, input.userId), eq(guildMembers.serverId, z.serverId)));
    if (!actor || actor.guildId !== z.owner) throw new GuildError('NOT_EXECUTOR');
    if (!hasGuildPerm(actor.role, actor.permissions, 'taxCollect')) throw new GuildError('NO_PERMISSION');
    proxyRole = actor.role;
  }
  // 집행관이 여전히 소유 길드 소속인지 재검증 — 이탈 정리 누락 등에 대비한 방어선(비길드원 세수 탈취 차단).
  const [mem] = await tx
    .select({ guildId: guildMembers.guildId })
    .from(guildMembers)
    .where(and(eq(guildMembers.userId, z.executor), eq(guildMembers.serverId, z.serverId)));
  if (!mem || mem.guildId !== z.owner) throw new GuildError('NOT_EXECUTOR');

  const now = Date.now();
  // 첫 수금 게이트(B안) — 구역 습득(captured_at) 후 쿨다운이 지나야 첫 수금 가능. 탈취 시 captured_at이
  // 갱신되고 last_tax_collected_at도 리셋되므로, 뺏은 길드도 쿨다운 뒤부터 수금(리셋). 이후 쿨다운 — 직전 수금 후.
  // 쿨다운 길이는 시작 시각 기준 72h/48h(balance.ts 전환 규칙) — 두 쿨다운의 끝 중 늦은 쪽이 게이트.
  const readyAt = taxReadyAtMs(z.capturedAt?.getTime() ?? null, z.lastAt?.getTime() ?? null, taxCooldown48SinceMs());
  if (readyAt != null && now < readyAt) {
    throw new GuildError('COLLECT_COOLDOWN');
  }
  const tax = z.tax; // bigint
  if (tax <= 0n) throw new GuildError('NOTHING_TO_COLLECT');

  // 집행관 몫(10%, floor) / 길드 몫(잔여 = 90%+).
  const executorGain = (tax * BigInt(Math.round(GUILD_EXECUTOR_TAX_CUT * 100))) / 100n;
  const guildGain = tax - executorGain;

  // 집행관 몫은 존이 속한 서버의 **집행관**에게 우편으로(활성 서버·행위자 무관).
  const feeMail = await sendExecutorFeeMail(tx, {
    executor: z.executor,
    serverId: z.serverId,
    zoneName: z.name,
    amount: executorGain,
    actor: proxyRole ? { userId: input.userId, role: proxyRole } : null,
    prev: prevFeeMail ?? null,
  });
  await tx
    .update(guilds)
    .set({ taxPoolDiamond: sql`${guilds.taxPoolDiamond} + ${guildGain}` })
    .where(eq(guilds.id, z.owner));
  await tx
    .update(zones)
    .set({ taxDiamond: 0n, lastTaxCollectedAt: sql`now()` })
    .where(eq(zones.id, input.zoneId));

  // 활동 로그 — 길드 곳간으로 들어간 몫(90%+) 기준. 행위자 = 버튼을 누른 사람(대리 수금이면 권한자).
  await logGuildAudit(tx, {
    serverId: z.serverId,
    guildId: z.owner,
    actorUserId: input.userId,
    action: 'tax_collect',
    detail: { amount: guildGain.toString(), zoneId: input.zoneId },
  });

  return { zoneId: input.zoneId, executorGain, guildGain, executorUserId: z.executor, feeMail };
}

/**
 * 집행관 수수료 우편 — 새로 보내거나(prev 없음), 같은 일괄 수금의 앞 우편에 합친다.
 * 합칠 우편을 그 사이 집행관이 받아 버렸으면(claimed_at 있음) 합치지 않고 새로 보낸다(이미 받은 금액을 바꾸면 안 된다).
 * 몫이 0(세금 1~9💎)이면 우편을 보내지 않는다 — 0💎 받기형 우편은 받을 것이 없다.
 */
async function sendExecutorFeeMail(
  tx: Tx,
  input: {
    executor: string;
    serverId: number;
    zoneName: string;
    amount: bigint;
    actor: { userId: string; role: GuildRole } | null;
    prev: FeeMailCarry | null;
  },
): Promise<FeeMailCarry> {
  if (input.amount <= 0n && input.prev) return input.prev;
  if (input.amount <= 0n) return { mailId: 0n, amount: 0n, zoneNames: [] };
  let actor: { role: GuildRole; nick: string | null } | null = null;
  if (input.actor) {
    const [c] = await tx
      .select({ nick: characters.nickname })
      .from(characters)
      .where(and(eq(characters.userId, input.actor.userId), eq(characters.serverId, input.serverId)));
    actor = { role: input.actor.role, nick: c?.nick ?? null };
  }
  const prev = input.prev && input.prev.mailId > 0n ? input.prev : null;
  if (prev) {
    const amount = prev.amount + input.amount;
    const zoneNames = [...prev.zoneNames, input.zoneName];
    const updated = await tx
      .update(mailbox)
      .set({ body: executorFeeMailBody(zoneNames, amount, actor), payload: { diamond: Number(amount) } })
      // 받는 사람까지 확인 — 일괄 수금 도중 집행관이 바뀌면 앞 사람 우편에 새 집행관 몫이 섞이지 않고 새로 보낸다.
      .where(and(eq(mailbox.id, prev.mailId), eq(mailbox.userId, input.executor), sql`${mailbox.claimedAt} is null`))
      .returning({ id: mailbox.id });
    if (updated.length > 0) return { mailId: prev.mailId, amount, zoneNames };
  }
  const zoneNames = [input.zoneName];
  const [m] = await tx
    .insert(mailbox)
    .values({
      userId: input.executor,
      serverId: input.serverId,
      type: 'reward' as const,
      title: EXECUTOR_FEE_MAIL_TITLE,
      body: executorFeeMailBody(zoneNames, input.amount, actor),
      senderLabel: '길드',
      payload: { diamond: Number(input.amount) },
    })
    .returning({ id: mailbox.id });
  return { mailId: m!.id, amount: input.amount, zoneNames };
}

/** 구역 1곳 수금 — 단일 트랜잭션, 구역 행 for update. */
export function collectZoneTax(input: { userId: string; zoneId: number }): Promise<CollectResult> {
  return db.transaction((tx) => collectZoneTaxTx(tx, input));
}

export type CollectAllResult = {
  /** 실제로 수금된 구역. */
  collected: CollectResult[];
  /** 시도했으나 거부된 구역(경합으로 그 사이 쿨다운·집행관 변동 등) — 사유 코드. */
  failed: { zoneId: number; code: string }[];
  /** 수금 총액(집행관 몫 + 곳간 입금). */
  total: bigint;
  /** 곳간 입금 합계. */
  guildGain: bigint;
  /** 집행관 몫 합계. */
  executorGain: bigint;
  /** 그중 행위자 본인에게 우편으로 간 몫(행위자가 집행관인 구역이 있을 때만 > 0). */
  myGain: bigint;
};

/**
 * 일괄 수금(2026-09-08) — 수금 권한자(taxCollect)가 길드의 **수금 가능한 구역을 한 번에** 걷는다.
 *
 * 구역마다 **별도 트랜잭션**으로 돈다 — 한 트랜잭션에 여러 집행관의 characters 행과 여러 zones 행을
 * 잠그면 지출 세금 훅(characters → 거주 zones)과 교차 교착이 생긴다(집행관 B가 구역 1에 거주하는 경우).
 * 구역 하나가 거부돼도(경합) 나머지는 그대로 진행하고 실패 목록으로 돌려준다.
 * 로그는 구역별 tax_collect 그대로(합산 로그를 따로 남기지 않는다 — 구역 단위 기록이 정본).
 */
export async function collectAllZoneTax(
  input: { userId: string; serverId: number },
  runner: TxRunner = db,
): Promise<CollectAllResult> {
  // 권한 — 수금 권한자만(집행관 본인 구역만 걷고 싶으면 지도의 개별 수금).
  const [actor] = (await runner.execute(sql`
    select guild_id::text as guild_id, role::text as role, permissions from guild_members
     where user_id = ${input.userId}::uuid and server_id = ${input.serverId} limit 1
  `)) as unknown as { guild_id: string; role: 'leader' | 'vice' | 'member'; permissions: number | null }[];
  if (!actor) throw new GuildError('NOT_IN_GUILD');
  if (!hasGuildPerm(actor.role, actor.permissions, 'taxCollect')) throw new GuildError('NO_PERMISSION');

  const ids = await listCollectableZoneIds(BigInt(actor.guild_id), input.serverId, runner);
  if (ids.length === 0) throw new GuildError('NOTHING_TO_COLLECT');

  const collected: CollectResult[] = [];
  const failed: { zoneId: number; code: string }[] = [];
  // 집행관별 수수료 우편 — 같은 집행관의 구역은 한 통에 합친다(커밋된 구역만 반영).
  const feeMails = new Map<string, FeeMailCarry>();
  for (const zoneId of ids) {
    try {
      const r = await runner.transaction(async (tx) => {
        // 집행관을 미리 알아야 그 사람의 앞 우편을 넘길 수 있다(락 없이 읽음 — 바뀌었으면 collectZoneTaxTx가 거부).
        const [pre] = (await tx.execute(sql`select executor_user_id::text as e from zones where id = ${zoneId}`)) as unknown as { e: string | null }[];
        return collectZoneTaxTx(tx, { userId: input.userId, zoneId }, pre?.e ? feeMails.get(pre.e) : null);
      });
      feeMails.set(r.executorUserId, r.feeMail);
      collected.push(r);
    } catch (e) {
      // 구역 단위 커밋이라 여기서 던지면 앞서 걷힌 구역이 "실패"로 보고된다(검토 지적) — 어떤 오류든
      // 건너뛰고 계속, 비정상 오류만 로그.
      if (e instanceof GuildError) failed.push({ zoneId, code: e.code });
      else {
        console.error('[guild.collectAll]', zoneId, e);
        failed.push({ zoneId, code: 'UNKNOWN' });
      }
    }
  }
  if (collected.length === 0) {
    // 전부 거부 — 화면이 본 '수금 가능'이 그 사이 사라진 것. 권한 문제가 아니면 쿨다운/없음으로 말한다
    // (NOT_EXECUTOR는 집행관 문구라 대리 수금자에게 맞지 않는다).
    const codes = new Set(failed.map((f) => f.code));
    const code: GuildError['code'] = codes.has('NO_PERMISSION')
      ? 'NO_PERMISSION'
      : codes.has('NOT_IN_GUILD')
        ? 'NOT_IN_GUILD'
        : codes.has('COLLECT_COOLDOWN')
          ? 'COLLECT_COOLDOWN'
          : 'NOTHING_TO_COLLECT';
    throw new GuildError(code);
  }
  const guildGain = collected.reduce((n, c) => n + c.guildGain, 0n);
  const executorGain = collected.reduce((n, c) => n + c.executorGain, 0n);
  const myGain = collected.filter((c) => c.executorUserId === input.userId).reduce((n, c) => n + c.executorGain, 0n);
  return { collected, failed, total: guildGain + executorGain, guildGain, executorGain, myGain };
}

/** 지금 수금 가능한 구역 id(집행관 있음 · 세금 > 0 · 습득/직전 수금 후 쿨다운 경과) — id 순. */
export async function listCollectableZoneIds(
  guildId: bigint,
  serverId: number,
  runner: { execute: Tx['execute'] } = db,
): Promise<number[]> {
  // 앱 시계 하나로 판정(검토 지적) — 화면(getTaxCollectView)·구역 수금(collect)과 같은 기준. DB now()와의
  // 미세 오차로 화면엔 '수금 가능'인데 목록에서 빠져 조용히 건너뛰는 일을 없앤다.
  const at = new Date().toISOString(); // Date 인스턴스는 raw execute 파라미터로 못 넘긴다(postgres-js)
  const rows = (await runner.execute(sql`
    select z.id
      from zones z
     where z.server_id = ${serverId} and z.owner_guild_id = ${guildId}
       and z.executor_user_id is not null
       and z.tax_diamond > 0
       and ${taxCooldownDoneSql('z', 'captured_at', at)}
       and ${taxCooldownDoneSql('z', 'last_tax_collected_at', at)}
     order by z.id
  `)) as unknown as { id: number }[];
  return rows.map((r) => Number(r.id));
}
