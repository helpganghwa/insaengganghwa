/**
 * 칭호 공개 정의 — 클라이언트 번들에 실린다. ⚠ 획득 조건 절대 금지(TITLES.md §3.5).
 * 조건·난이도는 defs.server.ts에만. 생성: bun run scripts/gen-title-defs.ts (수동 수정 금지)
 */
export type TitleKind = 'permanent' | 'conditional' | 'tribute';

export type TitleStyle = {
  color?: string;
  /** 지역 혼합 세트 — 정적 그라데이션. */
  gradient?: string[];
  /** 특별 이펙트(fx-*) / 파티클(pt-*) — components/title-fx.css. */
  fx?: string;
  pt?: string;
  /** 파티클 개수(기본 4). */
  pc?: number;
  /** 글자 단위 렌더 — 문자별 애니메이션. */
  split?: boolean;
  /** 어려움·한정 공통 은은한 발광. */
  glow?: boolean;
  /** 집행관 — ExecutorTag 렌더 위임. */
  executor?: boolean;
  /** 두 색 라벨 — 앞부분(text)을 별도 색으로(지역 주인: 지역명=지역색, 뒤=color). */
  prefix?: { text: string; color: string };
  /** 부분 적용 — 이 조각들에만 fx, 나머지 글자는 plainColor 단색(길드 1위 불꽃: '의' 제외). */
  fxOnly?: string[];
  /** 조각별 fx(fxOnly와 같은 순서) — 단어마다 다른 색(역사의 주인공). 없으면 모든 조각이 style.fx. */
  fxOnlyFx?: string[];
  plainColor?: string;
  /** 두 겹 라벨 — 빛(달)이 지나는 자리만 이 글자(한자)로 바뀐다(한가위 달 칭호). */
  alt?: string;
  /** 글자 오른쪽 아이콘(.orb)만 — 한자 없이(한가위 꽃 칭호). */
  orb?: boolean;
};

export type TitleDef = { code: string; kind: TitleKind; label: string; hidden: boolean; cat: string; style: TitleStyle };

export const TITLE_DEFS: TitleDef[] = [
 {
  code: "rank_combat",
  kind: "conditional",
  label: "가장 높은 망치",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazegold",
   glow: true
  }
 },
 {
  code: "rank_max",
  kind: "conditional",
  label: "불의 정점",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blaze",
   fxOnly: [
    "불",
    "정점"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "rank_sum",
  kind: "conditional",
  label: "강철의 군주",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazesteel",
   fxOnly: [
    "강철",
    "군주"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "rank_raid",
  kind: "conditional",
  label: "토벌대장",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazecrimson",
   glow: true
  }
 },
 {
  code: "rank_melee",
  kind: "conditional",
  label: "투기장의 왕",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazeviolet",
   fxOnly: [
    "투기장",
    "왕"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "zone_executor",
  kind: "conditional",
  label: "{구역} 집행관",
  hidden: false,
  cat: "조건부",
  style: {
   executor: true
  }
 },
 {
  code: "melee_champion",
  kind: "conditional",
  label: "왕좌의 온기",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "goldglow",
   glow: true
  }
 },
 {
  code: "melee_shame",
  kind: "conditional",
  label: "와신상담",
  hidden: true,
  cat: "조건부",
  style: {
   color: "#cec6e0"
  }
 },
 {
  code: "raid_hero",
  kind: "conditional",
  label: "간밤의 영웅",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "rich_apex",
  kind: "conditional",
  label: "황금 왕좌",
  hidden: true,
  cat: "조건부",
  style: {
   fx: "goldglow",
   glow: true
  }
 },
 {
  code: "guild_top",
  kind: "conditional",
  label: "명가",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "noblesseflow",
   glow: true
  }
 },
 {
  code: "guild_flag",
  kind: "conditional",
  label: "수장",
  hidden: false,
  cat: "조건부",
  style: {
   color: "#cec6e0"
  }
 },
 {
  code: "guild_top_leader",
  kind: "conditional",
  label: "맹주",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "breathgold",
   glow: true
  }
 },
 {
  code: "guild_top_vice",
  kind: "conditional",
  label: "군사",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "breathgold",
   glow: true
  }
 },
 {
  code: "broke_now",
  kind: "conditional",
  label: "빈털터리",
  hidden: true,
  cat: "조건부",
  style: {
   color: "#cec6e0"
  }
 },
 {
  code: "star_holder",
  kind: "conditional",
  label: "별의 주인",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "veilflow"
  }
 },
 {
  code: "full_armed",
  kind: "conditional",
  label: "완전 무장",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "veilflow"
  }
 },
 {
  code: "lib_first",
  kind: "permanent",
  label: "사슬을 끊은 자",
  hidden: false,
  cat: "해방",
  style: {
   color: "#c9a2f0"
  }
 },
 {
  code: "lib_holder",
  kind: "conditional",
  label: "해방자",
  hidden: false,
  cat: "해방",
  style: {
   color: "#c9a2f0"
  }
 },
 {
  code: "lib_ten",
  kind: "conditional",
  label: "지배자",
  hidden: false,
  cat: "해방",
  style: {
   fx: "freedomglint"
  }
 },
 {
  code: "champ_5",
  kind: "conditional",
  label: "정복자",
  hidden: false,
  cat: "해방",
  style: {
   fx: "violetflow"
  }
 },
 {
  code: "enhance_100",
  kind: "permanent",
  label: "백 번째 불꽃",
  hidden: false,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "enhance_200",
  kind: "permanent",
  label: "별에 닿은 망치",
  hidden: false,
  cat: "강화",
  style: {
   fx: "starlight",
   pt: "stardust",
   glow: true
  }
 },
 {
  code: "win_streak",
  kind: "permanent",
  label: "승승장구",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "down_streak",
  kind: "permanent",
  label: "그런 날이 있다",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "down_10",
  kind: "permanent",
  label: "바닥 밑에 바닥",
  hidden: true,
  cat: "강화",
  style: {
   fx: "forgeshine"
  }
 },
 {
  code: "hold_streak",
  kind: "permanent",
  label: "요지부동",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "hold_20",
  kind: "permanent",
  label: "만년설",
  hidden: true,
  cat: "강화",
  style: {
   fx: "emberflow"
  }
 },
 {
  code: "phoenix",
  kind: "permanent",
  label: "오뚝이",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "double_joy",
  kind: "permanent",
  label: "겹경사",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "lucky_hammer",
  kind: "permanent",
  label: "행운의 망치",
  hidden: false,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "down_curse",
  kind: "permanent",
  label: "저주받은 손",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "enhance_10000",
  kind: "permanent",
  label: "무쇠팔",
  hidden: false,
  cat: "강화",
  style: {
   fx: "emboss",
   glow: true
  }
 },
 {
  code: "one_well",
  kind: "permanent",
  label: "한 우물",
  hidden: true,
  cat: "강화",
  style: {
   fx: "emberflow"
  }
 },
 {
  code: "five_min",
  kind: "permanent",
  label: "화로의 파수꾼",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "aging",
  kind: "permanent",
  label: "잊혀진 불씨",
  hidden: true,
  cat: "강화",
  style: {
   fx: "breath"
  }
 },
 {
  code: "balance_master",
  kind: "conditional",
  label: "삼위일체",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "owl",
  kind: "permanent",
  label: "올빼미",
  hidden: true,
  cat: "시간대",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "early_bird",
  kind: "permanent",
  label: "아침형 인간",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "weekend",
  kind: "permanent",
  label: "주말 출근",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "monday",
  kind: "permanent",
  label: "월요병",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "friday",
  kind: "permanent",
  label: "불타는 금요일",
  hidden: true,
  cat: "시간대",
  style: {
   fx: "nightstar"
  }
 },
 {
  code: "supply_binge",
  kind: "permanent",
  label: "수확의 날",
  hidden: false,
  cat: "보급",
  style: {
   color: "#b8a97a"
  }
 },
 {
  code: "supply_5000",
  kind: "permanent",
  label: "보급왕",
  hidden: false,
  cat: "보급",
  style: {
   fx: "honeyflow"
  }
 },
 {
  code: "supply_10000",
  kind: "permanent",
  label: "만물상",
  hidden: false,
  cat: "보급",
  style: {
   fx: "honeyflow"
  }
 },
 {
  code: "same_pull",
  kind: "permanent",
  label: "데자뷔",
  hidden: true,
  cat: "보급",
  style: {
   color: "#b9b198"
  }
 },
 {
  code: "transcend_300",
  kind: "permanent",
  label: "경계 너머",
  hidden: false,
  cat: "초월",
  style: {
   color: "#b39ddb"
  }
 },
 {
  code: "transcend_1000",
  kind: "permanent",
  label: "초월자",
  hidden: false,
  cat: "초월",
  style: {
   fx: "stardrift"
  }
 },
 {
  code: "transcend_deep",
  kind: "permanent",
  label: "별을 넘는 자",
  hidden: false,
  cat: "초월",
  style: {
   fx: "violetglow",
   pt: "vstar",
   glow: true
  }
 },
 {
  code: "star_rain",
  kind: "permanent",
  label: "쏟아지는 별",
  hidden: true,
  cat: "초월",
  style: {
   fx: "astralflow"
  }
 },
 {
  code: "codex_120",
  kind: "permanent",
  label: "마지막 페이지",
  hidden: false,
  cat: "도감",
  style: {
   fx: "goldleaf",
   glow: true
  }
 },
 {
  code: "raid_strike",
  kind: "permanent",
  label: "산을 가른 일격",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "crimsonflow"
  }
 },
 {
  code: "raid_365",
  kind: "permanent",
  label: "끝없는 원정",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "warbanner"
  }
 },
 {
  code: "raid_volcano",
  kind: "permanent",
  label: "불을 삼킨 자",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "emberflow",
   pt: "ember",
   glow: true
  }
 },
 {
  code: "raid_temple",
  kind: "permanent",
  label: "서리 사냥꾼",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "iceflow",
   pt: "snow",
   glow: true
  }
 },
 {
  code: "raid_swamp",
  kind: "permanent",
  label: "늪의 공포",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "slimeflow",
   pt: "slime",
   glow: true
  }
 },
 {
  code: "raid_orc",
  kind: "permanent",
  label: "부락의 악몽",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "duststatic",
   pt: "drum",
   glow: true
  }
 },
 {
  code: "raid_fallen",
  kind: "permanent",
  label: "날개 사냥꾼",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "ashstatic",
   pt: "feather",
   glow: true
  }
 },
 {
  code: "raid_kingdom",
  kind: "permanent",
  label: "왕국의 방패",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "goldglow",
   pt: "stardust",
   glow: true
  }
 },
 {
  code: "melee_first_win",
  kind: "permanent",
  label: "투신",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "duelflow"
  }
 },
 {
  code: "melee_30_win",
  kind: "permanent",
  label: "패왕",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "crimsonflow",
   glow: true
  }
 },
 {
  code: "melee_100_win",
  kind: "permanent",
  label: "무신",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "mushin",
   glow: true
  }
 },
 {
  code: "melee_3streak",
  kind: "permanent",
  label: "왕조",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "goldglow",
   glow: true
  }
 },
 {
  code: "melee_top10",
  kind: "permanent",
  label: "백전노장",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "duelflow"
  }
 },
 {
  code: "melee_podium",
  kind: "permanent",
  label: "정상권",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "bloodpulse"
  }
 },
 {
  code: "melee_30",
  kind: "permanent",
  label: "역전의 용사",
  hidden: false,
  cat: "대난투",
  style: {
   color: "#e08c9c"
  }
 },
 {
  code: "melee_comet",
  kind: "permanent",
  label: "혜성",
  hidden: true,
  cat: "대난투",
  style: {
   color: "#e08c9c"
  }
 },
 {
  code: "melee_last",
  kind: "permanent",
  label: "꼴찌의 품격",
  hidden: true,
  cat: "대난투",
  style: {
   color: "#dab1b9"
  }
 },
 {
  code: "kong_line",
  kind: "permanent",
  label: "2인자",
  hidden: true,
  cat: "대난투",
  style: {
   color: "#e08c9c"
  }
 },
 {
  code: "tax_collector",
  kind: "permanent",
  label: "징수관",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#c2b280"
  }
 },
 {
  code: "siege_30",
  kind: "permanent",
  label: "공성의 선봉",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#c2b280"
  }
 },
 {
  code: "wall",
  kind: "permanent",
  label: "성벽",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#c2b280"
  }
 },
 {
  code: "tour_lord",
  kind: "permanent",
  label: "순회 영주",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "verdigris"
  }
 },
 {
  code: "guild_founder",
  kind: "permanent",
  label: "첫 깃발",
  hidden: false,
  cat: "길드",
  style: {
   color: "#d5c1a0"
  }
 },
 {
  code: "guild_donate",
  kind: "permanent",
  label: "아낌없는 손",
  hidden: false,
  cat: "길드",
  style: {
   color: "#e0b877"
  }
 },
 {
  code: "no_guild_30",
  kind: "conditional",
  label: "무소속",
  hidden: true,
  cat: "길드",
  style: {
   fx: "breath"
  }
 },
 {
  code: "friends_30",
  kind: "permanent",
  label: "마당발",
  hidden: false,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "invite_1",
  kind: "permanent",
  label: "두 번째 발자국",
  hidden: false,
  cat: "소셜",
  style: {
   fx: "pearl"
  }
 },
 {
  code: "invite_5",
  kind: "permanent",
  label: "길잡이",
  hidden: false,
  cat: "소셜",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "invite_20",
  kind: "permanent",
  label: "모병관",
  hidden: false,
  cat: "소셜",
  style: {
   fx: "crimsonflow",
   glow: true
  }
 },
 {
  code: "invite_50",
  kind: "permanent",
  label: "길이 된 사람",
  hidden: false,
  cat: "소셜",
  style: {
   fx: "imperial",
   glow: true
  }
 },
 {
  code: "school_founder",
  kind: "permanent",
  label: "학파의 시조",
  hidden: true,
  cat: "소셜",
  style: {
   fx: "inkwash",
   glow: true
  }
 },
 {
  code: "sprout_scout",
  kind: "permanent",
  label: "떡잎 감별사",
  hidden: true,
  cat: "소셜",
  style: {
   fx: "verdantflow",
   pt: "spark",
   glow: true
  }
 },
 {
  code: "chat_1000",
  kind: "permanent",
  label: "수다쟁이",
  hidden: true,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "mention_100",
  kind: "permanent",
  label: "대륙의 스타",
  hidden: true,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "checkin_30",
  kind: "permanent",
  label: "개근상",
  hidden: false,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "checkin_365",
  kind: "permanent",
  label: "사계절의 망치",
  hidden: true,
  cat: "일상",
  style: {
   fx: "mistdrift"
  }
 },
 {
  code: "mail_1000",
  kind: "permanent",
  label: "우편함 지기",
  hidden: false,
  cat: "일상",
  style: {
   fx: "driftfall"
  }
 },
 {
  code: "resident_10",
  kind: "permanent",
  label: "지박령",
  hidden: true,
  cat: "일상",
  style: {
   color: "#b9b9bd"
  }
 },
 {
  code: "mover_30",
  kind: "permanent",
  label: "역마살",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "time_gold",
  kind: "permanent",
  label: "시간은 금",
  hidden: true,
  cat: "재화",
  style: {
   color: "#cdb04e"
  }
 },
 {
  code: "lucky_777",
  kind: "permanent",
  label: "럭키 세븐",
  hidden: true,
  cat: "재화",
  style: {
   fx: "goldsoft"
  }
 },
 {
  code: "power_77777",
  kind: "permanent",
  label: "칠칠한 대장장이",
  hidden: true,
  cat: "재화",
  style: {
   fx: "gildedflow"
  }
 },
 {
  code: "dragon_hoard",
  kind: "permanent",
  label: "자린고비",
  hidden: true,
  cat: "재화",
  style: {
   fx: "goldglow"
  }
 },
 {
  code: "pay_first",
  kind: "permanent",
  label: "첫 후원",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron1"
  }
 },
 {
  code: "pay_5",
  kind: "permanent",
  label: "기사 후원자",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron2"
  }
 },
 {
  code: "pay_20",
  kind: "permanent",
  label: "영주 후원자",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron3",
   pt: "pstar",
   pc: 1
  }
 },
 {
  code: "pay_50",
  kind: "permanent",
  label: "왕실 후원자",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron4",
   pt: "pstar",
   pc: 2,
   glow: true
  }
 },
 {
  code: "pay_200",
  kind: "permanent",
  label: "왕국의 기둥",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron5",
   pt: "pstar",
   pc: 3,
   glow: true
  }
 },
 {
  code: "pay_500",
  kind: "permanent",
  label: "화로의 수호자",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron6",
   pt: "pstar",
   pc: 4,
   split: true,
   glow: true
  }
 },
 {
  code: "pay_1000",
  kind: "permanent",
  label: "영원의 불꽃",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron7",
   pt: "pember",
   pc: 6,
   split: true,
   glow: true
  }
 },
 {
  code: "pay_2000",
  kind: "permanent",
  label: "불멸의 화로",
  hidden: false,
  cat: "후원",
  style: {
   fx: "patron8b",
   pt: "eB",
   pc: 6,
   glow: true
  }
 },
 {
  code: "two_mirrors",
  kind: "permanent",
  label: "두 개의 거울",
  hidden: true,
  cat: "아바타",
  style: {
   color: "#d9bed1"
  }
 },
 {
  code: "same_face_30",
  kind: "permanent",
  label: "한결같은 얼굴",
  hidden: true,
  cat: "아바타",
  style: {
   color: "#d8a0c8"
  }
 },
 {
  code: "same_combo",
  kind: "permanent",
  label: "필연",
  hidden: true,
  cat: "아바타",
  style: {
   color: "#d8a0c8"
  }
 },
 {
  code: "avatar_50",
  kind: "permanent",
  label: "왕실 의상실",
  hidden: false,
  cat: "아바타",
  style: {
   fx: "roseflow"
  }
 },
 {
  code: "avatar_1000",
  kind: "permanent",
  label: "천의 얼굴",
  hidden: true,
  cat: "아바타",
  style: {
   fx: "pearl",
   glow: true
  }
 },
 {
  code: "avatar_slot_300",
  kind: "permanent",
  label: "환영술사",
  hidden: false,
  cat: "아바타",
  style: {
   fx: "mirage",
   glow: true
  }
 },
 {
  code: "full_course",
  kind: "permanent",
  label: "알찬 하루",
  hidden: true,
  cat: "조합",
  style: {
   color: "#a2c8c4"
  }
 },
 {
  code: "pentagon",
  kind: "permanent",
  label: "칠관왕",
  hidden: true,
  cat: "조합",
  style: {
   fx: "pentaflow",
   glow: true
  }
 },
 {
  code: "apex_shoot",
  kind: "permanent",
  label: "전성기의 초상",
  hidden: true,
  cat: "조합",
  style: {
   fx: "tideflow"
  }
 },
 {
  code: "kintsugi_master",
  kind: "permanent",
  label: "흑금의 주인",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "starfield_master",
  kind: "permanent",
  label: "별자리를 쥔 손",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "nightstar",
   pt: "stardust",
   glow: true
  }
 },
 {
  code: "frog_prince",
  kind: "permanent",
  label: "개구리 왕자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "true_witch",
  kind: "permanent",
  label: "진짜 마녀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "winter_itself",
  kind: "permanent",
  label: "겨울의 화신",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "dawn_knight",
  kind: "permanent",
  label: "여명의 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "dragon_heir",
  kind: "permanent",
  label: "용의 후예",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "crown_touch",
  kind: "permanent",
  label: "화룡점정",
  hidden: true,
  cat: "강화",
  style: {
   fx: "emberflow"
  }
 },
 {
  code: "lightning",
  kind: "permanent",
  label: "번갯불",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "pure_way",
  kind: "permanent",
  label: "정공법",
  hidden: false,
  cat: "강화",
  style: {
   fx: "forgeshine"
  }
 },
 {
  code: "enhance_1000",
  kind: "permanent",
  label: "천리길",
  hidden: false,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "beginner_mind",
  kind: "permanent",
  label: "초심",
  hidden: true,
  cat: "강화",
  style: {
   fx: "emberflow"
  }
 },
 {
  code: "blitz",
  kind: "permanent",
  label: "속전속결",
  hidden: true,
  cat: "강화",
  style: {
   fx: "forgeshine"
  }
 },
 {
  code: "fire_play",
  kind: "permanent",
  label: "불장난",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "curse_of_9",
  kind: "permanent",
  label: "9의 저주",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "eclipse",
  kind: "permanent",
  label: "별의 끝",
  hidden: false,
  cat: "초월",
  style: {
   fx: "starlight"
  }
 },
 {
  code: "galaxy",
  kind: "permanent",
  label: "은하수",
  hidden: false,
  cat: "초월",
  style: {
   fx: "milkyway",
   glow: true
  }
 },
 {
  code: "vanguard",
  kind: "permanent",
  label: "선봉장",
  hidden: true,
  cat: "레이드",
  style: {
   color: "#d88c8c"
  }
 },
 {
  code: "continent_sweep",
  kind: "permanent",
  label: "대륙 토벌",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "crimsonflow"
  }
 },
 {
  code: "iron_man",
  kind: "permanent",
  label: "철인",
  hidden: false,
  cat: "대난투",
  style: {
   fx: "emboss",
   glow: true
  }
 },
 {
  code: "sprint",
  kind: "permanent",
  label: "질주",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "duelflow"
  }
 },
 {
  code: "ram",
  kind: "permanent",
  label: "공성추",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#c2b280"
  }
 },
 {
  code: "iron_wall",
  kind: "permanent",
  label: "철옹성",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "bronzeshine"
  }
 },
 {
  code: "witness",
  kind: "permanent",
  label: "터줏대감",
  hidden: false,
  cat: "길드",
  style: {
   color: "#e0b877"
  }
 },
 {
  code: "homecoming",
  kind: "permanent",
  label: "귀향",
  hidden: true,
  cat: "길드",
  style: {
   color: "#d5c1a0"
  }
 },
 {
  code: "pillar",
  kind: "permanent",
  label: "대들보",
  hidden: false,
  cat: "길드",
  style: {
   fx: "royalflow"
  }
 },
 {
  code: "surpassed",
  kind: "permanent",
  label: "청출어람",
  hidden: true,
  cat: "소셜",
  style: {
   fx: "jade",
   glow: true
  }
 },
 {
  code: "welcome_crowd",
  kind: "permanent",
  label: "후견인",
  hidden: true,
  cat: "소셜",
  style: {
   fx: "candle",
   glow: true
  }
 },
 {
  code: "night_talk",
  kind: "permanent",
  label: "밤의 수다",
  hidden: true,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "comeback",
  kind: "permanent",
  label: "휴가 복귀",
  hidden: true,
  cat: "일상",
  style: {
   color: "#b9b9bd"
  }
 },
 {
  code: "time_capsule",
  kind: "permanent",
  label: "연륜",
  hidden: false,
  cat: "일상",
  style: {
   fx: "mistdrift"
  }
 },
 {
  code: "bottomless",
  kind: "permanent",
  label: "큰손",
  hidden: true,
  cat: "재화",
  style: {
   color: "#cdb04e"
  }
 },
 {
  code: "billionaire",
  kind: "permanent",
  label: "백만장자",
  hidden: false,
  cat: "재화",
  style: {
   fx: "gildedflow"
  }
 },
 {
  code: "rebirth",
  kind: "permanent",
  label: "환골탈태",
  hidden: true,
  cat: "아바타",
  style: {
   fx: "blushbreath"
  }
 },
 {
  code: "one_suit",
  kind: "permanent",
  label: "단벌 신사",
  hidden: true,
  cat: "아바타",
  style: {
   fx: "roseflow"
  }
 },
 {
  code: "disguise",
  kind: "permanent",
  label: "변장술사",
  hidden: false,
  cat: "아바타",
  style: {
   fx: "blushbreath"
  }
 },
 {
  code: "model_student",
  kind: "permanent",
  label: "모범생",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d8b865"
  }
 },
 {
  code: "night_noble",
  kind: "permanent",
  label: "밤의 귀족",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "valkyrie",
  kind: "permanent",
  label: "발키리",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "grim_envoy",
  kind: "permanent",
  label: "명부의 사자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#c084fc"
   ]
  }
 },
 {
  code: "archangel",
  kind: "permanent",
  label: "대천사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "aurora"
  }
 },
 {
  code: "outlaw",
  kind: "permanent",
  label: "무법자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "armory_lord",
  kind: "conditional",
  label: "병기고의 주인",
  hidden: false,
  cat: "해방",
  style: {
   fx: "chrome",
   glow: true
  }
 },
 {
  code: "throne_shadow",
  kind: "conditional",
  label: "왕좌의 그림자",
  hidden: true,
  cat: "랭킹 1위",
  style: {
   fx: "silverglow",
   glow: true
  }
 },
 {
  code: "sword_and_pen",
  kind: "permanent",
  label: "문무겸비",
  hidden: false,
  cat: "조합",
  style: {
   fx: "tidewave"
  }
 },
 {
  code: "enhance_150",
  kind: "permanent",
  label: "성층권",
  hidden: false,
  cat: "강화",
  style: {
   fx: "cinderflow"
  }
 },
 {
  code: "morning_ration",
  kind: "permanent",
  label: "아침 배급",
  hidden: true,
  cat: "보급",
  style: {
   color: "#b8a97a"
  }
 },
 {
  code: "three_meals",
  kind: "permanent",
  label: "삼시세끼",
  hidden: true,
  cat: "보급",
  style: {
   fx: "honeydrip"
  }
 },
 {
  code: "assault_100",
  kind: "permanent",
  label: "돌격대장",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "bronzeshine"
  }
 },
 {
  code: "guardian_100",
  kind: "permanent",
  label: "수호신",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "verdigris"
  }
 },
 {
  code: "raid_100days",
  kind: "permanent",
  label: "백일 원정",
  hidden: true,
  cat: "레이드",
  style: {
   fx: "crimsonflow"
  }
 },
 {
  code: "winter_blade",
  kind: "permanent",
  label: "겨울 검객",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "iceflow",
   pt: "snow",
   glow: true
  }
 },
 {
  code: "volcano_heart",
  kind: "permanent",
  label: "화산의 심장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "emberflow",
   pt: "ember",
   glow: true
  }
 },
 {
  code: "lotus_warrior",
  kind: "permanent",
  label: "연꽃 무사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "star_mage",
  kind: "permanent",
  label: "별의 마술사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "thunder_emperor",
  kind: "permanent",
  label: "뇌제",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "sparkstatic",
   pt: "spark",
   glow: true
  }
 },
 {
  code: "one_shot",
  kind: "permanent",
  label: "단 한 발",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "blue_sky",
  kind: "permanent",
  label: "창천",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d8b865"
  }
 },
 {
  code: "phoenix_archer",
  kind: "permanent",
  label: "불사조",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "shaman",
  kind: "permanent",
  label: "주술사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "angler",
  kind: "permanent",
  label: "강태공",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#4cb974"
  }
 },
 {
  code: "paladin",
  kind: "permanent",
  label: "성기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "astrologer",
  kind: "permanent",
  label: "점성술사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "masquerade",
  kind: "permanent",
  label: "가면무도회",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "headmaster",
  kind: "permanent",
  label: "학장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d8b865"
  }
 },
 {
  code: "coronation",
  kind: "permanent",
  label: "대관식",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "perpetual",
  kind: "permanent",
  label: "꺼지지 않는 불",
  hidden: false,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "new_record",
  kind: "permanent",
  label: "신기록",
  hidden: true,
  cat: "강화",
  style: {
   fx: "flame"
  }
 },
 {
  code: "cliff_edge",
  kind: "permanent",
  label: "절벽 끝에서",
  hidden: true,
  cat: "강화",
  style: {
   fx: "flame"
  }
 },
 {
  code: "flawless_100",
  kind: "permanent",
  label: "백발백중",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "midnight_snack",
  kind: "permanent",
  label: "야식",
  hidden: true,
  cat: "보급",
  style: {
   color: "#b8a97a"
  }
 },
 {
  code: "meteor_shower",
  kind: "permanent",
  label: "유성우",
  hidden: true,
  cat: "초월",
  style: {
   color: "#b39ddb"
  }
 },
 {
  code: "month_war",
  kind: "permanent",
  label: "불굴",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "bloodpulse"
  }
 },
 {
  code: "fire_support",
  kind: "permanent",
  label: "지원 사격",
  hidden: true,
  cat: "레이드",
  style: {
   color: "#d88c8c"
  }
 },
 {
  code: "initiation",
  kind: "permanent",
  label: "신고식",
  hidden: false,
  cat: "아바타",
  style: {
   color: "#d9bed1"
  }
 },
 {
  code: "dust_to_mountain",
  kind: "permanent",
  label: "티끌 모아 태산",
  hidden: false,
  cat: "재화",
  style: {
   fx: "coinshine"
  }
 },
 {
  code: "old_friend",
  kind: "permanent",
  label: "죽마고우",
  hidden: true,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "streak_king",
  kind: "conditional",
  label: "개근왕",
  hidden: false,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "frog_sniper",
  kind: "permanent",
  label: "개구리 저격수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "gentleman",
  kind: "permanent",
  label: "신사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "cupid",
  kind: "permanent",
  label: "큐피드",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "hunter",
  kind: "permanent",
  label: "사냥꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "twin_saber",
  kind: "permanent",
  label: "쌍검객",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "standard_bearer",
  kind: "permanent",
  label: "기수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "ash_reaper",
  kind: "permanent",
  label: "재의 수확자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "dusk",
  kind: "permanent",
  label: "황혼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "duskfade"
  }
 },
 {
  code: "sky_knight",
  kind: "permanent",
  label: "창공의 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "dragon_slayer",
  kind: "permanent",
  label: "용살자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "shadow",
  kind: "permanent",
  label: "그림자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "forge_heart",
  kind: "permanent",
  label: "화심",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "grim_reaper",
  kind: "permanent",
  label: "사신",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "necromancer",
  kind: "permanent",
  label: "강령술사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "morning_blade",
  kind: "permanent",
  label: "아침의 검",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "twin_wings",
  kind: "permanent",
  label: "쌍익",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "yinyang",
   glow: true
  }
 },
 {
  code: "wanderer",
  kind: "permanent",
  label: "유랑자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "little_angel",
  kind: "permanent",
  label: "꼬마 천사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "lily_spirit",
  kind: "permanent",
  label: "수련의 정령",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "fire_dancer",
  kind: "permanent",
  label: "불의 무희",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "beast_king",
  kind: "permanent",
  label: "야수의 왕",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "royal_guard",
  kind: "permanent",
  label: "근위대장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "rising_star",
  kind: "conditional",
  label: "신흥 강자",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "lunarflow"
  }
 },
 {
  code: "big_family",
  kind: "conditional",
  label: "대가족",
  hidden: false,
  cat: "조건부",
  style: {
   color: "#b9a7e0"
  }
 },
 {
  code: "top_patron",
  kind: "conditional",
  label: "재상",
  hidden: true,
  cat: "조건부",
  style: {
   fx: "imperial",
   glow: true
  }
 },
 {
  code: "doremi",
  kind: "permanent",
  label: "도레미",
  hidden: true,
  cat: "재화",
  style: {
   color: "#cdb04e"
  }
 },
 {
  code: "army_100k",
  kind: "permanent",
  label: "만부부당",
  hidden: false,
  cat: "재화",
  style: {
   fx: "coinshine"
  }
 },
 {
  code: "seven_falls",
  kind: "permanent",
  label: "칠전팔기",
  hidden: true,
  cat: "강화",
  style: {
   fx: "flame"
  }
 },
 {
  code: "reincarnation",
  kind: "permanent",
  label: "환생",
  hidden: true,
  cat: "강화",
  style: {
   fx: "cinderflow"
  }
 },
 {
  code: "insomnia",
  kind: "permanent",
  label: "불면증",
  hidden: true,
  cat: "시간대",
  style: {
   fx: "neon",
   glow: true
  }
 },
 {
  code: "night_watch",
  kind: "permanent",
  label: "야간 경비",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "weekend_raid",
  kind: "permanent",
  label: "주말 원정대",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "king_return",
  kind: "permanent",
  label: "왕의 귀환",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "duelflow"
  }
 },
 {
  code: "big_eater",
  kind: "permanent",
  label: "우편 홍수",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "triathlon",
  kind: "permanent",
  label: "철인 3종",
  hidden: true,
  cat: "조합",
  style: {
   color: "#80cbc4"
  }
 },
 {
  code: "seraph",
  kind: "permanent",
  label: "세라핌",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "black_knight",
  kind: "permanent",
  label: "흑기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "field_marshal",
  kind: "permanent",
  label: "대원수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "snow_priest",
  kind: "permanent",
  label: "설야의 사제",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "firebird",
  kind: "permanent",
  label: "불새",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "forest_keeper",
  kind: "permanent",
  label: "숲지기",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "star_reader",
  kind: "permanent",
  label: "별을 읽는 자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "penitent",
  kind: "permanent",
  label: "속죄자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "bog_warden",
  kind: "permanent",
  label: "늪의 파수꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "ascetic",
  kind: "permanent",
  label: "수행자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "lion_knight",
  kind: "permanent",
  label: "사자 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "herald",
  kind: "permanent",
  label: "전령",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "bog_witch",
  kind: "permanent",
  label: "늪마녀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "self_saint",
  kind: "permanent",
  label: "자칭 성자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "lava_dancer",
  kind: "permanent",
  label: "화염 무도",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "vampire",
  kind: "permanent",
  label: "흡혈귀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "lantern_keeper",
  kind: "permanent",
  label: "등불지기",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "herbalist",
  kind: "permanent",
  label: "약초꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#4cb974"
  }
 },
 {
  code: "little_devil",
  kind: "permanent",
  label: "꼬마 악마",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "drunkard",
  kind: "permanent",
  label: "가득 찬 잔",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d48c59"
  }
 },
 {
  code: "feather_style",
  kind: "permanent",
  label: "깃털 단장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "one_eye",
  kind: "permanent",
  label: "외눈 검객",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "trumpeter",
  kind: "permanent",
  label: "나팔수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "drummer",
  kind: "permanent",
  label: "북재비",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "court_dancer",
  kind: "permanent",
  label: "궁중 무희",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "tribal_banner",
  kind: "permanent",
  label: "부족의 기수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "mechanic",
  kind: "permanent",
  label: "정비공",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "ice_heart",
  kind: "permanent",
  label: "얼음 심장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "iron_fist",
  kind: "permanent",
  label: "강철 주먹",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "lion_heart",
  kind: "permanent",
  label: "사자의 심장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "fur_collar",
  kind: "permanent",
  label: "설백",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "incense_keeper",
  kind: "permanent",
  label: "향지기",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "dragon_face",
  kind: "permanent",
  label: "용의 얼굴",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "snow_monk",
  kind: "permanent",
  label: "설산 수도승",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "fallen_priest",
  kind: "permanent",
  label: "타락 사제",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "volcano_smith",
  kind: "permanent",
  label: "화산 대장장이",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "thunder_general",
  kind: "permanent",
  label: "뇌운의 장군",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "sparkstatic",
   pt: "spark",
   glow: true
  }
 },
 {
  code: "night_visitor",
  kind: "permanent",
  label: "밤손님",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "honor_student",
  kind: "permanent",
  label: "우등생",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d8b865"
  }
 },
 {
  code: "fluffy_cloud",
  kind: "permanent",
  label: "뭉게구름",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#cfb3eb"
  }
 },
 {
  code: "frog_person",
  kind: "permanent",
  label: "개구리 인간",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#4cb974"
  }
 },
 {
  code: "peddler",
  kind: "permanent",
  label: "보부상",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "flower_crown",
  kind: "permanent",
  label: "화관",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#4cb974"
  }
 },
 {
  code: "pointy_hat",
  kind: "permanent",
  label: "뾰족 모자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "bookworm",
  kind: "permanent",
  label: "책벌레",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ced4f2"
  }
 },
 {
  code: "firefly",
  kind: "permanent",
  label: "반딧불",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#4cb974"
  }
 },
 {
  code: "azure_knight",
  kind: "permanent",
  label: "쪽빛 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "pumpkin_glow",
  kind: "permanent",
  label: "호박등",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "old_professor",
  kind: "permanent",
  label: "노교수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "silence",
  kind: "permanent",
  label: "침묵",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "lily_pad",
  kind: "permanent",
  label: "수련잎",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "ball_night",
  kind: "permanent",
  label: "무도회의 밤",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "silk"
  }
 },
 {
  code: "white_feather",
  kind: "permanent",
  label: "하얀 깃",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "hourglass",
  kind: "permanent",
  label: "모래시계",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "ancestor",
  kind: "permanent",
  label: "조상님",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "star_gazer",
  kind: "permanent",
  label: "별점",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "nomad_fox",
  kind: "permanent",
  label: "사막 여우",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "red_night",
  kind: "permanent",
  label: "붉은 밤",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "raven",
  kind: "permanent",
  label: "갈까마귀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "starlight_cloak",
  kind: "permanent",
  label: "별빛 망토",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "snow_flower",
  kind: "permanent",
  label: "설화",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "frostedge"
  }
 },
 {
  code: "fire_dragon",
  kind: "permanent",
  label: "화룡",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "obsidian",
  kind: "permanent",
  label: "흑요",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "radiance",
  kind: "permanent",
  label: "광휘",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "ember_silk",
  kind: "permanent",
  label: "화문",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "battle_wings",
  kind: "permanent",
  label: "전장의 날개",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "holy_light",
  kind: "permanent",
  label: "성광",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "black_dragon",
  kind: "permanent",
  label: "흑룡",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "archangel_chief",
  kind: "permanent",
  label: "천사장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "aurora"
  }
 },
 {
  code: "forest_hermit",
  kind: "permanent",
  label: "숲의 은둔자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#22c55e",
    "#f97316"
   ]
  }
 },
 {
  code: "carefree",
  kind: "permanent",
  label: "천하태평",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "fast_courier",
  kind: "permanent",
  label: "신속 배달",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "all_in",
  kind: "permanent",
  label: "올인",
  hidden: true,
  cat: "재화",
  style: {
   fx: "goldglow"
  }
 },
 {
  code: "completionist",
  kind: "permanent",
  label: "완주",
  hidden: false,
  cat: "조합",
  style: {
   color: "#80cbc4"
  }
 },
 {
  code: "evening_life",
  kind: "permanent",
  label: "황금 시간대",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "commuter",
  kind: "permanent",
  label: "출퇴근",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "day_100_party",
  kind: "permanent",
  label: "백일잔치",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "sprout_keeper",
  kind: "permanent",
  label: "새싹 지킴이",
  hidden: true,
  cat: "소셜",
  style: {
   color: "#7fb8e0"
  }
 },
 {
  code: "open_king",
  kind: "conditional",
  label: "개봉왕",
  hidden: true,
  cat: "조건부",
  style: {
   color: "#b9a7e0"
  }
 },
 {
  code: "march_live",
  kind: "conditional",
  label: "진군",
  hidden: false,
  cat: "조건부",
  style: {
   color: "#b9a7e0"
  }
 },
 {
  code: "smooth_sail",
  kind: "conditional",
  label: "순풍",
  hidden: true,
  cat: "조건부",
  style: {
   color: "#b9a7e0"
  }
 },
 {
  code: "alley_boss",
  kind: "permanent",
  label: "골목대장",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "red_ball",
  kind: "permanent",
  label: "붉은 무도회",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "silk"
  }
 },
 {
  code: "gunslinger",
  kind: "permanent",
  label: "황야의 총잡이",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "phantom_thief",
  kind: "permanent",
  label: "괴도",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "star_navigator",
  kind: "permanent",
  label: "별의 항해사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "nightstar",
   pt: "stardust",
   glow: true
  }
 },
 {
  code: "forest_witch",
  kind: "permanent",
  label: "숲의 마녀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "lava_lord",
  kind: "permanent",
  label: "용암 군주",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "emberflow",
   pt: "ember",
   glow: true
  }
 },
 {
  code: "gardener",
  kind: "permanent",
  label: "정원사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "kings_blade",
  kind: "permanent",
  label: "왕의 검",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "marksman",
  kind: "permanent",
  label: "명포수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "elite_few",
  kind: "conditional",
  label: "소수정예",
  hidden: false,
  cat: "조건부",
  style: {
   fx: "lunarflow"
  }
 },
 {
  code: "david",
  kind: "permanent",
  label: "다윗",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "bloodpulse"
  }
 },
 {
  code: "all_nighter",
  kind: "permanent",
  label: "밤샘 작업",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "flawless_all",
  kind: "permanent",
  label: "대업",
  hidden: false,
  cat: "조합",
  style: {
   fx: "staticgold",
   glow: true
  }
 },
 {
  code: "longevity",
  kind: "permanent",
  label: "살아있는 역사",
  hidden: true,
  cat: "일상",
  style: {
   fx: "linenflow"
  }
 },
 {
  code: "paper_thin",
  kind: "permanent",
  label: "종이 한 장",
  hidden: true,
  cat: "대난투",
  style: {
   color: "#e08c9c"
  }
 },
 {
  code: "card_shark",
  kind: "permanent",
  label: "신들린 손",
  hidden: true,
  cat: "강화",
  style: {
   fx: "cinderflow"
  }
 },
 {
  code: "dawn_prayer",
  kind: "permanent",
  label: "새벽 기도",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "phoenix_set",
  kind: "permanent",
  label: "봉황",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "abyss_lord",
  kind: "permanent",
  label: "심연의 군주",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "abyssglow",
   pt: "abyss",
   glow: true
  }
 },
 {
  code: "silver_knight",
  kind: "permanent",
  label: "백은 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "marsh_patrol",
  kind: "permanent",
  label: "습지 순찰대",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "light_maiden",
  kind: "permanent",
  label: "빛의 무녀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "aurora"
  }
 },
 {
  code: "warpath",
  kind: "permanent",
  label: "패도",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "bloodpulse",
   pt: "ember",
   glow: true
  }
 },
 {
  code: "festival_night",
  kind: "permanent",
  label: "축제의 밤",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "night_walk",
  kind: "permanent",
  label: "야행",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "obsidian"
  }
 },
 {
  code: "glacier_knight",
  kind: "permanent",
  label: "빙하 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "iceflow",
   pt: "snow",
   glow: true
  }
 },
 {
  code: "steppe_wind",
  kind: "permanent",
  label: "초원의 바람",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "court_mage",
  kind: "permanent",
  label: "궁정 마법사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "ash_judge",
  kind: "permanent",
  label: "재의 심판자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "treasure_hunt",
  kind: "permanent",
  label: "보물찾기",
  hidden: true,
  cat: "조합",
  style: {
   fx: "tideflow"
  }
 },
 {
  code: "medal_collector",
  kind: "permanent",
  label: "훈장 수집가",
  hidden: false,
  cat: "조합",
  style: {
   fx: "royalflow",
   glow: true
  }
 },
 {
  code: "wandering_smith",
  kind: "permanent",
  label: "방랑 대장장이",
  hidden: true,
  cat: "일상",
  style: {
   fx: "linenflow"
  }
 },
 {
  code: "uncrowned",
  kind: "conditional",
  label: "무관의 제왕",
  hidden: true,
  cat: "조건부",
  style: {
   fx: "steelshine",
   glow: true
  }
 },
 {
  code: "fire_and_ice",
  kind: "permanent",
  label: "얼음과 불",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#60a5fa"
   ],
   glow: true
  }
 },
 {
  code: "heaven_knight",
  kind: "permanent",
  label: "하늘의 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "steam",
  kind: "permanent",
  label: "수증기",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#22c55e"
   ]
  }
 },
 {
  code: "frozen_marsh",
  kind: "permanent",
  label: "얼어붙은 늪",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#60a5fa",
    "#22c55e"
   ]
  }
 },
 {
  code: "savage_noble",
  kind: "permanent",
  label: "야만과 문명",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#fbbf24"
   ]
  }
 },
 {
  code: "foreign_god",
  kind: "permanent",
  label: "이방의 신",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#c084fc"
   ],
   glow: true
  }
 },
 {
  code: "dragon_crown",
  kind: "permanent",
  label: "용과 왕관",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#fbbf24"
   ],
   glow: true
  }
 },
 {
  code: "transfer_student",
  kind: "permanent",
  label: "전학생",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#22c55e",
    "#fbbf24"
   ]
  }
 },
 {
  code: "ash_angel",
  kind: "permanent",
  label: "재의 천사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#c084fc"
   ]
  }
 },
 {
  code: "ringing_pilgrim",
  kind: "permanent",
  label: "길 비우는 소리",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "temple_procession",
  kind: "permanent",
  label: "행렬의 선두",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "never_sheathed",
  kind: "permanent",
  label: "칼집 없는 자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "ember_ball",
  kind: "permanent",
  label: "잿불 무도",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "forge_hand",
  kind: "permanent",
  label: "불을 다루는 손",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "antler_hunter",
  kind: "permanent",
  label: "뿔의 사냥꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "marsh_tracker",
  kind: "permanent",
  label: "늪을 읽는 자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "summer_keeper",
  kind: "permanent",
  label: "여름을 든 자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "green_circle",
  kind: "permanent",
  label: "푸른 원",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "oni_slayer",
  kind: "permanent",
  label: "귀참",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "red_edge",
  kind: "permanent",
  label: "붉은 날",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "mask_and_blade",
  kind: "permanent",
  label: "가면과 칼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "thorn_bearer",
  kind: "permanent",
  label: "가시를 쥔 자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "first_bitter",
  kind: "permanent",
  label: "첫 쓴맛",
  hidden: true,
  cat: "강화",
  style: {
   color: "#d2b193"
  }
 },
 {
  code: "late_bloomer",
  kind: "permanent",
  label: "늦게 핀 꽃",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "combo_001",
  kind: "permanent",
  label: "뇌신 강림",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_002",
  kind: "permanent",
  label: "별에 묻는 길",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_003",
  kind: "permanent",
  label: "한겨울 산책",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "combo_004",
  kind: "permanent",
  label: "용암 한 벌",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_005",
  kind: "permanent",
  label: "그림자 손님",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_006",
  kind: "permanent",
  label: "숲의 식구",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_007",
  kind: "permanent",
  label: "옥좌의 창",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_008",
  kind: "permanent",
  label: "온전한 비행",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_009",
  kind: "permanent",
  label: "조상님 총출동",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_010",
  kind: "permanent",
  label: "장마 준비 끝",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_011",
  kind: "permanent",
  label: "한밤의 무도회",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_012",
  kind: "permanent",
  label: "재의 시간",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_013",
  kind: "permanent",
  label: "종신 교수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_014",
  kind: "permanent",
  label: "심쿵 저격수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_015",
  kind: "permanent",
  label: "침묵의 한 발",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff6c06",
   glow: true
  }
 },
 {
  code: "combo_016",
  kind: "permanent",
  label: "미라클 모닝",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_017",
  kind: "permanent",
  label: "숲 속 괴담",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#22c55e",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_018",
  kind: "permanent",
  label: "몰락한 왕좌",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_019",
  kind: "permanent",
  label: "불꽃 댄서",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_020",
  kind: "permanent",
  label: "청홍의 균형",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_021",
  kind: "permanent",
  label: "매의 눈",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_022",
  kind: "permanent",
  label: "우중 순례",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_023",
  kind: "permanent",
  label: "용의 행상인",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_024",
  kind: "permanent",
  label: "가시 속 장미",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_025",
  kind: "permanent",
  label: "하루의 끝",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_026",
  kind: "permanent",
  label: "식지 않는 불",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_027",
  kind: "permanent",
  label: "쪽빛 일색",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#60a5fa",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_028",
  kind: "permanent",
  label: "구름 위 산책",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_029",
  kind: "permanent",
  label: "쏟아지는 밤",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_030",
  kind: "permanent",
  label: "까마귀 마녀",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_031",
  kind: "permanent",
  label: "진홍 일색",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_032",
  kind: "permanent",
  label: "늪의 그림자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#00dd51",
   glow: true
  }
 },
 {
  code: "combo_033",
  kind: "permanent",
  label: "금빛 일색",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_034",
  kind: "permanent",
  label: "칠흑 일색",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_035",
  kind: "permanent",
  label: "개구리 사냥",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#22c55e",
    "#f97316"
   ]
  }
 },
 {
  code: "combo_036",
  kind: "permanent",
  label: "재의 궁수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_037",
  kind: "permanent",
  label: "맹세의 아침",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_038",
  kind: "permanent",
  label: "서약의 기사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_039",
  kind: "permanent",
  label: "설원의 저격수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#519fff",
   glow: true
  }
 },
 {
  code: "combo_040",
  kind: "permanent",
  label: "연못의 주인",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_041",
  kind: "permanent",
  label: "숲의 현자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_042",
  kind: "permanent",
  label: "수상한 사제",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_043",
  kind: "permanent",
  label: "사막의 낭인",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "combo_044",
  kind: "permanent",
  label: "충성의 무게",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_045",
  kind: "permanent",
  label: "저녁놀",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_046",
  kind: "permanent",
  label: "첫 왈츠",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_047",
  kind: "permanent",
  label: "불꽃 놀이",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_048",
  kind: "permanent",
  label: "하늘 수비대",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ],
   glow: true
  }
 },
 {
  code: "combo_049",
  kind: "permanent",
  label: "견습 마왕",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_050",
  kind: "permanent",
  label: "빛의 기사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ],
   glow: true
  }
 },
 {
  code: "combo_051",
  kind: "permanent",
  label: "천문학 개론",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_052",
  kind: "permanent",
  label: "길잡이 매",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_053",
  kind: "permanent",
  label: "선봉의 깃발",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_054",
  kind: "permanent",
  label: "첫눈 마중",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "combo_055",
  kind: "permanent",
  label: "빛나는 아침",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_056",
  kind: "permanent",
  label: "늪의 문지기",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_057",
  kind: "permanent",
  label: "용의 대장간",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_058",
  kind: "permanent",
  label: "우레 기병",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "combo_059",
  kind: "permanent",
  label: "모래폭풍 사수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_060",
  kind: "permanent",
  label: "떠돌이 상인",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "combo_061",
  kind: "permanent",
  label: "늪의 주술사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#22c55e",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_062",
  kind: "permanent",
  label: "왕국의 새벽",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_063",
  kind: "permanent",
  label: "푸른 맹세",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#60a5fa",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_064",
  kind: "permanent",
  label: "잿바람",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_065",
  kind: "permanent",
  label: "새벽 사냥꾼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_066",
  kind: "permanent",
  label: "재건의 망치",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_067",
  kind: "permanent",
  label: "가면의 검무",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_068",
  kind: "permanent",
  label: "수석 사수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_069",
  kind: "permanent",
  label: "성전의 창",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_070",
  kind: "permanent",
  label: "백작의 오후",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_071",
  kind: "permanent",
  label: "스러진 시간",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#f97316",
    "#c084fc"
   ],
   glow: true
  }
 },
 {
  code: "combo_072",
  kind: "permanent",
  label: "세 번의 맹세",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ffbe16",
   glow: true
  }
 },
 {
  code: "combo_073",
  kind: "permanent",
  label: "새들의 회의",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "combo_074",
  kind: "permanent",
  label: "꽃길만 걷자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_075",
  kind: "permanent",
  label: "새벽 별지기",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_076",
  kind: "permanent",
  label: "셀프 대관식",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_077",
  kind: "permanent",
  label: "촌캉스",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_078",
  kind: "permanent",
  label: "작은 악당",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_079",
  kind: "permanent",
  label: "온몸이 불꽃",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "combo_080",
  kind: "permanent",
  label: "붉은 근위대",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_081",
  kind: "permanent",
  label: "초원의 부름",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "combo_082",
  kind: "permanent",
  label: "군악대장",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#f97316",
    "#fbbf24"
   ]
  }
 },
 {
  code: "combo_083",
  kind: "permanent",
  label: "심안",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#f97316",
    "#c084fc"
   ],
   glow: true
  }
 },
 {
  code: "combo_084",
  kind: "permanent",
  label: "조상님 어깨너머",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#f97316"
   ]
  }
 },
 {
  code: "combo_085",
  kind: "permanent",
  label: "새참의 맛",
  hidden: true,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#ef4444",
    "#22c55e",
    "#f97316"
   ]
  }
 },
 {
  code: "combo_086",
  kind: "permanent",
  label: "빛 수집가",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_087",
  kind: "permanent",
  label: "쌍검비무",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "combo_088",
  kind: "permanent",
  label: "이름 없는 총성",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "combo_089",
  kind: "permanent",
  label: "뇌룡 기수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#98aaff",
   glow: true
  }
 },
 {
  code: "combo_090",
  kind: "permanent",
  label: "동트기 전",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_091",
  kind: "permanent",
  label: "은빛 아침",
  hidden: false,
  cat: "아이템 발동",
  style: {
   gradient: [
    "#fbbf24",
    "#c084fc"
   ]
  }
 },
 {
  code: "enhance_5000",
  kind: "permanent",
  label: "쇠를 아는 손",
  hidden: true,
  cat: "강화",
  style: {
   color: "#e0a066"
  }
 },
 {
  code: "enhance_50000",
  kind: "permanent",
  label: "망치와 한 몸",
  hidden: false,
  cat: "강화",
  style: {
   fx: "flame"
  }
 },
 {
  code: "hold_50",
  kind: "permanent",
  label: "뿌리 깊은 손",
  hidden: true,
  cat: "강화",
  style: {
   fx: "forgeshine"
  }
 },
 {
  code: "mega_streak_7",
  kind: "permanent",
  label: "칠성의 가호",
  hidden: true,
  cat: "강화",
  style: {
   fx: "cinderflow"
  }
 },
 {
  code: "supply_30000",
  kind: "permanent",
  label: "창고지기",
  hidden: false,
  cat: "보급",
  style: {
   fx: "honeydrip"
  }
 },
 {
  code: "raid_1000",
  kind: "permanent",
  label: "천 번의 종소리",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "warbanner"
  }
 },
 {
  code: "raid_strike_20m",
  kind: "permanent",
  label: "꿰뚫는 일격",
  hidden: true,
  cat: "레이드",
  style: {
   fx: "warbanner"
  }
 },
 {
  code: "melee_podium_50",
  kind: "permanent",
  label: "메달 수집가",
  hidden: true,
  cat: "대난투",
  style: {
   fx: "duelflow"
  }
 },
 {
  code: "cq_defend_300",
  kind: "permanent",
  label: "천년 파수꾼",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "verdigris"
  }
 },
 {
  code: "cq_tax_100",
  kind: "permanent",
  label: "곳간의 열쇠",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "bronzeshine"
  }
 },
 {
  code: "chat_10000",
  kind: "permanent",
  label: "대장간의 목소리",
  hidden: false,
  cat: "소셜",
  style: {
   fx: "azureflow"
  }
 },
 {
  code: "checkin_100",
  kind: "permanent",
  label: "백일의 등불",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "combo_icehearth",
  kind: "permanent",
  label: "얼음 화로",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "combo_gradball",
  kind: "permanent",
  label: "졸업 무도회",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "combo_marshfire",
  kind: "permanent",
  label: "습지의 불꽃",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "combo_galaxyknight",
  kind: "permanent",
  label: "은하 기사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_plaindrum",
  kind: "permanent",
  label: "초원의 북소리",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "combo_fallenwing",
  kind: "permanent",
  label: "몰락한 날개",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#bb77ff",
   glow: true
  }
 },
 {
  code: "combo_sunsetpilgrim",
  kind: "permanent",
  label: "노을 순례",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "combo_royalduel",
  kind: "permanent",
  label: "왕실 검객",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "exp_first",
  kind: "permanent",
  label: "첫 원정",
  hidden: false,
  cat: "파견",
  style: {
   color: "#b3cbaa"
  }
 },
 {
  code: "exp_50",
  kind: "permanent",
  label: "원정대장",
  hidden: false,
  cat: "파견",
  style: {
   color: "#9ccc8a"
  }
 },
 {
  code: "exp_500",
  kind: "permanent",
  label: "전설의 원정대",
  hidden: false,
  cat: "파견",
  style: {
   fx: "trailflow"
  }
 },
 {
  code: "exp_1000",
  kind: "permanent",
  label: "천리 원정대",
  hidden: false,
  cat: "파견",
  style: {
   fx: "g9road",
   glow: true
  }
 },
 {
  code: "exp_all_regions",
  kind: "permanent",
  label: "여섯 갈래 길",
  hidden: false,
  cat: "파견",
  style: {
   color: "#9ccc8a"
  }
 },
 {
  code: "exp_200",
  kind: "permanent",
  label: "긴 여정의 끝",
  hidden: false,
  cat: "파견",
  style: {
   fx: "trailflow"
  }
 },
 {
  code: "exp_crit_10",
  kind: "permanent",
  label: "행운의 귀환",
  hidden: false,
  cat: "파견",
  style: {
   color: "#9ccc8a"
  }
 },
 {
  code: "exp_crit_30",
  kind: "permanent",
  label: "노련한 지휘관",
  hidden: false,
  cat: "파견",
  style: {
   fx: "trailflow"
  }
 },
 {
  code: "exp_crit_100",
  kind: "permanent",
  label: "신출귀몰",
  hidden: false,
  cat: "파견",
  style: {
   fx: "g9blink",
   glow: true
  }
 },
 {
  code: "exp_four_slots",
  kind: "permanent",
  label: "원정 사령관",
  hidden: false,
  cat: "파견",
  style: {
   fx: "trailflow"
  }
 },
 {
  code: "guild_officer",
  kind: "conditional",
  label: "오른팔",
  hidden: false,
  cat: "길드",
  style: {
   color: "#cec6e0"
  }
 },
 {
  code: "guild_top_contrib",
  kind: "conditional",
  label: "살림꾼",
  hidden: false,
  cat: "길드",
  style: {
   color: "#cec6e0"
  }
 },
 {
  code: "guild_old_100",
  kind: "conditional",
  label: "유서 깊은 가문",
  hidden: false,
  cat: "길드",
  style: {
   fx: "silk"
  }
 },
 {
  code: "guild_top_combat",
  kind: "conditional",
  label: "불패의 신화",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "blaze",
   fxOnly: [
    "불패",
    "신화"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "guild_top_zones",
  kind: "conditional",
  label: "대륙의 주인",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "blazegreen",
   fxOnly: [
    "대륙",
    "주인"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "guild_top_tax",
  kind: "conditional",
  label: "황금 곳간",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "blazegold",
   glow: true
  }
 },
 {
  code: "guild_zones_25",
  kind: "conditional",
  label: "지지 않는 태양",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "solarcrown",
   pt: "sun",
   glow: true
  }
 },
 {
  code: "guild_no_loss_7d",
  kind: "conditional",
  label: "난공불락",
  hidden: false,
  cat: "점령전",
  style: {
   fx: "steelshine",
   glow: true
  }
 },
 {
  code: "region_owner_volcano",
  kind: "conditional",
  label: "드래곤 화산 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "드래곤 화산",
    color: "#ef4444"
   }
  }
 },
 {
  code: "region_owner_temple",
  kind: "conditional",
  label: "잊힌 신전 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "잊힌 신전",
    color: "#60a5fa"
   }
  }
 },
 {
  code: "region_owner_swamp",
  kind: "conditional",
  label: "슬라임 늪 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "슬라임 늪",
    color: "#22c55e"
   }
  }
 },
 {
  code: "region_owner_orc",
  kind: "conditional",
  label: "오크 부락 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "오크 부락",
    color: "#f97316"
   }
  }
 },
 {
  code: "region_owner_kingdom",
  kind: "conditional",
  label: "왕국 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "왕국",
    color: "#fbbf24"
   }
  }
 },
 {
  code: "region_owner_angel",
  kind: "conditional",
  label: "타락 천사 부유섬 주인",
  hidden: false,
  cat: "점령전",
  style: {
   color: "#dcdfe6",
   prefix: {
    text: "타락 천사 부유섬",
    color: "#c084fc"
   }
  }
 },
 {
  code: "set_thunder_knight",
  kind: "permanent",
  label: "뇌운 기사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "set_star_navigator",
  kind: "permanent",
  label: "별 읽는 항해사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "set_ash_scythe",
  kind: "permanent",
  label: "잿더미의 낫",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "set_marsh_bugler",
  kind: "permanent",
  label: "늪의 나팔수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "set_dusk_pilgrim",
  kind: "permanent",
  label: "해질녘 순례자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "set_academy_fencer",
  kind: "permanent",
  label: "학원 검술부",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "set_ball_guest",
  kind: "permanent",
  label: "무도회 손님",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "set_dragon_warden",
  kind: "permanent",
  label: "용의 파수꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#ff2a2a",
   glow: true
  }
 },
 {
  code: "set_desert_patrol",
  kind: "permanent",
  label: "사막 순찰대",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "star_sea",
  kind: "permanent",
  label: "별의 바다",
  hidden: false,
  cat: "초월",
  style: {
   fx: "stardrift",
   glow: true
  }
 },
 {
  code: "binge_500",
  kind: "permanent",
  label: "폭식",
  hidden: true,
  cat: "보급",
  style: {
   fx: "honeyflow",
   glow: true
  }
 },
 {
  code: "fatalist",
  kind: "permanent",
  label: "운명",
  hidden: true,
  cat: "보급",
  style: {
   color: "#b8a97a"
  }
 },
 {
  code: "lunchbox",
  kind: "permanent",
  label: "점심 도시락",
  hidden: true,
  cat: "시간대",
  style: {
   color: "#8fb4d8"
  }
 },
 {
  code: "drifter_100",
  kind: "permanent",
  label: "떠돌이",
  hidden: true,
  cat: "일상",
  style: {
   color: "#a8a8b0"
  }
 },
 {
  code: "chuseok26_moon3",
  kind: "permanent",
  label: "신월",
  hidden: false,
  cat: "추석",
  style: {
   fx: "newmoon",
   alt: "新月",
   glow: true
  }
 },
 {
  code: "chuseok26_moon2",
  kind: "permanent",
  label: "반월",
  hidden: false,
  cat: "추석",
  style: {
   fx: "halfmoon",
   alt: "半月",
   glow: true
  }
 },
 {
  code: "chuseok26_moon1",
  kind: "permanent",
  label: "만월",
  hidden: false,
  cat: "추석",
  style: {
   fx: "fullmoon",
   alt: "滿月",
   glow: true
  }
 },
 {
  code: "chuseok26_flower3",
  kind: "permanent",
  label: "매화",
  hidden: false,
  cat: "추석",
  style: {
   fx: "plum",
   pt: "petal",
   pc: 6,
   orb: true,
   glow: true
  }
 },
 {
  code: "chuseok26_flower2",
  kind: "permanent",
  label: "작약",
  hidden: false,
  cat: "추석",
  style: {
   fx: "peony",
   pt: "petal",
   pc: 6,
   orb: true,
   glow: true
  }
 },
 {
  code: "chuseok26_flower1",
  kind: "permanent",
  label: "모란",
  hidden: false,
  cat: "추석",
  style: {
   fx: "moran",
   pt: "petal",
   pc: 6,
   orb: true,
   glow: true
  }
 },
 {
  code: "halloween26_candy1",
  kind: "permanent",
  label: "시월의 마녀",
  hidden: false,
  cat: "할로윈",
  style: {
   fx: "hwwitch",
   glow: true
  }
 },
 {
  code: "halloween26_candy3",
  kind: "permanent",
  label: "별사탕",
  hidden: false,
  cat: "할로윈",
  style: {
   fx: "hwstarcandy",
   glow: true
  }
 },
 {
  code: "halloween26_rank3",
  kind: "permanent",
  label: "PHANTOM",
  hidden: false,
  cat: "할로윈",
  style: {
   fx: "hwphantom",
   glow: true
  }
 },
 {
  code: "halloween26_rank2",
  kind: "permanent",
  label: "NOSFERATU",
  hidden: false,
  cat: "할로윈",
  style: {
   fx: "hwnosferatu",
   glow: true
  }
 },
 {
  code: "halloween26_rank1",
  kind: "permanent",
  label: "PUMPKIN KING",
  hidden: false,
  cat: "할로윈",
  style: {
   fx: "hwpumpkin",
   glow: true
  }
 },
 {
  code: "xmas26_orn1",
  kind: "permanent",
  label: "산타클로스",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmsanta",
   glow: true
  }
 },
 {
  code: "xmas26_orn2",
  kind: "permanent",
  label: "SNOWMAN",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmsnowman",
   glow: true
  }
 },
 {
  code: "xmas26_board",
  kind: "permanent",
  label: "첫눈 오는 밤",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmnight",
   glow: true
  }
 },
 {
  code: "xmas26_rank3",
  kind: "permanent",
  label: "POLARIS",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmpolaris",
   glow: true
  }
 },
 {
  code: "xmas26_rank2",
  kind: "permanent",
  label: "WINTER",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmwinter",
   glow: true
  }
 },
 {
  code: "xmas26_rank1",
  kind: "permanent",
  label: "CHRISTMAS",
  hidden: false,
  cat: "크리스마스",
  style: {
   fx: "xmchristmas",
   glow: true
  }
 },
 {
  code: "set_moon_miller",
  kind: "permanent",
  label: "달의 방아꾼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "lunarflow"
  }
 },
 {
  code: "set_gilt_maiden",
  kind: "permanent",
  label: "금박 규수",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "roseflow",
   pt: "petal"
  }
 },
 {
  code: "set_mallet_master",
  kind: "permanent",
  label: "떡메 명인",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "honeyflow"
  }
 },
 {
  code: "set_rabbit_mage",
  kind: "permanent",
  label: "토끼 마법사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "moonlight",
   pt: "stardust"
  }
 },
 {
  code: "fullmoon_mallet_master",
  kind: "permanent",
  label: "보름달의 주인",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "goldglow",
   glow: true
  }
 },
 {
  code: "bok_pouch_master",
  kind: "permanent",
  label: "만복",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "gildedflow",
   glow: true
  }
 },
 {
  code: "set_moonshadow_seer",
  kind: "permanent",
  label: "달그림자 예언자",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "stardrift",
   pt: "stardust"
  }
 },
 {
  code: "set_forest_miller",
  kind: "permanent",
  label: "숲의 방앗간지기",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#d9b36c"
  }
 },
 {
  code: "set_crimson_guard",
  kind: "permanent",
  label: "청홍 호위무사",
  hidden: true,
  cat: "아이템 발동",
  style: {
   fx: "royalflow"
  }
 },
 {
  code: "set_frog_rabbit",
  kind: "permanent",
  label: "개구리 토끼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#86efac"
  }
 },
 {
  code: "set_bok_wanderer",
  kind: "permanent",
  label: "복짐 나그네",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#e2c79a"
  }
 },
 {
  code: "set_lotus_maiden",
  kind: "permanent",
  label: "수련 아씨",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#f79cb9"
  }
 },
 {
  code: "set_cloud_rabbit",
  kind: "permanent",
  label: "구름 토끼",
  hidden: true,
  cat: "아이템 발동",
  style: {
   color: "#c7d2fe"
  }
 },
 {
  code: "solo_temple_frostguard_garb",
  kind: "permanent",
  label: "설산 파수꾼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "solo_astrologer_starmap_coat",
  kind: "permanent",
  label: "꿈꾸는 성좌",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_commander_feather_epaulets",
  kind: "permanent",
  label: "푸른 깃의 지휘관",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_phantom_half_mask",
  kind: "permanent",
  label: "반쪽 얼굴",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_valkyrie_winged_circlet",
  kind: "permanent",
  label: "발키리의 관",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "solo_paladin_winged_helm",
  kind: "permanent",
  label: "흰 깃 투구",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "solo_frost_kite_shield",
  kind: "permanent",
  label: "얼음 방벽",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#60a5fa"
  }
 },
 {
  code: "solo_kingdom_masque_saber",
  kind: "permanent",
  label: "리본 검사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "solo_kingdom_coronation_mace",
  kind: "permanent",
  label: "왕의 무게",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "solo_kingdom_dawnguard_sword",
  kind: "permanent",
  label: "맹세한 기사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "solo_volcano_dancer_daggers",
  kind: "permanent",
  label: "불꽃 춤꾼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "solo_orc_shaman_staff",
  kind: "permanent",
  label: "해골 주술사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "solo_kingdom_dawnguard_cuirass",
  kind: "permanent",
  label: "태양의 방패병",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "solo_volcano_dancer_cape",
  kind: "permanent",
  label: "불꽃 자락",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#ef4444"
  }
 },
 {
  code: "solo_marsh_angler_cape",
  kind: "permanent",
  label: "빗속의 어부",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "solo_kingdom_masque_mask",
  kind: "permanent",
  label: "가면 속 누군가",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_kingdom_regalia_crown",
  kind: "permanent",
  label: "별의 왕",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#fbbf24"
  }
 },
 {
  code: "solo_kingdom_dawnguard_ring",
  kind: "permanent",
  label: "새벽지기",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_marsh_angler_creel",
  kind: "permanent",
  label: "밤낚시꾼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#22c55e"
  }
 },
 {
  code: "solo_temple_faux_halo",
  kind: "permanent",
  label: "가짜 천사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "solo_orc_ancestor_mask",
  kind: "permanent",
  label: "탈 쓴 전사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#f97316"
  }
 },
 {
  code: "solo_fallen_gilded_ruin_plate",
  kind: "permanent",
  label: "빛바랜 영광",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_general_beastmaster_hide",
  kind: "permanent",
  label: "짐승 조련사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_general_imp_wings",
  kind: "permanent",
  label: "한 뼘 마왕",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#c084fc"
  }
 },
 {
  code: "solo_chuseok_moon_wand",
  kind: "permanent",
  label: "달토끼 마법사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_chuseok_jade_hanbok",
  kind: "permanent",
  label: "고운 꽃단",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_chuseok_rabbit_suit",
  kind: "permanent",
  label: "인형 탈 속 사람",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "solo_chuseok_rabbit_ears",
  kind: "permanent",
  label: "귀 접힌 토끼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#a5b4fc"
  }
 },
 {
  code: "peak300_chuseok_rabbit_pestle",
  kind: "permanent",
  label: "떡방아 명인",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "honeyflow",
   glow: true
  }
 },
 {
  code: "peak300_chuseok_rabbit_ears",
  kind: "permanent",
  label: "달나라 토끼",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "moonlight",
   glow: true
  }
 },
 {
  code: "peak300_chuseok_moon_wand",
  kind: "permanent",
  label: "월광의 주인",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "lunarflow",
   glow: true
  }
 },
 {
  code: "peak300_chuseok_rabbit_suit",
  kind: "permanent",
  label: "토끼 그 자체",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "silverglow",
   glow: true
  }
 },
 {
  code: "peak300_volcano_flame_blade",
  kind: "permanent",
  label: "불길의 끝",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "flame",
   glow: true
  }
 },
 {
  code: "peak300_volcano_dancer_daggers",
  kind: "permanent",
  label: "쌍불꽃 춤사위",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "cinderflow",
   glow: true
  }
 },
 {
  code: "peak300_ivory_flintlock_pistol",
  kind: "permanent",
  label: "상아의 명사수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "chrome",
   glow: true
  }
 },
 {
  code: "peak300_angel_star_wand",
  kind: "permanent",
  label: "별을 떨군 자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "starwave",
   split: true,
   glow: true
  }
 },
 {
  code: "peak300_temple_faux_robe",
  kind: "permanent",
  label: "진짜가 된 성자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "candle",
   glow: true
  }
 },
 {
  code: "peak300_crimson_gothic_dress",
  kind: "permanent",
  label: "진홍의 여왕",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "crimsonflow",
   glow: true
  }
 },
 {
  code: "peak300_volcano_ashglass_goggles",
  kind: "permanent",
  label: "잿빛 시야",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "mistdrift",
   glow: true
  }
 },
 {
  code: "peak300_general_imp_wings",
  kind: "permanent",
  label: "마왕 강림",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "bloodpulse",
   glow: true
  }
 },
 {
  code: "first_enh500_1",
  kind: "permanent",
  label: "일기당천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladegold",
   alt: "一騎當千",
   glow: true
  }
 },
 {
  code: "first_enh500_2",
  kind: "permanent",
  label: "일기당천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladesilver",
   alt: "一騎當千",
   glow: true
  }
 },
 {
  code: "first_enh500_3",
  kind: "permanent",
  label: "일기당천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladebronze",
   alt: "一騎當千",
   glow: true
  }
 },
 {
  code: "first_sum20k_1",
  kind: "permanent",
  label: "절대무적",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladegold",
   alt: "絶對無敵",
   glow: true
  }
 },
 {
  code: "first_sum20k_2",
  kind: "permanent",
  label: "절대무적",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladesilver",
   alt: "絶對無敵",
   glow: true
  }
 },
 {
  code: "first_sum20k_3",
  kind: "permanent",
  label: "절대무적",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladebronze",
   alt: "絶對無敵",
   glow: true
  }
 },
 {
  code: "first_t30_1",
  kind: "permanent",
  label: "천외천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladegold",
   alt: "天外天",
   glow: true
  }
 },
 {
  code: "first_t30_2",
  kind: "permanent",
  label: "천외천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladesilver",
   alt: "天外天",
   glow: true
  }
 },
 {
  code: "first_t30_3",
  kind: "permanent",
  label: "천외천",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladebronze",
   alt: "天外天",
   glow: true
  }
 },
 {
  code: "first_combat10m_1",
  kind: "permanent",
  label: "천하제일",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladegold",
   alt: "天下第一",
   glow: true
  }
 },
 {
  code: "first_combat10m_2",
  kind: "permanent",
  label: "천하제일",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladesilver",
   alt: "天下第一",
   glow: true
  }
 },
 {
  code: "first_combat10m_3",
  kind: "permanent",
  label: "천하제일",
  hidden: false,
  cat: "기록",
  style: {
   fx: "bladebronze",
   alt: "天下第一",
   glow: true
  }
 },
 {
  code: "rank_tower",
  kind: "conditional",
  label: "탑의 주인",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazeteal",
   fxOnly: [
    "탑",
    "주인"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "rank_titles",
  kind: "conditional",
  label: "명불허전",
  hidden: false,
  cat: "랭킹 1위",
  style: {
   fx: "blazerose",
   glow: true
  }
 },
 {
  code: "tower_revive",
  kind: "permanent",
  label: "한 줌의 숨",
  hidden: true,
  cat: "무한의 탑",
  style: {
   fx: "lunarflow"
  }
 },
 {
  code: "tower_resonance",
  kind: "permanent",
  label: "울림을 아는 자",
  hidden: true,
  cat: "무한의 탑",
  style: {
   fx: "aurora"
  }
 },
 {
  code: "tower_flawless",
  kind: "permanent",
  label: "거침없는 발걸음",
  hidden: true,
  cat: "무한의 탑",
  style: {
   fx: "trailflow",
   glow: true
  }
 },
 {
  code: "tower_bare",
  kind: "permanent",
  label: "맨몸의 등반가",
  hidden: true,
  cat: "무한의 탑",
  style: {
   fx: "bronzeshine",
   glow: true
  }
 },
 {
  code: "tower_grit",
  kind: "permanent",
  label: "벽 앞의 끈기",
  hidden: true,
  cat: "무한의 탑",
  style: {
   fx: "steelshine"
  }
 },
 {
  code: "tower_f10",
  kind: "permanent",
  label: "탐험가",
  hidden: false,
  cat: "무한의 탑",
  style: {
   color: "#8fbf8f"
  }
 },
 {
  code: "tower_f60",
  kind: "permanent",
  label: "별빛 수집가",
  hidden: false,
  cat: "무한의 탑",
  style: {
   fx: "starwave",
   split: true
  }
 },
 {
  code: "tower_f100",
  kind: "permanent",
  label: "백룡학살자",
  hidden: false,
  cat: "무한의 탑",
  style: {
   fx: "dragonlux",
   glow: true
  }
 },
 {
  code: "tower_reroll30",
  kind: "permanent",
  label: "주사위 장인",
  hidden: false,
  cat: "무한의 탑",
  style: {
   fx: "g9dice"
  }
 },
 {
  code: "wb_first",
  kind: "permanent",
  label: "첫 토벌",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "rimlight"
  }
 },
 {
  code: "wb_50",
  kind: "permanent",
  label: "산전수전",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "pyrevert",
   glow: true
  }
 },
 {
  code: "wb_lead_10",
  kind: "permanent",
  label: "재의 재앙",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "pyreglow",
   pt: "ember"
  }
 },
 {
  code: "wb_reveal",
  kind: "permanent",
  label: "약점 꿰뚫기",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "steelshine"
  }
 },
 {
  code: "wb_lucky",
  kind: "permanent",
  label: "급소 연타",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "bloodpulse"
  }
 },
 {
  code: "wb_alliance",
  kind: "permanent",
  label: "연합의 깃발",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "allianceflow"
  }
 },
 {
  code: "wb_last",
  kind: "permanent",
  label: "홀로 남은 검",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "ashdrift"
  }
 },
 {
  code: "wb_shield",
  kind: "permanent",
  label: "앞장선 방패",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "breath"
  }
 },
 {
  code: "wb_merc",
  kind: "permanent",
  label: "떠돌이 용병",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "linenflow"
  }
 },
 {
  code: "wb_kind_ember_phoenix",
  kind: "permanent",
  label: "잿불 원정대",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "ashdrift",
   pt: "ashfeather"
  }
 },
 {
  code: "guild_wb_loot_5",
  kind: "conditional",
  label: "잿빛 금고",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "ashgoldvault"
  }
 },
 {
  code: "wb_kind_shadow_queen",
  kind: "permanent",
  label: "달빛 안뜰",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qshade"
  }
 },
 {
  code: "wbq_rank1",
  kind: "permanent",
  label: "흑요석 왕관",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qcrown",
   pt: "qtwinkle",
   glow: true
  }
 },
 {
  code: "wbq_rank1_3",
  kind: "permanent",
  label: "여왕 시해자",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "g9blood",
   pt: "g9drop",
   glow: true
  }
 },
 {
  code: "wbq_top10",
  kind: "permanent",
  label: "은빛 거미줄",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qweb"
  }
 },
 {
  code: "wbq_8m",
  kind: "permanent",
  label: "심연의 일격",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qabyss",
   glow: true
  }
 },
 {
  code: "wbq_dodge3",
  kind: "permanent",
  label: "허공 베기",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qmiss"
  }
 },
 {
  code: "wbq_crit4",
  kind: "permanent",
  label: "칼날 폭풍",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "qstorm",
   pt: "qglide",
   glow: true
  }
 },
 {
  code: "wb_kind_hydra_karnas",
  kind: "permanent",
  label: "물안개 너머",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kmist"
  }
 },
 {
  code: "wbh_20",
  kind: "permanent",
  label: "용소지기",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kpool",
   fxOnly: [
    "용소",
    "지기"
   ],
   fxOnlyFx: [
    "kpool",
    "kpoolgold"
   ],
   plainColor: "#b8bcc6"
  }
 },
 {
  code: "wbh_extra50",
  kind: "permanent",
  label: "거센 물살",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "krapid"
  }
 },
 {
  code: "wbh_stop7",
  kind: "permanent",
  label: "멈출 때를 안다",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kbrake"
  }
 },
 {
  code: "wbh_max",
  kind: "permanent",
  label: "격류일섬",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kstreak",
   glow: true
  }
 },
 {
  code: "wbh_lostbig",
  kind: "permanent",
  label: "물거품",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kbubble",
   pt: "kbubble"
  }
 },
 {
  code: "wbh_counter10",
  kind: "permanent",
  label: "물벼락",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "ksplash"
  }
 },
 {
  code: "wbh_five",
  kind: "permanent",
  label: "다섯 물길",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kfive"
  }
 },
 {
  code: "wbh_head_crown",
  kind: "permanent",
  label: "부러진 왕관",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kcrown",
   glow: true
  }
 },
 {
  code: "wbh_head_ice",
  kind: "permanent",
  label: "녹아내린 서리",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kfrost",
   glow: true
  }
 },
 {
  code: "wbh_head_bolt",
  kind: "permanent",
  label: "잠든 번개",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kbolt",
   glow: true
  }
 },
 {
  code: "wbh_head_stone",
  kind: "permanent",
  label: "갈라진 바위",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kstone",
   glow: true
  }
 },
 {
  code: "wbh_head_wave",
  kind: "permanent",
  label: "멎은 물결",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "kwave",
   glow: true
  }
 },
 {
  code: "wbh_allheads",
  kind: "permanent",
  label: "오두룡의 군주",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "ksov",
   glow: true
  }
 },
 {
  code: "set_hw_smith",
  kind: "permanent",
  label: "모루의 계승자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "forgeshine"
  }
 },
 {
  code: "set_hw_vamp",
  kind: "permanent",
  label: "박쥐 날개 대공",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "veilflow"
  }
 },
 {
  code: "set_hw_dragon_forge",
  kind: "permanent",
  label: "흑룡의 대장간",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "blazecrimson"
  }
 },
 {
  code: "set_hw_reaper_count",
  kind: "permanent",
  label: "혼불의 백작",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "abyssglow"
  }
 },
 {
  code: "set_hw_witch_guest",
  kind: "permanent",
  label: "마녀의 귀빈",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "candle"
  }
 },
 {
  code: "solo_hw_hammer",
  kind: "permanent",
  label: "담금질 명장",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "steelshine"
  }
 },
 {
  code: "solo_hw_parasol",
  kind: "permanent",
  label: "그늘의 귀공자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "duskfade"
  }
 },
 {
  code: "solo_hw_cape",
  kind: "permanent",
  label: "어린 백작",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "roseflow"
  }
 },
 {
  code: "peak300_hw_hammer",
  kind: "permanent",
  label: "모루 위의 전설",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "blaze",
   glow: true
  }
 },
 {
  code: "peak300_hw_cape",
  kind: "permanent",
  label: "박쥐 군주",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "abyssglow",
   glow: true
  }
 },
 {
  code: "peak300_halloween_smith_scarf",
  kind: "permanent",
  label: "대장간의 멋쟁이",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "emberflow",
   glow: true
  }
 },
 {
  code: "peak300_kingdom_falcon_cane_sword",
  kind: "permanent",
  label: "지팡이 속 칼날",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3cane",
   glow: true
  }
 },
 {
  code: "peak300_halloween_vamp_parasol",
  kind: "permanent",
  label: "달밤의 산책자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3moon",
   glow: true
  }
 },
 {
  code: "peak300_halloween_vamp_tophat",
  kind: "permanent",
  label: "비스듬한 백작",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3count",
   glow: true
  }
 },
 {
  code: "peak300_chuseok_jade_hanbok",
  kind: "permanent",
  label: "만개한 금박꽃",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3geumbak",
   pt: "p3bloom",
   glow: true
  }
 },
 {
  code: "peak300_commander_feather_epaulets",
  kind: "permanent",
  label: "하늘 군단 원수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3wing",
   glow: true
  }
 },
 {
  code: "peak300_swamp_antler_bow",
  kind: "permanent",
  label: "열두 갈래 뿔",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3antler",
   glow: true
  }
 },
 {
  code: "peak300_chuseok_bok_pouch",
  kind: "permanent",
  label: "보이지 않는 복",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3bok",
   glow: true
  }
 },
 {
  code: "peak300_marsh_bogwarden_chest",
  kind: "permanent",
  label: "늪을 건넌 자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3bog",
   glow: true
  }
 },
 {
  code: "peak300_halloween_smith_apron",
  kind: "permanent",
  label: "불 앞의 세월",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3forge",
   pt: "p3strike",
   glow: true
  }
 },
 {
  code: "peak300_oni_slayer_odachi",
  kind: "permanent",
  label: "웃는 도깨비",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3oni",
   glow: true
  }
 },
 {
  code: "peak300_kingdom_goldknight_plate",
  kind: "permanent",
  label: "물러섬 없는 자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "royalflow",
   glow: true
  }
 },
 {
  code: "peak300_marsh_frog_jar",
  kind: "permanent",
  label: "잠들지 않는 빛",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3firefly",
   glow: true
  }
 },
 {
  code: "peak300_marsh_frog_hood",
  kind: "permanent",
  label: "개구리 대행진",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3frog",
   glow: true
  }
 },
 {
  code: "peak300_temple_frost_odachi",
  kind: "permanent",
  label: "눈꽃 검객",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3frost",
   pt: "p3crystal",
   glow: true
  }
 },
 {
  code: "chron_10",
  kind: "permanent",
  label: "낯익은 이름",
  hidden: true,
  cat: "점령전",
  style: {
   color: "#d8c39b"
  }
 },
 {
  code: "chron_head",
  kind: "permanent",
  label: "헤드라인",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "neonember",
   glow: true
  }
 },
 {
  code: "chron_20",
  kind: "permanent",
  label: "역사의 주인공",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "chronheroa",
   fxOnly: [
    "역사",
    "주인공"
   ],
   fxOnlyFx: [
    "chronheroa",
    "chronherob"
   ],
   plainColor: "#b8bcc6",
   glow: true
  }
 },
 {
  code: "cq_solo_take",
  kind: "permanent",
  label: "혈혈단신",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "redsweep",
   glow: true
  }
 },
 {
  code: "cq_solo_hold",
  kind: "permanent",
  label: "최후의 보루",
  hidden: true,
  cat: "점령전",
  style: {
   fx: "bastioncrack",
   glow: true
  }
 },
 {
  code: "enh_needle",
  kind: "permanent",
  label: "바늘구멍",
  hidden: true,
  cat: "강화",
  style: {
   color: "#f4f4f6"
  }
 },
 {
  code: "enh_404",
  kind: "permanent",
  label: "찾을 수 없음",
  hidden: true,
  cat: "강화",
  style: {
   fx: "glitch404",
   glow: true
  }
 },
 {
  code: "enh_midnight",
  kind: "permanent",
  label: "신데렐라",
  hidden: true,
  cat: "강화",
  style: {
   fx: "glassflow"
  }
 },
 {
  code: "solo_hw_apron",
  kind: "permanent",
  label: "불똥 막이",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "cinderflow"
  }
 },
 {
  code: "solo_hw_scarf",
  kind: "permanent",
  label: "쇠빛 매듭",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "ashstatic"
  }
 },
 {
  code: "solo_hw_tophat",
  kind: "permanent",
  label: "비스듬한 멋",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "blushbreath"
  }
 },
 {
  code: "azure_sky_blade",
  kind: "permanent",
  label: "푸른 하늘의 검",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "glassflow"
  }
 },
 {
  code: "myriad_books",
  kind: "permanent",
  label: "만권독파",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "linenflow"
  }
 },
 {
  code: "cloud_stroll",
  kind: "permanent",
  label: "구름 위의 산책",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "starlight"
  }
 },
 {
  code: "raid_all_50",
  kind: "permanent",
  label: "몰아치기",
  hidden: false,
  cat: "레이드",
  style: {
   fx: "bloodpulse"
  }
 },
 {
  code: "exp_six_slots",
  kind: "permanent",
  label: "원정 총사령관",
  hidden: false,
  cat: "파견",
  style: {
   fx: "royalflow",
   glow: true
  }
 },
 {
  code: "medal_collector_100",
  kind: "permanent",
  label: "훈장의 무게",
  hidden: false,
  cat: "조합",
  style: {
   fx: "staticgold",
   glow: true
  }
 },
 {
  code: "wbq_30",
  kind: "permanent",
  label: "달빛 순례자",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "moonlight"
  }
 },
 {
  code: "sortie_three",
  kind: "permanent",
  label: "분신술사",
  hidden: false,
  cat: "월드보스",
  style: {
   fx: "g9clone"
  }
 },
 {
  code: "frog_lord",
  kind: "permanent",
  label: "개구리 군주",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "slimeflow",
   glow: true
  }
 },
 {
  code: "set_xm_santa",
  kind: "permanent",
  label: "선물 배달부",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "redsweep"
  }
 },
 {
  code: "set_xm_nut",
  kind: "permanent",
  label: "호두까기 인형",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "royalflow"
  }
 },
 {
  code: "set_xm_guard",
  kind: "permanent",
  label: "칼 든 산타",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "blazecrimson"
  }
 },
 {
  code: "set_xm_snowpost",
  kind: "permanent",
  label: "설산 배달부",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "iceflow"
  }
 },
 {
  code: "set_xm_snowlady",
  kind: "permanent",
  label: "겨울 공주",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "frostedge"
  }
 },
 {
  code: "set_xm_honor",
  kind: "permanent",
  label: "성탄 의장대",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "xgparade"
  }
 },
 {
  code: "set_xm_ball",
  kind: "permanent",
  label: "무도회 기사",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "silk"
  }
 },
 {
  code: "solo_xm_hat",
  kind: "permanent",
  label: "산타 견습생",
  hidden: false,
  cat: "아이템 발동",
  style: {
   color: "#3fcf63",
   prefix: {
    text: "산타",
    color: "#ff3b4b"
   }
  }
 },
 {
  code: "peak300_xm_sack",
  kind: "permanent",
  label: "신속배달",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "xggust",
   glow: true
  }
 },
 {
  code: "peak300_xm_hat",
  kind: "permanent",
  label: "산타 할아버지",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "xgsnow",
   glow: true
  }
 },
 {
  code: "peak300_kingdom_coronation_gauntlets",
  kind: "permanent",
  label: "지켜낸 맹세",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3oath",
   glow: true
  }
 },
 {
  code: "peak300_angel_radiant_gown",
  kind: "permanent",
  label: "새벽을 입은 자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3dawn",
   glow: true
  }
 },
 {
  code: "peak300_marsh_frog_blowgun",
  kind: "permanent",
  label: "늪의 명사수",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3dart",
   glow: true
  }
 },
 {
  code: "peak300_pumpkin_witch_staff",
  kind: "permanent",
  label: "식지 않는 등불",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3lamp",
   glow: true
  }
 },
 {
  code: "peak300_angel_duskwing_sword",
  kind: "permanent",
  label: "노을을 벤 검",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3dusk",
   pt: "p3feather",
   glow: true
  }
 },
 {
  code: "peak300_astrologer_starmap_coat",
  kind: "permanent",
  label: "성좌의 주인",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3regal",
   pt: "p3jewel",
   glow: true
  }
 },
 {
  code: "peak300_volcano_dragonhorn_circlet",
  kind: "permanent",
  label: "화룡 강림",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3horn",
   glow: true
  }
 },
 {
  code: "peak300_necromancer_skull_staff",
  kind: "permanent",
  label: "혼을 부르는 자",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3soul",
   glow: true
  }
 },
 {
  code: "peak300_orc_grumble_tankard",
  kind: "permanent",
  label: "마지막 한 잔",
  hidden: false,
  cat: "아이템 발동",
  style: {
   fx: "p3ale",
   glow: true
  }
 }
] as const;

export const TITLE_BY_CODE: ReadonlyMap<string, TitleDef> = new Map(TITLE_DEFS.map((t) => [t.code, t]));
