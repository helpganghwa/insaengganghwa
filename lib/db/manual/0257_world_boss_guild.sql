-- 0257 (2026-12-01) 길드 쟁탈 월드보스(오두룡 카르나스, docs/WORLD-BOSS-GUILD.md) — 길드원이 하루 한 번 부위(머리) 하나에 10타,
--   부위마다 길드 피해 순위, 정산 때 서버 페이즈 × 💎1,500 📦150을 길드 순위 점수 비율로 길드 세금에.
--  - world_boss_guild_hits: 공격 1번 = 1행. (보스, 유저, KST 날짜) 유니크 = 날짜마다 1번.
--  - world_boss_guild_parts: (보스, 부위, 길드) 피해 합 — 순위표. updated_at = 마지막으로 넣은 시각(동점은 먼저 도달한 길드).
--  - world_boss_guild_results: 정산 결과(길드별 점수·몫·💎·📦·순위).
-- ⚠ 코드보다 **먼저** 적용할 것 — 신설뿐이라 먼저 적용해도 무해.
begin;
set local lock_timeout = '3s';

create table if not exists world_boss_guild_hits (
  id bigserial primary key,
  boss_id bigint not null references world_bosses(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  guild_id bigint references guilds(id) on delete set null,
  part text not null check (part in ('crown', 'ice', 'bolt', 'stone', 'wave')),
  kst_date date not null,
  power bigint not null,
  score bigint not null,
  hits jsonb not null,
  idem_key uuid not null,
  created_at timestamptz not null default now()
);
create unique index if not exists world_boss_guild_hits_idem_uq on world_boss_guild_hits (idem_key);
create unique index if not exists world_boss_guild_hits_day_uq on world_boss_guild_hits (boss_id, user_id, kst_date);
create index if not exists world_boss_guild_hits_user_idx on world_boss_guild_hits (user_id, server_id);
alter table world_boss_guild_hits enable row level security;

create table if not exists world_boss_guild_parts (
  boss_id bigint not null references world_bosses(id) on delete cascade,
  part text not null check (part in ('crown', 'ice', 'bolt', 'stone', 'wave')),
  guild_id bigint not null references guilds(id) on delete cascade,
  server_id smallint not null,
  damage bigint not null default 0 check (damage >= 0),
  updated_at timestamptz not null default now(),
  primary key (boss_id, part, guild_id)
);
alter table world_boss_guild_parts enable row level security;

create table if not exists world_boss_guild_results (
  boss_id bigint not null references world_bosses(id) on delete cascade,
  guild_id bigint not null references guilds(id) on delete cascade,
  server_id smallint not null,
  rank integer not null,
  score double precision not null,
  share double precision not null,
  diamond integer not null default 0,
  boxes integer not null default 0,
  primary key (boss_id, guild_id)
);
alter table world_boss_guild_results enable row level security;
commit;
