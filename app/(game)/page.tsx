import { Fragment } from 'react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { getActiveServerId } from '@/lib/game/servers';
import { sql } from 'drizzle-orm';

import { WorldBossSprite } from '@/components/WorldBossSprite';
import { assetUrl } from '@/lib/asset-versions';
import { getSessionUserId, shouldHidePaidContent } from '@/lib/auth/session';
import { db } from '@/lib/db/client';
import { withTimeout } from '@/lib/db/with-timeout';
import { freeStatusFromClaims } from '@/lib/game/shop/free';
import { kstDateString } from '@/lib/kst';

import { getWorldFeed } from '@/lib/game/world/event';
import { listPublishedAnnouncementSummaries, getUserPollVotes } from '@/lib/game/announcement';
import { getTutorialState } from '@/lib/game/tutorial';
import { getChallengeStatus } from '@/lib/game/challenges/status';
import { getTodayTicker } from '@/lib/game/today/stats';
import { chuseokPhase } from '@/lib/game/chuseok/config';
import { countClaimableSongpyeon } from '@/lib/game/chuseok/songpyeon';
import { halloweenPhase } from '@/lib/game/halloween/config';
import { countClaimableCandy } from '@/lib/game/halloween/candy';
import { christmasPhase } from '@/lib/game/christmas/config';
import { countClaimableOrnament } from '@/lib/game/christmas/ornament';
import { TodayTicker } from './TodayTicker';
import { CHALLENGES, COMPLETE_BONUS } from '@/lib/game/challenges/defs';
import { RAID_MAX_PARTICIPANTS,
  expeditionSlotsFor,
  EXPEDITION_DAILY_LIMIT_SINCE_ISO,
  RAID_DAILY_CAP,
  TOWER_DAILY_ATTEMPTS,
  towerOpenFloorsNow,
} from '@/lib/game/balance';

import { AnnouncementBoard } from './AnnouncementBoard';
import { ConquestCardStatus } from './ConquestCardStatus';
import { BattlePassBanner } from './BattlePassBanner';
import { DailySupplyCard } from './DailySupplyCard';
import { HomeBannerCarousel } from './HomeBannerCarousel';
import { ChuseokBanner } from './ChuseokBanner';
import { HalloweenBanner } from './HalloweenBanner';
import { ChristmasBanner } from './ChristmasBanner';
import { RecapBanner } from './RecapBanner';
import { RECAP_SERVER_ID, recapBannerOn } from '@/lib/game/recap/period';
import { WorldBossHomeBanners, type WorldBossHomeBannerData } from './WorldBossHomeBanner';
import { WORLD_BOSS_BANNER_COOKIE, parseClosedBossIds } from '@/lib/game/world-boss/home-banner';
import { worldBossGlow, worldBossName } from '@/lib/game/world-boss/bosses';
import { WORLD_BOSS_LEFT_NOTE_MS } from '@/lib/game/guild/balance';
import { CheckinPopupGate } from './CheckinPopup';
import { RankingTop3Card } from './RankingTop3Card';
import { WorldTicker } from './WorldTicker';

/**
 * WIREFRAMES §1 — 홈 (메뉴 허브). 오늘의 보급(미수령 시) + 2×N 메뉴 그리드.
 * 각 카드 = Pixellab 픽셀아트 배경(public/sprites/hub/*.png) + 하단 그라데이션
 * 텍스트(이름 + 한 줄 설명). 장비/강화 현황 정보 없음(강화 화면 전용).
 *
 * 일일 보급 노출(SCREEN-ANALYSIS §6 P0-1, 2026-05-25):
 *  - layout이 ensureDailyMail로 매 접속 자동 적재(KST 자정 기준 멱등 PK).
 *  - 본 페이지는 "오늘 KST 발급분 중 미수령 1건 이상"이면 wide 카드 노출.
 *  - 수령 완료(claimed_at) 시 카드 숨김 → 다음 KST 00:00에 재등장.
 */
// 메뉴 9카드 + 게시판 = 10칸(2열 짝수) — 월드맵/파견(최상단) + 무한의 탑/대난투/레이드/길드/보급/상점/우편함. 무한의 탑이 들어와 홀수가 되어
// 길드 카드를 다시 넣었다(2026-09-30, 08-30엔 파견에 자리 양보). 인벤토리는 바텀네비로.
const MENU = [
  {
    href: '/guild/map',
    label: '세계지도',
    desc: '지역 점령전',
    bg: '/sprites/guild/worldmap.png', // 실제 점령 지도 재활용(카드=실제 맵 일치)
    tint: '#1a2330',
    scale: 1.5, // 정사각 지도를 가로 카드에 꽉 차게 — 좌우 바다 여백 제거(중앙 왕국 확대)
  },
  {
    href: '/expedition',
    label: '파견',
    desc: '파견대를 보내보세요', // 실제 문구는 expeditionDesc(보드 상태)로 동적 대체
    bg: '/sprites/hub/expedition.png',
    tint: '#1f2a16',
    scale: 1,
  },
  {
    href: '/tower',
    label: '무한의 탑',
    desc: '한 층씩 끝없이', // 실제 문구는 towerDesc(최고 돌파 층)로 동적 대체
    bg: '/sprites/tower/bg/home.png', // 가로형 탑 입구(2026-09-29, Pixellab Pro 512×176)
    tint: '#1b2440',
    scale: 1,
  },
  {
    href: '/melee',
    label: '대난투',
    desc: '매일 9시 개시', // 실제 문구는 meleeDesc(배틀 상태)로 동적 대체

    bg: '/sprites/hub/melee.png',
    tint: '#3a2e16',
    scale: 1,
  },
  {
    href: '/raid',
    label: '레이드',
    desc: '보스 도전',
    bg: '/sprites/hub/raid.png',
    tint: '#3a1419',
    scale: 1,
  },
  {
    href: '/guild',
    label: '길드',
    desc: '함께 성장·점령',
    bg: '/sprites/hub/guild.png',
    tint: '#2a2012',
    scale: 1,
  },
  {
    href: '/gacha',
    label: '보급',
    desc: '랜덤 장비 획득',
    bg: '/sprites/hub/gacha.png',
    tint: '#143a2a',
    scale: 1,
  },
  {
    href: '/shop',
    label: '상점',
    desc: '다이아·보급상자 구매',
    bg: '/sprites/hub/shop.png',
    tint: '#1c2238',
    scale: 1,
  },
  {
    href: '/mail',
    label: '우편함',
    desc: '받은 보상 확인',
    bg: '/sprites/hub/mail.png',
    tint: '#2a1f0c',
    scale: 1,
  },
] as const;

/** 지역색 — 월드맵 노드와 일치(WorldMapView REGION). 거주지 카드 강조용. */
const REGION_COLOR: Record<string, string> = {
  volcano: '#ef4444',
  temple: '#60a5fa',
  swamp: '#22c55e',
  orc: '#f97316',
  kingdom: '#fbbf24',
  angel: '#c084fc',
};

export default async function HomePage() {
  const userId = await getSessionUserId();
  const serverId = await getActiveServerId();
  // CBT 기간엔 일반 유저에게 성장패스(결제 콘텐츠) 배너를 숨김. 테스터·정식 출시 시 노출.
  const hidePaid = await shouldHidePaidContent();
  // (game) layout이 가드하므로 정상 흐름엔 null 아님. 폴백 안전.
  let hasUnclaimedDaily = false;
  let hasUnclaimedCheckin = false;
  let checkinDayProgress = 0;
  /** 메뉴 카드 우상단 알림 뱃지. 0이면 미노출. */
  const counts: Record<string, number> = {
    '/enhance': 0,
    '/gacha': 0,
    '/mail': 0,
    '/raid': 0,
    '/shop': 0,
  };

  // 대난투 카드 상태 문구 — KST 09:00 개시 / 09:30 발표(MELEE §3).
  //  발표 전: 진행 전("오늘 9시 개시") / 진행 중 / 집계 중. 발표 후: 우승자 닉네임.
  //  시각 판정은 서버 시계(SQL now())로(CLAUDE §3.2) — 아래 melee 조회에서 phase 산출.
  let meleeDesc = '매일 9시 개시';
  let expeditionDesc = '파견대를 보내보세요';
  let expeditionCanSend = false;
  let towerDesc = '한 층씩 끝없이';
  let raidJoinable = 0;
  /** 발표 후 우승자 닉네임(있으면 카드에서 색상 강조 렌더). */
  let meleeChampion: string | null = null;
  /** 발표 후 회차(제N회 우승). */
  let meleeEdition = 0;
  /** 월드맵 카드 — 현재 거주 구역명(지역색 강조). 미배정/미소속이면 null. */
  let residenceName: string | null = null;
  let residenceRegion: string | null = null;
  // 세계지도 카드 — 점령전(매일 KST 23:00 = UTC 14:00, 한국 DST 없음). 진행중(23시대) 여부 +
  // 다음 23:00까지 카운트다운(targetMs=다음 23:00의 UTC epoch). 진행중 여부는 로그인 시 DB 시계로 갱신.
  let conquestInProgress = new Date().getUTCHours() === 14; // 로그아웃/콜드 폴백(KST 23시대)
  /** 최신 공개 연대기 날짜 — 미열람이면 카운트다운 대신 '새 역사' 티저(열람 판정은 클라 localStorage). */
  let latestChronicleDay: string | null = null;
  /** 그날 헤드라인(마커 제거 평문) — 있으면 티저 문구로 사용, 없으면 '새로운 역사가 쓰였다'. */
  let chronicleHeadline: string | null = null;
  let worldBossStage: number | null = null;
  let worldBossKindCode: string | null = null;
  let worldBossZone: string | null = null; // 보스가 머무는 구역 이름 — 카드 설명 '○○에 월드보스 출현'
  const worldBossBanners: WorldBossHomeBannerData[] = []; // 홈 무대 배너(docs/WORLD-BOSS.md §9) — 보스가 머무는 동안
  const conquestTargetMs = (() => {
    const n = new Date();
    const t = new Date(n);
    t.setUTCHours(14, 0, 0, 0); // KST 23:00
    if (t.getTime() <= n.getTime()) t.setUTCDate(t.getUTCDate() + 1);
    return t.getTime();
  })();

  if (userId) {
    const kstToday = kstDateString();
    // 홈 카드/배지 전체를 **단일 SQL 1왕복**으로 — 일일보급·출석·강화/보급/우편/레이드
    // 배지·대난투 phase·거주지·상점 무료 클레임을 스칼라 서브쿼리로 한 행에 모음.
    // (이전: Promise.all 9쿼리 → 커넥션 9개 동시 요구로 콜드/포화 시 타임아웃 빈발.
    //  이제 핸드셰이크 1회·~30ms. 콜드/hang 시 가드로 무한대기 방지, CLAUDE §11.4.)
    try {
      const closedBossIds = parseClosedBossIds((await cookies()).get(WORLD_BOSS_BANNER_COOKIE)?.value); // 닫은 배너 보스 id 목록(쿠키)
      const [row] = (await withTimeout(
        db.execute(sql`
          select
            (select count(*)::int from mailbox
               where user_id = ${userId}::uuid and server_id = ${serverId} and sender_label = '일일 보급' and claimed_at is null
                 and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date)
              as daily_unclaimed,
            (select last_claimed_kst_day::text from user_checkin_state where user_id = ${userId}::uuid and server_id = ${serverId})
              as checkin_last,
            (select day_progress from user_checkin_state where user_id = ${userId}::uuid and server_id = ${serverId})
              as checkin_dp,
            (select count(*)::int from enhancement_jobs
               where user_id = ${userId}::uuid and server_id = ${serverId} and status = 'running' and complete_at <= now())
              as enhance_ready,
            (select coalesce(sum(count),0)::int from user_supply_boxes where user_id = ${userId}::uuid and server_id = ${serverId})
              as supply_sum,
            (select count(*)::int from mailbox
               where user_id = ${userId}::uuid and server_id = ${serverId} and claimed_at is null
                 and (expires_at is null or expires_at > now()))
              as mail_unclaimed,
            (select count(*)::int from raid_rewards rr join raids r on r.id = rr.raid_id where rr.user_id = ${userId}::uuid and r.server_id = ${serverId} and rr.claimed_at is null)
              as raid_unclaimed,
            -- 참여 가능 레이드(2026-07-16 고객 문의) — 남이 연 active 레이드 중 미참여, 일일 한도(5 + 오늘 산 +1회) 여유 시만.
            (select case when coalesce((select started_count from raid_daily_counts
                     where user_id = ${userId}::uuid and server_id = ${serverId}
                       and kst_date = (now() at time zone 'Asia/Seoul')::date), 0)
                   >= ${RAID_DAILY_CAP} + coalesce((select sum(count) from point_extra_buys
                     where user_id = ${userId}::uuid and server_id = ${serverId} and item = 'raid'
                       and kst_date = (now() at time zone 'Asia/Seoul')::date), 0) then 0
              else (select count(*)::int from raids r
                     where r.server_id = ${serverId} and r.status = 'active' and r.expire_at > now()
                       and r.host_user_id <> ${userId}::uuid
                       and not exists (select 1 from raid_participants rp
                                        where rp.raid_id = r.id and rp.user_id = ${userId}::uuid)
                       -- 정원 여유(호스트 포함 상한) — 만석 레이드는 참여 불가(2026-07-16 오표기 수정)
                       and (select count(*)::int from raid_participants rp3 where rp3.raid_id = r.id) < ${RAID_MAX_PARTICIPANTS}
                       -- 가시성 — 내가 발견 가능한 레이드만: 친구 공개(호스트와 친구) 또는 길드 공개(같은 길드)
                       and (
                         (r.friend_share <> 'off' and exists (
                            select 1 from friend_links fl
                            where fl.server_id = r.server_id and fl.status = 'accepted'
                              and ((fl.requester_id = r.host_user_id and fl.addressee_id = ${userId}::uuid)
                                or (fl.addressee_id = r.host_user_id and fl.requester_id = ${userId}::uuid))))
                         or
                         (r.guild_share <> 'off' and exists (
                            select 1 from guild_members gm1
                            join guild_members gm2 on gm2.guild_id = gm1.guild_id and gm2.server_id = gm1.server_id
                            where gm1.user_id = r.host_user_id and gm2.user_id = ${userId}::uuid
                              and gm1.server_id = r.server_id))
                       )) end)
              as raid_joinable,
            -- 파견: 수령 대기(귀환 완료)·진행 중 카운트 — 카드 동적 문구용.
            (select count(*)::int from expeditions
               where user_id = ${userId}::uuid and server_id = ${serverId}
                 and status = 'running' and complete_at <= now()) as exp_claimable,
            (select count(*)::int from expeditions
               where user_id = ${userId}::uuid and server_id = ${serverId}
                 and status = 'running' and complete_at > now()) as exp_running,
            -- 오늘(KST) 출발 횟수 — '오늘 파견 N/M'의 N(보낸 기준, 추가 파견 포함 — 파견 화면 헤더와 같은 값).
            (select count(*)::int from expeditions
               where user_id = ${userId}::uuid and server_id = ${serverId}
                 and started_at is not null and (started_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date
                 and started_at >= ${EXPEDITION_DAILY_LIMIT_SINCE_ISO}::timestamptz) as exp_started_today,
            -- 오늘 산 '추가 파견' 칸 수(10-10) — 열린 슬롯에 더해 '오늘 파견 N/M'의 M.
            (select coalesce(sum(count), 0)::int from point_extra_buys
               where user_id = ${userId}::uuid and server_id = ${serverId} and item = 'expedition'
                 and kst_date = (now() at time zone 'Asia/Seoul')::date) as exp_extra,
            -- 파견 대기 칸 수 계산용 — 열린 슬롯(계정 합산 강화) - 진행 - 완료.
            (select coalesce(sum(enhance_level), 0)::int from user_equipment
               where user_id = ${userId}::uuid and server_id = ${serverId}) as exp_enhance_sum,
            -- 대난투: 서버 시계로 phase(개시 전/진행/발표 후) + 오늘 배틀 상태·우승자 닉.
            case
              when n.kst::time < time '09:00' then 'before'
              when n.kst::time < time '09:30' then 'running'
              else 'after'
            end as melee_phase,
            b.status::text as melee_status,
            -- 우승자 닉네임은 그 회차 스냅샷(finale.roster rank 1) 우선 — 현재 닉 변경과 무관. 없으면 현재닉 폴백.
            coalesce(
              (select elem->>'nickname'
                 from jsonb_array_elements(
                   case when jsonb_typeof(b.finale->'roster') = 'array' then b.finale->'roster' else '[]'::jsonb end
                 ) elem
                 where (elem->>'rank')::int = 1
                 limit 1),
              cc.nickname
            ) as melee_champ,
            (select count(*)::int from melee_battles where server_id = ${serverId} and battle_date <= n.kst::date) as melee_edition,
            rz.name as residence_name,
            rz.region::text as residence_region,
            extract(hour from n.kst)::int as kst_hour,
            -- 상점 무료 클레임 — 주기 비교는 JS(freeStatusFromClaims, 단일 진실).
            coalesce(
              (select json_agg(json_build_array(slot, period_key)) from shop_free_claims where user_id = ${userId}::uuid and server_id = ${serverId}),
              '[]'::json
            ) as free_claims,
            -- 최신 공개 연대기(kst_day < 오늘 = 자정 공개분) — '새 역사' 티저 판정용(읽음은 클라 localStorage).
            (select max(kst_day)::text from world_chronicle where server_id = ${serverId} and kst_day < n.kst::date)
              as chron_day,
            (select headline from world_chronicle where server_id = ${serverId} and kst_day < n.kst::date
              order by kst_day desc limit 1)
              as chron_headline,
            -- 홈 무대 배너 재료 — 구역·주인 길드(문양)·페이즈·떠나는 시각·모집 중 원정대 수. 보스가 둘이면 **내 길드가 주인인 보스**(아직 안 싸운 것) 먼저, 없으면 가장 최근(10-11 사용자 — 거주 무소속 조건은 자격 규칙과 달라 뺐다).
            -- 종료 뒤 24시간(WORLD_BOSS_LEFT_NOTE_MS)은 **내가 참여한(싸운) 보스만** 흑백 '원정 종료' 배너(결과 보기, 10-11 사용자) — 출현 중 보스가 있으면 그쪽이 먼저. 종료 배너의 길드는 전리품을 받은 길드.
            -- 보스가 둘 이상이면 배너를 슬라이드로(11-14 사용자) — 같은 순서로 최대 5개.
            (select coalesce(json_agg(x.j order by x.o1, x.o2, x.o3, x.at desc), '[]'::json) from (
             select json_build_object('id', b.id::text, 'region', b.region, 'bossCode', b.boss_code, 'zone', z.name, 'status', b.status,
                      'owner', case when b.status = 'left' then sg.name else og.name end, 'ownerEmblem', case when b.status = 'left' then sg.emblem_url else og.emblem_url end, 'ownerColor', case when b.status = 'left' then sg.emblem_color else og.emblem_color end,
                      'stage', b.stage, 'leaveAt', b.leave_at, 'lootDiamond', b.loot_diamond, 'lootBoxes', b.loot_boxes,
                      'recruiting', (select count(*)::int from world_boss_parties p where p.boss_id = b.id and p.status = 'recruiting')) as j,
               (case when b.status = 'active' then 0 else 1 end) as o1,
               (case when og.id is not null and exists (select 1 from guild_members gm where gm.guild_id = og.id and gm.user_id = ${userId}::uuid and gm.server_id = ${serverId})
                     then 0 else 1 end) as o2,
               (case when exists (select 1 from world_boss_party_members m where m.boss_id = b.id and m.user_id = ${userId}::uuid)
                       or exists (select 1 from world_boss_guild_hits h where h.boss_id = b.id and h.user_id = ${userId}::uuid)
                       or exists (select 1 from world_boss_solo_records r where r.boss_id = b.id and r.user_id = ${userId}::uuid and r.server_id = ${serverId}
                                     and r.best_at >= (select c.created_at from characters c where c.user_id = r.user_id and c.server_id = r.server_id))
                     then 1 else 0 end) as o3,
               b.spawn_at as at
               from world_bosses b join zones z on z.id = b.zone_id left join guilds og on og.id = z.owner_guild_id left join guilds sg on sg.id = b.settled_guild_id
              where b.server_id = ${serverId}
                and ((b.status = 'active' and b.leave_at > now())
                     or (b.status = 'left' and b.leave_at > now() - ${WORLD_BOSS_LEFT_NOTE_MS} * interval '1 millisecond'
                         and (exists (select 1 from world_boss_party_members m join world_boss_parties p on p.id = m.party_id
                                      where m.boss_id = b.id and m.user_id = ${userId}::uuid and p.status = 'departed')
                              or exists (select 1 from world_boss_guild_hits h where h.boss_id = b.id and h.user_id = ${userId}::uuid)
                              -- 카르나스는 보상이 길드 세금으로 간다 — 보상을 받은 길드의 길드원이면 직접 치지 않았어도 결과 배너(12-06 사용자)
                              or exists (select 1 from world_boss_guild_results gr join guild_members gm on gm.guild_id = gr.guild_id and gm.server_id = gr.server_id
                                          where gr.boss_id = b.id and gm.user_id = ${userId}::uuid and gm.server_id = ${serverId} and (gr.diamond > 0 or gr.boxes > 0))
                              or exists (select 1 from world_boss_solo_records r where r.boss_id = b.id and r.user_id = ${userId}::uuid and r.server_id = ${serverId}
                                     and r.best_at >= (select c.created_at from characters c where c.user_id = r.user_id and c.server_id = r.server_id)))))
                and not (b.id = any(${`{${closedBossIds.join(',')}}`}::bigint[]))
              order by o1, o2, o3, at desc
              limit 5) x) as wb_banners,
            -- 홈 메뉴 세계지도 카드의 작은 보스 — 배너 닫기 쿠키와 무관하게 출현 중 보스(10-11 3차: 배너를 닫으면 카드 보스도 사라지던 것)
            (select json_build_object('zone', z.name, 'stage', b.stage, 'bossCode', b.boss_code) from world_bosses b join zones z on z.id = b.zone_id
              where b.server_id = ${serverId} and b.status = 'active' and b.leave_at > now() order by b.spawn_at desc limit 1) as wb_card,
            -- 무한의 탑(docs/TOWER.md) — 카드 설명(최고 돌파 층)·배지(오늘 남은 도전 = 하루 도전 − 오늘 진 횟수).
            (select best_floor from tower_progress where user_id = ${userId}::uuid and server_id = ${serverId}) as tower_best,
            (select case when loss_day = n.kst::date then losses else 0 end from tower_progress
               where user_id = ${userId}::uuid and server_id = ${serverId}) as tower_losses,
            (select coalesce(sum(count), 0)::int from point_extra_buys
               where user_id = ${userId}::uuid and server_id = ${serverId} and item = 'tower'
                 and kst_date = (now() at time zone 'Asia/Seoul')::date) as tower_extra
          from (select (now() at time zone 'Asia/Seoul') kst) n
          left join melee_battles b on b.battle_date = n.kst::date and b.server_id = ${serverId}
          left join characters cc on cc.user_id = b.champion_user_id and cc.server_id = ${serverId}
          left join characters me on me.user_id = ${userId}::uuid and me.server_id = ${serverId}
          left join zones rz on rz.id = me.residence_zone_id
          limit 1
        `),
        3000,
        'home.cards',
      )) as unknown as Array<{
        daily_unclaimed: number;
        checkin_last: string | null;
        checkin_dp: number | null;
        enhance_ready: number;
        supply_sum: number;
        mail_unclaimed: number;
        raid_unclaimed: number;
        raid_joinable: number;
        exp_claimable: number;
        exp_running: number; exp_started_today: number;
        exp_enhance_sum: number;
        exp_extra: number | null;
        melee_phase: 'before' | 'running' | 'after';
        melee_status: string | null;
        melee_champ: string | null;
        melee_edition: number;
        residence_name: string | null;
        residence_region: string | null;
        kst_hour: number;
        free_claims: [string, string][];
        chron_day: string | null;
        chron_headline: string | null;
        wb_card: { zone: string; stage: number; bossCode: string } | null;
        wb_banners: { id: string; region: string; bossCode: string; zone: string; status: 'active' | 'left'; owner: string | null; ownerEmblem: string | null; ownerColor: string | null; stage: number; leaveAt: string; lootDiamond: string | number; lootBoxes: number; recruiting: number }[] | null;
        tower_best: number | null;
        tower_losses: number | null;
        tower_extra: number | null;
      }>;

      if (row) {
        hasUnclaimedDaily = (row.daily_unclaimed ?? 0) > 0;
        hasUnclaimedCheckin = (row.checkin_last ?? null) !== kstToday;
        checkinDayProgress = row.checkin_dp ?? 0;
        counts['/enhance'] = row.enhance_ready ?? 0;
        counts['/gacha'] = row.supply_sum ?? 0;
        counts['/mail'] = row.mail_unclaimed ?? 0;
        counts['/raid'] = row.raid_unclaimed ?? 0;
        raidJoinable = row.raid_joinable ?? 0;
        const expClaimable = row.exp_claimable ?? 0;
        // 카드 문구(2026-08-31): '오늘 파견 N/M' — N = 오늘 출발한 슬롯(보낸 기준), M = 열린 슬롯. 남았으면 강조색.
        // 수령할 완료 파견은 숫자 배지(counts)로.
        const expOpen = Math.max(0, expeditionSlotsFor(row.exp_enhance_sum ?? 0)) + Number(row.exp_extra ?? 0);
        const expSent = Math.min(expOpen, Number(row.exp_started_today ?? 0));
        expeditionDesc = `오늘 파견 ${expSent}/${expOpen}`;
        expeditionCanSend = expSent < expOpen;
        if (expClaimable > 0) counts['/expedition'] = expClaimable;
        // 무한의 탑 — 설명은 최고 돌파 층, 배지는 오늘 남은 도전(다 오르면 배지 없음).
        const towerBest = Number(row.tower_best ?? 0);
        towerDesc = towerBest > 0 ? `${towerBest}층 돌파` : '1층부터 도전';
        if (towerBest < towerOpenFloorsNow()) counts['/tower'] = Math.max(0, TOWER_DAILY_ATTEMPTS + Number(row.tower_extra ?? 0) - Number(row.tower_losses ?? 0));
        // CBT 일반 유저는 상점 전체가 '준비 중'(ShopClosed) — 무료 수령 뱃지가 상시 3으로 떠서
        // 들어가면 닫혀 있는 오표시 방지(2026-07-13). 심사/어드민·정식 출시에는 정상 계산.
        counts['/shop'] = hidePaid // 위에서 구한 값(같은 요청에서 두 번 묻던 것)
          ? 0
          : Object.values(
              freeStatusFromClaims(
                (row.free_claims ?? []).map(([slot, periodKey]) => ({ slot, periodKey })),
              ),
            ).filter(Boolean).length;
        residenceName = row.residence_name ?? null;
        residenceRegion = row.residence_region ?? null;
        // 23시대(23:00~24:00) = 점령전 진행중(DB 시계 권위).
        conquestInProgress = row.kst_hour === 23;
        latestChronicleDay = row.chron_day ?? null;
        // 세계지도 카드의 보스 표시도 배너와 같은 보스 행에서(같은 보스를 세 번 읽던 것을 하나로, 10-11 감사). 배너 닫힘 쿠키와 무관.
        worldBossStage = row.wb_card ? Number(row.wb_card.stage) : null; // 메뉴 카드의 작은 보스는 머무는 동안만, 배너 닫기와 무관(10-11 3차)
        worldBossZone = row.wb_card?.zone ?? null;
        worldBossKindCode = row.wb_card?.bossCode ?? null; // 카드의 작은 보스 그림도 그 종류로(12-04: 카르나스가 불사조로 보이던 것)
        // 닫아 둔 보스는 SQL에서 이미 걸렀다(쿠키 목록, 보스가 둘이면 안 닫은 쪽이 온다) — 클라이언트에서 숨기면 새로고침 때 보였다 사라진다(10-11 사용자).
        for (const wb of row.wb_banners ?? []) {
          const leaveMs = new Date(wb.leaveAt).getTime();
          worldBossBanners.push({
            id: wb.id, region: wb.region, bossCode: wb.bossCode, name: worldBossName(wb.bossCode), zone: wb.zone, owner: wb.owner, ownerEmblem: wb.ownerEmblem, ownerColor: wb.ownerColor, stage: Number(wb.stage),
            hoursLeft: Math.max(0, Math.floor((leaveMs - Date.now()) / 3_600_000)), recruiting: Number(wb.recruiting),
            ended: wb.status === 'left', hoursAgo: Math.max(0, Math.floor((Date.now() - leaveMs) / 3_600_000)), lootDiamond: Number(wb.lootDiamond), lootBoxes: Number(wb.lootBoxes),
          });
        }
        // 헤드라인 마커({g|이름}·{z|이름}·{u|닉|코드}) → 평문. 카드 desc의 truncate가 말줄임 처리.
        chronicleHeadline =
          row.chron_headline?.replace(/\{[gzu]\|([^}|]+)(?:\|[^}]*)?\}/g, '$1').trim() || null;
        // phase별 문구. 발표 후(after) + revealed면 우승자, 닉 미상(더미)이면 발표 문구.
        if (row.melee_phase === 'before') meleeDesc = '오늘 9시 개시';
        else if (row.melee_phase === 'running') meleeDesc = '난투 진행 중';
        else if (row.melee_status === 'revealed') {
          if (row.melee_champ) {
            meleeChampion = row.melee_champ;
            meleeEdition = row.melee_edition ?? 0;
          } else meleeDesc = '오늘의 결과 발표';
        } else if (row.melee_status == null) {
          // 오늘 배틀 행 자체가 없음 — 9시 이후 오픈한 서버·참가자 0명인 날(run 조기 반환).
          // 집계할 것이 없는데 '집계 중'이 자정까지 뜨던 문제(2026-07-13) → 다음 회차 안내로.
          meleeDesc = '내일 9시 개시';
        } else meleeDesc = '결과 집계 중'; // 행 있고 미공개 — 실제 집계 창(09:30~10:00)
      }
    } catch {
      // 콜드/hang → 카드 + 알림 숨김(기본 false/0). 메뉴 그리드는 정상 노출.
    }
  }

  // 월드 소식 티커 — 헤더 하단 고정, 최근 10건 롤링(클릭 시 /world 전체). 콜드/hang 시 빈 배열로 degrade.
  // 월드피드 + 게시판(공지) 병렬 조회(독립 — §11.4 왕복 최소화). 콜드/hang 시 각각 빈 배열로 degrade.
  // 한가위(2026-09, lib/game/chuseok) — 대회·수령 기간에만 배너. 받을 도달 보상이 있으면 송편 문구로.
  const chuseokPh = chuseokPhase();
  const chuseokOn = chuseokPh === 'accrue' || chuseokPh === 'claim';
  // 할로윈(2026-10, lib/game/halloween) — 추석과 같은 방식.
  const halloweenPh = halloweenPhase();
  const halloweenOn = halloweenPh === 'accrue' || halloweenPh === 'claim';
  // 크리스마스(2026-12, lib/game/christmas) — 할로윈과 같은 방식.
  const christmasPh = christmasPhase();
  const christmasOn = christmasPh === 'accrue' || christmasPh === 'claim';
  const [worldFeed, announcements, tutState, chgStatus, todayStats, chuseokClaimable, halloweenClaimable, christmasClaimable] = userId
    ? await Promise.all([
        withTimeout(getWorldFeed(serverId, 10), 2500, 'home.worldfeed').catch(() => []),
        // 요약(최신 1건만 본문) — 목록 본문 ~45KB를 상세 열람 시 lazy로(감사 C 오버패칭).
        withTimeout(listPublishedAnnouncementSummaries(30, serverId), 2000, 'home.ann').catch(() => []),
        // 튜토리얼 미완료 유저에겐 공지 강제 팝업을 억제(온보딩 우선) — 신규 유저가 공지에 가려
        // 튜토리얼을 못 보던 문제(2026-07-13 CBT 피드백). 실패 시 done으로 폴백(팝업 정상 노출).
        withTimeout(getTutorialState(userId, serverId), 1500, 'home.tut').catch(
          () => ({ phase: 'done' as const, step: null }),
        ),
        // 도전 과제 진행/수령가능 — 홈 전용 카드용(실패 시 null → 카드 기본 표시).
        withTimeout(getChallengeStatus(userId, serverId, hidePaid), 2000, 'home.chg').catch(
          () => null,
        ),
        // 오늘의 인생강화 티커(0120) — 실패 시 null(티커 미노출).
        withTimeout(getTodayTicker(userId, serverId), 2000, 'home.today').catch(() => null),
        // 한가위 송편 — 기간 밖이면 쿼리 0. 실패 시 0(대회 문구로 폴백).
        chuseokOn ? withTimeout(countClaimableSongpyeon(userId, serverId), 1500, 'home.chuseok').catch(() => 0) : Promise.resolve(0),
        // 할로윈 사탕 — 기간 밖이면 쿼리 0. 실패 시 0(대회 문구로 폴백).
        halloweenOn ? withTimeout(countClaimableCandy(userId, serverId), 1500, 'home.halloween').catch(() => 0) : Promise.resolve(0),
        // 크리스마스 오너먼트 — 기간 밖이면 쿼리 0. 실패 시 0(대회 문구로 폴백).
        christmasOn ? withTimeout(countClaimableOrnament(userId, serverId), 1500, 'home.christmas').catch(() => 0) : Promise.resolve(0),
      ])
    : [[], [], { phase: 'done' as const, step: null }, null, null, 0, 0, 0];
  const tutorialActive = tutState.phase !== 'done';
  // 공지 투표 — poll 있는 공지에 한해 내 투표만 로드(집계는 유저 비노출). poll 없으면 쿼리 0.
  const pollAnnIds = announcements.filter((a) => a.poll).map((a) => BigInt(a.id));
  const myPollVotes =
    userId && pollAnnIds.length > 0
      ? await withTimeout(getUserPollVotes(userId, pollAnnIds), 1500, 'home.pollvotes').catch(() => ({}))
      : {};

  return (
    <>
      {/* 출석 자동 팝업(2026-07-22, /checkin 대체) — 인트로 모달과 겹칠 때만 억제.
          종전엔 튜토리얼 전 구간(active) 억제라, 중도 이탈 계정이 자동 만료(3일)까지 출석
          수령 자체가 불가했다(전수 감사 2026-08-21 — 출석 진입점이 이 팝업뿐). */}
      {userId && tutState.phase !== 'intro' ? (
        <CheckinPopupGate unclaimed={hasUnclaimedCheckin} dayProgress={checkinDayProgress} hold={tutorialActive} />
      ) : null}
      {worldFeed.length > 0 && <WorldTicker entries={worldFeed} />}
      <div className="flex flex-col gap-3 px-4 py-4">
      <RankingTop3Card />
      {/* 오늘의 인생강화 티커(0120) — 랭킹 바로 아래 1줄, /today 진입점(2026-07-16 확정).
          신규(장비 0·활동 0)에겐 숨김 — '전투력 0' 노출 방지. */}
      {todayStats && (todayStats.combat > 0 || todayStats.attempts > 0) ? (
        <TodayTicker data={todayStats} />
      ) : null}
      {/* 도전 과제 배너 — 일회성 온보딩 리워드(0118). 캐러셀 배너와 동일 규격(h-16),
          랭킹 바로 아래(2026-07-15 위치·크기 확정). 수령 가능 시 앰버 글로우. */}
      {(() => {
        // 진행도·총 보상은 항상 전 과제 기준 — 완주 판정 분모와 동일해야 배너 숫자가 거짓말을 안 한다.
        const total = CHALLENGES.length;
        const totalDiamond = CHALLENGES.reduce((a, c) => a + c.diamond, 0) + COMPLETE_BONUS.diamond;
        const claimedN = chgStatus ? CHALLENGES.filter((c) => chgStatus.claimed.has(c.id)).length : 0;
        const claimable = chgStatus?.claimable ?? 0;
        // 배너 은퇴 조건 = 완주 보너스 수령 **그리고** 개별 과제도 전부 수령. 완주 뒤에 과제가 추가되면
        // (파견 3종, 2026-08-31) 배너가 다시 나타나 새 과제를 받을 수 있다 — 완주 보너스는 그대로 유지.
        const allDone = (chgStatus?.completeClaimed ?? false) && claimedN === total;
        if (allDone) return null;
        return (
          <Link prefetch={false}
            href="/challenges"
            className={`relative isolate block h-16 w-full min-w-0 overflow-hidden rounded-xl border transition active:scale-[0.99] ${
              claimable > 0
                ? 'border-amber-500/70 shadow-[0_0_14px_rgba(245,158,11,0.3)]'
                : 'border-amber-600/40'
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={assetUrl('/sprites/hub/challenges.png')}
              alt=""
              aria-hidden
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover"
              style={{ imageRendering: 'pixelated' }}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
            <div className="relative z-10 flex h-full w-full items-center px-3.5">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold tracking-wider text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  도전 과제
                </div>
                <div className="truncate text-[12px] font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  모든 콘텐츠 정복하고 💎{totalDiamond.toLocaleString('ko-KR')} 받기
                </div>
              </div>
              {claimable > 0 ? (
                <span className="shrink-0 animate-pulse rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-extrabold text-white shadow">
                  받을 보상 {claimable}
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white/90">
                  {claimedN}/{total}
                </span>
              )}
            </div>
          </Link>
        );
      })()}
      {/* 월드보스 출현 배너 — 보스가 머무는 동안 캐러셀 위(10-11 사용자: 홈에서 바로 들어갈 입구). */}
      {worldBossBanners.length > 0 && <WorldBossHomeBanners list={worldBossBanners} />}
      <HomeBannerCarousel>
        {/* 진행 중인 이벤트가 첫 장(12-31 군필여고생 문의: 결산 배너가 앞에 있어 크리스마스가 끝난 줄 앎). */}
        {userId && christmasOn ? <ChristmasBanner claimable={christmasClaimable} phase={christmasPh} /> : null}
        {/* 2026 결산(12/24~12/31 배너, 스테이징은 날짜와 무관하게 미리 보인다) */}
        {userId && serverId === RECAP_SERVER_ID && (recapBannerOn() || process.env.VERCEL_ENV !== 'production') ? <RecapBanner /> : null}
        {userId && halloweenOn ? <HalloweenBanner claimable={halloweenClaimable} phase={halloweenPh} /> : null}
        {userId && chuseokOn ? <ChuseokBanner claimable={chuseokClaimable} phase={chuseokPh} /> : null}
        {hasUnclaimedDaily ? <DailySupplyCard /> : null}
        {/* 성장패스 상시 배너 — 캐러셀 마지막 슬라이드. CBT엔 일반 유저에게 숨김. */}
        {hidePaid ? null : <BattlePassBanner />}
      </HomeBannerCarousel>
      <div className="grid grid-cols-2 gap-2.5">
        {MENU.map((m) => {
          const count = counts[m.href] ?? 0;
          const badge = count > 99 ? '99+' : count > 0 ? String(count) : null;
          const isMeleeChamp = m.href === '/melee' && meleeChampion;
          const isWorldmapCard = m.href === '/guild/map';
          const desc =
            m.href === '/melee'
              ? meleeDesc
              : m.href === '/expedition'
                ? expeditionDesc
                : m.href === '/tower'
                  ? towerDesc
                : m.href === '/raid' && raidJoinable > 0
                  ? `참여 가능 레이드 ${raidJoinable}`
                  : m.desc;
          const descHot =
            (m.href === '/raid' && raidJoinable > 0) || (m.href === '/expedition' && expeditionCanSend); // 강조색
          return (
            <Fragment key={m.href}>
              {/* 게시판 카드 — 상점 뒤·우편함 앞. */}
              {m.href === '/mail' && (
                <AnnouncementBoard serverId={serverId} items={announcements} tint="#2b2147" holdPopup={tutorialActive} myVotes={myPollVotes} />
              )}
              <Link prefetch={false}
              href={m.href}
              data-tut={m.href === '/gacha' ? 'goto-gacha' : undefined}
              style={{ backgroundColor: m.tint }}
              className={`relative flex aspect-[50/17] isolate overflow-hidden rounded-2xl border border-zinc-800 transition active:scale-[0.98]`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={assetUrl(m.bg)}
                alt=""
                aria-hidden
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  imageRendering: 'pixelated',
                  transform: `scale(${m.scale})`,
                  transformOrigin: 'center',
                }}
              />
              {/* 월드보스가 머무는 동안 — 오른쪽 위에 작은 보스(제목·연대기 줄은 아래 그라데이션이라 겹치지 않는다). */}
              {isWorldmapCard && worldBossStage != null ? (
                <WorldBossSprite
                  kind={worldBossKindCode}
                  alt="월드보스"
                  className="absolute right-1 top-0.5 z-[1] h-8 w-8"
                  style={{ filter: `drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000) drop-shadow(0 0 4px ${worldBossGlow(worldBossKindCode)})` }}
                />
              ) : null}
              {badge ? (
                <span
                  aria-label={`알림 ${count}건`}
                  className="absolute top-1.5 right-1.5 z-10 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow ring-2 ring-zinc-900/50 tabular-nums"
                >
                  {badge}
                </span>
              ) : null}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-3 pt-5 pb-1.5">
                <div className="flex items-baseline gap-1.5">
                  <div className="shrink-0 text-sm leading-tight font-bold text-white drop-shadow-sm">
                    {m.label}
                  </div>
                  {/* 세계지도 카드 — 내 거주 구역명을 제목 바로 오른쪽에(라벨 없이, 설명과 같은 10px). */}
                  {isWorldmapCard && residenceName ? (
                    <span
                      className="min-w-0 truncate text-[10px] font-extrabold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                      style={{ color: REGION_COLOR[residenceRegion ?? ''] ?? '#fcd34d' }}
                    >
                      {residenceName}
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 truncate text-[10px] leading-tight text-white/85">
                  {isMeleeChamp ? (
                    <>
                      <span className="text-white/70">
                        {meleeEdition > 0 ? `제${meleeEdition}회 우승 ` : '우승 '}
                      </span>
                      <span className="font-extrabold text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {meleeChampion}
                      </span>
                    </>
                  ) : isWorldmapCard ? (
                    <ConquestCardStatus
                      inProgress={conquestInProgress}
                      targetMs={conquestTargetMs}
                      serverId={serverId}
                      chronicleDay={latestChronicleDay}
                      chronicleHeadline={chronicleHeadline}
                      worldBossStage={worldBossStage}
                      worldBossZoneName={worldBossZone}
                      nowIso={new Date().toISOString()}
                    />
                  ) : descHot ? (
                    <span className="font-extrabold text-emerald-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{desc}</span>
                  ) : (
                    desc
                  )}
                </div>
              </div>
              </Link>
            </Fragment>
          );
        })}
      </div>

      </div>
    </>
  );
}
