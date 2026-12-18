'use client';

import { useEffect, useMemo, useOptimistic, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';

import type { Slot } from '@/lib/db/schema/equipment';
import { useDiamondActions } from '@/components/DiamondContext';
import { useResourceToast, type HeaderReward } from '@/components/ResourceToast';
import { PageHeader } from '@/components/ui/PageHeader';
import { assetUrl } from '@/lib/asset-versions';
import { useNowMinuteMs } from '@/lib/client/use-now-minute';
import { formatClaimedAt } from '@/lib/ui/format-claimed';
import { parseMailBody } from '@/lib/ui/mail-links';
import {
  claimMailAction,
  claimAllMailAction,
  loadMoreMailsAction,
} from './actions';
// 수령 피드백: 공용 헤더 토스트(showHeaderToast) 첫 테스트 적용(2026-06-04). 헤더를 덮는
// 슬라이드 바로 '우편 수령 │ 보상' 노출. (이전 2026-06-01엔 토스트 제거 상태였음 — 헤더
// 다이아 + 우편 사라짐만으로 인지. 새 헤더 토스트 패턴 검증을 위해 재도입.)

export type MailItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  senderLabel: string;
  payload: { diamond?: number | string; boxes?: Partial<Record<Slot, number>>; xmasDice?: number | string };
  claimedAtIso: string | null;
  expiresAtIso: string;
  createdAtIso: string;
};

const SLOT_EMOJI: Record<Slot, string> = { weapon: '⚔️', armor: '🛡️', accessory: '💍' };

/** 성탄 보드 주사위(크리스마스 2026 보급 우편) — 이모지 대신 보드와 같은 주사위 그림. */
function DiceIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={assetUrl('/sprites/christmas/board/dice.png')} alt="주사위" draggable={false} className={`inline-block [image-rendering:pixelated] ${className}`} />;
}

/** payload → 헤더 토스트 보상 칩(💎 → ⚔️ → 🛡️ → 💍 → 주사위 순, 0은 제외). */
function buildRewards(diamond: number, boxes: Partial<Record<Slot, number>>, dice = 0): HeaderReward[] {
  const out: HeaderReward[] = [];
  if (diamond > 0) out.push({ icon: '💎', amount: diamond });
  for (const s of ['weapon', 'armor', 'accessory'] as Slot[]) {
    const n = boxes[s] ?? 0;
    if (n > 0) out.push({ icon: SLOT_EMOJI[s], amount: n });
  }
  if (dice > 0) out.push({ icon: <DiceIcon />, amount: dice });
  return out;
}

/**
 * type별 시각 메타(2026-06-01 추가) — 카드 좌측 컬러바 + 작은 라벨 배지.
 * 실사용 5종 + notice 폴백. 미정의 type은 zinc 톤.
 */
type TypeMeta = { bar: string; label: string; labelClass: string };
const TYPE_META: Record<string, TypeMeta> = {
  admin: {
    bar: 'bg-violet-500',
    label: '인생강화',
    labelClass:
      'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  reward: {
    bar: 'bg-amber-500',
    label: '보상',
    labelClass:
      'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  world_boss: {
    bar: 'bg-orange-500',
    label: '월드보스',
    labelClass:
      'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  },
  profile_accepted: {
    bar: 'bg-emerald-500',
    label: '프로필 승인',
    labelClass:
      'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  profile_rejected_ai: {
    bar: 'bg-rose-500',
    label: '프로필 거절',
    labelClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  profile_failed: {
    bar: 'bg-zinc-500',
    label: '프로필 실패',
    labelClass: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  notice: {
    bar: 'bg-sky-500',
    label: '공지',
    labelClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  melee: {
    bar: 'bg-orange-500',
    label: '대난투',
    labelClass:
      'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
  },
  conquest: {
    bar: 'bg-indigo-500',
    label: '점령전',
    labelClass:
      'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  guild: {
    bar: 'bg-teal-500',
    label: '길드',
    labelClass: 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
  },
};
const DEFAULT_TYPE_META: TypeMeta = {
  bar: 'bg-zinc-600',
  label: '우편',
  labelClass: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

function fmtRemaining(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return '만료';
  const h = Math.floor(diff / 3_600_000);
  if (h < 24) return `${h}시간 남음`;
  const d = Math.floor(h / 24);
  return `${d}일 남음`;
}

/**
 * 분 단위 시계(2026-10-13) — 받은 시각의 상대 표시용. 서버 스냅샷은 null이라 서버 HTML과 첫 클라 렌더가 같고(하이드레이션 안전),
 * 마운트 뒤 분이 바뀔 때마다 다시 그린다. 값은 분 단위라 같은 분 안에서는 안정적이다.
 */
const minuteClock = {
  subscribe(cb: () => void) {
    const id = setInterval(cb, 60_000);
    return () => clearInterval(id);
  },
  get: () => Math.floor(Date.now() / 60_000),
  server: (): number | null => null,
};
function useMinuteClock(): number | null {
  return useSyncExternalStore(minuteClock.subscribe, minuteClock.get, minuteClock.server);
}

function hasPayload(payload: MailItem['payload']): boolean {
  if (Number(payload.diamond ?? 0) > 0) return true;
  if (Number(payload.xmasDice ?? 0) > 0) return true;
  const b = payload.boxes ?? {};
  return (['weapon', 'armor', 'accessory'] as Slot[]).some((s) => (b[s] ?? 0) > 0);
}

function PayloadChips({ payload }: { payload: MailItem['payload'] }) {
  const dia = Number(payload.diamond ?? 0);
  const boxes = payload.boxes ?? {};
  return (
    <div className="flex flex-wrap gap-1.5 font-mono text-[11px] tabular-nums">
      {dia > 0 ? (
        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          💎 {dia.toLocaleString('ko-KR')}
        </span>
      ) : null}
      {(['weapon', 'armor', 'accessory'] as Slot[]).map((s) => {
        const n = boxes[s] ?? 0;
        if (n <= 0) return null;
        return (
          <span
            key={s}
            className="inline-flex items-center gap-0.5 rounded-md bg-zinc-100 px-1.5 py-0.5 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
          >
            {SLOT_EMOJI[s]} {n}
          </span>
        );
      })}
      {Number(payload.xmasDice ?? 0) > 0 ? (
        <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
          <DiceIcon /> {Number(payload.xmasDice)}
        </span>
      ) : null}
    </div>
  );
}

/** 운영자(인생강화) 우편 신뢰성 배지 — sender 옆 ✓ 인장. 사칭 신고 회피용. */
function VerifiedAdminBadge() {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1 text-[8.5px] font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
      {/* 인장형 verified 배지 — 체크는 evenodd 컷아웃으로 펄(pill) 배경이 비쳐 보임. */}
      <svg viewBox="0 0 24 24" aria-hidden className="h-2.5 w-2.5 fill-current">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.49 4.49 0 0 1-3.498-1.306 4.491 4.491 0 0 1-1.307-3.498A4.49 4.49 0 0 1 2.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z"
        />
      </svg>
      인생강화
    </span>
  );
}

/**
 * 미수령 전체 합계(서버 권위) — 모두 받기 미리보기 정확도용. null이면
 * 폴백으로 displayItems 기반 합계 사용. count는 PAGE_SIZE 표시 외 포함 전체.
 */
export type UnreadAggregate = {
  count: number;
  diamond: number;
  boxes: { weapon: number; armor: number; accessory: number };
  xmasDice: number;
};

export function MailList({
  items,
  tab,
  unreadCount,
  hasMore: initialHasMore,
  unreadAggregate,
}: {
  items: MailItem[];
  tab: 'unread' | 'done';
  unreadCount: number | null;
  hasMore: boolean;
  unreadAggregate: UnreadAggregate | null;
}) {
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [extraItems, setExtraItems] = useState<MailItem[]>([]);
  const [hasMore, setHasMore] = useState(initialHasMore);
  // 더 보기 누른 직후 skeleton 자리 N개 표시(2026-06-02) — '불러오는 중…' 텍스트 폴백
  // 대신 실제 카드 슬롯을 점유해 layout shift 최소화.
  const [loadingSkeletons, setLoadingSkeletons] = useState(0);
  // items prop이 바뀌면(claim 후 revalidate로 prop 갱신) extras·hasMore 리셋 — 중복 방지.
  useEffect(() => {
    setExtraItems([]);
    setHasMore(initialHasMore);
  }, [items, initialHasMore]);

  const combinedBase = useMemo(() => [...items, ...extraItems], [items, extraItems]);
  const [displayItems, setOptimisticItems] = useOptimistic(combinedBase);
  const { optimisticAdjust: adjustDiamond } = useDiamondActions();
  const { showError, showHeaderToast } = useResourceToast();
  // 만료 남은 시간 — 분 단위 시계(2026-11-06 업데이트 18). 렌더 중 Date.now()는 컴파일러 자동 메모를 끈다.
  const nowMs = useNowMinuteMs();
  const nowMin = useMinuteClock(); // 받은 시각 표시(수령 완료 탭)

  // 모두 받기 합계 preview — 서버 권위 unreadAggregate 우선(전체 미수령 기준).
  // 폴백: displayItems 기반(레거시 호환, 보통 닿지 않음).
  const totals = useMemo(() => {
    if (unreadAggregate) {
      return { diamond: unreadAggregate.diamond, boxes: unreadAggregate.boxes, xmasDice: unreadAggregate.xmasDice };
    }
    let diamond = 0;
    let xmasDice = 0;
    const boxes: Record<Slot, number> = { weapon: 0, armor: 0, accessory: 0 };
    for (const m of displayItems) {
      diamond += Number(m.payload.diamond ?? 0);
      xmasDice += Number(m.payload.xmasDice ?? 0);
      const b = m.payload.boxes ?? {};
      for (const s of ['weapon', 'armor', 'accessory'] as Slot[]) {
        boxes[s] += b[s] ?? 0;
      }
    }
    return { diamond, boxes, xmasDice };
  }, [displayItems, unreadAggregate]);

  // 표시 카운트: 서버 권위 + displayItems 중 작은 쪽 — optimistic clear(displayItems=0)
  // 시 카운트도 0으로 줄어 '모두 받기' 버튼이 즉시 사라짐. 정상 상태에선 unreadAggregate가
  // 표시 외 미수령 포함 전체 count이므로 큰 값 노출.
  const totalCount =
    displayItems.length === 0
      ? 0
      : Math.max(unreadAggregate?.count ?? 0, displayItems.length);

  const totalParts = useMemo(() => {
    const parts: string[] = [];
    if (totals.diamond > 0) parts.push(`💎 +${totals.diamond.toLocaleString('ko-KR')}`);
    for (const s of ['weapon', 'armor', 'accessory'] as Slot[]) {
      const n = totals.boxes[s];
      if (n > 0) parts.push(`${SLOT_EMOJI[s]} +${n}`);
    }
    if (totals.xmasDice > 0) parts.push(`주사위 +${totals.xmasDice}`);
    return parts;
  }, [totals]);

  const claim = (id: string) => {
    setError(null);
    const target = combinedBase.find((m) => m.id === id);
    startTransition(async () => {
      // 낙관: 우편 즉시 제거 + 헤더 다이아 즉시 가산.
      if (target) {
        setOptimisticItems(displayItems.filter((m) => m.id !== id));
        const dia = Number(target.payload.diamond ?? 0);
        if (dia > 0) adjustDiamond(BigInt(dia));
      }
      // 거부(reject) 흡수 — 없으면 아래 롤백이 통째로 건너뛰어진다(7차 검수에서 누락분 보완). 목록은 useOptimistic이라
      // 자동 복귀하지만 헤더 다이아는 평범한 state라 롤백이 안 돌면 부풀어 있는 채 남는다.
      const r = await claimMailAction(id).catch(
        () => ({ status: 'error', message: '요청이 전송되지 않았어요. 연결을 확인해 주세요.' }) as const,
      );
      if (r.status === 'error') {
        if (target) {
          const dia = Number(target.payload.diamond ?? 0);
          if (dia > 0) adjustDiamond(-BigInt(dia));
        }
        setError(r.message);
        showError(r.message);
        return;
      }
      // 성공 — 공용 헤더 토스트로 '우편 수령 │ 보상' 노출(보상 없는 우편은 제목만).
      // 주사위는 서버가 실제로 넣은 수(이벤트가 끝난 뒤 열면 0)로 보여 준다.
      if (target) {
        showHeaderToast({
          title: '우편 수령',
          rewards: buildRewards(Number(target.payload.diamond ?? 0), target.payload.boxes ?? {}, r.result.xmasDice),
        });
      }
      // router.refresh() 제거(2026-07-23, §11.7) — claimMailAction의 revalidatePath('/mail')가
      // items prop을 갱신하고, useOptimistic이 transition 완료 시 그 새 prop으로 복귀한다.
      // (헤더 배지·다이아도 revalidatePath('/')의 layout 재렌더로 갱신.)
    });
  };

  const claimAll = () => {
    setError(null);
    // 서버 권위 합계가 있으면 사용, 없으면 표시된 항목 기반 폴백.
    const totalDiamondOptimistic =
      unreadAggregate?.diamond ??
      combinedBase.reduce((a, m) => a + Number(m.payload.diamond ?? 0), 0);
    startTransition(async () => {
      // 낙관: 모든 우편 즉시 제거 + 다이아 합계 가산.
      setOptimisticItems([]);
      if (totalDiamondOptimistic > 0) adjustDiamond(BigInt(totalDiamondOptimistic));
      // 거부(reject) 흡수 — 없으면 아래 롤백이 통째로 건너뛰어진다(7차 검수에서 누락분 보완).
      const r = await claimAllMailAction().catch(
        () => ({ status: 'error', message: '요청이 전송되지 않았어요. 연결을 확인해 주세요.' }) as const,
      );
      if (r.status === 'error') {
        if (totalDiamondOptimistic > 0) adjustDiamond(-BigInt(totalDiamondOptimistic));
        setError(r.message);
        showError(r.message);
        return;
      }
      // 성공 — 모두 받기 합계를 헤더 토스트로 노출(서버 권위 totals 기준).
      showHeaderToast({
        title: '우편 모두 받기',
        rewards: buildRewards(totals.diamond, totals.boxes, r.result.xmasDice),
      });
      // router.refresh() 제거(2026-07-23, §11.7) — claimAllMailAction revalidate로 prop 갱신.
    });
  };

  const loadMore = () => {
    setError(null);
    if (combinedBase.length === 0) return;
    const oldest = combinedBase[combinedBase.length - 1];
    // skeleton 3개 즉시 노출(layout shift 최소화).
    setLoadingSkeletons(3);
    startTransition(async () => {
      const r = await loadMoreMailsAction(tab, oldest.createdAtIso);
      setLoadingSkeletons(0);
      if (r.status === 'error') {
        setError(r.message);
        showError(r.message);
        return;
      }
      setExtraItems((prev) => [...prev, ...r.items]);
      setHasMore(r.hasMore);
    });
  };

  const tabCls = (active: boolean) =>
    `flex-1 rounded-full px-3 py-1.5 text-xs font-semibold ${
      active
        ? 'bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-950'
        : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900'
    }`;

  return (
    <div className="space-y-3 px-4 pb-4 pt-3">
      <PageHeader
        title="우편함"
        fallback="/me"
        right={
          unreadCount != null && unreadCount > 0 ? (
            <span className="text-[11px] font-bold text-amber-500">미수령 {unreadCount}</span>
          ) : null
        }
      />
      <div className="flex gap-1 rounded-full bg-zinc-100 p-1 text-center dark:bg-zinc-900">
        <Link prefetch={false} href="/mail" className={tabCls(tab === 'unread')}>
          미수령{unreadCount != null && unreadCount > 0 ? ` (${unreadCount})` : ''}
        </Link>
        <Link prefetch={false} href="/mail?tab=done" className={tabCls(tab === 'done')}>
          수령 완료
        </Link>
      </div>

      {tab === 'unread' && totalCount > 0 ? (
        // 컴팩트 1행 — 좌 라벨 + 우 합계 preview. 즉시 실행(컨펌 없음).
        // 옵티미스틱: 클릭 시 displayItems가 즉시 [] → 버튼 자체가 사라짐.
        // sticky — 미수령이 쌓이면 목록이 길어져 스크롤 중 버튼이 화면 밖으로 나간다.
        // 우편함에서 가장 잦은 동작이라 스크롤과 무관하게 손이 닿는 자리에 둔다(2026-08-02).
        // 합계가 길면 잘라 내지 않고 두 줄로(12-18: 주사위가 붙으며 '주…'로 잘렸다).
        <button
          type="button"
          onClick={claimAll}
          className="sticky top-1 z-10 flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/50 bg-amber-500/95 px-3 py-2.5 text-amber-950 shadow-md shadow-black/20 backdrop-blur hover:brightness-105 dark:bg-amber-600/95 dark:text-amber-50"
        >
          <span className="shrink-0 whitespace-nowrap text-xs font-bold">모두 받기 ({totalCount}건)</span>
          {totalParts.length > 0 ? (
            <span className="min-w-0 text-right font-mono text-[10px] leading-tight tabular-nums opacity-85 break-keep">
              {totalParts.join(' · ')}
            </span>
          ) : null}
        </button>
      ) : null}

      {error ? (
        <p className="rounded bg-red-50 px-2 py-1 text-[11px] text-red-700 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {displayItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center dark:border-zinc-700">
          <p className="text-xs text-zinc-500">
            {tab === 'unread' ? '미수령 우편이 없어요.' : '수령 완료한 우편이 없어요.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {displayItems.map((m) => {
            const expMs = new Date(m.expiresAtIso).getTime();
            // 만료 경고 — 종전엔 24시간 이내에만 글자색이 붉어졌다. 작은 회색 메타행의 색
            // 변화라 놓치기 쉽고, 하루 전엔 이미 늦다. 3일 전부터 배지로 알린다(2026-08-02).
            const expLeftMs = expMs - nowMs;
            const expSoon = tab === 'unread' && expLeftMs < 24 * 3_600_000;
            const expWarn = tab === 'unread' && expLeftMs < 3 * 86_400_000;
            const expDays = Math.max(0, Math.ceil(expLeftMs / 86_400_000));
            const meta = TYPE_META[m.type] ?? DEFAULT_TYPE_META;
            const showPayload = hasPayload(m.payload);
            return (
              <li
                key={m.id}
                className="relative isolate overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
              >
                {/* 좌측 컬러바 — type별 시각 anchor */}
                <span
                  className={`absolute left-0 top-0 h-full w-[3px] ${meta.bar}`}
                  aria-hidden
                />
                <div className="p-3 pl-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0 flex-1">
{/* 메타 행 — 발신 출처 1종만 노출(2026-06-01 중복 정리).
    admin: senderLabel + 운영자 배지(타입 배지 생략).
    시스템 우편(reward 또는 profile_x 또는 notice): 타입 배지만(senderLabel 생략).
    그 외: 타입 배지 + senderLabel 폴백. */}
                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                        {m.type === 'admin' ? (
                          <>
                            <span className="truncate font-semibold text-zinc-700 dark:text-zinc-300">
                              {/* 레거시 '운영자' 저장값도 '인생강화'로 표시(브랜드 통일). */}
                              {!m.senderLabel || m.senderLabel === '운영자' ? '인생강화' : m.senderLabel}
                            </span>
                            <VerifiedAdminBadge />
                          </>
                        ) : TYPE_META[m.type] ? (
                          <span
                            className={`rounded-full px-1.5 py-0 text-[9px] font-semibold ${meta.labelClass}`}
                          >
                            {meta.label}
                          </span>
                        ) : (
                          <>
                            <span
                              className={`rounded-full px-1.5 py-0 text-[9px] font-semibold ${meta.labelClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="truncate font-semibold text-zinc-700 dark:text-zinc-300">
                              {m.senderLabel}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span className={expSoon ? 'text-red-600 dark:text-red-400' : ''}>
                          {tab === 'unread' ? fmtRemaining(expMs, nowMs) : '수령 완료'}
                        </span>
                        {expWarn ? (
                          <span
                            className={`shrink-0 rounded px-1 py-px text-[9px] font-bold ${
                              expSoon
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {expSoon ? '오늘 만료' : `D-${expDays}`}
                          </span>
                        ) : null}
                        {tab === 'done' && m.claimedAtIso && nowMin != null ? (
                          // 받은 시각(2026-10-13 제로 #RlFLazF5) — 메타 행 오른쪽 끝. 7일까지 상대 시간, 그 뒤 yyyy.MM.dd HH:mm(lib/ui/format-claimed.ts).
                          <span className="ml-auto shrink-0 tabular-nums">
                            {formatClaimedAt(new Date(m.claimedAtIso).getTime(), nowMin * 60_000)}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-sm font-semibold">{m.title}</div>
                      {m.body ? (
                        <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {m.type === 'admin' ? <MailBodyText body={m.body} /> : m.body}
                        </p>
                      ) : null}
                    </div>
                    {tab === 'unread' ? (
                      // disabled={pending} 제거(2026-06-02) — 옵티미스틱 제거로 더블클릭
                      // 자체가 불가능(이미 사라진 카드 클릭 X). 다른 카드는 자유롭게 수령.
                      <button
                        type="button"
                        onClick={() => claim(m.id)}
                        className="shrink-0 rounded-full bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-zinc-50 dark:text-zinc-950"
                      >
                        받기
                      </button>
                    ) : null}
                  </div>
                  {showPayload ? (
                    <div className="mt-2">
                      <PayloadChips payload={m.payload} />
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
          {/* 더 보기 skeleton — 카드 슬롯을 즉시 점유해 layout shift 방지.
              pulse 애니메이션으로 로딩 상태 시각 표시. */}
          {Array.from({ length: loadingSkeletons }, (_, i) => (
            <li
              key={`sk-${i}`}
              className="relative isolate overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
              aria-hidden
            >
              <span className="absolute left-0 top-0 h-full w-[3px] bg-zinc-300 dark:bg-zinc-700" />
              <div className="animate-pulse p-3 pl-3.5">
                <div className="h-2 w-20 rounded bg-zinc-200 dark:bg-zinc-800" />
                <div className="mt-2 h-3 w-3/4 rounded bg-zinc-200 dark:bg-zinc-800" />
                <div className="mt-2 h-2 w-full rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
              </div>
            </li>
          ))}
        </ul>
      )}

      {displayItems.length > 0 && hasMore && loadingSkeletons === 0 ? (
        <button
          type="button"
          onClick={loadMore}
          className="w-full rounded-full border border-zinc-300 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
        >
          더 보기
        </button>
      ) : null}
    </div>
  );
}

/** 운영 우편 본문 — 허용 주소의 `[글자](주소)`만 링크(lib/ui/mail-links.ts), 확인 없이 새 창. */
function MailBodyText({ body }: { body: string }) {
  return (
    <>
      {parseMailBody(body).map((p, i) =>
        p.kind === 'link' ? (
          <a
            key={i}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-sky-600 underline underline-offset-2 dark:text-sky-400"
          >
            {p.label}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
