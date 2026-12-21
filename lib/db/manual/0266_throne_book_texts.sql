-- 0266 (2026-12-21) 역사 위키 '왕좌의 계보' 본문 — 이야기꾼은 제안만 하고 운영자가 확인해 적용한다(0203 시대 요약과 같은 방식).
-- 글 조각마다 한 줄: key = era:<시작일> | king | throne:<왕좌> | former:<user_id> | ending.
-- body는 위키에 나가는 정본 {title?, paras[]}. 처음 보는 조각은 집계 문장(source='code')으로 넣어 두고 제안을 함께 단다.
-- proposed_facts_hash는 '이 사실표로는 이미 제안했다(또는 버렸다)'는 표시 — 같은 사실표로 다시 만들지 않는다.
create table if not exists throne_book_texts (
  server_id smallint not null,
  key text not null,
  body jsonb not null,
  facts_hash text not null,
  -- code(집계 문장) | ai(제안 적용) | manual(운영자 수정)
  source text not null default 'code',
  proposed jsonb,
  proposed_facts_hash text,
  proposed_at timestamptz,
  -- 지금의 사실표로 더는 쓰이지 않는 조각(시대가 합쳐졌거나, 먼저 앉았던 사람이 바뀜). 화면에 내지 않는다.
  retired boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (server_id, key)
);

-- 역사 페이지의 읽기 전용 역할(스테이징이 프로덕션을 읽는 경로) — 본문, 그리고 왕좌 주인의 이름·얼굴에 필요한 열만.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'history_reader') then
    grant select on throne_book_texts to history_reader;
    grant select (user_id, server_id, nickname, active_profile_id) on characters to history_reader;
    grant select (id, rotations, options) on user_profiles to history_reader;
  end if;
end $$;
