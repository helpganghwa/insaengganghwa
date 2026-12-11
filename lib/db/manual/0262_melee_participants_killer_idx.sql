-- 0262 (2026-12-11) 대난투 처치 수 인덱스 — 렉 조사.
--  · 대난투 순위·결과 화면(lib/game/melee/ranking.ts, result-view.ts)이 행마다 "이 회차에서 이 사람이 쓰러뜨린 수"를
--    (battle_id, killer_user_id)로 센다. 기존 인덱스는 (battle_id, user_id)·(battle_id, final_rank)·(user_id)뿐이라 행마다
--    그 회차 참가자 전체를 다시 읽었다(호출당 최대 0.3초, 35일 466초).
--  · 칭호 판정의 처치 수 조회도 같은 모양이라 함께 빨라진다. 데이터·결과 변화 없음, 코드 배포와 순서 무관.
-- CONCURRENTLY는 트랜잭션 안에서 못 돌린다 — apply-migration.ts 대신 단독 실행할 것(0241과 같다).
create index concurrently if not exists melee_participants_battle_killer_idx
  on public.melee_participants (battle_id, killer_user_id)
  where killer_user_id is not null;
