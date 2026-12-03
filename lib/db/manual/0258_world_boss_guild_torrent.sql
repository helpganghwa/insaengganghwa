-- 0258 (2026-12-03) 길드 쟁탈 월드보스 급류 공격(docs/WORLD-BOSS-GUILD.md §3) — 공격 1번이 한 번에 굴리는 10타에서
--   "공격 5타(한 타씩, 바로 확정) + 급류 추가 공격 최대 10타(한 타씩, 멈추면 확정·반격이면 잃음)"로 바뀌고, 한 타마다 저장된다.
--  - hits    : 공격 5타(지금까지 친 만큼).
--  - extra   : 급류 타격(반격은 {"x":true}).
--  - pending : 아직 확정되지 않은 급류 피해(멈추거나 10타를 채우거나 자정·정산 때 확정, 반격이면 0).
--  - score   : 확정된 피해(공격 5타 + 확정된 급류).
--  - status  : 'base'(공격 5타 중) · 'push'(급류 고르는 중) · 'done'.
--  - ended   : 'stop' · 'max' · 'counter' · 'midnight'(자정에 확정) · 'settle'(보스 정산 때 확정).
--  - step    : 지금까지 처리한 한 타 수 — 화면이 보낸 step과 다르면 이미 처리된 요청(재전송·두 번 누름)으로 보고 지금 상태만 돌려준다.
-- 기존 행(10타 한 번에)은 끝난 공격으로 둔다(status 기본값 'done').
-- ⚠ 코드보다 **먼저** 적용할 것 — 열 추가뿐이고 기본값이 있어 옛 코드에도 무해.
begin;
set local lock_timeout = '3s';

alter table world_boss_guild_hits
  add column if not exists extra jsonb not null default '[]'::jsonb,
  add column if not exists pending bigint not null default 0 check (pending >= 0),
  add column if not exists status text not null default 'done' check (status in ('base', 'push', 'done')),
  add column if not exists ended text check (ended in ('stop', 'max', 'counter', 'midnight', 'settle')),
  add column if not exists step integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

-- 끝나지 않은 공격(자정·정산 확정 대상)만 찾는 부분 색인.
create index if not exists world_boss_guild_hits_open_idx on world_boss_guild_hits (boss_id, kst_date) where status <> 'done';
-- 길드 오늘 공격 목록(상세 화면).
create index if not exists world_boss_guild_hits_guild_day_idx on world_boss_guild_hits (boss_id, guild_id, kst_date);
commit;
