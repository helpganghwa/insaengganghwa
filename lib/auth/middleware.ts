import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * 세션 쿠키 자동 갱신 — Supabase SSR 패턴의 **조건부** 변형(감사 P7, 2026-07-07).
 *
 * 표준 패턴은 매 요청 `getUser()`(Auth 서버 원격 호출)지만, 이 미들웨어는 인가 결정을
 * 하지 않고(세션 식별은 각 페이지의 로컬 JWT `getClaims`) 오직 **토큰 리프레시**만
 * 담당하므로, 토큰 만료가 임박했을 때만 원격 호출하면 충분하다:
 *  - 만료까지 여유(≥10분): 쿠키 로컬 파싱(getSession)만 — 네트워크 0회.
 *    전 내비게이션의 Auth RTT 제거 + Auth 장애가 전 사이트 지연으로 번지는 결합 차단.
 *  - 만료 임박/파싱 실패: 기존대로 getUser()로 갱신(타임아웃 가드 유지).
 * 갱신을 놓쳐도 안전한 이유(기존과 동일): refresh 누락은 다음 요청에서 자연 복구되고,
 * 위조 쿠키는 어차피 하류의 서명 검증(getClaims)이 거른다 — 여기서 통과시켜도 무해.
 */
// SDK(auth-js)의 실제 회전 마진은 90초 — 마진을 그보다 크게 잡으면 (마진−90초) 구간은
// 매 요청 원격 getUser RTT만 내고 회전은 안 일어난다(리뷰 2026-07-07: 10분→2분 축소).
const REFRESH_MARGIN_MS = 2 * 60 * 1000;

/**
 * 갱신이 거부된 세션 쿠키 기억(2026-12-11 렉 조사) — 미국에서 도는 수집기가 만료된 옛 로그인 쿠키를 계속 보내
 * 매 요청 Auth 갱신이 429(over_request_rate_limit)로 거부됐다(23시간 약 5천 요청·에러 로그 1만 줄). SDK는 거부 때
 * 쿠키를 지우라고 응답하지만 수집기는 Set-Cookie를 무시하고 같은 쿠키를 다시 보낸다. 그래서 거부된 쿠키(값의 해시)를
 * 인스턴스 메모리에 잠시 기억해 두고, 같은 쿠키가 오면 Auth를 부르지 않고 쿠키만 다시 지운다.
 * 실제 유저는 잃는 게 없다 — 거부된 그 순간 SDK가 이미 세션을 지웠으므로(로그아웃) 결과가 같다.
 */
const REJECTED_TTL_MS = 30 * 60 * 1000;
const REJECTED_MAX = 2000;
const rejected = new Map<string, number>(); // 쿠키 해시 → 기억 만료 시각

function authCookies(request: NextRequest) {
  return request.cookies.getAll().filter((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
}

async function cookieKey(request: NextRequest): Promise<string | null> {
  const parts = authCookies(request)
    .sort((x, y) => x.name.localeCompare(y.name))
    .map((c) => c.value);
  if (parts.length === 0) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
  return Array.from(new Uint8Array(buf.slice(0, 12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function remember(key: string) {
  if (rejected.size >= REJECTED_MAX) {
    const now = Date.now();
    for (const [k, until] of rejected) if (until <= now) rejected.delete(k);
    // 다 살아 있으면 가장 오래 넣은 것부터 버린다(Map은 넣은 순서).
    while (rejected.size >= REJECTED_MAX) rejected.delete(rejected.keys().next().value!);
  }
  rejected.set(key, Date.now() + REJECTED_TTL_MS);
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const key = await cookieKey(request).catch(() => null);
  if (key) {
    const until = rejected.get(key);
    if (until && until > Date.now()) {
      // 이미 거부된 쿠키 — Auth를 부르지 않고 지운다. 요청 쪽 쿠키도 비워 이번 렌더부터 비로그인으로 보게 한다
      // (검수 12-11: 응답만 지우면 만료 2분 전 토큰이 이번 렌더에선 로그인으로 보였다가 다음 요청에 풀렸다).
      const names = authCookies(request).map((c) => c.name);
      for (const n of names) request.cookies.delete(n);
      const cleared = NextResponse.next({ request });
      for (const n of names) cleared.cookies.set(n, '', { maxAge: 0, path: '/' });
      return cleared;
    }
    if (until) rejected.delete(key);
  }
  let sessionRemoved = false;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // SDK가 세션을 지울 때(갱신 거부·무효 토큰)는 인증 쿠키를 전부 빈 값으로 내린다.
          if (cookiesToSet.length > 0 && cookiesToSet.every((c) => c.value === '')) sessionRemoved = true;
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // 1) 만료 판정 — getSession은 유효 세션이면 쿠키 로컬 파싱만(무네트워크).
  //    만료 세션이면 SDK가 자체 refresh를 시도할 수 있어 동일하게 타임아웃 가드.
  //    파싱 실패·비로그인·판정 불가는 전부 "갱신 필요" 취급(기존 동작으로 폴백).
  let needRefresh = true;
  try {
    const { data } = await Promise.race([
      supabase.auth.getSession(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('SESSION_READ_TIMEOUT')), 1500),
      ),
    ]);
    if (!data.session) {
      needRefresh = false; // 비로그인 — 갱신할 세션 자체가 없음.
    } else {
      const expMs = (data.session.expires_at ?? 0) * 1000;
      needRefresh = expMs - Date.now() < REFRESH_MARGIN_MS;
    }
  } catch {
    needRefresh = true;
  }

  // 2) 임박 시에만 원격 갱신 — Auth 원격 호출이 콜드/지연 시 미들웨어가 통째로 hang하면
  //    전 사이트가 about:blank 무한로딩이 되므로 타임아웃 가드 필수(2026-05-29).
  //    실패/지연 시 그대로 통과 — refresh 누락은 다음 요청에서 자연 복구.
  if (needRefresh) {
    try {
      await Promise.race([
        supabase.auth.getUser(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('SESSION_REFRESH_TIMEOUT')), 2500),
        ),
      ]);
    } catch {
      // best-effort — 통과.
    }
  }
  if (sessionRemoved && key) remember(key);
  return response;
}
