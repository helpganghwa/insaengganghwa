-- 0260 (2026-12-05) 월드보스 아바타 보너스 규칙을 보스마다 기록 — "아바타가 입은 장비와 같은 장비일 때만 +50%"(사용자 결정).
--  - 옛 규칙: 대표 아바타가 있으면 약점(원정대 보스)·추천(카르나스) 장비로 갈아입은 부위도 +50% 유지.
--  - 떠 있는 보스의 형평성을 위해 새 규칙은 이 업데이트 뒤 소환되는 보스부터. 기존 행은 기본값 false = 옛 규칙.
--  - 새 코드의 소환(admin.ts)만 true로 넣는다. 옛 코드가 먼저 소환해도 false라 어긋나지 않는다.
-- ⚠ 코드보다 **먼저** 적용할 것 — 새 코드가 이 열을 읽는다.
begin;
set local lock_timeout = '3s';

alter table world_bosses add column if not exists avatar_strict boolean not null default false;

commit;
