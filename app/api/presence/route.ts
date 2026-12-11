import { sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { db } from '@/lib/db/client';
import { swallow, swallowTo } from '@/lib/util/swallow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 접속 하트비트(2026-08-06) — 서버 액션(heartbeatAction)에서 이전. 액션은 응답에 현재
 * 페이지+layout 전체 RSC 재렌더가 동봉되어, 순수 presence 목적에 2분마다 7~9쿼리가
 * 붙었다(전수 감사 P1). 조건부 쓰기 2문장이면 끝나는 작업이라 204 라우트가 정합.
 * 클라 쿠키 게이트(2분)가 통과시킬 때만 호출됨 — 서버측에도 110s WHERE 이중 스로틀.
 */
const PLATFORMS = new Set(['twa', 'pwa', 'web']);

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return new Response(null, { status: 204 });
  const serverId = await getActiveServerId();
  // 플랫폼별 일일 접속(0199) — 클라가 판정한 값. 본문이 없거나 이상하면 건너뛴다(구버전 클라).
  const platform = await req
    .json()
    .then((b: { platform?: unknown }) => (typeof b?.platform === 'string' && PLATFORMS.has(b.platform) ? b.platform : null))
    .catch(swallowTo("presence.body", null));
  // 쓰기 3번을 2문장으로(2026-12-11 렉 점검) — 종전엔 차례로 3왕복. 각 쓰기의 조건은 그대로다.
  //  - last_seen_at: 110초 이중 스로틀.
  //  - platform_daily: 하루 1행, 같은 날 재핑은 10분에 한 번만 last_seen 갱신.
  //  - last_server_id(SERVER.md 경계규칙1 — 푸시 필터): 바뀔 때만, 그 서버에 캐릭터가 있고 닫히지 않았을 때만
  //    (10-12 2서버 조사: 캐릭터 없는 서버로 바뀌면 진짜 서버의 푸시가 걸러지고 접속 집계가 오염됐다).
  // profiles 쓰기는 따로 둔다 — 한 문장에서 characters·profiles 행 잠금을 함께 쥐면 두 행을 잠그는 게임 트랜잭션과
  // 드물게 교착할 수 있다(검수 12-11). profiles 쓰기는 서버를 바꿀 때만 실제로 일어난다.
  await db
    .execute(
      sql`with ok as (
            select exists (select 1 from characters c join servers s on s.id = c.server_id
                            where c.user_id = ${userId} and c.server_id = ${serverId} and s.status <> 'closed') as v
          ),
          seen as (
            update characters set last_seen_at = now()
            where user_id = ${userId} and server_id = ${serverId}
              and (last_seen_at is null or last_seen_at < now() - interval '110 seconds')
            returning 1
          ),
          plat as (
            insert into platform_daily (kst_day, server_id, user_id, platform)
            select (now() at time zone 'Asia/Seoul')::date, ${serverId}, ${userId}, ${platform}::text
            where ${platform}::text is not null and (select v from ok)
            on conflict (kst_day, server_id, user_id, platform) do update set last_seen_at = now()
            where platform_daily.last_seen_at < now() - interval '10 minutes'
            returning 1
          )
          select (select count(*) from seen) + (select count(*) from plat) as n`,
    )
    .catch(swallow("presence.write"));
  await db
    .execute(
      sql`update profiles set last_server_id = ${serverId}
          where id = ${userId} and last_server_id is distinct from ${serverId}
            and exists (select 1 from characters c join servers s on s.id = c.server_id
                         where c.user_id = ${userId} and c.server_id = ${serverId} and s.status <> 'closed')`,
    )
    .catch(swallow("presence.lastServer"));
  return new Response(null, { status: 204 });
}
