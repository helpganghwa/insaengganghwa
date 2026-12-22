-- 0267 (2026-12-22) 미접속 닉네임 회수 이력 뷰 — 역사 위키가 '그때 당시 이름'을 보여 주기 위함.
-- 회수(lib/game/nickname-reclaim.ts)는 이름을 기본형으로 바꾸고 통지 우편 한 통만 남긴다. 그 우편 본문
-- "닉네임 '옛 이름'이(가) '새 이름'(으)로 초기화되었어요"에서 두 이름만 꺼낸다(본문 문구를 바꾸면 이 정규식도 함께).
-- 우편함 전체를 열지 않도록 뷰만 history_reader에 준다(뷰는 소유자 권한으로 우편함을 읽는다).
create or replace view nickname_reclaims as
select
  m.user_id,
  m.server_id,
  substring(m.body from $re$닉네임 '(.+)'(?:이|가) '[^']+'(?:으로|로) 초기화$re$) as old_name,
  substring(m.body from $re$'([^']+)'(?:으로|로) 초기화$re$) as new_name,
  m.created_at
from mailbox m
where m.type = 'notice'
  and m.title = '오래 자리를 비워 닉네임이 초기화되었어요';

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'history_reader') then
    grant select on nickname_reclaims to history_reader;
  end if;
end $$;
