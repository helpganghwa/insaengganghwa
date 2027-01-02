import 'server-only';

import { expeditionSlotsFor } from '@/lib/game/balance';
import { yesterdayOpenTop, yesterdayRaidTop } from './open-top';
import { firstRanksFrom } from '@/lib/game/titles/first-milestones';

import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { CHALLENGES } from '@/lib/game/challenges/defs';
import { guildCapacity } from '@/lib/game/guild/balance';

import { TITLE_BY_CODE } from './defs';
import {
  clean20Sql,
  enhCountsSql,
  enhDeepSql,
  enhEquipSql,
  enhRunsSql,
  enhancedOnDaySql,
  first100DaysSql,
} from './enhance-metrics';

/**
 * 칭호 판정 엔진 — 상태 파생(도전과제 status.ts 철학, TITLES.md §2).
 *
 * 구조:
 *  - 지표 수집: 유저의 게임 상태를 병렬 SQL 몇 번으로 지표 객체로 만든다.
 *  - 규칙 평가: 각 칭호 code → 지표 술어. "지금 조건을 만족하는가"(activeNow)를 낸다.
 *  - 발견 기록: activeNow인 칭호를 user_titles 원장에 멱등 insert(최초 발견).
 *    조건부 칭호의 "활성"은 저장하지 않는다 — 대표 표시 시점에 재평가(§3.5).
 *
 * 아직 판정 불가한 코드(랭킹 스냅샷·순간 포착·이력 부재 등)는 PENDING_CODES로 명시한다 —
 * 조용히 빠뜨리지 않고, 구현이 붙는 순서대로 이 목록에서 제거한다.
 */

const KST = `at time zone 'Asia/Seoul'`;

export { PENDING_CODES, EVENT_HOOK_CODES, isOwnerOnlyCode } from './pending';
import { isOwnerOnlyCode, PENDING_CODES } from './pending';
import { guildCollectiveCodes } from './guild-facts';
import { LEGACY_LOCKABLE, legacyLockedTitles } from './legacy-lock';
import { judgeCache } from './judge-cache';
import { equipmentTitleCodes } from './equipment-titles';
import { refreshTitlesMetric } from '@/lib/game/leaderboard/incremental';

/**
 * 이 칭호를 목록·분모에서 감출지 — 판정이 없는데 아직 보유하지도 않은 것.
 *
 * PENDING은 "못 얻는 것"인데 목록에선 "아직 못 얻은 것"과 구별되지 않는다(조건 비공개가 원칙이라
 * 둘 다 조건이 가려진 채 이름만 보인다). 그 상태로 분모에 들어가 있어 발견 게이지가 최대
 * 330/356(92.7%)에서 멈췄다 — 채울 수 없는 완성도 표시라 없는 조건을 파게 된다.
 *
 * 보유분은 감추지 않는다 — 이벤트 훅 지급 등으로 이미 보유한 칭호를 감추면 **보유한 칭호가
 * 목록에서 사라진다**. 판정이 생기면 PENDING에서 빠지고 그대로 목록에 나타난다.
 */
export function isHiddenPendingTitle(code: string, owned: boolean): boolean {
  return !owned && (PENDING_CODES.has(code) || isOwnerOnlyCode(code)); // 보유자 전용(최초 이정표)도 같은 이유로 감춘다
}

/** 목록·분모에서 미보유 시 빠지는 코드 전부(PENDING + 보유자 전용). /me 분모 쿼리가 이 중 보유분을 센다. */
export const HIDDEN_UNLESS_OWNED_CODES: readonly string[] = [
  ...new Set([...PENDING_CODES, ...[...TITLE_BY_CODE.keys()].filter(isOwnerOnlyCode)]),
];

/**
 * 이 유저에게 보이는 칭호 총수(= 발견 게이지의 분모).
 * 판정 가능한 것 전부 + 보유한 PENDING·보유자 전용. 유저마다 다를 수 있지만 **항상 도달 가능한** 값이다.
 */
export function visibleTitleTotal(ownedHiddenCount: number): number {
  return TITLE_BY_CODE.size - HIDDEN_UNLESS_OWNED_CODES.length + ownedHiddenCount;
}

type Metrics = Record<string, number>;

const CATALOG_KEY_BY_ID = new Map<number, string>(); // catalog_items.id → key (지연 로드)
let catalogLoadedAt = 0;
const CATALOG_TTL_MS = 10 * 60_000; // 무기 교체 등 런타임 카탈로그 변경이 영영 안 보이지 않게(감사 L6)

async function loadCatalogIds(): Promise<void> {
  if (CATALOG_KEY_BY_ID.size && Date.now() - catalogLoadedAt < CATALOG_TTL_MS) return;
  const rows = (await db.execute(sql`select id, code from catalog_items`)) as unknown as { id: number; code: string }[];
  CATALOG_KEY_BY_ID.clear();
  for (const r of rows) CATALOG_KEY_BY_ID.set(Number(r.id), r.code);
  catalogLoadedAt = Date.now();
}

/** 장착 상태 — key → enhance_level (장착 슬롯에 있는 것만). */
async function equippedMap(userId: string, serverId: number): Promise<Map<string, number>> {
  await loadCatalogIds();
  const rows = (await db.execute(sql`
    select catalog_item_id, enhance_level from user_equipment
    where user_id=${userId}::uuid and server_id=${serverId} and equipped_slot is not null
  `)) as unknown as { catalog_item_id: number; enhance_level: number }[];
  const m = new Map<string, number>();
  for (const r of rows) {
    const key = CATALOG_KEY_BY_ID.get(Number(r.catalog_item_id));
    if (key) m.set(key, Number(r.enhance_level));
  }
  return m;
}

/** 지표 수집 — 병렬 소수 왕복. 없는 값은 0. */

/**
 * 지표 쿼리 결과가 제자리에 왔는지 확인 — 대표 컬럼 유무만 본다.
 *
 * collectMetrics는 27개 쿼리를 **위치로** 구조분해한다. 중간에 하나를 끼워 넣고 이름을 끝에
 * 붙이면 그 뒤가 전부 밀리는데, 잘못 온 결과에는 그 컬럼이 없어서 n()이 0을 돌려주고
 * 판정이 **조용히** 틀린다(랭킹 1위인데 비활성, 다이아 90만인데 '빈털터리' 활성).
 * 여기서 큰 소리로 깨뜨려 배포 전에 잡는다.
 */
function assertMetricShape(r: { ranks: unknown; wallet: unknown; misc: unknown; levels: unknown }): void {
  const first = (v: unknown): Record<string, unknown> => ((v as unknown[])[0] ?? {}) as Record<string, unknown>;
  const bad: string[] = [];
  // ranks는 행이 없을 수 있다(랭킹 미등재) — 있을 때만 모양을 본다.
  const rk = first(r.ranks);
  if (Object.keys(rk).length && !('metric' in rk)) bad.push('ranks');
  if (!('dia' in first(r.wallet))) bad.push('wallet');
  if (!('days' in first(r.misc))) bad.push('misc');
  if (!('codex' in first(r.levels))) bad.push('levels');
  if (bad.length) {
    throw new Error(`[titles] 지표 자리 어긋남: ${bad.join(', ')} — collectMetrics 구조분해 순서가 쿼리 배열과 다르다`);
  }
}

/**
 * 배열 순서를 유지한 채 동시 실행 수 제한 — 지표 27쿼리가 풀(max 8)을 독식해 다른 요청을
 * 굶기지 않게(감사 M6). 5개 웨이브로 흘리면 칭호 판정 총 소요는 비슷하고 풀 점유는 5/8로 준다.
 */
async function runLimited<T>(thunks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out = new Array<T>(thunks.length);
  let next = 0;
  let failed = false; // 한 쿼리 실패 시 나머지 워커도 중단 — 실패한 판정에 풀 점유 낭비 방지
  await Promise.all(
    Array.from({ length: Math.min(limit, thunks.length) }, async () => {
      while (!failed && next < thunks.length) {
        const idx = next++;
        try {
          out[idx] = await thunks[idx]!();
        } catch (e) {
          failed = true;
          throw e;
        }
      }
    }),
  );
  return out;
}

/**
 * 강화 누적 행(0219)을 믿을 수 있게 — 없거나 ready=false면 전체 기록으로 재구성한다.
 * 백필 전 기존 유저·반영 실패로 내려간 행의 자가 복구 경로. 백필 뒤엔 행 하나 조회로 끝난다.
 */
async function ensureEnhanceStats(userId: string, serverId: number): Promise<void> {
  const [row] = (await db.execute(sql`
    select ready from enhance_stats where user_id=${userId}::uuid and server_id=${serverId}
  `)) as unknown as { ready: boolean }[];
  if (row?.ready) return;
  await db.execute(sql`select enhance_stats_rebuild(${userId}::uuid, ${serverId}::smallint)`);
}

/**
 * 판정 출발점 한 문장(2026-11-06 업데이트 18) — 캐릭터 존재·강화 누적 행 준비 여부·보유 칭호를 함께 읽는다.
 * 종전엔 캐릭터 확인과 누적 행 확인이 따로 1왕복씩이었고, 보유 칭호는 읽지 않았다(아래 건너뛰기에 쓴다).
 */
async function loadJudgeBase(
  userId: string,
  serverId: number,
): Promise<{ hasCharacter: boolean; statsReady: boolean; owned: Set<string> }> {
  const [row] = (await db.execute(sql`
    select exists(select 1 from characters where user_id=${userId}::uuid and server_id=${serverId}) as has_char,
           coalesce((select ready from enhance_stats where user_id=${userId}::uuid and server_id=${serverId}), false) as ready,
           coalesce(array(select title_code from user_titles where user_id=${userId}::uuid and server_id=${serverId}), '{}'::text[]) as owned
  `)) as unknown as { has_char: boolean; ready: boolean; owned: string[] | string | null }[];
  const raw = row?.owned ?? [];
  // text[]는 postgres.js가 배열로 파싱하지만, 문자열('{a,b}')로 오는 경우도 방어한다.
  const owned = Array.isArray(raw) ? raw : String(raw).replace(/[{}"]/g, '').split(',').filter(Boolean);
  return { hasCharacter: row?.has_char === true, statsReady: row?.ready === true, owned: new Set(owned) };
}

/**
 * 지표 쿼리 이름 — collectMetrics의 쿼리 배열·구조분해와 **같은 순서**(tests/titles/judge-skip.test.ts가 소스로 대조한다).
 */
export const METRIC_QUERY_NAMES = [
  'enh', 'streaks', 'levels', 'supply', 'transcend', 'daily', 'social', 'money', 'lg', 'gh', 'f3', 'melee', 'raid',
  'avatar', 'misc', 'ranks', 'wallet', 'guildx', 'chatx', 'social2', 'streak2', 'enh3', 'flawless', 'supply3', 'melee3',
  'cross3', 'conquest', 'exped', 'tower', 'firsts', 'wbx', 'chron', 'wbq', 'wbh', 'sortie',
] as const;
type MetricQueryName = (typeof METRIC_QUERY_NAMES)[number];

/**
 * 건너뛸 수 있는 지표 쿼리(2026-11-06 업데이트 18) — 쿼리 → 그 쿼리의 값을 읽는 **영구 칭호(RULES) 전부**와 빈 행의 컬럼.
 *
 * 지표 쿼리 대부분은 한 번 얻으면 끝인 영구 칭호에만 쓰인다. 그런데 기록이 가장 많아 쿼리가 가장 비싼 오래된 유저도
 * 매번 전부 다시 셌다. 이 표의 칭호를 **모두 이미 보유**했으면 그 쿼리는 돌리지 않고 같은 컬럼의 0 행으로 채운다
 * (돌려도 이미 가진 칭호의 insert는 on conflict로 사라지므로 결과가 같다).
 *
 * ⚠ 여기 없는 쿼리는 절대 건너뛰지 않는다 — 조건부 칭호(activeConditionals)·랭킹·잠금 해제 판정이 읽는 쿼리
 *   (misc·ranks·wallet·guildx·streak2·gh)와, 칭호를 새로 붙이거나 RULES가 읽는 지표를 바꾸면 이 표도 함께 고쳐야 한다.
 *   tests/titles/judge-skip.test.ts가 RULES 소스의 지표 이름 → 쿼리를 소스에서 다시 찾아 이 표와 대조한다(빠진 칭호·잘못된 쿼리를 잡는다).
 */
export const SKIPPABLE_QUERIES: Readonly<Partial<Record<MetricQueryName, { feeds: readonly string[]; cols: readonly string[] }>>> = {
  enh: {
    feeds: ['lunchbox', 'enhance_1000', 'enhance_10000', 'enhance_5000', 'enhance_50000', 'lucky_hammer', 'down_curse', 'curse_of_9',
      'cliff_edge', 'crown_touch', 'five_min', 'aging', 'carefree', 'owl', 'early_bird', 'weekend', 'friday', 'monday', 'evening_life', 'first_bitter'],
    cols: ['total', 'ok', 'mega', 'down', 'down9', 'cliff', 'crown', 'owl', 'early', 'weekend', 'friday', 'monday_down', 'evening', 'lunch',
      'five_min_cnt', 'aging_cnt', 'carefree_cnt'],
  },
  streaks: {
    feeds: ['win_streak', 'down_streak', 'down_10', 'hold_streak', 'hold_20', 'hold_50', 'double_joy', 'card_shark', 'mega_streak_7'],
    cols: ['win_run', 'down_run', 'hold_run', 'mega_run'],
  },
  levels: {
    feeds: ['enhance_100', 'enhance_150', 'enhance_200', 'transcend_deep', 'eclipse', 'codex_120', 'flawless_all', 'sword_and_pen', 'late_bloomer'],
    cols: ['max_lv', 'max_t', 'codex', 'lv100_cnt', 'has100'],
  },
  supply: {
    feeds: ['binge_500', 'supply_binge', 'supply_5000', 'supply_10000', 'supply_30000', 'morning_ration', 'midnight_snack'],
    cols: ['total', 'day_max', 'morning', 'midnight'],
  },
  transcend: {
    feeds: ['star_sea', 'transcend_300', 'transcend_1000', 'galaxy', 'meteor_shower', 'star_rain'],
    cols: ['total', 'day_max'],
  },
  daily: {
    feeds: ['checkin_30', 'checkin_100', 'checkin_365', 'longevity', 'mail_1000', 'big_eater', 'fast_courier'],
    cols: ['checkin', 'mail', 'mail_day', 'mail_fast'],
  },
  social: { feeds: ['friends_30', 'invite_1', 'invite_5', 'invite_20', 'invite_50'], cols: ['friends', 'invites'] },
  money: {
    feeds: ['time_gold', 'pay_first', 'pay_5', 'pay_20', 'pay_50', 'pay_200', 'pay_500', 'pay_1000', 'pay_2000'],
    cols: ['pay_sum', 'pay_cnt', 'reduced_ms'],
  },
  lg: {
    feeds: ['billionaire', 'dust_to_mountain', 'all_in', 'bottomless', 'dragon_hoard'],
    cols: ['dia_gained', 'dia_free', 'spend_day_max', 'led_peak10'],
  },
  f3: { feeds: ['david', 'triathlon'], cols: ['david', 'triathlon'] },
  melee: {
    feeds: ['melee_first_win', 'melee_30_win', 'melee_100_win', 'melee_top10', 'melee_podium', 'melee_podium_50', 'melee_30', 'iron_man', 'melee_comet',
      'melee_last', 'kong_line', 'paper_thin', 'king_return'],
    cols: ['joins', 'wins', 'second', 'podium', 'top10', 'last_place', 'second_last', 'comet', 'win_gap7'],
  },
  raid: {
    feeds: ['raid_strike', 'raid_strike_20m', 'raid_365', 'raid_1000', 'vanguard', 'night_watch', 'raid_volcano', 'raid_swamp', 'raid_orc',
      'raid_fallen', 'raid_temple', 'raid_kingdom', 'continent_sweep', 'raid_all_50'],
    cols: ['joins', 'max_dmg', 'vanguard', 'night', 'r_volcano', 'r_swamp', 'r_orc', 'r_fallen', 'r_temple', 'r_kingdom', 'all_uses'],
  },
  avatar: {
    feeds: ['initiation', 'rebirth', 'avatar_1000', 'avatar_50', 'two_mirrors', 'same_combo', 'disguise'],
    cols: ['cnt', 'genders', 'combo_max', 'combos', 'owned', 'first3'],
  },
  chatx: { feeds: ['chat_1000', 'chat_10000', 'night_talk', 'mention_100'], cols: ['chats', 'night_chats', 'mentions_got'] },
  social2: {
    feeds: ['welcome_crowd', 'school_founder', 'sprout_scout', 'surpassed', 'old_friend', 'sprout_keeper'],
    cols: ['ref_50', 'ref_over', 'ref_100', 'ref_champ', 'old_friends', 'sprout_friends'],
  },
  enh3: {
    feeds: ['reincarnation', 'phoenix', 'fire_play', 'perpetual', 'seven_falls', 'one_well', 'insomnia', 'all_nighter', 'commuter',
      'beginner_mind', 'lightning'],
    cols: ['enh_day_max', 'enh_day_run', 'night_day_max', 'insomnia_days', 'commuter_days', 'eq_max_cnt', 'seven_falls_ok', 'reinc_ok',
      'lightning_cnt', 'beginner_ok', 'phoenix_ok'],
  },
  flawless: { feeds: ['flawless_100', 'pure_way'], cols: ['flawless_ok', 'pure_ok'] },
  supply3: { feeds: ['fatalist', 'same_pull', 'three_meals'], cols: ['same_pull_ok', 'same_pull5_ok', 'meals_days'] },
  melee3: { feeds: ['melee_3streak', 'month_war', 'sprint'], cols: ['melee_day_run', 'melee_win_run', 'sprint_run'] },
  cross3: {
    feeds: ['raid_100days', 'full_course', 'fire_support', 'day_100_party', 'weekend_raid'],
    cols: ['raid_day_run', 'fire_support_cnt', 'weekend_raid_cnt', 'fullcourse_ok', 'day100_ok'],
  },
  conquest: {
    feeds: ['siege_30', 'assault_100', 'ram', 'wall', 'guardian_100', 'iron_wall', 'tax_collector', 'cq_defend_300', 'cq_tax_100'],
    cols: ['cq_attack', 'cq_attack_win', 'cq_defend_win', 'cq_tax'],
  },
  exped: {
    feeds: ['exp_first', 'exp_50', 'exp_200', 'exp_500', 'exp_1000', 'exp_all_regions', 'exp_crit_10', 'exp_crit_30', 'exp_crit_100', 'exp_four_slots', 'exp_six_slots'],
    cols: ['exp_claims', 'exp_regions', 'exp_crit', 'exp_enh_sum'],
  },
  tower: {
    feeds: ['tower_revive', 'tower_resonance', 'tower_flawless', 'tower_bare', 'tower_grit', 'tower_f10', 'tower_f60', 'tower_f100', 'tower_reroll30'],
    cols: ['tw_revive_wins', 'tw_reso_wins', 'tw_flawless_day', 'tw_bare_best', 'tw_grit', 'tw_best', 'tw_rerolls'],
  },
  // 최초 이정표는 행이 순위 목록이라 빈 결과(0행 = 순위 없음)가 중립이다.
  firsts: {
    feeds: ['first_enh500_1', 'first_enh500_2', 'first_enh500_3', 'first_sum20k_1', 'first_sum20k_2', 'first_sum20k_3', 'first_t30_1',
      'first_t30_2', 'first_t30_3', 'first_combat10m_1', 'first_combat10m_2', 'first_combat10m_3'],
    cols: [],
  },
  wbx: {
    feeds: ['wb_first', 'wb_50', 'wb_lead_10', 'wb_reveal', 'wb_lucky', 'wb_alliance', 'wb_last', 'wb_shield', 'wb_merc', 'wb_kind_ember_phoenix'],
    cols: ['wb_departs', 'wb_leads', 'wb_reveals', 'wb_lucky', 'wb_alliance', 'wb_last', 'wb_shield', 'wb_merc', 'wb_kind_ember'],
  },
  chron: { feeds: ['chron_10', 'chron_20', 'chron_head'], cols: ['chron_n', 'chron_head'] },
  // 그림자 거미 여왕(개인 월드보스, 2026-11-14) — 첫 토벌도 이 쿼리의 도전 수를 함께 읽는다.
  wbq: {
    feeds: ['wb_first', 'wb_kind_shadow_queen', 'wbq_rank1', 'wbq_rank1_3', 'wbq_top10', 'wbq_8m', 'wbq_dodge3', 'wbq_crit4', 'wbq_30'],
    cols: ['wbq_runs', 'wbq_rank1', 'wbq_top10', 'wbq_best', 'wbq_dodge_max', 'wbq_crit_max'],
  },
  // 오두룡 카르나스(길드 토벌 월드보스, 2026-12-04 14종) — 첫 토벌도 이 쿼리의 공격 수를 함께 읽는다.
  wbh: {
    feeds: ['wb_first', 'wb_kind_hydra_karnas', 'wbh_20', 'wbh_extra50', 'wbh_stop7', 'wbh_max', 'wbh_lostbig', 'wbh_counter10', 'wbh_five',
      'wbh_head_crown', 'wbh_head_ice', 'wbh_head_bolt', 'wbh_head_stone', 'wbh_head_wave', 'wbh_allheads'],
    cols: ['wbh_runs', 'wbh_extra_ok', 'wbh_stop7', 'wbh_max', 'wbh_lostbig', 'wbh_counters', 'wbh_parts',
      'wbh_head_crown', 'wbh_head_ice', 'wbh_head_bolt', 'wbh_head_stone', 'wbh_head_wave', 'wbh_allheads'],
  },
  // 보스별 출전 아바타(0268, 2027-01-02 분신술사) — 정해 둔 출전 아바타가 서로 다른 개수.
  sortie: { feeds: ['sortie_three'], cols: ['sortie_kinds'] },
};

/** 같은 컬럼의 0 행(firsts처럼 컬럼이 없으면 0행). */
function neutralRows(name: MetricQueryName): Record<string, number>[] {
  const cols = SKIPPABLE_QUERIES[name]?.cols ?? [];
  return cols.length ? [Object.fromEntries(cols.map((c) => [c, 0]))] : [];
}

/**
 * 보유 칭호로 건너뛸 쿼리 — 먹이는 영구 칭호를 **모두** 가졌을 때만. 잠긴 옛 보유(LEGACY_LOCKABLE)는 새 조건을 다시 채워야
 * 풀리므로 보유로 치지 않는다(지금은 칠관왕 하나이고 랭킹 쿼리라 원래 건너뛰지 않는다 — 방어용).
 */
function skippableFor(owned: ReadonlySet<string>): Set<MetricQueryName> {
  const out = new Set<MetricQueryName>();
  for (const name of METRIC_QUERY_NAMES) {
    const q = SKIPPABLE_QUERIES[name];
    if (q && q.feeds.every((c) => owned.has(c) && !LEGACY_LOCKABLE.has(c))) out.add(name);
  }
  return out;
}
/** 조건부 활성만 필요할 때(대표 장착 검증) — 영구 칭호용 쿼리를 전부 건너뛴다. activeConditionals는 이 쿼리들의 값을 읽지 않는다. */
const ALL_SKIPPABLE: ReadonlySet<MetricQueryName> = new Set(
  METRIC_QUERY_NAMES.filter((n) => SKIPPABLE_QUERIES[n] != null),
);

async function collectMetrics(
  userId: string,
  serverId: number,
  opts: { skip?: ReadonlySet<MetricQueryName>; statsReady?: boolean } = {},
): Promise<Metrics> {
  const skip = opts.skip ?? new Set<MetricQueryName>();
  const u = sql`${userId}::uuid`;
  const s = sql`${serverId}`;
  // 레이드 기록(raid_attacks·raids)은 탈퇴 때 보존되므로 **지금 캐릭터 생성 이후**만 센다(10-12 2차 검사 B-M1) — 같은 계정으로 재가입한
  // 캐릭터가 옛 레이드 실적과 칭호 지표를 이어받고, 탈퇴자의 랭킹 행이 되살아나던 것(월드보스 지표의 c.created_at 기준과 같다).
  const cAt = sql`(select c.created_at from characters c where c.user_id=${u} and c.server_id=${s})`;
  // 판정 출발점(loadJudgeBase)이 이미 ready를 읽었으면 다시 묻지 않는다.
  if (!opts.statsReady) await ensureEnhanceStats(userId, serverId);

  // ⚠ 이름 순서는 아래 배열 **순서와 1:1**이다. 중간에 쿼리를 끼워 넣고 이름을 끝에 붙이면
  //   그 뒤 전부가 밀려 엉뚱한 결과를 읽는다 — 2026-08-19에 lg·gh·f3가 그렇게 어긋나
  //   순위·다이아·길드·채팅·스트릭 지표가 통째로 오판정됐다(랭킹 1위인데 칭호 비활성,
  //   다이아 90만인데 '빈털터리' 활성). 아래 assertMetricShape가 재발을 잡는다.
  const thunks: (() => Promise<unknown>)[] = [
    // 강화 횟수·시간대 — 누적 표(0219). 정의는 enhance_stats_next.
    () => db.execute(enhCountsSql(u, s)),
    // 같은 결과 최장 연속 — 누적 표(0219).
    () => db.execute(enhRunsSql(u, s)),
    // 장비 레벨·초월·도감·장비별 특수
    () => db.execute(sql`
      select coalesce(max(max_enhance_level),0)::int as max_lv,
             coalesce(max(max_transcend_level),0)::int as max_t,
             -- 도감 분자는 **활성 카탈로그만** — catalog_total(where active)·/me 게이지와 분모/분자
             -- 기준 통일(적대 검수 3: 무기 교체로 퇴역 아이템 보유자가 "전부 수집"을 조기 성립).
             count(distinct catalog_item_id) filter (where exists(
               select 1 from catalog_items ci where ci.id=catalog_item_id and ci.active))::int as codex,
             count(*) filter (where max_enhance_level >= 100)::int as lv100_cnt,
             coalesce(max(case when max_enhance_level >= 100 then 1 else 0 end),0)::int as has100
      from user_equipment where user_id=${u} and server_id=${s}
    `),
    // 보급
    () => db.execute(sql`
      select count(*)::int as total,
             coalesce(max(cnt),0)::int as day_max,
             count(*) filter (where extract(hour from created_at ${sql.raw(KST)}) < 9)::int as morning,
             count(*) filter (where extract(hour from created_at ${sql.raw(KST)}) < 2)::int as midnight
      from (
        select created_at,
               count(*) over (partition by date(created_at ${sql.raw(KST)})) cnt
        from supply_open_logs where user_id=${u} and server_id=${s}
      ) t
    `),
    // 초월
    () => db.execute(sql`
      select count(*)::int as total, coalesce(max(cnt),0)::int as day_max
      from (select count(*) cnt from transcend_logs where user_id=${u} and server_id=${s}
            group by date(created_at ${sql.raw(KST)})) d
    `),
    // 출석·우편
    () => db.execute(sql`
      select coalesce((select total_claimed_count from user_checkin_state where user_id=${u} and server_id=${s}),0)::int as checkin,
             (select count(*)::int from mail_claim_logs where user_id=${u} and server_id=${s}) as mail,
             coalesce((select max(cnt) from (select count(*) cnt from mail_claim_logs where user_id=${u} and server_id=${s} group by date(claimed_at ${sql.raw(KST)})) d),0)::int as mail_day,
             -- fast_claim은 수령 시점 박제(0171) — 우편 30일 삭제로 join이 끊겨도 진행도 보존
             -- + 서버 필터(둘 다 2026-08-25 칭호 감사 발견 1).
             (select count(*)::int from mail_claim_logs
               where user_id=${u} and server_id=${s} and fast_claim) as mail_fast
    `),
    // 소셜
    () => db.execute(sql`
      select (select count(*)::int from friend_links where status='accepted' and server_id=${s}
                and (requester_id=${u} or addressee_id=${u})) as friends,
             -- CBT 초대 실적 합산(2026-08-07 확정) — 컷오버는 referral_attributions를 이월하지
             -- 않지만(보상만 우편 재지급), 초대는 진행도가 아닌 '전파 기여'라 칭호 실적으로 인정.
             -- 단순 카운트 칭호(invite_1/5/20/50)만 해당 — 조건부(ref_50/100/champ/over)는
             -- 초대받은 유저의 정식 서버 진행도 기준이라 합산하지 않는다(설계 의도).
             (select count(*)::int from referral_attributions where referrer_user_id=${u})
               + coalesce((select invite_count from cbt_carryover where user_id=${u}), 0) as invites
    `),
    // 결제·시간 단축 — 누적 결제 금액(pay_*)은 서버 무관 **계정 단위**가 의도다(조건 문구도 서버를
    // 언급하지 않는다, 감사 M4). iap_orders에 server_id는 있다 — 순위형 top_patron만 서버별(위 sums).
    // 환불 제외(2026-08-22 사용자 확정) — 결제→환불 반복으로 실비용 0에 후원 칭호·결제
    // 랭킹을 만드는 어뷰징 차단. 기획득 영구 칭호는 원장 원칙상 잔존(어뷰저는 운영 제재).
    () => db.execute(sql`
      select coalesce((select sum(amount_krw)::bigint from iap_orders where user_id=${u} and status = 'paid'),0) as pay_sum,
             (select count(*)::int from iap_orders where user_id=${u} and status = 'paid') as pay_cnt,
             coalesce((select sum(reduced_ms)::bigint from gem_time_reductions where user_id=${u} and server_id=${s}),0) as reduced_ms
    `),
    /**
     * 다이아 이력 — diamond_ledger(0159) 도입으로 판정이 가능해진 재화 계열(2026-08-12).
     *
     * ⚠ 소비 합계는 **원장만으로는 틀린다**. 강화 시간단축(enhance_reduce)은 하루 60건 규모라
     * 의도적으로 원장에서 빠져 있고(ledger.ts LEDGER_SKIP_REASONS) 같은 정보가
     * gem_time_reductions에 남는다 — 두 소스를 합쳐야 실제 소비액이 된다.
     *
     * 무료 수급은 유료 유입(iap·유료 패스 보상)과 **환불 반환**을 뺀 것. 환불은 되돌려받은
     * 것이지 새로 수급한 게 아니라 '티끌 모아 태산'의 취지에 맞지 않는다.
     *
     * ⚠ 소비 쪽에서도 refund_clawback(결제 환불 시 지급분 회수)을 뺀다. 이건 유저가 쓴 게 아니라
     * 우리가 되가져간 것이다. 빼지 않으면 "10만원 패키지 결제 후 환불"만으로 실소비 0인 계정에
     * 올인(하루 10만 소비)이 붙는다 — 실제로 스테이징 테스트 계정의 일일 최대 소비 11,100이
     * 전액 이 회수분이었다(2026-08-12 재검증에서 발견).
     *
     * ⚠ 아직 원장에 안 남는 지출이 하나 더 있다 — 닉네임 변경(첫 변경 무료, 이후 300💎)이
     * 지갑 헬퍼를 거치지 않고 raw UPDATE로 깎는다. 그만큼 소비가 과소 집계된다(별건으로 남김).
     *
     * from 절 없이 스칼라 서브쿼리만 쓴다 — 원장 행이 0인 신규 유저도 한 행을 돌려받아야 한다.
     */
    () => db.execute(sql`
      -- 현 캐릭터 생성 이후로 한정(2026-08-13) — diamond_ledger는 탈퇴 후에도 보존되는 결제
      -- 감사 원장이라(withdraw.ts WITHDRAW_PRESERVED), 스코프 없이는 탈퇴·재가입 유저가
      -- 전생 획득으로 백만장자를 즉시 재발견한다. '재가입=새 시작' 원칙에 맞춘다.
      with birth as (
        select coalesce((select created_at from characters
          where user_id=${u} and server_id=${s}), '-infinity'::timestamptz) as t0
      )
      select
        -- 환불 반환(avatar_refund·emblem_refund)은 '획득'이 아니다 — 아바타 생성→거절 루프로
        -- 누적 획득을 부풀릴 수 있어 dia_free와 같은 기준으로 뺀다.
        coalesce((select sum(delta) from diamond_ledger where user_id=${u} and server_id=${s} and delta > 0
                    and reason not in ('avatar_refund','emblem_refund','raid_open_refund')
                    and created_at >= (select t0 from birth)),0)::bigint as dia_gained,
        coalesce((select sum(delta) from diamond_ledger where user_id=${u} and server_id=${s} and delta > 0
                    and reason not in ('iap','battlepass_premium','point_exchange_mileage','avatar_refund','emblem_refund','raid_open_refund')
                    and created_at >= (select t0 from birth)),0)::bigint as dia_free,
        coalesce((select max(t) from (
          select sum(v) as t from (
            select (created_at ${sql.raw(KST)})::date as d, -delta as v
              from diamond_ledger where user_id=${u} and server_id=${s} and delta < 0
                and reason <> 'refund_clawback'
                and created_at >= (select t0 from birth)
            union all
            select (created_at ${sql.raw(KST)})::date, gems_spent
              from gem_time_reductions where user_id=${u} and server_id=${s}
            union all
            -- 예치 환불(아바타 생성 거절·문양 실패)은 같은 날의 예치 지출을 상쇄한다 — 안 빼면
            -- 하루 10건 거절만으로 실소비 0인 계정에 큰손(1만 소비)이 선다(2026-08-12 재재검증).
            -- 잔여 오차: 환불이 자정을 넘거나(생성 ~8분이라 하루 최대 1건) 운영자가 며칠 뒤
            -- 환불하면 지출일이 상쇄 없이 남는다. 전자는 최대 1건(≤1,500)이라 단독으로 임계에
            -- 못 미치고, 후자는 운영자 개입이 전제라 허용한다. 상쇄만 있는 날은 합이 음수가
            -- 되는데 max가 무시하므로 무해하다.
            select (created_at ${sql.raw(KST)})::date, -delta
              from diamond_ledger where user_id=${u} and server_id=${s} and delta > 0
                and reason in ('avatar_refund','emblem_refund','raid_open_refund')
                and created_at >= (select t0 from birth)
          ) x group by d) y),0)::bigint as spend_day_max,
        -- 10일 창 **최저 잔액** 복원(자린고비, 2026-08-21 문구 개정 "지출 있어도 유지 인정") —
        -- 어느 시점의 잔액 = 현재 잔액 − (그 시점 이후 델타 합). 창 내 최저 잔액 = 현재 −
        -- max(최근 k건 델타 누적합, k=1..N). k=0(변동 없음 = 현재 잔액)은 TS에서 max(…, 0).
        -- 원장(0159)은 enhance_reduce를 기록하지 않으므로(LEDGER_SKIP_REASONS) 그 지출은
        -- gem_time_reductions에서 음수 델타로 합류시켜야 등식이 성립한다 — 빼먹으면 복원
        -- 잔액이 실제보다 낮아져 단축을 쓰는 유저가 구조적으로 오탈락한다(적대 검수 3).
        coalesce((select max(w.s) from (
          select sum(delta) over (order by created_at desc, seq desc
            rows between unbounded preceding and current row) as s
          from (
            select delta, created_at, id as seq from diamond_ledger
              where user_id=${u} and server_id=${s} and created_at >= now() - interval '10 days'
            union all
            select -gems_spent, created_at, id from gem_time_reductions
              where user_id=${u} and server_id=${s} and created_at >= now() - interval '10 days'
          ) ev
        ) w),0)::bigint as led_peak10
    `),
    /** 길드 이력 — guild_audit_log의 join/leave는 actor_user_id 기준(가입·탈퇴 주체). */
    () => db.execute(sql`
      select
        (exists(
          select 1 from guild_audit_log l
          join guild_audit_log j on j.guild_id = l.guild_id and j.actor_user_id = l.actor_user_id
            and j.action = 'join' and j.created_at > l.created_at
          where l.action = 'leave' and l.actor_user_id = ${u} and l.server_id = ${s}
        ))::int as homecoming,
        -- 마지막 이탈 시각 = 자진 탈퇴·추방(guild_leave_log) ∪ 해산 여파(audit disband, target=me)의
        -- 최댓값. leave_log 하나로는 안 된다 — audit의 'leave'는 actor 기준이라 추방·해산 피해자가
        -- 빠지고(2026-08-12 재검증), leave_log는 추방까지는 담지만 **해산 멤버는 CASCADE로 지워져
        -- 어디에도 없었다**(재재검증에서 발견 → disband.ts가 멤버별 audit 행을 남기도록 보강).
        -- 해산 멤버를 leave_log에 넣는 선택은 안 된다 — 그 테이블은 24h 재가입 잠금의 근거다.
        coalesce(extract(epoch from (now() - greatest(
          (select max(left_at) from guild_leave_log where user_id = ${u} and server_id = ${s}),
          (select max(created_at) from guild_audit_log
             where target_user_id = ${u} and server_id = ${s} and action = 'disband')
        ))) / 86400, -1)::float as since_leave,
        -- 골목대장 — 내 거주 구역 주민 중 전투력 1위인 동안. 거주지가 없으면 대상 아님.
        (exists(
          select 1 from characters me
          where me.user_id = ${u} and me.server_id = ${s} and me.residence_zone_id is not null
            and exists(select 1 from leaderboard_ranks lm
                       where lm.user_id = me.user_id and lm.server_id = ${s} and lm.metric = 'combat')
            and not exists(
              select 1 from characters c2
              join leaderboard_ranks l2 on l2.user_id = c2.user_id and l2.server_id = ${s} and l2.metric = 'combat'
              where c2.server_id = ${s} and c2.residence_zone_id = me.residence_zone_id
                and l2.value > (select value from leaderboard_ranks
                                where user_id = me.user_id and server_id = ${s} and metric = 'combat'))
        ))::int as alley_boss
    `),
    /** 다윗(대난투 하위 CP로 3위 이내)·철인 3종(하루에 레이드·대난투·점령전 모두). */
    () => db.execute(sql`
      select
        (exists(
          select 1 from melee_participants p
          -- revealed 필터 — computed 단계(23:00~24:00/09~10시) 결과 유출 방지(감사 2026-08-25 발견 5).
          join melee_battles b on b.id = p.battle_id and b.server_id = ${s} and b.status = 'revealed'
          where p.user_id = ${u} and p.final_rank <= 3
            and (select count(*) from melee_participants q
                   where q.battle_id = p.battle_id and q.cp_snapshot < p.cp_snapshot) * 2
                < (select count(*) from melee_participants r where r.battle_id = p.battle_id)
        ))::int as david,
        -- 철인 3종 — "참여" 정의를 다른 판정과 통일(감사 L4): 레이드=실제 공격일(r_joins과 동일 원천),
        -- 점령전=전투가 성립한 배치(무공격 배치 제외 — 점령전 4차 판정 블록과 동일 원칙).
        (exists(
          select 1 from (
            select (ra.created_at ${sql.raw(KST)})::date as d
              from raid_attacks ra join raids r on r.id = ra.raid_id and r.server_id = ${s}
              where ra.user_id = ${u} and ra.created_at >= ${cAt}
            intersect
            select b.battle_date from melee_participants mp
              join melee_battles b on b.id = mp.battle_id and b.server_id = ${s}
              where mp.user_id = ${u}
            intersect
            select gd.battle_kst_day from guild_battle_deployments gd
              join conquest_battles cb on cb.zone_id = gd.zone_id
                and cb.battle_kst_day = gd.battle_kst_day and cb.published_at is not null
              where gd.user_id = ${u} and gd.server_id = ${s}
          ) t
        ))::int as triathlon
    `),
    // 대난투
    () => db.execute(sql`
      with p as (
        select mp.final_rank, mb.participant_count, mb.battle_date,
               row_number() over (order by mb.battle_date) as nth
        from melee_participants mp join melee_battles mb on mb.id=mp.battle_id
        where mp.user_id=${u} and mb.server_id=${s} and mb.status='revealed'
      )
      select count(*)::int as joins,
             count(*) filter (where final_rank=1)::int as wins,
             count(*) filter (where final_rank=2)::int as second,
             count(*) filter (where final_rank<=3)::int as podium,
             count(*) filter (where final_rank <= greatest(1, (participant_count+9)/10))::int as top10,
             count(*) filter (where final_rank=participant_count)::int as last_place,
             count(*) filter (where final_rank=participant_count-1)::int as second_last,
             count(*) filter (where final_rank=1 and nth<=10)::int as comet,
             coalesce((select count(*) from (
               select battle_date, lag(battle_date) over (order by battle_date) prev
               from p where final_rank=1) w
               where prev is not null and battle_date - prev > 7),0)::int as win_gap7
      from p
    `),
    // 레이드
    () => db.execute(sql`
      select count(distinct ra.raid_id)::int as joins,
             coalesce(max(ra.damage),0)::bigint as max_dmg,
             -- 선봉장 = 그 레이드의 **전체 최초** 공격이 나인 레이드 수. ra.seq는 "내 n번째 공격"이라
             -- seq=1은 참여 수와 동치였다(감사 H4) — 레이드별 최초 공격자(min id)로 판정한다.
             -- 내가 공격한 레이드에서만 출발한다(2026-11-06 업데이트 18) — 종전엔 서버의 레이드 **전부**에 lateral 조회를
             -- 돌렸다(프로덕션 수천 건). 뜻은 같다: 첫 공격이 나이고 그 시각이 cAt 이후면 그 레이드는 반드시 내 공격 집합에 있다.
             (select count(*)::int
                from (select distinct ra3.raid_id from raid_attacks ra3
                       where ra3.user_id=${u} and ra3.created_at >= ${cAt}) mine
                join raids r2 on r2.id = mine.raid_id and r2.server_id=${s}
                join lateral (select a.user_id, a.created_at from raid_attacks a where a.raid_id=mine.raid_id
                              order by a.id limit 1) fa on true
                where fa.user_id=${u} and fa.created_at >= ${cAt}) as vanguard,
             count(*) filter (where extract(hour from ra.created_at ${sql.raw(KST)}) < 6)::int as night,
             count(distinct ra.raid_id) filter (where r.boss_code='dragon_west')::int as r_volcano,
             count(distinct ra.raid_id) filter (where r.boss_code='slime_king')::int as r_swamp,
             count(distinct ra.raid_id) filter (where r.boss_code='orc_chief')::int as r_orc,
             count(distinct ra.raid_id) filter (where r.boss_code='fallen_angel')::int as r_fallen,
             count(distinct ra.raid_id) filter (where r.boss_code='stone_golem')::int as r_temple,
             count(distinct ra.raid_id) filter (where r.boss_code='gold_griffin')::int as r_kingdom,
             -- 남은 공격 한 번에(2026-11-25 몰아치기) — 한 요청이 한 트랜잭션에서 여러 줄을 넣어 created_at(트랜잭션 시각)이 같다.
             -- 1번 공격은 매번 다른 트랜잭션이라 같은 시각 2줄 이상 묶음 = '한 번에' 1회.
             (select count(*)::int from (
                select 1 from raid_attacks ra4 join raids r4 on r4.id=ra4.raid_id and r4.server_id=${s}
                where ra4.user_id=${u} and ra4.created_at >= ${cAt}
                group by ra4.raid_id, ra4.created_at having count(*) >= 2) g) as all_uses
      from raid_attacks ra join raids r on r.id=ra.raid_id
      where ra.user_id=${u} and r.server_id=${s} and ra.created_at >= ${cAt}
    `),
    // 아바타 — "생성 N회" 계열은 **누적 이력**(profile_generation_jobs, 수락분) 기준.
    // 종전 user_profiles(현재 보유) 기준은 ① cond("생성")와 불일치 ② 삭제 시 카운트 후퇴
    // ③ 보유 캡 98과 충돌해 rebirth(100)·avatar_1000이 영구 불가였다(2026-08-21 사용자 지적).
    // 보유 기준 칭호(avatar_50 "50개 보유")만 owned로 분리.
    () => db.execute(sql`
      select (select count(*)::int from profile_generation_jobs
               where user_id=${u} and server_id=${s} and status='accepted') as cnt,
             (select count(distinct options->>'gender')::int from profile_generation_jobs
               where user_id=${u} and server_id=${s} and status='accepted') as genders,
             coalesce((select max(c) from (select count(*) c from profile_generation_jobs
               where user_id=${u} and server_id=${s} and status='accepted'
               group by equipment_snapshot::text) t),0)::int as combo_max,
             (select count(distinct equipment_snapshot::text)::int from profile_generation_jobs
               where user_id=${u} and server_id=${s} and status='accepted') as combos,
             (select count(*)::int from user_profiles
               where user_id=${u} and server_id=${s}
                 and coalesce((options->>'isDefault')::boolean,false) is false) as owned,
             -- 입문식 — "가입 3일 안에"는 **이력** 판정(감사 2026-08-25 발견 3: 현재 경과일 게이트는
             -- 4일차 이후 첫 칭호 화면 진입 시 영구 미발견). 수락(지급)된 잡의 생성 시각 기준.
             (select exists(select 1 from profile_generation_jobs j
                where j.user_id=${u} and j.server_id=${s} and j.user_profile_id is not null
                  -- 기준 = **그 서버 캐릭터 생성 시각**(2026-09-21 F9). 계정 가입일(profiles)을 보면 기존 계정은
                  -- 새 서버에서 이 칭호를 영영 못 얻는다. 100일차 지표(day100_ok)도 characters.created_at 기준이다.
                  and j.created_at <= (select c.created_at from characters c
                                        where c.user_id=${u}::uuid and c.server_id=${s}) + interval '3 days'))::int as first3
    `),
    // 기타 — 가입 경과·도전과제·해방
    () => db.execute(sql`
      select coalesce(extract(day from now() - (select created_at from characters where user_id=${u} and server_id=${s}))::int,0) as days,
             (select count(*)::int from challenge_claims where user_id=${u} and server_id=${s}) as challenge_claims,
             (select count(*)::int from codex_champions where user_id=${u} and server_id=${s} and rank<=3) as liberated,
             (select count(*)::int from codex_champions where user_id=${u} and server_id=${s} and rank=1) as champions,
             (select count(*)::int from codex_champions cc join catalog_items ci on ci.id=cc.catalog_item_id
               where cc.user_id=${u} and cc.server_id=${s} and cc.rank<=3 and ci.slot='weapon') as lib_weapons,
             -- +100 "최초 도달" 시각은 로그가 정본(max_enhance_reached_at은 신기록마다 갱신되는 파생값이라
             -- blitz 영구 미획득·late_bloomer 오활성을 냈다, 감사 2026-08-25 발견 2) — 로그에서 누적한 first100_at.
             ${first100DaysSql(u, s)} as first100_days,
             (select count(*)::int from catalog_items where active) as catalog_total,
             -- 거주·아바타·기부·집행관 이력(0166) — 캐릭터 행 1개에서 한 번에.
             -- 거주/아바타 경과는 대상이 실제로 있을 때만(백필이 created_at을 채워 두므로 게이트 필수).
             coalesce((select case when residence_zone_id is not null
               then extract(day from now() - residence_since)::int else 0 end
               from characters where user_id=${u} and server_id=${s}),0) as res_days,
             coalesce((select residence_move_count from characters where user_id=${u} and server_id=${s}),0) as res_moves,
             coalesce((select jsonb_array_length(visited_regions) from characters where user_id=${u} and server_id=${s}),0) as regions_lived,
             coalesce((select case when active_profile_id is not null
               then extract(day from now() - active_profile_since)::int else 0 end
               from characters where user_id=${u} and server_id=${s}),0) as avatar_days,
             coalesce((select guild_donation_count from characters where user_id=${u} and server_id=${s}),0) as donate_cnt,
             -- 아바타 보관함 늘린 칸(0 또는 10의 배수) — 환영술사(300칸 한도, 10-16)는 보유 수가 아니라 **한도** 기준.
             coalesce((select avatar_slot_bonus from characters where user_id=${u} and server_id=${s}),0) as slot_bonus,
             coalesce((select jsonb_array_length(executor_zone_history) from characters where user_id=${u} and server_id=${s}),0) as exec_zones
    `),
    // 랭킹(판정 2차) — 리더보드 카운터 기준 지표별 내 값·순위. 행 없는 지표는 TS에서 9999 처리.
    () => db.execute(sql`
      select m.metric, m.value::bigint as value,
             (select count(*)+1 from leaderboard_ranks lr
               where lr.server_id=${s} and lr.metric=m.metric and lr.value > m.value)::int as pos
      from leaderboard_ranks m where m.server_id=${s} and m.user_id=${u}
    `),
    // 재화·결제 순위(판정 2차) — 다이아 현재값·서버 순위, 누적 결제 순위
    // 결제 **순위**(top_patron)는 서버별(2026-09-21 F8) — 순위 칭호는 전부 서버 기준인데 이것만 전 서버
    // 1명이었다(칭호는 서버별, 2026-08-07 결정). 누적 결제 **금액** 칭호(pay_*)는 계정 단위 그대로.
    () => db.execute(sql`
      with sums as (select io.user_id, sum(io.amount_krw) t from iap_orders io
                    where io.status = 'paid' and io.server_id = ${s} group by 1) -- 환불 제외(2026-08-22)
      select coalesce(c.diamond::bigint,0) as dia,
             case when c.user_id is null then 9999
                  else (select count(*)+1 from characters c2
                        where c2.server_id=${s} and c2.diamond > c.diamond)::int end as dia_rank,
             (select count(*)::int from sums s2 where s2.t > coalesce((select t from sums where user_id=${u}),0)) + 1 as pay_rank,
             (exists(select 1 from sums where user_id=${u}))::int as has_pay
      from (select 1) one left join characters c on c.user_id=${u} and c.server_id=${s}
    `),
    // 길드(판정 2차) — 소속 일수·창설자(최초 가입자)·길드 xp 순위
    () => db.execute(sql`
      select extract(day from now()-gm.joined_at)::int as gdays,
             (gm.role='leader')::int as gleader,
             (gm.role='vice')::int as gvice,
             (gm.joined_at = (select min(joined_at) from guild_members g2 where g2.guild_id=g.id))::int as founder,
             -- 길드 순위 = (level, xp) 사전식 — guilds.xp는 레벨업 시 임계 차감된 "잔여 XP"라
             -- 단독 비교 시 갓 레벨업한 상위 길드가 밀린다(2026-08-25 명가 오활성 버그).
             (select count(*)+1 from guilds g3 where g3.server_id=${s}
                and (g3.level > g.level or (g3.level = g.level and g3.xp > g.xp)))::int as grank,
             (select count(*) from guild_members g4 where g4.guild_id=g.id and g4.server_id=${s})::int as gsize,
             g.level::int as glevel
      from guild_members gm join guilds g on g.id=gm.guild_id
      where gm.user_id=${u} and gm.server_id=${s}
    `),
    // 채팅(판정 2차) — 누적·심야·멘션 수신(구 string[] 멘션은 미집계 허용)
    () => db.execute(sql`
      select (select count(*)::int from chat_messages where user_id=${u} and server_id=${s}) as chats,
             (select count(*)::int from chat_messages where user_id=${u} and server_id=${s}
               and extract(hour from created_at ${sql.raw(KST)}) < 6) as night_chats,
             (select count(*)::int from chat_messages cm where cm.server_id=${s} and cm.mentions @>
               (select jsonb_build_array(jsonb_build_object('c', public_code)) from profiles where id=${u})) as mentions_got
    `),
    // 소셜 2차 — 추천 유저 성장·추월, 오래된 친구, 새싹 친구
    () => db.execute(sql`
      select (select count(*)::int from referral_attributions ra where ra.referrer_user_id=${u}
               and exists(select 1 from user_equipment ue where ue.user_id=ra.new_user_id
                 and ue.server_id=${s} and ue.max_enhance_level>=50)) as ref_50,
             (select count(*)::int from referral_attributions ra
               join leaderboard_ranks lr on lr.user_id=ra.new_user_id and lr.server_id=${s} and lr.metric='combat'
               where ra.referrer_user_id=${u} and lr.value > coalesce((select value from leaderboard_ranks
                 where server_id=${s} and user_id=${u} and metric='combat'),0)) as ref_over,
             (select count(*)::int from referral_attributions ra where ra.referrer_user_id=${u}
               and exists(select 1 from user_equipment ue where ue.user_id=ra.new_user_id
                 and ue.server_id=${s} and ue.max_enhance_level>=100)) as ref_100,
             (select count(*)::int from referral_attributions ra where ra.referrer_user_id=${u}
               and exists(select 1 from melee_participants mp join melee_battles mb on mb.id=mp.battle_id
                 where mp.user_id=ra.new_user_id and mb.server_id=${s} and mb.status='revealed'
                   and mp.final_rank=1)) as ref_champ,
             -- updated_at = 수락 시각 — friend_links는 수락 전이 외에 UPDATE가 없다(2026-08-21 확인).
             -- created_at은 "요청 생성" 시각이라 오히려 부정확(감사 L2 검토 결과 현행 유지).
             (select count(*)::int from friend_links fl where fl.server_id=${s} and fl.status='accepted'
               and (fl.requester_id=${u} or fl.addressee_id=${u})
               and fl.updated_at <= now() - interval '90 days') as old_friends,
             (select count(*)::int from friend_links fl
               join characters c on c.server_id=${s}
                 and c.user_id = case when fl.requester_id=${u} then fl.addressee_id else fl.requester_id end
               where fl.server_id=${s} and fl.status='accepted' and (fl.requester_id=${u} or fl.addressee_id=${u})
                 and c.created_at >= fl.updated_at - interval '7 days') as sprout_friends
    `),
    // 스트릭 2차 — 출석/레이드 현재 연속일(gaps & islands), 최근 20회 무하락, 어제 1위 4종
    // 어제 보급 1위는 서버×날짜 캐시(open-top.ts, 10-12)에서 — 판정마다 보급 로그 전체를 훑던 자리.
    async () => {
      const [openTop, raidTop] = await Promise.all([yesterdayOpenTop(serverId), yesterdayRaidTop(serverId)]);
      return db.execute(sql`
      with cd as (select distinct kst_day::date dd from checkin_claim_logs where user_id=${u} and server_id=${s}),
           cruns as (select dd, dd - (row_number() over (order by dd))::int as g from cd),
           ccur as (select count(*)::int len, max(dd) mx from cruns
                    where g = (select g from cruns order by dd desc limit 1)),
           rd as (select distinct (ra.created_at ${sql.raw(KST)})::date dd
                  from raid_attacks ra join raids r on r.id=ra.raid_id
                  where ra.user_id=${u} and r.server_id=${s} and ra.created_at >= ${cAt}),
           rruns as (select dd, dd - (row_number() over (order by dd))::int as g from rd),
           rcur as (select count(*)::int len, max(dd) mx from rruns
                    where g = (select g from rruns order by dd desc limit 1)),
           today as (select (now() ${sql.raw(KST)})::date d)
      select coalesce((select case when mx >= (select d from today) - 1 then len else 0 end from ccur),0) as checkin_streak,
             coalesce((select case when mx >= (select d from today) - 1 then len else 0 end from rcur),0) as raid_streak,
             ${clean20Sql(u, s)} as clean20,
             coalesce((select (mp.final_rank=1)::int from melee_participants mp
               join melee_battles mb on mb.id=mp.battle_id
               where mp.user_id=${u} and mb.server_id=${s} and mb.status='revealed'
                 and mb.battle_date = (select d from today) - 1),0) as y_melee_win,
             coalesce((select (mp.final_rank=mb.participant_count)::int from melee_participants mp
               join melee_battles mb on mb.id=mp.battle_id
               where mp.user_id=${u} and mb.server_id=${s} and mb.status='revealed'
                 and mb.battle_date = (select d from today) - 1),0) as y_melee_last,
             coalesce((${raidTop}::uuid = ${u})::int, 0) as y_raid_top,
             coalesce((${openTop}::uuid = ${u})::int, 0) as y_open_top
    `);
    },
    // 강화 심화(판정 3차) — 일단위·연속일·심야/출퇴근·장비별 누적·순서 조건. 누적 표(0219).
    () => db.execute(enhDeepSql(u, s)),
    // 무하락 90→100(정밀) + 무단축 +50(보석 단축 이력 대조) — 누적 표(0219).
    () => db.execute(enhEquipSql(u, s)),
    // 보급 심화 — 3연속 동일·5연속 동일·하루 3슬롯 일수.
    // 세 갈래를 따로 읽는다(2026-12-11 렉 점검) — 종전엔 한 CTE를 세 번 참조해 보급 기록 전체(많으면 16만 건)에 창 함수를
    // 계산·저장한 뒤 다시 읽었다. 따로 두면 '있는가' 판정은 (user_id, server_id, id) 인덱스 순서로 흐르다 찾는 즉시 멈추고,
    // 끼니 일수는 정렬 대신 (날짜, 슬롯) 해시로 센다. 결과는 같다(프로덕션 255명 대조 차이 0).
    () => db.execute(sql`
      select
        (select exists(select 1 from (
            select catalog_item_id cid, lag(catalog_item_id) over w p1, lag(catalog_item_id, 2) over w p2
            from supply_open_logs where user_id=${u} and server_id=${s} window w as (order by id)) t
          where cid=p1 and cid=p2))::int as same_pull_ok,
        (select exists(select 1 from (
            select catalog_item_id cid, lag(catalog_item_id) over w p1, lag(catalog_item_id, 2) over w p2,
                   lag(catalog_item_id, 3) over w p3, lag(catalog_item_id, 4) over w p4
            from supply_open_logs where user_id=${u} and server_id=${s} window w as (order by id)) t
          where cid=p1 and cid=p2 and cid=p3 and cid=p4))::int as same_pull5_ok,
        (select count(*)::int from (
            select dd from (select distinct (created_at ${sql.raw(KST)})::date dd, slot from supply_open_logs
                            where user_id=${u} and server_id=${s}) x
            group by dd having count(*)=3) t) as meals_days
    `),
    // 대난투 심화 — 연속 참가일·연속 우승일
    () => db.execute(sql`
      with p as (select mb.battle_date dd, mp.final_rank, mb.participant_count
                 from melee_participants mp join melee_battles mb on mb.id=mp.battle_id
                 where mp.user_id=${u} and mb.server_id=${s} and mb.status='revealed')
      select
        coalesce((select max(len) from (select count(*) len from (
            select dd - (row_number() over (order by dd))::int g from (select distinct dd from p) d) r
          group by g) x),0)::int as melee_day_run,
        coalesce((select max(len) from (select count(*) len from (
            select dd - (row_number() over (order by dd))::int g
            from (select distinct dd from p where final_rank=1) d) r
          group by g) x),0)::int as melee_win_run,
        coalesce((select max(len) from (
          select count(*) len from (
            select nth - row_number() over (order by nth) g
            from (select row_number() over (order by dd) nth,
                         (final_rank <= greatest(1, (pc+9)/10)) top10
                  from (select dd, final_rank, participant_count pc from p) q) t where top10) r
          group by g) x),0)::int as sprint_run
    `),
    // 교차 — 레이드 최장 연속일·친구 합동 레이드·풀코스·가입 100일째 활동.
    // 친구 합동은 친구 목록(fr)을 먼저 뽑아 친구들의 레이드 id와 맞춘다(2026-12-11 렉 점검) — 종전엔 OR 조건 친구 조인 때문에
    // 내 레이드의 공격 전체를 해시로 만들었다(무거운 유저 350ms). 풀코스는 보급 기록 전체의 날짜 대신 레이드 날(rd)에서 출발해
    // 그날 보급이 있었는지를 날짜 범위로 묻는다. 결과는 같다(프로덕션 255명 대조 차이 0).
    () => db.execute(sql`
      with rd as (select distinct (ra.created_at ${sql.raw(KST)})::date dd
                  from raid_attacks ra join raids r on r.id=ra.raid_id
                  where ra.user_id=${u} and r.server_id=${s} and ra.created_at >= ${cAt}),
           fr as (select addressee_id f from friend_links where server_id=${s} and status='accepted' and requester_id=${u}
                  union
                  select requester_id from friend_links where server_id=${s} and status='accepted' and addressee_id=${u})
      select
        coalesce((select max(len) from (select count(*) len from (
            select dd - (row_number() over (order by dd))::int g from rd) r group by g) x),0)::int as raid_day_run,
        (select count(distinct ra.raid_id)::int from raid_attacks ra
           join raids r on r.id=ra.raid_id
           where ra.user_id=${u} and r.server_id=${s} and ra.created_at >= ${cAt}
             and ra.raid_id in (select ra2.raid_id from raid_attacks ra2 where ra2.user_id in (select f from fr))) as fire_support_cnt,
        (select count(distinct ra.raid_id)::int from raid_attacks ra join raids r on r.id=ra.raid_id
           where ra.user_id=${u} and r.server_id=${s} and ra.created_at >= ${cAt}
             and extract(isodow from ra.created_at ${sql.raw(KST)}) in (6,7)) as weekend_raid_cnt,
        -- 강화일은 날짜 범위로 묻는다(0219 — 로그 전체의 날짜를 뽑지 않는다).
        (select exists(
           select 1
           from rd
           join (select distinct mb.battle_date dd from melee_participants mp
                 join melee_battles mb on mb.id=mp.battle_id
                 where mp.user_id=${u} and mb.server_id=${s} and mb.status='revealed') m on m.dd=rd.dd
           where exists(select 1 from supply_open_logs so where so.user_id=${u} and so.server_id=${s}
                          and so.created_at >= (rd.dd::timestamp at time zone 'Asia/Seoul')
                          and so.created_at < ((rd.dd + 1)::timestamp at time zone 'Asia/Seoul'))
             and ${enhancedOnDaySql(u, s, sql`rd.dd`)}))::int as fullcourse_ok,
        (select exists(
           select 1 from characters c where c.user_id=${u} and c.server_id=${s} and (
             ${enhancedOnDaySql(u, s, sql`(c.created_at ${sql.raw(KST)})::date + 99`)}
             or exists(select 1 from supply_open_logs so where so.user_id=${u} and so.server_id=${s}
                    and (so.created_at ${sql.raw(KST)})::date = (c.created_at ${sql.raw(KST)})::date + 99)
             or exists(select 1 from checkin_claim_logs cc where cc.user_id=${u} and cc.server_id=${s}
                    and cc.kst_day::date = (c.created_at ${sql.raw(KST)})::date + 99))))::int as day100_ok
    `),
    // 점령전(판정 4차) — 배치×전투 결과 조인. 전투 없는 날 배치(무공격)는 참여로 안 센다.
    () => db.execute(sql`
      with d as (
        select gd.role, gd.guild_id, cb.winner_guild_id
        from guild_battle_deployments gd
        join conquest_battles cb on cb.zone_id = gd.zone_id
          and cb.battle_kst_day = gd.battle_kst_day and cb.published_at is not null
        where gd.user_id=${u} and gd.server_id=${s}
      )
      select count(*) filter (where role='attack')::int as cq_attack,
             count(*) filter (where role='attack' and winner_guild_id=guild_id)::int as cq_attack_win,
             count(*) filter (where role='defend' and winner_guild_id=guild_id)::int as cq_defend_win,
             (select count(*)::int from guild_audit_log
               where server_id=${s} and actor_user_id=${u} and action='tax_collect') as cq_tax
      from d
    `),
    // 파견(8종) — 수령 누적(1/50/200/500)·지역 수·대성공(10/30)·슬롯 개방(계정 합산 강화). 시간 타입·레벨 지표 없음.
    () => db.execute(sql`
      select (select count(*)::int from expeditions where user_id=${u} and server_id=${s} and status='claimed') as exp_claims,
             (select count(distinct region)::int from expeditions where user_id=${u} and server_id=${s} and status='claimed') as exp_regions,
             (select count(*)::int from expeditions where user_id=${u} and server_id=${s} and status='claimed' and crit) as exp_crit,
             coalesce((select sum(enhance_level) from user_equipment where user_id=${u} and server_id=${s}), 0)::int as exp_enh_sum
    `),
    // 무한의 탑(2026-09-29) — 기사회생/공명이 터진 승리 · 무패로 가장 많이 이긴 하루 · 기본 아바타 최고 층 ·
    // 같은 층에서 진 횟수 중 끝내 이긴 층의 최대. 표 미적용(프로덕션 반영 전) 실패가 판정 전체를 멈추지 않게 0으로 본다.
    // 토벌(hunt) 판은 '무패 하루'·'n패 뒤 돌파'에서 뺀다(10-01) — 돌파한 층을 토벌로 일부러 져서 n패를 채우거나 토벌 승리를 돌파로 세지 않게.
    () =>
      db.execute(sql`
        with b as (select tb.floor, tb.win, tb.turns, tb.profile_id, tb.created_at, tb.hunt from tower_battles tb where tb.user_id=${u} and tb.server_id=${s})
        select (select count(*) from b where win and turns @> '[{"event":"revive"}]'::jsonb)::int as tw_revive_wins,
               (select count(*) from b where win and turns @> '[{"event":"resonance"}]'::jsonb)::int as tw_reso_wins,
               coalesce((select max(w) from (select count(*) filter (where win) as w from b where not hunt
                 group by (created_at at time zone 'Asia/Seoul')::date having bool_and(win)) d), 0)::int as tw_flawless_day,
               coalesce((select max(b.floor) from b left join user_profiles up on up.id = b.profile_id
                 where b.win and (b.profile_id is null or coalesce((up.options->>'isDefault')::boolean, false))), 0)::int as tw_bare_best,
               coalesce((select max(l) from (select count(*) filter (where not win) as l, bool_or(win) as w from b where not hunt group by floor) f
                 where f.w), 0)::int as tw_grit,
               -- 층 도달 칭호(10-01) — 진행도의 최고 도달 층(오르기로만 오름, 토벌은 올리지 않는다)
               (select coalesce(max(best_floor), 0) from tower_progress where user_id=${u} and server_id=${s})::int as tw_best,
               -- 요구 장비 다시 뽑기 누적(2027-01-02 주사위 장인) — 포인트 상점 구매 기록. 같은 층을 다시 뽑아도 한 번씩 센다.
               (select coalesce(sum(count), 0) from point_extra_buys where user_id=${u} and server_id=${s} and item='tower_reroll')::int as tw_rerolls
      `).catch((e: unknown) => {
        console.warn('[titles] 무한의 탑 조회 실패 — 탑 칭호 0으로 판정', (e as Error).message);
        return [];
      }),
    // 최초 이정표(2026-09-26) — milestone_firsts의 내 순위(fr_<key> = 1~3, 없으면 0). 기록은 first-milestones.ts 한 경로.
    // 이 조회 하나의 실패(표 미적용 등)가 판정 전체를 멈추지 않게 — 기록이 없으면 순위 0으로 본다.
    () =>
      // 지금 캐릭터가 생긴 뒤의 도달만 인정 — 탈퇴해도 순위 행은 남기므로(재충원 방지), 재가입한 새 캐릭터가
      // 예전 순위 칭호를 달고 시작하지 않게(user_titles를 지우는 것과 같은 원칙).
      db.execute(sql`
        select mf.milestone, mf.rank from milestone_firsts mf
        join characters c on c.user_id = mf.user_id and c.server_id = mf.server_id
        where mf.user_id=${u} and mf.server_id=${s} and mf.reached_at >= c.created_at
      `).catch((e: unknown) => {
        console.warn('[titles] milestone_firsts 조회 실패 — 최초 이정표 순위 0으로 판정', (e as Error).message);
        return [];
      }),
    // 월드보스(2026-10-11, 10종) — 내가 출발한 원정대(status departed)와 그 전투 기록에서 센다. 표 미적용(프로덕션 반영 전)이면 0으로 본다.
    //  - wb_departs 출발 수 · wb_leads 대장으로 출발 · wb_reveals 처음 밝힌 약점 수(finder) · wb_lucky 약점 2개 이상 맞힌 내 공격 수(finale.weak 비트 3·5·6·7)
    //  - wb_alliance 길드 3곳 이상 섞인 원정대 출발(출발 시점 명단 스냅샷) · wb_last 5명 이상에서 가장 늦게 쓰러짐 · wb_shield 5명 이상에서 1라운드에 쓰러짐
    //  - wb_merc 무소속으로 출발(스냅샷 guildId null) · wb_kind_ember 잿불의 불사조 원정 수
    () =>
      db.execute(sql`
        with mine as (
          select p.id, p.leader_user_id, p.finale, b.boss_code, m.fell_round,
                 (select count(*)::int from world_boss_party_members x where x.party_id = p.id) as n,
                 (select min(r.k) - 1 from jsonb_array_elements(p.finale->'roster') with ordinality r(v, k) where r.v->>'userId' = ${u}::text) as idx
            from world_boss_party_members m
            join world_boss_parties p on p.id = m.party_id and p.status = 'departed'
            join world_bosses b on b.id = p.boss_id
            join characters c on c.user_id = m.user_id and c.server_id = m.server_id
           where m.user_id=${u} and m.server_id=${s} and p.departed_at >= c.created_at -- 재가입 캐릭터는 옛 기록을 세지 않는다(최초 이정표와 같은 기준, 10-11 3차 결정 ④)
        )
        select (select count(*) from mine)::int as wb_departs,
               (select count(*) from mine where leader_user_id = ${u})::int as wb_leads,
               (select count(*) from world_boss_weak_reveals r join world_bosses b on b.id = r.boss_id
                 where r.finder_user_id = ${u} and b.server_id = ${s}
                   and r.revealed_at >= (select cc.created_at from characters cc where cc.user_id=${u} and cc.server_id=${s}))::int as wb_reveals,
               coalesce((select sum((select count(*) from jsonb_array_elements(mine.finale->'events') with ordinality e(v, k)
                                      join jsonb_array_elements(mine.finale->'weak') with ordinality w(v, k2) on w.k2 = e.k
                                     where mine.idx is not null and (e.v->>0)::int = mine.idx and (w.v::text)::int in (3, 5, 6, 7)))
                         from mine), 0)::int as wb_lucky,
               (select count(*) from mine where (select count(distinct r.v->>'guildId') from jsonb_array_elements(mine.finale->'roster') r(v) where r.v->>'guildId' is not null) >= 3)::int as wb_alliance,
               (select count(*) from mine where n >= 5 and fell_round is not null
                  and fell_round = (select max(y.fell_round) from world_boss_party_members y where y.party_id = mine.id))::int as wb_last,
               (select count(*) from mine where n >= 5 and fell_round = 1)::int as wb_shield,
               (select count(*) from mine where exists (select 1 from jsonb_array_elements(mine.finale->'roster') r(v)
                  where r.v->>'userId' = ${u}::text and r.v->>'guildId' is null))::int as wb_merc,
               (select count(*) from mine where boss_code = 'ember_phoenix')::int as wb_kind_ember
      `).catch((e: unknown) => {
        console.warn('[titles] 월드보스 조회 실패 — 월드보스 칭호 0으로 판정', (e as Error).message);
        return [];
      }),
    // 점령전 연대기(2026-11-04, 숨김 3종) — 본문·제목에 내 이름 마커({u|닉|public_code})가 오른 **편 수**(한 편에 여러 번 나와도 1). 마커는 닉네임이 바뀌어도
    // 그대로인 public_code로 찾는다. 23시에 미리 쓰는 그날 연대기는 자정 공개 전이라 **어제까지(kst_day < 오늘)** 만 센다(결과 선노출 방지).
    () => db.execute(sql`
      select count(*) filter (where position('|' || p.public_code || '}' in wc.today_text) > 0)::int as chron_n,
             count(*) filter (where position('|' || p.public_code || '}' in wc.headline) > 0)::int as chron_head
        from profiles p
        join characters c on c.user_id = p.id and c.server_id=${s}
        join world_chronicle wc on wc.server_id=${s} and wc.kst_day < (now() ${sql.raw(KST)})::date
         and wc.kst_day >= (c.created_at ${sql.raw(KST)})::date -- 재가입 캐릭터는 옛 계정 시절 연대기를 세지 않는다(public_code는 탈퇴 뒤에도 남음)
       where p.id=${u}
    `).catch((e: unknown) => {
      console.warn('[titles] 연대기 조회 실패 — 연대기 칭호 0으로 판정', (e as Error).message);
      return [];
    }),
    // 그림자 거미 여왕(개인 월드보스 0253, 2026-11-14 6종) — 도전 기록(판마다 10타 jsonb)과 정산된 최종 순위에서 센다. 지금 캐릭터 생성 이후만.
    //  - wbq_runs 도전 수(첫 토벌·달빛 안뜰) · wbq_rank1/top10 최종 1위·10위 이내 횟수(정산 뒤 final_rank) · wbq_best 한 판 최고 피해
    //  - wbq_dodge_max / wbq_crit_max 한 판 안에서 빗나감(거미줄 타기)·치명타가 나온 최대 횟수
    //  표가 없으면(0253 적용 전) 0으로 본다 — 원정대 쿼리(wbx)와 따로 두어 서로를 멈추지 않는다.
    () => db.execute(sql`
      with mine as (
        select r.score, r.hits from world_boss_solo_runs r
         where r.user_id=${u} and r.server_id=${s} and r.created_at >= ${cAt}
      )
      select (select count(*) from mine)::int as wbq_runs,
             (select count(*) from world_boss_solo_records x where x.user_id=${u} and x.server_id=${s} and x.final_rank = 1 and x.best_at >= ${cAt})::int as wbq_rank1,
             (select count(*) from world_boss_solo_records x where x.user_id=${u} and x.server_id=${s} and x.final_rank <= 10 and x.best_at >= ${cAt})::int as wbq_top10,
             coalesce((select max(score) from mine), 0)::float8 as wbq_best,
             coalesce((select max((select count(*) from jsonb_array_elements(mine.hits) h where h->>'p' = 'dodge')) from mine), 0)::int as wbq_dodge_max,
             coalesce((select max((select count(*) from jsonb_array_elements(mine.hits) h where h->>'c' = 'true')) from mine), 0)::int as wbq_crit_max
    `).catch((e: unknown) => {
      console.warn('[titles] 그림자 거미 여왕 조회 실패 — 개인 월드보스 칭호 0으로 판정', (e as Error).message);
      return [];
    }),
    // 오두룡 카르나스(길드 토벌 월드보스 0257·0258, 2026-12-04 14종) — 공격 행(하루 1행: 공격 5타 hits + 급류 extra)과 정산된 부위 순위에서 센다.
    // 지금 캐릭터 생성 이후 공격만.
    //  - wbh_runs 공격 수(진행 중 포함 — 첫 타에 행이 생긴다) · wbh_parts 공격한 머리 종류 수
    //  - wbh_extra_ok 급류 성공 누적(extra 중 반격 표식 {x:true} 아닌 것 — 서리 빗나감도 성공 판정이라 센다)
    //  - wbh_stop7 급류 7번 이상 성공 뒤 스스로 멈춘 공격(ended='stop') · wbh_max 10번 끝까지(ended='max')
    //  - wbh_counters 반격을 맞은 공격 · wbh_lostbig 반격 한 번에 잃은 급류(l)가 그 공격 전투력(한 타 기준)의 10배 이상
    //  - wbh_head_<머리> 정산된 보스(status 'left')에서 그 머리 1등 길드(rankPart와 같은 순서)로 그 머리를 공격한 수
    //  - wbh_allheads 한 길드가 다섯 머리 모두 1등인 정산 보스에서 그 길드로 공격한 보스 수
    //  표가 없으면(0257·0258 적용 전) 0으로 본다 — 다른 월드보스 쿼리와 따로 두어 서로를 멈추지 않는다.
    () => db.execute(sql`
      with mine as (
        select h.boss_id, h.guild_id, h.part, h.power, h.ended, h.extra,
               (select count(*) from jsonb_array_elements(h.extra) e where coalesce(e->>'x', '') <> 'true')::int as ok,
               coalesce((select max((e->>'l')::float8) from jsonb_array_elements(h.extra) e where e->>'x' = 'true'), -1) as lost
          from world_boss_guild_hits h
         where h.user_id=${u} and h.server_id=${s} and h.created_at >= ${cAt}
      ),
      ranked as (
        select p.boss_id, p.part, p.guild_id, p.damage,
               row_number() over (partition by p.boss_id, p.part order by p.damage desc, p.updated_at asc, p.guild_id::text asc) as rn
          from world_boss_guild_parts p
          join world_bosses b on b.id = p.boss_id and b.status = 'left'
         where p.server_id=${s} and p.damage > 0 and p.boss_id in (select boss_id from mine)
      ),
      firsts as (select boss_id, part, guild_id from ranked where rn = 1),
      hit_first as (
        select distinct m.boss_id, m.part from mine m join firsts f on f.boss_id = m.boss_id and f.part = m.part and f.guild_id = m.guild_id
      ),
      sweep as (select boss_id, guild_id from firsts group by boss_id, guild_id having count(*) = 5)
      select (select count(*) from mine)::int as wbh_runs,
             coalesce((select sum(ok) from mine), 0)::int as wbh_extra_ok,
             (select count(*) from mine where ended = 'stop' and ok >= 7)::int as wbh_stop7,
             (select count(*) from mine where ended = 'max')::int as wbh_max,
             (select count(*) from mine where lost >= 0)::int as wbh_counters,
             (select count(*) from mine where lost >= 0 and lost >= power * 10)::int as wbh_lostbig,
             (select count(distinct part) from mine)::int as wbh_parts,
             (select count(*) from hit_first where part = 'crown')::int as wbh_head_crown,
             (select count(*) from hit_first where part = 'ice')::int as wbh_head_ice,
             (select count(*) from hit_first where part = 'bolt')::int as wbh_head_bolt,
             (select count(*) from hit_first where part = 'stone')::int as wbh_head_stone,
             (select count(*) from hit_first where part = 'wave')::int as wbh_head_wave,
             (select count(distinct w.boss_id) from sweep w where exists (select 1 from mine m where m.boss_id = w.boss_id and m.guild_id = w.guild_id))::int as wbh_allheads
    `).catch((e: unknown) => {
      console.warn('[titles] 오두룡 카르나스 조회 실패 — 길드 토벌 월드보스 칭호 0으로 판정', (e as Error).message);
      return [];
    }),
    // 보스별 출전 아바타(0268, #748) — 원정대 보스·여왕·카르나스에 정해 둔 아바타 중 서로 다른 것의 수(최대 3). 정하지 않은 보스는 대표
    // 아바타로 나가지만 세지 않는다(세 보스 모두 직접 골라야 분신술사). 표 미적용 환경에서도 판정 전체가 멈추지 않게 0으로 본다.
    () =>
      db.execute(sql`
        select count(distinct profile_id)::int as sortie_kinds from world_boss_sortie_avatars where user_id=${u} and server_id=${s}
      `).catch((e: unknown) => {
        console.warn('[titles] 출전 아바타 조회 실패 — 분신술사 0으로 판정', (e as Error).message);
        return [];
      }),
  ];
  if (thunks.length !== METRIC_QUERY_NAMES.length) {
    throw new Error(`[titles] 지표 쿼리 ${thunks.length}개 ≠ 이름 ${METRIC_QUERY_NAMES.length}개 — METRIC_QUERY_NAMES를 쿼리 배열과 맞출 것`);
  }
  // 보유 칭호로 건너뛰는 쿼리는 같은 컬럼의 0 행으로 채운다(SKIPPABLE_QUERIES 주석).
  const [enh, streaks, levels, supply, transcend, daily, social, money, lg, gh, f3, melee, raid, avatar, misc, ranks, wallet, guildx, chatx, social2, streak2, enh3, flawless, supply3, melee3, cross3, conquest, exped, tower, firsts, wbx, chron, wbq, wbh, sortie] = await runLimited(
    thunks.map((t, i) => {
      const name = METRIC_QUERY_NAMES[i]!;
      return skip.has(name) ? async () => neutralRows(name) : t;
    }),
    5,
  );

  // 자리 어긋남 재발 방지 — 각 결과가 **제 쿼리인지** 대표 컬럼으로 확인한다.
  // 순서가 밀리면 값이 조용히 0/9999가 되어 칭호가 말없이 오판정된다(2026-08-19 사고).
  assertMetricShape({ ranks, wallet, misc, levels });
  const g = (r: unknown): Record<string, unknown> => ((r as unknown[])[0] ?? {}) as Record<string, unknown>;
  const n = (v: unknown): number => Number(v ?? 0);
  const e = g(enh), st = g(streaks), lv = g(levels), sp = g(supply), tr = g(transcend), dy = g(daily),
    so = g(social), mo = g(money), me = g(melee), ra = g(raid), av = g(avatar), mi = g(misc),
    wa = g(wallet), gx = g(guildx), cx = g(chatx), s2 = g(social2), k2 = g(streak2),
    e3 = g(enh3), fl = g(flawless), s3 = g(supply3), m3 = g(melee3), c3 = g(cross3), cq = g(conquest), ex = g(exped), tw = g(tower),
    lgr = g(lg), ghs = g(gh), ft = g(f3), wb = g(wbx), ch = g(chron), wq = g(wbq), wh = g(wbh), so2 = g(sortie);
  // 랭킹 — 행 없는 지표는 순위 밖(9999)
  const pos: Record<string, number> = { max: 9999, sum: 9999, combat: 9999, raid: 9999, melee: 9999, tower: 9999, titles: 9999 };
  let combatValue = 0;
  for (const r of ranks as unknown as { metric: string; value: unknown; pos: unknown }[]) {
    pos[r.metric] = n(r.pos);
    if (r.metric === 'combat') combatValue = n(r.value);
  }

  return {
    enh_total: n(e.total), enh_ok: n(e.ok), enh_mega: n(e.mega), enh_down: n(e.down), down9: n(e.down9),
    cliff: n(e.cliff), crown: n(e.crown), owl: n(e.owl), early: n(e.early), weekend: n(e.weekend),
    friday: n(e.friday), monday_down: n(e.monday_down), evening: n(e.evening), lunch: n(e.lunch),
    five_min: n(e.five_min_cnt),
    win_run: n(st.win_run), down_run: n(st.down_run), hold_run: n(st.hold_run), mega_run: n(st.mega_run),
    max_lv: n(lv.max_lv), max_t: n(lv.max_t), codex: n(lv.codex), lv100_cnt: n(lv.lv100_cnt),
    supply_total: n(sp.total), supply_day: n(sp.day_max), supply_morning: n(sp.morning), supply_midnight: n(sp.midnight),
    t_total: n(tr.total), t_day: n(tr.day_max),
    checkin: n(dy.checkin), mail: n(dy.mail), mail_day: n(dy.mail_day), mail_fast: n(dy.mail_fast),
    friends: n(so.friends), invites: n(so.invites),
    pay_sum: n(mo.pay_sum), pay_cnt: n(mo.pay_cnt), reduced_days: n(mo.reduced_ms) / 86400000,
    m_joins: n(me.joins), m_wins: n(me.wins), m_second: n(me.second), m_podium: n(me.podium),
    m_top10: n(me.top10), m_last: n(me.last_place), m_second_last: n(me.second_last), m_comet: n(me.comet), m_win_gap7: n(me.win_gap7),
    r_joins: n(ra.joins), r_max_dmg: n(ra.max_dmg), r_vanguard: n(ra.vanguard), r_night: n(ra.night),
    r_volcano: n(ra.r_volcano), r_swamp: n(ra.r_swamp), r_orc: n(ra.r_orc), r_fallen: n(ra.r_fallen),
    r_temple: n(ra.r_temple), r_kingdom: n(ra.r_kingdom), r_all_uses: n(ra.all_uses),
    av_cnt: n(av.cnt), av_genders: n(av.genders), av_combo: n(av.combo_max), av_combos: n(av.combos),
    av_owned: n(av.owned), av_first3: n(av.first3), av_slot_bonus: n(mi.slot_bonus),
    days: n(mi.days), challenge_claims: n(mi.challenge_claims),
    liberated: n(mi.liberated), champions: n(mi.champions), lib_weapons: n(mi.lib_weapons), first100_days: n(mi.first100_days),
    catalog_total: n(mi.catalog_total),
    // 파견(2026-08-30)
    exp_claims: n(ex.exp_claims), exp_regions: n(ex.exp_regions), exp_crit: n(ex.exp_crit),
    exp_slots: expeditionSlotsFor(n(ex.exp_enh_sum)),
    // 무한의 탑(2026-09-29)
    tw_revive_wins: n(tw.tw_revive_wins), tw_reso_wins: n(tw.tw_reso_wins),
    tw_flawless_day: n(tw.tw_flawless_day), tw_bare_best: n(tw.tw_bare_best), tw_grit: n(tw.tw_grit), tw_best: n(tw.tw_best), tw_rerolls: n(tw.tw_rerolls),
    // 월드보스(2026-10-11)
    wb_departs: n(wb.wb_departs), wb_leads: n(wb.wb_leads), wb_reveals: n(wb.wb_reveals), wb_lucky: n(wb.wb_lucky),
    wb_alliance: n(wb.wb_alliance), wb_last: n(wb.wb_last), wb_shield: n(wb.wb_shield), wb_merc: n(wb.wb_merc), wb_kind_ember: n(wb.wb_kind_ember),
    // 점령전 연대기(2026-11-04)
    chron_n: n(ch.chron_n), chron_head: n(ch.chron_head),
    // 그림자 거미 여왕(2026-11-14)
    wbq_runs: n(wq.wbq_runs), wbq_rank1: n(wq.wbq_rank1), wbq_top10: n(wq.wbq_top10), wbq_best: n(wq.wbq_best),
    wbq_dodge_max: n(wq.wbq_dodge_max), wbq_crit_max: n(wq.wbq_crit_max),
    // 오두룡 카르나스(2026-12-04)
    wbh_runs: n(wh.wbh_runs), wbh_extra_ok: n(wh.wbh_extra_ok), wbh_stop7: n(wh.wbh_stop7), wbh_max: n(wh.wbh_max),
    wbh_lostbig: n(wh.wbh_lostbig), wbh_counters: n(wh.wbh_counters), wbh_parts: n(wh.wbh_parts),
    wbh_head_crown: n(wh.wbh_head_crown), wbh_head_ice: n(wh.wbh_head_ice), wbh_head_bolt: n(wh.wbh_head_bolt),
    wbh_head_stone: n(wh.wbh_head_stone), wbh_head_wave: n(wh.wbh_head_wave), wbh_allheads: n(wh.wbh_allheads),
    sortie_kinds: n(so2.sortie_kinds),
    // 최초 이정표(2026-09-26) — fr_enh500 · fr_sum20k · fr_t30 · fr_combat10m
    ...firstRanksFrom(firsts as unknown as { milestone: string; rank: unknown }[]),
    // ── 판정 5차(2026-08-21) — 0166 이력 컬럼으로 열린 지표(PENDING 12종 해소) ──
    res_days: n(mi.res_days), res_moves: n(mi.res_moves), regions_lived: n(mi.regions_lived),
    avatar_days: n(mi.avatar_days), donate_cnt: n(mi.donate_cnt), exec_zones: n(mi.exec_zones),
    aging_cnt: n(e.aging_cnt), carefree_cnt: n(e.carefree_cnt),
    // ── 판정 2차 ──
    p_max: pos.max!, p_sum: pos.sum!, p_combat: pos.combat!, p_raid: pos.raid!, p_melee: pos.melee!, p_tower: pos.tower!, p_titles: pos.titles!,
    v_combat: combatValue,
    dia: n(wa.dia), dia_rank: n(wa.dia_rank) || 9999, pay_rank: n(wa.pay_rank) || 9999, has_pay: n(wa.has_pay),
    in_guild: (gx.gdays ?? null) === null ? 0 : 1, gdays: n(gx.gdays), founder: n(gx.founder),
    gleader: n(gx.gleader), gvice: n(gx.gvice), grank: n(gx.grank) || 9999, gsize: n(gx.gsize), glevel: n(gx.glevel),
    chats: n(cx.chats), night_chats: n(cx.night_chats), mentions_got: n(cx.mentions_got),
    ref_50: n(s2.ref_50), ref_100: n(s2.ref_100), ref_champ: n(s2.ref_champ),
    ref_over: n(s2.ref_over), old_friends: n(s2.old_friends), sprout_friends: n(s2.sprout_friends),
    checkin_streak: n(k2.checkin_streak), raid_streak: n(k2.raid_streak), clean20: n(k2.clean20),
    y_melee_win: n(k2.y_melee_win), y_melee_last: n(k2.y_melee_last), y_raid_top: n(k2.y_raid_top), y_open_top: n(k2.y_open_top),
    // ── 판정 3차 ──
    enh_day_max: n(e3.enh_day_max), enh_day_run: n(e3.enh_day_run),
    night_day_max: n(e3.night_day_max), insomnia_days: n(e3.insomnia_days), commuter_days: n(e3.commuter_days),
    eq_max_cnt: n(e3.eq_max_cnt), seven_falls_ok: n(e3.seven_falls_ok), reinc_ok: n(e3.reinc_ok), phoenix_ok: n(e3.phoenix_ok),
    lightning_cnt: n(e3.lightning_cnt), beginner_ok: n(e3.beginner_ok),
    flawless_ok: n(fl.flawless_ok), pure_ok: n(fl.pure_ok),
    same_pull_ok: n(s3.same_pull_ok), same_pull5_ok: n(s3.same_pull5_ok), meals_days: n(s3.meals_days),
    melee_day_run: n(m3.melee_day_run), melee_win_run: n(m3.melee_win_run), sprint_run: n(m3.sprint_run),
    raid_day_run: n(c3.raid_day_run), fire_support_cnt: n(c3.fire_support_cnt), weekend_raid_cnt: n(c3.weekend_raid_cnt),
    fullcourse_ok: n(c3.fullcourse_ok), day100_ok: n(c3.day100_ok),
    cq_attack: n(cq.cq_attack), cq_attack_win: n(cq.cq_attack_win), cq_defend_win: n(cq.cq_defend_win), cq_tax: n(cq.cq_tax),
    // ── 판정 4차(2026-08-12) — diamond_ledger·guild_audit_log 도입으로 열린 지표 ──
    dia_gained: n(lgr.dia_gained), dia_free: n(lgr.dia_free), spend_day_max: n(lgr.spend_day_max),
    // 자린고비(2026-08-21 개정) — "10일 내내 10만 유지"를 지출 허용으로: 원장으로 10일 창의
    // 최저 잔액을 복원(led_peak10 주석 참조). 창이 통째로 존재하려면 가입 10일 이상이어야 한다.
    hoard_ok:
      n(mi.days) >= 10 && n(wa.dia) - Math.max(n(lgr.led_peak10), 0) >= 100_000 ? 1 : 0,
    homecoming: n(ghs.homecoming), since_leave: Number(ghs.since_leave ?? -1), alley_boss: n(ghs.alley_boss),
    david: n(ft.david), triathlon: n(ft.triathlon),
  };
}

/** 지표 기반 규칙 — code → 술어. PENDING·아이템 발동·집행관은 여기 없음. 테스트가 경계값을 직접 확인하려고 내보낸다. */
export const RULES: Record<string, (m: Metrics) => boolean> = {
  // 소규모 업데이트 17(2026-11-04, 숨김) — 연대기 3종. 강화 3종·점령전 2종은 이벤트 훅(pending.ts EVENT_HOOK_CODES).
  chron_10: (m) => m.chron_n >= 10,
  chron_20: (m) => m.chron_n >= 20,
  chron_head: (m) => m.chron_head >= 1,
  // 2026-09-08 추가(칭호 개편 2차 검토 결과 — 지표형 5종)
  star_sea: (m) => m.t_total >= 10_000,
  binge_500: (m) => m.supply_day >= 500,
  fatalist: (m) => m.same_pull5_ok === 1,
  lunchbox: (m) => m.lunch >= 100,
  drifter_100: (m) => m.res_moves >= 100,
  // 파견(2026-08-30)
  exp_first: (m) => m.exp_claims >= 1,
  exp_50: (m) => m.exp_claims >= 50,
  exp_500: (m) => m.exp_claims >= 500,
  exp_all_regions: (m) => m.exp_regions >= 6,
  exp_200: (m) => m.exp_claims >= 200,
  exp_crit_10: (m) => m.exp_crit >= 10,
  exp_crit_30: (m) => m.exp_crit >= 30,
  exp_1000: (m) => m.exp_claims >= 1000, // 천리 원정대(2027-01-02)
  exp_crit_100: (m) => m.exp_crit >= 100, // 신출귀몰(2027-01-02)
  exp_four_slots: (m) => m.exp_slots >= 4,
  exp_six_slots: (m) => m.exp_slots >= 6, // 원정 총사령관(2026-11-25)
  // 무한의 탑(2026-09-29) — 숨은 5종. 랭킹 1위(rank_tower)는 랭킹형 블록.
  tower_revive: (m) => m.tw_revive_wins >= 1,
  tower_resonance: (m) => m.tw_reso_wins >= 10,
  tower_flawless: (m) => m.tw_flawless_day >= 10,
  tower_bare: (m) => m.tw_bare_best >= 30,
  tower_grit: (m) => m.tw_grit >= 9,
  // 층 도달 3종(2026-10-01) — 보이는 칭호, 영구. 최고 도달 층 기준(서버별).
  tower_f10: (m) => m.tw_best >= 10,
  tower_f60: (m) => m.tw_best >= 60,
  tower_f100: (m) => m.tw_best >= 100,
  tower_reroll30: (m) => m.tw_rerolls >= 30, // 주사위 장인(2027-01-02)
  // 월드보스(2026-10-11) — 10종 영구. 길드 칭호 잿빛 금고(guild_wb_loot_5)는 guild-facts의 조건부.
  wb_first: (m) => m.wb_departs >= 1 || m.wbq_runs >= 1 || m.wbh_runs >= 1, // 2026-11-14 여왕 도전 · 2026-12-04 카르나스 공격도 첫 토벌로 센다
  wb_50: (m) => m.wb_departs >= 50,
  wb_lead_10: (m) => m.wb_leads >= 10,
  wb_reveal: (m) => m.wb_reveals >= 1,
  wb_lucky: (m) => m.wb_lucky >= 10,
  wb_alliance: (m) => m.wb_alliance >= 5,
  wb_last: (m) => m.wb_last >= 1,
  wb_shield: (m) => m.wb_shield >= 1,
  wb_merc: (m) => m.wb_merc >= 10,
  wb_kind_ember_phoenix: (m) => m.wb_kind_ember >= 1,
  // 그림자 거미 여왕(2026-11-14, 6종 영구)
  wb_kind_shadow_queen: (m) => m.wbq_runs >= 1,
  wbq_30: (m) => m.wbq_runs >= 30, // 달빛 순례자(2026-11-25)
  wbq_rank1: (m) => m.wbq_rank1 >= 1,
  wbq_rank1_3: (m) => m.wbq_rank1 >= 3, // 여왕 시해자(2027-01-02)
  sortie_three: (m) => m.sortie_kinds >= 3, // 분신술사(2027-01-02) — 영구, 한 번 달성하면 출전 아바타를 바꿔도 남는다
  wbq_top10: (m) => m.wbq_top10 >= 1,
  wbq_8m: (m) => m.wbq_best >= 8_000_000,
  wbq_dodge3: (m) => m.wbq_dodge_max >= 3,
  wbq_crit4: (m) => m.wbq_crit_max >= 4,
  // 오두룡 카르나스(길드 토벌 월드보스, 2026-12-04 시안 SX5QpTSxttDEghF6DcfTLr 확정 14종)
  wb_kind_hydra_karnas: (m) => m.wbh_runs >= 1,
  wbh_20: (m) => m.wbh_runs >= 20,
  wbh_extra50: (m) => m.wbh_extra_ok >= 50,
  wbh_stop7: (m) => m.wbh_stop7 >= 1,
  wbh_max: (m) => m.wbh_max >= 1,
  wbh_lostbig: (m) => m.wbh_lostbig >= 1,
  wbh_counter10: (m) => m.wbh_counters >= 10,
  wbh_five: (m) => m.wbh_parts >= 5,
  wbh_head_crown: (m) => m.wbh_head_crown >= 1,
  wbh_head_ice: (m) => m.wbh_head_ice >= 1,
  wbh_head_bolt: (m) => m.wbh_head_bolt >= 1,
  wbh_head_stone: (m) => m.wbh_head_stone >= 1,
  wbh_head_wave: (m) => m.wbh_head_wave >= 1,
  wbh_allheads: (m) => m.wbh_allheads >= 1,
  // 최초 이정표(2026-09-26) — 서버에서 처음 넘은 세 사람(금·은·동). 순위는 milestone_firsts(정본), 영구.
  first_enh500_1: (m) => m.fr_enh500 === 1,
  first_enh500_2: (m) => m.fr_enh500 === 2,
  first_enh500_3: (m) => m.fr_enh500 === 3,
  first_sum20k_1: (m) => m.fr_sum20k === 1,
  first_sum20k_2: (m) => m.fr_sum20k === 2,
  first_sum20k_3: (m) => m.fr_sum20k === 3,
  first_t30_1: (m) => m.fr_t30 === 1,
  first_t30_2: (m) => m.fr_t30 === 2,
  first_t30_3: (m) => m.fr_t30 === 3,
  first_combat10m_1: (m) => m.fr_combat10m === 1,
  first_combat10m_2: (m) => m.fr_combat10m === 2,
  first_combat10m_3: (m) => m.fr_combat10m === 3,
  // 골목대장 — 거주 구역 주민 중 전투력 1위를 **한 번** 달성하면 영구(2026-09-10 유저 건의).
  // 활성/비활성이 바뀌는 조건부였을 때 "이 사람 칭호가 꺼졌다 = 그 구역에 더 강한 사람이 들어왔다"가
  // 점령전 공격 징후로 읽혀 전략이 노출됐다. 지표 자체(현재 1위 여부)는 그대로, 종류만 영구.
  alley_boss: (m) => m.alley_boss === 1,
  // 강화
  enhance_100: (m) => m.max_lv >= 100,
  enhance_150: (m) => m.max_lv >= 150,
  enhance_200: (m) => m.max_lv >= 200,
  enhance_1000: (m) => m.enh_total >= 1000,
  enhance_10000: (m) => m.enh_total >= 10000,
  lucky_hammer: (m) => m.enh_mega >= 100,
  down_curse: (m) => m.enh_down >= 100,
  curse_of_9: (m) => m.down9 >= 10,
  cliff_edge: (m) => m.cliff >= 1,
  reincarnation: (m) => m.reinc_ok === 1, // 같은 장비·순서 강제(감사 2026-08-25)
  crown_touch: (m) => m.crown >= 1,
  win_streak: (m) => m.win_run >= 10,
  down_streak: (m) => m.down_run >= 5,
  down_10: (m) => m.down_run >= 10,
  hold_streak: (m) => m.hold_run >= 10,
  hold_20: (m) => m.hold_run >= 20,
  double_joy: (m) => m.mega_run >= 3,
  card_shark: (m) => m.mega_run >= 5,
  phoenix: (m) => m.phoenix_ok === 1, // 정밀(3차) — 하락 직후 10연속 성공
  blitz: (m) => m.first100_days <= 7,
  five_min: (m) => m.five_min >= 100,
  // 만기 후 방치 수령 — enhancement_logs.overdue_ms(0166, resolve.ts가 수령 시점에 기록)
  aging: (m) => m.aging_cnt >= 50,
  carefree: (m) => m.carefree_cnt >= 1,
  fire_play: (m) => m.enh_day_max >= 200,
  perpetual: (m) => m.enh_day_run >= 30,
  flawless_100: (m) => m.flawless_ok === 1,
  seven_falls: (m) => m.seven_falls_ok === 1,
  one_well: (m) => m.eq_max_cnt >= 2000,
  // 보급
  supply_binge: (m) => m.supply_day >= 50,
  supply_5000: (m) => m.supply_total >= 5000,
  supply_10000: (m) => m.supply_total >= 10000,
  morning_ration: (m) => m.supply_morning >= 100,
  midnight_snack: (m) => m.supply_midnight >= 50,
  same_pull: (m) => m.same_pull_ok === 1,
  three_meals: (m) => m.meals_days >= 30,
  // 초월
  transcend_300: (m) => m.t_total >= 300,
  transcend_1000: (m) => m.t_total >= 1000,
  galaxy: (m) => m.t_total >= 3000,
  transcend_deep: (m) => m.max_t >= 30,
  eclipse: (m) => m.max_t >= 50,
  meteor_shower: (m) => m.t_day >= 30,
  star_rain: (m) => m.t_day >= 100,
  // 도감
  // 도감 "전부" — 카탈로그 실측(catalog_total)과 대조. 120 하드코딩은 카탈로그가 늘면
  // 문구("모든 장비")가 거짓이 된다(감사 L8).
  codex_120: (m) => m.catalog_total > 0 && m.codex >= m.catalog_total,
  // 일상·소셜·재화
  checkin_30: (m) => m.checkin >= 30,
  checkin_365: (m) => m.checkin >= 365,
  mail_1000: (m) => m.mail >= 1000,
  big_eater: (m) => m.mail_day >= 50,
  fast_courier: (m) => m.mail_fast >= 100,
  friends_30: (m) => m.friends >= 30,
  invite_20: (m) => m.invites >= 20,
  time_capsule: (m) => m.days >= 365,
  time_gold: (m) => m.reduced_days >= 30,
  pay_first: (m) => m.pay_cnt >= 1,
  pay_5: (m) => m.pay_sum >= 50_000,
  pay_20: (m) => m.pay_sum >= 200_000,
  pay_50: (m) => m.pay_sum >= 500_000,
  pay_200: (m) => m.pay_sum >= 2_000_000,
  pay_500: (m) => m.pay_sum >= 5_000_000,
  pay_1000: (m) => m.pay_sum >= 10_000_000,
  pay_2000: (m) => m.pay_sum >= 20_000_000,
  // 대난투
  melee_first_win: (m) => m.m_wins >= 1,
  melee_30_win: (m) => m.m_wins >= 30,
  melee_100_win: (m) => m.m_wins >= 100,
  melee_3streak: (m) => m.melee_win_run >= 3,
  melee_top10: (m) => m.m_top10 >= 50,
  melee_podium: (m) => m.m_podium >= 10,
  melee_30: (m) => m.m_joins >= 30,
  iron_man: (m) => m.m_joins >= 365,
  month_war: (m) => m.melee_day_run >= 30,
  melee_comet: (m) => m.m_comet >= 1,
  melee_last: (m) => m.m_last >= 1,
  kong_line: (m) => m.m_second >= 2,
  paper_thin: (m) => m.m_second_last >= 1,
  king_return: (m) => m.m_win_gap7 >= 1,
  // 레이드
  raid_strike: (m) => m.r_max_dmg >= 5_000_000,
  raid_365: (m) => m.r_joins >= 365,
  raid_100days: (m) => m.raid_day_run >= 100,
  vanguard: (m) => m.r_vanguard >= 30,
  raid_all_50: (m) => m.r_all_uses >= 50, // 몰아치기(2026-11-25)
  night_watch: (m) => m.r_night >= 50,
  raid_volcano: (m) => m.r_volcano >= 100,
  raid_swamp: (m) => m.r_swamp >= 100,
  raid_orc: (m) => m.r_orc >= 100,
  raid_fallen: (m) => m.r_fallen >= 100,
  raid_temple: (m) => m.r_temple >= 100, // 신전 보스 = stone_golem(초기 지역 칭호 4종에서 매핑 누락)
  raid_kingdom: (m) => m.r_kingdom >= 100, // 왕국 보스 = gold_griffin(0168)
  continent_sweep: (m) =>
    Math.min(m.r_volcano, m.r_swamp, m.r_orc, m.r_fallen, m.r_temple, m.r_kingdom) >= 10,
  // 아바타
  initiation: (m) => m.av_first3 === 1, // 이력 판정(감사 2026-08-25)
  rebirth: (m) => m.av_cnt >= 100,
  avatar_1000: (m) => m.av_cnt >= 1000,
  avatar_50: (m) => m.av_owned >= 50, // 유일한 "보유" 기준 — cond가 '50개 보유'
  // 보관함 한도 300칸(10-16) — 기본 100 + 늘린 칸. 300은 고정값: 상한이 더 올라가도 이 칭호의 조건은 그대로.
  avatar_slot_300: (m) => 100 + m.av_slot_bonus >= 300,

  two_mirrors: (m) => m.av_genders >= 2,
  same_combo: (m) => m.av_combo >= 10,
  disguise: (m) => m.av_combos >= 30,
  wandering_smith: (m) => m.regions_lived >= 6, // characters.visited_regions(0166) — 6개 지역 전부
  // 해방
  lib_first: (m) => m.liberated >= 1,
  // 조합
  completionist: (m) => m.challenge_claims >= CHALLENGES.length,
  full_course: (m) => m.fullcourse_ok === 1,
  flawless_all: (m) => m.challenge_claims >= CHALLENGES.length && m.catalog_total > 0 && m.codex >= m.catalog_total && m.max_lv >= 100,
  insomnia: (m) => m.insomnia_days >= 7,
  all_nighter: (m) => m.night_day_max >= 10,
  commuter: (m) => m.commuter_days >= 30,
  owl: (m) => m.owl >= 30,
  early_bird: (m) => m.early >= 30,
  weekend: (m) => m.weekend >= 100,
  friday: (m) => m.friday >= 100,
  monday: (m) => m.monday_down >= 10,
  evening_life: (m) => m.evening >= 100,
  // ── 판정 2차: 랭킹 순간·기록 ──
  // 랭킹 7종(2026-09-29 무한의 탑, 2026-11-06 칭호 추가 — 육관왕→칠관왕) 모두 10위 이내.
  pentagon: (m) =>
    m.p_max <= 10 && m.p_sum <= 10 && m.p_combat <= 10 && m.p_raid <= 10 && m.p_melee <= 10 && m.p_tower <= 10 && m.p_titles <= 10,
  // new_record — 판정이 아니라 이벤트 훅: rank-leader 크론(world/event.ts)이 max 1위
  // **교체**를 관측한 순간 지급(첫 관측 시드는 제외 — 오픈 직후 남발 방지). EVENT_HOOK_CODES.
  // 재화·전투력 순간값 — 판정 시점(칭호 화면 진입 등)에 그 값이면 발견. 훅 보강은 후속.
  lucky_777: (m) => m.dia === 777,
  doremi: (m) => m.dia === 12_345,
  power_77777: (m) => m.v_combat === 77_777,
  army_100k: (m) => m.v_combat >= 100_000,
  sword_and_pen: (m) => m.codex >= 100 && m.v_combat >= 100_000,
  // 채팅
  chat_1000: (m) => m.chats >= 1000,
  night_talk: (m) => m.night_chats >= 100,
  mention_100: (m) => m.mentions_got >= 100,
  // 거주·집행관 — characters 이력 컬럼(0166)
  resident_10: (m) => m.res_days >= 10,
  mover_30: (m) => m.res_moves >= 30,
  tour_lord: (m) => m.exec_zones >= 3,
  // 아바타 유지 — 대표가 실제로 바뀔 때만 since 갱신(같은 아바타 재클릭 무시)
  same_face_30: (m) => m.avatar_days >= 30,
  one_suit: (m) => m.avatar_days >= 100,
  // 길드·소셜
  witness: (m) => m.gdays >= 100,
  guild_donate: (m) => m.donate_cnt >= 100,
  pillar: (m) => m.donate_cnt >= 365,
  guild_founder: (m) => m.founder === 1, // 근사 — 최초 가입자=창설자(창설 이벤트 로그 부재)
  welcome_crowd: (m) => m.ref_50 >= 1,
  // 초대 트리(2026-08-05 확정) — 두 번째 발자국 → 길잡이 → 모병관(기존) → 길이 된 사람
  invite_1: (m) => m.invites >= 1,
  invite_5: (m) => m.invites >= 5,
  invite_50: (m) => m.invites >= 50,
  school_founder: (m) => m.ref_100 >= 3,
  sprout_scout: (m) => m.ref_champ >= 1,
  // ── 판정 3차: 특수 ──
  pure_way: (m) => m.pure_ok === 1,
  fire_support: (m) => m.fire_support_cnt >= 50,
  day_100_party: (m) => m.day100_ok === 1,
  // ── 판정 4차: 점령전(배치×전투 결과) ──
  siege_30: (m) => m.cq_attack >= 30,
  assault_100: (m) => m.cq_attack >= 100,
  ram: (m) => m.cq_attack_win >= 30,
  wall: (m) => m.cq_defend_win >= 10,
  guardian_100: (m) => m.cq_defend_win >= 100,
  iron_wall: (m) => m.cq_defend_win >= 30,
  tax_collector: (m) => m.cq_tax >= 10,
  // ── 커버리지 감사 보완(2026-08-05) — 판정 경로 누락 5종 ──
  beginner_mind: (m) => m.beginner_ok === 1,
  lightning: (m) => m.lightning_cnt >= 30,
  sprint: (m) => m.sprint_run >= 5,
  weekend_raid: (m) => m.weekend_raid_cnt >= 100,
  surpassed: (m) => m.ref_over >= 1,
  old_friend: (m) => m.old_friends >= 1,
  sprout_keeper: (m) => m.sprout_friends >= 10,
  // ── PENDING 해소(2026-08-12) — diamond_ledger·guild_audit_log 도입으로 근거가 생긴 것들 ──
  billionaire: (m) => m.dia_gained >= 1_000_000,
  dust_to_mountain: (m) => m.dia_free >= 100_000,
  all_in: (m) => m.spend_day_max >= 100_000,
  bottomless: (m) => m.spend_day_max >= 10_000,
  dragon_hoard: (m) => m.hoard_ok === 1,
  homecoming: (m) => m.homecoming >= 1,
  // no_guild_30(무소속) — 조건부라 RULES가 아닌 activeConditionals에서 판정한다(감사 H1:
  // 여기만 있으면 발견은 되는데 대표 장착·활성 표기가 영구 불가).
  david: (m) => m.david >= 1,
  triathlon: (m) => m.triathlon >= 1,
  // 출석 수령 누적 = 접속일 근사. 접속 자체를 세는 원장이 없고, 출석은 하루 1회라 상한이 같다.
  longevity: (m) => m.checkin >= 500,
  // ── 2차 증설(2026-08-21, 신규 93종 중 영구 2 — 조합 91은 아이템 발동 자동 판정) ──
  first_bitter: (m) => m.enh_down >= 1,
  late_bloomer: (m) => m.lv100_cnt >= 1 && m.first100_days >= 100,
  // ── 2026-08-27 업데이트 신규 18종 — 기존 지표의 미사용 구간 ──
  enhance_5000: (m) => m.enh_total >= 5000,
  enhance_50000: (m) => m.enh_total >= 50000,
  hold_50: (m) => m.hold_run >= 50,
  mega_streak_7: (m) => m.mega_run >= 7,
  supply_30000: (m) => m.supply_total >= 30000,
  raid_1000: (m) => m.r_joins >= 1000,
  raid_strike_20m: (m) => m.r_max_dmg >= 20_000_000,
  melee_podium_50: (m) => m.m_podium >= 50,
  cq_defend_300: (m) => m.cq_defend_win >= 300,
  cq_tax_100: (m) => m.cq_tax >= 100,
  chat_10000: (m) => m.chats >= 10000,
  checkin_100: (m) => m.checkin >= 100,
};

/**
 * 조건부(상태형) 활성 — 대표 표시·발견 공용. 장비 상태 + 해방 + 집행관, 그리고 **아이템 발동 칭호의 발견**.
 * 아이템 발동 칭호는 2026-09-21부터 영구형이지만(한 번 발견하면 벗어도 남는다), 발견은 '지금 그 장비를
 * 조건대로 장착하고 있는가'로만 알 수 있어 여기서 함께 본다 — discoverTitles가 이 결과를 원장에 적는다.
 */
export async function activeConditionals(userId: string, serverId: number, m?: Metrics): Promise<Set<string>> {
  const eq = await equippedMap(userId, serverId);
  const out = new Set<string>();

  // 아이템 발동 + 장비 상태형 — 장착 즉시 확인(equipment-titles.ts)과 같은 규칙 하나.
  for (const c of equipmentTitleCodes(eq)) out.add(c);

  // 집행관
  const zone = (await db.execute(sql`
    select 1 from zones where executor_user_id=${userId}::uuid and server_id=${serverId} limit 1
  `)) as unknown as unknown[];
  if (zone.length) out.add('zone_executor');

  // 해방(보유 수 기반)
  // 지표를 넘겨받지 않았으면(대표 장착 검증) 조건부가 읽는 쿼리만 돌린다 — 영구 칭호용 쿼리는 여기서 쓰이지 않는다(2026-11-06).
  const mm = m ?? (await collectMetrics(userId, serverId, { skip: ALL_SKIPPABLE }));
  if (mm.liberated >= 3) out.add('lib_holder');
  if (mm.liberated >= 10) out.add('lib_ten');
  if (mm.champions >= 5) out.add('champ_5');
  if (mm.lib_weapons >= 10) out.add('armory_lord');

  // ── 판정 2차: 랭킹형("~인 동안") ──
  if (mm.p_combat === 1) out.add('rank_combat');
  if (mm.p_max === 1) out.add('rank_max');
  if (mm.p_sum === 1) out.add('rank_sum');
  if (mm.p_raid === 1) out.add('rank_raid');
  if (mm.p_melee === 1) out.add('rank_melee');
  if (mm.p_tower === 1) out.add('rank_tower');
  if (mm.p_titles === 1) out.add('rank_titles');
  const allPos = [mm.p_max, mm.p_sum, mm.p_combat, mm.p_raid, mm.p_melee, mm.p_tower, mm.p_titles];
  if (allPos.some((p) => p === 2)) out.add('throne_shadow');
  if (allPos.every((p) => p! >= 2 && p! <= 3)) out.add('uncrowned');
  if (mm.days <= 30 && mm.p_combat <= 100) out.add('rising_star');
  // 재화·결제·길드·도감 상태형
  // 빈털터리 — 캐릭터가 있어야(dia_rank 9999 = 캐릭터 없음) 지갑 0이 의미를 가진다(감사 L3:
  // 캐릭터 없는 계정이 judge에선 발견되고 display에선 숨겨지는 갈림 제거 — 요건을 display와 통일).
  if (mm.dia === 0 && mm.dia_rank !== 9999) out.add('broke_now');
  if (mm.dia_rank === 1 && mm.dia > 0) out.add('rich_apex');
  if (mm.pay_rank === 1 && mm.has_pay === 1) out.add('top_patron');
  if (mm.in_guild === 1 && mm.grank === 1) out.add('guild_top');
  // 1위 길드 임원(2026-09-08) — 명가 + 직책. 표시 재검증은 display.ts 같은 조건.
  if (mm.in_guild === 1 && mm.grank === 1 && mm.gleader === 1) out.add('guild_top_leader');
  if (mm.in_guild === 1 && mm.grank === 1 && mm.gvice === 1) out.add('guild_top_vice');
  if (mm.gleader === 1) out.add('guild_flag');
  // 길드 단위 조건부(2026-09-01, 9종 14코드) — 표시 재검증과 같은 사실표(guild-facts.ts).
  for (const c of await guildCollectiveCodes(userId, serverId)) out.add(c);
  // 유지형 스트릭
  if (mm.checkin_streak >= 30) out.add('streak_king');
  if (mm.raid_streak >= 7) out.add('march_live');
  if (mm.clean20 === 1) out.add('smooth_sail');
  // 어제 1위형("오늘 하루 동안")
  if (mm.y_melee_win === 1) out.add('melee_champion');
  if (mm.y_melee_last === 1) out.add('melee_shame');
  if (mm.y_raid_top === 1) out.add('raid_hero');
  if (mm.y_open_top === 1) out.add('open_king');
  // ── PENDING 해소(2026-08-12) — 현재 상태만으로 판정되는 "~인 동안" 2종 ──
  // ⚠ 조건부는 발견 판정과 **대표 표시 재검증**이 둘 다 있어야 한다. display.ts의
  //   HEAVY_CONDITIONALS에 같이 넣지 않으면 발견은 되는데 대표로 달면 조용히 숨겨진다.
  //   골목대장(alley_boss)은 2026-09-10 영구형으로 전환해 RULES로 옮겼다.
  if (mm.in_guild === 1 && mm.gsize >= guildCapacity(mm.glevel)) out.add('big_family');
  if (mm.in_guild === 1 && mm.gsize <= 5 && mm.grank <= 10) out.add('elite_few');
  // 무소속(2026-08-21 조건부 전환) — 미소속 && 마지막 탈퇴(해산 포함) 후 7일, 무기록이면
  // 가입 후 7일. 조건 문구가 정본(코드명의 30은 과거 기획 잔재 — 마이그레이션 비용 때문에 유지).
  if (mm.in_guild === 0 && (mm.since_leave >= 7 || (mm.since_leave < 0 && mm.days >= 7))) {
    out.add('no_guild_30');
  }

  return out;
}

/**
 * 지금 조건을 채운 칭호(원장 기록 없음) — discoverTitles의 판정부(2026-11-06 업데이트 18에 분리).
 * skipOwned(기본 true): 먹이는 영구 칭호를 모두 보유한 지표 쿼리는 건너뛴다(SKIPPABLE_QUERIES). 그 칭호들은 이미
 * 원장에 있으므로 achieved에서 빠져도 insert 결과·새 발견·활성 목록이 같다. false면 종전처럼 전부 센다(대조용).
 */
export async function computeAchievedTitles(
  userId: string,
  serverId: number,
  opts: { skipOwned?: boolean } = {},
): Promise<{ hasCharacter: boolean; achieved: Set<string>; active: Set<string>; skipped: MetricQueryName[] }> {
  const base = await loadJudgeBase(userId, serverId);
  if (!base.hasCharacter) return { hasCharacter: false, achieved: new Set(), active: new Set(), skipped: [] };
  if (!base.statsReady) await db.execute(sql`select enhance_stats_rebuild(${userId}::uuid, ${serverId}::smallint)`);
  const skip = opts.skipOwned === false ? new Set<MetricQueryName>() : skippableFor(base.owned);
  const m = await collectMetrics(userId, serverId, { skip, statsReady: true });
  const achieved = new Set<string>();
  for (const [code, rule] of Object.entries(RULES)) if (rule(m)) achieved.add(code);
  const active = await activeConditionals(userId, serverId, m);
  for (const code of active) achieved.add(code);
  return { hasCharacter: true, achieved, active, skipped: [...skip] };
}

/**
 * 발견 판정 + 원장 기록(멱등). 칭호 화면 진입 등 lazy 시점에 호출.
 * 반환: 이번에 새로 발견된 code 목록.
 */
// 판정 결과 인스턴스 캐시는 judge-cache.ts(장비 칭호 즉시 확인이 장착 변경 때 비운다).
const JUDGE_TTL_MS = 30_000;

export async function discoverTitles(
  userId: string,
  serverId: number,
): Promise<{ found: string[]; active: Set<string> }> {
  const ck = `${userId}:${serverId}`;
  const hit = judgeCache.get(ck);
  if (hit && Date.now() - hit.at < JUDGE_TTL_MS) return hit.result;
  const { hasCharacter, achieved, active } = await computeAchievedTitles(userId, serverId);
  // 캐릭터 존재 가드(칭호 감사 4-e) — srv 쿠키 변조 등으로 캐릭터 없는 서버 번호가 오면
  // 판정도 원장 기록도 하지 않는다(checkin claim.ts의 서버 가드와 동일 원칙).
  if (!hasCharacter) {
    const empty = { found: [], active: new Set<string>() };
    // 빈 결과는 5초만 캐시 — 콜백 실패 후 자가복구로 캐릭터가 방금 생기는 레이스에서
    // 첫 발견을 30초나 막지 않게(적대 검수 5). at을 과거로 밀어 TTL을 앞당긴다.
    judgeCache.set(ck, { at: Date.now() - (JUDGE_TTL_MS - 5_000), result: empty });
    return empty;
  }

  // 조건이 강화된 칭호의 옛 보유자 잠금(0223) — 새 조건을 채웠으면 푼다. 표 미적용이어도 판정은 계속.
  const unlock = [...achieved].filter((c) => LEGACY_LOCKABLE.has(c));
  if (unlock.length) {
    await db
      .execute(sql`delete from title_legacy_locks where user_id=${userId}::uuid and server_id=${serverId}
        and title_code = any(array[${sql.join(unlock.map((c) => sql`${c}`), sql`, `)}]::text[])`)
      .catch(() => undefined);
  }

  const inserted: string[] = [];
  if (achieved.size) {
    const codes = [...achieved];
    const rows = (await db.execute(sql`
      insert into user_titles (user_id, server_id, title_code)
      select ${userId}::uuid, ${serverId}, unnest(array[${sql.join(codes.map((c) => sql`${c}`), sql`, `)}]::text[])
      on conflict (user_id, server_id, title_code) do nothing
      returning title_code
    `)) as unknown as { title_code: string }[];
    inserted.push(...rows.map((r) => r.title_code));
  }

  // 메타 칭호 — 발견 원장 자체가 조건(칭호 50 발견·히든 10 발견). 위 insert 반영 후 집계.
  const [meta] = (await db.execute(sql`
    select count(*)::int as total,
           count(*) filter (where title_code = any(array[${sql.join(HIDDEN_CODES.map((c) => sql`${c}`), sql`, `)}]::text[]))::int as hidden
    from user_titles where user_id=${userId}::uuid and server_id=${serverId}
  `)) as unknown as { total: number; hidden: number }[];
  const metaCodes: string[] = [];
  if (Number(meta?.total ?? 0) >= 50) metaCodes.push('medal_collector');
  if (Number(meta?.total ?? 0) >= 100) metaCodes.push('medal_collector_100'); // 훈장의 무게(2026-11-25)
  if (Number(meta?.hidden ?? 0) >= 10) metaCodes.push('treasure_hunt');
  if (metaCodes.length) {
    const rows = (await db.execute(sql`
      insert into user_titles (user_id, server_id, title_code)
      select ${userId}::uuid, ${serverId}, unnest(array[${sql.join(metaCodes.map((c) => sql`${c}`), sql`, `)}]::text[])
      on conflict (user_id, server_id, title_code) do nothing
      returning title_code
    `)) as unknown as { title_code: string }[];
    inserted.push(...rows.map((r) => r.title_code));
  }
  // 칭호 랭킹(업데이트 18) — 새로 발견한 게 있을 때만 내 값을 다시 센다(best-effort, 내부에서 오류를 삼킨다).
  if (inserted.length) await refreshTitlesMetric(userId, serverId);

  // 판정 시각(0187) — /me 진입 스로틀(maybeJudgeTitlesForBadge)이 이 값을 본다. 실패해도 판정 결과엔 영향 없음.
  await db
    .execute(sql`update characters set titles_judged_at = now() where user_id=${userId}::uuid and server_id=${serverId}`)
    .catch(() => undefined);

  // active 동봉 — 칭호 화면이 발견+활성을 한 번의 지표 수집으로 받게(중복 collectMetrics 제거).
  const result = { found: inserted, active };
  judgeCache.set(ck, { at: Date.now(), result });
  if (judgeCache.size > 500) judgeCache.clear(); // 러프한 상한 — 인스턴스 메모리 보호
  return result;
}

/** 히든 칭호 목록 — 메타 칭호(treasure_hunt) 집계용. defs의 hidden 플래그가 정본. */
const HIDDEN_CODES: string[] = [...TITLE_BY_CODE.values()].filter((d) => d.hidden).map((d) => d.code);

/** 대표 칭호 자격 — 영구형은 발견만으로, 조건부형은 지금 조건 충족까지. */
export async function representativeEligible(userId: string, serverId: number, code: string): Promise<boolean> {
  const discovered = (await db.execute(sql`
    select 1 from user_titles where user_id=${userId}::uuid and server_id=${serverId} and title_code=${code} limit 1
  `)) as unknown as unknown[];
  if (!discovered.length) return false;
  // 조건부 여부는 defs의 kind가 정본 — cat 문자열 추정은 영구형 해방(lib_first 등)을
  // 조건부로 오판해 장착 즉시 롤백되는 버그를 만들었다(2026-08-05).
  const def = TITLE_BY_CODE.get(code);
  if (!def) return false;
  if (LEGACY_LOCKABLE.has(code) && (await legacyLockedTitles(userId, serverId)).has(code)) return false;
  if (def.kind !== 'conditional') return true;
  // 최다 케이스 표적 검증(칭호 감사 3-a) — 장비 상태형·집행관은 장착 1~2쿼리로 끝난다.
  // 지표 27쿼리 전체 수집은 랭킹·스트릭 등 나머지 조건부에만. (아이템 발동 칭호는 영구형이라 위에서 이미 통과한다.)
  if (code === 'balance_master' || code === 'full_armed' || code === 'star_holder') {
    const eq = await equippedMap(userId, serverId);
    const lvls = [...eq.values()];
    if (code === 'balance_master') return lvls.length === 3 && lvls.every((v) => v === lvls[0]) && lvls[0]! >= 50;
    if (code === 'full_armed') return lvls.length === 3 && lvls.every((v) => v >= 100);
    return lvls.some((v) => v >= 200); // star_holder
  }
  if (code === 'zone_executor') {
    const zone = (await db.execute(sql`
      select 1 from zones where executor_user_id=${userId}::uuid and server_id=${serverId} limit 1
    `)) as unknown as unknown[];
    return zone.length > 0;
  }
  const act = await activeConditionalsCached(userId, serverId);
  return act.has(code);
}

/**
 * 장착 검증용 활성 캐시(감사 M8) — 종전엔 대표 장착 1회마다 지표 27쿼리 전체를 재수집했다.
 * 칭호 화면 진입(discoverTitles)이 방금 채운 judgeCache를 우선 재사용하고, 없으면 1회 계산 후
 * 같은 TTL로 보관. 30초 이내 스테일은 display의 표시 재검증이 어차피 걸러준다.
 */
const activeCache = new Map<string, { at: number; active: Set<string> }>();
async function activeConditionalsCached(userId: string, serverId: number): Promise<Set<string>> {
  const ck = `${userId}:${serverId}`;
  const j = judgeCache.get(ck);
  if (j && Date.now() - j.at < JUDGE_TTL_MS) return j.result.active;
  const hit = activeCache.get(ck);
  if (hit && Date.now() - hit.at < JUDGE_TTL_MS) return hit.active;
  const active = await activeConditionals(userId, serverId);
  activeCache.set(ck, { at: Date.now(), active });
  if (activeCache.size > 500) activeCache.clear(); // 러프한 상한 — 인스턴스 메모리 보호
  return active;
}

/** /me 진입 판정 스로틀 — 서버당 1시간. 이보다 잦으면 프로필 허브가 지표 수집(수십 쿼리)을 매번 떠안는다. */
const BADGE_JUDGE_INTERVAL_MS = 60 * 60_000;
/**
 * 선점 임대 시간(2026-11-06 업데이트 18) — 선점은 titles_judged_at을 "임대가 이만큼 뒤에 끝나는" 과거 시각으로 둔다.
 * 판정이 끝나면 discoverTitles가 진짜 시각(now)으로 바꾸고, 2.5s 경주에서 잘려 끝을 못 보면 1분 뒤 다음 진입이 다시 시도한다
 * (종전엔 다음 /me 진입이 곧바로 다시 시도했다 — 1시간 막히지 않게).
 */
const BADGE_JUDGE_LEASE_MS = 60_000;

/**
 * 새 칭호 배지용 판정(2026-09-03, 0187) — 판정의 기본 시점은 칭호 페이지 진입이지만, 그러면 판정으로
 * 발견한 칭호는 늘 "보는 순간 확인됨"이 되어 /me 메뉴 배지가 뜰 일이 없다. 프로필 진입 때도 이따금
 * 판정해 배지가 먼저 보이게 한다. 1시간 스로틀(characters.titles_judged_at) + 타임아웃 + 실패 무시 —
 * 배지는 부가 정보라 /me 렌더를 늦추거나 깨뜨리면 안 된다. 칭호 화면(discoverTitles 직접 호출)은 스로틀 없이 늘 새로 판정한다.
 *
 * 스로틀 확인과 선점을 한 문장으로(2026-11-06 업데이트 18) — 종전엔 select로 시각만 보고 판정 **끝에** 갱신해서,
 * 판정(수십 쿼리, 최대 수 초)이 도는 동안 다른 인스턴스·탭의 /me 진입이 모두 같은 판정을 겹쳐 돌렸다. 이제
 * 1시간이 지났을 때만 titles_judged_at을 임대 시각으로 바꾸는 UPDATE가 선점이 되어 한 번만 돈다.
 *  - 잠금 대기 없음: 선점은 `for update skip locked` — 다른 쓰기가 캐릭터 행을 잡고 있어도 /me가 기다리지 않는다
 *    (종전 select와 같음). 그때는 같은 문장의 잠금 없는 읽기로 종전처럼 판단해 선점 없이 판정한다.
 *  - 임대: 선점 시각은 BADGE_JUDGE_LEASE_MS 뒤 만료 — 판정이 잘리면 곧 다시 시도된다. 성공하면 discoverTitles가 now로 바꾼다.
 *  - 판정이 실패하면 선점을 되돌려 다음 진입이 바로 다시 시도한다(종전처럼).
 */
export async function maybeJudgeTitlesForBadge(userId: string, serverId: number, timeoutMs = 2500): Promise<void> {
  try {
    const [row] = (await db.execute(sql`
      with cur as (
        select titles_judged_at from characters where user_id=${userId}::uuid and server_id=${serverId}
      ),
      lockable as (
        select user_id, server_id from characters
        where user_id=${userId}::uuid and server_id=${serverId}
          and (titles_judged_at is null or titles_judged_at < now() - make_interval(secs => ${BADGE_JUDGE_INTERVAL_MS / 1000}))
        for update skip locked
      ),
      claim as (
        update characters c
           set titles_judged_at = now() - make_interval(secs => ${(BADGE_JUDGE_INTERVAL_MS - BADGE_JUDGE_LEASE_MS) / 1000})
          from lockable l
         where c.user_id = l.user_id and c.server_id = l.server_id
        -- 텍스트로 돌려받는다 — Date로 받으면 마이크로초가 잘려 아래 되돌리기의 같음 비교가 영영 안 맞는다.
        returning c.titles_judged_at::text as claimed
      )
      select exists(select 1 from cur) as has_char,
             (select titles_judged_at::text from cur) as prev,
             (select claimed from claim) as claimed,
             (select titles_judged_at is null or titles_judged_at < now() - make_interval(secs => ${BADGE_JUDGE_INTERVAL_MS / 1000}) from cur) as due
    `)) as unknown as { has_char: boolean; prev: string | null; claimed: string | null; due: boolean | null }[];
    // 캐릭터 없음(서버 미가입)이거나 1시간 안에 판정했다(다른 인스턴스가 방금 선점한 경우 포함) — 판정 대상 아님.
    if (!row?.has_char || !row.due) return;
    const claimed = row.claimed;
    const prev = row.prev;
    // claimed가 없는데 due = 행이 다른 쓰기에 잠겨 선점을 건너뛰었다 — 종전처럼 선점 없이 판정한다.
    const judging = discoverTitles(userId, serverId).catch(async (e: unknown) => {
      console.warn('[titles] badge judge failed', (e as Error).message);
      if (claimed == null) return;
      // 선점 되돌리기 — 그새 다른 판정(칭호 화면)이 시각을 바꿨으면 건드리지 않는다.
      await db
        .execute(sql`update characters set titles_judged_at = ${prev}::timestamptz
          where user_id=${userId}::uuid and server_id=${serverId} and titles_judged_at = ${claimed}::timestamptz`)
        .catch(() => undefined);
    });
    await Promise.race([judging, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
  } catch (e) {
    console.warn('[titles] badge judge skipped', (e as Error).message);
  }
}
