/**
 * 월드보스(docs/WORLD-BOSS.md) — 하루 1마리, 점령 구역 한 곳에 48시간. 점령 길드원이 원정대를 만들고 누구나 참가해
 * 라운드제로 맞선다. 피해가 쌓이면 단계가 오르고 전리품이 쌓이며, 떠날 때 그 구역 주인 길드의 세금으로 들어간다.
 * 표는 0228(0229 = 우편 종류)이 만든다 — 적용 전엔 inert.
 */
import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, date, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { guilds, zones } from './guild';
import { profiles } from './profiles';

export type WorldBossStatus = 'scheduled' | 'active' | 'left';
export type WorldBossPartyStatus = 'recruiting' | 'departed' | 'disbanded';
export type WorldBossJoinStatus = 'pending' | 'accepted' | 'rejected' | 'kicked'; // kicked = 대장이 내보냄(0239) — 같은 원정대 재신청 불가, 다시 초대해 수락하면 행이 지워진다
export type WorldBossInviteStatus = 'pending' | 'accepted' | 'declined';
export type WorldBossWeakSet = { weapon: string[]; armor: string[]; accessory: string[] };

/** 보스 1마리 = 1행. 관리자가 구역을 지정해 소환(10-11, 0233) — 같은 날 여러 마리 가능, 구역당 출현 중/예정은 한 마리(소환 트랜잭션이 검사). */
export const worldBosses = pgTable(
  'world_bosses',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    serverId: smallint('server_id').notNull(),
    zoneId: integer('zone_id')
      .notNull()
      .references(() => zones.id, { onDelete: 'cascade' }),
    /** 출현 구역의 지역(zone_region 값 스냅샷) — 지역색 등 구역 꾸밈용. 보스 종류는 bossCode. */
    region: text('region').notNull(),
    /** 보스 종류(0235) — lib/game/world-boss/bosses.ts 레지스트리 코드. 이름·그림·이야기 문장이 여기서 갈린다. */
    bossCode: text('boss_code').notNull().default('ember_phoenix'),
    /** 출현 시각의 날짜(KST) — 기록·조회용. */
    kstDay: date('kst_day').notNull(),
    /** 출현 시각(관리자가 즉시 또는 예약으로 지정). 이 시각 전에는 status 'scheduled'. */
    spawnAt: timestamp('spawn_at', { withTimezone: true }).notNull(),
    /** = spawn_at + WORLD_BOSS_STAY_MS. 지나면 크론이 정산하고 'left'. */
    leaveAt: timestamp('leave_at', { withTimezone: true }).notNull(),
    status: text('status').$type<WorldBossStatus>().notNull().default('scheduled'),
    totalDamage: bigint('total_damage', { mode: 'bigint' }).notNull().default(sql`0`),
    /** 누적 피해로 넘긴 단계 수(서버 공통 단계표, worldBossStageFor). */
    stage: integer('stage').notNull().default(0),
    /** 단계가 오를 때마다 쌓인 전리품 — 떠날 때 주인 길드 세금으로. */
    lootDiamond: bigint('loot_diamond', { mode: 'bigint' }).notNull().default(sql`0`),
    lootBoxes: integer('loot_boxes').notNull().default(0),
    /** 출현 때 구역 주인(기록용 — 떠날 때 주인과 다르면 빼앗긴 것). */
    spawnOwnerGuildId: bigint('spawn_owner_guild_id', { mode: 'bigint' }).references(() => guilds.id, { onDelete: 'set null' }),
    /** 떠날 때 전리품을 받은 길드(그 시점 구역 주인). 중립이면 null = 전리품 소멸. */
    settledGuildId: bigint('settled_guild_id', { mode: 'bigint' }).references(() => guilds.id, { onDelete: 'set null' }),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    /** 약점 장비 묶음(0230) — 보스 하나에 하나 {weapon, armor, accessory: code[]}(10-11: 페이즈별 교체 폐지). 배열인 것은 저장 형식 호환 — 옛 행은 페이즈별 7개였고 첫 묶음만 쓴다. 소환 때 고정, 비면 첫 출발 때 채운다. */
    weak: jsonb('weak').$type<WorldBossWeakSet[]>().notNull().default(sql`'[]'::jsonb`),
    /** 특성 코드(0232, 0~2개) — 소환 때 추첨해 고정(WORLD_BOSS_TRAITS). 옛 행은 빈 배열 = 특성 없음. */
    traits: jsonb('traits').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** 개인 보스(0253)의 부위별 요구 장비(탑 규칙) — 소환 때 추첨. 원정대 보스는 null. */
    pool: jsonb('pool').$type<{ weapon: string[]; armor: string[]; accessory: string[] }>(),
    /** 아바타 보너스 규칙(0260, 12-05) — true면 아바타가 입은 장비와 같을 때만 +50%. false(그 전 소환)면 약점·추천 장비로 갈아입은 부위도 유지. */
    avatarStrict: boolean('avatar_strict').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('world_bosses_server_day_idx').on(t.serverId, t.kstDay),
    index('world_bosses_server_status_idx').on(t.serverId, t.status),
  ],
);

/** 원정대 — 점령 길드원이 만든다(guild_id = 만든 시점의 구역 주인). 출발하면 전투 결과를 이 행에 담는다. */
export const worldBossParties = pgTable(
  'world_boss_parties',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    bossId: bigint('boss_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBosses.id, { onDelete: 'cascade' }),
    serverId: smallint('server_id').notNull(),
    leaderUserId: uuid('leader_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    /** 만들 때의 구역 주인 길드 — 길드가 해산하면 null(0236: 출발 기록은 남긴다). */
    guildId: bigint('guild_id', { mode: 'bigint' }).references(() => guilds.id, { onDelete: 'set null' }),
    /** 소개글(0231, 선택·WORLD_BOSS_PARTY_INTRO_MAX자) — 만들 때 적고 모집 카드에 보인다. */
    intro: text('intro'),
    status: text('status').$type<WorldBossPartyStatus>().notNull().default('recruiting'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    departedAt: timestamp('departed_at', { withTimezone: true }),
    /** 해산 사유 — 'leader'(대장이 직접) | 'leader_left'(대장 이탈·탈퇴) | 'boss_left'(원정 종료) | 'guild_disbanded'(길드 해산, 10-11) ('owner_changed'는 10-11 폐지, 옛 행에만 남는다) */
    disbandReason: text('disband_reason'),
    rounds: integer('rounds').notNull().default(0),
    damage: bigint('damage', { mode: 'bigint' }).notNull().default(sql`0`),
    /** 이 원정대가 올린 단계 구간(출발 전 단계 → 출발 뒤 단계). */
    stageFrom: integer('stage_from'),
    stageTo: integer('stage_to'),
    /** 재생 기록(WorldBossFinale). */
    finale: jsonb('finale').$type<unknown>(),
    rewardDiamond: integer('reward_diamond').notNull().default(0),
    rewardBoxes: integer('reward_boxes').notNull().default(0),
    /** 출발 멱등 키(클라가 요청마다 생성) — 같은 키 재전송은 한 번만 출발. */
    departKey: uuid('depart_key'),
  },
  (t) => [
    index('world_boss_parties_boss_idx').on(t.bossId, t.status),
    index('world_boss_parties_leader_idx').on(t.leaderUserId),
    uniqueIndex('world_boss_parties_depart_key_uq').on(t.departKey).where(sql`${t.departKey} is not null`),
  ],
);

/** 참가자. (boss_id, user_id) 유니크 = 보스 하나에 1인 1번(모집 중 나가면 행 삭제, 출발하면 영구). */
export const worldBossPartyMembers = pgTable(
  'world_boss_party_members',
  {
    partyId: bigint('party_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBossParties.id, { onDelete: 'cascade' }),
    bossId: bigint('boss_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBosses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    serverId: smallint('server_id').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    /** 전투 결과(출발 뒤 채움). fell_round null = 끝까지 생존. */
    attacks: integer('attacks').notNull().default(0),
    damage: bigint('damage', { mode: 'bigint' }).notNull().default(sql`0`),
    fellRound: integer('fell_round'),
    /** 이 대원이 뽑은 공격 보상 합(0237) — 우편과 같은 값. 화면이 finale를 다시 읽지 않게 행에 둔다. */
    diamond: integer('diamond').notNull().default(0),
    boxes: integer('boxes').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.partyId, t.userId] }),
    uniqueIndex('world_boss_party_members_boss_user_uq').on(t.bossId, t.userId),
    index('world_boss_party_members_user_idx').on(t.userId),
  ],
);

/** 참가 신청 — 수락·거절은 대장. 수락되면 members에 들어간다. */
export const worldBossJoinRequests = pgTable(
  'world_boss_join_requests',
  {
    partyId: bigint('party_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBossParties.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').$type<WorldBossJoinStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.partyId, t.userId] }), index('world_boss_join_requests_user_idx').on(t.userId, t.status)],
);

export type WorldBoss = typeof worldBosses.$inferSelect;
export type WorldBossParty = typeof worldBossParties.$inferSelect;
export type WorldBossPartyMember = typeof worldBossPartyMembers.$inferSelect;

/** 맞혀서 공개된 약점(0230) — (보스, 장비) 하나에 한 행. phase는 페이즈별 약점 시절의 PK 자리로 지금은 늘 0(10-11). 처음 맞힌 대원 이름을 남긴다(보상 없음). */
export const worldBossWeakReveals = pgTable(
  'world_boss_weak_reveals',
  {
    bossId: bigint('boss_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBosses.id, { onDelete: 'cascade' }),
    phase: smallint('phase').notNull(),
    code: text('code').notNull(),
    slot: text('slot').notNull(),
    finderUserId: uuid('finder_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    finderNickname: text('finder_nickname').notNull(),
    partyId: bigint('party_id', { mode: 'bigint' }).references(() => worldBossParties.id, { onDelete: 'set null' }),
    revealedAt: timestamp('revealed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.bossId, t.phase, t.code] })],
);

/** 원정대 초대(0234, 10-11 사용자 2안) — 대장이 친구·길드원을 초대, 상대가 수락하면 바로 참가. 한 원정대에 한 사람 한 줄. */
export const worldBossInvites = pgTable(
  'world_boss_invites',
  {
    partyId: bigint('party_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBossParties.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    fromUserId: uuid('from_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    status: text('status').$type<WorldBossInviteStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.partyId, t.userId] }), index('world_boss_invites_user_idx').on(t.userId, t.status)],
);

/** 개인 월드보스(0253) — 도전 1판. hits = 10타 [{p: 패턴, d: 피해, c: 치명}], power = 그 판의 부위별 전투력(탑 규칙 적용 뒤). */
export type WorldBossSoloHit = { p: string; d: number; c: boolean };
export const worldBossSoloRuns = pgTable(
  'world_boss_solo_runs',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    bossId: bigint('boss_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBosses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    serverId: smallint('server_id').notNull(),
    kstDate: date('kst_date').notNull(),
    paid: boolean('paid').notNull().default(false),
    score: bigint('score', { mode: 'bigint' }).notNull(),
    hits: jsonb('hits').$type<WorldBossSoloHit[]>().notNull(),
    power: jsonb('power').$type<{ weapon: number; armor: number; accessory: number }>().notNull(),
    idemKey: uuid('idem_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('world_boss_solo_runs_idem_uq').on(t.idemKey), index('world_boss_solo_runs_boss_user_idx').on(t.bossId, t.userId, t.kstDate), index('world_boss_solo_runs_user_idx').on(t.userId, t.serverId)],
);

/** 개인 월드보스(0253) — (보스, 유저) 최고 기록 = 순위표 한 줄. 정산 때 final_rank·보상을 적는다. */
export const worldBossSoloRecords = pgTable(
  'world_boss_solo_records',
  {
    bossId: bigint('boss_id', { mode: 'bigint' })
      .notNull()
      .references(() => worldBosses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    serverId: smallint('server_id').notNull(),
    best: bigint('best', { mode: 'bigint' }).notNull(),
    bestAt: timestamp('best_at', { withTimezone: true }).notNull(),
    bestRunId: bigint('best_run_id', { mode: 'bigint' }).notNull(),
    runs: integer('runs').notNull().default(0),
    finalRank: integer('final_rank'),
    rewardDiamond: integer('reward_diamond').notNull().default(0),
    rewardBoxes: integer('reward_boxes').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bossId, t.userId] }), index('world_boss_solo_records_user_idx').on(t.userId)],
);
