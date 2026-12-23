-- 0267 (2026-12-23) 2026 결산(오픈 넉 달). lib/game/recap/*, scripts/recap-2026-build.ts.
--
-- 12/23 23:59 KST 기준으로 한 번 집계해 고정한다(공개 12/24~1/14, 1서버만).
--  - recap_2026: 유저 한 행 = 그 유저의 결산 숫자. 탈퇴하면 함께 지워진다.
--  - recap_2026_world: 서버 한 행 = 대륙 전체 숫자(1부·2부).
--  - 집계 스크립트가 다시 돌면 같은 키를 덮어쓴다(멱등).
-- 새 표만 만든다 — 코드보다 먼저 적용해도 무해. 멱등.
begin;

create table if not exists recap_2026 (
  server_id smallint not null,
  user_id uuid not null references profiles(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create table if not exists recap_2026_world (
  server_id smallint primary key,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table recap_2026 enable row level security;
alter table recap_2026_world enable row level security;

commit;
