import 'server-only';

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

/**
 * 게임 변이 액션 어뷰징 방어 — Upstash Redis 슬라이딩 윈도우 (CLAUDE §1).
 *
 * **강등(fail-degraded)**: Upstash env 미설정 / Redis 장애 시 인메모리 창으로 내려간다
 * (제한 자체는 유지 — 결과·자원 무결성은 서버 RNG·원자 트랜잭션·멱등이 이미 보장하지만,
 * 채팅 도배는 레이트리밋 말고 막을 수단이 없다). 정확한 계정 단위 상한을 쓰려면
 * Vercel/`.env.local`에 `UPSTASH_REDIS_REST_URL`·`UPSTASH_REDIS_REST_TOKEN` 주입(.env.example 참조).
 *
 * 식별자 = userId(계정 단위). 윈도우는 정상 빠른 플레이는 통과, 봇 연타만 차단.
 */
export type RlBucket =
  | 'worldBoss' // 월드보스 액션(10-11 3차: 레이드 버킷과 분리)
  | 'worldBossPush' // 월드보스 신청·초대 푸시 쿨다운(10-11) — 키는 (원정대, 상대) 조합
  | 'enhance'
  | 'chuseok'
  | 'halloween'
  | 'christmas'
  | 'enhanceCancel'
  | 'enhancePreset'
  | 'expedition'
  | 'tower'
  | 'gacha'
  | 'inventory'
  | 'raid'
  | 'nickname'
  | 'mail'
  | 'checkin'
  | 'challenge'
  | 'battlepass'
  | 'friend'
  | 'guild'
  | 'shop'
  | 'profile'
  | 'profileEdit'
  | 'report'
  | 'support'
  | 'identity'
  | 'clientError'
  | 'chatSend'
  | 'chatBurst'
  | 'chatDelete'
  | 'whisperSend'
  | 'whisperBurst';

const WINDOWS: Record<RlBucket, [limit: number, window: `${number} s`]> = {
  enhance: [30, '10 s'],
  tower: [12, '10 s'], // 도전·장착 공용 — 전투 재생이 몇 초라 정상 플레이는 여유, 연타 봇 차단
  expedition: [20, '10 s'], // 보드 재동기 포함 전 액션 공용 — 정상 플레이 여유, 연타 봇 차단

  // 취소 전용 — 슬롯 전멸 사건(2026-07-06) 재발 가드(버그성 취소 루프 감속).
  // [8,'60s']는 슬라이딩 60초에 직전 취소 이력이 남아 6슬롯 연속 취소가 4~5번째에서
  // 막혔음(2026-07-13 CBT 피드백). 정상 상한 = 6슬롯 취소→재등록→재취소 회전까지
  // 여유 있게 30초 15회 — 루프 버그는 여전히 감속(분당 30 vs 정상 최대 ~12).
  enhanceCancel: [15, '30 s'],
  // 프리셋 적용 — 한 번에 최대 6칸을 취소·등록하므로 취소 버킷보다 더 드물게(정상은 하루 몇 번).
  enhancePreset: [6, '30 s'],
  gacha: [15, '10 s'],
  inventory: [40, '10 s'],
  raid: [30, '10 s'],
  nickname: [5, '60 s'],
  mail: [60, '10 s'],
  checkin: [10, '10 s'],
  // 도전 과제 수령 — 일회성 31건 유계라 느슨하게(연속 연타 = 정상 사용, 2026-07-15 CBT).
  challenge: [40, '10 s'],
  chuseok: [30, '10 s'],
  halloween: [30, '10 s'],
  christmas: [30, '10 s'],
  battlepass: [20, '10 s'],
  friend: [20, '10 s'], // 검색·요청·수락 스팸 방어
  guild: [20, '10 s'], // 기부·배치·가입·문양생성 자동화 방어
  shop: [20, '10 s'], // 무료수령·주문·상자구매 연타 방어
  profile: [30, '3600 s'], // 아바타 생성(Claude+Pixellab 고비용) — 시간당 30건(10→30, 2026-08-31 문의 #166: 정상 유저가 걸림. 거절 환불 반복 봇 방어선으로 유지)
  profileEdit: [30, '10 s'], // 대표 선택·방향 변경·삭제 연타 방어(저비용)
  report: [5, '60 s'], // 신고 스팸·reportCount 인플레이션 방어
  support: [5, '3600 s'], // 고객센터 문의 — 시간당 5건(스팸 방어)
  identity: [10, '600 s'], // 본인인증 검증 — 임의 ID 대량 전달로 포트원 조회 폭주 방어
  clientError: [30, '60 s'], // 무인증 공개 에러 수집 — IP당 분당 30(에러 버스트 허용+남용 방어)
  chatSend: [1, '5 s'], // 월드 채팅 쿨다운(0125) — 5초당 1회
  chatBurst: [12, '60 s'], // 월드 채팅 분당 상한 — 도배 방어
  chatDelete: [1, '5 s'], // 본인 메시지 삭제(0177) — 전송과 같은 5초 쿨다운(연속 삭제 도배·브로드캐스트 폭주 방어)
  // 귓속말(0155) — 1:1이라 전체 채팅보다 짧은 쿨다운(대화 리듬 유지). 도배 피해 범위가
  // 상대 1명이고 차단·나가기로 유저가 직접 끊을 수 있어 분당 상한은 넉넉히.
  whisperSend: [1, '2 s'],
  whisperBurst: [30, '60 s'],
  // 월드보스 참가 신청·초대 푸시 — 같은 원정대에 같은 사람이 10분 안에 다시 신청(취소→재신청 반복)하면 푸시만 생략(신청은 허용, 10-11 사용자).
  worldBoss: [30, '10 s'],
  worldBossPush: [1, '600 s'],
};

/**
 * Redis(분산) 유지 버킷 — 고비용 생성·어뷰징 민감·저빈도라 정확한 계정 단위 상한이 필요한 곳.
 * 나머지 고빈도 게임 버킷은 인스턴스 인메모리 창으로 처리(2026-07-21): Upstash 무료 50만
 * 커맨드/월을 게임 연타가 소진해 전체 fail-open되던 문제 해소(커맨드 ~95% 절감).
 * 인메모리는 인스턴스별 독립 창이라 상한이 인스턴스 수만큼 완화되지만, 목적이 봇 플러드
 * '감속'(무결성은 트랜잭션·멱등이 보장)이라 충분 — Fluid 인스턴스 재사용으로 실효성 있음.
 */
const REDIS_BUCKETS: ReadonlySet<RlBucket> = new Set<RlBucket>([
  'profile', // Claude+Pixellab 고비용 생성
  'identity', // 포트원 조회 폭주 방어
  'support',
  'report',
  'nickname',
  'chatSend', // 전서버 공개 채팅 — 정확한 쿨다운 필요
  'chatBurst',
  'chatDelete',
  'friend', // 친구 요청 살포 방어(전수 감사 2026-08-21) — 인메모리 창은 인스턴스 수만큼 완화됨
  'whisperSend', // 귓속말 — 채팅과 동일 취급(인스턴스별 창이면 쿨다운이 사실상 무력)
  'whisperBurst',
  'clientError', // 무인증 공개 엔드포인트
  'worldBossPush', // 신청·초대 푸시 쿨다운 — 인스턴스별 창이면 쿨다운이 무력
]);

/** 인메모리 슬라이딩 창 — key=`${bucket}:${userId}`, 값=요청 시각 목록(창 밖 자동 배출). */
const memHits = new Map<string, number[]>();
function memLimited(userId: string, bucket: RlBucket): boolean {
  const [limit, window] = WINDOWS[bucket];
  const winMs = Number.parseInt(window, 10) * 1000;
  const now = Date.now();
  const key = `${bucket}:${userId}`;
  const kept = (memHits.get(key) ?? []).filter((t) => now - t < winMs);
  if (kept.length >= limit) {
    memHits.set(key, kept);
    return true;
  }
  kept.push(now);
  memHits.set(key, kept);
  // 메모리 상한 가드 — 5만 키 초과 시 만료 엔트리 일괄 청소(드묾, 최대 창 3600s 기준).
  if (memHits.size > 50_000) {
    for (const [k, v] of memHits) {
      const f = v.filter((t) => now - t < 3_600_000);
      if (f.length === 0) memHits.delete(k);
      else memHits.set(k, f);
    }
  }
  return false;
}

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = url && token ? new Redis({ url, token }) : null;

const limiters: Partial<Record<RlBucket, Ratelimit>> = {};
function limiter(bucket: RlBucket): Ratelimit | null {
  if (!redis) return null;
  if (!limiters[bucket]) {
    const [limit, window] = WINDOWS[bucket];
    limiters[bucket] = new Ratelimit({
      redis,
      prefix: `rl:${bucket}`,
      limiter: Ratelimit.slidingWindow(limit, window),
      analytics: false,
    });
  }
  return limiters[bucket]!;
}

let warned = false;
/** Redis 장애 경고 스로틀 — 장애가 지속되면 호출마다 찍혀 로그가 폭주한다(1분 1회로 충분). */
let lastRedisWarnAt = 0;
const REDIS_WARN_INTERVAL_MS = 60_000;

/** WINDOWS의 '5 s' 형 창 표기 → ms. */
function windowMs(win: string): number {
  return Number(win.replace(/\s*s$/, '')) * 1000;
}

/**
 * 이중 창 단일 판정(감사 C) — 쿨다운·도배 두 버킷을 EVAL 1회로 원자 검사한다.
 * 종전엔 채팅 전송마다 rateLimited 2회 = Upstash 커맨드 2배(무료 한도 경계 DAU ~800).
 * zset 정밀 슬라이딩 창이며 한도 의미(limit/window)는 WINDOWS 상수를 그대로 쓴다.
 * **둘 다 통과할 때만 토큰을 기록** — 종전(독립 소모: 쿨다운 탈락에도 burst 토큰 소모)보다
 * 판정이 더 정확해질 뿐 느슨해지지 않는다. Redis 부재·장애는 기존과 동일하게 인메모리
 * 두 창으로 강등(제한 유지).
 */
const DUAL_WINDOW_LUA = `
local now = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - tonumber(ARGV[2]))
redis.call('ZREMRANGEBYSCORE', KEYS[2], 0, now - tonumber(ARGV[4]))
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 1 end
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[5]) then return 2 end
redis.call('ZADD', KEYS[1], now, ARGV[6])
redis.call('ZADD', KEYS[2], now, ARGV[6])
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]))
redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[4]))
return 0
`;

export async function dualWindowLimited(
  userId: string,
  cooldownBucket: RlBucket,
  burstBucket: RlBucket,
): Promise<'ok' | 'cooldown' | 'burst'> {
  const [cdLimit, cdWin] = WINDOWS[cooldownBucket];
  const [bLimit, bWin] = WINDOWS[burstBucket];
  const fallback = async (): Promise<'ok' | 'cooldown' | 'burst'> => {
    if (memLimited(userId, cooldownBucket)) return 'cooldown';
    if (memLimited(userId, burstBucket)) return 'burst';
    return 'ok';
  };
  if (!redis) {
    if (!warned) {
      warned = true;
      console.warn('[ratelimit] Upstash env 미설정 — 인메모리 창으로 강등. .env 주입 필요');
    }
    return fallback();
  }
  try {
    const r = (await redis.eval(
      DUAL_WINDOW_LUA,
      [`rl:${cooldownBucket}:{${userId}}`, `rl:${burstBucket}:{${userId}}`],
      [Date.now(), windowMs(cdWin), cdLimit, windowMs(bWin), bLimit, crypto.randomUUID()],
    )) as number;
    return r === 1 ? 'cooldown' : r === 2 ? 'burst' : 'ok';
  } catch (e) {
    const now = Date.now();
    if (now - lastRedisWarnAt >= REDIS_WARN_INTERVAL_MS) {
      lastRedisWarnAt = now;
      console.warn('[ratelimit] Redis 장애 — 인메모리 창 강등', (e as Error).message);
    }
    return fallback();
  }
}

/** true = 차단(한도 초과). env 미설정·Redis 장애 시 인메모리 창으로 강등(제한은 유지). */
export async function rateLimited(userId: string, bucket: RlBucket): Promise<boolean> {
  // 고빈도 게임 버킷 — 인메모리 창(Upstash 커맨드 미소비, 네트워크 왕복 0).
  if (!REDIS_BUCKETS.has(bucket)) return memLimited(userId, bucket);
  const rl = limiter(bucket);
  // Redis 부재·장애 시 fail-open 대신 인메모리 강등(2026-08-11) — 예전엔 false를 돌려줘
  // chatSend/chatBurst/whisperSend/whisperBurst 같은 Redis 전용 버킷의 제한이 통째로 0이 됐고,
  // 채팅 도배를 막을 다른 수단이 없었다. 인메모리는 인스턴스별 창이라 Redis보다 느슨할 뿐
  // (limit/window는 동일) 과차단 위험은 없다 — 무력화가 아니라 강등이다.
  if (!rl) {
    if (!warned) {
      warned = true;
      console.warn('[ratelimit] Upstash env 미설정 — 인메모리 창으로 강등. .env 주입 필요');
    }
    return memLimited(userId, bucket);
  }
  try {
    const { success } = await rl.limit(userId);
    return !success;
  } catch (e) {
    const now = Date.now();
    if (now - lastRedisWarnAt >= REDIS_WARN_INTERVAL_MS) {
      lastRedisWarnAt = now;
      console.warn('[ratelimit] Redis 오류 — 인메모리 창으로 강등', e);
    }
    return memLimited(userId, bucket);
  }
}
