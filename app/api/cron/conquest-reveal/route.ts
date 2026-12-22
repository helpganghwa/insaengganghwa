/**
 * 점령전 소유권 **정밀 자정 공개** cron(2026-09-05) — 23:57·23:58 KST에 떠서 서버 시계로 00:00:00 KST까지
 * 기다렸다가 정각에 revealConquest를 실행한다. 연대기·리플레이는 날짜 게이트(kst_day < 오늘)로 정각에
 * 열리는데 소유권·전투 결과는 자정 크론의 기동 지연(실측 16초~3분)만큼 늦어 화면이 어긋나던 문제의 해소.
 *  - 백스톱은 그대로 conquest-chronicle(00시대 5분 간격). revealConquest는 전투별 조건부 플립(published_at
 *    IS NULL)+행잠금이라 두 크론이 겹쳐도 1회만 적용된다. 방치 판정은 공개 직후 여기서 전투일당 1회(0243),
 *    수비 이월·연대기 생성은 백스톱이 맡는다.
 *  - 크론이 자정 이후에 떴으면 기다리지 않고 즉시 공개(현행과 같은 정확도). 창 밖(정각까지 270초 초과) 호출은 no-op.
 *  - 공개 직후 세율 재계산·월드 피드 무효화까지 같이 해, 소유권만 바뀌고 세율은 바닥값(1)인 창을 줄인다.
 * 인증: CRON_SECRET Bearer — isCronAuthorized. 하트비트는 등재하지 않는다(공개 경로의 dead-man은 백스톱 크론이 담당).
 */
import { revalidateTag } from 'next/cache';

import { isCronAuthorized } from '@/lib/auth/cron-auth';
import { revealConquest, markAbandonedZones } from '@/lib/game/guild/conquest/run';
import { syncHistoryEras } from '@/lib/game/history/loaders';
import { syncThroneTexts, THRONE_SERVER_IDS } from '@/lib/game/history/throne-store';
import { recalcTaxBonus } from '@/lib/game/guild/tax';
import { openServerIds } from '@/lib/game/server-list';
import { kstDateString, msUntilNextKstMidnight } from '@/lib/kst';
import { grantConquestSoloTitles } from '@/lib/game/titles/conquest-grants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 정각까지 이만큼 이상 남았으면 기다리지 않는다(창 밖 호출·오발화 보호, 함수 제한 300s 안). */
const MAX_WAIT_MS = 270_000;
/** 자정 직후 이 시간 안에 떴으면(기동 지연) 즉시 공개. 그보다 늦으면 백스톱에 맡긴다. */
const LATE_WINDOW_MS = 5 * 60_000;
/** 공개 뒤 작업을 시작할 때 남아 있어야 하는 시간 — 칭호 집계(수 초)·시대 요약(AI 호출, 수십 초). */
const TITLE_RESERVE_MS = 30_000;
const ERA_RESERVE_MS = 90_000;
/** 정각 통과 보장 여유 — 타이머 조기 발화·시계 오차 대비. */
const GUARD_MS = 150;

const kstClock = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return new Response('forbidden', { status: 403 });
  const firedAt = Date.now();
  const wait = msUntilNextKstMidnight(new Date(firedAt));
  // wait는 '다음 자정까지'라 자정 직후 기동은 ≈24h로 나온다 — 그 경우가 '지연 기동, 즉시 공개'.
  const lateStart = wait > 24 * 60 * 60_000 - LATE_WINDOW_MS;
  if (!lateStart && wait > MAX_WAIT_MS) {
    return Response.json({ ok: true, skipped: 'too-early', waitMs: wait, firedAt: kstClock(firedAt), kind: 'conquest-reveal' });
  }
  if (!lateStart) await new Promise((r) => setTimeout(r, wait + GUARD_MS));
  const revealAt = Date.now();
  // 전투일 = 방금 지난 KST 날짜(정각 기준 1분 전).
  const battleDay = kstDateString(new Date(revealAt - 60_000));
  const results: { serverId: number; revealed?: number; mailed?: number; abandoned?: number; error?: string }[] = [];
  for (const sid of await openServerIds()) {
    try {
      const rev = await revealConquest(sid, battleDay);
      // 방치 판정은 **공개 직후 여기서 1회**(0243, 2026-10-15) — 전투일당 한 번만 돌고(servers.abandon_judged_day)
      // 백스톱 틱의 재호출은 건너뛴다. 자정 뒤 길드 탈퇴 등으로 집행관이 빈 구역이 전날 방치로 소급되던
      // 사고(10-14 잊힌 숲길)를 막는다. 판정이 돌았으면 플래그 변화가 있을 수 있어 세율도 다시 계산한다.
      const ab = await markAbandonedZones(sid, battleDay).catch((e: unknown) => {
        console.warn('[conquest-reveal] markAbandonedZones', e);
        return { abandoned: 0, skipped: true };
      });
      if (rev.revealed > 0 || !ab.skipped) {
        await recalcTaxBonus(sid).catch((e: unknown) => console.warn('[conquest-reveal] recalcTaxBonus', e));
        revalidateTag(`world-feed:s${sid}`, 'max');
      }
      results.push({ serverId: sid, revealed: rev.revealed, mailed: rev.mailed, abandoned: ab.abandoned });
    } catch (e) {
      console.error('[conquest-reveal] server', sid, e);
      results.push({ serverId: sid, error: (e as Error).message });
    }
  }
  // 단신 활약 칭호(2026-11-04, 숨김 — 혈혈단신·최후의 보루) — 모든 서버의 공개·방치 판정·세율이 끝난 **뒤에** 준다(집계가
  // 무거워 정각 공개를 밀지 않게). 직접 공개한 서버만. 실패하면 다음 틱에서 다시 돌지 않으니 로그를 보고 scripts/backfill-titles-u17.ts로 메운다.
  // 시간 예산(11-16) — 정각까지 최대 270초를 자고 깨므로 남은 시간이 30초 남짓일 수 있다. 서버가 늘어 공개 뒤 작업이
  // 함수 제한(300초)에 걸리면 뒤 서버 몫이 끊긴다. 칭호는 백스톱(conquest-chronicle 00:05 틱)이 다시 주고,
  // 시대 요약은 다음 날 공개 때 사실표 해시 비교로 따라잡으므로 남은 시간이 모자라면 건너뛴다.
  const deadline = firedAt + maxDuration * 1000;
  const skipped: string[] = [];
  for (const r of results) {
    if (r.error || !r.revealed) continue;
    if (deadline - Date.now() < TITLE_RESERVE_MS) {
      skipped.push(`titles:s${r.serverId}`);
      continue;
    }
    await grantConquestSoloTitles(r.serverId, battleDay).catch((e: unknown) => console.warn('[conquest-reveal] 단신 활약 칭호', r.serverId, e));
  }
  // 역사 페이지 시대 요약(0202·0203) — 새 날이 공개됐으니 사실표가 바뀐 시대에 이야기꾼 제안을 쌓는다(적용은 어드민에서). 실패해도 공개는 유효.
  // ⚠ 두 틱 중 **한쪽만** 부른다(2026-09-21 ⑯). 이 크론은 23:57·23:58 두 틱이 각각 정각까지
  // 잤다가 같은 순간에 깨어나는데, 종전에는 둘 다 요약 AI를 불러 서버 수 × 2회가 나갔다.
  //  - 직접 공개한 틱(revealed>0)은 부른다 — 공개는 조건부 플립이라 둘 중 하나만 해당된다.
  //  - 아무도 공개하지 못한 경우도 있다: 같은 정각에 도는 conquest-chronicle(00:00 틱)이 먼저
  //    플립을 가져가면 두 틱 모두 revealed=0이다. 그때 요약이 통째로 빠지지 않도록 **앞 틱(57분)**
  //    이 맡는다. 뒤 틱이 플립을 이긴 드문 경우에만 두 번 불린다(결과는 같고 마지막 저장이 남는다).
  const isPrimaryTick = new Date(firedAt).getUTCMinutes() === 57;
  for (const r of results) {
    if (r.error) continue;
    if (!r.revealed && !isPrimaryTick) continue;
    if (deadline - Date.now() < ERA_RESERVE_MS) {
      skipped.push(`eras:s${r.serverId}`);
      continue;
    }
    await syncHistoryEras(r.serverId).catch((e: unknown) => console.warn('[conquest-reveal] syncHistoryEras', r.serverId, e));
  }
  // 왕좌의 계보 — 하루 한 번(앞 틱) 사실표가 바뀐 조각에 제안을 쌓는다. 정본은 운영자 적용 전까지 그대로.
  if (isPrimaryTick)
    for (const sid of THRONE_SERVER_IDS) {
      if (deadline - Date.now() < ERA_RESERVE_MS) {
        skipped.push(`thrones:s${sid}`);
        continue;
      }
      await syncThroneTexts(sid, { deadline }).catch((e: unknown) => console.warn('[conquest-reveal] syncThroneTexts', sid, e));
    }
  const ok = results.every((r) => !r.error);
  return Response.json(
    {
      ok,
      kind: 'conquest-reveal',
      battleDay,
      firedAt: kstClock(firedAt),
      revealAt: kstClock(revealAt),
      waitedMs: lateStart ? 0 : revealAt - firedAt,
      lateStart,
      results,
      skipped,
    },
    { status: ok ? 200 : 500 },
  );
}
