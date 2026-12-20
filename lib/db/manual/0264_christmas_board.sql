-- 0264 (2026-12-17) 크리스마스 성탄 보드(주사위 보드). lib/game/christmas/board-config.ts · board.ts, docs/CHRISTMAS.md §8.
--
-- 규칙: 개인 보드 24칸. 주사위는 무료(접속·오늘의 할 일 4종·보급 우편)와 구매(대난투 포인트·마일리지 합쳐 하루 10개, 오너먼트·💎 각 하루 5개).
-- 칸 보상의 오너먼트는 오너먼트 지갑의 bonus(교환 전용, 도달 보상 누적 total에는 넣지 않는다 — 12-17 사용자 확정)로 들어간다.
-- 길드 세금 칸 둘은 길드 곳간(💎 guilds.tax_pool_diamond · 📦 guilds.tax_pool_boxes)에 직접 적립(12-18 📦 칸 추가 → tax_box 열).
--  - 굴림 기록 christmas_board_rolls 한 행 = 한 번 굴리기(서버가 정한 눈·이벤트). 확률 검증·내 기록 화면의 정본.
--  - 주사위 원장 christmas_board_dice_ledger: 받기·사기·우편·굴리기(−)를 ref로 멱등 기록, 지갑(christmas_board.dice)은 캐시.
-- 새 표 + 0263 표에 열 하나 추가(기본값 0) — 코드보다 먼저 적용해도 무해. 멱등.
begin;

create table if not exists christmas_board (
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  pos smallint not null default 0,
  lap integer not null default 0,
  sock integer not null default 0,
  next_double boolean not null default false,
  next_move2 boolean not null default false,
  dice integer not null default 0,
  rolls integer not null default 0,
  -- 총 획득(화면 '총 획득' 팝업) — 보드에서 받은 것만.
  orn bigint not null default 0,
  gem bigint not null default 0,
  box integer not null default 0,
  tax bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, server_id),
  check (dice >= 0 and pos between 0 and 23)
);
-- 길드원 기여 순위(세금 합) — 길드원 목록과 조인.
-- 12-18 길드 세금 📦 칸 — 이미 표를 만든 DB(스테이징)에도 열만 더한다.
alter table christmas_board add column if not exists tax_box integer not null default 0;
create index if not exists christmas_board_tax_idx on christmas_board (server_id, tax desc) where tax > 0;

create table if not exists christmas_board_daily (
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  kst_day date not null,
  -- 받은 오늘의 할 일(login·raid·expedition·melee·tower).
  tasks text[] not null default '{}',
  buy_point smallint not null default 0,
  buy_orn smallint not null default 0,
  buy_gem smallint not null default 0,
  primary key (user_id, server_id, kst_day)
);

create table if not exists christmas_board_rolls (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  roll_no integer not null,
  die smallint not null check (die between 1 and 6),
  events jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists christmas_board_rolls_user_idx on christmas_board_rolls (user_id, server_id, id desc);

create table if not exists christmas_board_dice_ledger (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  server_id smallint not null,
  delta integer not null,
  reason text not null check (reason in ('task', 'buy_point', 'buy_mileage', 'buy_orn', 'buy_gem', 'mail', 'tile', 'roll', 'admin')),
  ref text,
  created_at timestamptz not null default now()
);
create unique index if not exists christmas_board_dice_ledger_ref_uq on christmas_board_dice_ledger (ref) where ref is not null;
create index if not exists christmas_board_dice_ledger_user_idx on christmas_board_dice_ledger (user_id, server_id, created_at desc);

-- 오너먼트 지갑: 보드 오너먼트(교환 전용). 사용 가능 = total + bonus − spent, 도달 보상은 total만.
alter table christmas_ornament add column if not exists bonus bigint not null default 0;
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'christmas_ornament'::regclass and contype = 'c' loop
    execute format('alter table christmas_ornament drop constraint %I', c);
  end loop;
end $$;
alter table christmas_ornament add constraint christmas_ornament_spent_ck check (spent >= 0 and bonus >= 0 and spent <= total + bonus);

-- 원장 kind에 'board'(보드 오너먼트 +) 추가.
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'christmas_ornament_ledger'::regclass and contype = 'c' loop
    execute format('alter table christmas_ornament_ledger drop constraint %I', c);
  end loop;
end $$;
alter table christmas_ornament_ledger add constraint christmas_ornament_ledger_kind_ck check (kind in ('earn', 'exchange', 'board'));

-- 12-18 💎 주사위 구매(하루 5개) — 이미 표를 만든 DB(스테이징)에도 열·사유를 더한다. 멱등.
alter table christmas_board_daily add column if not exists buy_gem smallint not null default 0;
alter table christmas_board_dice_ledger drop constraint if exists christmas_board_dice_ledger_reason_check;
alter table christmas_board_dice_ledger add constraint christmas_board_dice_ledger_reason_check
  check (reason in ('task', 'buy_point', 'buy_mileage', 'buy_orn', 'buy_gem', 'mail', 'tile', 'roll', 'admin'));

-- RLS deny-all 백스톱(0113 규칙). 멱등.
alter table christmas_board enable row level security;
alter table christmas_board_daily enable row level security;
alter table christmas_board_rolls enable row level security;
alter table christmas_board_dice_ledger enable row level security;

commit;
