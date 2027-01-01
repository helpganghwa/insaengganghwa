-- 0268: 월드보스 출전 아바타(01-02, #748).
--  보스 종류(party 원정대 보스 · solo 여왕 · guild 카르나스)마다 출전 아바타를 따로 기억한다. 없으면 대표 아바타(characters.active_profile_id)로 출전.
--  보스 화면에서 아바타를 고르거나 추천 장착해도 대표 아바타는 바뀌지 않는다(무한의 탑 tower_progress.last_profile_id와 같은 방식).
--  아바타를 반환(삭제)하거나 신고 처리로 지우면 cascade로 행이 사라져 대표 아바타로 돌아간다.
-- 신설 표라 코드보다 먼저 적용해도 무해.
begin;

create table if not exists world_boss_sortie_avatars (
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  kind text not null check (kind in ('party', 'solo', 'guild')),
  profile_id uuid not null references user_profiles(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (user_id, server_id, kind)
);
create index if not exists world_boss_sortie_avatars_profile_idx on world_boss_sortie_avatars (profile_id);
alter table world_boss_sortie_avatars enable row level security;

commit;
