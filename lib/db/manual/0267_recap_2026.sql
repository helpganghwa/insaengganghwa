-- 0267 (2026-12-23) 2026 결산. lib/game/recap/*, scripts/recap-2026-today.ts.
--
--  - recap_2026: 유저 한 행 = 그 유저의 결산 장면('그리고 오늘', payload.today). 탈퇴하면 함께 지워진다.
--  - 1부·크레딧은 모두에게 같은 화면이라 정적 문서(public/recap/2026)로 둔다.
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

alter table recap_2026 enable row level security;

commit;
