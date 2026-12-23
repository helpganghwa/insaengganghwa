import Link from 'next/link';
import { after } from 'next/server';

import { AppStoreMenuRow } from './AppStoreMenuRow';
import { sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { db } from '@/lib/db/client';
import { withTimeout } from '@/lib/db/with-timeout';
import { type Slot } from '@/lib/db/schema/equipment';
import { CharacterStage } from '@/components/CharacterStage';
import { GuildBadge } from '@/components/GuildBadge';
import { hasGeneratedCustomAvatar } from '@/lib/game/profile/queue';
import { combatPowerFromOwned } from '@/lib/game/equipment/combat-power';
import { liberatedItemRanks } from '@/lib/game/codex/ranking';
import { RECAP_SERVER_ID, recapMeItemOn } from '@/lib/game/recap/period';
import { profileSlotLimit } from '@/lib/game/balance';
import { getCatalogMap, completeCatalog } from '@/lib/game/catalog';
import { profileHref } from '@/lib/game/profile/href';

import { BoastLauncher } from '@/components/BoastModal';
import { TranscendSprite } from '@/components/TranscendSprite';
import { TitleTag } from '@/components/TitleTag';
import { HIDDEN_UNLESS_OWNED_CODES, visibleTitleTotal } from '@/lib/game/titles/judge';
import { maybeJudgeTitlesForBadge } from '@/lib/game/titles/judge';
import { resolveRepTitle } from '@/lib/game/titles/display';
import { rarityBorderStyle, hasRarityBorder, TranscendTag } from '@/components/RarityFrame';

import { NicknameEditor } from './NicknameEditor';
import { ReferralSection } from './ReferralSection';
import { INVITE_DIAMOND_PER_REFERRAL, INVITE_BOX_PER_REFERRAL } from '@/lib/game/referral/stats';

const SLOT_LABEL: Record<Slot, string> = { weapon: '무기', armor: '방어구', accessory: '장신구' };
const SLOT_EMOJI: Record<Slot, string> = { weapon: '⚔️', armor: '🛡️', accessory: '💍' };
const RECAP_MENU = { href: '/recap', icon: '📜', label: '2026 결산' };
const MENU = [
  { href: '/me/profiles', icon: '✨', label: '아바타 관리' },
  { href: '/me/titles', icon: '🎖️', label: '칭호' },
  { href: '/friends', icon: '👥', label: '친구' },
  { href: '/leaderboard', icon: '🏆', label: '랭킹' },
  { href: '/me/codex', icon: '📖', label: '도감' },
  { href: '/me/settings', icon: '⚙️', label: '설정' },
];

export default async function ProfilePage() {
  const userId = await getSessionUserId();
  const serverId = await getActiveServerId();
  if (!userId) return null;

  // 프로필·장비·아바타·추천수·친구요청수를 **단일 SQL 1왕복**으로(json 동봉). 장비는 보유
  // 전 인스턴스를 한 번만 스캔해 착용분(equippedSlot)을 JS에서 분기(이전: 착용/전체 2회 스캔).
  // liberatedItemRanks(캐시 쿼리)·getCatalogMap(캐시)만 병렬 → 7 DB왕복 → 2.
  // 콜드/hang 시 빈 결과로 degrade(가드, CLAUDE §11.4).
  type MeRow = {
    nickname: string | null;
    public_code: string | null;
    invite_code: string | null;
    is_admin: boolean | null;
    diamond: string | null;
    nickname_changed_count: number | null;
    active_profile_id: string | null;
    guild_emblem_url: string | null;
    guild_name: string | null;
    executor_zone: string | null;
    executor_zone_region: string | null;
    representative_title_code: string | null;
    referral_count: number;
    friend_req_count: number;
    friend_count: number;
    codex_got: number;
    codex_total: number;
    titles_found: number;
    avatar_slot_bonus: number | null;
    titles_pending_owned: number;
    titles_new: number;
    equipment: {
      catalogItemId: number;
      enhanceLevel: number;
      transcendLevel: number;
      equippedSlot: string | null;
    }[];
    avatars: { id: string; rotations: unknown }[];
  };
  // 새 칭호 배지(0187) — 판정은 칭호 페이지 진입이 기본이지만 배지가 먼저 보이려면 여기서도 이따금
  // 판정해야 한다. 1시간 스로틀·실패 무시(maybeJudgeTitlesForBadge 주석).
  // 응답 뒤에 돈다(2026-12-11 렉 조사) — 종전엔 판정을 최대 2.5초 기다린 뒤 화면을 그려 그 순간 /me가 늦게 열렸다.
  // 대가: 이번 판정으로 생긴 새 칭호 점은 다음에 /me를 열 때 보인다(칭호 화면 진입 판정은 그대로 즉시).
  after(() => maybeJudgeTitlesForBadge(userId, serverId, 20_000));

  const _r = await withTimeout(
    Promise.all([
      db.execute(sql`
        select
          c.nickname, p.public_code, p.invite_code, p.is_admin, c.diamond::text as diamond,
          c.nickname_changed_count, c.active_profile_id,
          g.emblem_url as guild_emblem_url, g.name as guild_name,
          z.name as executor_zone, z.region::text as executor_zone_region,
          c.representative_title_code,
          (select count(*)::int from referral_attributions where referrer_user_id = ${userId}::uuid) as referral_count,
          -- 차단 관계 제외 — 목록(getRequests)과 같은 기준. 다르면 숫자 배지만 남는 유령이 된다.
          (select count(*)::int from friend_links f where f.status = 'pending' and f.addressee_id = ${userId}::uuid and f.server_id = ${serverId}
             and not exists (select 1 from chat_blocks b
               where (b.user_id = ${userId}::uuid and b.blocked_user_id = f.requester_id)
                  or (b.user_id = f.requester_id and b.blocked_user_id = ${userId}::uuid))) as friend_req_count,
          -- 메뉴 우측 상태값(2026-08-02) — 프로필은 허브라 '어디로 갈지'를 여기서 정한다.
          -- 이미 도는 단일 쿼리에 서브쿼리로 얹어 왕복은 늘리지 않는다(CLAUDE §11.4).
          (select count(*)::int from friend_links
            where status = 'accepted' and server_id = ${serverId}
              and (requester_id = ${userId}::uuid or addressee_id = ${userId}::uuid)) as friend_count,
          (select count(distinct ue.catalog_item_id)::int from user_equipment ue
            join catalog_items ci on ci.id = ue.catalog_item_id and ci.active
            where ue.user_id = ${userId}::uuid and ue.server_id = ${serverId}) as codex_got,
          (select count(*)::int from catalog_items where active) as codex_total,
          (select count(*)::int from user_titles where user_id = ${userId}::uuid and server_id = ${serverId}) as titles_found,
          (select avatar_slot_bonus from characters where user_id = ${userId}::uuid and server_id = ${serverId}) as avatar_slot_bonus,
          -- 새 칭호(0187) — 아직 확인하지 않은 획득분. 메뉴 배지(친구 요청과 같은 붉은 숫자).
          (select count(*)::int from user_titles where user_id = ${userId}::uuid and server_id = ${serverId} and seen_at is null) as titles_new,
          -- 판정이 아직 없는 칭호 중 **이미 보유한** 수 — 발견 게이지 분모가 도달 가능해야 한다
          -- (visibleTitleTotal 주석). 미보유 PENDING·보유자 전용(최초 이정표)은 목록·분모 양쪽에서 빠진다.
          (select count(*)::int from user_titles where user_id = ${userId}::uuid and server_id = ${serverId}
             and title_code = any(array[${sql.join(HIDDEN_UNLESS_OWNED_CODES.map((c) => sql`${c}`), sql`, `)}]::text[])) as titles_pending_owned,
          coalesce((select json_agg(json_build_object(
              'catalogItemId', catalog_item_id, 'enhanceLevel', enhance_level,
              'transcendLevel', transcend_level, 'equippedSlot', equipped_slot))
            from user_equipment where user_id = ${userId}::uuid and server_id = ${serverId}), '[]'::json) as equipment,
          coalesce((select json_agg(json_build_object(
              'id', id, 'rotations', rotations) order by created_at desc)
            from user_profiles where user_id = ${userId}::uuid and server_id = ${serverId}), '[]'::json) as avatars
        from profiles p
          left join characters c on c.user_id = p.id and c.server_id = ${serverId}
          left join guild_members gm on gm.user_id = p.id and gm.server_id = ${serverId}
          left join guilds g on g.id = gm.guild_id
          left join zones z on z.executor_user_id = p.id and z.server_id = ${serverId}
        where p.id = ${userId}::uuid limit 1
      `) as unknown as Promise<MeRow[]>,
      liberatedItemRanks(userId, serverId),
      getCatalogMap(),
      hasGeneratedCustomAvatar(userId, serverId),
    ]),
    3500,
    'me.page',
  ).catch(() => null);
  const row = _r?.[0]?.[0] ?? null;
  // 칭호 검증 실패는 표시만 포기 — 여기서 던지면 /me 전체가 error.tsx로 떨어진다(칭호 감사 5-b).
  const repTitle = row
    ? await resolveRepTitle(row.representative_title_code ?? null, userId, serverId, row.executor_zone ?? null).catch(
        () => null,
      )
    : null;
  const libRanks = _r?.[1] ?? new Map<number, number>();
  const catMap = _r?.[2] ?? new Map();

  const allEquipment = row?.equipment ?? [];
  const equippedRaw = allEquipment.filter((e) => e.equippedSlot != null);
  const myProfiles = row?.avatars ?? [];
  // 첫생성 할인 배지 — 성공 생성 이력(accepted/admin-grant)이 없으면 노출. 삭제로 리셋 불가(서버 차감과 동일 기준).
  // 위 withTimeout Promise.all 안에서 병렬 조회(핫패스 미가드 순차 왕복 방지, me/create와 동일). 타임아웃 시 false.
  const hasCustomAvatar = _r?.[3] ?? false;
  const refN = row?.referral_count ?? 0;
  const referralStats = {
    totalReferrals: refN,
    totalDiamondEarned: refN * INVITE_DIAMOND_PER_REFERRAL,
    totalBoxEarned: refN * INVITE_BOX_PER_REFERRAL,
  };
  const friendReqCount = row?.friend_req_count ?? 0;
  const friendCount = row?.friend_count ?? 0;
  const titlesNew = row?.titles_new ?? 0;
  const codexGot = row?.codex_got ?? 0;
  const codexTotal = row?.codex_total ?? 0;
  const titlesFound = row?.titles_found ?? 0;
  const titlesTotal = visibleTitleTotal(row?.titles_pending_owned ?? 0);
  /**
   * 메뉴 우측 상태값 — 프로필은 허브라 '어디로 갈지'를 여기서 정한다. 라벨만 있으면 매번
   * 들어가 봐야 알 수 있었다(2026-08-02). 랭킹은 지표가 5종이라 한 값으로 못 줄여 제외.
   */
  const MENU_STATUS: Record<string, string | null> = {
    '/friends': friendCount > 0 ? `${friendCount}명` : null,
    '/me/profiles': `${myProfiles.length} / ${profileSlotLimit(Number(row?.avatar_slot_bonus ?? 0))}`,
    '/me/codex': codexTotal > 0 ? `${codexGot} / ${codexTotal}` : null,
    '/me/titles': `${titlesFound} / ${titlesTotal}`,
    '/leaderboard': null,
    '/me/settings': null,
  };

  const isAdmin = row?.is_admin ?? false;
  await completeCatalog(catMap, equippedRaw.map((e) => e.catalogItemId));

  const nickname = row?.nickname ?? '플레이어';
  const publicCode = row?.public_code ?? '';
  const inviteCode = row?.invite_code ?? '';
  const total = combatPowerFromOwned(allEquipment);
  // 캐시 메타로 착용 아이템에 slot/code/name 결합.
  const equipped = equippedRaw.flatMap((e) => {
    const cat = catMap.get(e.catalogItemId);
    return cat ? [{ ...e, slot: cat.slot, code: cat.code, name: cat.name }] : [];
  });
  const bySlot = new Map(equipped.map((e) => [e.slot, e]));

  const activeProfileId = row?.active_profile_id ?? null;
  const activeProfile = myProfiles.find((p) => p.id === activeProfileId) ?? null;
  const dirImg = (p: { rotations: unknown }) => {
    const rot = p.rotations as Record<string, string>;
    return rot.south ?? Object.values(rot)[0]; // 항상 정면(south)
  };

  // 자랑 팝업 데이터 — 자랑 버튼(BoastLauncher)과 추천 섹션(탭 시 동일 팝업)이 공유.
  const boastPieces = equipped.map((e) => ({
    slot: e.slot,
    code: e.code,
    name: e.name,
    enhanceLevel: e.enhanceLevel,
    transcendLevel: e.transcendLevel,
    championRank: libRanks.get(e.catalogItemId) ?? null,
    catalogItemId: e.catalogItemId,
  }));

  return (
    <div className="space-y-4 px-4 py-6">
      {/* 내 정보 카드 — 상단 전체폭 2줄(닉네임 / 집행관·길드) + 하단 좌: 캐릭터 · 우: 장비 3종.
          집행관 표시(2026-07-22)는 좌측 열(130px) 안에서 최장 케이스가 안 들어가 상단 전체폭(334px)으로
          올렸다. 채팅 프로필 팝업과 같은 구성. */}
      <section className="rounded-xl border border-zinc-800 bg-gradient-to-b from-zinc-900 to-zinc-950 p-3">
        <div className="mb-2.5 flex flex-col items-center gap-0.5">
          <NicknameEditor
            current={nickname}
            changedCount={row?.nickname_changed_count ?? 0}
            diamond={row?.diamond ?? '0'}
            className="relative z-10 text-white text-sm font-bold"
          />
          {/* 순서 규칙(2026-07-23): 닉네임 → 길드문양 → 길드명 → 칭호(집행관 흡수). */}
          {repTitle || row?.guild_name ? (
            <div className="flex max-w-full items-center gap-1 text-[11px] text-white/70">
              <GuildBadge
                emblemUrl={row?.guild_emblem_url ?? null}
                name={row?.guild_name ?? null}
                size={14}
                className="min-w-0 text-[11px] text-white/70"
              />
              {repTitle && row?.guild_name ? (
                <span className="shrink-0 text-white/30">·</span>
              ) : null}
              <TitleTag code={repTitle} executorZone={row?.executor_zone} executorZoneRegion={row?.executor_zone_region} />
            </div>
          ) : null}
        </div>
        <div className="flex items-stretch gap-2">
          {/* 좌(4) — 캐릭터 */}
          <div className="flex basis-2/5 flex-col items-center gap-1">
            {activeProfile ? (
              <Link prefetch={false}
                href={profileHref(publicCode, serverId)}
                aria-label="내 프로필 상세"
                className="block"
              >
                <CharacterStage
                  charSrc={dirImg(activeProfile)}
                  scale={1.4}
                  className="aspect-[3/4] h-44"
                />
              </Link>
            ) : (
              <Link prefetch={false}
                href="/me/create"
                className="flex aspect-[3/4] h-44 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-white/25 text-white/60"
              >
                <span className="text-2xl" aria-hidden>✨</span>
                <span className="text-[11px]">생성</span>
              </Link>
            )}
          </div>

          {/* 우(6) — 장비 3종, 좌 높이에 맞춰 stretch */}
          <div className="flex basis-3/5 flex-col gap-1.5">
            {(['weapon', 'armor', 'accessory'] as Slot[]).map((s) => {
              const it = bySlot.get(s);
              if (!it) {
                return (
                  <Link prefetch={false}
                    key={s}
                    href={`/inventory?slot=${s}`}
                    className="flex flex-1 items-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-2 text-white/45"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/5 text-lg" aria-hidden>
                      {SLOT_EMOJI[s]}
                    </span>
                    <span className="text-[12px]">{SLOT_LABEL[s]} 장착</span>
                  </Link>
                );
              }
              return (
                <div
                  key={s}
                  style={rarityBorderStyle(it.transcendLevel)}
                  className={`flex flex-1 items-center gap-2 rounded-xl border bg-white/5 px-2 ${
                    hasRarityBorder(it.transcendLevel) ? '' : 'border-white/10'
                  }`}
                >
                  <div className="shrink-0">
                    <TranscendSprite
                      code={it.code}
                      slot={s}
                      level={it.transcendLevel}
                      championRank={libRanks.get(it.catalogItemId) ?? null}
                      size={38}
                      frameless
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 break-keep text-[12px] leading-tight text-white/85">{it.name}</div>
                    <div className="text-[12px] font-bold tabular-nums text-white">
                      +{it.enhanceLevel}
                      <TranscendTag level={it.transcendLevel} className="ml-1" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <BoastLauncher
        serverId={serverId}
        nickname={nickname}
        publicCode={publicCode}
        inviteCode={inviteCode}
        total={total}
        profileImg={activeProfile ? dirImg(activeProfile) : null}
        guildEmblemUrl={row?.guild_emblem_url ?? null}
        guildName={row?.guild_name ?? null}
        executorZone={row?.executor_zone ?? null}
        executorZoneRegion={row?.executor_zone_region ?? null}
        repTitle={repTitle}
        pieces={boastPieces}
      />

      <ReferralSection
        totalReferrals={referralStats.totalReferrals}
        totalDiamondEarned={referralStats.totalDiamondEarned}
        totalBoxEarned={referralStats.totalBoxEarned}
        perDiamond={INVITE_DIAMOND_PER_REFERRAL}
        perBox={INVITE_BOX_PER_REFERRAL}
        boast={{
          nickname,
          publicCode,
          inviteCode,
          pieces: boastPieces,
          total,
          profileImg: activeProfile ? dirImg(activeProfile) : null,
          guildEmblemUrl: row?.guild_emblem_url ?? null,
          guildName: row?.guild_name ?? null,
          executorZone: row?.executor_zone ?? null,
          executorZoneRegion: row?.executor_zone_region ?? null,
          repTitle,
          serverId,
        }}
      />

      <nav className="space-y-2">
        {/* 안드로이드 웹·PWA 유저에게 Play 앱 권유(2026-09-22) — 메뉴 맨 위. 앱 안·iOS·데스크톱은 렌더 안 됨(클라 판정). */}
        <AppStoreMenuRow forceShow={process.env.VERCEL_ENV === 'preview'} />
        {/* 2026 결산 — 홈 배너가 내려간 1/1~1/14(스테이징은 늘) 메뉴 맨 위 */}
        {(serverId === RECAP_SERVER_ID && (recapMeItemOn() || process.env.VERCEL_ENV !== 'production') ? [RECAP_MENU, ...MENU] : MENU).map((m) => (
          <Link prefetch={false}
            key={m.href}
            href={m.href}
            className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950"
          >
            <span className="flex items-center gap-3">
              <span aria-hidden className="text-xl">
                {m.icon}
              </span>
              <span className="text-sm font-medium">{m.label}</span>
              {m.href === '/me/titles' && titlesNew > 0 ? (
                <span
                  aria-label={`새 칭호 ${titlesNew}개`}
                  className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums"
                >
                  {titlesNew > 99 ? '99+' : titlesNew}
                </span>
              ) : null}

              {m.href === '/friends' && friendReqCount > 0 ? (
                <span
                  aria-label={`친구 요청 ${friendReqCount}건`}
                  className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums"
                >
                  {friendReqCount > 99 ? '99+' : friendReqCount}
                </span>
              ) : null}
              {m.href === '/me/profiles' && !hasCustomAvatar ? (
                <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                  첫 생성 50% 할인
                </span>
              ) : null}
            </span>
            {/* 우측 상태 — 들어가지 않고도 알 수 있게. 아바타 보유수는 이미 조회한 avatars에서
                파생하고, 나머지는 같은 쿼리의 서브쿼리다(2026-08-02). */}
            {MENU_STATUS[m.href] ? (
              <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-zinc-400">
                {MENU_STATUS[m.href]}
              </span>
            ) : null}
          </Link>
        ))}
        {isAdmin ? (
          <Link prefetch={false}
            href="/admin"
            className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-amber-700 dark:text-amber-300"
          >
            <span className="flex items-center gap-3">
              <span aria-hidden className="text-xl">🛠️</span>
              <span className="text-sm font-medium">관리자</span>
            </span>
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
