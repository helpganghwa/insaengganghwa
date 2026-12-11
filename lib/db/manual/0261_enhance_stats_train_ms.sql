-- 0261 (2026-12-11) 강화 누적 표에 단련 시간(train_ms) — 하루 활동 '전체' 탭 렉 개선.
--
-- 증상: 하루 활동 '전체' 탭의 통산(getLifetimeStats)이 그 유저의 강화 기록 전체를 sum(elapsed_ms + reduced_ms)로 훑었다.
--   기록 204만 건 계정은 5~6초로 탭 제한(3.5초)을 넘어 항상 실패 화면 + 풀 교체, 평균도 1.5초(12-10 렉 조사).
-- 수정: 시도·성공·유지·하락 횟수는 이미 enhance_stats에 있다. 빠진 단련 시간만 누적 칸으로 더한다.
--   반영 규칙은 enhance_stats_next 한 곳(수령 apply·재구성 rebuild가 같은 함수) — 0219 원칙 그대로.
-- 함수 다섯 개를 같은 트랜잭션에서 다시 만든다: init·next·save는 본문이 바뀌고, apply·rebuild는 본문이 0221·0255와
--   같지만 다시 만들어 오래 붙어 있는 연결의 plpgsql 캐시가 새 행 모양으로 다시 컴파일되게 한다.
--
-- 순서: 0261 적용 → scripts/enhance-train-ms-backfill.ts --apply(기존 값 채우기) → 코드 배포.
--   (적용 직후부터 새 수령은 train_ms를 더한다. 백필은 행 락을 쥔 뒤 last_log_id까지의 합으로 덮어써 경합이 없다.)
-- 롤백: 코드만 되돌리면 된다(칸이 남아도 무해). 칸까지 지우려면 0219·0221·0255의 함수 본문을 다시 적용한 뒤 drop column.
begin;
set local lock_timeout = '3s';

alter table enhance_stats add column if not exists train_ms bigint not null default 0;

create or replace function enhance_stats_init(p_user uuid, p_server smallint)
returns enhance_stats language plpgsql immutable as $$
declare s enhance_stats;
begin
  s.user_id := p_user; s.server_id := p_server; s.ready := false;
  s.total := 0; s.ok := 0; s.mega := 0; s.down := 0; s.down9 := 0; s.cliff := 0; s.crown := 0;
  s.owl := 0; s.early := 0; s.weekend := 0; s.friday := 0; s.monday_down := 0; s.evening := 0; s.lunch := 0;
  s.five_min := 0; s.aging := 0; s.carefree := 0; s.lightning := 0;
  s.last_result := null; s.cur_run := 0;
  s.succ_run_max := 0; s.mega_run_max := 0; s.down_run_max := 0; s.hold_run_max := 0; s.nodown_run := 0;
  s.ok_run := 0; s.ok_after_down := false; s.phoenix_ok := false;
  s.cur_day := null; s.day_cnt := 0; s.day_night_cnt := 0; s.day_all_night := false;
  s.day_has9 := false; s.day_has18 := false; s.day_max := 0; s.night_day_max := 0;
  s.insomnia_closed := 0; s.commuter_closed := 0; s.day_run := 0; s.day_run_max := 0;
  s.first100_at := null; s.beginner_ok := false; s.last_log_id := null; s.updated_at := null; -- 저장 시 now()
  s.train_ms := 0;
  return s;
end $$;

create or replace function enhance_stats_next(
  s enhance_stats, p_result enhance_result, p_from int, p_to int,
  p_elapsed bigint, p_reduced bigint, p_overdue bigint, p_at timestamptz
) returns enhance_stats language plpgsql stable as $$
declare
  lt timestamp := p_at at time zone 'Asia/Seoul';
  h int := extract(hour from lt)::int;
  dow int := extract(isodow from lt)::int;
  d date := lt::date;
  is_ok boolean := p_result in ('success', 'mega');
  is_down boolean := p_result = 'down';
  prev_first100 timestamptz := s.first100_at;
begin
  -- 횟수
  s.total := s.total + 1;
  -- 단련 시간(0261) = 자연 대기 + 다이아 단축 — 하루 활동 통산(getLifetimeStats)과 같은 정의.
  s.train_ms := s.train_ms + p_elapsed + coalesce(p_reduced, 0);
  if is_ok then s.ok := s.ok + 1; end if;
  if p_result = 'mega' then
    s.mega := s.mega + 1;
    if p_to = 100 then s.crown := s.crown + 1; end if;
  end if;
  if is_down then
    s.down := s.down + 1;
    if p_from % 10 = 9 then s.down9 := s.down9 + 1; end if;
    if p_from = 199 then s.cliff := s.cliff + 1; end if;
    if dow = 1 then s.monday_down := s.monday_down + 1; end if;
  end if;
  if h between 3 and 4 then s.owl := s.owl + 1; end if;
  if h between 5 and 6 then s.early := s.early + 1; end if;
  if dow in (6, 7) then s.weekend := s.weekend + 1; end if;
  if dow = 5 and h >= 20 then s.friday := s.friday + 1; end if;
  if h between 18 and 20 then s.evening := s.evening + 1; end if;
  if h = 12 then s.lunch := s.lunch + 1; end if;
  if p_elapsed <= 300000 then s.five_min := s.five_min + 1; end if;
  if coalesce(p_overdue, 0) >= 86400000 then s.aging := s.aging + 1; end if;
  if coalesce(p_overdue, 0) >= 604800000 then s.carefree := s.carefree + 1; end if;
  if p_elapsed <= 60000 and p_reduced > 0 then s.lightning := s.lightning + 1; end if;

  -- 같은 결과 최장 연속
  if s.last_result is not distinct from p_result then s.cur_run := s.cur_run + 1; else s.cur_run := 1; end if;
  case p_result
    when 'success' then s.succ_run_max := greatest(s.succ_run_max, s.cur_run);
    when 'mega' then s.mega_run_max := greatest(s.mega_run_max, s.cur_run);
    when 'down' then s.down_run_max := greatest(s.down_run_max, s.cur_run);
    else s.hold_run_max := greatest(s.hold_run_max, s.cur_run);
  end case;
  -- 하락 직후 성공 연속(성공·대성공 합산)
  if is_ok then
    if s.last_result in ('success', 'mega') then
      s.ok_run := s.ok_run + 1;
    else
      s.ok_run := 1;
      s.ok_after_down := coalesce(s.last_result = 'down', false);
    end if;
    if s.ok_after_down and s.ok_run >= 10 then s.phoenix_ok := true; end if;
  else
    s.ok_run := 0;
    s.ok_after_down := false;
  end if;
  s.nodown_run := case when is_down then 0 else s.nodown_run + 1 end;
  s.last_result := p_result;

  -- 일 단위. 날짜가 앞서는 로그(자정 경계 동시 수령)는 오늘 칸에 합친다.
  if s.cur_day is null or d > s.cur_day then
    if s.cur_day is not null then
      if s.day_all_night then s.insomnia_closed := s.insomnia_closed + 1; end if;
      if s.day_has9 and s.day_has18 then s.commuter_closed := s.commuter_closed + 1; end if;
      s.day_run := case when d = s.cur_day + 1 then s.day_run + 1 else 1 end;
    else
      s.day_run := 1;
    end if;
    s.cur_day := d;
    s.day_cnt := 1;
    s.day_night_cnt := case when h < 6 then 1 else 0 end;
    s.day_all_night := h < 6;
    s.day_has9 := h = 9;
    s.day_has18 := h = 18;
  else
    s.day_cnt := s.day_cnt + 1;
    if h < 6 then s.day_night_cnt := s.day_night_cnt + 1; end if;
    s.day_all_night := s.day_all_night and h < 6;
    s.day_has9 := s.day_has9 or h = 9;
    s.day_has18 := s.day_has18 or h = 18;
  end if;
  s.day_max := greatest(s.day_max, s.day_cnt);
  s.night_day_max := greatest(s.night_day_max, s.day_night_cnt);
  s.day_run_max := greatest(s.day_run_max, s.day_run);

  -- 최초 +100 · 초심(+100 이후 +1에서 시작)
  if prev_first100 is not null and p_from = 1 and p_at > prev_first100 then s.beginner_ok := true; end if;
  if prev_first100 is null and p_to >= 100 then s.first100_at := p_at; end if;
  return s;
end $$;

create or replace function enhance_stats_save(s enhance_stats) returns void language plpgsql as $$
begin
  update enhance_stats t set
    ready = s.ready, total = s.total, ok = s.ok, mega = s.mega, down = s.down, down9 = s.down9,
    cliff = s.cliff, crown = s.crown, owl = s.owl, early = s.early, weekend = s.weekend, friday = s.friday,
    monday_down = s.monday_down, evening = s.evening, lunch = s.lunch, five_min = s.five_min,
    aging = s.aging, carefree = s.carefree, lightning = s.lightning,
    last_result = s.last_result, cur_run = s.cur_run, succ_run_max = s.succ_run_max,
    mega_run_max = s.mega_run_max, down_run_max = s.down_run_max, hold_run_max = s.hold_run_max,
    nodown_run = s.nodown_run, ok_run = s.ok_run, ok_after_down = s.ok_after_down, phoenix_ok = s.phoenix_ok,
    cur_day = s.cur_day, day_cnt = s.day_cnt, day_night_cnt = s.day_night_cnt, day_all_night = s.day_all_night,
    day_has9 = s.day_has9, day_has18 = s.day_has18, day_max = s.day_max, night_day_max = s.night_day_max,
    insomnia_closed = s.insomnia_closed, commuter_closed = s.commuter_closed,
    day_run = s.day_run, day_run_max = s.day_run_max,
    first100_at = s.first100_at, beginner_ok = s.beginner_ok, last_log_id = s.last_log_id,
    train_ms = s.train_ms,
    updated_at = now()
  where t.user_id = s.user_id and t.server_id = s.server_id;
end $$;

create or replace function enhance_stats_apply(
  p_user uuid, p_server smallint, p_ueid bigint, p_log_id bigint, p_result enhance_result,
  p_from int, p_to int, p_elapsed bigint, p_reduced bigint, p_overdue bigint, p_at timestamptz
) returns boolean language plpgsql as $$
declare
  s enhance_stats;
  e enhance_equip_stats;
begin
  begin
    select * into s from enhance_stats where user_id = p_user and server_id = p_server for update;
    if not found then
      insert into enhance_stats (user_id, server_id, ready)
      values (p_user, p_server, not exists(
        select 1 from enhancement_logs where user_id = p_user and server_id = p_server and id <> p_log_id))
      on conflict (user_id, server_id) do nothing;
      select * into s from enhance_stats where user_id = p_user and server_id = p_server for update;
    end if;
    if not s.ready then return false; end if; -- 재구성 전 — 재구성이 이 로그까지 센다
    -- 같은 기록을 연달아 두 번 받으면 두 번째는 무시(0221). 0219 첫 배포판의 수령 코드 호출 + 0220 트리거가
    -- 같은 문장 안에서 행 락을 쥔 채 연달아 부르므로, 직전 반영 기록과 같은지만 보면 된다.
    if s.last_log_id = p_log_id then return true; end if;

    s := enhance_stats_next(s, p_result, p_from, p_to, p_elapsed, p_reduced, p_overdue, p_at);
    s.last_log_id := p_log_id;
    perform enhance_stats_save(s);

    select * into e from enhance_equip_stats where user_equipment_id = p_ueid for update;
    if not found then e := enhance_equip_init(p_ueid, p_user, p_server); end if;
    e := enhance_equip_next(e, p_result, p_from, p_to, p_at);
    perform enhance_equip_save(e);
    return true;
  exception when others then
    -- 강화 수령을 막지 않는다. 누적이 한 건 빠졌을 수 있으니 재구성 대상으로 돌린다.
    raise warning 'enhance_stats_apply failed user=% log=%: %', p_user, p_log_id, sqlerrm;
  end;
  begin
    update enhance_stats set ready = false where user_id = p_user and server_id = p_server;
  exception when others then
    null;
  end;
  return false;
end $$;

create or replace function enhance_stats_rebuild(p_user uuid, p_server smallint, p_upto_id bigint default null)
returns int language plpgsql as $$
declare
  s enhance_stats;
  e enhance_equip_stats;
  r record;
  cur_ue bigint;
  n int;
  m bigint;
  seen int;
  locked boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('enhance_stats_rebuild'), hashtext(p_user::text || ':' || p_server::text));
  if p_upto_id is null and exists(
    select 1 from enhance_stats where user_id = p_user and server_id = p_server and ready) then
    return 0; -- 앞선 재구성이 끝냈다
  end if;

  loop
    -- offset 0: max(id)를 pkey 역방향 스캔으로 바꾸지 못하게 막는 울타리(0255).
    select max(x.id) into m from (
      select id from enhancement_logs
      where user_id = p_user and server_id = p_server and (p_upto_id is null or id <= p_upto_id)
      offset 0
    ) x;
    m := coalesce(m, 0);

    s := enhance_stats_init(p_user, p_server);
    n := 0;
    for r in
      select * from (
        select id, result, from_level, to_level, elapsed_ms, reduced_ms, overdue_ms, created_at
        from enhancement_logs
        where user_id = p_user and server_id = p_server and id <= m
        offset 0
      ) x
      order by x.id
    loop
      s := enhance_stats_next(s, r.result, r.from_level, r.to_level, r.elapsed_ms, r.reduced_ms, r.overdue_ms, r.created_at);
      s.last_log_id := r.id;
      n := n + 1;
    end loop;

    delete from enhance_equip_stats where user_id = p_user and server_id = p_server;
    cur_ue := null;
    for r in
      select ueid, result, from_level, to_level, created_at from (
        select id, user_equipment_id as ueid, result, from_level, to_level, created_at
        from enhancement_logs
        where user_id = p_user and server_id = p_server and id <= m
        offset 0
      ) x
      order by x.ueid, x.id
    loop
      if cur_ue is distinct from r.ueid then
        if cur_ue is not null then perform enhance_equip_save(e); end if;
        e := enhance_equip_init(r.ueid, p_user, p_server);
        cur_ue := r.ueid;
      end if;
      e := enhance_equip_next(e, r.result, r.from_level, r.to_level, r.created_at);
    end loop;
    if cur_ue is not null then perform enhance_equip_save(e); end if;

    if not locked then
      insert into enhance_stats (user_id, server_id, ready) values (p_user, p_server, false)
      on conflict (user_id, server_id) do nothing;
      perform 1 from enhance_stats where user_id = p_user and server_id = p_server for update;
      locked := true;
    end if;
    select count(*) into seen from (
      select 1 from enhancement_logs
      where user_id = p_user and server_id = p_server and id <= m
      offset 0
    ) x;
    exit when seen = n;
  end loop;

  -- ② 락을 쥔 뒤: ① 이후 커밋된 기록을 이어 센다(수령 경로와 같은 순서·같은 함수). id > m은 표 끝 몇 건이라 pkey가 맞다.
  for r in
    select id, user_equipment_id as ueid, result, from_level, to_level, elapsed_ms, reduced_ms, overdue_ms, created_at
    from enhancement_logs
    where user_id = p_user and server_id = p_server and id > m and (p_upto_id is null or id <= p_upto_id)
    order by id
  loop
    s := enhance_stats_next(s, r.result, r.from_level, r.to_level, r.elapsed_ms, r.reduced_ms, r.overdue_ms, r.created_at);
    s.last_log_id := r.id;
    n := n + 1;
    select * into e from enhance_equip_stats where user_equipment_id = r.ueid;
    if not found then e := enhance_equip_init(r.ueid, p_user, p_server); end if;
    e := enhance_equip_next(e, r.result, r.from_level, r.to_level, r.created_at);
    perform enhance_equip_save(e);
  end loop;

  s.ready := true;
  perform enhance_stats_save(s);
  return n;
end $$;

revoke execute on function enhance_stats_init(uuid, smallint) from public, anon, authenticated;
revoke execute on function enhance_stats_next(enhance_stats, enhance_result, int, int, bigint, bigint, bigint, timestamptz) from public, anon, authenticated;
revoke execute on function enhance_stats_save(enhance_stats) from public, anon, authenticated;
revoke execute on function enhance_stats_apply(uuid, smallint, bigint, bigint, enhance_result, int, int, bigint, bigint, bigint, timestamptz) from public, anon, authenticated;
revoke execute on function enhance_stats_rebuild(uuid, smallint, bigint) from public, anon, authenticated;

commit;
