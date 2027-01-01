import 'server-only';

import { and, sql, eq, ne } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { profiles } from '@/lib/db/schema/profiles';
import { servers } from '@/lib/db/schema/server';
import { guilds } from '@/lib/db/schema/guild';
import { removeAllInquiryImagesForUser } from '@/lib/game/support/inquiry';
import { clearWorldBossOnExit } from '@/lib/game/world-boss/party';
import { rebuildChampionItems } from '@/lib/game/leaderboard/incremental';

/**
 * 회원탈퇴 — 게임 데이터 파기 + PII 제거, 결제·본인인증·미성년한도는 법정 보존(익명화 in-place).
 *
 * profiles 행은 삭제하지 않는다(iap_orders FK가 NO ACTION = 결제기록 보존 앵커). 대신 profiles에
 * 연결된 게임 데이터를 명시 삭제하고 withdrawn_at을 찍는다. 닉네임(characters)·아바타(user_profiles)는
 * 삭제로 제거된다. 재로그인 시 캐릭터가 없으므로 신규처럼 온보딩(즉시 재가입=새 시작).
 *
 * 보존(삭제 안 함): iap_orders, iap_refunds, identity_verifications, monthly_purchase_limits.
 * 길드장은 위임/해산 선행 필요(LEADER_MUST_TRANSFER) — guilds.leader FK 보호.
 * auth.users(카카오 이메일)는 이 함수 밖(withdraw-actions.anonymizeAuthUser)에서 익명화한다 —
 * profiles→auth CASCADE + iap_orders→profiles NO ACTION 때문에 삭제 대신 이메일만 무효화(S2).
 */
export class WithdrawError extends Error {
  constructor(public code: 'LEADER_MUST_TRANSFER') {
    super(code);
    this.name = 'WithdrawError';
  }
}

/**
 * 탈퇴가 **의도적으로 남기는** 테이블 — tests/withdraw-coverage.test.ts가 이 목록과 삭제문을
 * 합쳐 public 전 테이블을 덮는지 검사한다. 새 테이블은 삭제문을 추가하거나 여기 사유와 함께
 * 등재해야 한다(컷오버 가드와 같은 원리 — 수동 목록 누락이 두 스크립트에서 반복돼 절차화).
 */
export const WITHDRAW_PRESERVED: Record<string, string> = {
  profiles: '결제 기록 보존 앵커(iap FK) — withdrawn_at 마킹만',
  iap_orders: '전자상거래법 5년 보존', iap_refunds: '전자상거래법 5년 보존',
  identity_verifications: '법정 보존(청소년보호 판정 원장)', monthly_purchase_limits: '미성년 한도 원장',
  diamond_ledger: '재화 감사 원장 — 결제 분쟁 추적 축(iap_orders와 동축). 칭호 재화 지표는 현 캐릭터 생성 이후로 스코프(judge.ts)',
  referral_attributions: '1인 1회 잠금 — 지우면 탈퇴·재가입으로 추천 보상 무한 재지급(2026-07-22 주석)',
  patron_milestone_grants: '후원 구간 보상 원장(0175) — iap_orders와 동축 보존. 지우면 재가입 시 누적 결제 구간이 다시 지급됨',
  support_inquiries: '분쟁 추적(본문 보존·이미지만 파기 — 함수 내 update)',
  raids: '레이드 엔티티 — 호스트 탈퇴 후에도 참가자를 위해 진행·정산 유지(2026-08-27). 호스트 표시는 characters 부재로 "탈퇴한 대장장이"',
  raid_participants: '참가·피해 기록 — 페이즈 판정 원천(total_damage 합). PII 없음', raid_attacks: '공격 로그 — 피해 이력·감사. PII 없음',
  world_bosses: '월드보스 엔티티(서버 단위, 유저 축 없음, 0228)',
  world_boss_parties: '원정대 기록 — 대장이 탈퇴해도 다른 원정대원의 전투 기록·보상 근거(레이드와 같은 원칙). 모집 중이던 것은 탈퇴 훅이 해산 처리, 표시는 "탈퇴한 대장장이"',
  world_boss_party_members: '원정대 참가·피해 기록 — 보스 누적 피해·원정대 보상의 원천. PII 없음',
  world_boss_solo_runs: '개인 월드보스 도전 기록(0253) — 보스 누적 피해(공동 페이즈)의 원천. PII 없음. 재가입 캐릭터의 집계는 캐릭터 생성 이후 판만 센다',
  world_boss_guild_hits: '길드 토벌 공격 기록(0257~0259) — 길드원 공격 목록·정산 확정의 원천. PII 없음. 순위표에 들어간 피해의 근거라 남긴다 — 탈퇴 뒤엔 캐릭터가 없어 공격 목록(characters 조인)에서 빠지고, 칭호 집계는 캐릭터 생성 이후 공격만 센다',
  world_boss_guild_parts: '길드 토벌 머리별 길드 피해(0257) — 길드 축 순위표, 유저 축 없음(해산 때 FK cascade)',
  world_boss_guild_results: '길드 토벌 정산 결과(0257) — 길드 축 기록, 유저 축 없음',
  world_boss_weak_reveals: '약점 공개 기록 — 보스별 공개 상태의 원천(0230). finder_user_id·닉네임은 탈퇴 때 비운다(함수 내 update)',
  // 아래 둘은 이 브랜치 스키마에 없는 스테이징 전용 표(다른 브랜치 마이그레이션) — 그 기능을 머지할 때 삭제/보존을 다시 분류한다(10-11 3차 감사에서 탈퇴 분류 테스트가 스테이징 표 목록으로 돌아 걸렸다).
  familiars: '패밀리어 P1(0188, feat/familiar) — 스테이징 전용, 머지 때 재분류',
  guild_rank_leaders: '길드 랭킹 1위 기록(다른 브랜치) — 스테이징 전용, 머지 때 재분류',
  guild_audit_log: '길드 감사 기록 — 삭제 후 잔존이 존재 목적', admin_actions: '운영 조치 감사',
  admin_mail_logs: '운영 발송 감사',
  milestone_firsts: '최초 이정표 순위(0218) — 지우면 다음 도달자가 빈 순위를 받아 "처음으로"가 사실과 달라진다. user_id 외 PII 없음. 재가입 캐릭터는 judge가 reached_at >= characters.created_at만 인정해 칭호가 되살아나지 않음', tower_pools: '무한의 탑 주간 요구 장비(0222) — 서버 단위 표, 유저 데이터 없음', payment_alerts: '결제 사고 원장', client_errors: '오류 수집(운영)',
  chat_messages: '공개 채널 7일 보존 정책(크론 정리) — 귓속말만 즉시 파기(0155 주석)',
  chat_reports: 'chat_messages 정리 주기와 동행', chat_blocks: '차단 목록 유지 — 재가입 시에도 차단 관계 보수적 유지',
  whisper_reports: 'whisper_messages 명시 삭제의 CASCADE로 소멸 — 직접 삭제 불필요',
  conquest_battles: '월드 역사(길드 단위)', world_chronicle: '월드 역사', world_events: '월드 역사',
  history_era_summaries: '월드 역사 — 서버별 시대 요약(0202, 유저 데이터 없음)',
  guild_tax_distributions: '길드 단위 기록', guilds: '길드 엔티티(리더 탈퇴는 위임/해산 선행)',
  guild_emblems: '길드 자산', guild_emblem_escrows: '길드 자산(에스크로)',
  throne_reigns: '월드 역사 — 왕좌(랭킹 1위) 재위 기록(0265). user_id 외 PII 없음, 탈퇴자는 화면에서 "떠난 대장장이"',
  throne_book_texts: '월드 역사 — 왕좌의 계보 본문(0266). 탈퇴자 이름이 바뀌면 사실표가 달라져 새 제안이 오고, 운영자가 적용하면 "떠난 대장장이"로 바뀐다',
  ranking_leaders: '메트릭당 1행(현 1위) — 시간당 크론이 재계산해 자가치유',
  cbt_carryover: '이월 보상 원장 — wipe 생존이 존재 이유', probability_snapshots: '법정 확률 공시',
  announcements: '전역', admin_scheduled_mails: '전역(운영 예약)', daily_supply_broadcasts: '전역 방송 기록',
  catalog_items: '전역', servers: '전역', zones: '전역', zone_adjacency: '전역',
  system_mode: '전역', cron_heartbeats: '크론 dead-man 원장', schema_migrations: '마이그레이션 원장',
  enhance_totals: '전역 누적 집계 스냅샷 1행(0198) — 유저 축이 없고 크론이 재계산해 자가치유',
  chuseok_contest_results: '추석 강화 대회 정산 결과(0214) — 확정 순위 기록, 탈퇴자는 화면에 "(탈퇴)"로 표시',
  chuseok_songpyeon: '추석 송편 지갑(0213) — 원장 캐시, 이벤트 종료 뒤 일괄 정리. 순위·수령은 withdrawn_at으로 이미 제외',
  chuseok_songpyeon_ledger: '추석 송편 원장(0213) — 강화 성공 적립·교환 감사 기록, 이벤트 종료 뒤 일괄 정리',
  chuseok_songpyeon_claims: '추석 송편 도달 보상 수령 기록(0213) — 재가입 재수령 방지(이벤트 한정)',
  halloween_contest_results: '할로윈 강화 대회 정산 결과(0247) — 확정 순위 기록, 탈퇴자는 화면에 "(탈퇴)"로 표시',
  halloween_candy: '할로윈 사탕 지갑(0247) — 원장 캐시, 이벤트 종료 뒤 일괄 정리. 순위·수령은 withdrawn_at으로 이미 제외',
  halloween_candy_ledger: '할로윈 사탕 원장(0247) — 강화 성공 적립·교환 감사 기록, 이벤트 종료 뒤 일괄 정리',
  halloween_candy_claims: '할로윈 사탕 도달 보상 수령 기록(0247) — 재가입 재수령 방지(이벤트 한정)',
  christmas_contest_results: '크리스마스 강화 대회 정산 결과(0263) — 확정 순위 기록, 탈퇴자는 화면에 "(탈퇴)"로 표시',
  christmas_ornament: '크리스마스 오너먼트 지갑(0263) — 원장 캐시, 이벤트 종료 뒤 일괄 정리. 순위·수령은 withdrawn_at으로 이미 제외',
  christmas_ornament_ledger: '크리스마스 오너먼트 원장(0263) — 강화 성공 적립·교환 감사 기록, 이벤트 종료 뒤 일괄 정리',
  christmas_ornament_claims: '크리스마스 오너먼트 도달 보상 수령 기록(0263) — 재가입 재수령 방지(이벤트 한정)',
  christmas_board: '성탄 보드 말 위치·주사위·누적 보상(0264) — 이벤트 한정, 이벤트 종료 뒤 일괄 정리',
  christmas_board_daily: '성탄 보드 하루 할 일·구매 횟수(0264) — 재가입 당일 재수령 방지(이벤트 한정)',
  christmas_board_dice_ledger: '성탄 보드 주사위 원장(0264) — 받기·사기·굴리기 감사 기록, 이벤트 종료 뒤 일괄 정리',
  christmas_board_rolls: '성탄 보드 굴림 기록(0264) — 보상 지급 감사 기록, 이벤트 종료 뒤 일괄 정리',
};

export async function withdrawAccount(userId: string): Promise<void> {
  // 길드장이면 탈퇴 불가(위임/해산 먼저) — guilds.leader_user_id는 NO ACTION FK.
  // 닫힌(closed) 서버의 길드는 빼고 본다 — 닫힌 서버는 액션이 모두 막혀 위임·해산을 할 수 없고, 자산이 동결된
  // 서버라 길드장이 비어도 다룰 사람이 없다(profiles 행은 남으므로 FK도 깨지지 않는다).
  const [led] = await db
    .select({ id: guilds.id })
    .from(guilds)
    .innerJoin(servers, eq(servers.id, guilds.serverId))
    .where(and(eq(guilds.leaderUserId, userId), ne(servers.status, 'closed')))
    .limit(1);
  if (led) throw new WithdrawError('LEADER_MUST_TRANSFER');

  const uid = sql`${userId}::uuid`;
  // 탈퇴로 비운 도감 챔피언 자리(커밋 뒤 다음 사람으로 채운다 — 아래 codex_champions 삭제 주석).
  let vacatedChampions: [number, number][] = [];

  await db.transaction(async (tx) => {
    // 잠금 대기 상한(10-04 핫픽스) — 다른 트랜잭션이 이 유저의 행을 잡고 있으면 탈퇴가 잠금을 기다리다 함수 한도(60초)에
    // 끊겼다. 끊긴 트랜잭션은 잠금을 쥔 채 남아 재시도마다 다시 막혔다(메룽치킨 4회 연속 504). 트랜잭션 범위(SET LOCAL)라
    // 풀러 세션으로 새지 않는다(09-23 세션 SET 사고와 다름). 넘으면 오류로 끝나 '잠시 후 다시 시도'가 뜬다.
    await tx.execute(sql`set local lock_timeout = '8s'`);
    await tx.execute(sql`set local statement_timeout = '30s'`);
    // FK 자식 → 부모 순서. 대부분 profiles FK라 상호 독립이나, 명시 의존만 순서 보장.
    // 레이드(2026-08-27 개편): raids·raid_participants·raid_attacks는 **지우지 않는다**. 페이즈 판정이
    // 참가자 total_damage 합이라 호스트/참가자 기록을 지우면 진행 중 레이드의 체력이 되돌아가고, 호스트
    // 레이드를 지우면 cascade로 다른 참가자의 참여·보상까지 증발했다(8/27 실측: 탈퇴 3건으로 7명이
    // 일일 횟수만 소모·보상 0). 이 행들엔 PII가 없고 닉네임은 characters에서 해석되므로 캐릭터 삭제 후
    // 화면에는 "탈퇴한 대장장이"로 남는다(채팅과 같은 규칙). 본인 귀속 파생 행(초대·보상·요청·카운트)만 정리.
    await tx.execute(sql`delete from raid_invites where invitee_user_id = ${uid} or inviter_user_id = ${uid}`);
    await tx.execute(sql`delete from raid_rewards where user_id = ${uid}`);
    await tx.execute(sql`delete from raid_join_requests where user_id = ${uid}`);
    await tx.execute(sql`delete from world_boss_join_requests where user_id = ${uid}`); // 월드보스 참가 신청(0228) — 본인 귀속
    await tx.execute(sql`update world_boss_weak_reveals set finder_user_id = null, finder_nickname = '' where finder_user_id = ${uid}`); // 발견자 익명화(0230, 공개 상태는 보존)
    await tx.execute(sql`delete from world_boss_invites where user_id = ${uid} or from_user_id = ${uid}`); // 오간 초대(0234) — 본인 귀속
    // 개인 월드보스 최고 기록(0253) — 순위·정산은 이미 탈퇴자를 빼고 세므로 남길 이유가 없고, 남기면 재가입한 새 캐릭터가
    // 옛 최고 기록·순위 보상을 이어받는다(11-16 검수 C2). 도전 판(runs)은 보스 누적 피해의 원천이라 남긴다.
    await tx.execute(sql`delete from world_boss_solo_records where user_id = ${uid}`);
    // 대장인 모집 중 원정대 해산(참가자는 다시 참가 가능). 싸운 기록은 보존(WITHDRAW_PRESERVED).
    await clearWorldBossOnExit(tx, userId, null);
    await tx.execute(sql`delete from raid_daily_counts where user_id = ${uid}`);
    await tx.execute(sql`delete from platform_daily where user_id = ${uid}`); // 0199 플랫폼별 접속(통계) — 개인 활동 기록이라 파기
    // 포인트 지갑(0197, 점검 반영) — 대난투 원장은 캐릭터와 함께 삭제. 마일리지 원장은 iap_orders와 동축이라
    // **남기고** 잔액만큼 상계 행(탈퇴 소멸)을 넣는다: 지우면 소급 스크립트 재실행 때 order:<id> 적립이 되살아나
    // 재가입 계정에 마일리지가 부활한다(diamond_ledger·patron_milestone_grants를 보존하는 것과 같은 원칙).
    // (대난투 원장 삭제는 맨 아래 characters 삭제 **뒤에** 한다 — 아래 주석.)
    // 0211부터 마일리지는 서버별 지갑 — 지갑마다 상계 행을 넣고 지갑을 비운다(멱등 키에 서버 포함).
    // 지갑을 **지우면서** 그 행의 잔액으로 상계 행을 만든다(한 문장). 먼저 읽고 나중에 지우면, 그 사이 커밋된 교환·
    // 적립·환불 회수가 상계에 빠져 원장 합이 0이 되지 않는다(재가입 뒤 소급 스크립트가 그 차이를 잔액으로 되살린다).
    // DELETE는 다른 트랜잭션이 잡은 행을 기다렸다가 최신 값을 돌려준다(2026-10-06 3차 점검).
    await tx.execute(sql`
      with w as (delete from mileage_wallets where user_id = ${uid} returning server_id, balance)
      insert into point_ledger (user_id, server_id, kind, delta, note, ref)
      select ${uid}::uuid, w.server_id, 'mileage', -w.balance, '탈퇴 소멸',
             ${'withdraw:' + userId + ':' + Date.now()} || ':s' || w.server_id
      from w where w.balance > 0
    `);
    // 포인트 상점 추가 횟수(0226) — 그날 산 횟수 기록뿐이라 캐릭터와 함께 지운다.
    await tx.execute(sql`delete from point_extra_buys where user_id = ${uid}`);

    // 길드(멤버십·신청·배치·로그). 길드장 아님은 위에서 보장.
    // 집행관 해제(전수 감사 2026-08-21) — profiles는 소프트 삭제라 FK SET NULL이 안 걸린다.
    // 남기면 그 구역은 executor_user_id≠null이라 방치 중립화에서 영구 면제(B안 유지비용 우회)
    // + 지도에 닉네임 없는 유령 집행관.
    await tx.execute(sql`update zones set executor_user_id = null where executor_user_id = ${uid}`);
    await tx.execute(sql`delete from guild_join_requests where user_id = ${uid}`);
    await tx.execute(sql`delete from guild_join_rejections where user_id = ${uid}`); // 0179 거절 기록(FK cascade지만 명시)
    await tx.execute(sql`delete from avatar_return_requests where user_id = ${uid}`); // 0183 아바타 반환 요청(FK cascade지만 명시)
    await tx.execute(sql`delete from enhance_presets where user_id = ${uid}`); // 0246 강화 프리셋(FK cascade지만 명시)
    await tx.execute(sql`delete from guild_battle_deployments where user_id = ${uid}`);
    await tx.execute(sql`delete from guild_leave_log where user_id = ${uid}`);
    // 길드 로그에 '길드를 떠났습니다'를 남긴다(12-10 탕후루 문의 — 계정 삭제 땐 기록이 없어 길드원이 갑자기 사라진 것처럼 보였다).
    // 길드 나가기와 같은 'leave'라 계정 삭제 사실은 드러나지 않는다. 캐릭터가 곧 지워지므로 닉네임을 detail에 남긴다.
    await tx.execute(sql`
      insert into guild_audit_log (server_id, guild_id, actor_user_id, action, detail)
      select gm.server_id, gm.guild_id, gm.user_id, 'leave', jsonb_build_object('nickname', c.nickname)
      from guild_members gm
      left join characters c on c.user_id = gm.user_id and c.server_id = gm.server_id
      where gm.user_id = ${uid}
    `);
    await tx.execute(sql`delete from guild_members where user_id = ${uid}`);
    await tx.execute(sql`delete from guild_contribution_stash where user_id = ${uid}`); // 0217 기여도 보관분 — 재가입 복원 차단

    // 신고(내가 한 신고 + 내 프로필 대상 신고) → user_profiles보다 먼저.
    await tx.execute(
      sql`delete from profile_reports where reporter_user_id = ${uid} or profile_id in (select id from user_profiles where user_id = ${uid})`,
    );

    // 우편(수령로그 → 우편), 출석(로그 → 상태), 배틀패스(구간 → 상태).
    await tx.execute(sql`delete from mail_claim_logs where user_id = ${uid}`);
    await tx.execute(sql`delete from mailbox where user_id = ${uid}`);
    // 파견(0172) — 미션·상태 전부 유저 귀속 데이터.
    await tx.execute(sql`delete from expeditions where user_id = ${uid}`);
    await tx.execute(sql`delete from expedition_state where user_id = ${uid}`);
    await tx.execute(sql`delete from checkin_claim_logs where user_id = ${uid}`);
    await tx.execute(sql`delete from user_checkin_state where user_id = ${uid}`);
    await tx.execute(sql`delete from battlepass_segments where user_id = ${uid}`);
    await tx.execute(sql`delete from battlepass_state where user_id = ${uid}`);

    // 강화/초월/보급 이력·상태.
    await tx.execute(sql`delete from enhancement_logs where user_id = ${uid}`);
    await tx.execute(sql`delete from enhance_stats where user_id = ${uid}`);
    await tx.execute(sql`delete from tower_battles where user_id = ${uid}`);
    await tx.execute(sql`delete from tower_claims where user_id = ${uid}`);
    await tx.execute(sql`delete from tower_progress where user_id = ${uid}`);
    // 월드보스 출전 아바타(0268, #748) — 아바타를 고른 기록일 뿐이라 남길 이유가 없다.
    await tx.execute(sql`delete from world_boss_sortie_avatars where user_id = ${uid}`);
    await tx.execute(sql`delete from tower_pool_rerolls where user_id = ${uid}`); // 0245 내가 다시 뽑은 요구 장비 — profiles는 마킹만이라 cascade가 안 돈다
    await tx.execute(sql`delete from title_legacy_locks where user_id = ${uid}`);
    await tx.execute(sql`delete from enhance_equip_stats where user_id = ${uid}`);
    await tx.execute(sql`delete from gem_time_reductions where user_id = ${uid}`);
    await tx.execute(sql`delete from enhancement_jobs where user_id = ${uid}`);
    await tx.execute(sql`delete from transcend_logs where user_id = ${uid}`);
    await tx.execute(sql`delete from supply_open_logs where user_id = ${uid}`);
    await tx.execute(sql`delete from user_supply_boxes where user_id = ${uid}`);
    await tx.execute(sql`delete from user_equipment where user_id = ${uid}`);
    await tx.execute(sql`delete from equipment_change_logs where user_id = ${uid}`);

    // 상점/보급 지급 기록(주기 멱등용 — 재가입 시 새 시작이라 제거).
    await tx.execute(sql`delete from daily_supply_grants where user_id = ${uid}`);
    await tx.execute(sql`delete from premium_daily_grants where user_id = ${uid}`);
    await tx.execute(sql`delete from shop_free_claims where user_id = ${uid}`);
    await tx.execute(sql`delete from shop_purchases where user_id = ${uid}`);

    // 대난투 참가(챔피언 기록은 익명화로 보존 — 아래 set null).
    await tx.execute(sql`delete from melee_participants where user_id = ${uid}`);
    await tx.execute(sql`update melee_battles set champion_user_id = null where champion_user_id = ${uid}`);

    // 친구·공유·광고·푸시.
    await tx.execute(sql`delete from friend_request_declines where decliner_id = ${uid} or requester_id = ${uid}`); // 0195 거절 기록
    await tx.execute(sql`delete from friend_links where requester_id = ${uid} or addressee_id = ${uid}`);
    // ⚠ referral_attributions는 **삭제하지 않는다**(2026-07-22). 이 행이 추천 보상 1인 1회의
    //   유일한 잠금장치라, 지우면 "탈퇴 → 다시 시작"만으로 추천인에게 보상이 무한 재지급된다
    //   (재가입 시 profiles.created_at은 그대로라 신규 가입 판정도 계속 통과, 쿠키는 7일 유지).
    //   PII 없음(내부 id 쌍 + 공개코드) + profiles 행 자체가 결제 앵커로 보존되므로 잔존 무해.
    await tx.execute(sql`delete from shares where user_id = ${uid}`);
    await tx.execute(sql`delete from ad_views where user_id = ${uid}`);
    await tx.execute(sql`delete from push_pending where user_id = ${uid}`);
    await tx.execute(sql`delete from push_subscriptions where user_id = ${uid}`);
    // 귓속말(0155) — profiles 행이 결제 앵커로 남아 CASCADE가 발동하지 않으므로 명시 삭제한다.
    // 사적 통신이라 공개 채널(chat_messages, 7일 보존)과 달리 탈퇴 즉시 파기가 맞다. 상대 화면의
    // 대화도 함께 사라지지만, 떠난 사람의 사담을 남기는 쪽이 더 나쁜 선택이다.
    await tx.execute(sql`delete from whisper_reads where user_id = ${uid} or peer_user_id = ${uid}`);
    await tx.execute(sql`delete from whisper_messages where from_user_id = ${uid} or to_user_id = ${uid}`);

    // 리더보드·개인 기록 — 캐릭터가 사라지면 보드의 값도 유령이 된다(0103·v2 증분화 후속).
    await tx.execute(sql`delete from leaderboard_ranks where user_id = ${uid}`);
    // 도감 챔피언 — 탈퇴 유저가 랭크 슬롯을 계속 점유하면 유령 챔피언이 된다(leaderboard와 동일 취지).
    // 빈 슬롯은 커밋 뒤 그 아이템만 다시 계산해 바로 채운다(2026-11-06 업데이트 18 — 길드원 목록 후광도 이 표를 읽게 되어,
    // 종전 실시간 계산처럼 즉시 반영되도록. 정지 경로 removeUserFromBoards와 같은 방식).
    vacatedChampions = (
      (await tx.execute(sql`delete from codex_champions where user_id = ${uid} returning server_id, catalog_item_id`)) as unknown as {
        server_id: number;
        catalog_item_id: number;
      }[]
    ).map((r) => [Number(r.server_id), Number(r.catalog_item_id)]);
    await tx.execute(sql`delete from user_milestones where user_id = ${uid}`);
    await tx.execute(sql`delete from user_daily_stats where user_id = ${uid}`);

    // ── 2026-08-13 감사 보강 — 컷오버(0782e935)와 같은 수동 목록 누락이 여기에도 있었다.
    //  · challenge_claims/events: PK가 (user, server, id)라 잔존 시 **재가입 유저의 도전과제
    //    보상이 전부 "이미 수령"으로 막힌다** — '새 시작' 원칙의 직접 위반(실피해).
    //  · user_titles(0149): 진행도는 전부 지워지는데 칭호 발견만 남으면 진행 0 계정이
    //    업적 칭호를 달고 시작한다(컷오버에서 잡은 것과 동일 클래스).
    //  · announcement_poll_votes: 유저 데이터 — profiles가 보존 앵커라 CASCADE가 안 탄다.
    //  ⚠ 새 테이블을 만들면 tests/withdraw-coverage.test.ts가 분류를 강제한다(잔존이 옳으면
    //    WITHDRAW_PRESERVED에 사유와 함께 등재).
    await tx.execute(sql`delete from challenge_claims where user_id = ${uid}`);
    await tx.execute(sql`delete from challenge_events where user_id = ${uid}`);
    await tx.execute(sql`delete from user_titles where user_id = ${uid}`);
    // 칭호 발견 보상 수령 기록(0191) — PK (user, server, count)가 잔존하면 재가입 유저의 50·100개 달성 상자가
    // "이미 수령"으로 막힌다(challenge_claims와 같은 클래스). profiles 보존 앵커라 CASCADE가 안 탄다.
    await tx.execute(sql`delete from title_milestone_claims where user_id = ${uid}`);
    await tx.execute(sql`delete from recap_2026 where user_id = ${uid}`);
    await tx.execute(sql`delete from announcement_poll_votes where user_id = ${uid}`);

    // 아바타(프로필 생성잡 → 활성프로필 SET NULL → 프로필) + 캐릭터(닉네임).
    await tx.execute(sql`delete from profile_generation_jobs where user_id = ${uid}`);
    await tx.execute(sql`delete from user_profiles where user_id = ${uid}`);
    await tx.execute(sql`delete from characters where user_id = ${uid}`);
    // 대난투 원장은 캐릭터를 지운 **뒤에** 지운다 — 진행 중이던 교환·추가 횟수 구매·발표 적립은 캐릭터 행을 잡고 있어
    // 위 삭제가 그 커밋을 기다린다. 먼저 지우면 그 거래의 원장 행이 삭제 뒤에 커밋돼 주인 없는 행으로 남고,
    // 재가입 뒤 소급 스크립트가 그 점수를 새 캐릭터에 넣는다(2026-10-06 3차 점검).
    await tx.execute(sql`delete from point_ledger where user_id = ${uid} and kind = 'melee'`);

    // PII 제거 마킹 — profiles 자체는 결제 보존 앵커라 유지. 활성 프로필/배경 초기화 + 탈퇴 시각.
    // 본인인증 파생 필드도 클리어(감사 F-14) — 연도 해시는 후보 ~120개라 사실상 가역이라
    // "탈퇴 시 지체 없이 파기" 대상. 결제 경로 판정(minorStatus)은 법정 보존 원장인
    // identity_verifications를 읽으므로 영향 없음 — 이 필드들은 설정 화면 표시 전용.
    await tx
      .update(profiles)
      .set({
        activeBackground: null,
        withdrawnAt: new Date(),
        birthYearHash: null,
        isAdult: false,
        identityVerifiedAt: null,
        verifiedPhone: null, // 0143 — 법정 보존 항목 아님, 탈퇴 시 지체 없이 파기

      })
      .where(eq(profiles.id, userId));

    // 문의 첨부 이미지 경로 클리어(0116) — 문의 행(본문)은 분쟁 추적용 보존이지만,
    // 이미지는 PII 밀도가 높아(결제내역 스크린샷 등) 탈퇴 시 파기. 파일 실체는 tx 밖에서.
    await tx.execute(sql`update support_inquiries set image_paths = '{}' where user_id = ${uid}`);
  });

  // 비운 도감 챔피언 자리 채우기(best-effort, tx 밖 — 실패는 시간별 전체 재계산이 교정).
  await rebuildChampionItems(vacatedChampions).catch((e) => console.warn('[withdraw] codex rebuild failed', (e as Error).message));

  // 스토리지 첨부 파기(best-effort, tx 밖) — private 버킷이라 남아도 노출은 없음.
  await removeAllInquiryImagesForUser(userId);
}
