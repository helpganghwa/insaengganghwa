import 'server-only';

import { sql } from 'drizzle-orm';

import type { db } from '@/lib/db/client';

type Dbx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 출전 아바타를 따로 기억하는 보스 종류(0268, #748) — 원정대 보스 · 여왕 · 카르나스. */
export type SortieKind = 'party' | 'solo' | 'guild';

/**
 * 그 보스 종류의 출전 아바타 id — 정한 적이 없으면 대표 아바타. `characters`를 별칭 `c`로 둔 쿼리 안에서만 쓴다.
 * 전투력·출발·아바타 줄이 모두 이 식을 써야 화면과 실제 출전이 어긋나지 않는다.
 */
export function sortieProfileSql(kind: SortieKind) {
  return sql`coalesce((select s.profile_id from world_boss_sortie_avatars s
                        where s.user_id = c.user_id and s.server_id = c.server_id and s.kind = ${kind}), c.active_profile_id)`;
}

/**
 * 출전 아바타 정하기 — 대표 아바타는 건드리지 않는다. 아바타는 서버별 자산이라 그 서버의 내 것만(activateProfile과 같은 소유 확인).
 * 내 것이 아니거나 사라졌으면 false. `dbx`에 트랜잭션을 주면 장비 장착과 한 번에 커밋한다.
 */
export async function setSortieAvatar(userId: string, serverId: number, kind: SortieKind, profileId: string, dbx: Dbx): Promise<boolean> {
  const rows = (await dbx.execute(sql`
    insert into world_boss_sortie_avatars (user_id, server_id, kind, profile_id)
    select ${userId}::uuid, ${serverId}, ${kind}, up.id
      from user_profiles up
     where up.id = ${profileId}::uuid and up.user_id = ${userId}::uuid and up.server_id = ${serverId}
    on conflict (user_id, server_id, kind) do update set profile_id = excluded.profile_id, updated_at = now()
    returning 1 as ok`)) as unknown as { ok: number }[];
  return rows.length > 0;
}
