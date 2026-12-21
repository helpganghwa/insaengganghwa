-- 0265 (2026-12-21) 역사 위키 '왕좌' — 랭킹 1위(왕좌)를 누가 언제부터 언제까지 지켰는지의 정본.
-- ranking_leaders는 지금의 1위 한 줄뿐이고, world_events(rank_leader)는 9월 22일부터만 남아 그 앞은 길드 감사 기록에만 있다.
-- 왕좌의 계보는 이 표 하나로 읽는다. 1위 교체 크론(runRankingLeaders)이 바뀔 때마다 이전 줄을 닫고 새 줄을 연다.
-- 첫 기록(8월 24일~)은 scripts/backfill-throne-reigns.ts로 한 번 채운다. 탈퇴자는 user_id만 남고 화면에서 '떠난 대장장이'로 적는다.
create table if not exists throne_reigns (
  id bigserial primary key,
  server_id smallint not null,
  metric text not null,
  user_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists throne_reigns_metric_idx on throne_reigns (server_id, metric, started_at);
-- 왕좌마다 지금의 주인은 한 줄뿐.
create unique index if not exists throne_reigns_open_uq on throne_reigns (server_id, metric) where ended_at is null;

-- 역사 페이지의 읽기 전용 역할(스테이징이 프로덕션을 읽는 경로)에도 읽기 권한. 역할이 없는 DB는 건너뛴다.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'history_reader') then
    grant select on throne_reigns to history_reader;
  end if;
end $$;
