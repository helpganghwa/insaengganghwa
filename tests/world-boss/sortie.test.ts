import { afterAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';

import { setSortieAvatar, sortieProfileSql } from '@/lib/game/world-boss/sortie';

import { endTestDb, testDb } from '../db';

const TEST_USER_ID = process.env.TEST_USER_ID ?? '';
const skip = !TEST_USER_ID;
const SERVER_ID = 1;

/** 트랜잭션을 반드시 되돌리기 위한 표식 — 커밋되면 테스트 계정의 출전 아바타가 실제로 남는다. */
class Rollback extends Error {}

/**
 * 출전 아바타(0268, #748) — 보스 종류마다 따로 기억하고, 대표 아바타는 건드리지 않으며, 정한 적 없으면 대표로 출전한다.
 * 모든 검증은 한 트랜잭션 안에서 하고 던져서 롤백한다.
 */
describe.skipIf(skip)('월드보스 출전 아바타', () => {
  afterAll(async () => {
    await endTestDb();
  });

  it('종류별 저장·대표 유지·대표 폴백·남의 아바타 거부(롤백)', async () => {
    await expect(
      testDb.transaction(async (tx) => {
        const profiles = (await tx.execute(sql`
          select up.id::text as id from user_profiles up
           where up.user_id = ${TEST_USER_ID}::uuid and up.server_id = ${SERVER_ID} order by up.created_at`)) as unknown as { id: string }[];
        const [c] = (await tx.execute(sql`
          select active_profile_id::text as active from characters where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`)) as unknown as { active: string | null }[];
        expect(c).toBeTruthy();
        await tx.execute(sql`delete from world_boss_sortie_avatars where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`);
        const sortieOf = async (kind: 'party' | 'solo' | 'guild') =>
          ((await tx.execute(sql`select (${sortieProfileSql(kind)})::text as id from characters c
                                  where c.user_id = ${TEST_USER_ID}::uuid and c.server_id = ${SERVER_ID}`)) as unknown as { id: string | null }[])[0]!.id;

        // 정한 적 없으면 대표 아바타로 출전
        expect(await sortieOf('solo')).toBe(c!.active);

        const pick = profiles.find((p) => p.id !== c!.active) ?? profiles[0];
        if (pick) {
          expect(await setSortieAvatar(TEST_USER_ID, SERVER_ID, 'solo', pick.id, tx)).toBe(true);
          expect(await sortieOf('solo')).toBe(pick.id);
          // 다른 종류와 대표 아바타는 그대로
          expect(await sortieOf('guild')).toBe(c!.active);
          const [after] = (await tx.execute(sql`
            select active_profile_id::text as active from characters where user_id = ${TEST_USER_ID}::uuid and server_id = ${SERVER_ID}`)) as unknown as { active: string | null }[];
          expect(after!.active).toBe(c!.active);
        }

        // 내 것이 아닌 아바타(없는 id)는 거부
        expect(await setSortieAvatar(TEST_USER_ID, SERVER_ID, 'party', '00000000-0000-0000-0000-000000000000', tx)).toBe(false);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});
