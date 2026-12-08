import 'server-only';

import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import * as schema from './schema';

/**
 * 서버 전용 DB 클라이언트.
 *
 * 성능 아키텍처 (CLAUDE §11.3) — 협상 불가:
 *  - `prepare: false`        : Supabase 트랜잭션 풀러(pgbouncer :6543) 정합
 *  - `max: 8`                : 인스턴스당 커넥션 상한(단일 커넥션 SPOF 회피 — 1→5→8, 풀러가 팬아웃)
 *  - `idle_timeout`          : 유휴 커넥션 조기 회수
 *  - `connect_timeout`       : 콜드 커넥션 무한 대기 방지
 *  - 모듈 싱글톤              : 인스턴스 웜 재사용·dev HMR 커넥션 폭발 방지
 * 리전: Supabase 서울(ap-northeast-2) + Vercel icn1 코로케이션 (CLAUDE §11.2).
 * 마이그레이션만 DIRECT_URL(:5432). 런타임은 DATABASE_URL(풀러 :6543).
 */

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

declare global {
  var __pgClient: ReturnType<typeof postgres> | undefined;
}

const POSTGRES_OPTS = {
  prepare: false,
  // max 5→8 (2026-06-04): max:1은 단일 커넥션이 죽으면 단일 장애점이 됐고, max:5는 cron 다수
  // 동시 실행(:00에 6~7개) + withTimeout이 취소 못 한 느린 쿼리가 슬롯을 물면 여유가 빠듯했음.
  // 8로 헤드룸 확보 — 죽은/멈춘 커넥션이 몇 개 생겨도 정상 슬롯으로 처리. Supabase 트랜잭션
  // 풀러(:6543)가 서버측 fan-out하므로 서버 커넥션 폭증 없음(클라 max만 늘어남).
  max: 8,
  // idle 20s: 90s는 죽은 커넥션을 오래 물고 있어 "못 부르는 구간"을 늘린 역효과였음 → 원복.
  idle_timeout: 20, // sec
  // 콜드 새 연결이 매달릴 때 8s 내 실패시켜 재연결 유도.
  connect_timeout: 8, // sec
  // max_lifetime 5min (2026-06-04): Supavisor 트랜잭션 풀러 경유 시 조용히 끊기거나
  // ClientRead 상태로 멈춘 커넥션이 풀에 오래 남으면 그 인스턴스의 후속 요청이 직렬 대기 →
  // "데이터 못 부르는 구간"이 생긴다(검증된 재발 모드 — 프로덕션서 279s orphaned 커넥션 관측).
  // 30min→5min→3min로 단축해 멈춘 소켓을 더 빠르게 폐기·재생성(withTimeout이 취소 못 한
  // 쿼리가 물고 있는 슬롯의 최대 점유 시간 = max_lifetime이므로 짧을수록 회복이 빠름).
  // (서버측 statement_timeout/idle_in_transaction을 client startup param으로 주는 방식은
  // 풀러가 무시해 무효 — 검증함. 실제 실행 중 쿼리는 role 기본 statement_timeout 2min 상한.)
  max_lifetime: 60 * 3, // sec
  // max_pipeline 1 (2026-12-08 핫픽스): 기본값 100은 응답을 기다리는 연결 뒤에도 새 쿼리를 이어 붙인다.
  // 앱↔풀러 사이에서 반쯤 끊긴 연결 하나가 그 인스턴스의 요청을 전부 끌어안아, 12-07 19:41·20:46 KST에
  // DB·풀러는 한가한데 전 화면이 60초 시간 초과로 멈췄다(풀러는 그 연결들을 '쉬는 중'으로 기록).
  // 한 연결에 한 쿼리만 실으면 다음 쿼리는 다른 연결로 간다.
  max_pipeline: 1,
} as const;

let _pg: ReturnType<typeof postgres> | undefined;

function getPg(): ReturnType<typeof postgres> {
  if (_pg) return _pg;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is required at runtime (see .env.example) — CLAUDE §7/§11');
  }
  // dev: HMR마다 새 커넥션 폭발 방지 → 전역 싱글톤. db와 raw 클라이언트가 동일 풀 공유.
  _pg =
    process.env.NODE_ENV === 'development'
      ? (globalThis.__pgClient ??= postgres(url, POSTGRES_OPTS))
      : postgres(url, POSTGRES_OPTS);
  return _pg;
}

/**
 * RAW postgres.js 클라이언트 — `db`(Drizzle)와 **동일 풀 공유**. 취소형 가드(pgGuard)
 * 전용: 타임아웃 시 query.cancel()로 실제 쿼리를 취소해 풀 슬롯을 즉시 회수하기 위함.
 */
export function getPgClient(): ReturnType<typeof postgres> {
  return getPg();
}

let _db: DrizzleDb | undefined;

/**
 * 요청 범위 DB 교체(2026-09-16, 역사 페이지) — 이 스코프 안에서 `db`를 쓰는 모든 코드가 다른 연결을 탄다.
 * 스테이징 역사 페이지가 프로덕션 읽기 전용 연결(HISTORY_DATABASE_URL)로 리플레이·연대기 계산을 그대로
 * 재사용하기 위한 장치. 쓰기 코드에는 절대 쓰지 말 것(읽기 전용 역할이라 실패하지만, 설계상으로도 금지).
 */
const dbScope = new AsyncLocalStorage<DrizzleDb>();
export function runWithDb<T>(alt: DrizzleDb, fn: () => Promise<T>): Promise<T> {
  return dbScope.run(alt, fn);
}
export function makeDb(url: string, max = 3): DrizzleDb {
  return drizzle(postgres(url, { ...POSTGRES_OPTS, max }), { schema });
}

/**
 * 연결 풀 교체(2026-12-08 핫픽스) — DB 시간 초과가 나면 이 인스턴스의 풀을 새로 만든다.
 * 시간 초과는 쿼리를 버릴 뿐 막힌 연결은 풀에 남겨, 같은 인스턴스의 다음 요청들이 그 연결에 걸려 함수 시간 초과까지
 * 버텼다(max_lifetime은 진행 중 쿼리가 있으면 못 닫는다). 새 요청은 곧바로 새 풀을 타고, 옛 풀은 진행 중인
 * 쿼리·트랜잭션이 끝나기를 RESET_DRAIN_SEC까지 기다렸다가 닫는다(트랜잭션 중인 연결은 postgres.js가 끝날 때까지
 * 닫지 않는다). 느린 쿼리가 이어질 때 재연결이 쏟아지지 않게 인스턴스당 RESET_COOLDOWN_MS에 한 번만.
 */
const RESET_COOLDOWN_MS = 30_000;
const RESET_DRAIN_SEC = 10;
let lastResetAt = 0;
export function resetPgPool(reason: string): void {
  if (!_pg) return;
  const now = Date.now();
  if (now - lastResetAt < RESET_COOLDOWN_MS) return;
  lastResetAt = now;
  const old = _pg;
  _pg = undefined;
  _db = undefined;
  if (process.env.NODE_ENV === 'development') globalThis.__pgClient = undefined;
  console.warn(`[db] pool reset — ${reason}`);
  old.end({ timeout: RESET_DRAIN_SEC }).catch(() => {});
}

// Lazy — 빌드 시 DATABASE_URL 없어도 OK. 런타임 첫 사용 시 검증/연결.
export const db = new Proxy({} as DrizzleDb, {
  get(_t, prop, receiver) {
    const alt = dbScope.getStore();
    if (alt) return Reflect.get(alt, prop, receiver);
    _db ??= drizzle(getPg(), { schema });
    return Reflect.get(_db, prop, receiver);
  },
});
