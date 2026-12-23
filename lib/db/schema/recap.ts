import { jsonb, pgTable, primaryKey, smallint, timestamp, uuid } from 'drizzle-orm/pg-core';

import { profiles } from './profiles';

/**
 * 2026 결산(0267) — 12/23 23:59 KST 기준으로 한 번 집계해 고정한 숫자. 공개 12/24~1/14, 1서버만.
 * 쓰는 곳은 집계 스크립트(scripts/recap-2026-build.ts)뿐, 게임 화면은 읽기만 한다.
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

/** 서버 한 행 = 대륙 전체 숫자(1부·2부). */
export const recap2026World = pgTable('recap_2026_world', {
  serverId: smallint('server_id').primaryKey(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
