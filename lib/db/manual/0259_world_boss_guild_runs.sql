-- 0259 (2026-12-04) 길드 쟁탈 월드보스 공격 횟수 — "날짜마다 1번"에서 "보스마다 2번"으로(사용자 결정, docs/WORLD-BOSS-GUILD.md §3).
--  - run_no : 이 보스에서 몇 번째 공격인지(1·2). 같은 날 두 번 칠 수 있어 (boss, user, kst_date) 유일 조건을 (boss, user, run_no)로 바꾼다.
--  - 끝나지 않은 공격은 한 사람에 하나만(부분 유일) — 두 탭에서 동시에 새 공격을 여는 것을 막는다.
--  - kst_date 열은 공격을 시작한 날로 남긴다(화면 표시용). 자정 확정은 없어진다(정산 때만 확정).
-- 기존 행은 날짜·id 순으로 run_no를 매긴다(스테이징 테스트 행뿐, 프로덕션은 0257·0258과 함께 처음 적용).
-- ⚠ 코드보다 **먼저** 적용할 것 — 옛 코드는 on conflict (boss_id, user_id, kst_date)를 쓰므로 0259 뒤에는 새 코드가 필요하다(배포를 같이 묶는다).
begin;
set local lock_timeout = '3s';

alter table world_boss_guild_hits add column if not exists run_no smallint not null default 1;

update world_boss_guild_hits h set run_no = r.n
  from (select id, row_number() over (partition by boss_id, user_id order by kst_date, id) as n from world_boss_guild_hits) r
 where r.id = h.id and h.run_no <> r.n;

drop index if exists world_boss_guild_hits_day_uq;
create unique index if not exists world_boss_guild_hits_run_uq on world_boss_guild_hits (boss_id, user_id, run_no);
create unique index if not exists world_boss_guild_hits_open_uq on world_boss_guild_hits (boss_id, user_id) where status <> 'done';
-- 자정 확정이 없어져 날짜 기준 부분 색인은 필요 없다(정산 확정은 boss_id로 찾는다).
drop index if exists world_boss_guild_hits_open_idx;
create index if not exists world_boss_guild_hits_open_boss_idx on world_boss_guild_hits (boss_id) where status <> 'done';
commit;
