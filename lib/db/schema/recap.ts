import { jsonb, pgTable, primaryKey, smallint, timestamp, uuid } from 'drizzle-orm/pg-core';

import { profiles } from './profiles';

/**
 * 2026 결산(0267) — 유저 한 행 = 그 유저의 '그리고 오늘' 장면(payload.today). 1서버만.
 * 쓰는 곳은 집계 스크립트(scripts/recap-2026-today.ts)뿐, 게임 화면은 본인 행만 읽는다.
 */
export const recap2026 = pgTable(
  'recap_2026',
  {
    serverId: smallint('server_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.serverId, t.userId] })],
);
