'use client';

import { useEffect, useState, useTransition } from 'react';
import { josa } from 'josa';
import { useRouter } from 'next/navigation';

import { Ticker } from '@/components/Ticker';

import { TranscendSprite } from '@/components/TranscendSprite';
import { useDiamondActions } from '@/components/DiamondContext';
import { useResourceToast } from '@/components/ResourceToast';
import { useDiamondGate } from '@/components/DiamondGate';
import * as haptic from '@/lib/game/haptic';
import { ModalShell } from '@/components/ModalShell';
import { ModalLayout, ModalButton } from '@/components/ModalLayout';
import { formatCompactKR } from '@/lib/ui/format-number';
import { PROFILE_MAX } from '@/lib/game/balance';
import type { Slot } from '@/lib/db/schema/equipment';
import type { ProfileQueueInfo } from '@/lib/game/profile/queue';

import { submitProfileJob } from './actions';

type EquippedSlot = {
  slot: Slot;
  code: string | null;
  name: string | null;
  transcendLevel: number;
};

const SLOT_LABEL: Record<Slot, string> = { weapon: '무기', armor: '방어구', accessory: '장신구' };
const SLOT_EMOJI: Record<Slot, string> = { weapon: '⚔️', armor: '🛡️', accessory: '💍' };
const STATUS_LABEL: Record<string, string> = {
  queued: '대기 중',
  starting: '생성 시작',
  downloading: '생성 중',
  ai_reviewing: '검토 중',
};
const GENDERS: { value: 'female' | 'male'; label: string }[] = [
  { value: 'female', label: '여성' },
  { value: 'male', label: '남성' },
];

export function CreateProfileForm({
  diamond,
  price,
  basePrice,
  firstGenDiscount,
  profileCount,
  profileLimit,
  equipped,
  queue,
  paused,
  pauseNote,
}: {
  diamond: string;
  price: number;
  basePrice: number;
  firstGenDiscount: boolean;
  profileCount: number;
  /** 보관 한도(기본 100 + 늘린 칸). */
  profileLimit: number;
  equipped: EquippedSlot[];
  queue: ProfileQueueInfo | null;
  /** 운영자 일시 중지(gen-pause) — 버튼을 잠그고 안내를 띄운다. 서버도 같은 스위치로 막는다. */
  paused: boolean;
  pauseNote: string | null;
}) {
  const router = useRouter();
  const { optimisticAdjust: adjustDiamond } = useDiamondActions();
  const { showHeaderToast, showError } = useResourceToast();
  const gate = useDiamondGate(); // 다이아 부족 → 충전 유도 팝업(2026-08-22)
  const [gender, setGender] = useState<'female' | 'male'>('female');
  /** 생성 확인 팝업 — 종전엔 3초 재탭 컨펌이라 안내를 넣을 자리가 없었다(2026-08-02). */
  const [confirm, setConfirm] = useState(false);
  const [submitted, setSubmitted] = useState(false); // 낙관: 제출 직후 ⏳ 즉시 표시
  const [pending, startTransition] = useTransition();

  // 진행/대기 중 서버 상태 재조회(대기→시작→완료 반영). 완료되면 queue=null로 정지.
  // 경량 폴링(2026-08-06) — 이전엔 30초마다 풀 refresh(페이지+layout 재렌더 ~10회/생성).
  // 상태 라우트(1쿼리)만 찍고 **상태가 바뀐 틱에만** 풀 refresh 1회. 백그라운드 탭은 스킵,
  // 복귀 시엔 즉시 1회 확인(5초 스로틀) — "생성 됐나?" 하고 돌아온 유저가 30초를 안 기다리게.
  useEffect(() => {
    if (queue === null) return;
    const cur = queue.status;
    let lastCheckAt = 0;
    const check = () => {
      lastCheckAt = Date.now();
      void fetch('/api/profile/queue-status', { cache: 'no-store' })
        .then(async (r) => (r.ok ? ((await r.json()) as { status: string | null }) : null))
        .then((s) => {
          if (s && s.status !== cur) router.refresh();
        })
        .catch(() => {
          /* 네트워크 실패 — 다음 틱 재시도 */
        });
    };
    const id = setInterval(() => {
      if (!document.hidden) check();
    }, 30_000);
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastCheckAt > 5_000) check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [queue, router]);

  const balance = BigInt(diamond);
  const allEquipped = equipped.every((e) => e.code);
  const enough = balance >= BigInt(price);
  const inProgress = queue !== null;
  // 부족(enough)은 더 이상 disabled 사유가 아님 — 클릭 시 충전 유도 팝업(2026-08-22).
  const disabled = pending || inProgress || !allEquipped || paused;

  const onClick = () => {
    if (disabled) return;
    // 요청 전 선검사 — 보유 상한 초과 시 즉시 안내(서버 왕복·confirm 없이).
    // ⚠ 상한 검사가 부족 게이트보다 먼저 — 생성 자체가 불가능한 유저를 충전으로 유도하지
    // 않는다(적대 검수).
    if (profileCount >= profileLimit) {
      showError(
        profileLimit >= PROFILE_MAX
          ? `아바타는 최대 ${PROFILE_MAX}개까지 보유할 수 있어요`
          : '아바타 보관함이 가득 찼어요. 아바타 관리에서 늘릴 수 있어요',
      );
      return;
    }
    if (!gate.ensure(price)) return; // 부족 → 충전 유도 팝업
    setConfirm(true);
  };

  /** 팝업에서 확정 — 실제 생성 요청. */
  const runCreate = () => {
    if (pending || submitted) return; // 연타 보호 — 이중 제출·이중 낙관 차감 방지
    setConfirm(false);
    // 낙관 업데이트: 헤더 다이아 즉시 차감 + ⏳ 처리중 카드 즉시 노출. 실패 시 롤백.
    haptic.success();
    adjustDiamond(-BigInt(price));
    setSubmitted(true);
    startTransition(async () => {
      const r = await submitProfileJob(gender);
      if (r.status === 'error') {
        adjustDiamond(BigInt(price));
        setSubmitted(false);
        // 부족(레이스)은 충전 유도 팝업(2026-08-22), 그 외 기존 토스트.
        if (r.code === 'INSUFFICIENT_DIAMOND') gate.open(price);
        else showError(r.message);
        return;
      }
      showHeaderToast({ title: '아바타 생성 중', detail: '약 10분 내외 소요' });
      // router.refresh() 없음(2026-12-11) — 액션의 revalidatePath('/me/create')가 이 화면을 응답에 실어 보낸다(§11.7).
    });
  };

  if (inProgress || submitted) {
    // 대기열(슬롯 가득 → 웨이브 대기) vs 생성 중/곧 시작 구분.
    const waiting = queue?.waiting ?? false;
    const statusText = queue ? (STATUS_LABEL[queue.status] ?? '처리 중') : '요청 중';
    const startedAt = queue?.createdAt ? Date.parse(queue.createdAt) : NaN;
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center dark:border-amber-700/50 dark:bg-amber-950/30">
        <div className="text-2xl">{waiting ? '🕐' : '⏳'}</div>
        <div className="mt-1 text-sm font-semibold">
          {waiting ? `아바타 생성 대기 중` : `아바타 ${statusText}`}
        </div>
        {/* 아바타 생성은 계정에 하나씩만 돌아간다 — 다른 곳에서 만드는 중이면 여기선 못 만든다.
            종전에는 이 화면이 비어 있어서 "왜 막히지?"가 됐다(2026-09-21 ⑨). */}
        {queue?.onOtherServer && (
          <div className="mt-1 text-[12.5px] text-amber-700 dark:text-amber-300">
            다른 곳에서 만들고 있어요. 한 번에 하나씩만 만들 수 있어요.
          </div>
        )}
        {waiting && queue ? (
          <div className="mt-1 text-sm font-semibold text-amber-700 dark:text-amber-300">
            대기 {queue.position}번째 · 예상 약 {queue.etaMinutes}분
          </div>
        ) : (
          !Number.isNaN(startedAt) && (
            // 경과 시간 — 1초 클럭은 Ticker(표시 지점)에 격리(폼 전체 매초 리렌더 방지).
            <Ticker>
              {(tnow) => {
                const sec = Math.max(0, Math.floor((tnow - startedAt) / 1000));
                const txt = sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분 ${sec % 60}초`;
                return (
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    경과 {txt}
                  </div>
                );
              }}
            </Ticker>
          )
        )}
        <p className="mt-1 text-xs text-zinc-500">
          {waiting
            ? '생성 슬롯이 비면 자동으로 시작돼요. 화면을 닫아도 진행되며, 완료되면 알림과 우편함으로 알려드려요.'
            : '보통 약 10분 내외 걸려요(혼잡하면 조금 더 걸릴 수 있어요). 완료되면 알림과 우편함으로 알려드릴게요.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {paused ? (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 dark:border-amber-700/50 dark:bg-amber-950/30">
          <div className="text-sm font-semibold text-amber-800 dark:text-amber-200">아바타 생성을 잠시 멈췄어요</div>
          <p className="mt-1 break-keep text-xs leading-relaxed text-amber-900/80 dark:text-amber-100/80">
            {pauseNote || '생성 서비스 점검으로 지금은 새 아바타를 만들 수 없어요. 다시 열리면 이 화면에서 바로 이용할 수 있어요.'}
          </p>
        </div>
      ) : null}
      {/* 성별 선택 */}
      <section>
        <div className="mb-2 text-xs font-medium text-zinc-500">성별</div>
        <div className="grid grid-cols-2 gap-2">
          {GENDERS.map((g) => (
            <button
              key={g.value}
              type="button"
              onClick={() => setGender(g.value)}
              className={`rounded-xl border-2 py-3 text-sm font-medium transition-colors ${
                gender === g.value
                  ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300'
                  : 'border-zinc-200 text-zinc-500 dark:border-zinc-800'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </section>

      {/* 장착 장비 (편집 불가, 모티프 소스) */}
      <section className="rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
        <div className="mb-2 text-xs font-medium text-zinc-500">반영될 장비 (현재 장착)</div>
        <div className="grid grid-cols-3 gap-2">
          {equipped.map((it) =>
            it.code ? (
              <div
                key={it.slot}
                className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl border border-zinc-200 bg-white px-1 text-center dark:border-zinc-800 dark:bg-zinc-950"
              >
                <TranscendSprite
                  code={it.code}
                  slot={it.slot}
                  level={it.transcendLevel}
                  size={48}
                  frameless
                  animate={false}
                />
                <span className="line-clamp-2 break-keep px-0.5 text-[10px] leading-tight text-zinc-600 dark:text-zinc-400">
                  {it.name}
                </span>
              </div>
            ) : (
              <a
                key={it.slot}
                href={`/inventory?slot=${it.slot}`}
                className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-zinc-300 px-1 text-center text-zinc-400 dark:border-zinc-700"
              >
                <span className="text-2xl" aria-hidden>
                  {SLOT_EMOJI[it.slot]}
                </span>
                <span className="text-[10px]">{SLOT_LABEL[it.slot]}</span>
                <span className="text-[9px] underline">장착</span>
              </a>
            ),
          )}
        </div>
        {!allEquipped && (
          <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
            장비를 모두 장착해야 생성할 수 있어요.
          </p>
        )}
      </section>

      {/* 가격·잔액 */}
      <div className="flex items-center justify-between rounded-xl bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-900">
        <span className="text-zinc-500">
          생성 비용
          {firstGenDiscount ? (
            <span className="ml-2 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
              첫 아바타 50% 할인
            </span>
          ) : null}
        </span>
        <span className="font-mono font-semibold tabular-nums">
          {firstGenDiscount ? (
            <span className="mr-1 text-xs font-normal text-zinc-400 line-through">
              💎 {basePrice.toLocaleString('ko-KR')}
            </span>
          ) : null}
          💎 {price.toLocaleString('ko-KR')}
        </span>
      </div>
      <div className="flex items-center justify-between px-1 text-xs text-zinc-500">
        <span>보유 다이아</span>
        <span className={`font-mono tabular-nums ${enough ? '' : 'text-red-500'}`}>
          💎 {formatCompactKR(balance)}
        </span>
      </div>

      {/* 생성 버튼 */}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`w-full rounded-xl py-3.5 text-sm font-bold transition-colors ${
          disabled
            ? 'bg-zinc-200 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600'
            : 'bg-violet-600 text-white'
        }`}
      >
        {pending ? '요청 중…' : paused ? '생성 일시 중지 중' : !allEquipped ? '장비 3종 장착 필요' : '아바타 생성'}
      </button>

      {/* 확인 팝업 — 차감·소요시간·환불 조건을 한자리에서 알리고 확정받는다. */}
      {confirm ? (
        <ModalShell onClose={() => setConfirm(false)} label="아바타 생성 확인">
          <ModalLayout
            title="아바타를 생성할까요?"
            subtitle={josa(`💎 ${price.toLocaleString('ko-KR')}#{이} 차감됩니다`)}
            footer={
              <>
                <ModalButton tone="ghost" onClick={() => setConfirm(false)}>
                  취소
                </ModalButton>
                <ModalButton tone="primary" onClick={runCreate}>
                  생성하기
                </ModalButton>
              </>
            }
          >
            <ul className="space-y-2 text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2">
                <span aria-hidden className="text-zinc-400">·</span>
                <span>
                  생성에는 <b className="font-semibold">10분 내외</b>가 걸려요. 그동안 화면을
                  벗어나도 됩니다.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-zinc-400">·</span>
                <span>
                  완성되면 자동 검토를 거칩니다. 통과하지 못하면{' '}
                  <b className="font-semibold">다이아는 전액 환불</b>되고 우편으로 알려드려요.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-zinc-400">·</span>
                <span>현재 장착한 장비 3종의 컨셉이 반영됩니다.</span>
              </li>
            </ul>
          </ModalLayout>
        </ModalShell>
      ) : null}
      {gate.modal}
    </div>
  );
}
