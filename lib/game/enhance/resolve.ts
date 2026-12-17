import 'server-only';

import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import {
  effectiveOutcomeProbsBp,
  downRateBp,
  levelAfterFail, enhanceReadyGraceMs } from '@/lib/game/balance';
import { accrueResidenceTax } from '@/lib/game/guild/tax';
import { accrueSongpyeon } from '@/lib/game/chuseok/songpyeon';
import { accrueCandy } from '@/lib/game/halloween/candy';
import { accrueOrnament } from '@/lib/game/christmas/ornament';
import { grantEnhanceMomentTitles } from '@/lib/game/titles/event-grants';
import { grantEquipmentTitles } from '@/lib/game/titles/equipment-titles';
import { recordError } from '@/lib/ops/record-error';
import { logMemberAchievement } from '@/lib/game/guild/achievement';
import { logWorldEvent } from '@/lib/game/world/event';
import { sendMilestoneMail } from '@/lib/game/milestone-mail';
import { rebuildCodexChampionsForItem } from '@/lib/game/leaderboard/snapshot';
import { refreshEnhanceMetrics } from '@/lib/game/leaderboard/incremental';

import { EnhanceError } from './queue';

/**
 * (B) 강화 큐 완료 — CLAUDE §6.2 / §11.4. 서버 시계만 신뢰, RNG는 완료 시점
 * 서버에서만(§3.1). **2 왕복**: ① 조인 select(검증·계산용) ② 단일 원자 multi-CTE
 * write(레벨·제물·도감·로그·잡전이 한 문장).
 *
 * 멱등·동시성(§3.4): 인터랙티브 트랜잭션/FOR UPDATE 없이, write 문장 내
 * `update enhancement_jobs ... where status='running' returning`(CTE `j`)이
 * **유일한 직렬화 지점**. 동시 2호출 → 한쪽만 j에 row, 나머지 CTE는 전부 `from j`라
 * j 비면 0행(완전 no-op). applied=0 → 이미 정산/취소(JOB_NOT_FOUND).
 * 단일 SQL 문 = 암시적 원자성(부분 실패 없음, §3.3).
 *
 * 회귀 방어: tests/enhance/resolve.test.ts (success/hold/down/idempotency 4 케이스).
 *
 * 수령은 유저가 강화 카드를 누르는 시점에만 일어난다(자동 완료 없음 — 수령 전까지 running 유지).
 * effective = base × (경과/총), 경과는 총(=complete_at−started_at)으로 클램프 → 조기 수령은
 * 낮은 확률, complete_at 도달 후엔 base(최대)로 고정(그 뒤엔 아무리 놔둬도 이득/손해 없음).
 * 결과: 성공(+1) / 유지(안전 실패) / 하락(−1, +52~). **파괴 없음**.
 */
export type ResolveInput = {
  jobId: bigint;
  /** 수령 요청자 본인 검증(소유권 가드). */
  userId?: string;
  /** 테스트용 RNG 주입(0..9999). 기본=crypto. 프로덕션 호출은 절대 지정 금지. */
  rngBp?: () => number;
};

export type ResolveOutcome = 'success' | 'hold' | 'down' | 'mega';
export type ResolveResult = {
  jobId: bigint;
  userEquipmentId: bigint;
  outcome: ResolveOutcome;
  fromLevel: number;
  toLevel: number;
  effectiveRateBp: number;
  /** 정산된 잡의 lane(1|2) — 재등록 시 같은 lane 유지용(preferredLane). */
  slotLane: number;
  /** 사후처리(applyEnhancePostEffects)용 — 잡 행에서 확정된 값(클라 응답에는 싣지 않는다). */
  userId: string;
  serverId: number;
  catalogItemId: number;
  /** 판정 시각(ms) — 송편 적립 국면 판정용. 사후처리는 after()에서 수백 ms 뒤에 돌므로 이 값을 쓴다(2026-09-23). */
  resolvedAt: number;
};

function rollBp(): number {
  // CLAUDE §3.1 — crypto RNG, 0..9999.
  return crypto.getRandomValues(new Uint32Array(1))[0]! % 10000;
}

type Row = Record<string, unknown>;

export async function resolveEnhance(input: ResolveInput): Promise<ResolveResult> {
  const { jobId, userId, rngBp } = input;
  const jid = jobId.toString();

  // ── RT1: 검증·계산용 조인 select (락 없음 — 동시성은 RT2 status 가드가 보장) ──
  const ownerCond = userId ? sql` and j.user_id = ${userId}::uuid` : sql``;
  // RT2 방어심화(감사) — RT1이 소유권 검증 후 throw하지만, RT2 상태전이 자체를 userId로 국소
  // 보장(RT1 순서 의존 제거). RT2 update 대상 테이블은 무별칭이라 `j.` 없이 user_id로.
  const ownerCondRt2 = userId ? sql` and user_id = ${userId}::uuid` : sql``;
  const r1 = (await db.execute(sql`
    select j.user_equipment_id::text         as user_equipment_id,
           j.server_id                       as job_server_id,
           j.user_id::text                   as user_id,
           j.slot_lane                       as slot_lane,
           j.from_level                      as from_level,
           j.base_rate_bp                    as base_rate_bp,
           j.down_rate_bp                    as down_rate_bp,
           j.duration_ms::text               as duration_ms,
           j.total_reduced_ms::text          as total_reduced_ms,
           extract(epoch from j.started_at)  as started_epoch,
           extract(epoch from j.complete_at) as complete_epoch,
           j.complete_at::text               as complete_at_txt,
           ue.catalog_item_id                as catalog_item_id
    from enhancement_jobs j
    join user_equipment ue on ue.id = j.user_equipment_id
    where j.id = ${jid}::bigint and j.status = 'running'${ownerCond}
    limit 1
  `)) as unknown as Row[];
  const job = r1[0];
  if (!job) throw new EnhanceError('JOB_NOT_FOUND'); // 이미 정산/취소/미도래 → 멱등 no-op

  const userEquipmentId = BigInt(job.user_equipment_id as string);
  const catalogItemId = Number(job.catalog_item_id);
  const fromLevel = Number(job.from_level);
  const baseRateBp = Number(job.base_rate_bp);
  const durationMs = String(job.duration_ms);
  const reducedMs = String(job.total_reduced_ms);
  // RT1↔RT2 사이 reduceTime(보석 단축) 커밋 레이스 가드용 — RT2가 이 값 불변일 때만 전이.
  const completeAtTxt = String(job.complete_at_txt);

  // 서버 시계 기준 경과/총 (총 = completeAt - startedAt, 단축분은 completeAt에 반영됨).
  // extract(epoch)는 microsecond 소수 → *1000 후 정수 아님. bigint 파라미터로 가기 전 floor.
  const now = Date.now();
  const startMs = Math.floor(Number(job.started_epoch) * 1000);
  const endMs = Math.floor(Number(job.complete_epoch) * 1000);
  const totalMs = Math.max(1, endMs - startMs);
  // 완료 유예(balance.enhanceReadyGraceMs) — 만기 직전 몇 초는 만기로 간주(클라/서버 시계 오차로 "100% 표시인데
  // 실패" 방지, 2026-08-28). 유예 밖 조기 수령은 종전대로 시간 비례.
  const elapsedMs = now >= endMs - enhanceReadyGraceMs(totalMs) ? totalMs : Math.min(totalMs, Math.max(0, now - startMs));
  // 만기 후 방치 시간(0166) — elapsed는 만기 클램프라 방치가 안 남는다. 통산 단련 시간
  // 통계(Σ elapsed)의 "방치 제외" 의미는 유지하고, 방치는 이 별도 컬럼에만 기록한다.
  const overdueMs = Math.max(0, now - endMs);
  // BALANCE §1.2 — 3분기 outcome: success(시간 비례) / down(고정) / hold(잔여).
  // baseRate·downRate 모두 등록 시 스냅샷(소급 금지, CLAUDE §6.3). 스냅샷 이전 in-flight 잡은
  // down_rate_bp가 null이라 코드 상수로 폴백(점진 마이그레이션).
  const fixedDownBp =
    job.down_rate_bp != null ? Number(job.down_rate_bp) : downRateBp(fromLevel);
  const probs = effectiveOutcomeProbsBp(baseRateBp, fixedDownBp, elapsedMs, totalMs);
  // 유효 성공률 = success(+1) + mega(+2) 총합 — 화면 표시값(EnhanceSlotCard)과 동일. 감사로그·토스트가
  // 노출확률과 일치하도록(감사 F4). 분기 판정은 아래에서 probs.success/mega/down을 개별 사용하므로 무영향.
  const effBp = probs.success + probs.mega;

  const rolled = (rngBp ?? rollBp)();
  let outcome: ResolveOutcome;
  let toLevel: number;
  // 순서: mega(0..mega) → success(...) → down(...) → hold(...).
  // mega는 success 안에서 분리된 분량이므로 success보다 먼저 판정.
  if (rolled < probs.mega) {
    outcome = 'mega';
    toLevel = fromLevel + 2;
  } else if (rolled < probs.mega + probs.success) {
    outcome = 'success';
    toLevel = fromLevel + 1;
  } else if (rolled < probs.mega + probs.success + probs.down) {
    outcome = 'down';
    toLevel = levelAfterFail(fromLevel);
  } else {
    outcome = 'hold';
    toLevel = fromLevel;
  }

  // ── RT2: 단일 원자 multi-CTE write. 모든 CTE가 `from j`로 게이팅 →
  //    j(조건부 전이)가 0행이면 전부 no-op(멱등). 단일 문 = 원자성. ──
  const w = (await db.execute(sql`
    with j as (
      update enhancement_jobs
      set status = 'completed'
      where id = ${jid}::bigint and status = 'running'${ownerCondRt2}
        and complete_at = ${completeAtTxt}::timestamptz
      returning user_id, user_equipment_id, server_id
    ),
    ue as (
      update user_equipment u
      set enhance_level = ${toLevel},
          max_enhance_level = greatest(u.max_enhance_level, ${toLevel}),
          max_enhance_reached_at = case
            when ${toLevel} > u.max_enhance_level then now()
            else u.max_enhance_reached_at end
      from j
      where u.id = j.user_equipment_id
      returning u.id
    ),
    lg as (
      insert into enhancement_logs
        (user_id, server_id, user_equipment_id, catalog_item_id, from_level, to_level, result,
         base_rate_bp, effective_rate_bp, elapsed_ms, duration_ms, reduced_ms, rolled, overdue_ms)
      select j.user_id, j.server_id, j.user_equipment_id, ${catalogItemId}, ${fromLevel}, ${toLevel},
             ${outcome}::enhance_result, ${baseRateBp}, ${effBp}, ${elapsedMs}::bigint,
             ${durationMs}::bigint, ${reducedMs}::bigint, ${rolled}, ${overdueMs}::bigint
      from j
      returning id
    )
    -- 칭호 판정용 강화 누적(0219)은 enhancement_logs insert 트리거가 같은 문장에서 반영한다(0220).
    select (select count(*) from j)::int as applied
  `)) as unknown as Row[];

  if (Number(w[0]?.applied ?? 0) === 0) {
    throw new EnhanceError('JOB_NOT_FOUND'); // 동시 정산 패자/이미 처리 → 멱등 no-op
  }

  // 푸시 알림은 '결과 시점' 아닌 'complete_at 도달 시점'(=최대확률)에 cron이 처리(2026-05-26).
  // resolveEnhance는 결과 트랜잭션만 담당, 알림 책임 없음.
  //
  // 리더보드·세금·도감·업적 사후처리는 applyEnhancePostEffects로 분리(2026-08-20 감사) —
  // 전부 "커밋 후 best-effort"인데 응답 경로에서 await되어 강화 수령 p95를 16왕복 키우고
  // 있었다. 호출부(서버 액션)가 after()로 응답 뒤에 실행한다. resolveEnhance 안에서
  // after()를 부르지 않는 이유: Vitest가 이 함수를 직접 호출한다(요청 컨텍스트 밖 throw).

  return {
    jobId,
    userEquipmentId,
    outcome,
    fromLevel,
    toLevel,
    effectiveRateBp: effBp,
    slotLane: Number(job.slot_lane),
    userId: String(job.user_id),
    serverId: Number(job.job_server_id),
    catalogItemId,
    resolvedAt: now,
  };
}

/**
 * 강화 정산 사후처리 — 전부 best-effort(실패해도 강화 결과 불변, cron 백스톱).
 * 호출: 서버 액션이 응답 후 after(() => applyEnhancePostEffects(r))로. 순서 의존 없음.
 * 토스트 순위(getMyRanksBeforeAfter)는 본인 장비를 직접 재계산하므로 이 지연과 무관하다.
 */
export async function applyEnhancePostEffects(r: ResolveResult): Promise<void> {
  const { userId, serverId, catalogItemId, fromLevel, toLevel, outcome } = r;
  // 송편 적립 국면 판정용 시각 = 판정 시각(resolvedAt). after()·앞선 사후처리 지연으로 마감 경계에서 순위엔 들고 송편은 0이 되지 않게(2026-09-23).
  const postAt = new Date(r.resolvedAt);

  // 리더보드 증분 갱신(v2) — 레벨이 변했을 때만(성공·메가·하락). 유저 1명 스코프 재계산.
  if (toLevel !== fromLevel) {
    try {
      await refreshEnhanceMetrics(userId, serverId);
    } catch {
      // cron 백스톱.
    }
  }

  // 순간 칭호(2026-11-04, 숨김) — 0.5% 이하 성공 · 정확히 +404 · 자정 정각 1초 안 수령. 시각은 판정 시각(resolvedAt).
  try {
    await grantEnhanceMomentTitles({ userId, serverId, outcome, fromLevel, toLevel, effectiveRateBp: r.effectiveRateBp, resolvedAt: postAt });
  } catch (e) {
    console.warn('[enhance.resolve] 순간 칭호 지급 실패', e);
  }

  // 장비 칭호 즉시 확인(2026-11-06) — 장착 중인 장비의 단계가 바뀌면(오름·내림 모두: 같은 단계 맞춤 칭호) 바로 발견.
  // 장착 안 한 장비면 결과가 같아 원장 변화 없음. 함수 안에서 실패를 삼킨다.
  if (toLevel !== fromLevel) await grantEquipmentTitles(userId, serverId);

  // 길드 세금 누적(GUILD §5.5) — 성공/mega(레벨 상승) 시 거주 구역에 도달레벨 포인트.
  if (toLevel > fromLevel) {
    try {
      await accrueResidenceTax(userId, serverId, toLevel);
    } catch {
      // 세금 누적 실패는 무시(강화 결과 보존).
    }
    // 해방(아이템 챔피언) 즉시 반영 — 이 아이템 파티션만 부분 재계산(보유자 소수라 저비용).
    try {
      await rebuildCodexChampionsForItem(serverId, catalogItemId);
    } catch {
      // 부분 재계산 실패 무시(cron 백스톱).
    }
    // 한가위 송편(2026-09, lib/game/chuseok) — 성공·mega마다 도달 단계만큼 적립. 기간 밖이면 0,
    // 같은 잡은 원장 ref로 한 번만. 실패해도 강화 결과 불변(값을 남겨 수동 적립 가능).
    try {
      await accrueSongpyeon({ userId, serverId, jobId: r.jobId, level: toLevel, at: postAt });
    } catch (e) {
      console.error(`[enhance.resolve] 송편 적립 실패 job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} at=${postAt.toISOString()}`, e);
      // 무음 실패 방지(2026-09-23 감사) — 어드민 오류 화면에서 보이게. 수동 적립 근거(job·level·at)는 위 로그.
      try {
        await recordError({ kind: 'chuseok-accrue', message: `job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} ${(e as Error)?.message ?? ''}` });
      } catch {
        // 기록 실패는 무시.
      }
    }
    // 할로윈 사탕(2026-10, lib/game/halloween) — 송편과 같은 적립식(성공·mega마다 도달 단계만큼). 기간 밖이면 0(쿼리 없음).
    try {
      await accrueCandy({ userId, serverId, jobId: r.jobId, level: toLevel, at: postAt });
    } catch (e) {
      console.error(`[enhance.resolve] 사탕 적립 실패 job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} at=${postAt.toISOString()}`, e);
      try {
        await recordError({ kind: 'halloween-accrue', message: `job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} ${(e as Error)?.message ?? ''}` });
      } catch {
        // 기록 실패는 무시.
      }
    }
    // 크리스마스 오너먼트(2026-12, lib/game/christmas) — 사탕과 같은 적립식. 기간 밖이면 0(쿼리 없음).
    try {
      await accrueOrnament({ userId, serverId, jobId: r.jobId, level: toLevel, at: postAt });
    } catch (e) {
      console.error(`[enhance.resolve] 오너먼트 적립 실패 job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} at=${postAt.toISOString()}`, e);
      try {
        await recordError({ kind: 'christmas-accrue', message: `job=${String(r.jobId)} user=${userId} server=${serverId} level=${toLevel} ${(e as Error)?.message ?? ''}` });
      } catch {
        // 기록 실패는 무시.
      }
    }
  }

  // 강화 업적 — 개인 최초 달성 기준(초월과 동일, 2026-07-15): 새 100단위 경계가 본인 전 장비를
  // 통틀어 처음일 때만 길드/월드 피드에 발표. mega(+2)로 100을 건너뛰어도 경계 통과로 포착.
  if (
    (outcome === 'success' || outcome === 'mega') &&
    Math.floor(toLevel / 100) > Math.floor(fromLevel / 100)
  ) {
    try {
      // 이 장비 행은 이미 toLevel로 갱신됨 — 이전 개인 최고 = (다른 장비 최고) vs fromLevel.
      const [best] = (await db.execute(sql`
        select coalesce(max(enhance_level), 0)::int as m
        from user_equipment
        where user_id = ${userId}::uuid and server_id = ${serverId}
          and catalog_item_id <> ${catalogItemId}
      `)) as unknown as { m: number }[];
      const prevBest = Math.max(best?.m ?? 0, fromLevel);
      if (Math.floor(toLevel / 100) > Math.floor(prevBest / 100)) {
        const milestone = Math.floor(toLevel / 100) * 100;
        const [ci] = (await db.execute(
          sql`select name from catalog_items where id = ${catalogItemId} limit 1`,
        )) as unknown as { name: string }[];
        await logMemberAchievement(userId, serverId, {
          action: 'achv_enhance',
          detail: { item: ci?.name ?? '장비', level: milestone },
        });
        await logWorldEvent(serverId, 'enhance', { item: ci?.name ?? '장비', level: milestone }, {
          actorUserId: userId,
        });
        // 이정표 보상 우편(2026-07-15) — 피드 발화와 1:1(개인 최초 게이트가 1회 보장).
        await sendMilestoneMail(userId, serverId, 'enhance', milestone);
      }
    } catch (e) {
      // 업적 기록 실패는 강화 정산 자체를 막지 않는다. 다만 이 블록엔 이정표 보상 우편이 들어 있고
      // 게이트(max_enhance_level)는 RT2에서 이미 갱신된 뒤라, 조용히 넘기면 보상이 영구 유실된다
      // (2026-08-11). 수동 보상에 필요한 값을 남긴다.
      console.error(
        `[enhance.resolve] 업적·이정표 처리 실패 job=${String(r.jobId)} user=${userId} level=${toLevel}`,
        e,
      );
    }
  }
}
