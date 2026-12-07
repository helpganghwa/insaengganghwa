'use client';

import Link from 'next/link';

import { ExtraBuyButton } from '@/components/ExtraBuyButton';
import { Fragment, useEffect, useState, useTransition } from 'react';
import { ModalShell } from '@/components/ModalShell';
import { ModalLayout, ModalButton } from '@/components/ModalLayout';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  RAID_TIERS,
  RAID_TIER_CODES,
  RAID_DURATION_OPTIONS_MS,
  raidMilestoneList,
  type RaidTier,
} from '@/lib/game/balance';
import { TierChip } from './TierChip';
import { RAID_BOSSES, RAID_BOSS_CODES, type RaidBoss } from '@/lib/game/raid/bosses';
import { BossSprite } from '@/components/BossSprite';
import { useResourceToast, type HeaderReward } from '@/components/ResourceToast';
import * as haptic from '@/lib/game/haptic';
import { sounds } from '@/lib/game/sound';
import { Tabs } from '@/components/ui/Tabs';
import { useDiamondGate } from '@/components/DiamondGate';
import { PageHeader } from '@/components/ui/PageHeader';
import { useServerClock } from '@/lib/client/use-server-clock';
import { getBossBg, getBossBgClass, getBossShadow } from '@/lib/game/raid/boss-sprites';
import { assetUrl } from '@/lib/asset-versions';

import { claimAllRaidRewardsAction, openRaidAction } from './actions';
import { DEFAULT_RAID_OPEN_PREFS, type RaidOpenPrefs } from '@/lib/game/raid/open-prefs';
import { RAID_SEG_COOKIE, RAID_SORT_COOKIE } from '@/lib/game/raid/seg-cookie';
import { DEFAULT_RAID_LIST_SORT, RAID_LIST_SORTS, isRaidListSort, sortRaidList, type RaidListSort } from '@/lib/game/raid/list-sort';
import { ZoomSafeSelect } from '@/components/ui/ZoomSafeField';

/** 참여 가능한 레이드 세그먼트 키 — 주소 ?seg= 값과 같다(all은 주소에 안 적는다). */
type OpenSeg = 'all' | 'invite' | 'guild' | 'friend';
const OPEN_SEGS: readonly OpenSeg[] = ['all', 'invite', 'guild', 'friend'];
function isOpenSeg(v: string | null | undefined): v is OpenSeg {
  return v != null && (OPEN_SEGS as readonly string[]).includes(v);
}
/** 고른 탭은 기기마다 기억한다(2026-11-28 IIIIIIII #P68wh9j6 건의). localStorage가 아니라 쿠키인 이유 —
 * 서버 렌더가 처음부터 그 탭으로 그려야 '전체'가 잠깐 보였다 바뀌는 깜빡임·하이드레이션 어긋남이 없다(page.tsx가 읽음).
 * 기억한 탭이 비어 있어도 그 탭으로 연다(사용자 결정). */

/**
 * 슬롯 셀 — 활성 레이드와 정산 대기(미수령 보상)를 한 목록에서 표현(grow 패턴).
 * status가 'active'면 진행 상태 + 카운트다운, 'pending_claim'이면 보상 미리보기 +
 * '수령 →' 라벨. 클릭하면 둘 다 /raid/[raidId] 상세로 이동(상세에서 수령 트리거).
 */
export type RaidSlotCell =
  | {
      kind: 'active';
      raidId: string;
      bossCode: RaidBoss;
      tier: RaidTier;
      expireAtIso: string;
      phasesCleared: number;
      isHost: boolean;
      attacksLeft: number;
      myRank: number;
      participantCount: number;
    }
  | {
      kind: 'pending_claim';
      raidId: string;
      bossCode: RaidBoss;
      tier: RaidTier;
      boxes: { weapon: number; armor: number; accessory: number };
      phasesCleared: number;
      myRank: number;
      participantCount: number;
    };

/** 친구/길드가 소환한 활성 레이드 — /raid 하단 목록. */
export type FriendRaid = {
  raidId: string;
  bossCode: RaidBoss;
  tier: RaidTier;
  shareCode: string;
  expireAtIso: string;
  /** 소환 시각 — '최근 소환순' 정렬. */
  openedAtIso: string;
  phasesCleared: number;
  hostNickname: string;
  participantCount: number;
  /** 내가 보낸 참가 요청이 수락 대기 중 — 목록 '요청중' 배지(2026-07-27 피드백 5). */
  requested: boolean;
  /** 참여 경로 — 통합 목록의 관계 배지 + 링크 scope(0146). */
  via: 'invite' | 'friend' | 'guild';
  /** 승인 없이 즉시 참여 가능한가(초대는 항상 true) — 배지·정렬 근거. */
  free: boolean;
};

type ShareMode = 'off' | 'free' | 'approval';
const SHARE_OPTS: { v: ShareMode; label: string }[] = [
  { v: 'off', label: '비공개' },
  { v: 'free', label: '자유' },
  { v: 'approval', label: '수락' },
];
// 상태별 활성 배경: 비공개=회색 · 자유=초록 · 수락=앰버.
const SHARE_ACTIVE: Record<ShareMode, string> = {
  off: 'bg-zinc-500 text-white',
  free: 'bg-emerald-500 text-white',
  approval: 'bg-amber-500 text-white',
};

// 공격창 길이 선택(1/6/12시간) — 공개 범위와 동일한 세그먼트 UI. 활성=amber 단색.
const HOUR_MS = 3_600_000;
const DURATION_OPTS = RAID_DURATION_OPTIONS_MS.map((ms) => ({ v: ms, label: `${ms / HOUR_MS}시간` }));

/** 진행 시간 행 — 공개 범위 행과 동일 레이아웃·버튼 크기의 세그먼트. */
function DurationRow({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-700">
      <span className="text-[12px] font-medium">진행 시간</span>
      <div className="flex shrink-0 gap-0.5 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
        {DURATION_OPTS.map((o) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={`min-w-[3.25rem] rounded-md px-2 py-0.5 text-center text-[11px] font-bold transition ${
              value === o.v ? 'bg-amber-500 text-white' : 'text-zinc-500'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const TIER_ACTIVE: Record<RaidTier, string> = {
  easy: 'bg-emerald-500 text-white',
  normal: 'bg-sky-500 text-white',
  hard: 'bg-rose-500 text-white',
};
function fmtMan(n: number): string {
  return n >= 10_000 ? `${(n / 10_000).toLocaleString()}만` : n.toLocaleString();
}

/**
 * 난이도 행(BALANCE §5.4) — 기존 소환 시트의 다른 행(진행 시간·공개)과 같은 세그먼트 형식으로
 * 선택지만 더하고, 고른 난이도의 정보를 행 하단에 두 줄로 간략히 보인다(2026-09-04 사용자 결정 —
 * 행 3줄·컴팩트 시트 시안은 폐기). 추천 로직 없음. 문구는 390px에서 한 줄씩 들어가게 축약.
 * 유저 용어: 페이즈 보상 / 달성 보상(코드의 milestone). 개설비는 전 난이도 동일이라 표시 X.
 */
function TierRow({ value, onChange }: { value: RaidTier; onChange: (v: RaidTier) => void }) {
  const r = RAID_TIERS[value];
  const ms = raidMilestoneList(value);
  return (
    <div className="rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-700">
      <div className="flex items-center justify-between gap-2">
        <span className="whitespace-nowrap text-[12px] font-medium">
          난이도
          {/* HP 배수는 라벨 옆으로(09-04) — 하단 요약 줄에 '권장 참여자 전투력 총합'이 들어갈 자리를 비운다. */}
          <span className="ml-1.5 text-[10.5px] font-normal text-zinc-500 dark:text-zinc-400">
            HP <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">×{r.hpMult}</span>
          </span>
        </span>
        <div className="flex shrink-0 gap-0.5 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          {RAID_TIER_CODES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChange(t)}
              className={`min-w-[3.25rem] rounded-md px-2 py-0.5 text-center text-[11px] font-bold transition ${
                value === t ? TIER_ACTIVE[t] : 'text-zinc-500'
              }`}
            >
              {RAID_TIERS[t].label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 space-y-0.5 text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400">
        <div className="whitespace-nowrap">
          페이즈 보상 📦
          <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">{r.boxesPerPhase}</span>
          {' '}· 권장 참여자 전투력 총합{' '}
          {r.recommendedTotalCp > 0 ? (
            <span className="font-mono font-bold text-amber-600 dark:text-amber-300">
              {fmtMan(r.recommendedTotalCp)}+
            </span>
          ) : (
            <span className="font-bold">제한 없음</span>
          )}
        </div>
        <div className="whitespace-nowrap">
          달성 보상 📦
          <span className="font-mono font-bold text-amber-600 dark:text-amber-300">
            {ms.map(([, b]) => b).join('·')}
          </span>{' '}
          <span className="font-mono">({ms.map(([p]) => p).join('·')}페이즈)</span>
        </div>
      </div>
    </div>
  );
}

/** 공개 범위 행 — 비공개/자유(즉시)/수락(요청) 세그먼트(상태별 색상 구분). */
function ShareModeRow({
  title,
  value,
  onChange,
}: {
  title: string;
  value: ShareMode;
  onChange: (v: ShareMode) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-700">
      <span className="text-[12px] font-medium">{title}</span>
      <div className="flex shrink-0 gap-0.5 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
        {SHARE_OPTS.map((o) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={`min-w-[3.25rem] rounded-md px-2 py-0.5 text-center text-[11px] font-bold transition ${
              value === o.v ? SHARE_ACTIVE[o.v] : 'text-zinc-500'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 친구/길드 소환 레이드 목록 섹션 — 비면 미노출. 행 클릭 = 상세 관전 진입(참가는 상세에서 —
 * 2026-07-27 문의 #30: 목록의 즉시 참가 버튼 제거, 구경 후 참가 결정).
 *
 * 통합 목록(2026-07-31) — 초대·친구·길드를 한 섹션에 모으고 관계는 배지로 구분한다.
 * 섹션을 나누면 친구이자 길드원인 개설자의 레이드가 중복 노출되고, 우선순위를 고정하면
 * 더 유리한 참가 경로(자유 참여)를 버리게 된다. 경로 선택은 page가 이미 끝냈다. */
function RaidListSection({ title, raids, nowIso, emptyText }: { title: string; raids: FriendRaid[]; nowIso: string; emptyText?: string }) {
  if (raids.length === 0)
    return emptyText ? <p className="rounded-lg border border-dashed border-zinc-800 py-4 text-center text-[12px] text-zinc-500">{emptyText}</p> : null;
  return (
    <section className={title ? 'mt-5' : ''}>
      {title ? <h2 className="mb-2 text-[12px] font-bold text-zinc-500">{title}</h2> : null}
      <div className="space-y-2">
        {raids.map((f) => (
          <Link prefetch={false}
            key={f.raidId}
            href={`/raid/${f.raidId}?c=${f.shareCode}&s=${f.via}`}
            style={{ boxShadow: getBossShadow(f.bossCode) }}
            className={`relative flex w-full items-center gap-3 isolate overflow-hidden rounded-xl border-2 bg-gradient-to-r p-3 text-left text-zinc-100 transition active:scale-[0.99] ${
              f.via === 'invite' ? 'border-amber-500/70' : 'border-emerald-700/50'
            } ${getBossBgClass(f.bossCode)}`}
          >
            {getBossBg(f.bossCode) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={assetUrl(getBossBg(f.bossCode)!)}
                alt=""
                aria-hidden
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                style={{ imageRendering: 'pixelated' }}
              />
            ) : null}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/70" />
            <div className="relative shrink-0">
              <BossSprite code={f.bossCode} size={48} />
            </div>
            <span className="relative min-w-0 flex-1">
              <span className="block truncate text-sm font-bold drop-shadow">
                {RAID_BOSSES[f.bossCode].name}
                <TierChip tier={f.tier} className="ml-1" />
                <span
                  className={`ml-1 text-[11px] font-medium ${
                    f.via === 'invite' ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {f.hostNickname}
                </span>
                {/* 관계 배지 — 통합 목록에서 누가 왜 보이는지(초대/친구/길드)를 대신 말한다. */}
                <span
                  className={`ml-1.5 rounded px-1 py-px align-middle text-[9px] font-extrabold ${
                    f.via === 'invite'
                      ? 'bg-amber-500/25 text-amber-200'
                      : f.via === 'friend'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-sky-500/20 text-sky-200'
                  }`}
                >
                  {f.via === 'invite' ? '초대' : f.via === 'friend' ? '친구' : '길드'}
                </span>
              </span>
              <span className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-zinc-300">
                <Countdown iso={f.expireAtIso} nowIso={nowIso} />
                <span>
                  페이즈 <span className="font-mono font-bold">{f.phasesCleared}</span>
                </span>
                <span>
                  인원 <span className="font-mono font-bold">{f.participantCount}/10</span>
                </span>
              </span>
            </span>
            {f.requested ? (
              <span className="relative shrink-0 rounded-full border border-amber-500/60 bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                요청중
              </span>
            ) : (
              <span className="relative shrink-0 text-lg text-zinc-400">›</span>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

function Countdown({ iso, nowIso }: { iso: string; nowIso: string }) {
  // 서버 시각으로 시작하는 보정 시계 — '정산 대기' 전환과 10분 미만 강조가 실제 마감과
  // 어긋나지 않게(useServerClock 주석). 종전엔 폰 시계라 남은 시간이 틀렸다.
  const now = useServerClock(nowIso);
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return <span className="text-zinc-400">정산 대기</span>;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return (
    <span className={`tabular-nums ${ms < 600000 ? 'font-bold text-red-500' : ''}`}>
      ⏳ {h}:{String(m).padStart(2, '0')}
    </span>
  );
}

export function RaidSlots({
  cells: cellsAll,
  cap: capIn,
  dailyUsed,
  dailyCap: dailyCapIn,
  extraLeft = 0,
  freeOpenLeft = 0,
  openPrefs = DEFAULT_RAID_OPEN_PREFS,
  openRaids = [],
  nowIso,
  savedSeg,
  savedSort,
}: {
  cells: RaidSlotCell[];
  /** 동시 진행 한도(오늘 산 +1회 포함). 칸 수 = 한도와 셀 수 중 큰 쪽(정산 안 한 채 새로 연 경우 넘칠 수 있다). */
  cap: number;
  dailyUsed: number;
  dailyCap: number;
  /** 오늘 더 살 수 있는 '오늘 레이드 +1회' 수 — 0보다 크면 ＋를 보인다(10-06). */
  extraLeft?: number;
  /** 오늘 남은 무료 소환(하루 첫 소환 무료, 2026-09-08) — 서버가 계산(적용 시작 시각 포함). 0이면 유료. */
  freeOpenLeft?: number;
  /** 소환 화면 기본값 — 마지막으로 직접 연 레이드의 난이도·시간·공개 범위(서버 기록, 10-07). */
  openPrefs?: RaidOpenPrefs;
  /** 참여 가능한 레이드 통합 목록(초대·친구·길드) — page가 중복 제거·경로 선택을 마친 결과. */
  openRaids?: FriendRaid[];
  /** 서버 렌더 시각 — 보정 시계의 출발점. */
  nowIso: string;
  /** 기기에 기억한 탭(쿠키 원문) — 검증은 여기서 한다. */
  savedSeg?: string;
  /** 기기에 기억한 정렬(쿠키 원문, 12-07) — 서버 렌더부터 같은 순서라 깜빡임이 없다. */
  savedSort?: string;
}) {
  const router = useRouter();
  const { showError, showHeaderToast } = useResourceToast();
  // 참여 가능한 레이드 세그먼트(전체/초대/길드/친구) — 고른 탭은 주소(?seg=)에 적어 둔다(2026-10-22, 유저 문의).
  // 화면 안 state만으로는 상세에 들어갔다 뒤로 오면 목록이 다시 그려지며 전체로 돌아갔다. replaceState라
  // 탭 전환이 기록을 쌓지 않고, 상세의 뒤로가기(router.back)가 ?seg= 그대로의 목록으로 돌아온다.
  // 다른 화면에서 /raid로 새로 들어오면 주소에 seg가 없으니 기기에 기억한 탭(쿠키, 11-28)으로 연다. 주소가 있으면 주소가 우선.
  const sp = useSearchParams();
  const segParam = sp.get('seg');
  const [seg, setSeg] = useState<OpenSeg>(isOpenSeg(segParam) ? segParam : isOpenSeg(savedSeg) ? savedSeg : 'all');
  const changeSeg = (k: OpenSeg) => {
    setSeg(k);
    document.cookie = `${RAID_SEG_COOKIE}=${k}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    window.history.replaceState(null, '', k === 'all' ? '/raid' : `/raid?seg=${k}`);
  };
  // 정렬(12-07) — 탭과 같은 방식으로 쿠키에 기억. 정렬은 모든 탭에 공통.
  const [listSort, setListSort] = useState<RaidListSort>(isRaidListSort(savedSort) ? savedSort : DEFAULT_RAID_LIST_SORT);
  const changeSort = (k: RaidListSort) => {
    setListSort(k);
    document.cookie = `${RAID_SORT_COOKIE}=${k}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  };
  const [pending, startTransition] = useTransition();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<RaidBoss | null>(null);
  // 처음 값 = 마지막으로 직접 연 레이드의 설정(10-07 건의 — 매번 다시 고르다 잘못 여는 일). 연 적이 없으면 쉬움·6시간·공개 안 함.
  const [friendShare, setFriendShare] = useState<ShareMode>(openPrefs.friendShare);
  const [guildShare, setGuildShare] = useState<ShareMode>(openPrefs.guildShare);
  const [durationMs, setDurationMs] = useState<number>(openPrefs.durationMs);
  const [tier, setTier] = useState<RaidTier>(openPrefs.tier);
  const openCost = RAID_TIERS[tier].openCost;
  // 무료 소환이 남았으면 이번 소환은 0 — 버튼·부제·부족 게이트 전부 payCost 기준.
  const free = freeOpenLeft > 0;
  const payCost = free ? 0 : openCost;
  const [confirm, setConfirm] = useState(false); // 소환(유료) 3초 인-버튼 컨펌
  const [confirmLeft, setConfirmLeft] = useState(0);
  // '오늘 레이드 +1회' 낙관 반영(10-06) — 사는 즉시 하루 한도·칸을 하나 늘린다. 서버 재렌더(새 dailyCap)가 오면 0으로.
  const [optExtra, setOptExtra] = useState(0);
  const [seenCap, setSeenCap] = useState(dailyCapIn);
  if (seenCap !== dailyCapIn) {
    setSeenCap(dailyCapIn);
    setOptExtra(0);
  }
  // 보상 모두 받기(#545) — 누르는 즉시 정산 대기 칸을 지우고(낙관), 실패하면 되돌린다. 성공 뒤엔 실제로 받은
  // 레이드만 남겨 둬서, 그 사이 정산 전이라 빠진 칸은 서버 재렌더로 다시 보인다.
  const [claimedIds, setClaimedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [claimingAll, setClaimingAll] = useState(false);
  const cellsIn = claimedIds.size ? cellsAll.filter((c) => !(c.kind === 'pending_claim' && claimedIds.has(c.raidId))) : cellsAll;
  const pendingCells = cellsIn.filter((c): c is Extract<RaidSlotCell, { kind: 'pending_claim' }> => c.kind === 'pending_claim');
  const pendingBoxes = { weapon: 0, armor: 0, accessory: 0 };
  for (const c of pendingCells) {
    pendingBoxes.weapon += c.boxes.weapon;
    pendingBoxes.armor += c.boxes.armor;
    pendingBoxes.accessory += c.boxes.accessory;
  }
  const firstPendingIdx = cellsIn.findIndex((c) => c.kind === 'pending_claim');
  const claimAll = () => {
    if (claimingAll || pendingCells.length === 0) return;
    const ids = pendingCells.map((c) => c.raidId);
    setClaimingAll(true);
    setClaimedIds((prev) => new Set([...prev, ...ids]));
    sounds.rewardClaim();
    haptic.success();
    void (async () => {
      const r = await claimAllRaidRewardsAction().catch(
        () => ({ status: 'error', message: '수령이 전송되지 않았어요. 다시 시도해 주세요.', code: 'NETWORK' }) as const,
      );
      setClaimingAll(false);
      if (r.status !== 'success') {
        setClaimedIds((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
        showError(r.message);
        return;
      }
      const got = new Set(r.result.raidIds);
      setClaimedIds((prev) => new Set([...prev].filter((id) => !ids.includes(id) || got.has(id))));
      const rewards: HeaderReward[] = (
        [
          ['⚔️', r.result.boxes.weapon],
          ['🛡️', r.result.boxes.armor],
          ['💍', r.result.boxes.accessory],
        ] as const
      )
        .filter(([, n]) => n > 0)
        .map(([icon, amount]) => ({ icon, amount }));
      if (rewards.length > 0) showHeaderToast({ title: '레이드 모두 받기', rewards });
    })();
  };
  const dailyCap = dailyCapIn + optExtra;
  const slots = Math.max(capIn, cellsIn.length) + optExtra;
  const exhausted = dailyUsed >= dailyCap;

  // 소환 컨펌 3초 카운트다운(만료 자동 해제). 초기값은 arm 시 핸들러에서 set(effect 내 직접 setState 회피).
  useEffect(() => {
    if (!confirm) return;
    const id = setInterval(() => {
      setConfirmLeft((s) => {
        if (s <= 1) {
          setConfirm(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [confirm]);

  const cells = Array.from({ length: slots }, (_, i) => cellsIn[i] ?? null);
  const gate = useDiamondGate(); // 다이아 부족 → 충전 유도 팝업(2026-08-22)

  const open = (code: RaidBoss) =>
    startTransition(async () => {
      const r = await openRaidAction(code, friendShare, guildShare, durationMs, tier);
      if (r.status === 'error') {
        // 부족(레이스)은 충전 유도 팝업, 그 외는 기존 토스트(2026-08-22).
        if (r.code === 'INSUFFICIENT_DIAMOND') gate.open(openCost);
        else showError(r.message);
        return;
      }
      // 팝업은 닫지 않고 상세로 이동 — 페이지 전환 시 자연 unmount(전환 중 깜빡임 방지).
      router.push(`/raid/${r.raidId}`);
    });

  return (
    <>
      <PageHeader title="레이드" fallback="/" />
      <div className="h-3" aria-hidden />
      <p className="mb-2 text-center text-[11px] text-zinc-500">
        오늘 레이드{' '}
        <span className={`font-mono font-semibold ${exhausted ? 'text-red-500' : ''}`}>
          {dailyUsed}/{dailyCap}
        </span>
        {extraLeft - optExtra > 0 ? (
          <ExtraBuyButton
            item="raid"
            className="ml-1.5 align-middle"
            onOptimistic={() => setOptExtra((n) => n + 1)}
            onRollback={() => setOptExtra((n) => Math.max(0, n - 1))}
          />
        ) : null}
        {free && !exhausted ? <span className="ml-1.5 font-semibold text-sky-500">· 오늘 첫 소환 무료</span> : null}
      </p>
      <div className="space-y-2">
        {cells.map((s, i) => (
          <Fragment key={s ? s.raidId : `e${i}`}>
          {i === firstPendingIdx ? (
            <div className="flex items-center justify-between gap-2 px-1 pt-1">
              <span className="text-[11px] font-semibold text-amber-300">
                정산 대기 <span className="font-mono">{pendingCells.length}</span>건 · ⚔️{pendingBoxes.weapon} 🛡️{pendingBoxes.armor} 💍{pendingBoxes.accessory}
              </span>
              <button
                type="button"
                disabled={claimingAll}
                onClick={claimAll}
                className="shrink-0 rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-bold text-amber-950 transition active:scale-95 disabled:opacity-60"
              >
                모두 받기
              </button>
            </div>
          ) : null}
          {s ? (
            s.kind === 'pending_claim' ? (
              <Link prefetch={false}
                key={s.raidId}
                href={`/raid/${s.raidId}`}
                style={{ boxShadow: getBossShadow(s.bossCode) }}
                className={`relative flex items-center gap-3 isolate overflow-hidden rounded-xl border-2 border-amber-700/60 bg-gradient-to-r p-3 text-zinc-100 transition active:scale-[0.99] ${getBossBgClass(s.bossCode)}`}
              >
                {getBossBg(s.bossCode) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={assetUrl(getBossBg(s.bossCode)!)}
                    alt=""
                    aria-hidden
                    loading="eager"
                    fetchPriority="high"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                    style={{ imageRendering: 'pixelated' }}
                  />
                ) : null}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/75" />
                <div className="relative shrink-0">
                  <BossSprite code={s.bossCode} size={56} />
                </div>
                <span className="relative min-w-0 flex-1">
                  <span className="block text-sm font-bold drop-shadow">
                    {RAID_BOSSES[s.bossCode].name}
                    <TierChip tier={s.tier} className="ml-1" />
                    <span className="ml-1 rounded bg-amber-400 px-1 text-[9px] text-amber-950">
                      정산 대기
                    </span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-amber-200">
                    <span>
                      페이즈 <span className="font-mono font-bold">{s.phasesCleared}</span>
                    </span>
                    <span>
                      내 순위{' '}
                      <span className="font-mono font-bold">
                        {s.myRank}/{s.participantCount}
                      </span>
                    </span>
                    <span>
                      ⚔️{s.boxes.weapon} 🛡️{s.boxes.armor} 💍{s.boxes.accessory}
                    </span>
                  </span>
                </span>
              </Link>
            ) : (
            <Link prefetch={false}
              key={s.raidId}
              href={`/raid/${s.raidId}`}
              style={{ boxShadow: getBossShadow(s.bossCode) }}
              className={`relative flex items-center gap-3 isolate overflow-hidden rounded-xl border-2 border-amber-700/60 bg-gradient-to-r p-3 text-zinc-100 transition active:scale-[0.99] ${getBossBgClass(s.bossCode)}`}
            >
              {/* 보스 배경 이미지(있으면) — opacity 35로 부드럽게 깔고 어둠 overlay로 가독성 확보 (grow 패턴). */}
              {getBossBg(s.bossCode) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={assetUrl(getBossBg(s.bossCode)!)}
                  alt=""
                  aria-hidden
                  loading="eager"
                  fetchPriority="high"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                  style={{ imageRendering: 'pixelated' }}
                />
              ) : null}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/70" />
              <div className="relative shrink-0">
                <BossSprite code={s.bossCode} size={56} />
              </div>
              <span className="relative min-w-0 flex-1">
                <span className="block text-sm font-bold drop-shadow">
                  {RAID_BOSSES[s.bossCode].name}
                  <TierChip tier={s.tier} className="ml-1" />
                  {s.isHost ? (
                    <span className="ml-1 rounded bg-amber-500 px-1 text-[9px] text-amber-950">
                      방장
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-zinc-300">
                  <Countdown iso={s.expireAtIso} nowIso={nowIso} />
                  <span>
                    페이즈 <span className="font-mono font-bold">{s.phasesCleared}</span>
                  </span>
                  <span className={s.attacksLeft <= 0 ? 'text-zinc-500' : ''}>
                    잔여 <span className="font-mono font-bold">{s.attacksLeft}</span>
                  </span>
                  <span>
                    내 순위{' '}
                    <span className="font-mono font-bold">
                      {s.myRank}/{s.participantCount}
                    </span>
                  </span>
                </span>
              </span>
            </Link>
            )
          ) : (
            <button
              key={`e${i}`}
              type="button"
              disabled={exhausted}
              onClick={() => setPicking(true)}
              className="flex h-[84px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 px-5 text-xs text-zinc-500 disabled:opacity-40 dark:border-zinc-700"
            >
              <span className="text-base">＋</span> {exhausted ? '오늘 한도 소진' : '레이드 소환'}
            </button>
          )}
          </Fragment>
        ))}
      </div>

      {/* 참여 가능한 레이드 — 세그먼트 전체/초대/길드/친구(유저 요청 10-01). 같은 레이드는 page가 중복을 없애고
          가장 유리한 경로 하나를 고른 뒤라, 그 경로의 세그먼트에만 한 번 뜬다. 행 클릭 = 상세 관전(참가/요청은 상세에서). */}
      {openRaids.length > 0 ? (
        <section className="mt-5">
          {/* 제목 줄 오른쪽 정렬 상자(A안, 12-07 시안 8SsJfDFesrrqvmXRR65Afs) — 레이드 초대 시트 정렬과 같은 부품·스타일. */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-bold text-zinc-500">참여 가능한 레이드</h2>
            <ZoomSafeSelect
              value={listSort}
              onChange={(e) => changeSort(e.target.value as RaidListSort)}
              aria-label="정렬"
              wrapClassName="h-[28px] w-[118px] shrink-0"
              className="rounded-full border border-zinc-300 bg-transparent pl-2.5 pr-6 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400"
            >
              {RAID_LIST_SORTS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </ZoomSafeSelect>
          </div>
          <Tabs
            size="sm"
            value={seg}
            onChange={changeSeg}
            items={[
              { key: 'all', label: `전체 ${openRaids.length}` },
              { key: 'invite', label: `초대 ${openRaids.filter((f) => f.via === 'invite').length}` },
              { key: 'guild', label: `길드 ${openRaids.filter((f) => f.via === 'guild').length}` },
              { key: 'friend', label: `친구 ${openRaids.filter((f) => f.via === 'friend').length}` },
            ]}
            className="mb-2"
          />
          <RaidListSection title="" raids={sortRaidList(seg === 'all' ? openRaids : openRaids.filter((f) => f.via === seg), listSort, (f) => ({ bossName: RAID_BOSSES[f.bossCode].name, tier: f.tier, openedAtIso: f.openedAtIso, expireAtIso: f.expireAtIso }))} nowIso={nowIso} emptyText={`${seg === 'invite' ? '초대받은' : seg === 'guild' ? '길드' : '친구'} 레이드가 없어요`} />
        </section>
      ) : null}

      {picking ? (
        // 공용 셸로 — Esc·포커스 확보. 연출은 그대로 두고 껍데기만 교체(2026-07-29 점검).
        <ModalShell
          onClose={() => !pending && (setPicking(false), setPicked(null), setConfirm(false))}
          onSubmit={
            picked
              ? () => {
                  if (pending) return;
                  if (!confirm) {
                    setConfirm(true);
                    setConfirmLeft(3);
                    return;
                  }
                  setConfirm(false);
                  open(picked);
                }
              : undefined
          }
          label="레이드 보스 선택"
        >
          <ModalLayout
            title={picked ? RAID_BOSSES[picked].name : '보스 선택'}
            subtitle={
              picked ? (
                free ? (
                  <span className="font-bold text-sky-500">오늘 첫 소환 무료</span>
                ) : (
                  <span className="font-mono font-bold text-sky-500">
                    💎 {openCost.toLocaleString()}
                  </span>
                )
              ) : (
                `${RAID_BOSS_CODES.length}종`
              )
            }
            maxBodyClass="max-h-[64vh]"
            footer={
              picked ? (
                <><button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (pending) return;
                      // 1차 탭=3초 컨펌 무장, 2차 탭(3초 내)=실제 소환(다이아 지불).
                      // 부족이면 컨펌 진입 전에 충전 유도 팝업(2026-08-22) — 3초 컨펌까지
                      // 갔다가 실패하는 헛걸음 제거.
                      if (!free && !gate.ensure(openCost)) return;
                      if (!confirm) {
                        setConfirm(true);
                        setConfirmLeft(3);
                        return;
                      }
                      setConfirm(false);
                      open(picked);
                    }}
                    className="relative isolate flex w-full items-center justify-center overflow-hidden rounded-full bg-zinc-900 px-3 py-2.5 text-xs font-bold text-white transition-colors disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-950"
                  >
                    {confirm ? (
                      // 배경은 기존(흰색) 유지 + 펄스만 — 중성 톤 오버레이로 흰 배경 위 은은한 펄스.
                      <span
                        aria-hidden
                        className="absolute inset-0 bg-zinc-900/10"
                        style={{ animation: 'confirm-bg-pulse 1.2s ease-in-out infinite' }}
                      />
                    ) : null}
                    <span className="relative">
                      {pending
                        ? '소환 중…'
                        : confirm
                          ? free
                            ? `무료로 소환 ${confirmLeft}s`
                            : `💎 ${payCost.toLocaleString()} 지불하고 소환 ${confirmLeft}s`
                          : free
                            ? '무료로 소환'
                            : `💎 ${payCost.toLocaleString()} 지불하고 소환`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setPicked(null);
                      setConfirm(false);
                    }}
                    className="w-full rounded-xl border border-zinc-300 py-2 text-[11px] font-bold text-zinc-500 dark:border-zinc-600 dark:text-zinc-400"
                  >
                    다른 보스
                  </button>
                </>
              ) : (
                <ModalButton tone="ghost" onClick={() => setPicking(false)}>
                  닫기
                </ModalButton>
              )
            }
          >
            {!picked ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {RAID_BOSS_CODES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPicked(c)}
                      className="flex flex-col items-center gap-1 rounded-lg border border-zinc-300 p-2 text-[10px] dark:border-zinc-700"
                    >
                      <BossSprite code={c} size={48} />
                      {RAID_BOSSES[c].name}
                    </button>
                  ))}
                </div>
            ) : (
              <>
                <div className="flex justify-center">
                  <BossSprite code={picked} size={96} />
                </div>
                <p className="mt-2 rounded-xl bg-amber-50/60 p-3 text-[11px] leading-relaxed break-keep text-zinc-600 dark:bg-amber-950/20 dark:text-zinc-300">
                  {RAID_BOSSES[picked].story}
                </p>
                <div className="mt-3 space-y-1.5">
                  <TierRow value={tier} onChange={setTier} />
                  <DurationRow value={durationMs} onChange={setDurationMs} />
                  <ShareModeRow title="친구 공개" value={friendShare} onChange={setFriendShare} />
                  <ShareModeRow title="길드원 공개" value={guildShare} onChange={setGuildShare} />
                </div>
              </>
            )}
          </ModalLayout>
        </ModalShell>
      ) : null}
      {gate.modal}
    </>
  );
}
