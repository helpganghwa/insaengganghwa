import { Suspense, cache } from 'react';
import { DEFAULT_SERVER_ID } from '@/lib/game/servers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { unstable_cache } from 'next/cache';
import type { Metadata } from 'next';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { withTimeout } from '@/lib/db/with-timeout';
import { getAdminStatus } from '@/lib/auth/require-admin';
import { getActiveServerId } from '@/lib/game/servers';
import { FRIEND_CAP, getFriendIds, getFriendRelation, type FriendRelation } from '@/lib/game/friends';
import { getUserGuildBrief } from '@/lib/game/guild';
import { getEnhancingUserCount } from '@/app/(game)/me/actions';
import { profiles } from '@/lib/db/schema/profiles';
import { characters } from '@/lib/db/schema/server';
import { userProfiles } from '@/lib/db/schema/avatar';
import { catalogItems, userEquipment, type Slot } from '@/lib/db/schema/equipment';
import { combatPowerFromOwned } from '@/lib/game/equipment/combat-power';
import { liberatedItemRanks } from '@/lib/game/codex/ranking';
import { getMyRanks, getMyCountRanks } from '@/lib/game/leaderboard/queries';
import { towerFloorFromRankValue } from '@/lib/game/tower/rank-value';
import { TranscendSprite } from '@/components/TranscendSprite';
import { RarityFrame, rarityBorderStyle, hasRarityBorder, TranscendTag } from '@/components/RarityFrame';
import { CharacterStage } from '@/components/CharacterStage';
import { BoastLauncher } from '@/components/BoastModal';
import { TitleTag } from '@/components/TitleTag';
import { resolveRepTitle } from '@/lib/game/titles/display';
import { BackFab } from '@/components/BackNav';

import { ReportButton } from './ReportButton';
import { FriendAddButton } from './FriendAddButton';

// 걸린 렌더의 상한(2026-07-31) — 풀 포화 시 postgres.js가 쿼리를 **기한 없이 큐에 세워**
// 페이지 스트림이 안 끝나고 300s에 강제 종료되던 것(7일 128건)을 60s로 단축. 근본 원인
// (풀러 포화)의 완충일 뿐이며, 해소는 Supabase Pool Size 상향 + 핫패스 쿼리 통합이 맡는다.
export const maxDuration = 60;

const SLOT_LABEL: Record<Slot, string> = { weapon: '무기', armor: '방어구', accessory: '장신구' };

/**
 * 핸들(공개 코드) → 공개 프로필 데이터(착용 세트 + KPI + 챔피언). 미존재 시 null.
 * publicCode(불변) 단일 해석 — 닉네임 폴백 없음(닉변+재취득 오귀속 방지, 아래 where 참조).
 * React cache로 generateMetadata + page render 사이 dedupe — 한 요청 내
 * DB 쿼리 1번만 실행(이전엔 무한 로딩 원인이었음, 2026-06-01).
 */
/** 폴백이 섞인 결과 — 캐시에 넣지 않고 이번 요청에만 그대로 쓴다(data). */
class DegradedProfileError extends Error {
  constructor(readonly data: unknown) {
    super('degraded');
  }
}

async function loadProfileRaw(handle: string, serverId: number, opts: { strict: boolean }) {
  // strict: 캐시에 넣을 결과면 조회 하나라도 실패(시간 초과 폴백)했을 때 던진다 — 빈 장비 같은 폴백이 60초 동안 굳지 않게.
  let degraded = false;
  const soft = <T,>(fallback: T) => () => {
    degraded = true;
    return fallback;
  };
  const [prof] = await db
    .select({
      id: profiles.id,
      nickname: characters.nickname,
      publicCode: profiles.publicCode,
      inviteCode: profiles.inviteCode,
      activeProfileId: characters.activeProfileId,
      representativeTitleCode: characters.representativeTitleCode, // 서버별(0152)
    })
    .from(profiles)
    .innerJoin(
      characters,
      and(eq(characters.userId, profiles.id), eq(characters.serverId, serverId)),
    )
    // publicCode 단일 해석(감사 P-A7) — 닉네임 폴백 제거. 닉은 변경·재취득 가능이라 레거시 닉네임
    // 링크가 닉변+재취득 후 엉뚱한 유저로 오귀속되던 문제 차단(없으면 404). 신규 링크는 전부 publicCode.
    .where(eq(profiles.publicCode, handle))
    .limit(1);
  if (!prof) return null;

  // 대표 프로필 캐릭터 이미지(있으면) — 아래 장비 조회들과 함께 기다린다(2026-12-11, 종전엔 차례로).
  const activeProfileId = prof.activeProfileId;
  const upP = activeProfileId
    ? db
        .select({
          id: userProfiles.id,
          rotations: userProfiles.rotations,
        })
        .from(userProfiles)
        .where(eq(userProfiles.id, activeProfileId))
        .limit(1)
    : Promise.resolve([]);
  const guildP = getUserGuildBrief(prof.id, serverId);

  // 각 쿼리 **개별** withTimeout — 한 쿼리가 느려도 다른 결과를 살린다.
  // 이전: 5개를 한 묶음으로 3.5s 가드 → 가장 느린 쿼리(주로 ranks: unstable_cache 콜드
  // ~3s)에 도달하면 _r=null로 전부 비어버려 장비도 안 보였음(2026-06-01 수정).
  // ranks는 이 함수에서 빼고 페이지에서 <Suspense>로 stream(첫 페인트 지연 제거).
  const [[up], guild, equipped, ownedAll, libMap] = await Promise.all([
    upP,
    guildP,
    withTimeout(
      db
        .select({
          slot: catalogItems.slot,
          catalogItemId: catalogItems.id,
          code: catalogItems.code,
          name: catalogItems.name,
          enhanceLevel: userEquipment.enhanceLevel,
          transcendLevel: userEquipment.transcendLevel,
        })
        .from(userEquipment)
        .innerJoin(catalogItems, eq(userEquipment.catalogItemId, catalogItems.id))
        .where(
          and(
            eq(userEquipment.userId, prof.id),
            eq(userEquipment.serverId, serverId),
            isNotNull(userEquipment.equippedSlot),
          ),
        ),
      2500,
      'u.equipped', { reset: false }
    ).catch(soft([] as Array<{
      slot: Slot;
      catalogItemId: number;
      code: string;
      name: string;
      enhanceLevel: number;
      transcendLevel: number;
    }>)),
    withTimeout(
      db
        .select({
          catalogItemId: userEquipment.catalogItemId,
          enhanceLevel: userEquipment.enhanceLevel,
          transcendLevel: userEquipment.transcendLevel,
        })
        .from(userEquipment)
        // serverId 필터 필수(2026-07-10 감사 R2) — 없으면 양서버 보유자의 전투력·합산·최고가
        // 전 서버 합산돼 같은 화면의 서버 스코프 랭킹 배지·OG 카드와 수치가 어긋난다.
        .where(and(eq(userEquipment.userId, prof.id), eq(userEquipment.serverId, serverId))),
      2000,
      'u.owned', { reset: false }
    ).catch(
      soft([] as { catalogItemId: number; enhanceLevel: number; transcendLevel: number }[]),
    ),
    withTimeout(liberatedItemRanks(prof.id, serverId), 2000, 'u.liberated', { reset: false }).catch(
      soft(new Map<number, number>()),
    ),
  ]);
  let profileId: string | null = null;
  let charImg: string | null = null;
  if (up) {
    profileId = up.id;
    const rot = up.rotations as Record<string, string>;
    charImg = rot.south ?? Object.values(rot)[0] ?? null; // 항상 정면(south)
  }

  const sumEnhance = ownedAll.reduce((a, r) => a + r.enhanceLevel, 0);
  const maxEnhance = ownedAll.reduce((a, r) => Math.max(a, r.enhanceLevel), 0);
  const total = combatPowerFromOwned(ownedAll);
  // 장착 마커는 챔피언(1위)만 유지. 해방 섹션은 1~3위 전체.
  const pieces = equipped.map((e) => ({ ...e, championRank: libMap.get(e.catalogItemId) ?? null }));

  // 해방 아이템(이 플레이어가 1~3위인 카탈로그) 메타 + 등수 — sprite/name/등수뱃지.
  const libIds = [...libMap.keys()];
  const libMeta = libIds.length
    ? await withTimeout(
        db
          .select({
            id: catalogItems.id,
            slot: catalogItems.slot,
            code: catalogItems.code,
            name: catalogItems.name,
          })
          .from(catalogItems)
          .where(inArray(catalogItems.id, libIds)),
        1500,
        'u.profile.liberated', { reset: false }
      ).catch(soft([] as { id: number; slot: Slot; code: string; name: string }[]))
    : [];
  const champItems = libMeta
    .map((c) => ({ ...c, rank: libMap.get(c.id) ?? 1 }))
    .sort((a, b) => a.rank - b.rank);
  const result = {
    nickname: prof.nickname,
    publicCode: prof.publicCode,
    inviteCode: prof.inviteCode,
    ownerId: prof.id,
    profileId,
    charImg,
    equipped: pieces,
    total,
    sumEnhance,
    maxEnhance,
    champItems,
    guild,
    repTitleCode: prof.representativeTitleCode ?? null,
  };
  if (degraded && opts.strict) throw new DegradedProfileError(result);
  return result;
}

/**
 * 공개 프로필 60초 캐시(2026-12-11 렉 조사) — 종전엔 캐시가 없어 요청마다 쿼리 약 10개(미국 수집기도 /u/를 돈다).
 * 남의 프로필은 최대 60초 예전 모습일 수 있다(사용자 확정). 내 프로필은 페이지에서 캐시 없이 다시 읽는다.
 * - unstable_cache는 기한이 지나도 낡은 값을 먼저 내주고 뒤에서 갱신한다(갱신이 실패하면 낡은 값이 남는다). 그래서 읽은
 *   시각(at)을 함께 넣고, 90초가 넘은 값이면 캐시 없이 다시 읽는다 — 탈퇴·닉네임 초기화가 오래 남지 않게(검수 12-11).
 * - '없음'도 캐시하되 쓰지 않고 다시 확인한다 — 방금 만든 캐릭터가 404로 굳지 않게.
 * - 조회 하나라도 시간 초과로 폴백되면 캐시에 넣지 않고 그 결과를 이번 요청에만 쓴다(다시 읽지 않는다).
 */
const PROFILE_MAX_AGE_MS = 90_000;
const loadProfileCached = unstable_cache(
  async (handle: string, serverId: number) => ({
    v: await loadProfileRaw(handle, serverId, { strict: true }),
    at: Date.now(),
  }),
  ['u-profile-v2'],
  { revalidate: 60 },
);

/** React cache — generateMetadata와 page render가 한 요청 안에서 한 번만 읽는다. */
const loadProfile = cache(async (handle: string, serverId: number) => {
  let hit;
  try {
    hit = await loadProfileCached(handle, serverId);
  } catch (e) {
    if (e instanceof DegradedProfileError) return e.data as Awaited<ReturnType<typeof loadProfileRaw>>;
    throw e;
  }
  if (!hit.v || Date.now() - hit.at > PROFILE_MAX_AGE_MS) return loadProfileRaw(handle, serverId, { strict: false });
  return hit.v;
});
const loadProfileFresh = cache((handle: string, serverId: number) =>
  loadProfileRaw(handle, serverId, { strict: false }),
);

function parseServerParam(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 32767 ? n : DEFAULT_SERVER_ID;
}
/** ?s 있으면 그 서버, 없으면 조회자 활성 서버(인앱 동일서버 링크 호환) → 비로그인 DEFAULT. */
async function resolveServerId(v: string | string[] | undefined): Promise<number> {
  const raw = Array.isArray(v) ? v[0] : v;
  if (raw == null || raw === '') return getActiveServerId();
  return parseServerParam(v);
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ nickname: string }>;
  searchParams: Promise<{ s?: string | string[] }>;
}): Promise<Metadata> {
  const { nickname: raw } = await params;
  const handle = decodeURIComponent(raw);
  const serverId = await resolveServerId((await searchParams).s);
  const data = await loadProfile(handle, serverId);
  if (!data) return { title: { absolute: '인생강화' } };
  // 카카오톡 공유 카드(BoastModal)와 문구 통일(2026-05-31 고정 문구 결정) — OG/트위터 전용.
  const title = `${data.nickname} - '강화는 인생이다'`;
  let ogDescription = '인생강화에서 지금도 누군가 인생 강화중';
  try {
    const n = await getEnhancingUserCount();
    if (n > 0) ogDescription = `인생강화에서 ${n.toLocaleString('ko-KR')}명이 인생 강화중`;
  } catch {
    /* 카운트 조회 실패 시 정적 문구 유지 */
  }
  // 검색용 description은 페이지 고유 데이터로 개별화(SEO 검수 A5, 2026-07-15) —
  // /u 수천 건이 전부 같은 문장이면 대량 유사 페이지 신호. loadProfile은 React cache라 추가 쿼리 0.
  const description = `${data.nickname}님의 인생강화 프로필 — 전투력 ${data.total.toLocaleString('ko-KR')} · 최고 강화 +${data.maxEnhance.toLocaleString('ko-KR')} · 합산 강화 +${data.sumEnhance.toLocaleString('ko-KR')}`;
  // OG는 불변 코드로 — 닉 변경/링크 캐시에도 안정. 서버는 쿼리로 전파.
  const ogImage = `/og/${encodeURIComponent(data.publicCode)}?s=${serverId}`;
  // canonical — 항상 ?s= 명시(1서버 포함, 2026-07-15 사용자 결정). 파라미터 없는 /u/코드는
  // "조회자 활성 서버"로 해석되는 모호한 주소라 canonical 부적격 — ?s= 형태만이 누구에게나
  // 같은 문서를 보장(공유 링크의 '서버 1도 항상 명시' 정책과 일관). sitemap도 동일 형태.
  const canonical = `/u/${encodeURIComponent(data.publicCode)}?s=${serverId}`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description: ogDescription, images: [ogImage] },
    twitter: { card: 'summary_large_image', title, description: ogDescription, images: [ogImage] },
  };
}

// 해방 아이템 등수별 보더 색(금·은·동) — 추후 등수별 이펙트 차등의 시각 hook.
const RANK_BORDER: Record<number, string> = {
  1: 'border-amber-500/70',
  2: 'border-zinc-400/60',
  3: 'border-orange-500/60',
};

function rankBadge(rank: number | null | undefined): string {
  if (rank == null) return '—';
  return `#${rank.toLocaleString('ko-KR')}`;
}

/** stream으로 도착한 랭크 — fade-up 1회. KpiCard rank 슬롯에 직접 전달. */
function rankBadgeStreamed(rank: number | null | undefined) {
  return <span className="inline-block animate-rank-in">{rankBadge(rank)}</span>;
}

/**
 * 랭크 3종을 stream으로 채우는 KPI 행 — `getMyRanks` 콜드 캐시는 ~3s까지 걸리므로
 * 메인 데이터(장비/합산/전투력)와 분리해서 Suspense로 점진 표시.
 * 첫 페인트: KPI 값 + rank='—' / 스트림 완료 후: rank='#N' 채워짐.
 */
async function KpiRowWithRanks({
  userId,
  total,
  sumEnhance,
  maxEnhance,
  serverId,
}: {
  userId: string;
  total: number;
  sumEnhance: number;
  maxEnhance: number;
  serverId: number;
}) {
  // 랭크는 프로필이 속한 서버 기준 — DEFAULT 하드코딩 시 서버≠1 프로필에 서버1 순위가 섞임(감사 P-A2).
  const [ranks, counts] = await Promise.all([
    getMyRanks(userId, serverId),
    getMyCountRanks(userId, serverId),
  ]);
  return (
    // 위 줄 강화 3칸(넓게) · 아래 줄 활동 4칸(2026-11-06 칭호 추가, 사용자 확정 C) — 12열 그리드로 3·4를 빈칸 없이.
    <section className="-mt-3 grid grid-cols-12 gap-1.5">
      <KpiCard wide label="전투력" value={fmtFull(total)} rank={rankBadgeStreamed(ranks.combat?.rank)} />
      <KpiCard wide label="최고" value={fmtFull(maxEnhance)} rank={rankBadgeStreamed(ranks.max?.rank)} />
      <KpiCard wide label="합산" value={fmtFull(sumEnhance)} rank={rankBadgeStreamed(ranks.sum?.rank)} />
      <KpiCard label="레이드" value={fmtFull(counts.raid?.value ?? 0)} rank={rankBadgeStreamed(counts.raid?.rank)} />
      <KpiCard label="대난투" value={fmtFull(counts.melee?.value ?? 0)} rank={rankBadgeStreamed(counts.melee?.rank)} />
      <KpiCard
        label="무한의 탑"
        value={counts.tower ? `${towerFloorFromRankValue(counts.tower.value)}층` : '—'}
        rank={rankBadgeStreamed(counts.tower?.rank)}
      />
      <KpiCard label="칭호" value={fmtFull(counts.titles?.value ?? 0)} rank={rankBadgeStreamed(counts.titles?.rank)} />
    </section>
  );
}

function KpiRowFallback({
  total,
  sumEnhance,
  maxEnhance,
}: {
  total: number;
  sumEnhance: number;
  maxEnhance: number;
}) {
  return (
    <section className="-mt-3 grid grid-cols-12 gap-1.5">
      <KpiCard wide label="전투력" value={fmtFull(total)} rank="—" />
      <KpiCard wide label="최고" value={fmtFull(maxEnhance)} rank="—" />
      <KpiCard wide label="합산" value={fmtFull(sumEnhance)} rank="—" />
      <KpiCard label="레이드" value="—" rank="—" />
      <KpiCard label="대난투" value="—" rank="—" />
      <KpiCard label="무한의 탑" value="—" rank="—" />
      <KpiCard label="칭호" value="—" rank="—" />
    </section>
  );
}

function fmtFull(n: number): string {
  // 위 줄 3칸(카드 폭 ≈115px)에 강화 계열·아래 줄 4칸(≈85px)에 활동 계열(11-06) — 큰 숫자인 전투력은 넓은 위 줄이라 축약 없이 들어간다.
  return n.toLocaleString('ko-KR');
}



export default async function PublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ nickname: string }>;
  searchParams: Promise<{ s?: string | string[] }>;
}) {
  const { nickname: raw } = await params;
  const serverId = await resolveServerId((await searchParams).s);
  const handle = decodeURIComponent(raw);
  const cached = await loadProfile(handle, serverId);
  if (!cached) notFound();
  // 조회자 + 운영자 여부를 한 번에(getAdminStatus는 미로그인 시 조회 없이 단락).
  const { userId: viewerId, isAdmin } = await getAdminStatus();
  // 내 프로필은 캐시 없이 — 방금 바꾼 장비·대표 칭호가 바로 보이게.
  const data = viewerId && viewerId === cached.ownerId ? ((await loadProfileFresh(handle, serverId)) ?? cached) : cached;

  const bySlot = new Map(data.equipped.map((e) => [e.slot, e]));
  const mode: 'guest' | 'self' | 'other' = !viewerId
    ? 'guest'
    : viewerId === data.ownerId
      ? 'self'
      : 'other';
  const canReport = mode === 'other' && !!data.profileId;

  // 친구 관계 — 로그인+타인일 때만. sendRequestAction과 동일 서버(조회자 활성 서버) 기준으로
  // 계산해 버튼 상태와 실제 요청이 어긋나지 않게 한다(친구는 서버별). 실패 시 'none' 폴백.
  // 칭호 검증 실패는 표시만 포기 — 비로그인도 여는 공개 페이지가 장식 때문에 죽으면 안 된다(칭호 감사 5-c).
  const repTitle = await resolveRepTitle(
    data.repTitleCode,
    data.ownerId,
    serverId,
    data.guild?.executorZone ?? null,
  ).catch(() => null);

  let friendRelation: FriendRelation = 'none';
  // 내 친구가 가득 찼는지(2026-09-03) — 가득 차면 '친구 추가'를 안내로 바꾼다(서버도 CAP_REACHED로 거부).
  let friendCapReached = false;
  // 친구는 서버별이다 — 보고 있는 프로필의 서버가 내 활성 서버와 다르면 친구 추가를 내지 않는다
  // (2026-09-21 F2). 종전에는 버튼이 눌리는데 요청은 내 서버로 나가 "유저를 찾을 수 없습니다"만 떴다.
  let sameServer = true;
  if (mode === 'other') {
    const viewerServerId = await getActiveServerId();
    sameServer = viewerServerId === serverId;
    [friendRelation, friendCapReached] = await Promise.all([
      getFriendRelation(viewerId!, viewerServerId, data.ownerId).catch(() => 'none' as const),
      getFriendIds(viewerId!, viewerServerId).then((ids) => ids.length >= FRIEND_CAP).catch(() => false),
    ]);
  }

  return (
    <main className="pc-column-edge mx-auto min-h-dvh w-full max-w-[390px] bg-zinc-950 text-zinc-50">
      {/* ── 히어로: 닉네임(머리 위) + 캐릭터 풀블리드 + 그라데이션 ── */}
      <section className="relative h-[250px] overflow-hidden bg-gradient-to-b from-amber-900/30 via-zinc-900 to-zinc-950">
        {/* GNB 없는 페이지라 뒤로가기 필수(PWA·PC 갇힘 방지) — 닉네임은 중앙이라 좌상단과 충돌 없음. */}
        <BackFab className="absolute left-3 top-3 z-20" />
        {data.charImg ? (
          <div className="absolute inset-0 flex items-end justify-center pb-[10px] pt-[15px]">
            <CharacterStage
              charSrc={data.charImg}
              scale={1.15}
              offsetY={-5}
              className="aspect-[2/3] h-full"
            />
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-5xl opacity-30">
            🏆
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,transparent_30%,rgba(0,0,0,0.55))]" />
        {/* 닉네임 — 상단 가운데, 아바타 머리 위. 그 아래 길드 문양+이름(있으면). */}
        <div className="absolute inset-x-0 top-3 z-10 flex flex-col items-center text-center">
          <h1 className="text-xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.7)]">
            {data.nickname}
          </h1>
          {/* 순서 규칙(2026-07-23): 닉네임 → 길드문양 → 길드명 → 칭호(집행관 흡수). */}
          {(data.guild || repTitle) && (
            <div className="mt-0.5 flex max-w-[88%] items-center justify-center gap-1 text-[11px] font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
              {data.guild?.emblemUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.guild.emblemUrl!}
                  alt=""
                  aria-hidden
                  className="shrink-0 object-contain"
                  style={{ width: 15, height: 15, imageRendering: 'pixelated' }}
                />
              )}
              {data.guild?.name && <span className="truncate text-white/80">{data.guild.name}</span>}
              {data.guild?.name && repTitle && <span className="shrink-0 text-white/40">·</span>}
              <TitleTag
                code={repTitle}
                executorZone={data.guild?.executorZone ?? null}
                executorZoneRegion={data.guild?.executorZoneRegion ?? null}
              />
            </div>
          )}
        </div>
      </section>

      <div className="space-y-3 px-3 pb-4">
        {/* ── KPI 3종 — 값은 즉시, 순위는 Suspense로 stream(콜드 캐시 ~3s) ── */}
        <Suspense
          fallback={
            <KpiRowFallback
              total={data.total}
              sumEnhance={data.sumEnhance}
              maxEnhance={data.maxEnhance}
            />
          }
        >
          <KpiRowWithRanks
            userId={data.ownerId}
            total={data.total}
            sumEnhance={data.sumEnhance}
            maxEnhance={data.maxEnhance}
            serverId={serverId}
          />
        </Suspense>

        {/* ── 장착 세트 ── */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-2">
          <div className="mb-1.5 text-[10px] font-semibold tracking-wide text-zinc-400">
            장착 세트
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['weapon', 'armor', 'accessory'] as Slot[]).map((s) => {
              const it = bySlot.get(s);
              if (!it) {
                // 미장착 — 점선 박스를 톤다운(2026-06-01). 이모지 제거, border
                // zinc-700/2px → zinc-800/60·1px, 텍스트는 슬롯 이름만 작게.
                return (
                  <div
                    key={s}
                    className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-zinc-800/60 px-1 text-center"
                  >
                    <span className="text-[9px] text-zinc-600">{SLOT_LABEL[s]}</span>
                    <span className="text-[8px] text-zinc-700">비어 있음</span>
                  </div>
                );
              }
              return (
                <div
                  key={s}
                  style={rarityBorderStyle(it.transcendLevel)}
                  className={`relative flex aspect-square flex-col items-center justify-center gap-0.5 isolate overflow-hidden rounded-lg border-2 bg-zinc-950 px-1 text-center ${
                    hasRarityBorder(it.transcendLevel) ? '' : 'border-zinc-800'
                  }`}
                >
                  <RarityFrame level={it.transcendLevel} />
                  <TranscendSprite
                    code={it.code}
                    slot={s}
                    level={it.transcendLevel}
                    championRank={it.championRank}
                    size={48}
                    frameless
                  />
                  <span className="line-clamp-2 break-keep px-0.5 text-[9px] leading-tight text-zinc-400">
                    {it.name}
                  </span>
                  <span className="text-[9px] font-semibold text-zinc-100">
                    +{it.enhanceLevel}
                    <TranscendTag level={it.transcendLevel} className="ml-1" />
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* ── 챔피언 아이템(있을 때만) ── */}
        {data.champItems.length > 0 ? (
          <section className="rounded-xl border border-amber-700/50 bg-gradient-to-b from-amber-950/40 to-zinc-950 p-2">
            <div className="mb-1.5 flex items-baseline justify-between">
              <div className="text-[10px] font-semibold tracking-wide text-amber-300">
                해방 아이템
              </div>
              <div className="font-mono text-[10px] text-amber-200/80">
                {data.champItems.length}종
              </div>
            </div>
            <ul className="flex gap-1.5 overflow-x-auto overflow-y-hidden pb-0.5">
              {data.champItems.map((c) => (
                <li
                  key={c.id}
                  className={`relative aspect-square w-16 shrink-0 rounded border bg-zinc-950 ${RANK_BORDER[c.rank] ?? 'border-amber-700/60'}`}
                >
                  <div className="flex h-full w-full items-center justify-center">
                    <TranscendSprite
                      code={c.code}
                      slot={c.slot}
                      level={0}
                      championRank={c.rank}
                      size={52}
                      frameless
                    />
                  </div>
                  <span className="absolute inset-x-0 bottom-0 truncate rounded-b bg-black/60 px-0.5 text-center text-[8px] leading-tight text-zinc-200">
                    {c.name}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* ── CTA 분기 — 모두 동일 폭·패딩, 디자인 강조만 다름. ── */}
        {mode === 'guest' ? (
          // 게임시작 — /go로 인앱브라우저 탈출 후, 외부 브라우저에서 /s?go=1이 추천 쿠키를 세팅한다
          // (프로필 주인 publicCode를 추천인으로 귀속). 직접 /login이면 인앱 OAuth 실패 + 추천 유실.
          <Link prefetch={false}
            href={`/go?next=${encodeURIComponent(`/s/${data.publicCode}?go=1&s=${serverId}`)}`}
            className="flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-2.5 text-sm font-bold text-amber-950 shadow-lg shadow-amber-900/30 transition active:scale-[0.98]"
          >
            인생강화 시작하기
          </Link>
        ) : null}

        {mode === 'self' ? (
          <BoastLauncher
            serverId={serverId}
            nickname={data.nickname}
            publicCode={data.publicCode}
            inviteCode={data.inviteCode}
            total={data.total}
            profileImg={data.charImg}
            guildEmblemUrl={data.guild?.emblemUrl ?? null}
            guildName={data.guild?.name ?? null}
            executorZone={data.guild?.executorZone ?? null}
            executorZoneRegion={data.guild?.executorZoneRegion ?? null}
            repTitle={repTitle}
            pieces={data.equipped.map((e) => ({
              slot: e.slot,
              code: e.code,
              name: e.name,
              enhanceLevel: e.enhanceLevel,
              transcendLevel: e.transcendLevel,
              championRank: e.championRank,
            }))}
          />
        ) : null}

        {mode === 'other' ? (
          <>
            <BoastLauncher
            serverId={serverId}
              nickname={data.nickname}
              publicCode={data.publicCode}
              total={data.total}
              profileImg={data.charImg}
              guildEmblemUrl={data.guild?.emblemUrl ?? null}
              guildName={data.guild?.name ?? null}
              executorZone={data.guild?.executorZone ?? null}
              executorZoneRegion={data.guild?.executorZoneRegion ?? null}
              repTitle={repTitle}
              pieces={data.equipped.map((e) => ({
                slot: e.slot,
                code: e.code,
                name: e.name,
                enhanceLevel: e.enhanceLevel,
                transcendLevel: e.transcendLevel,
                championRank: e.championRank,
              }))}
              label="프로필 공유하기"
            />
            {/* 친구 추가 — 로그인+친구 아님일 때. friend면 렌더 안 함(요구사항). */}
            {friendRelation !== 'friend' && sameServer ? (
              <FriendAddButton targetId={data.ownerId} initialRelation={friendRelation} capReached={friendCapReached} />
            ) : null}
            {canReport ? <ReportButton profileId={data.profileId!} /> : null}
          </>
        ) : null}

        {/* 운영자 전용 — 이 유저의 관리자 상세로 바로 이동(친구/공유와 독립). */}
        {isAdmin ? (
          <Link prefetch={false}
            href={`/admin/users?uid=${data.ownerId}`}
            className="flex w-full items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/60 py-2.5 text-sm font-semibold text-zinc-300 transition active:scale-[0.98] hover:bg-zinc-900"
          >
            🛠️ 유저 조회
          </Link>
        ) : null}
      </div>
    </main>
  );
}

function KpiCard({
  label,
  value,
  rank,
  wide = false,
}: {
  label: string;
  value: string;
  rank: React.ReactNode;
  /** 위 줄 강화 3칸(12열 중 4칸) — 아니면 아래 줄 활동 4칸(12열 중 3칸). */
  wide?: boolean;
}) {
  return (
    <div
      className={`${wide ? 'col-span-4' : 'col-span-3'} min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/85 px-1 py-1.5 text-center shadow-lg shadow-black/30 backdrop-blur`}
    >
      <div className="truncate text-[9px] font-semibold uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[12px] font-bold tabular-nums text-zinc-50">{value}</div>
      <div className="mt-0.5 font-mono text-[9px] tabular-nums text-amber-300">{rank}</div>
    </div>
  );
}
