// PROFILE v3 — create-character-v3 호출 헬퍼. **라이브 발주 단일 경로**(drainQueue: submit after() + cron profile-poll).
// 흐름: 랜덤 외형(appearance-v3) → Claude 조합(compose-v3) → create-character-v3 POST.
// 폴링/다운로드/미러링은 pipeline.ts의 rotation_urls 처리를 재사용(v3도 동일 GET 사용).
import 'server-only';

import { and, eq, inArray, lt, or, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { profileGenerationJobs } from '@/lib/db/schema/avatar';
import { CATALOG_ITEMS } from '@/lib/game/equipment/catalog';
import { PROFILE_GEN_PER_KEY } from '@/lib/game/balance';

import { composeV3Description } from './compose-v3';
import { pickRandomAppearance, type Appearance } from './appearance-v3';
import { weaponKindOf } from '@/lib/game/equipment/weapon-kind';
import { markFailedAndRefund } from './pipeline';
import { generationAgeMin } from './gen-age';
import { exhaustedPixellabKeyIdxs } from './pixellab-balance';
import { configuredPixellabKeyIdxs, nextPixellabKeyIdx, pixellabKeyByIdx, profileGenConcurrency } from './pixellab-keys';
import type { ProfileGender } from './refs';

const WORN_BY_KEY = new Map(CATALOG_ITEMS.map((c) => [c.key, c.wornDesc ?? c.art]));
const wornOf = (key: string | undefined): string => (key ? (WORN_BY_KEY.get(key) ?? key) : '');

const PIXELLAB_BASE = 'https://api.pixellab.ai/v2';
// 확정: 256 정사각(최대 area·디테일·기존 정사각 아바타 통합) + 전신은 프롬프트 강제.
const V3_SIZE = 256;

/**
 * queued 상태 상한(분, createdAt 기준) — **줄 서 있는 시간**의 예산이다(감사 P2).
 * createCharacterV3가 hang(throw 아님)하면 oldest queued가 매 tick 재픽업되며 큐 전체를
 * head-of-line 차단 + 활성잡 unique로 그 유저 영구락·escrow 동결. 1시간 초과 시 fail+환불해 큐 진행.
 *
 * ⚠ downloading의 PROFILE_GEN_TIMEOUT_MIN(20분)과 **대칭이 아니다** — 그쪽은 발주 시각부터 재는
 * 생성 소요 예산이라 기준 시각도 재는 대상도 다르다(gen-age.ts). 예전 주석이 둘을 대칭이라
 * 적어 둔 탓에 downloading이 created_at으로 재고 있었고, 큐 대기가 20분을 넘기면 발주 직후
 * 즉시 타임아웃되는 결함이 있었다(2026-08-12 감사).
 */
const QUEUED_TIMEOUT_MIN = 60;

/**
 * starting 상태 상한(분, **발주 시각** 기준 — gen-age.ts). 이 상태는 createCharacterV3 한 번,
 * 즉 Claude 합성 + Pixellab POST가 끝나기를 기다리는 구간이라 정상이면 수십 초다. 5분은 그 호출이
 * 매달린(hang) 경우만 걸리는 넉넉한 값. 큐 대기(QUEUED_TIMEOUT_MIN)와 기준·대상이 모두 다르다.
 */
const STARTING_TIMEOUT_MIN = 5;

/**
 * drainQueue 한 번의 벽시계 예산(ms). 크론(profile-poll)의 maxDuration 90초를 drain과
 * pollAndProcessDownloading(5건)이 나눠 쓴다 — 폴링 쪽이 건당 다운로드·vision·업로드로 더 무거워
 * 절반 이상을 남긴다.
 *
 * ⚠ 검사는 **각 건 시작 전**에만 하므로 실제 소요는 예산 + 진행 중이던 한 건만큼 넘칠 수 있다.
 * 정확한 상한이 아니라 "무한정 돌지 않게" 하는 장치다. 남은 큐는 다음 tick(2분)이 이어받고,
 * 넘긴 사실은 budgetHit으로 응답에 실린다.
 */
const DRAIN_BUDGET_MS = 35_000;

export interface CreateV3Input {
  gender: ProfileGender;
  /** 카탈로그 키(이미지·로어 로드용) — compose가 비전+로어로 사용. */
  weaponKey?: string;
  armorKey?: string;
  accessoryKey?: string;
  /** 키 없거나 카탈로그 미존재 시 텍스트 폴백(시그니처 묘사). */
  weapon?: string;
  armor?: string;
  accessory?: string;
  /** 미지정 시 성별 풀에서 랜덤 부여. */
  appearance?: Appearance;
  /** Pixellab 키 인덱스(1|2). 미지정 시 1. ⚠️ 폴링/다운로드도 같은 키 필수. */
  keyIdx?: number;
}

export interface CreateV3Result {
  characterId: string;
  backgroundJobId: string | null;
  /** 실제 전달한 description(재현·검수 컨텍스트용 저장). */
  description: string;
  appearance: Appearance;
  /** 생성에 사용한 키 인덱스(잡 options에 기록 → 이후 단계 동일 키). */
  keyIdx: number;
}

/**
 * v3 캐릭터 생성 요청. 외형 랜덤 + Claude(비전+로어) 조합 + POST /create-character-v3.
 * 옵션 고정: 256×256 · high detail · outline=lineless · enhance_prompt OFF · no_background.
 * (lineless = 검은 외곽선 제거(사용자 선호), high detail = 디테일, 256 = 정사각 통합.)
 * 실패(키 없음·API 오류) throw.
 */
export async function createCharacterV3(input: CreateV3Input): Promise<CreateV3Result> {
  const keyIdx = input.keyIdx ?? 1;
  const key = pixellabKeyByIdx(keyIdx);

  const appearance = input.appearance ?? pickRandomAppearance(input.gender, weaponKindOf(input.weaponKey));
  const description = await composeV3Description({
    gender: input.gender,
    appearance,
    weaponKey: input.weaponKey,
    armorKey: input.armorKey,
    accessoryKey: input.accessoryKey,
    weapon: input.weapon,
    armor: input.armor,
    accessory: input.accessory,
  });

  const res = await fetch(`${PIXELLAB_BASE}/create-character-v3`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      description,
      image_size: { width: V3_SIZE, height: V3_SIZE },
      detail: 'high detail',
      outline: 'lineless',
      enhance_prompt: false,
      no_background: true,
    }),
  });
  if (!res.ok) {
    const t = (await res.text()).slice(0, 300);
    throw new Error(`create-character-v3 HTTP ${res.status}: ${t}`);
  }
  const j = (await res.json()) as { character_id: string; background_job_id?: string };
  return {
    characterId: j.character_id,
    backgroundJobId: j.background_job_id ?? null,
    description,
    appearance,
    keyIdx,
  };
}

// drainQueue 동시성 클레임 직렬화용 advisory lock 키(임의 상수, 프로필 생성 전용).
const DRAIN_LOCK_KEY = 49_270_015;

type ClaimedJob = {
  id: bigint;
  userId: string;
  options: unknown;
  equipmentSnapshot: unknown;
  /** 클레임 시 배정된 Pixellab 키(1|2) — 이후 발주·폴링·다운로드 모두 이 키. */
  keyIdx: number;
};

/**
 * 슬롯 1개 원자 선점 — advisory lock으로 전 클레임을 전역 직렬화(외부 I/O 없이 빠름).
 * **키별 상한(PER_KEY)** 하에 여유 있는(덜 바쁜) 키를 골라 배정. 두 키 모두 가득이면 null.
 * 가장 오래된 queued 1건을 queued→starting으로 전이하며 options.pixellabKeyIdx=배정키 기록
 * (starting도 키별 카운트에 잡히도록). starting은 poll(downloading만) 대상 아님 → 안전.
 */
async function claimSlot(skipKeys: ReadonlySet<number> = new Set()): Promise<ClaimedJob | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${DRAIN_LOCK_KEY})`);
    // 키별 활성(starting+downloading) 카운트 — options.pixellabKeyIdx 없으면 key1(레거시 정합).
    const rows = (await tx.execute(sql`
      select coalesce((options->>'pixellabKeyIdx')::int, 1) as k, count(*)::int as n
      from profile_generation_jobs
      where status in ('starting', 'downloading')
      group by 1
    `)) as unknown as Array<{ k: number; n: number }>;
    const byKey: Record<number, number> = {};
    for (const r of rows) byKey[Number(r.k)] = Number(r.n);

    // 여유 있는 키 중 가장 덜 바쁜 키 배정. 없으면 전 키 가득 → 대기.
    let target = 0;
    let best = Infinity;
    let tie = false;
    // 이 배포에 설정된 키만 돈다(key2·key3는 env가 있을 때만 — pixellab-keys.ts). 인덱스가 1,3처럼 비어도 된다.
    // 다 쓴 키(잔여 생성·충전 잔액 모두 바닥, pixellab-balance.ts)는 뺀다 — 전부 바닥이면 종전처럼 전부 쓴다
    // (대기열에 묶어 두면 60분 뒤 스윕 환불이라, 바로 실패·환불하는 편이 낫다).
    const configured = configuredPixellabKeyIdxs();
    const usable = configured.filter((k) => !skipKeys.has(k));
    const pool = usable.length > 0 ? usable : configured;
    for (const k of pool) {
      const n = byKey[k] ?? 0;
      if (n >= PROFILE_GEN_PER_KEY) continue;
      if (n < best) {
        best = n;
        target = k;
        tie = false;
      } else if (n === best) {
        tie = true;
      }
    }
    if (target === 0) return null;
    // 동률이면 마지막 배정 키의 **다음 키**로 교대 — 한산할 때 key1 편중을 없애 키들의
    // 사용량(과금·쿼터)을 고르게 유지한다. 판정은 options.pixellabClaimedAt(배정 시각) 우선.
    // 다음 키가 가득 찼으면(동률 집합 밖) 그 다음으로 넘어간다 — 동률 최소값을 가진 키 중에서 고른다.
    if (tie) {
      const lastRows = (await tx.execute(sql`
        select coalesce((options->>'pixellabKeyIdx')::int, 1) as k
        from profile_generation_jobs
        where options ? 'pixellabKeyIdx'
        order by coalesce((options->>'pixellabClaimedAt')::bigint, 0) desc, created_at desc
        limit 1
      `)) as unknown as Array<{ k: number }>;
      const lastKey = Number(lastRows[0]?.k ?? 0);
      const idxs = configuredPixellabKeyIdxs();
      let cand = nextPixellabKeyIdx(lastKey);
      for (let s = 0; s < idxs.length; s++) {
        if ((byKey[cand] ?? 0) === best && pool.includes(cand)) break;
        cand = nextPixellabKeyIdx(cand);
      }
      target = cand;
    }

    const [job] = await tx
      .select({
        id: profileGenerationJobs.id,
        userId: profileGenerationJobs.userId,
        options: profileGenerationJobs.options,
        equipmentSnapshot: profileGenerationJobs.equipmentSnapshot,
      })
      .from(profileGenerationJobs)
      .where(eq(profileGenerationJobs.status, 'queued'))
      .orderBy(profileGenerationJobs.createdAt)
      .limit(1);
    if (!job) return null;

    // queued→starting 조건부 전이 + 배정 키 기록(락 하 단독 실행이나 방어적 status 조건).
    const newOptions = {
      ...(job.options as Record<string, unknown>),
      pixellabKeyIdx: target,
      // 교대 배정의 "마지막 배정" 판정 기준 **이자** downloading 타임아웃의 기산점(gen-age.ts).
      // 지우거나 이름을 바꾸면 타임아웃이 created_at 폴백으로 돌아가 큐 대기를 다시 잠식한다.
      pixellabClaimedAt: Date.now(),
    };
    const claimed = await tx
      .update(profileGenerationJobs)
      .set({ status: 'starting', options: newOptions })
      .where(and(eq(profileGenerationJobs.id, job.id), eq(profileGenerationJobs.status, 'queued')))
      .returning({ id: profileGenerationJobs.id });
    if (claimed.length === 0) return null;
    // options는 갱신본(newOptions)으로 반환 — launchJob이 구 options를 펼쳐 덮어쓰면
    // pixellabClaimedAt이 유실돼 교대 배정 판정이 created_at 폴백에만 의존하게 된다.
    return { ...job, options: newOptions, keyIdx: target };
  });
}

/**
 * 선점(starting)한 잡 실제 발주 — createCharacterV3(Pixellab POST) → 'downloading' 갱신.
 * 락 밖에서 호출(느린 외부 I/O). 실패 시 markFailedAndRefund(환불+우편). starting 잔여 방지.
 */
async function launchJob(job: ClaimedJob): Promise<{ ok: boolean; reason?: string }> {
  const gender = (job.options as { gender: ProfileGender }).gender;
  const eqs = job.equipmentSnapshot as {
    weaponKey?: string;
    armorKey?: string;
    accessoryKey?: string;
  };
  try {
    // 배정 키(claimSlot에서 키별 부하로 선택) — 이후 폴링/다운로드도 같은 키 사용.
    const keyIdx = job.keyIdx;
    const out = await createCharacterV3({
      gender,
      keyIdx,
      // 키 우선(compose가 비전+로어 로드) + wornDesc 텍스트 폴백.
      weaponKey: eqs.weaponKey,
      armorKey: eqs.armorKey,
      accessoryKey: eqs.accessoryKey,
      weapon: wornOf(eqs.weaponKey),
      armor: wornOf(eqs.armorKey),
      accessory: wornOf(eqs.accessoryKey),
    });
    // ⚠ starting일 때만 전이 — 이 파이프라인의 다른 전이와 같은 claim-first다. 조건 없이 덮어쓰면
    // **환불된 잡이 되살아난다**: 정체 스윕은 락 밖에서 돌고 이 발주도 락 밖이라, 발주 중(위
    // createCharacterV3는 Claude 합성까지 포함해 수십 초 걸린다)에 스윕이 이 잡을 failed+환불
    // 처리할 수 있다. 그 뒤 downloading으로 되돌려 놓으면 acceptJob이 정상 통과시켜 유저가
    // 다이아를 돌려받고 아바타까지 받는다.
    const applied = await db
      .update(profileGenerationJobs)
      .set({
        status: 'downloading',
        pixellabCharacterId: out.characterId,
        pixellabBackgroundJobId: out.backgroundJobId,
        // 실제 전달한 v3 description으로 덮어씀(재현·AI검수 컨텍스트). 외형 랜덤값·키 인덱스는 options에 기록.
        descriptionPrompt: out.description,
        options: { ...(job.options as Record<string, unknown>), v3Appearance: out.appearance, pixellabKeyIdx: out.keyIdx },
      })
      .where(and(eq(profileGenerationJobs.id, job.id), eq(profileGenerationJobs.status, 'starting')))
      .returning({ id: profileGenerationJobs.id });
    if (applied.length === 0) {
      // 이미 종단(스윕이 환불 완료) — 되살리지 않는다. 환불은 그쪽이 이미 했으므로 여기선 하지 않는다.
      // Pixellab 캐릭터는 과금된 채 고아로 남으므로 추적할 수 있게 남긴다.
      console.error(
        `[profile-v3] launch raced sweep — job ${job.id} already terminal, orphan pixellab character ${out.characterId}`,
      );
      return { ok: false, reason: 'raced-sweep' };
    }
    return { ok: true };
  } catch (e) {
    const reason = (e as Error).message;
    await markFailedAndRefund(job.id, job.userId, `v3 launch: ${reason}`);
    return { ok: false, reason };
  }
}

/**
 * 대기열 드레인 — 여유 슬롯(CONCURRENCY - 활성)만큼 queued를 발주. **라이브 발주 단일 경로**
 * (submit 직후 after() + cron profile-poll 양쪽에서 호출). 순서:
 *  1. 정체 스윕 — queued/starting이 타임아웃 초과면 fail+환불(head-of-line 차단·escrow 동결 방지).
 *  2. 클레임+발주 루프 — claimSlot(락)으로 slot 선점 후 launchJob(락 밖). null이면 종료.
 * advisory lock이 동시 호출(다중 submit·cron 겹침)을 직렬화해 CONCURRENCY 하드 캡 보장.
 */
export async function drainQueue(): Promise<{
  launched: number;
  failed: number;
  swept: number;
  /** 예산에 걸려 남은 일을 다음 tick으로 넘겼는지 — 조용한 절단이 되지 않도록 응답에 싣는다. */
  budgetHit: boolean;
}> {
  if (!process.env.PIXELLAB_API_KEY) throw new Error('PIXELLAB_API_KEY missing');

  const started = Date.now();
  const overBudget = () => Date.now() - started > DRAIN_BUDGET_MS;
  let budgetHit = false;

  // 1. 정체 스윕 — queued(픽업 전 hang)·starting(발주 중 crash로 downloading 전이 실패)이
  //    타임아웃 초과 시 fail+환불. starting은 슬롯·유저락을 잡으므로 방치 시 큐 정체.
  const now = Date.now();
  const stale = await db
    .select({ id: profileGenerationJobs.id, userId: profileGenerationJobs.userId, status: profileGenerationJobs.status, createdAt: profileGenerationJobs.createdAt, options: profileGenerationJobs.options })
    .from(profileGenerationJobs)
    .where(
      // queued만 60분 창으로 거른다 — starting을 created_at으로 거르면 "생성 3분 만에 클레임돼
      // hang한 잡"이 60분까지 스윕 대상에 못 들어와 5분 타임아웃이 사실상 죽는다(전수 감사
      // 2026-08-21: 그동안 다이아 동결 + 활성잡 UNIQUE로 재생성 차단 + 슬롯 점유).
      // starting의 나이 판정은 아래 generationAgeMin(STARTING_TIMEOUT_MIN)이 전담한다.
      or(
        and(
          eq(profileGenerationJobs.status, 'queued'),
          lt(profileGenerationJobs.createdAt, new Date(now - QUEUED_TIMEOUT_MIN * 60_000)),
        ),
        eq(profileGenerationJobs.status, 'starting'),
      ),
    );
  let swept = 0;
  for (const s of stale) {
    // 스윕 한 건이 트랜잭션 + 우편 + 푸시라, 정체가 쌓여 있으면 여기서 예산을 다 태울 수 있다.
    if (overBudget()) {
      budgetHit = true;
      break;
    }
    // starting은 **발주에 걸린 시간**만 재야 한다 — created_at으로 재면 큐에서 오래 기다린 잡이
    // 배정되자마자 스윕 대상이 되어, 정상 발주 중인 잡을 환불 처리한다(위 launchJob의 claim-first가
    // 되살아남은 막지만, 애초에 그 경합을 만들지 않는 편이 낫다 — Pixellab 과금이 버려진다).
    if (s.status === 'starting' && generationAgeMin(s.options, s.createdAt, now) < STARTING_TIMEOUT_MIN) {
      continue;
    }
    // 한 건의 실패(지갑 부재 등)가 스윕 루프 전체 — 나아가 발주까지 — 죽이지 않게 격리.
    try {
      await markFailedAndRefund(s.id, s.userId, `${s.status} timeout/stall`);
      swept += 1;
    } catch (e) {
      console.error('[profile-v3] sweep refund failed', String(s.id), e);
    }
  }

  // 2. 여유 슬롯만큼 발주(최대 전체 상한회 — 클레임이 null이면 조기 종료).
  let launched = 0;
  let failed = 0;
  const maxLaunch = profileGenConcurrency();
  // 다 쓴 키는 이번 드레인의 새 배정에서 뺀다(잔액 1분 캐시). 진행 중 잡은 원래 키로 계속 폴링된다.
  const skipKeys = await exhaustedPixellabKeyIdxs();
  if (skipKeys.size > 0) console.warn(`[profile-v3] 사용량 바닥 키 배정 제외: key${[...skipKeys].join(',key')}`);
  for (let i = 0; i < maxLaunch; i++) {
    // 발주 한 건이 Claude 합성(이미지 3장 vision) + Pixellab POST라 수십 초가 걸린다.
    // 상한(키당 4 × 키수)까지 무조건 돌면 크론 maxDuration을 넘겨 함수가 잘리고, 그 순간
    // POST가 이미 나간 잡은 과금된 채 고아가 된다. 남은 큐는 다음 tick(2분)이 이어받는다.
    if (overBudget()) {
      budgetHit = true;
      break;
    }
    const job = await claimSlot(skipKeys);
    if (!job) break; // 여유 없음 or 큐 빔
    const r = await launchJob(job);
    if (r.ok) launched += 1;
    else failed += 1;
  }
  if (budgetHit) {
    console.warn(
      `[profile-v3] drain budget hit after ${Date.now() - started}ms — swept=${swept} launched=${launched}, 나머지는 다음 tick`,
    );
  }
  return { launched, failed, swept, budgetHit };
}
