import 'server-only';

/**
 * 칭호 서버 전용 정의 — 획득 조건·난이도. 클라이언트로 새어나가면 안 된다(TITLES.md §3.5).
 * cond는 "발견 후" 공개용 설명 텍스트이자 판정 구현(judge.ts)의 명세.
 * 생성: bun run scripts/gen-title-defs.ts (수동 수정 금지)
 */
export type TitleSecret = { code: string; cat: string; cond: string; diff: '쉬움' | '중간' | '어려움' | '한정'; req?: { items: string[]; min: number } };

export const TITLE_SECRETS: TitleSecret[] = [
 {
  code: "rank_combat",
  cat: "랭킹 1위",
  cond: "전투력 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "rank_max",
  cat: "랭킹 1위",
  cond: "최고 강화 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "rank_sum",
  cat: "랭킹 1위",
  cond: "합산 강화 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "rank_raid",
  cat: "랭킹 1위",
  cond: "레이드 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "rank_melee",
  cat: "랭킹 1위",
  cond: "대난투 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "zone_executor",
  cat: "조건부",
  cond: "구역 집행관으로 배치되어 있는 동안",
  diff: "중간"
 },
 {
  code: "melee_champion",
  cat: "조건부",
  cond: "어제 대난투 1위 — 오늘 하루 동안",
  diff: "어려움"
 },
 {
  code: "melee_shame",
  cat: "조건부",
  cond: "어제 대난투 꼴찌 — 오늘 하루 동안",
  diff: "쉬움"
 },
 {
  code: "raid_hero",
  cat: "조건부",
  cond: "어제 레이드 데미지 1위 — 오늘 하루 동안",
  diff: "어려움"
 },
 {
  code: "rich_apex",
  cat: "조건부",
  cond: "현재 서버 다이아 보유량 1위인 동안",
  diff: "어려움"
 },
 {
  code: "guild_top",
  cat: "조건부",
  cond: "길드 랭킹 1위 길드 소속인 동안",
  diff: "어려움"
 },
 {
  code: "guild_flag",
  cat: "조건부",
  cond: "길드장인 동안",
  diff: "쉬움"
 },
 {
  code: "guild_top_leader",
  cat: "조건부",
  cond: "길드 랭킹 1위 길드의 길드장인 동안",
  diff: "어려움"
 },
 {
  code: "guild_top_vice",
  cat: "조건부",
  cond: "길드 랭킹 1위 길드의 부길드장인 동안",
  diff: "어려움"
 },
 {
  code: "broke_now",
  cat: "조건부",
  cond: "다이아 보유량이 정확히 0인 동안",
  diff: "쉬움"
 },
 {
  code: "star_holder",
  cat: "조건부",
  cond: "+200 이상 장비를 장착 중인 동안",
  diff: "어려움"
 },
 {
  code: "full_armed",
  cat: "조건부",
  cond: "3슬롯 전부 +100 이상 장착 중인 동안",
  diff: "어려움"
 },
 {
  code: "lib_first",
  cat: "해방",
  cond: "첫 해방 달성",
  diff: "중간"
 },
 {
  code: "lib_holder",
  cat: "해방",
  cond: "해방 아이템 3개 이상 보유 중인 동안",
  diff: "중간"
 },
 {
  code: "lib_ten",
  cat: "해방",
  cond: "해방 아이템 10개 이상 보유 중인 동안",
  diff: "어려움"
 },
 {
  code: "champ_5",
  cat: "해방",
  cond: "아이템 챔피언(1위) 5개 이상 보유 중인 동안",
  diff: "어려움"
 },
 {
  code: "enhance_100",
  cat: "강화",
  cond: "+100 도달",
  diff: "중간"
 },
 {
  code: "enhance_200",
  cat: "강화",
  cond: "+200 도달",
  diff: "어려움"
 },
 {
  code: "win_streak",
  cat: "강화",
  cond: "강화 성공 10연속",
  diff: "중간"
 },
 {
  code: "down_streak",
  cat: "강화",
  cond: "강화 하락 5연속",
  diff: "중간"
 },
 {
  code: "down_10",
  cat: "강화",
  cond: "강화 하락 10연속",
  diff: "어려움"
 },
 {
  code: "hold_streak",
  cat: "강화",
  cond: "강화 유지 10연속",
  diff: "중간"
 },
 {
  code: "hold_20",
  cat: "강화",
  cond: "강화 유지 20연속",
  diff: "어려움"
 },
 {
  code: "phoenix",
  cat: "강화",
  cond: "강화 하락 직후 연속 성공 10회",
  diff: "중간"
 },
 {
  code: "double_joy",
  cat: "강화",
  cond: "강화 대성공 3연속",
  diff: "중간"
 },
 {
  code: "lucky_hammer",
  cat: "강화",
  cond: "강화 대성공 누적 100회",
  diff: "중간"
 },
 {
  code: "down_curse",
  cat: "강화",
  cond: "강화 하락 누적 100회",
  diff: "중간"
 },
 {
  code: "enhance_10000",
  cat: "강화",
  cond: "강화 누적 10,000회",
  diff: "어려움"
 },
 {
  code: "one_well",
  cat: "강화",
  cond: "한 장비에만 강화 누적 2,000회",
  diff: "어려움"
 },
 {
  code: "five_min",
  cat: "강화",
  cond: "대기 5분 이내의 강화를 100회 수령",
  diff: "중간"
 },
 {
  code: "aging",
  cat: "강화",
  cond: "강화 완료 후 24시간 넘게 두었다 수령 50회",
  diff: "중간"
 },
 {
  code: "balance_master",
  cat: "조건부",
  cond: "3슬롯 강화 레벨이 완전히 동일(+50 이상)한 동안",
  diff: "어려움"
 },
 {
  code: "owl",
  cat: "시간대",
  cond: "새벽 3~5시 강화 수령 30회",
  diff: "중간"
 },
 {
  code: "early_bird",
  cat: "시간대",
  cond: "아침 5~7시 강화 수령 30회",
  diff: "중간"
 },
 {
  code: "weekend",
  cat: "시간대",
  cond: "주말에 강화 수령 누적 100회",
  diff: "중간"
 },
 {
  code: "monday",
  cat: "시간대",
  cond: "월요일에 강화 하락 10회",
  diff: "중간"
 },
 {
  code: "friday",
  cat: "시간대",
  cond: "금요일 밤(20~24시) 강화 수령 100회",
  diff: "어려움"
 },
 {
  code: "supply_binge",
  cat: "보급",
  cond: "하루에 보급상자 50개 개봉",
  diff: "중간"
 },
 {
  code: "supply_5000",
  cat: "보급",
  cond: "보급상자 누적 5,000개 개봉",
  diff: "어려움"
 },
 {
  code: "supply_10000",
  cat: "보급",
  cond: "보급상자 누적 10,000개 개봉",
  diff: "어려움"
 },
 {
  code: "same_pull",
  cat: "보급",
  cond: "같은 아이템을 3연속 개봉",
  diff: "쉬움"
 },
 {
  code: "transcend_300",
  cat: "초월",
  cond: "초월 누적 300회",
  diff: "중간"
 },
 {
  code: "transcend_1000",
  cat: "초월",
  cond: "초월 누적 1,000회",
  diff: "어려움"
 },
 {
  code: "transcend_deep",
  cat: "초월",
  cond: "한 장비를 초월 30단계까지",
  diff: "어려움"
 },
 {
  code: "star_rain",
  cat: "초월",
  cond: "하루에 초월 100회",
  diff: "어려움"
 },
 {
  code: "codex_120",
  cat: "도감",
  cond: "도감의 모든 장비 수집",
  diff: "어려움"
 },
 {
  code: "raid_strike",
  cat: "레이드",
  cond: "레이드 단일 공격으로 5,000,000 데미지",
  diff: "어려움"
 },
 {
  code: "raid_365",
  cat: "레이드",
  cond: "레이드 참여 365회",
  diff: "어려움"
 },
 {
  code: "raid_volcano",
  cat: "레이드",
  cond: "화산 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "raid_temple",
  cat: "레이드",
  cond: "신전 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "raid_swamp",
  cat: "레이드",
  cond: "늪지대 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "raid_orc",
  cat: "레이드",
  cond: "오크 부락 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "raid_fallen",
  cat: "레이드",
  cond: "타락천사 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "raid_kingdom",
  cat: "레이드",
  cond: "왕국 보스 레이드 참여 100회",
  diff: "어려움"
 },
 {
  code: "melee_first_win",
  cat: "대난투",
  cond: "대난투 우승(서버당 하루 1명)",
  diff: "어려움"
 },
 {
  code: "melee_30_win",
  cat: "대난투",
  cond: "대난투 우승 30회",
  diff: "어려움"
 },
 {
  code: "melee_100_win",
  cat: "대난투",
  cond: "대난투 우승 100회",
  diff: "어려움"
 },
 {
  code: "melee_3streak",
  cat: "대난투",
  cond: "대난투 우승 3연속",
  diff: "어려움"
 },
 {
  code: "melee_top10",
  cat: "대난투",
  cond: "대난투 상위 10% 50회",
  diff: "어려움"
 },
 {
  code: "melee_podium",
  cat: "대난투",
  cond: "대난투 3위 이내 10회",
  diff: "어려움"
 },
 {
  code: "melee_30",
  cat: "대난투",
  cond: "대난투 참가 30회",
  diff: "중간"
 },
 {
  code: "melee_comet",
  cat: "대난투",
  cond: "첫 10회 참가 안에 우승",
  diff: "중간"
 },
 {
  code: "melee_last",
  cat: "대난투",
  cond: "대난투 꼴찌 1회",
  diff: "쉬움"
 },
 {
  code: "kong_line",
  cat: "대난투",
  cond: "대난투 2위 2회",
  diff: "중간"
 },
 {
  code: "tax_collector",
  cat: "점령전",
  cond: "집행관 수금 10회",
  diff: "중간"
 },
 {
  code: "siege_30",
  cat: "점령전",
  cond: "점령전 공격 참여 누적 30회",
  diff: "중간"
 },
 {
  code: "wall",
  cat: "점령전",
  cond: "점령전 방어 성공 참여 10회",
  diff: "중간"
 },
 {
  code: "tour_lord",
  cat: "점령전",
  cond: "서로 다른 구역 3곳에서 집행관 역임",
  diff: "어려움"
 },
 {
  code: "guild_founder",
  cat: "길드",
  cond: "길드를 창설",
  diff: "쉬움"
 },
 {
  code: "guild_donate",
  cat: "길드",
  cond: "길드 기부 누적 100회",
  diff: "중간"
 },
 {
  code: "no_guild_30",
  cat: "길드",
  cond: "길드 없이 7일 (길드 가입 시 해제)",
  diff: "쉬움"
 },
 {
  code: "friends_30",
  cat: "소셜",
  cond: "친구 30명",
  diff: "중간"
 },
 {
  code: "invite_1",
  cat: "소셜",
  cond: "초대로 1명 가입",
  diff: "쉬움"
 },
 {
  code: "invite_5",
  cat: "소셜",
  cond: "초대로 5명 가입",
  diff: "중간"
 },
 {
  code: "invite_20",
  cat: "소셜",
  cond: "초대로 20명 가입",
  diff: "어려움"
 },
 {
  code: "invite_50",
  cat: "소셜",
  cond: "초대로 50명 가입",
  diff: "어려움"
 },
 {
  code: "school_founder",
  cat: "소셜",
  cond: "초대한 유저 3명이 +100 도달",
  diff: "어려움"
 },
 {
  code: "sprout_scout",
  cat: "소셜",
  cond: "초대한 유저가 대난투 우승",
  diff: "어려움"
 },
 {
  code: "chat_1000",
  cat: "소셜",
  cond: "채팅 누적 1,000회",
  diff: "중간"
 },
 {
  code: "mention_100",
  cat: "소셜",
  cond: "채팅에서 멘션 100회 받음",
  diff: "중간"
 },
 {
  code: "checkin_30",
  cat: "일상",
  cond: "출석 누적 30일",
  diff: "중간"
 },
 {
  code: "checkin_365",
  cat: "일상",
  cond: "출석 누적 365일",
  diff: "어려움"
 },
 {
  code: "mail_1000",
  cat: "일상",
  cond: "우편 수령 누적 1,000통",
  diff: "어려움"
 },
 {
  code: "resident_10",
  cat: "일상",
  cond: "한 구역에 거주 10일",
  diff: "쉬움"
 },
 {
  code: "mover_30",
  cat: "일상",
  cond: "거주 이동 30회",
  diff: "중간"
 },
 {
  code: "time_gold",
  cat: "재화",
  cond: "다이아 시간 단축 누적 30일치",
  diff: "중간"
 },
 {
  code: "lucky_777",
  cat: "재화",
  cond: "다이아 보유량이 정확히 777인 순간",
  diff: "쉬움"
 },
 {
  code: "power_77777",
  cat: "재화",
  cond: "전투력이 정확히 77,777인 순간",
  diff: "어려움"
 },
 {
  code: "dragon_hoard",
  cat: "재화",
  cond: "다이아 10만 이상을 10일 내내 유지",
  diff: "어려움"
 },
 {
  code: "pay_first",
  cat: "후원",
  cond: "첫 결제",
  diff: "쉬움"
 },
 {
  code: "pay_5",
  cat: "후원",
  cond: "누적 결제 5만원",
  diff: "중간"
 },
 {
  code: "pay_20",
  cat: "후원",
  cond: "누적 결제 20만원",
  diff: "중간"
 },
 {
  code: "pay_50",
  cat: "후원",
  cond: "누적 결제 50만원",
  diff: "어려움"
 },
 {
  code: "pay_200",
  cat: "후원",
  cond: "누적 결제 200만원",
  diff: "어려움"
 },
 {
  code: "pay_500",
  cat: "후원",
  cond: "누적 결제 500만원",
  diff: "어려움"
 },
 {
  code: "pay_1000",
  cat: "후원",
  cond: "누적 결제 1,000만원",
  diff: "어려움"
 },
 {
  code: "pay_2000",
  cat: "후원",
  cond: "누적 결제 2,000만원",
  diff: "어려움"
 },
 {
  code: "two_mirrors",
  cat: "아바타",
  cond: "남/여 아바타 모두 생성",
  diff: "쉬움"
 },
 {
  code: "same_face_30",
  cat: "아바타",
  cond: "한 아바타를 30일 동안 유지",
  diff: "중간"
 },
 {
  code: "same_combo",
  cat: "아바타",
  cond: "같은 장비 조합으로 아바타 10회 생성",
  diff: "중간"
 },
 {
  code: "avatar_50",
  cat: "아바타",
  cond: "아바타 50개 보유",
  diff: "어려움"
 },
 {
  code: "avatar_1000",
  cat: "아바타",
  cond: "아바타 생성 1,000회",
  diff: "어려움"
 },
 {
  code: "avatar_slot_300",
  cat: "아바타",
  cond: "아바타 보관함 300칸",
  diff: "어려움"
 },
 {
  code: "full_course",
  cat: "조합",
  cond: "하루에 강화 수령·보급 개봉·레이드·대난투 전부 참여",
  diff: "쉬움"
 },
 {
  code: "pentagon",
  cat: "조합",
  cond: "랭킹 7종 모두 10위 이내에 드는 순간",
  diff: "어려움"
 },
 {
  code: "apex_shoot",
  cat: "조합",
  cond: "+100 이상 장비 3개를 장착하고 아바타 생성",
  diff: "어려움"
 },
 {
  code: "kintsugi_master",
  cat: "아이템 발동",
  cond: "흑금 대도를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_kintsugi_katana"
   ],
   min: 100
  }
 },
 {
  code: "starfield_master",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검을 +200 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_starfield_blade"
   ],
   min: 200
  }
 },
 {
  code: "frog_prince",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱 + 개구리 탈 망토 + 반딧불 충전기를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_frog_blowgun",
    "marsh_frog_hood",
    "marsh_frog_jar"
   ],
   min: 30
  }
 },
 {
  code: "true_witch",
  cat: "아이템 발동",
  cond: "마녀의 등불 + 호박등 드레스 + 마녀의 뾰족 모자를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_staff",
    "pumpkin_witch_dress",
    "pumpkin_witch_hat"
   ],
   min: 50
  }
 },
 {
  code: "winter_itself",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 설산 파수의 갑주 + 설화의 관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "temple_frostguard_garb",
    "temple_snowflake_crown"
   ],
   min: 50
  }
 },
 {
  code: "dawn_knight",
  cat: "아이템 발동",
  cond: "동트는 맹세 + 여명의 벽 + 새벽지기의 표식을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_sword",
    "kingdom_dawnguard_cuirass",
    "kingdom_dawnguard_ring"
   ],
   min: 50
  }
 },
 {
  code: "dragon_heir",
  cat: "아이템 발동",
  cond: "포효하는 용턱 + 흑룡의 비늘갑 + 화룡의 뿔관을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonjaw_halberd",
    "dragonknight_scale_armor",
    "volcano_dragonhorn_circlet"
   ],
   min: 100
  }
 },
 {
  code: "crown_touch",
  cat: "강화",
  cond: "+100 도달을 대성공으로 장식",
  diff: "어려움"
 },
 {
  code: "lightning",
  cat: "강화",
  cond: "강화 시작 1분 안에 보석으로 즉시 완성 30회",
  diff: "중간"
 },
 {
  code: "pure_way",
  cat: "강화",
  cond: "보석 단축 없이 +50 도달",
  diff: "어려움"
 },
 {
  code: "enhance_1000",
  cat: "강화",
  cond: "강화 누적 1,000회",
  diff: "중간"
 },
 {
  code: "beginner_mind",
  cat: "강화",
  cond: "+100 도달 후 +1 장비를 강화",
  diff: "어려움"
 },
 {
  code: "blitz",
  cat: "강화",
  cond: "가입 7일 안에 +100 도달",
  diff: "어려움"
 },
 {
  code: "fire_play",
  cat: "강화",
  cond: "하루에 강화 시도 200회",
  diff: "중간"
 },
 {
  code: "curse_of_9",
  cat: "강화",
  cond: "9로 끝나는 레벨(+9·+19·+29…)에서 하락 10회",
  diff: "중간"
 },
 {
  code: "eclipse",
  cat: "초월",
  cond: "한 장비를 초월 50단계까지",
  diff: "어려움"
 },
 {
  code: "galaxy",
  cat: "초월",
  cond: "초월 누적 3,000회",
  diff: "어려움"
 },
 {
  code: "vanguard",
  cat: "레이드",
  cond: "레이드에서 첫 번째로 공격 30회",
  diff: "중간"
 },
 {
  code: "continent_sweep",
  cat: "레이드",
  cond: "6개 지역 보스 레이드에 각 10회씩 참여",
  diff: "어려움"
 },
 {
  code: "iron_man",
  cat: "대난투",
  cond: "대난투 참가 365회",
  diff: "어려움"
 },
 {
  code: "sprint",
  cat: "대난투",
  cond: "대난투 상위 10% 5연속",
  diff: "어려움"
 },
 {
  code: "ram",
  cat: "점령전",
  cond: "점령전 공격 승리 참여 30회",
  diff: "중간"
 },
 {
  code: "iron_wall",
  cat: "점령전",
  cond: "점령전 방어전 승리를 30회 함께함",
  diff: "어려움"
 },
 {
  code: "witness",
  cat: "길드",
  cond: "한 길드에 소속 100일",
  diff: "중간"
 },
 {
  code: "homecoming",
  cat: "길드",
  cond: "길드 탈퇴 후 같은 길드에 재가입",
  diff: "쉬움"
 },
 {
  code: "pillar",
  cat: "길드",
  cond: "길드 기부 누적 365회",
  diff: "어려움"
 },
 {
  code: "surpassed",
  cat: "소셜",
  cond: "내가 초대한 유저의 전투력이 나를 넘어섬",
  diff: "어려움"
 },
 {
  code: "welcome_crowd",
  cat: "소셜",
  cond: "내가 초대한 유저가 +50 도달",
  diff: "어려움"
 },
 {
  code: "night_talk",
  cat: "소셜",
  cond: "새벽(0~6시) 채팅 100회",
  diff: "중간"
 },
 {
  code: "comeback",
  cat: "일상",
  cond: "7일 이상 미접속 후 복귀",
  diff: "쉬움"
 },
 {
  code: "time_capsule",
  cat: "일상",
  cond: "가입 365일 경과",
  diff: "어려움"
 },
 {
  code: "bottomless",
  cat: "재화",
  cond: "하루에 다이아 10,000 소비",
  diff: "중간"
 },
 {
  code: "billionaire",
  cat: "재화",
  cond: "다이아 누적 획득 1,000,000",
  diff: "어려움"
 },
 {
  code: "rebirth",
  cat: "아바타",
  cond: "아바타 생성 100회",
  diff: "어려움"
 },
 {
  code: "one_suit",
  cat: "아바타",
  cond: "한 아바타를 100일 유지",
  diff: "어려움"
 },
 {
  code: "disguise",
  cat: "아바타",
  cond: "서로 다른 장비 조합 30가지로 아바타 생성",
  diff: "어려움"
 },
 {
  code: "model_student",
  cat: "아이템 발동",
  cond: "왕립 학원 교복 + 금테 둥근 안경을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "academy_student_uniform",
    "round_gold_glasses"
   ],
   min: 10
  }
 },
 {
  code: "night_noble",
  cat: "아이템 발동",
  cond: "진홍의 가는 검 + 진홍 레이스 드레스 + 상아 반가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "vampire_blood_rapier",
    "crimson_gothic_dress",
    "phantom_half_mask"
   ],
   min: 50
  }
 },
 {
  code: "valkyrie",
  cat: "아이템 발동",
  cond: "왕기의 창 + 창공의 전투복 + 발키리의 날개 서클릿을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_banner_spear",
    "valkyrie_battle_dress",
    "valkyrie_winged_circlet"
   ],
   min: 70
  }
 },
 {
  code: "grim_envoy",
  cat: "아이템 발동",
  cond: "혼불낫 + 갈까마귀 로브 + 재가 흐르는 모래시계를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "reaper_soul_scythe",
    "necromancer_raven_robe",
    "volcano_ember_hourglass"
   ],
   min: 70
  }
 },
 {
  code: "archangel",
  cat: "아이템 발동",
  cond: "해오름검 + 아침빛 예복 + 하얀 깃 날개를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "angel_radiant_gown",
    "angel_glide_wings"
   ],
   min: 70
  }
 },
 {
  code: "outlaw",
  cat: "아이템 발동",
  cond: "금당초 쌍권총을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_twin_flintlocks"
   ],
   min: 100
  }
 },
 {
  code: "armory_lord",
  cat: "해방",
  cond: "무기 10종 이상 해방 보유 중인 동안",
  diff: "어려움"
 },
 {
  code: "throne_shadow",
  cat: "랭킹 1위",
  cond: "아무 랭킹이든 2위인 동안",
  diff: "어려움"
 },
 {
  code: "sword_and_pen",
  cat: "조합",
  cond: "도감 100종 + 전투력 100,000 동시 달성",
  diff: "어려움"
 },
 {
  code: "enhance_150",
  cat: "강화",
  cond: "+150 도달",
  diff: "어려움"
 },
 {
  code: "morning_ration",
  cat: "보급",
  cond: "오전 9시 전 상자 개봉 100회",
  diff: "중간"
 },
 {
  code: "three_meals",
  cat: "보급",
  cond: "하루에 무기·방어구·장신구 상자를 각각 개봉 — 30일 달성",
  diff: "어려움"
 },
 {
  code: "assault_100",
  cat: "점령전",
  cond: "점령전 공격 참여 100회",
  diff: "어려움"
 },
 {
  code: "guardian_100",
  cat: "점령전",
  cond: "점령전 방어 성공 100회를 지켜냄",
  diff: "어려움"
 },
 {
  code: "raid_100days",
  cat: "레이드",
  cond: "100일 연속 레이드 참여",
  diff: "어려움"
 },
 {
  code: "winter_blade",
  cat: "아이템 발동",
  cond: "눈꽃 대도를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "temple_frost_odachi"
   ],
   min: 100
  }
 },
 {
  code: "volcano_heart",
  cat: "아이템 발동",
  cond: "용암을 가둔 대검을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_emberveined_greatsword"
   ],
   min: 100
  }
 },
 {
  code: "lotus_warrior",
  cat: "아이템 발동",
  cond: "피어나는 삼지창을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident"
   ],
   min: 50
  }
 },
 {
  code: "star_mage",
  cat: "아이템 발동",
  cond: "유성의 지팡이를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_star_wand"
   ],
   min: 50
  }
 },
 {
  code: "thunder_emperor",
  cat: "아이템 발동",
  cond: "벼락을 박은 창을 +150 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "thunder_emperor_spear"
   ],
   min: 150
  }
 },
 {
  code: "one_shot",
  cat: "아이템 발동",
  cond: "상아빛 한 발을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "ivory_flintlock_pistol"
   ],
   min: 70
  }
 },
 {
  code: "blue_sky",
  cat: "아이템 발동",
  cond: "창천검을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "kingdom_ribbon_rapier"
   ],
   min: 10
  }
 },
 {
  code: "phoenix_archer",
  cat: "아이템 발동",
  cond: "재에서 당기는 활을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_phoenix_bow"
   ],
   min: 70
  }
 },
 {
  code: "shaman",
  cat: "아이템 발동",
  cond: "묻지 않는 지팡이 + 깃털 두른 침묵 + 조상의 얼굴을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_shaman_staff",
    "orc_shaman_robe",
    "orc_ancestor_mask"
   ],
   min: 30
  }
 },
 {
  code: "angler",
  cat: "아이템 발동",
  cond: "도롱이 + 반딧불 통발을 +1 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "marsh_angler_cape",
    "marsh_angler_creel"
   ],
   min: 1
  }
 },
 {
  code: "paladin",
  cat: "아이템 발동",
  cond: "성광 갑주 + 백은 날개 투구를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "paladin_holy_armor",
    "paladin_winged_helm"
   ],
   min: 70
  }
 },
 {
  code: "astrologer",
  cat: "아이템 발동",
  cond: "성좌의 망토 + 대답하지 않는 나침반 + 유성의 지팡이를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "astrologer_starmap_coat",
    "kingdom_riddle_astrolabe",
    "angel_star_wand"
   ],
   min: 50
  }
 },
 {
  code: "masquerade",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 이름 없는 드레스 + 이름을 가린 가면을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "kingdom_masque_gown",
    "kingdom_masque_mask"
   ],
   min: 30
  }
 },
 {
  code: "headmaster",
  cat: "아이템 발동",
  cond: "학장복 + 금테 둥근 안경을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "academy_professor_robe",
    "round_gold_glasses"
   ],
   min: 10
  }
 },
 {
  code: "coronation",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 별을 두른 망토 + 별이 박힌 왕관을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_coronation_mace",
    "kingdom_regalia_cloak",
    "kingdom_regalia_crown"
   ],
   min: 100
  }
 },
 {
  code: "perpetual",
  cat: "강화",
  cond: "30일 연속 매일 강화 수령",
  diff: "중간"
 },
 {
  code: "new_record",
  cat: "강화",
  cond: "서버 최고 강화 기록 경신",
  diff: "어려움"
 },
 {
  code: "cliff_edge",
  cat: "강화",
  cond: "+199에서 하락",
  diff: "어려움"
 },
 {
  code: "flawless_100",
  cat: "강화",
  cond: "+90에서 +100까지 하락 없이 도달",
  diff: "중간"
 },
 {
  code: "midnight_snack",
  cat: "보급",
  cond: "자정~새벽 2시 상자 개봉 50회",
  diff: "중간"
 },
 {
  code: "meteor_shower",
  cat: "초월",
  cond: "하루에 초월 30회",
  diff: "중간"
 },
 {
  code: "month_war",
  cat: "대난투",
  cond: "30일 연속 대난투 참가",
  diff: "어려움"
 },
 {
  code: "fire_support",
  cat: "레이드",
  cond: "친구와 같은 레이드에 참여 50회",
  diff: "중간"
 },
 {
  code: "initiation",
  cat: "아바타",
  cond: "가입 3일 안에 첫 아바타 생성",
  diff: "쉬움"
 },
 {
  code: "dust_to_mountain",
  cat: "재화",
  cond: "무료 다이아 누적 100,000 수급",
  diff: "어려움"
 },
 {
  code: "old_friend",
  cat: "소셜",
  cond: "한 친구와 친구 관계 90일 유지",
  diff: "중간"
 },
 {
  code: "streak_king",
  cat: "일상",
  cond: "30일 연속 출석을 유지 중인 동안",
  diff: "중간"
 },
 {
  code: "frog_sniper",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "marsh_frog_blowgun"
   ],
   min: 10
  }
 },
 {
  code: "gentleman",
  cat: "아이템 발동",
  cond: "매 머리 지팡이검을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_falcon_cane_sword"
   ],
   min: 30
  }
 },
 {
  code: "cupid",
  cat: "아이템 발동",
  cond: "두근 화살을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_cherub_bow"
   ],
   min: 30
  }
 },
 {
  code: "hunter",
  cat: "아이템 발동",
  cond: "돌아오는 뼈를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang"
   ],
   min: 30
  }
 },
 {
  code: "twin_saber",
  cat: "아이템 발동",
  cond: "청홍 쌍검을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_twin_sabers"
   ],
   min: 50
  }
 },
 {
  code: "standard_bearer",
  cat: "아이템 발동",
  cond: "왕기의 창을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_banner_spear"
   ],
   min: 50
  }
 },
 {
  code: "ash_reaper",
  cat: "아이템 발동",
  cond: "잿불낫을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_scythe"
   ],
   min: 50
  }
 },
 {
  code: "dusk",
  cat: "아이템 발동",
  cond: "노을이 앉는 검을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_duskwing_sword"
   ],
   min: 50
  }
 },
 {
  code: "sky_knight",
  cat: "아이템 발동",
  cond: "창궁검을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword"
   ],
   min: 70
  }
 },
 {
  code: "dragon_slayer",
  cat: "아이템 발동",
  cond: "포효하는 용턱을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dragonjaw_halberd"
   ],
   min: 70
  }
 },
 {
  code: "shadow",
  cat: "아이템 발동",
  cond: "쌍익 단검을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "assassin_twin_daggers"
   ],
   min: 70
  }
 },
 {
  code: "forge_heart",
  cat: "아이템 발동",
  cond: "화심의 망치를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_forgeheart_warhammer"
   ],
   min: 70
  }
 },
 {
  code: "grim_reaper",
  cat: "아이템 발동",
  cond: "혼불낫을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "reaper_soul_scythe"
   ],
   min: 100
  }
 },
 {
  code: "necromancer",
  cat: "아이템 발동",
  cond: "초혼의 해골장을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "necromancer_skull_staff"
   ],
   min: 100
  }
 },
 {
  code: "morning_blade",
  cat: "아이템 발동",
  cond: "해오름검을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "celestial_dawn_greatsword"
   ],
   min: 100
  }
 },
 {
  code: "twin_wings",
  cat: "아이템 발동",
  cond: "한 쌍의 깃을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "fallen_pinion_twinblades"
   ],
   min: 100
  }
 },
 {
  code: "wanderer",
  cat: "아이템 발동",
  cond: "모래바람의 겹옷 + 용비늘 가방 + 돌아오는 뼈를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "desert_nomad_robes",
    "volcano_dragonscale_satchel",
    "orc_hunter_boomerang"
   ],
   min: 30
  }
 },
 {
  code: "little_angel",
  cat: "아이템 발동",
  cond: "두근 화살 + 구름 갑옷 + 철사로 띄운 후광을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_cherub_bow",
    "angel_cherub_armor",
    "temple_faux_halo"
   ],
   min: 30
  }
 },
 {
  code: "lily_spirit",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 수련이 피는 드레스 + 수련 화관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "marsh_lily_gown",
    "swamp_lily_crown"
   ],
   min: 50
  }
 },
 {
  code: "fire_dancer",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃 + 불길 케이프 + 흑요 봉황선을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dancer_daggers",
    "volcano_dancer_cape",
    "volcano_obsidian_warfan"
   ],
   min: 50
  }
 },
 {
  code: "beast_king",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 냄새를 덮는 가죽옷 + 손목에 감은 조상을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "general_beastmaster_hide",
    "orc_ancestor_bracelet"
   ],
   min: 70
  }
 },
 {
  code: "royal_guard",
  cat: "아이템 발동",
  cond: "창궁검 + 쪽빛 기사복 + 푸른 깃 견장을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "kingdom_azure_outfit",
    "commander_feather_epaulets"
   ],
   min: 70
  }
 },
 {
  code: "rising_star",
  cat: "조건부",
  cond: "가입 30일 이내 + 전투력 100위 이내인 동안",
  diff: "어려움"
 },
 {
  code: "big_family",
  cat: "조건부",
  cond: "길드 인원이 만석인 동안",
  diff: "중간"
 },
 {
  code: "top_patron",
  cat: "조건부",
  cond: "현재 서버 누적 후원액 1위인 동안",
  diff: "어려움"
 },
 {
  code: "doremi",
  cat: "재화",
  cond: "다이아 보유량이 정확히 12,345인 순간",
  diff: "중간"
 },
 {
  code: "army_100k",
  cat: "재화",
  cond: "전투력 100,000 달성",
  diff: "어려움"
 },
 {
  code: "seven_falls",
  cat: "강화",
  cond: "한 장비가 하락 누적 7회를 딛고 +100 도달",
  diff: "어려움"
 },
 {
  code: "reincarnation",
  cat: "강화",
  cond: "+199에서 하락한 장비를 다시 +200까지",
  diff: "어려움"
 },
 {
  code: "insomnia",
  cat: "시간대",
  cond: "새벽 0~6시에만 강화 수령한 날 7일",
  diff: "어려움"
 },
 {
  code: "night_watch",
  cat: "시간대",
  cond: "새벽 0~6시 레이드 공격 50회",
  diff: "중간"
 },
 {
  code: "weekend_raid",
  cat: "시간대",
  cond: "주말 레이드 참여 100회",
  diff: "중간"
 },
 {
  code: "king_return",
  cat: "대난투",
  cond: "우승 후 7일 넘게 지나 다시 우승",
  diff: "어려움"
 },
 {
  code: "big_eater",
  cat: "일상",
  cond: "하루에 우편 50통 수령",
  diff: "중간"
 },
 {
  code: "triathlon",
  cat: "조합",
  cond: "하루에 레이드·대난투·점령전 전부 참여",
  diff: "중간"
 },
 {
  code: "seraph",
  cat: "아이템 발동",
  cond: "세라핌의 갑주를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_seraphguard_armor"
   ],
   min: 70
  }
 },
 {
  code: "black_knight",
  cat: "아이템 발동",
  cond: "적금 갑주를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_goldknight_plate"
   ],
   min: 50
  }
 },
 {
  code: "field_marshal",
  cat: "아이템 발동",
  cond: "금장 군복을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "royal_military_coat"
   ],
   min: 100
  }
 },
 {
  code: "snow_priest",
  cat: "아이템 발동",
  cond: "설야 예복을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_breathwoven_vestment"
   ],
   min: 50
  }
 },
 {
  code: "firebird",
  cat: "아이템 발동",
  cond: "불새 깃 드레스를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "phoenix_dancer_dress"
   ],
   min: 70
  }
 },
 {
  code: "forest_keeper",
  cat: "아이템 발동",
  cond: "숲지기의 한 벌을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "forest_ranger_outfit"
   ],
   min: 30
  }
 },
 {
  code: "star_reader",
  cat: "아이템 발동",
  cond: "별을 읽는 외투를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_riddle_coat"
   ],
   min: 50
  }
 },
 {
  code: "penitent",
  cat: "아이템 발동",
  cond: "사슬과 한쪽 날개를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_penitent_drape"
   ],
   min: 70
  }
 },
 {
  code: "bog_warden",
  cat: "아이템 발동",
  cond: "늪빛 흉갑을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_bogwarden_chest"
   ],
   min: 50
  }
 },
 {
  code: "ascetic",
  cat: "아이템 발동",
  cond: "한쪽 어깨 띠를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_monk_sash"
   ],
   min: 30
  }
 },
 {
  code: "lion_knight",
  cat: "아이템 발동",
  cond: "백금 사자 갑주를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_lionguard_plate"
   ],
   min: 70
  }
 },
 {
  code: "herald",
  cat: "아이템 발동",
  cond: "푸른 서약 기사복을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_herald_tabard"
   ],
   min: 50
  }
 },
 {
  code: "bog_witch",
  cat: "아이템 발동",
  cond: "이끼 자란 넝마 드레스를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_bogwitch_rags"
   ],
   min: 50
  }
 },
 {
  code: "self_saint",
  cat: "아이템 발동",
  cond: "자칭 훈장 사제복을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_faux_robe"
   ],
   min: 30
  }
 },
 {
  code: "lava_dancer",
  cat: "아이템 발동",
  cond: "용암으로 짠 드레스를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_gala_gown"
   ],
   min: 70
  }
 },
 {
  code: "vampire",
  cat: "아이템 발동",
  cond: "진홍의 가는 검을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "vampire_blood_rapier"
   ],
   min: 70
  }
 },
 {
  code: "lantern_keeper",
  cat: "아이템 발동",
  cond: "마녀의 등불을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_staff"
   ],
   min: 30
  }
 },
 {
  code: "herbalist",
  cat: "아이템 발동",
  cond: "약초꾼의 버섯 모자를 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "swamp_mushroom_hat"
   ],
   min: 10
  }
 },
 {
  code: "little_devil",
  cat: "아이템 발동",
  cond: "작은 악마의 뿔을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "devil_horn_headband"
   ],
   min: 10
  }
 },
 {
  code: "drunkard",
  cat: "아이템 발동",
  cond: "한 잔의 보람을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "orc_grumble_tankard"
   ],
   min: 10
  }
 },
 {
  code: "feather_style",
  cat: "아이템 발동",
  cond: "백은 깃 머리핀을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "general_wing_hairclip"
   ],
   min: 10
  }
 },
 {
  code: "one_eye",
  cat: "아이템 발동",
  cond: "가려야 보이는 안대를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_star_eyepatch"
   ],
   min: 30
  }
 },
 {
  code: "trumpeter",
  cat: "아이템 발동",
  cond: "부르면 모이는 뿔피리를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_bogwarden_horn"
   ],
   min: 30
  }
 },
 {
  code: "drummer",
  cat: "아이템 발동",
  cond: "북이 된 방패를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_drum_shield"
   ],
   min: 30
  }
 },
 {
  code: "court_dancer",
  cat: "아이템 발동",
  cond: "진홍 봉황선을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_fan"
   ],
   min: 30
  }
 },
 {
  code: "tribal_banner",
  cat: "아이템 발동",
  cond: "조상의 깃발을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_shaman_banner"
   ],
   min: 30
  }
 },
 {
  code: "mechanic",
  cat: "아이템 발동",
  cond: "재를 막는 눈을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ashglass_goggles"
   ],
   min: 30
  }
 },
 {
  code: "ice_heart",
  cat: "아이템 발동",
  cond: "식지 않는 심장을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frostward_orb"
   ],
   min: 50
  }
 },
 {
  code: "iron_fist",
  cat: "아이템 발동",
  cond: "맹세를 쥔 손을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_coronation_gauntlets"
   ],
   min: 50
  }
 },
 {
  code: "lion_heart",
  cat: "아이템 발동",
  cond: "사자의 증표를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_coronation_medallion"
   ],
   min: 50
  }
 },
 {
  code: "fur_collar",
  cat: "아이템 발동",
  cond: "설백 목도리를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_fur_stole"
   ],
   min: 30
  }
 },
 {
  code: "incense_keeper",
  cat: "아이템 발동",
  cond: "흔들리는 향로를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_monk_censer"
   ],
   min: 30
  }
 },
 {
  code: "dragon_face",
  cat: "아이템 발동",
  cond: "용면 투구를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "dragonknight_horned_helm"
   ],
   min: 70
  }
 },
 {
  code: "snow_monk",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 설야 예복 + 흔들리는 향로를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "temple_breathwoven_vestment",
    "temple_monk_censer"
   ],
   min: 50
  }
 },
 {
  code: "fallen_priest",
  cat: "아이템 발동",
  cond: "초혼의 해골장 + 자칭 훈장 사제복 + 철사로 띄운 후광을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "necromancer_skull_staff",
    "temple_faux_robe",
    "temple_faux_halo"
   ],
   min: 70
  }
 },
 {
  code: "volcano_smith",
  cat: "아이템 발동",
  cond: "화심의 망치 + 적금 갑주 + 재를 막는 눈을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_forgeheart_warhammer",
    "kingdom_goldknight_plate",
    "volcano_ashglass_goggles"
   ],
   min: 50
  }
 },
 {
  code: "thunder_general",
  cat: "아이템 발동",
  cond: "벼락을 박은 창 + 금장 군복 + 푸른 깃 견장을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "thunder_emperor_spear",
    "royal_military_coat",
    "commander_feather_epaulets"
   ],
   min: 100
  }
 },
 {
  code: "night_visitor",
  cat: "아이템 발동",
  cond: "쌍익 단검 + 늪빛 흉갑 + 상아 반가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "assassin_twin_daggers",
    "marsh_bogwarden_chest",
    "phantom_half_mask"
   ],
   min: 50
  }
 },
 {
  code: "honor_student",
  cat: "아이템 발동",
  cond: "왕립 학원 교복을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "academy_student_uniform"
   ],
   min: 10
  }
 },
 {
  code: "fluffy_cloud",
  cat: "아이템 발동",
  cond: "구름 갑옷을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "angel_cherub_armor"
   ],
   min: 10
  }
 },
 {
  code: "frog_person",
  cat: "아이템 발동",
  cond: "개구리 탈 망토를 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "marsh_frog_hood"
   ],
   min: 10
  }
 },
 {
  code: "peddler",
  cat: "아이템 발동",
  cond: "용비늘 가방을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "volcano_dragonscale_satchel"
   ],
   min: 10
  }
 },
 {
  code: "flower_crown",
  cat: "아이템 발동",
  cond: "수련 화관을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "swamp_lily_crown"
   ],
   min: 10
  }
 },
 {
  code: "pointy_hat",
  cat: "아이템 발동",
  cond: "마녀의 뾰족 모자를 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "pumpkin_witch_hat"
   ],
   min: 10
  }
 },
 {
  code: "bookworm",
  cat: "아이템 발동",
  cond: "금테 둥근 안경을 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "round_gold_glasses"
   ],
   min: 10
  }
 },
 {
  code: "firefly",
  cat: "아이템 발동",
  cond: "반딧불 충전기를 +10 이상으로 장착",
  diff: "쉬움",
  req: {
   items: [
    "marsh_frog_jar"
   ],
   min: 10
  }
 },
 {
  code: "azure_knight",
  cat: "아이템 발동",
  cond: "쪽빛 기사복을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_azure_outfit"
   ],
   min: 30
  }
 },
 {
  code: "pumpkin_glow",
  cat: "아이템 발동",
  cond: "호박등 드레스를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_dress"
   ],
   min: 30
  }
 },
 {
  code: "old_professor",
  cat: "아이템 발동",
  cond: "학장복을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "academy_professor_robe"
   ],
   min: 30
  }
 },
 {
  code: "silence",
  cat: "아이템 발동",
  cond: "깃털 두른 침묵을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_shaman_robe"
   ],
   min: 30
  }
 },
 {
  code: "lily_pad",
  cat: "아이템 발동",
  cond: "수련이 피는 드레스를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_lily_gown"
   ],
   min: 30
  }
 },
 {
  code: "ball_night",
  cat: "아이템 발동",
  cond: "이름 없는 드레스를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_gown"
   ],
   min: 30
  }
 },
 {
  code: "white_feather",
  cat: "아이템 발동",
  cond: "하얀 깃 날개를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_glide_wings"
   ],
   min: 30
  }
 },
 {
  code: "hourglass",
  cat: "아이템 발동",
  cond: "재가 흐르는 모래시계를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_hourglass"
   ],
   min: 30
  }
 },
 {
  code: "ancestor",
  cat: "아이템 발동",
  cond: "손목에 감은 조상을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_ancestor_bracelet"
   ],
   min: 30
  }
 },
 {
  code: "star_gazer",
  cat: "아이템 발동",
  cond: "대답하지 않는 나침반을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_riddle_astrolabe"
   ],
   min: 30
  }
 },
 {
  code: "nomad_fox",
  cat: "아이템 발동",
  cond: "모래바람의 겹옷을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "desert_nomad_robes"
   ],
   min: 30
  }
 },
 {
  code: "red_night",
  cat: "아이템 발동",
  cond: "진홍 레이스 드레스를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "crimson_gothic_dress"
   ],
   min: 50
  }
 },
 {
  code: "raven",
  cat: "아이템 발동",
  cond: "갈까마귀 로브를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "necromancer_raven_robe"
   ],
   min: 50
  }
 },
 {
  code: "starlight_cloak",
  cat: "아이템 발동",
  cond: "별을 두른 망토를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_regalia_cloak"
   ],
   min: 50
  }
 },
 {
  code: "snow_flower",
  cat: "아이템 발동",
  cond: "설화의 관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_snowflake_crown"
   ],
   min: 50
  }
 },
 {
  code: "fire_dragon",
  cat: "아이템 발동",
  cond: "화룡의 뿔관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dragonhorn_circlet"
   ],
   min: 50
  }
 },
 {
  code: "obsidian",
  cat: "아이템 발동",
  cond: "흑요 봉황선을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_obsidian_warfan"
   ],
   min: 50
  }
 },
 {
  code: "radiance",
  cat: "아이템 발동",
  cond: "아침빛 예복을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_radiant_gown"
   ],
   min: 50
  }
 },
 {
  code: "ember_silk",
  cat: "아이템 발동",
  cond: "화문 예복을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_embersilk_dress"
   ],
   min: 50
  }
 },
 {
  code: "battle_wings",
  cat: "아이템 발동",
  cond: "창공의 전투복을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "valkyrie_battle_dress"
   ],
   min: 70
  }
 },
 {
  code: "holy_light",
  cat: "아이템 발동",
  cond: "성광 갑주를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "paladin_holy_armor"
   ],
   min: 70
  }
 },
 {
  code: "black_dragon",
  cat: "아이템 발동",
  cond: "흑룡의 비늘갑을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "dragonknight_scale_armor"
   ],
   min: 70
  }
 },
 {
  code: "archangel_chief",
  cat: "아이템 발동",
  cond: "해오름검 + 세라핌의 갑주 + 하얀 깃 날개를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "angel_seraphguard_armor",
    "angel_glide_wings"
   ],
   min: 70
  }
 },
 {
  code: "forest_hermit",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 숲지기의 한 벌 + 약초꾼의 버섯 모자를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "forest_ranger_outfit",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "carefree",
  cat: "강화",
  cond: "강화 완료 후 7일 넘게 두었다 수령",
  diff: "중간"
 },
 {
  code: "fast_courier",
  cat: "일상",
  cond: "우편 도착 5분 안에 수령 100회",
  diff: "중간"
 },
 {
  code: "all_in",
  cat: "재화",
  cond: "하루에 다이아 100,000 이상 소비",
  diff: "어려움"
 },
 {
  code: "completionist",
  cat: "조합",
  cond: "도전과제 전 항목 완료",
  diff: "중간"
 },
 {
  code: "evening_life",
  cat: "시간대",
  cond: "저녁 6~9시 강화 수령 100회",
  diff: "중간"
 },
 {
  code: "commuter",
  cat: "시간대",
  cond: "오전 9시대와 오후 6시대에 모두 강화 수령한 날 30일",
  diff: "중간"
 },
 {
  code: "day_100_party",
  cat: "일상",
  cond: "가입 100일째 되는 날 접속",
  diff: "중간"
 },
 {
  code: "sprout_keeper",
  cat: "소셜",
  cond: "가입 7일 이내 신규 유저와 친구 맺기 10명",
  diff: "중간"
 },
 {
  code: "open_king",
  cat: "조건부",
  cond: "어제 보급상자 최다 개봉자 — 오늘 하루 동안",
  diff: "중간"
 },
 {
  code: "march_live",
  cat: "조건부",
  cond: "7일 연속 레이드 참여를 유지 중인 동안",
  diff: "중간"
 },
 {
  code: "smooth_sail",
  cat: "조건부",
  cond: "최근 강화 20회 연속 하락 없음을 유지 중인 동안",
  diff: "중간"
 },
 {
  code: "alley_boss",
  cat: "일상",
  cond: "거주 구역 주민 중 전투력 1위 달성",
  diff: "중간"
 },
 {
  code: "red_ball",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 진홍 레이스 드레스 + 진홍 봉황선을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "crimson_gothic_dress",
    "kingdom_court_fan"
   ],
   min: 50
  }
 },
 {
  code: "gunslinger",
  cat: "아이템 발동",
  cond: "금당초 쌍권총 + 모래바람의 겹옷 + 재를 막는 눈을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_twin_flintlocks",
    "desert_nomad_robes",
    "volcano_ashglass_goggles"
   ],
   min: 50
  }
 },
 {
  code: "phantom_thief",
  cat: "아이템 발동",
  cond: "상아빛 한 발 + 별을 읽는 외투 + 상아 반가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "ivory_flintlock_pistol",
    "kingdom_riddle_coat",
    "phantom_half_mask"
   ],
   min: 50
  }
 },
 {
  code: "star_navigator",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검 + 성좌의 망토 + 별이 박힌 왕관을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_starfield_blade",
    "astrologer_starmap_coat",
    "kingdom_regalia_crown"
   ],
   min: 100
  }
 },
 {
  code: "forest_witch",
  cat: "아이템 발동",
  cond: "마녀의 등불 + 이끼 자란 넝마 드레스 + 약초꾼의 버섯 모자를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_staff",
    "swamp_bogwitch_rags",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "lava_lord",
  cat: "아이템 발동",
  cond: "용암을 가둔 대검 + 화문 예복 + 화룡의 뿔관을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_emberveined_greatsword",
    "volcano_embersilk_dress",
    "volcano_dragonhorn_circlet"
   ],
   min: 100
  }
 },
 {
  code: "gardener",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 숲지기의 한 벌 + 수련 화관을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "forest_ranger_outfit",
    "swamp_lily_crown"
   ],
   min: 30
  }
 },
 {
  code: "kings_blade",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 금장 군복 + 맹세를 쥔 손을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_coronation_mace",
    "royal_military_coat",
    "kingdom_coronation_gauntlets"
   ],
   min: 70
  }
 },
 {
  code: "marksman",
  cat: "아이템 발동",
  cond: "재에서 당기는 활 + 냄새를 덮는 가죽옷 + 용비늘 가방을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_phoenix_bow",
    "general_beastmaster_hide",
    "volcano_dragonscale_satchel"
   ],
   min: 50
  }
 },
 {
  code: "elite_few",
  cat: "조건부",
  cond: "인원 5명 이하 길드가 길드 랭킹 10위 이내인 동안",
  diff: "어려움"
 },
 {
  code: "david",
  cat: "대난투",
  cond: "전투력이 참가자 하위 절반인 채로 대난투 3위 이내",
  diff: "어려움"
 },
 {
  code: "all_nighter",
  cat: "시간대",
  cond: "한 밤(0~6시)에 강화 수령 10회",
  diff: "중간"
 },
 {
  code: "flawless_all",
  cat: "조합",
  cond: "도전과제 전부 + 도감 완성 + 강화 +100 동시 보유",
  diff: "어려움"
 },
 {
  code: "longevity",
  cat: "일상",
  cond: "접속일 누적 500일",
  diff: "어려움"
 },
 {
  code: "paper_thin",
  cat: "대난투",
  cond: "대난투에서 뒤에서 2등",
  diff: "중간"
 },
 {
  code: "card_shark",
  cat: "강화",
  cond: "강화 대성공 5연속",
  diff: "어려움"
 },
 {
  code: "dawn_prayer",
  cat: "아이템 발동",
  cond: "해오름검 + 설야 예복 + 흔들리는 향로를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "temple_breathwoven_vestment",
    "temple_monk_censer"
   ],
   min: 50
  }
 },
 {
  code: "phoenix_set",
  cat: "아이템 발동",
  cond: "재에서 당기는 활 + 불새 깃 드레스 + 진홍 봉황선을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_phoenix_bow",
    "phoenix_dancer_dress",
    "kingdom_court_fan"
   ],
   min: 70
  }
 },
 {
  code: "abyss_lord",
  cat: "아이템 발동",
  cond: "혼불낫 + 도금이 벗겨진 갑주 + 작은 악마의 뿔을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "reaper_soul_scythe",
    "fallen_gilded_ruin_plate",
    "devil_horn_headband"
   ],
   min: 100
  }
 },
 {
  code: "silver_knight",
  cat: "아이템 발동",
  cond: "동트는 맹세 + 세라핌의 갑주 + 백은 날개 투구를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_sword",
    "angel_seraphguard_armor",
    "paladin_winged_helm"
   ],
   min: 50
  }
 },
 {
  code: "marsh_patrol",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 개구리 탈 망토 + 반딧불 통발을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "marsh_frog_hood",
    "marsh_angler_creel"
   ],
   min: 30
  }
 },
 {
  code: "light_maiden",
  cat: "아이템 발동",
  cond: "유성의 지팡이 + 아침빛 예복 + 철사로 띄운 후광을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_star_wand",
    "angel_radiant_gown",
    "temple_faux_halo"
   ],
   min: 50
  }
 },
 {
  code: "warpath",
  cat: "아이템 발동",
  cond: "포효하는 용턱 + 흑룡의 비늘갑 + 용면 투구를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonjaw_halberd",
    "dragonknight_scale_armor",
    "dragonknight_horned_helm"
   ],
   min: 100
  }
 },
 {
  code: "festival_night",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃 + 호박등 드레스 + 마녀의 뾰족 모자를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dancer_daggers",
    "pumpkin_witch_dress",
    "pumpkin_witch_hat"
   ],
   min: 50
  }
 },
 {
  code: "night_walk",
  cat: "아이템 발동",
  cond: "흑금 대도 + 갈까마귀 로브 + 가려야 보이는 안대를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_kintsugi_katana",
    "necromancer_raven_robe",
    "general_star_eyepatch"
   ],
   min: 50
  }
 },
 {
  code: "glacier_knight",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 설산 파수의 갑주 + 빙정 방패를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "temple_frost_odachi",
    "temple_frostguard_garb",
    "frost_kite_shield"
   ],
   min: 100
  }
 },
 {
  code: "steppe_wind",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 모래바람의 겹옷 + 조상의 깃발을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "desert_nomad_robes",
    "orc_shaman_banner"
   ],
   min: 50
  }
 },
 {
  code: "court_mage",
  cat: "아이템 발동",
  cond: "유성의 지팡이 + 별을 읽는 외투 + 별이 박힌 왕관을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_star_wand",
    "kingdom_riddle_coat",
    "kingdom_regalia_crown"
   ],
   min: 70
  }
 },
 {
  code: "ash_judge",
  cat: "아이템 발동",
  cond: "잿불낫 + 화문 예복 + 재가 흐르는 모래시계를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_scythe",
    "volcano_embersilk_dress",
    "volcano_ember_hourglass"
   ],
   min: 70
  }
 },
 {
  code: "treasure_hunt",
  cat: "조합",
  cond: "히든 칭호 10개 발견",
  diff: "어려움"
 },
 {
  code: "medal_collector",
  cat: "조합",
  cond: "칭호 50개 발견",
  diff: "어려움"
 },
 {
  code: "wandering_smith",
  cat: "일상",
  cond: "6개 지역 모두 거주해 봄",
  diff: "어려움"
 },
 {
  code: "uncrowned",
  cat: "조건부",
  cond: "랭킹 7종 모두 2~3위(1위는 없이)인 동안",
  diff: "어려움"
 },
 {
  code: "fire_and_ice",
  cat: "아이템 발동",
  cond: "용암을 가둔 대검 + 설산 파수의 갑주 + 빙정 방패를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_emberveined_greatsword",
    "temple_frostguard_garb",
    "frost_kite_shield"
   ],
   min: 100
  }
 },
 {
  code: "heaven_knight",
  cat: "아이템 발동",
  cond: "창궁검 + 아침빛 예복 + 하얀 깃 날개를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "angel_radiant_gown",
    "angel_glide_wings"
   ],
   min: 50
  }
 },
 {
  code: "steam",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 화문 예복 + 재가 흐르는 모래시계를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "volcano_embersilk_dress",
    "volcano_ember_hourglass"
   ],
   min: 50
  }
 },
 {
  code: "frozen_marsh",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 이끼 자란 넝마 드레스 + 수련 화관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "swamp_bogwitch_rags",
    "swamp_lily_crown"
   ],
   min: 50
  }
 },
 {
  code: "savage_noble",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 금장 군복 + 사자의 증표를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "royal_military_coat",
    "kingdom_coronation_medallion"
   ],
   min: 50
  }
 },
 {
  code: "foreign_god",
  cat: "아이템 발동",
  cond: "해오름검 + 깃털 두른 침묵 + 조상의 얼굴을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "orc_shaman_robe",
    "orc_ancestor_mask"
   ],
   min: 100
  }
 },
 {
  code: "dragon_crown",
  cat: "아이템 발동",
  cond: "포효하는 용턱 + 백금 사자 갑주 + 별이 박힌 왕관을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonjaw_halberd",
    "kingdom_lionguard_plate",
    "kingdom_regalia_crown"
   ],
   min: 100
  }
 },
 {
  code: "transfer_student",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱 + 왕립 학원 교복 + 반딧불 통발을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_frog_blowgun",
    "academy_student_uniform",
    "marsh_angler_creel"
   ],
   min: 30
  }
 },
 {
  code: "ash_angel",
  cat: "아이템 발동",
  cond: "재에서 당기는 활 + 사슬과 한쪽 날개 + 재를 막는 눈을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_phoenix_bow",
    "angel_penitent_drape",
    "volcano_ashglass_goggles"
   ],
   min: 70
  }
 },
 {
  code: "ringing_pilgrim",
  cat: "아이템 발동",
  cond: "육환 석장을 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "temple_ringstaff_khakkhara"
   ],
   min: 100
  }
 },
 {
  code: "temple_procession",
  cat: "아이템 발동",
  cond: "육환 석장 + 자칭 훈장 사제복 + 흔들리는 향로를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_ringstaff_khakkhara",
    "temple_faux_robe",
    "temple_monk_censer"
   ],
   min: 70
  }
 },
 {
  code: "never_sheathed",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검을 +150 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_flame_blade"
   ],
   min: 150
  }
 },
 {
  code: "ember_ball",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검 + 용암으로 짠 드레스 + 재가 흐르는 모래시계를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_flame_blade",
    "volcano_gala_gown",
    "volcano_ember_hourglass"
   ],
   min: 100
  }
 },
 {
  code: "forge_hand",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검 + 화문 예복 + 재를 막는 눈을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_flame_blade",
    "volcano_embersilk_dress",
    "volcano_ashglass_goggles"
   ],
   min: 30
  }
 },
 {
  code: "antler_hunter",
  cat: "아이템 발동",
  cond: "사슴뿔 활을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow"
   ],
   min: 70
  }
 },
 {
  code: "marsh_tracker",
  cat: "아이템 발동",
  cond: "사슴뿔 활 + 숲지기의 한 벌 + 반딧불 통발을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow",
    "forest_ranger_outfit",
    "marsh_angler_creel"
   ],
   min: 50
  }
 },
 {
  code: "summer_keeper",
  cat: "아이템 발동",
  cond: "드루이드의 지팡이를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "druid_antler_staff"
   ],
   min: 100
  }
 },
 {
  code: "green_circle",
  cat: "아이템 발동",
  cond: "드루이드의 지팡이 + 이끼 자란 넝마 드레스 + 수련 화관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "druid_antler_staff",
    "swamp_bogwitch_rags",
    "swamp_lily_crown"
   ],
   min: 50
  }
 },
 {
  code: "oni_slayer",
  cat: "아이템 발동",
  cond: "귀참의 대태도를 +150 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "oni_slayer_odachi"
   ],
   min: 150
  }
 },
 {
  code: "red_edge",
  cat: "아이템 발동",
  cond: "귀참의 대태도 + 흑룡의 비늘갑 + 용면 투구를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "oni_slayer_odachi",
    "dragonknight_scale_armor",
    "dragonknight_horned_helm"
   ],
   min: 100
  }
 },
 {
  code: "mask_and_blade",
  cat: "아이템 발동",
  cond: "귀참의 대태도 + 한쪽 어깨 띠 + 조상의 얼굴을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "oni_slayer_odachi",
    "temple_monk_sash",
    "orc_ancestor_mask"
   ],
   min: 30
  }
 },
 {
  code: "thorn_bearer",
  cat: "아이템 발동",
  cond: "장미 핀 가시 지팡이를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "druid_thorn_staff"
   ],
   min: 70
  }
 },
 {
  code: "first_bitter",
  cat: "강화",
  cond: "처음으로 하락을 맛봄",
  diff: "쉬움"
 },
 {
  code: "late_bloomer",
  cat: "일상",
  cond: "가입 100일이 지나 처음으로 +100 도달",
  diff: "중간"
 },
 {
  code: "combo_001",
  cat: "아이템 발동",
  cond: "벼락을 박은 창 + 구름 갑옷 + 철사로 띄운 후광을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "thunder_emperor_spear",
    "angel_cherub_armor",
    "temple_faux_halo"
   ],
   min: 50
  }
 },
 {
  code: "combo_002",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검 + 별을 두른 망토 + 대답하지 않는 나침반을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "general_starfield_blade",
    "kingdom_regalia_cloak",
    "kingdom_riddle_astrolabe"
   ],
   min: 50
  }
 },
 {
  code: "combo_003",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 설백 목도리를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "temple_fur_stole"
   ],
   min: 30
  }
 },
 {
  code: "combo_004",
  cat: "아이템 발동",
  cond: "용암을 가둔 대검 + 용암으로 짠 드레스 + 화룡의 뿔관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_emberveined_greatsword",
    "volcano_gala_gown",
    "volcano_dragonhorn_circlet"
   ],
   min: 50
  }
 },
 {
  code: "combo_005",
  cat: "아이템 발동",
  cond: "귀참의 대태도 + 갈까마귀 로브 + 이름을 가린 가면을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "oni_slayer_odachi",
    "necromancer_raven_robe",
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "combo_006",
  cat: "아이템 발동",
  cond: "사슴뿔 활 + 숲지기의 한 벌 + 약초꾼의 버섯 모자를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow",
    "forest_ranger_outfit",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "combo_007",
  cat: "아이템 발동",
  cond: "왕기의 창 + 백금 사자 갑주 + 별이 박힌 왕관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_banner_spear",
    "kingdom_lionguard_plate",
    "kingdom_regalia_crown"
   ],
   min: 50
  }
 },
 {
  code: "combo_008",
  cat: "아이템 발동",
  cond: "한 쌍의 깃 + 사슬과 한쪽 날개 + 하얀 깃 날개를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "fallen_pinion_twinblades",
    "angel_penitent_drape",
    "angel_glide_wings"
   ],
   min: 50
  }
 },
 {
  code: "combo_009",
  cat: "아이템 발동",
  cond: "초혼의 해골장 + 냄새를 덮는 가죽옷 + 손목에 감은 조상을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "necromancer_skull_staff",
    "general_beastmaster_hide",
    "orc_ancestor_bracelet"
   ],
   min: 30
  }
 },
 {
  code: "combo_010",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱 + 도롱이 + 반딧불 통발을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_frog_blowgun",
    "marsh_angler_cape",
    "marsh_angler_creel"
   ],
   min: 30
  }
 },
 {
  code: "combo_011",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 진홍 레이스 드레스 + 상아 반가면을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_masque_saber",
    "crimson_gothic_dress",
    "phantom_half_mask"
   ],
   min: 50
  }
 },
 {
  code: "combo_012",
  cat: "아이템 발동",
  cond: "잿불낫 + 불길 케이프 + 재가 흐르는 모래시계를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_ember_scythe",
    "volcano_dancer_cape",
    "volcano_ember_hourglass"
   ],
   min: 50
  }
 },
 {
  code: "combo_013",
  cat: "아이템 발동",
  cond: "묻지 않는 지팡이 + 학장복 + 금테 둥근 안경을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "orc_shaman_staff",
    "academy_professor_robe",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "combo_014",
  cat: "아이템 발동",
  cond: "두근 화살 + 진홍 레이스 드레스 + 백은 깃 머리핀을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "angel_cherub_bow",
    "crimson_gothic_dress",
    "general_wing_hairclip"
   ],
   min: 30
  }
 },
 {
  code: "combo_015",
  cat: "아이템 발동",
  cond: "상아빛 한 발 + 깃털 두른 침묵 + 이름을 가린 가면을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "ivory_flintlock_pistol",
    "orc_shaman_robe",
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "combo_016",
  cat: "아이템 발동",
  cond: "해오름검 + 아침빛 예복 + 새벽지기의 표식을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "angel_radiant_gown",
    "kingdom_dawnguard_ring"
   ],
   min: 30
  }
 },
 {
  code: "combo_017",
  cat: "아이템 발동",
  cond: "혼불낫 + 이끼 자란 넝마 드레스 + 흔들리는 향로를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "reaper_soul_scythe",
    "swamp_bogwitch_rags",
    "temple_monk_censer"
   ],
   min: 30
  }
 },
 {
  code: "combo_018",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 도금이 벗겨진 갑주 + 사자의 증표를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_coronation_mace",
    "fallen_gilded_ruin_plate",
    "kingdom_coronation_medallion"
   ],
   min: 50
  }
 },
 {
  code: "combo_019",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃 + 불새 깃 드레스 + 식지 않는 심장을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dancer_daggers",
    "phoenix_dancer_dress",
    "temple_frostward_orb"
   ],
   min: 50
  }
 },
 {
  code: "combo_020",
  cat: "아이템 발동",
  cond: "청홍 쌍검 + 쪽빛 기사복 + 진홍 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_twin_sabers",
    "kingdom_azure_outfit",
    "kingdom_court_fan"
   ],
   min: 30
  }
 },
 {
  code: "combo_021",
  cat: "아이템 발동",
  cond: "매 머리 지팡이검 + 창공의 전투복 + 푸른 깃 견장을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_falcon_cane_sword",
    "valkyrie_battle_dress",
    "commander_feather_epaulets"
   ],
   min: 30
  }
 },
 {
  code: "combo_022",
  cat: "아이템 발동",
  cond: "육환 석장 + 도롱이 + 흔들리는 향로를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "temple_ringstaff_khakkhara",
    "marsh_angler_cape",
    "temple_monk_censer"
   ],
   min: 30
  }
 },
 {
  code: "combo_023",
  cat: "아이템 발동",
  cond: "포효하는 용턱 + 흑룡의 비늘갑 + 용비늘 가방을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonjaw_halberd",
    "dragonknight_scale_armor",
    "volcano_dragonscale_satchel"
   ],
   min: 50
  }
 },
 {
  code: "combo_024",
  cat: "아이템 발동",
  cond: "장미 핀 가시 지팡이 + 이름 없는 드레스 + 백은 깃 머리핀을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "druid_thorn_staff",
    "kingdom_masque_gown",
    "general_wing_hairclip"
   ],
   min: 30
  }
 },
 {
  code: "combo_025",
  cat: "아이템 발동",
  cond: "노을이 앉는 검 + 별을 읽는 외투 + 재가 흐르는 모래시계를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "angel_duskwing_sword",
    "kingdom_riddle_coat",
    "volcano_ember_hourglass"
   ],
   min: 30
  }
 },
 {
  code: "combo_026",
  cat: "아이템 발동",
  cond: "화심의 망치 + 적금 갑주 + 식지 않는 심장을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_forgeheart_warhammer",
    "kingdom_goldknight_plate",
    "temple_frostward_orb"
   ],
   min: 50
  }
 },
 {
  code: "combo_027",
  cat: "아이템 발동",
  cond: "창천검 + 쪽빛 기사복 + 빙정 방패를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_ribbon_rapier",
    "kingdom_azure_outfit",
    "frost_kite_shield"
   ],
   min: 30
  }
 },
 {
  code: "combo_028",
  cat: "아이템 발동",
  cond: "창궁검 + 구름 갑옷 + 하얀 깃 날개를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "angel_cherub_armor",
    "angel_glide_wings"
   ],
   min: 30
  }
 },
 {
  code: "combo_029",
  cat: "아이템 발동",
  cond: "유성의 지팡이 + 별을 두른 망토 + 별이 박힌 왕관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "angel_star_wand",
    "kingdom_regalia_cloak",
    "kingdom_regalia_crown"
   ],
   min: 50
  }
 },
 {
  code: "combo_030",
  cat: "아이템 발동",
  cond: "마녀의 등불 + 갈까마귀 로브 + 마녀의 뾰족 모자를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_staff",
    "necromancer_raven_robe",
    "pumpkin_witch_hat"
   ],
   min: 30
  }
 },
 {
  code: "combo_031",
  cat: "아이템 발동",
  cond: "진홍의 가는 검 + 불새 깃 드레스 + 진홍 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "vampire_blood_rapier",
    "phoenix_dancer_dress",
    "kingdom_court_fan"
   ],
   min: 30
  }
 },
 {
  code: "combo_032",
  cat: "아이템 발동",
  cond: "쌍익 단검 + 늪빛 흉갑 + 이름을 가린 가면을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "assassin_twin_daggers",
    "marsh_bogwarden_chest",
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "combo_033",
  cat: "아이템 발동",
  cond: "금당초 쌍권총 + 금장 군복 + 금테 둥근 안경을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "general_twin_flintlocks",
    "royal_military_coat",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "combo_034",
  cat: "아이템 발동",
  cond: "흑금 대도 + 흑룡의 비늘갑 + 흑요 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "general_kintsugi_katana",
    "dragonknight_scale_armor",
    "volcano_obsidian_warfan"
   ],
   min: 30
  }
 },
 {
  code: "combo_035",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 개구리 탈 망토 + 반딧불 충전기를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "marsh_frog_hood",
    "marsh_frog_jar"
   ],
   min: 30
  }
 },
 {
  code: "combo_036",
  cat: "아이템 발동",
  cond: "재에서 당기는 활 + 화문 예복 + 재가 흐르는 모래시계를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_phoenix_bow",
    "volcano_embersilk_dress",
    "volcano_ember_hourglass"
   ],
   min: 30
  }
 },
 {
  code: "combo_037",
  cat: "아이템 발동",
  cond: "동트는 맹세 + 아침빛 예복 + 하얀 깃 날개를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_sword",
    "angel_radiant_gown",
    "angel_glide_wings"
   ],
   min: 30
  }
 },
 {
  code: "combo_038",
  cat: "아이템 발동",
  cond: "왕기의 창 + 푸른 서약 기사복 + 사자의 증표를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_banner_spear",
    "kingdom_herald_tabard",
    "kingdom_coronation_medallion"
   ],
   min: 50
  }
 },
 {
  code: "combo_039",
  cat: "아이템 발동",
  cond: "상아빛 한 발 + 설산 파수의 갑주 + 설백 목도리를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "ivory_flintlock_pistol",
    "temple_frostguard_garb",
    "temple_fur_stole"
   ],
   min: 50
  }
 },
 {
  code: "combo_040",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 수련이 피는 드레스 + 반딧불 통발을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "marsh_lily_gown",
    "marsh_angler_creel"
   ],
   min: 30
  }
 },
 {
  code: "combo_041",
  cat: "아이템 발동",
  cond: "드루이드의 지팡이 + 이끼 자란 넝마 드레스 + 약초꾼의 버섯 모자를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "druid_antler_staff",
    "swamp_bogwitch_rags",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "combo_042",
  cat: "아이템 발동",
  cond: "초혼의 해골장 + 자칭 훈장 사제복 + 흔들리는 향로를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "necromancer_skull_staff",
    "temple_faux_robe",
    "temple_monk_censer"
   ],
   min: 30
  }
 },
 {
  code: "combo_043",
  cat: "아이템 발동",
  cond: "귀참의 대태도 + 모래바람의 겹옷 + 조상의 깃발을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "oni_slayer_odachi",
    "desert_nomad_robes",
    "orc_shaman_banner"
   ],
   min: 30
  }
 },
 {
  code: "combo_044",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 백금 사자 갑주 + 맹세를 쥔 손을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_coronation_mace",
    "kingdom_lionguard_plate",
    "kingdom_coronation_gauntlets"
   ],
   min: 50
  }
 },
 {
  code: "combo_045",
  cat: "아이템 발동",
  cond: "노을이 앉는 검 + 불길 케이프 + 진홍 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "angel_duskwing_sword",
    "volcano_dancer_cape",
    "kingdom_court_fan"
   ],
   min: 30
  }
 },
 {
  code: "combo_046",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 이름 없는 드레스 + 백은 깃 머리핀을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "kingdom_masque_gown",
    "general_wing_hairclip"
   ],
   min: 30
  }
 },
 {
  code: "combo_047",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃 + 화문 예복 + 흑요 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dancer_daggers",
    "volcano_embersilk_dress",
    "volcano_obsidian_warfan"
   ],
   min: 30
  }
 },
 {
  code: "combo_048",
  cat: "아이템 발동",
  cond: "창궁검 + 세라핌의 갑주 + 발키리의 날개 서클릿을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "angel_seraphguard_armor",
    "valkyrie_winged_circlet"
   ],
   min: 50
  }
 },
 {
  code: "combo_049",
  cat: "아이템 발동",
  cond: "혼불낫 + 갈까마귀 로브 + 한 뼘짜리 마왕 날개를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "reaper_soul_scythe",
    "necromancer_raven_robe",
    "general_imp_wings"
   ],
   min: 50
  }
 },
 {
  code: "combo_050",
  cat: "아이템 발동",
  cond: "창천검 + 성광 갑주 + 백은 날개 투구를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_ribbon_rapier",
    "paladin_holy_armor",
    "paladin_winged_helm"
   ],
   min: 50
  }
 },
 {
  code: "combo_051",
  cat: "아이템 발동",
  cond: "유성의 지팡이 + 학장복 + 금테 둥근 안경을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "angel_star_wand",
    "academy_professor_robe",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "combo_052",
  cat: "아이템 발동",
  cond: "매 머리 지팡이검 + 별을 읽는 외투 + 대답하지 않는 나침반을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_falcon_cane_sword",
    "kingdom_riddle_coat",
    "kingdom_riddle_astrolabe"
   ],
   min: 30
  }
 },
 {
  code: "combo_053",
  cat: "아이템 발동",
  cond: "왕기의 창 + 금장 군복 + 조상의 깃발을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_banner_spear",
    "royal_military_coat",
    "orc_shaman_banner"
   ],
   min: 30
  }
 },
 {
  code: "combo_054",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 설야 예복 + 설화의 관을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "temple_breathwoven_vestment",
    "temple_snowflake_crown"
   ],
   min: 30
  }
 },
 {
  code: "combo_055",
  cat: "아이템 발동",
  cond: "해오름검 + 세라핌의 갑주 + 철사로 띄운 후광을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "celestial_dawn_greatsword",
    "angel_seraphguard_armor",
    "temple_faux_halo"
   ],
   min: 30
  }
 },
 {
  code: "combo_056",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 늪빛 흉갑 + 수련 화관을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "marsh_bogwarden_chest",
    "swamp_lily_crown"
   ],
   min: 30
  }
 },
 {
  code: "combo_057",
  cat: "아이템 발동",
  cond: "용암을 가둔 대검 + 흑룡의 비늘갑 + 화룡의 뿔관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_emberveined_greatsword",
    "dragonknight_scale_armor",
    "volcano_dragonhorn_circlet"
   ],
   min: 50
  }
 },
 {
  code: "combo_058",
  cat: "아이템 발동",
  cond: "벼락을 박은 창 + 창공의 전투복 + 푸른 깃 견장을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "thunder_emperor_spear",
    "valkyrie_battle_dress",
    "commander_feather_epaulets"
   ],
   min: 50
  }
 },
 {
  code: "combo_059",
  cat: "아이템 발동",
  cond: "상아빛 한 발 + 모래바람의 겹옷 + 재를 막는 눈을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "ivory_flintlock_pistol",
    "desert_nomad_robes",
    "volcano_ashglass_goggles"
   ],
   min: 30
  }
 },
 {
  code: "combo_060",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 냄새를 덮는 가죽옷 + 용비늘 가방을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "general_beastmaster_hide",
    "volcano_dragonscale_satchel"
   ],
   min: 30
  }
 },
 {
  code: "combo_061",
  cat: "아이템 발동",
  cond: "초혼의 해골장 + 개구리 탈 망토 + 흔들리는 향로를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "necromancer_skull_staff",
    "marsh_frog_hood",
    "temple_monk_censer"
   ],
   min: 30
  }
 },
 {
  code: "combo_062",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 여명의 벽 + 사자의 증표를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_coronation_mace",
    "kingdom_dawnguard_cuirass",
    "kingdom_coronation_medallion"
   ],
   min: 50
  }
 },
 {
  code: "combo_063",
  cat: "아이템 발동",
  cond: "창궁검 + 푸른 서약 기사복 + 빙정 방패를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "kingdom_herald_tabard",
    "frost_kite_shield"
   ],
   min: 30
  }
 },
 {
  code: "combo_064",
  cat: "아이템 발동",
  cond: "잿불낫 + 용암으로 짠 드레스 + 재를 막는 눈을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_scythe",
    "volcano_gala_gown",
    "volcano_ashglass_goggles"
   ],
   min: 30
  }
 },
 {
  code: "combo_065",
  cat: "아이템 발동",
  cond: "사슴뿔 활 + 구름 갑옷 + 새벽지기의 표식을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow",
    "angel_cherub_armor",
    "kingdom_dawnguard_ring"
   ],
   min: 30
  }
 },
 {
  code: "combo_066",
  cat: "아이템 발동",
  cond: "화심의 망치 + 도금이 벗겨진 갑주 + 맹세를 쥔 손을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_forgeheart_warhammer",
    "fallen_gilded_ruin_plate",
    "kingdom_coronation_gauntlets"
   ],
   min: 30
  }
 },
 {
  code: "combo_067",
  cat: "아이템 발동",
  cond: "진홍의 가는 검 + 이름 없는 드레스 + 상아 반가면을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "vampire_blood_rapier",
    "kingdom_masque_gown",
    "phantom_half_mask"
   ],
   min: 30
  }
 },
 {
  code: "combo_068",
  cat: "아이템 발동",
  cond: "금당초 쌍권총 + 왕립 학원 교복 + 금테 둥근 안경을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "general_twin_flintlocks",
    "academy_student_uniform",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "combo_069",
  cat: "아이템 발동",
  cond: "왕기의 창 + 성광 갑주 + 별이 박힌 왕관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_banner_spear",
    "paladin_holy_armor",
    "kingdom_regalia_crown"
   ],
   min: 50
  }
 },
 {
  code: "combo_070",
  cat: "아이템 발동",
  cond: "상아빛 한 발 + 백금 사자 갑주 + 금테 둥근 안경을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "ivory_flintlock_pistol",
    "kingdom_lionguard_plate",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "combo_071",
  cat: "아이템 발동",
  cond: "혼불낫 + 깃털 두른 침묵 + 재가 흐르는 모래시계를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "reaper_soul_scythe",
    "orc_shaman_robe",
    "volcano_ember_hourglass"
   ],
   min: 50
  }
 },
 {
  code: "combo_072",
  cat: "아이템 발동",
  cond: "동트는 맹세 + 푸른 서약 기사복 + 맹세를 쥔 손을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_dawnguard_sword",
    "kingdom_herald_tabard",
    "kingdom_coronation_gauntlets"
   ],
   min: 50
  }
 },
 {
  code: "combo_073",
  cat: "아이템 발동",
  cond: "매 머리 지팡이검 + 갈까마귀 로브 + 푸른 깃 견장을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_falcon_cane_sword",
    "necromancer_raven_robe",
    "commander_feather_epaulets"
   ],
   min: 30
  }
 },
 {
  code: "combo_074",
  cat: "아이템 발동",
  cond: "장미 핀 가시 지팡이 + 진홍 레이스 드레스 + 수련 화관을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "druid_thorn_staff",
    "crimson_gothic_dress",
    "swamp_lily_crown"
   ],
   min: 30
  }
 },
 {
  code: "combo_075",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검 + 성좌의 망토 + 새벽지기의 표식을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "general_starfield_blade",
    "astrologer_starmap_coat",
    "kingdom_dawnguard_ring"
   ],
   min: 30
  }
 },
 {
  code: "combo_076",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검 + 왕립 학원 교복 + 별이 박힌 왕관을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_coronation_mace",
    "academy_student_uniform",
    "kingdom_regalia_crown"
   ],
   min: 30
  }
 },
 {
  code: "combo_077",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱 + 냄새를 덮는 가죽옷 + 약초꾼의 버섯 모자를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_frog_blowgun",
    "general_beastmaster_hide",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "combo_078",
  cat: "아이템 발동",
  cond: "쌍익 단검 + 사슬과 한쪽 날개 + 작은 악마의 뿔을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "assassin_twin_daggers",
    "angel_penitent_drape",
    "devil_horn_headband"
   ],
   min: 30
  }
 },
 {
  code: "combo_079",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검 + 불길 케이프 + 화룡의 뿔관을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_flame_blade",
    "volcano_dancer_cape",
    "volcano_dragonhorn_circlet"
   ],
   min: 50
  }
 },
 {
  code: "combo_080",
  cat: "아이템 발동",
  cond: "진홍의 가는 검 + 금장 군복 + 진홍 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "vampire_blood_rapier",
    "royal_military_coat",
    "kingdom_court_fan"
   ],
   min: 30
  }
 },
 {
  code: "combo_081",
  cat: "아이템 발동",
  cond: "사슴뿔 활 + 모래바람의 겹옷 + 부르면 모이는 뿔피리를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow",
    "desert_nomad_robes",
    "marsh_bogwarden_horn"
   ],
   min: 30
  }
 },
 {
  code: "combo_082",
  cat: "아이템 발동",
  cond: "화심의 망치 + 금장 군복 + 북이 된 방패를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_forgeheart_warhammer",
    "royal_military_coat",
    "orc_drum_shield"
   ],
   min: 30
  }
 },
 {
  code: "combo_083",
  cat: "아이템 발동",
  cond: "초혼의 해골장 + 깃털 두른 침묵 + 가려야 보이는 안대를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "necromancer_skull_staff",
    "orc_shaman_robe",
    "general_star_eyepatch"
   ],
   min: 50
  }
 },
 {
  code: "combo_084",
  cat: "아이템 발동",
  cond: "화심의 망치 + 한쪽 어깨 띠 + 조상의 얼굴을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_forgeheart_warhammer",
    "temple_monk_sash",
    "orc_ancestor_mask"
   ],
   min: 30
  }
 },
 {
  code: "combo_085",
  cat: "아이템 발동",
  cond: "잿불낫 + 도롱이 + 한 잔의 보람을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_scythe",
    "marsh_angler_cape",
    "orc_grumble_tankard"
   ],
   min: 30
  }
 },
 {
  code: "combo_086",
  cat: "아이템 발동",
  cond: "유성의 지팡이 + 별을 읽는 외투 + 반딧불 충전기를 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "angel_star_wand",
    "kingdom_riddle_coat",
    "marsh_frog_jar"
   ],
   min: 30
  }
 },
 {
  code: "combo_087",
  cat: "아이템 발동",
  cond: "청홍 쌍검 + 창공의 전투복 + 흑요 봉황선을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_twin_sabers",
    "valkyrie_battle_dress",
    "volcano_obsidian_warfan"
   ],
   min: 30
  }
 },
 {
  code: "combo_088",
  cat: "아이템 발동",
  cond: "금당초 쌍권총 + 이름 없는 드레스 + 이름을 가린 가면을 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "general_twin_flintlocks",
    "kingdom_masque_gown",
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "combo_089",
  cat: "아이템 발동",
  cond: "벼락을 박은 창 + 흑룡의 비늘갑 + 용면 투구를 +50 이상으로 동시 장착",
  diff: "어려움",
  req: {
   items: [
    "thunder_emperor_spear",
    "dragonknight_scale_armor",
    "dragonknight_horned_helm"
   ],
   min: 50
  }
 },
 {
  code: "combo_090",
  cat: "아이템 발동",
  cond: "창천검 + 별을 두른 망토 + 새벽지기의 표식을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_ribbon_rapier",
    "kingdom_regalia_cloak",
    "kingdom_dawnguard_ring"
   ],
   min: 30
  }
 },
 {
  code: "combo_091",
  cat: "아이템 발동",
  cond: "창궁검 + 아침빛 예복 + 백은 깃 머리핀을 +30 이상으로 동시 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_winged_coronation_sword",
    "angel_radiant_gown",
    "general_wing_hairclip"
   ],
   min: 30
  }
 },
 {
  code: "enhance_5000",
  cat: "강화",
  cond: "누적 강화 5,000회",
  diff: "중간"
 },
 {
  code: "enhance_50000",
  cat: "강화",
  cond: "누적 강화 50,000회",
  diff: "어려움"
 },
 {
  code: "hold_50",
  cat: "강화",
  cond: "강화 유지 50연속",
  diff: "어려움"
 },
 {
  code: "mega_streak_7",
  cat: "강화",
  cond: "대성공 7연속",
  diff: "어려움"
 },
 {
  code: "supply_30000",
  cat: "보급",
  cond: "누적 보급 상자 30,000개 개봉",
  diff: "어려움"
 },
 {
  code: "raid_1000",
  cat: "레이드",
  cond: "레이드 참여 1,000회",
  diff: "어려움"
 },
 {
  code: "raid_strike_20m",
  cat: "레이드",
  cond: "레이드 단일 공격 2,000만 피해",
  diff: "어려움"
 },
 {
  code: "melee_podium_50",
  cat: "대난투",
  cond: "대난투 시상대(1~3위) 50회",
  diff: "어려움"
 },
 {
  code: "cq_defend_300",
  cat: "점령전",
  cond: "점령전 수비 승리 300회",
  diff: "어려움"
 },
 {
  code: "cq_tax_100",
  cat: "점령전",
  cond: "점령지 세금 수금 100회",
  diff: "어려움"
 },
 {
  code: "chat_10000",
  cat: "소셜",
  cond: "채팅 10,000회",
  diff: "어려움"
 },
 {
  code: "checkin_100",
  cat: "일상",
  cond: "출석 100일",
  diff: "중간"
 },
 {
  code: "combo_icehearth",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 적금 갑주 + 식지 않는 심장을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "kingdom_goldknight_plate",
    "temple_frostward_orb"
   ],
   min: 70
  }
 },
 {
  code: "combo_gradball",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 왕립 학원 교복 + 백은 깃 머리핀을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "academy_student_uniform",
    "general_wing_hairclip"
   ],
   min: 50
  }
 },
 {
  code: "combo_marshfire",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검 + 늪빛 흉갑 + 반딧불 충전기를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_flame_blade",
    "marsh_bogwarden_chest",
    "marsh_frog_jar"
   ],
   min: 50
  }
 },
 {
  code: "combo_galaxyknight",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검 + 성광 갑주 + 백은 날개 투구를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_starfield_blade",
    "paladin_holy_armor",
    "paladin_winged_helm"
   ],
   min: 100
  }
 },
 {
  code: "combo_plaindrum",
  cat: "아이템 발동",
  cond: "사슴뿔 활 + 깃털 두른 침묵 + 북이 된 방패를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_antler_bow",
    "orc_shaman_robe",
    "orc_drum_shield"
   ],
   min: 50
  }
 },
 {
  code: "combo_fallenwing",
  cat: "아이템 발동",
  cond: "혼불낫 + 도금이 벗겨진 갑주 + 한 뼘짜리 마왕 날개를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "reaper_soul_scythe",
    "fallen_gilded_ruin_plate",
    "general_imp_wings"
   ],
   min: 100
  }
 },
 {
  code: "combo_sunsetpilgrim",
  cat: "아이템 발동",
  cond: "노을이 앉는 검 + 자칭 훈장 사제복 + 흔들리는 향로를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_duskwing_sword",
    "temple_faux_robe",
    "temple_monk_censer"
   ],
   min: 50
  }
 },
 {
  code: "combo_royalduel",
  cat: "아이템 발동",
  cond: "청홍 쌍검 + 금장 군복 + 사자의 증표를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_twin_sabers",
    "royal_military_coat",
    "kingdom_coronation_medallion"
   ],
   min: 70
  }
 },
 {
  code: "exp_first",
  cat: "파견",
  cond: "파견 보상 1회 수령",
  diff: "쉬움"
 },
 {
  code: "exp_50",
  cat: "파견",
  cond: "파견 보상 누적 50회 수령",
  diff: "중간"
 },
 {
  code: "exp_500",
  cat: "파견",
  cond: "파견 보상 누적 500회 수령",
  diff: "어려움"
 },
 {
  code: "exp_1000",
  cat: "파견",
  cond: "파견 보상 누적 1,000회 수령",
  diff: "어려움"
 },
 {
  code: "exp_all_regions",
  cat: "파견",
  cond: "여섯 지역 모두에서 파견 보상 수령",
  diff: "중간"
 },
 {
  code: "exp_200",
  cat: "파견",
  cond: "파견 보상 누적 200회 수령",
  diff: "어려움"
 },
 {
  code: "exp_crit_10",
  cat: "파견",
  cond: "파견 대성공 10회",
  diff: "중간"
 },
 {
  code: "exp_crit_30",
  cat: "파견",
  cond: "파견 대성공 30회",
  diff: "어려움"
 },
 {
  code: "exp_crit_100",
  cat: "파견",
  cond: "파견 대성공 100회",
  diff: "어려움"
 },
 {
  code: "exp_four_slots",
  cat: "파견",
  cond: "파견 슬롯 4칸 개방",
  diff: "어려움"
 },
 {
  code: "guild_officer",
  cat: "길드",
  cond: "부길드장인 동안",
  diff: "쉬움"
 },
 {
  code: "guild_top_contrib",
  cat: "길드",
  cond: "소속 길드에서 기여도 1위인 동안",
  diff: "중간"
 },
 {
  code: "guild_old_100",
  cat: "길드",
  cond: "결성 100일이 넘은 길드 소속인 동안",
  diff: "중간"
 },
 {
  code: "guild_top_combat",
  cat: "점령전",
  cond: "길드 전투력 1위 길드 소속인 동안",
  diff: "어려움"
 },
 {
  code: "guild_top_zones",
  cat: "점령전",
  cond: "점령 구역 수 1위 길드 소속인 동안",
  diff: "어려움"
 },
 {
  code: "guild_top_tax",
  cat: "점령전",
  cond: "세금 곳간 1위 길드 소속인 동안",
  diff: "어려움"
 },
 {
  code: "guild_zones_25",
  cat: "점령전",
  cond: "소속 길드가 구역 25개 이상을 보유한 동안",
  diff: "한정"
 },
 {
  code: "guild_no_loss_7d",
  cat: "점령전",
  cond: "최근 7일간 소속 길드가 방어전을 치르고도 구역을 하나도 잃지 않은 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_volcano",
  cat: "점령전",
  cond: "소속 길드가 드래곤 화산 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_temple",
  cat: "점령전",
  cond: "소속 길드가 잊힌 신전 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_swamp",
  cat: "점령전",
  cond: "소속 길드가 슬라임 늪 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_orc",
  cat: "점령전",
  cond: "소속 길드가 오크 부락 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_kingdom",
  cat: "점령전",
  cond: "소속 길드가 왕국 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "region_owner_angel",
  cat: "점령전",
  cond: "소속 길드가 타락 천사 부유섬 권역을 완전장악한 동안",
  diff: "어려움"
 },
 {
  code: "set_thunder_knight",
  cat: "아이템 발동",
  cond: "벼락을 박은 창 + 창공의 전투복 + 발키리의 날개 서클릿을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "thunder_emperor_spear",
    "valkyrie_battle_dress",
    "valkyrie_winged_circlet"
   ],
   min: 50
  }
 },
 {
  code: "set_star_navigator",
  cat: "아이템 발동",
  cond: "별자리가 흐르는 장검 + 별을 읽는 외투 + 대답하지 않는 나침반을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_starfield_blade",
    "kingdom_riddle_coat",
    "kingdom_riddle_astrolabe"
   ],
   min: 50
  }
 },
 {
  code: "set_ash_scythe",
  cat: "아이템 발동",
  cond: "잿불낫 + 불길 케이프 + 재를 막는 눈을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_ember_scythe",
    "volcano_dancer_cape",
    "volcano_ashglass_goggles"
   ],
   min: 50
  }
 },
 {
  code: "set_marsh_bugler",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 늪빛 흉갑 + 부르면 모이는 뿔피리를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "marsh_bogwarden_chest",
    "marsh_bogwarden_horn"
   ],
   min: 50
  }
 },
 {
  code: "set_dusk_pilgrim",
  cat: "아이템 발동",
  cond: "노을이 앉는 검 + 아침빛 예복 + 철사로 띄운 후광을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_duskwing_sword",
    "angel_radiant_gown",
    "temple_faux_halo"
   ],
   min: 50
  }
 },
 {
  code: "set_academy_fencer",
  cat: "아이템 발동",
  cond: "창천검 + 왕립 학원 교복 + 금테 둥근 안경을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_ribbon_rapier",
    "academy_student_uniform",
    "round_gold_glasses"
   ],
   min: 30
  }
 },
 {
  code: "set_ball_guest",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 진홍 레이스 드레스 + 이름을 가린 가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "crimson_gothic_dress",
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "set_dragon_warden",
  cat: "아이템 발동",
  cond: "포효하는 용턱 + 도금이 벗겨진 갑주 + 용면 투구를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonjaw_halberd",
    "fallen_gilded_ruin_plate",
    "dragonknight_horned_helm"
   ],
   min: 100
  }
 },
 {
  code: "set_desert_patrol",
  cat: "아이템 발동",
  cond: "금당초 쌍권총 + 모래바람의 겹옷 + 가려야 보이는 안대를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_twin_flintlocks",
    "desert_nomad_robes",
    "general_star_eyepatch"
   ],
   min: 50
  }
 },
 {
  code: "star_sea",
  cat: "초월",
  cond: "초월 누적 10,000회",
  diff: "어려움"
 },
 {
  code: "binge_500",
  cat: "보급",
  cond: "하루에 보급상자 500개 개봉",
  diff: "어려움"
 },
 {
  code: "fatalist",
  cat: "보급",
  cond: "같은 아이템을 5연속 개봉",
  diff: "중간"
 },
 {
  code: "lunchbox",
  cat: "시간대",
  cond: "점심(12~13시) 강화 수령 100회",
  diff: "중간"
 },
 {
  code: "drifter_100",
  cat: "일상",
  cond: "거주 이동 100회",
  diff: "중간"
 },
 {
  code: "chuseok26_moon3",
  cat: "추석",
  cond: "2026 추석 강화 대회 달토끼 장비 3등 안",
  diff: "한정"
 },
 {
  code: "chuseok26_moon2",
  cat: "추석",
  cond: "2026 추석 강화 대회 달토끼 장비 2등 안",
  diff: "한정"
 },
 {
  code: "chuseok26_moon1",
  cat: "추석",
  cond: "2026 추석 강화 대회 달토끼 장비 1등",
  diff: "한정"
 },
 {
  code: "chuseok26_flower3",
  cat: "추석",
  cond: "2026 추석 강화 대회 한복 장비 3등 안",
  diff: "한정"
 },
 {
  code: "chuseok26_flower2",
  cat: "추석",
  cond: "2026 추석 강화 대회 한복 장비 2등 안",
  diff: "한정"
 },
 {
  code: "chuseok26_flower1",
  cat: "추석",
  cond: "2026 추석 강화 대회 한복 장비 1등",
  diff: "한정"
 },
 {
  code: "halloween26_candy1",
  cat: "할로윈",
  cond: "2026 할로윈 이벤트 보상",
  diff: "한정"
 },
 {
  code: "halloween26_candy3",
  cat: "할로윈",
  cond: "2026 할로윈 이벤트 보상",
  diff: "한정"
 },
 {
  code: "halloween26_rank3",
  cat: "할로윈",
  cond: "2026 할로윈 이벤트 보상",
  diff: "한정"
 },
 {
  code: "halloween26_rank2",
  cat: "할로윈",
  cond: "2026 할로윈 이벤트 보상",
  diff: "한정"
 },
 {
  code: "halloween26_rank1",
  cat: "할로윈",
  cond: "2026 할로윈 이벤트 보상",
  diff: "한정"
 },
 {
  code: "xmas26_orn1",
  cat: "크리스마스",
  cond: "2026 크리스마스 이벤트 보상",
  diff: "한정"
 },
 {
  code: "xmas26_orn2",
  cat: "크리스마스",
  cond: "2026 크리스마스 이벤트 보상",
  diff: "한정"
 },
 {
  code: "xmas26_board",
  cat: "크리스마스",
  cond: "2026 크리스마스 성탄 보드 30바퀴 완주",
  diff: "한정"
 },
 {
  code: "xmas26_rank3",
  cat: "크리스마스",
  cond: "2026 크리스마스 이벤트 보상",
  diff: "한정"
 },
 {
  code: "xmas26_rank2",
  cat: "크리스마스",
  cond: "2026 크리스마스 이벤트 보상",
  diff: "한정"
 },
 {
  code: "xmas26_rank1",
  cat: "크리스마스",
  cond: "2026 크리스마스 이벤트 보상",
  diff: "한정"
 },
 {
  code: "set_moon_miller",
  cat: "아이템 발동",
  cond: "보름달 떡메 + 토끼 인형 옷 + 접힌 토끼 귀 머리띠를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_rabbit_pestle",
    "chuseok_rabbit_suit",
    "chuseok_rabbit_ears"
   ],
   min: 30
  }
 },
 {
  code: "set_gilt_maiden",
  cat: "아이템 발동",
  cond: "달그림자 완드 + 금박 꽃단 한복 + 복주머니를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_moon_wand",
    "chuseok_jade_hanbok",
    "chuseok_bok_pouch"
   ],
   min: 30
  }
 },
 {
  code: "set_mallet_master",
  cat: "아이템 발동",
  cond: "보름달 떡메 + 금박 꽃단 한복 + 복주머니를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_rabbit_pestle",
    "chuseok_jade_hanbok",
    "chuseok_bok_pouch"
   ],
   min: 30
  }
 },
 {
  code: "set_rabbit_mage",
  cat: "아이템 발동",
  cond: "달그림자 완드 + 토끼 인형 옷 + 접힌 토끼 귀 머리띠를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_moon_wand",
    "chuseok_rabbit_suit",
    "chuseok_rabbit_ears"
   ],
   min: 30
  }
 },
 {
  code: "fullmoon_mallet_master",
  cat: "아이템 발동",
  cond: "보름달 떡메를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_rabbit_pestle"
   ],
   min: 100
  }
 },
 {
  code: "bok_pouch_master",
  cat: "아이템 발동",
  cond: "복주머니를 +100 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_bok_pouch"
   ],
   min: 100
  }
 },
 {
  code: "set_moonshadow_seer",
  cat: "아이템 발동",
  cond: "달그림자 완드 + 성좌의 망토 + 대답하지 않는 나침반을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_moon_wand",
    "astrologer_starmap_coat",
    "kingdom_riddle_astrolabe"
   ],
   min: 50
  }
 },
 {
  code: "set_forest_miller",
  cat: "아이템 발동",
  cond: "보름달 떡메 + 숲지기의 한 벌 + 약초꾼의 버섯 모자를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_rabbit_pestle",
    "forest_ranger_outfit",
    "swamp_mushroom_hat"
   ],
   min: 30
  }
 },
 {
  code: "set_crimson_guard",
  cat: "아이템 발동",
  cond: "청홍 쌍검 + 금박 꽃단 한복 + 진홍 봉황선을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_court_twin_sabers",
    "chuseok_jade_hanbok",
    "kingdom_court_fan"
   ],
   min: 50
  }
 },
 {
  code: "set_frog_rabbit",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱 + 토끼 인형 옷 + 반딧불 충전기를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_frog_blowgun",
    "chuseok_rabbit_suit",
    "marsh_frog_jar"
   ],
   min: 30
  }
 },
 {
  code: "set_bok_wanderer",
  cat: "아이템 발동",
  cond: "돌아오는 뼈 + 모래바람의 겹옷 + 복주머니를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_hunter_boomerang",
    "desert_nomad_robes",
    "chuseok_bok_pouch"
   ],
   min: 30
  }
 },
 {
  code: "set_lotus_maiden",
  cat: "아이템 발동",
  cond: "피어나는 삼지창 + 금박 꽃단 한복 + 수련 화관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "swamp_lotus_trident",
    "chuseok_jade_hanbok",
    "swamp_lily_crown"
   ],
   min: 50
  }
 },
 {
  code: "set_cloud_rabbit",
  cat: "아이템 발동",
  cond: "두근 화살 + 구름 갑옷 + 접힌 토끼 귀 머리띠를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_cherub_bow",
    "angel_cherub_armor",
    "chuseok_rabbit_ears"
   ],
   min: 30
  }
 },
 {
  code: "solo_temple_frostguard_garb",
  cat: "아이템 발동",
  cond: "설산 파수의 갑주를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frostguard_garb"
   ],
   min: 70
  }
 },
 {
  code: "solo_astrologer_starmap_coat",
  cat: "아이템 발동",
  cond: "성좌의 망토를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "astrologer_starmap_coat"
   ],
   min: 70
  }
 },
 {
  code: "solo_commander_feather_epaulets",
  cat: "아이템 발동",
  cond: "푸른 깃 견장을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "commander_feather_epaulets"
   ],
   min: 50
  }
 },
 {
  code: "solo_phantom_half_mask",
  cat: "아이템 발동",
  cond: "상아 반가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "phantom_half_mask"
   ],
   min: 50
  }
 },
 {
  code: "solo_valkyrie_winged_circlet",
  cat: "아이템 발동",
  cond: "발키리의 날개 서클릿을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "valkyrie_winged_circlet"
   ],
   min: 50
  }
 },
 {
  code: "solo_paladin_winged_helm",
  cat: "아이템 발동",
  cond: "백은 날개 투구를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "paladin_winged_helm"
   ],
   min: 50
  }
 },
 {
  code: "solo_frost_kite_shield",
  cat: "아이템 발동",
  cond: "빙정 방패를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "frost_kite_shield"
   ],
   min: 50
  }
 },
 {
  code: "solo_kingdom_masque_saber",
  cat: "아이템 발동",
  cond: "무도회의 한 수를 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber"
   ],
   min: 100
  }
 },
 {
  code: "solo_kingdom_coronation_mace",
  cat: "아이템 발동",
  cond: "왕을 짊어진 대검을 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_coronation_mace"
   ],
   min: 100
  }
 },
 {
  code: "solo_kingdom_dawnguard_sword",
  cat: "아이템 발동",
  cond: "동트는 맹세를 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_sword"
   ],
   min: 100
  }
 },
 {
  code: "solo_volcano_dancer_daggers",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃을 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dancer_daggers"
   ],
   min: 100
  }
 },
 {
  code: "solo_orc_shaman_staff",
  cat: "아이템 발동",
  cond: "묻지 않는 지팡이를 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_shaman_staff"
   ],
   min: 100
  }
 },
 {
  code: "solo_kingdom_dawnguard_cuirass",
  cat: "아이템 발동",
  cond: "여명의 벽을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_cuirass"
   ],
   min: 70
  }
 },
 {
  code: "solo_volcano_dancer_cape",
  cat: "아이템 발동",
  cond: "불길 케이프를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "volcano_dancer_cape"
   ],
   min: 70
  }
 },
 {
  code: "solo_marsh_angler_cape",
  cat: "아이템 발동",
  cond: "도롱이를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_angler_cape"
   ],
   min: 70
  }
 },
 {
  code: "solo_kingdom_masque_mask",
  cat: "아이템 발동",
  cond: "이름을 가린 가면을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_mask"
   ],
   min: 50
  }
 },
 {
  code: "solo_kingdom_regalia_crown",
  cat: "아이템 발동",
  cond: "별이 박힌 왕관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_regalia_crown"
   ],
   min: 50
  }
 },
 {
  code: "solo_kingdom_dawnguard_ring",
  cat: "아이템 발동",
  cond: "새벽지기의 표식을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_dawnguard_ring"
   ],
   min: 50
  }
 },
 {
  code: "solo_marsh_angler_creel",
  cat: "아이템 발동",
  cond: "반딧불 통발을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "marsh_angler_creel"
   ],
   min: 50
  }
 },
 {
  code: "solo_temple_faux_halo",
  cat: "아이템 발동",
  cond: "철사로 띄운 후광을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_faux_halo"
   ],
   min: 50
  }
 },
 {
  code: "solo_orc_ancestor_mask",
  cat: "아이템 발동",
  cond: "조상의 얼굴을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "orc_ancestor_mask"
   ],
   min: 50
  }
 },
 {
  code: "solo_fallen_gilded_ruin_plate",
  cat: "아이템 발동",
  cond: "도금이 벗겨진 갑주를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "fallen_gilded_ruin_plate"
   ],
   min: 70
  }
 },
 {
  code: "solo_general_beastmaster_hide",
  cat: "아이템 발동",
  cond: "냄새를 덮는 가죽옷을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_beastmaster_hide"
   ],
   min: 70
  }
 },
 {
  code: "solo_general_imp_wings",
  cat: "아이템 발동",
  cond: "한 뼘짜리 마왕 날개를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "general_imp_wings"
   ],
   min: 50
  }
 },
 {
  code: "solo_chuseok_moon_wand",
  cat: "아이템 발동",
  cond: "달그림자 완드를 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_moon_wand"
   ],
   min: 100
  }
 },
 {
  code: "solo_chuseok_jade_hanbok",
  cat: "아이템 발동",
  cond: "금박 꽃단 한복을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_jade_hanbok"
   ],
   min: 70
  }
 },
 {
  code: "solo_chuseok_rabbit_suit",
  cat: "아이템 발동",
  cond: "토끼 인형 옷을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_rabbit_suit"
   ],
   min: 70
  }
 },
 {
  code: "solo_chuseok_rabbit_ears",
  cat: "아이템 발동",
  cond: "접힌 토끼 귀 머리띠를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "chuseok_rabbit_ears"
   ],
   min: 50
  }
 },
 {
  code: "peak300_chuseok_rabbit_pestle",
  cat: "아이템 발동",
  cond: "보름달 떡메를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_rabbit_pestle"
   ],
   min: 300
  }
 },
 {
  code: "peak300_chuseok_rabbit_ears",
  cat: "아이템 발동",
  cond: "접힌 토끼 귀 머리띠를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_rabbit_ears"
   ],
   min: 300
  }
 },
 {
  code: "peak300_chuseok_moon_wand",
  cat: "아이템 발동",
  cond: "달그림자 완드를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_moon_wand"
   ],
   min: 300
  }
 },
 {
  code: "peak300_chuseok_rabbit_suit",
  cat: "아이템 발동",
  cond: "토끼 인형 옷을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_rabbit_suit"
   ],
   min: 300
  }
 },
 {
  code: "peak300_volcano_flame_blade",
  cat: "아이템 발동",
  cond: "놓을 곳 없는 화염검을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_flame_blade"
   ],
   min: 300
  }
 },
 {
  code: "peak300_volcano_dancer_daggers",
  cat: "아이템 발동",
  cond: "춤추는 쌍불꽃을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dancer_daggers"
   ],
   min: 300
  }
 },
 {
  code: "peak300_ivory_flintlock_pistol",
  cat: "아이템 발동",
  cond: "상아빛 한 발을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "ivory_flintlock_pistol"
   ],
   min: 300
  }
 },
 {
  code: "peak300_angel_star_wand",
  cat: "아이템 발동",
  cond: "유성의 지팡이를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "angel_star_wand"
   ],
   min: 300
  }
 },
 {
  code: "peak300_temple_faux_robe",
  cat: "아이템 발동",
  cond: "자칭 훈장 사제복을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "temple_faux_robe"
   ],
   min: 300
  }
 },
 {
  code: "peak300_crimson_gothic_dress",
  cat: "아이템 발동",
  cond: "진홍 레이스 드레스를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "crimson_gothic_dress"
   ],
   min: 300
  }
 },
 {
  code: "peak300_volcano_ashglass_goggles",
  cat: "아이템 발동",
  cond: "재를 막는 눈을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_ashglass_goggles"
   ],
   min: 300
  }
 },
 {
  code: "peak300_general_imp_wings",
  cat: "아이템 발동",
  cond: "한 뼘짜리 마왕 날개를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "general_imp_wings"
   ],
   min: 300
  }
 },
 {
  code: "first_enh500_1",
  cat: "기록",
  cond: "서버에서 처음으로 +500 도달",
  diff: "한정"
 },
 {
  code: "first_enh500_2",
  cat: "기록",
  cond: "서버에서 두 번째로 +500 도달",
  diff: "한정"
 },
 {
  code: "first_enh500_3",
  cat: "기록",
  cond: "서버에서 세 번째로 +500 도달",
  diff: "한정"
 },
 {
  code: "first_sum20k_1",
  cat: "기록",
  cond: "서버에서 처음으로 합산 강화 20,000 달성",
  diff: "한정"
 },
 {
  code: "first_sum20k_2",
  cat: "기록",
  cond: "서버에서 두 번째로 합산 강화 20,000 달성",
  diff: "한정"
 },
 {
  code: "first_sum20k_3",
  cat: "기록",
  cond: "서버에서 세 번째로 합산 강화 20,000 달성",
  diff: "한정"
 },
 {
  code: "first_t30_1",
  cat: "기록",
  cond: "서버에서 처음으로 한 장비 초월 30단계 도달",
  diff: "한정"
 },
 {
  code: "first_t30_2",
  cat: "기록",
  cond: "서버에서 두 번째로 한 장비 초월 30단계 도달",
  diff: "한정"
 },
 {
  code: "first_t30_3",
  cat: "기록",
  cond: "서버에서 세 번째로 한 장비 초월 30단계 도달",
  diff: "한정"
 },
 {
  code: "first_combat10m_1",
  cat: "기록",
  cond: "서버에서 처음으로 전투력 10,000,000 달성",
  diff: "한정"
 },
 {
  code: "first_combat10m_2",
  cat: "기록",
  cond: "서버에서 두 번째로 전투력 10,000,000 달성",
  diff: "한정"
 },
 {
  code: "first_combat10m_3",
  cat: "기록",
  cond: "서버에서 세 번째로 전투력 10,000,000 달성",
  diff: "한정"
 },
 {
  code: "rank_tower",
  cat: "랭킹 1위",
  cond: "무한의 탑 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "rank_titles",
  cat: "랭킹 1위",
  cond: "칭호 랭킹 1위인 동안",
  diff: "어려움"
 },
 {
  code: "tower_revive",
  cat: "무한의 탑",
  cond: "기사회생이 터진 탑 전투에서 승리",
  diff: "중간"
 },
 {
  code: "tower_resonance",
  cat: "무한의 탑",
  cond: "공명이 발동한 탑 전투에서 10번 승리",
  diff: "중간"
 },
 {
  code: "tower_flawless",
  cat: "무한의 탑",
  cond: "하루(한국 시간) 동안 한 번도 지지 않고 탑 10개 층 돌파",
  diff: "어려움"
 },
 {
  code: "tower_bare",
  cat: "무한의 탑",
  cond: "기본 아바타로 무한의 탑 30층 돌파",
  diff: "어려움"
 },
 {
  code: "tower_grit",
  cat: "무한의 탑",
  cond: "같은 층에서 9번 진 뒤 그 층 돌파",
  diff: "중간"
 },
 {
  code: "tower_f10",
  cat: "무한의 탑",
  cond: "무한의 탑 10층 돌파",
  diff: "쉬움"
 },
 {
  code: "tower_f60",
  cat: "무한의 탑",
  cond: "무한의 탑 60층 돌파",
  diff: "중간"
 },
 {
  code: "tower_f100",
  cat: "무한의 탑",
  cond: "무한의 탑 100층 돌파",
  diff: "어려움"
 },
 {
  code: "tower_reroll30",
  cat: "무한의 탑",
  cond: "무한의 탑 요구 장비 다시 뽑기 누적 30회",
  diff: "중간"
 },
 {
  code: "wb_first",
  cat: "월드보스",
  cond: "월드보스 원정 1회 출발, 그림자 거미 여왕 1회 도전 또는 오두룡 카르나스 1회 공격",
  diff: "쉬움"
 },
 {
  code: "wb_50",
  cat: "월드보스",
  cond: "월드보스 원정 누적 50회 출발",
  diff: "어려움"
 },
 {
  code: "wb_lead_10",
  cat: "월드보스",
  cond: "원정대장으로 월드보스 원정 10회 출발",
  diff: "중간"
 },
 {
  code: "wb_reveal",
  cat: "월드보스",
  cond: "월드보스 약점을 처음으로 밝힘 1회",
  diff: "중간"
 },
 {
  code: "wb_lucky",
  cat: "월드보스",
  cond: "약점 장비 2개 이상으로 월드보스를 맞힌 공격 10회",
  diff: "중간"
 },
 {
  code: "wb_alliance",
  cat: "월드보스",
  cond: "길드 3곳 이상이 섞인 원정대로 월드보스 원정 5회 출발",
  diff: "중간"
 },
 {
  code: "wb_last",
  cat: "월드보스",
  cond: "5명 이상 원정대에서 가장 늦게 쓰러짐",
  diff: "중간"
 },
 {
  code: "wb_shield",
  cat: "월드보스",
  cond: "5명 이상 원정대에서 1라운드에 쓰러짐",
  diff: "쉬움"
 },
 {
  code: "wb_merc",
  cat: "월드보스",
  cond: "무소속으로 월드보스 원정 10회 출발",
  diff: "중간"
 },
 {
  code: "wb_kind_ember_phoenix",
  cat: "월드보스",
  cond: "잿불의 불사조 원정 1회 출발",
  diff: "쉬움"
 },
 {
  code: "guild_wb_loot_5",
  cat: "월드보스",
  cond: "소속 길드가 월드보스 전리품을 5번 이상 받은 동안",
  diff: "중간"
 },
 {
  code: "wb_kind_shadow_queen",
  cat: "월드보스",
  cond: "그림자 거미 여왕 1회 도전",
  diff: "쉬움"
 },
 {
  code: "wbq_rank1",
  cat: "월드보스",
  cond: "그림자 거미 여왕 최종 1위",
  diff: "어려움"
 },
 {
  code: "wbq_rank1_3",
  cat: "월드보스",
  cond: "그림자 거미 여왕 최종 1위 3회",
  diff: "어려움"
 },
 {
  code: "wbq_top10",
  cat: "월드보스",
  cond: "그림자 거미 여왕 최종 10위 이내",
  diff: "중간"
 },
 {
  code: "wbq_8m",
  cat: "월드보스",
  cond: "그림자 거미 여왕 한 번 도전에서 피해 800만 이상",
  diff: "어려움"
 },
 {
  code: "wbq_dodge3",
  cat: "월드보스",
  cond: "그림자 거미 여왕 한 번 도전에서 공격 3번 이상 빗나감",
  diff: "중간"
 },
 {
  code: "wbq_crit4",
  cat: "월드보스",
  cond: "그림자 거미 여왕 한 번 도전에서 치명타 4번 이상",
  diff: "어려움"
 },
 {
  code: "wb_kind_hydra_karnas",
  cat: "월드보스",
  cond: "오두룡 카르나스 1회 공격",
  diff: "쉬움"
 },
 {
  code: "wbh_20",
  cat: "월드보스",
  cond: "오두룡 카르나스 누적 공격 20회",
  diff: "중간"
 },
 {
  code: "wbh_extra50",
  cat: "월드보스",
  cond: "급류 추가 공격 성공 누적 50회",
  diff: "중간"
 },
 {
  code: "wbh_stop7",
  cat: "월드보스",
  cond: "한 번 공격에서 급류 7번 이상 성공한 뒤 스스로 멈추고 확정",
  diff: "중간"
 },
 {
  code: "wbh_max",
  cat: "월드보스",
  cond: "한 번 공격에서 급류 10번을 끝까지 성공",
  diff: "어려움"
 },
 {
  code: "wbh_lostbig",
  cat: "월드보스",
  cond: "반격 한 번에 쌓인 급류 피해를 공격 한 타의 10배 이상 잃음",
  diff: "중간"
 },
 {
  code: "wbh_counter10",
  cat: "월드보스",
  cond: "반격 누적 10회",
  diff: "중간"
 },
 {
  code: "wbh_five",
  cat: "월드보스",
  cond: "오두룡 카르나스의 다섯 머리를 모두 한 번 이상 공격(누적)",
  diff: "중간"
 },
 {
  code: "wbh_head_crown",
  cat: "월드보스",
  cond: "정산 때 왕관 머리 1등 길드에서 왕관 머리를 공격",
  diff: "어려움"
 },
 {
  code: "wbh_head_ice",
  cat: "월드보스",
  cond: "정산 때 서리 머리 1등 길드에서 서리 머리를 공격",
  diff: "어려움"
 },
 {
  code: "wbh_head_bolt",
  cat: "월드보스",
  cond: "정산 때 번개 머리 1등 길드에서 번개 머리를 공격",
  diff: "어려움"
 },
 {
  code: "wbh_head_stone",
  cat: "월드보스",
  cond: "정산 때 바위 머리 1등 길드에서 바위 머리를 공격",
  diff: "어려움"
 },
 {
  code: "wbh_head_wave",
  cat: "월드보스",
  cond: "정산 때 물결 머리 1등 길드에서 물결 머리를 공격",
  diff: "어려움"
 },
 {
  code: "wbh_allheads",
  cat: "월드보스",
  cond: "정산 때 한 길드가 다섯 머리 모두 1등, 그 길드에서 공격",
  diff: "어려움"
 },
 {
  code: "set_hw_smith",
  cat: "아이템 발동",
  cond: "말하는 담금망치 + 장인의 앞치마 + 장인의 두건을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_smith_hammer",
    "halloween_smith_apron",
    "halloween_smith_scarf"
   ],
   min: 30
  }
 },
 {
  code: "set_hw_vamp",
  cat: "아이템 발동",
  cond: "레이스 박쥐 양산 + 박쥐 백작 망토 + 박쥐 미니 실크햇을 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_vamp_parasol",
    "halloween_vamp_cape",
    "halloween_vamp_tophat"
   ],
   min: 30
  }
 },
 {
  code: "set_hw_dragon_forge",
  cat: "아이템 발동",
  cond: "말하는 담금망치 + 흑룡의 비늘갑 + 화룡의 뿔관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_smith_hammer",
    "dragonknight_scale_armor",
    "volcano_dragonhorn_circlet"
   ],
   min: 50
  }
 },
 {
  code: "set_hw_reaper_count",
  cat: "아이템 발동",
  cond: "혼불낫 + 박쥐 백작 망토 + 재가 흐르는 모래시계를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "reaper_soul_scythe",
    "halloween_vamp_cape",
    "volcano_ember_hourglass"
   ],
   min: 50
  }
 },
 {
  code: "set_hw_witch_guest",
  cat: "아이템 발동",
  cond: "마녀의 등불 + 호박등 드레스 + 박쥐 미니 실크햇을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "pumpkin_witch_staff",
    "pumpkin_witch_dress",
    "halloween_vamp_tophat"
   ],
   min: 50
  }
 },
 {
  code: "solo_hw_hammer",
  cat: "아이템 발동",
  cond: "말하는 담금망치를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_smith_hammer"
   ],
   min: 70
  }
 },
 {
  code: "solo_hw_parasol",
  cat: "아이템 발동",
  cond: "레이스 박쥐 양산을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_vamp_parasol"
   ],
   min: 70
  }
 },
 {
  code: "solo_hw_cape",
  cat: "아이템 발동",
  cond: "박쥐 백작 망토를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_vamp_cape"
   ],
   min: 70
  }
 },
 {
  code: "peak300_hw_hammer",
  cat: "아이템 발동",
  cond: "말하는 담금망치를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_smith_hammer"
   ],
   min: 300
  }
 },
 {
  code: "peak300_hw_cape",
  cat: "아이템 발동",
  cond: "박쥐 백작 망토를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_vamp_cape"
   ],
   min: 300
  }
 },
 {
  code: "peak300_halloween_smith_scarf",
  cat: "아이템 발동",
  cond: "장인의 두건을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_smith_scarf"
   ],
   min: 300
  }
 },
 {
  code: "peak300_kingdom_falcon_cane_sword",
  cat: "아이템 발동",
  cond: "매 머리 지팡이검을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_falcon_cane_sword"
   ],
   min: 300
  }
 },
 {
  code: "peak300_halloween_vamp_parasol",
  cat: "아이템 발동",
  cond: "레이스 박쥐 양산을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_vamp_parasol"
   ],
   min: 300
  }
 },
 {
  code: "peak300_halloween_vamp_tophat",
  cat: "아이템 발동",
  cond: "박쥐 미니 실크햇을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_vamp_tophat"
   ],
   min: 300
  }
 },
 {
  code: "peak300_chuseok_jade_hanbok",
  cat: "아이템 발동",
  cond: "금박 꽃단 한복을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_jade_hanbok"
   ],
   min: 300
  }
 },
 {
  code: "peak300_commander_feather_epaulets",
  cat: "아이템 발동",
  cond: "푸른 깃 견장을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "commander_feather_epaulets"
   ],
   min: 300
  }
 },
 {
  code: "peak300_swamp_antler_bow",
  cat: "아이템 발동",
  cond: "사슴뿔 활을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "swamp_antler_bow"
   ],
   min: 300
  }
 },
 {
  code: "peak300_chuseok_bok_pouch",
  cat: "아이템 발동",
  cond: "복주머니를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "chuseok_bok_pouch"
   ],
   min: 300
  }
 },
 {
  code: "peak300_marsh_bogwarden_chest",
  cat: "아이템 발동",
  cond: "늪빛 흉갑을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "marsh_bogwarden_chest"
   ],
   min: 300
  }
 },
 {
  code: "peak300_halloween_smith_apron",
  cat: "아이템 발동",
  cond: "장인의 앞치마를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "halloween_smith_apron"
   ],
   min: 300
  }
 },
 {
  code: "peak300_oni_slayer_odachi",
  cat: "아이템 발동",
  cond: "귀참의 대태도를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "oni_slayer_odachi"
   ],
   min: 300
  }
 },
 {
  code: "peak300_kingdom_goldknight_plate",
  cat: "아이템 발동",
  cond: "적금 갑주를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_goldknight_plate"
   ],
   min: 300
  }
 },
 {
  code: "peak300_marsh_frog_jar",
  cat: "아이템 발동",
  cond: "반딧불 충전기를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "marsh_frog_jar"
   ],
   min: 300
  }
 },
 {
  code: "peak300_marsh_frog_hood",
  cat: "아이템 발동",
  cond: "개구리 탈 망토를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "marsh_frog_hood"
   ],
   min: 300
  }
 },
 {
  code: "peak300_temple_frost_odachi",
  cat: "아이템 발동",
  cond: "눈꽃 대도를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "temple_frost_odachi"
   ],
   min: 300
  }
 },
 {
  code: "chron_10",
  cat: "점령전",
  cond: "점령전 연대기 본문에 이름이 10번 오름",
  diff: "어려움"
 },
 {
  code: "chron_head",
  cat: "점령전",
  cond: "점령전 연대기 제목에 이름이 오름",
  diff: "어려움"
 },
 {
  code: "chron_20",
  cat: "점령전",
  cond: "점령전 연대기 본문에 이름이 20번 오름",
  diff: "어려움"
 },
 {
  code: "cq_solo_take",
  cat: "점령전",
  cond: "점령전에서 길드에서 혼자 공격해 수비 5명 이상을 뚫고 점령",
  diff: "어려움"
 },
 {
  code: "cq_solo_hold",
  cat: "점령전",
  cond: "점령전에서 길드에서 혼자 수비해 공격 9명 이상을 막아 냄",
  diff: "어려움"
 },
 {
  code: "enh_needle",
  cat: "강화",
  cond: "성공률 0.5% 이하인 강화에서 성공",
  diff: "어려움"
 },
 {
  code: "enh_404",
  cat: "강화",
  cond: "강화 단계가 정확히 +404가 되거나, 메가 성공으로 +404를 건너뜀",
  diff: "어려움"
 },
 {
  code: "enh_midnight",
  cat: "강화",
  cond: "자정 정각(00:00:00, 1초 안)에 강화 결과 수령",
  diff: "중간"
 },
 {
  code: "solo_hw_apron",
  cat: "아이템 발동",
  cond: "장인의 앞치마를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_smith_apron"
   ],
   min: 70
  }
 },
 {
  code: "solo_hw_scarf",
  cat: "아이템 발동",
  cond: "장인의 두건을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_smith_scarf"
   ],
   min: 70
  }
 },
 {
  code: "solo_hw_tophat",
  cat: "아이템 발동",
  cond: "박쥐 미니 실크햇을 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "halloween_vamp_tophat"
   ],
   min: 70
  }
 },
 {
  code: "azure_sky_blade",
  cat: "아이템 발동",
  cond: "창천검을 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_ribbon_rapier"
   ],
   min: 100
  }
 },
 {
  code: "myriad_books",
  cat: "아이템 발동",
  cond: "금테 둥근 안경을 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "round_gold_glasses"
   ],
   min: 100
  }
 },
 {
  code: "cloud_stroll",
  cat: "아이템 발동",
  cond: "구름 갑옷을 +100 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "angel_cherub_armor"
   ],
   min: 100
  }
 },
 {
  code: "raid_all_50",
  cat: "레이드",
  cond: "레이드에서 남은 공격을 한 번에 쓰기 50회",
  diff: "중간"
 },
 {
  code: "exp_six_slots",
  cat: "파견",
  cond: "파견 슬롯 6칸 개방",
  diff: "어려움"
 },
 {
  code: "medal_collector_100",
  cat: "조합",
  cond: "칭호 100개 발견",
  diff: "어려움"
 },
 {
  code: "wbq_30",
  cat: "월드보스",
  cond: "그림자 거미 여왕 누적 도전 30회",
  diff: "중간"
 },
 {
  code: "sortie_three",
  cat: "월드보스",
  cond: "원정대 보스·그림자 거미 여왕·오두룡 카르나스 출전 아바타를 모두 다르게 지정",
  diff: "중간"
 },
 {
  code: "frog_lord",
  cat: "아이템 발동",
  cond: "개구리 탈 망토를 +200 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "marsh_frog_hood"
   ],
   min: 200
  }
 },
 {
  code: "set_xm_santa",
  cat: "아이템 발동",
  cond: "산타의 선물 자루 + 털깃 산타 드레스 + 산타 모자를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "christmas_s1_weapon",
    "christmas_s1_armor",
    "christmas_s1_acc"
   ],
   min: 30
  }
 },
 {
  code: "set_xm_nut",
  cat: "아이템 발동",
  cond: "호두 깨는 군도 + 금줄 장식 병정복 + 깃털 병정 군모를 +30 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "christmas_s2_weapon",
    "christmas_s2_armor",
    "christmas_s2_acc"
   ],
   min: 30
  }
 },
 {
  code: "set_xm_guard",
  cat: "아이템 발동",
  cond: "호두 깨는 군도 + 털깃 산타 드레스 + 산타 모자를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "christmas_s2_weapon",
    "christmas_s1_armor",
    "christmas_s1_acc"
   ],
   min: 50
  }
 },
 {
  code: "set_xm_snowpost",
  cat: "아이템 발동",
  cond: "산타의 선물 자루 + 설야 예복 + 설백 목도리를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "christmas_s1_weapon",
    "temple_breathwoven_vestment",
    "temple_fur_stole"
   ],
   min: 50
  }
 },
 {
  code: "set_xm_snowlady",
  cat: "아이템 발동",
  cond: "눈꽃 대도 + 털깃 산타 드레스 + 설화의 관을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "temple_frost_odachi",
    "christmas_s1_armor",
    "temple_snowflake_crown"
   ],
   min: 50
  }
 },
 {
  code: "set_xm_honor",
  cat: "아이템 발동",
  cond: "왕기의 창 + 금줄 장식 병정복 + 푸른 깃 견장을 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_banner_spear",
    "christmas_s2_armor",
    "commander_feather_epaulets"
   ],
   min: 50
  }
 },
 {
  code: "set_xm_ball",
  cat: "아이템 발동",
  cond: "무도회의 한 수 + 이름 없는 드레스 + 깃털 병정 군모를 +50 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "kingdom_masque_saber",
    "kingdom_masque_gown",
    "christmas_s2_acc"
   ],
   min: 50
  }
 },
 {
  code: "solo_xm_hat",
  cat: "아이템 발동",
  cond: "산타 모자를 +70 이상으로 장착",
  diff: "중간",
  req: {
   items: [
    "christmas_s1_acc"
   ],
   min: 70
  }
 },
 {
  code: "peak300_xm_sack",
  cat: "아이템 발동",
  cond: "산타의 선물 자루를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "christmas_s1_weapon"
   ],
   min: 300
  }
 },
 {
  code: "peak300_xm_hat",
  cat: "아이템 발동",
  cond: "산타 모자를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "christmas_s1_acc"
   ],
   min: 300
  }
 },
 {
  code: "peak300_kingdom_coronation_gauntlets",
  cat: "아이템 발동",
  cond: "맹세를 쥔 손을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "kingdom_coronation_gauntlets"
   ],
   min: 300
  }
 },
 {
  code: "peak300_angel_radiant_gown",
  cat: "아이템 발동",
  cond: "아침빛 예복을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "angel_radiant_gown"
   ],
   min: 300
  }
 },
 {
  code: "peak300_marsh_frog_blowgun",
  cat: "아이템 발동",
  cond: "퉤! 하는 대롱을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "marsh_frog_blowgun"
   ],
   min: 300
  }
 },
 {
  code: "peak300_pumpkin_witch_staff",
  cat: "아이템 발동",
  cond: "마녀의 등불을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "pumpkin_witch_staff"
   ],
   min: 300
  }
 },
 {
  code: "peak300_angel_duskwing_sword",
  cat: "아이템 발동",
  cond: "노을이 앉는 검을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "angel_duskwing_sword"
   ],
   min: 300
  }
 },
 {
  code: "peak300_astrologer_starmap_coat",
  cat: "아이템 발동",
  cond: "성좌의 망토를 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "astrologer_starmap_coat"
   ],
   min: 300
  }
 },
 {
  code: "peak300_volcano_dragonhorn_circlet",
  cat: "아이템 발동",
  cond: "화룡의 뿔관을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "volcano_dragonhorn_circlet"
   ],
   min: 300
  }
 },
 {
  code: "peak300_necromancer_skull_staff",
  cat: "아이템 발동",
  cond: "초혼의 해골장을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "necromancer_skull_staff"
   ],
   min: 300
  }
 },
 {
  code: "peak300_orc_grumble_tankard",
  cat: "아이템 발동",
  cond: "한 잔의 보람을 +300 이상으로 장착",
  diff: "어려움",
  req: {
   items: [
    "orc_grumble_tankard"
   ],
   min: 300
  }
 }
] as const;

export const TITLE_SECRET_BY_CODE: ReadonlyMap<string, TitleSecret> = new Map(TITLE_SECRETS.map((t) => [t.code, t]));
