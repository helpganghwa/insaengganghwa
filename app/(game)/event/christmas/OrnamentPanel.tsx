'use client';

import { useMemo, useRef, useState, useTransition } from 'react';

import { useDiamondActions } from '@/components/DiamondContext';
import { ModalShell } from '@/components/ModalShell';
import { ModalButton, ModalLayout } from '@/components/ModalLayout';
import { useResourceToast } from '@/components/ResourceToast';
import { TitleTag } from '@/components/TitleTag';
import { XMAS } from './xmas-theme';
import {
  ORNAMENT_EXCHANGE,
  CHRISTMAS_ACCRUE_END_LABEL,
  CHRISTMAS_CLAIM_END_DAY,
  ORNAMENT_EXCHANGE_MAX_PER_ACTION,
  ORNAMENT_LADDER,
  nextOrnamentStep,
  type OrnamentExchangeKind,
} from '@/lib/game/christmas/config';
import type { OrnamentItemState, OrnamentOverview } from '@/lib/game/christmas/ornament';
import { ORNAMENT_ITEM_EXCHANGE, allowedItemCopies, simulateItemCopies } from '@/lib/game/christmas/item-exchange';
import { spritePath } from '@/lib/game/equipment/sprite-manifest';

import { assetUrl } from '@/lib/asset-versions';

import { claimOrnamentStepAction, exchangeOrnamentAction, exchangeOrnamentItemAction } from './actions';
import type { OrnSig } from './orn-sync';

const n = (v: number) => v.toLocaleString('ko-KR');

function OrnamentIcon({ size = 16 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={assetUrl('/sprites/christmas/ornament.png')}
      alt=""
      aria-hidden
      width={size}
      height={size}
      draggable={false}
      className="inline-block shrink-0 align-[-0.15em]"
      style={{ imageRendering: 'pixelated' }}
    />
  );
}

function ItemImg({ code, size }: { code: string; size: number }) {
  const src = spritePath(code);
  if (!src) return <span style={{ width: size, height: size }} className="flex-none rounded-md bg-zinc-800" aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={assetUrl(src)} alt="" aria-hidden width={size} height={size} draggable={false} className="flex-none" style={{ imageRendering: 'pixelated' }} />;
}

/** 초월 상태 한 줄 — 미보유 / T{n} · 진행 p/need. */
// 'T0 · 진행 0/1'은 처음 보는 사람에게 암호처럼 읽혀서(12-18 검수) 초월 단계와 다음 초월까지 남은 개수로 풀어 쓴다.
const tLabel = (it: Pick<OrnamentItemState, 'owned' | 'level' | 'progress'>) =>
  it.owned ? `초월 ${it.level} · 다음까지 ${it.level + 1 - it.progress}개` : '미보유';
/** 교환 가능 개수 — 초월 상한까지라 수백 개가 나올 수 있어, 많을 때는 숫자 대신 '여러 개'로. */
const allowedLabel = (allowed: number) => (allowed >= 100 ? '여러 개 교환 가능' : `교환 가능 ${n(allowed)}개`);

/**
 * 오너먼트 세그먼트 — 누적·사용 가능 한 카드 → 도달 보상(세로 트랙) → 교환(상자·다이아 별도 버튼 + 수량 팝업) → 장비 교환(6종, 2026-10-27).
 * 수령·교환은 낙관 갱신(즉시 반영, 실패 시 롤백 — ALREADY는 서버 값으로 맞춤).
 */
export function OrnamentPanel({ initial, ornSig, onOrnSpend }: { initial: OrnamentOverview; ornSig?: OrnSig | null; onOrnSpend?: (delta: number) => void }) {
  const [ov, setOv] = useState(initial);
  // 성탄 보드에서 오너먼트로 주사위를 사면 남은 수를 맞춘다 — 렌더 중 상태 조정 패턴(12-21 검수).
  const [ornSeen, setOrnSeen] = useState(ornSig?.seq ?? 0);
  if (ornSig && ornSig.seq !== ornSeen) {
    setOrnSeen(ornSig.seq);
    if (ornSig.from !== 'orn') setOv((o) => ({ ...o, spent: o.spent + ornSig.delta, available: o.available - ornSig.delta }));
  }
  const [pending, startTransition] = useTransition();
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [modal, setModal] = useState<OrnamentExchangeKind | null>(null);
  const [itemModal, setItemModal] = useState<string | null>(null);
  const { showError, showHeaderToast } = useResourceToast();
  const { optimisticAdjust } = useDiamondActions();
  // 교환 요청 순번 — 응답 전에 다른 교환을 또 누르면 앞선 응답의 절댓값(available·item)이 뒤 요청의 낙관분을 덮어쓴다(2026-10-27 리뷰).
  // 마지막 요청의 응답만 서버 값으로 맞추고, 앞선 응답은 성공/실패 판정만 쓴다.
  const reqSeq = useRef(0);

  const claimedSet = useMemo(() => new Set(ov.claimed), [ov.claimed]);
  const open = ov.phase === 'accrue' || ov.phase === 'claim';
  const closedText =
    ov.phase === 'before'
      ? '대회가 시작되면 강화에 성공할 때마다 오너먼트가 쌓여요.'
      : ov.phase === 'accrue'
        ? '강화에 성공하면 도달한 단계만큼 오너먼트가 쌓여요.'
        : ov.phase === 'claim'
          ? `오너먼트 적립은 ${CHRISTMAS_ACCRUE_END_LABEL}에 끝났어요. 받기와 교환은 ${CHRISTMAS_CLAIM_END_DAY}까지 할 수 있어요.`
          : ov.phase === 'ended'
            ? '오너먼트 교환 기간이 끝났어요.'
            : null;

  // 낙관 갱신(2026-09-22 사용자 요청) — 받음 표시·다이아·토스트를 먼저 반영하고 실패하면 되돌린다.
  // 서버가 '이미 받음'이라 하면 받음 표시는 맞지만 다이아는 이미 들어와 있으니 낙관 증가분만 되돌린다(2026-09-23 감사).
  const claim = (step: number) => {
    if (busyStep !== null || !open) return;
    const def = ORNAMENT_LADDER.find((l) => l.step === step);
    if (!def) return;
    setBusyStep(step);
    setOv((o) => ({ ...o, claimed: [...o.claimed, step].sort((a, b) => a - b), claimable: Math.max(0, o.claimable - 1) }));
    optimisticAdjust(BigInt(def.diamond));
    showHeaderToast({ title: `💎 ${n(def.diamond)} 획득!`, detail: def.title ? `보급 상자 ${n(def.boxes)}개 · 한정 칭호` : `보급 상자 ${n(def.boxes)}개` });
    const rollback = (message: string) => {
      setOv((o) => ({ ...o, claimed: o.claimed.filter((c) => c !== step), claimable: o.claimable + 1 }));
      optimisticAdjust(-BigInt(def.diamond));
      showError(message);
    };
    startTransition(async () => {
      try {
        const r = await claimOrnamentStepAction(step);
        if (r.status !== 'success' && r.code === 'ALREADY') optimisticAdjust(-BigInt(def.diamond));
        else if (r.status !== 'success') rollback(r.message);
      } catch {
        rollback('지금은 받을 수 없어요. 잠시 후 다시 시도해 주세요.');
      } finally {
        setBusyStep(null);
      }
    });
  };

  // 교환도 낙관 갱신 — 팝업을 바로 닫고 오너먼트·다이아를 먼저 움직인다. 실패하면 되돌리고 사유를 보여 준다.
  const exchange = (kind: OrnamentExchangeKind, count: number) => {
    const def = ORNAMENT_EXCHANGE[kind];
    const cost = def.ornament * count;
    const diamond = kind === 'diamond' ? ORNAMENT_EXCHANGE.diamond.diamond * count : 0;
    const boxes = kind === 'box' ? ORNAMENT_EXCHANGE.box.boxes * count : 0;
    setModal(null);
    setOv((o) => ({ ...o, spent: o.spent + cost, available: o.available - cost }));
    onOrnSpend?.(cost);
    if (diamond > 0) optimisticAdjust(BigInt(diamond));
    showHeaderToast({
      title: diamond > 0 ? `💎 ${n(diamond)} 교환!` : `📦 상자 ${n(boxes)}개 교환!`,
      detail: `오너먼트 ${n(cost)} 사용`,
    });
    const rollback = (message: string) => {
      setOv((o) => ({ ...o, spent: o.spent - cost, available: o.available + cost }));
      onOrnSpend?.(-cost);
      if (diamond > 0) optimisticAdjust(-BigInt(diamond));
      showError(message);
    };
    const mySeq = ++reqSeq.current;
    exchangeOrnamentAction(kind, count)
      .then((r) => {
        if (r.status !== 'success') rollback(r.message);
        else if (mySeq === reqSeq.current) setOv((o) => ({ ...o, available: r.available, spent: o.total + o.bonus - r.available }));
      })
      .catch(() => rollback('지금은 교환할 수 없어요. 잠시 후 다시 시도해 주세요.'));
  };

  // 장비 교환 — 낙관 갱신(2026-10-27 사용자 요청): 오너먼트 차감과 장비 상태(초월·진행도·교환 가능 개수)를 순수 규칙(simulateItemCopies)으로
  // 먼저 반영하고 토스트도 바로 띄운다. 서버 응답이 오면 그 값으로 맞추고, 실패하면 스냅샷으로 되돌린다(.catch 필수).
  const exchangeItem = (code: string, count: number) => {
    const it = ov.items.find((i) => i.code === code);
    if (!it) return;
    const cost = ORNAMENT_ITEM_EXCHANGE.ornament * count;
    const prevItem = it;
    const sim = simulateItemCopies(it.owned ? { level: it.level, progress: it.progress } : null, count);
    const next: OrnamentItemState = { ...it, owned: true, level: sim.level, progress: sim.progress, allowed: allowedItemCopies(ov.maxTranscend, { level: sim.level, progress: sim.progress }) };
    setItemModal(null);
    setOv((o) => ({ ...o, spent: o.spent + cost, available: o.available - cost, items: o.items.map((x) => (x.code === code ? next : x)) }));
    onOrnSpend?.(cost);
    if (sim.transcended > 0) showHeaderToast({ title: `${it.name} T${sim.level} 초월!`, detail: `초월 ${sim.transcended}단계 상승 · 오너먼트 ${n(cost)} 사용` });
    else if (sim.acquired) showHeaderToast({ title: `${it.name} 획득!`, detail: `오너먼트 ${n(cost)} 사용` });
    else showHeaderToast({ title: `${it.name} ${n(count)}개 교환!`, detail: `초월 진행 ${sim.progress}/${sim.level + 1} · 오너먼트 ${n(cost)} 사용` });
    const rollback = (message: string) => {
      // 이 장비 한 행만 되돌린다 — 그 사이 다른 장비를 교환했으면 그쪽 낙관분은 남긴다.
      setOv((o) => ({ ...o, spent: o.spent - cost, available: o.available + cost, items: o.items.map((x) => (x.code === code ? prevItem : x)) }));
      onOrnSpend?.(-cost);
      showError(message);
    };
    const mySeq = ++reqSeq.current;
    exchangeOrnamentItemAction(code, count)
      .then((r) => {
        if (r.status !== 'success') {
          rollback(r.message);
          return;
        }
        if (mySeq !== reqSeq.current) return; // 더 나중 요청이 있으면 그 응답이 맞춘다.
        // 서버 값으로 정합(동시 개봉 등으로 미리보기와 다를 수 있다).
        setOv((o) => ({
          ...o,
          available: r.available,
          spent: o.total + o.bonus - r.available,
          maxTranscend: r.maxTranscend,
          items: o.items.map((x) => (x.code === code ? r.item : x)),
        }));
      })
      .catch(() => rollback('지금은 교환할 수 없어요. 잠시 후 다시 시도해 주세요.'));
  };

  return (
    <div className="mt-3">
      {/* 누적 · 사용 가능 — 큰 오너먼트 아이콘 + 글로우 숫자 + 다음 단계 진행 바(2026-10-27 UI 시안 4). */}
      <div className="relative overflow-hidden rounded-xl border border-[#d9b45a]/40 bg-gradient-to-br from-[#3a1114] via-[#131c2e] to-[#0f2219] px-3 py-3">
        <div aria-hidden className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-red-500/15 blur-2xl" />
        <div className="relative flex items-center gap-3">
          <span className="drop-shadow-[0_0_10px_rgba(239,68,68,0.45)]">
            <OrnamentIcon size={48} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] text-zinc-400">누적 오너먼트</div>
            <b className="block font-mono text-[26px] leading-none tabular-nums text-[#f3d98b]" style={{ textShadow: '0 0 14px rgba(233,196,106,0.45)' }}>
              {n(ov.total)}
            </b>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] text-zinc-400">사용 가능</div>
            <b className="font-mono text-[18px] tabular-nums text-emerald-300">{n(ov.available)}</b>
          </div>
        </div>
        {(() => {
          const nxt = nextOrnamentStep(ov.total);
          const prevAt = nxt ? (ORNAMENT_LADDER.filter((l) => l.at < nxt.at).at(-1)?.at ?? 0) : ORNAMENT_LADDER[ORNAMENT_LADDER.length - 1]!.at;
          const pct = nxt ? Math.max(0, Math.min(100, ((ov.total - prevAt) / (nxt.at - prevAt)) * 100)) : 100;
          return (
            <div className="relative mt-3">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>{nxt ? `다음 단계 ${n(nxt.at)}까지` : '모든 단계 도달'}</span>
                <span className="font-mono tabular-nums text-[#f3d98b]">{nxt ? `${n(nxt.remain)}개 남음` : `${n(prevAt)} 달성`}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-label="다음 단계 진행" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                <div className="h-full rounded-full bg-gradient-to-r from-[#c0392b] via-[#e2b65a] to-[#f6e3a1] shadow-[0_0_8px_rgba(233,196,106,0.55)] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })()}
      </div>
      {closedText ? <p className="mt-2 text-[11px] text-zinc-500">{closedText}</p> : null}

      {/* 도달 보상 */}
      <p className="mb-1.5 mt-4 text-[12.5px] font-bold">
        도달 보상
      </p>
      {/* "오너먼트 길" — 빨강→금→초록 트랙, 노드는 트리 그림(받음=초록 링, 받기=금색 링·글로우, 미도달=흐림). */}
      <ol className="relative ml-3 flex flex-col gap-1.5 border-l-[3px] pl-[18px]" style={{ borderImage: 'linear-gradient(to bottom, #c0392b, #e2b65a 50%, #1e7a46) 1' }}>
        {ORNAMENT_LADDER.map((l) => {
          const done = claimedSet.has(l.step);
          const ready = !done && ov.total >= l.at && open;
          // 세 상태를 행 전체로 구분(2026-09-23): 받기=금색 테두리·배경, 받음=흐리게+체크, 미도달=기본.
          // 높이 고정(h-10) + 오른쪽 칸 고정 폭 — 받기→받음으로 바뀔 때 레이아웃이 밀리지 않게.
          const rowCls = ready
            ? 'border-[#d9b45a]/60 bg-[#d9b45a]/10'
            : done
              ? 'border-transparent opacity-55'
              : 'border-transparent';
          return (
            <li key={l.step} className={`relative -ml-2 grid h-10 grid-cols-[auto_1fr_auto] items-center gap-x-2.5 rounded-lg border pl-2 pr-1.5 ${rowCls}`}>
              <span
                aria-hidden
                className={`absolute top-1/2 -translate-y-1/2 overflow-hidden rounded-full ${
                  done ? 'ring-2 ring-emerald-400/70' : ready ? 'ring-2 ring-[#e2b65a] shadow-[0_0_10px_rgba(233,196,106,0.6)]' : 'opacity-35 grayscale'
                }`}
                style={{ left: l.title ? -26 : -23, width: l.title ? 26 : 20, height: l.title ? 26 : 20 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={assetUrl('/sprites/christmas/tree-node.png')} alt="" draggable={false} className="h-full w-full object-cover" style={{ imageRendering: 'pixelated' }} />
              </span>
              <span className={`font-mono text-[13px] tabular-nums ${ready ? 'font-bold text-[#f3d98b]' : ''}`}>{n(l.at)}</span>
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-400">
                <span className="truncate">
                  💎{n(l.diamond)} · 📦{l.boxes}
                </span>
                {/* 6만·15만 단계는 한정 칭호도 함께(산타클로스·SNOWMAN) — 순위 보상표처럼 실제 칭호로 미리보기(2026-10-27). */}
                {l.title ? (
                  <span className="shrink-0 text-[11px]">
                    <TitleTag code={l.title} />
                  </span>
                ) : null}
              </span>
              <span className="flex w-[68px] justify-end text-[10.5px]">
                {done ? (
                  <span className="rounded-md border border-emerald-700/60 px-2 py-1 font-bold text-emerald-300">✓ 받음</span>
                ) : ready ? (
                  <button
                    type="button"
                    disabled={busyStep !== null || pending}
                    onClick={() => claim(l.step)}
                    aria-label={`${n(l.at)} 도달 보상 받기`}
                    className={`rounded-md ${XMAS.claimBtn} px-3 py-1 text-[11px] font-extrabold transition active:scale-[0.97] disabled:opacity-60`}
                  >
                    받기
                  </button>
                ) : (
                  <span className="text-zinc-500">{ov.total >= l.at ? '기간 종료' : `${n(l.at - ov.total)} 남음`}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {/* 교환 */}
      <p className="mb-1.5 mt-4 text-[12.5px] font-bold">
        교환
      </p>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { kind: 'box' as const, title: `📦 상자 ${ORNAMENT_EXCHANGE.box.boxes}개`, label: `보급 상자 ${ORNAMENT_EXCHANGE.box.boxes}개 교환`, sub: `오너먼트 ${n(ORNAMENT_EXCHANGE.box.ornament)}` },
            { kind: 'diamond' as const, title: `💎 ${ORNAMENT_EXCHANGE.diamond.diamond}`, label: `다이아 ${ORNAMENT_EXCHANGE.diamond.diamond} 교환`, sub: `오너먼트 ${n(ORNAMENT_EXCHANGE.diamond.ornament)}` },
          ] as const
        ).map((x) => {
          const need = ORNAMENT_EXCHANGE[x.kind].ornament - ov.available;
          // 버튼이 왜 눌리지 않는지 그 자리에서 알린다(2026-09-23 UX 점검): 부족분 또는 기간 종료.
          const sub = !open ? `${x.sub} · 기간 종료` : need > 0 ? (ov.phase === 'claim' ? `오너먼트 ${n(need)}개 모자라요` : `오너먼트 ${n(need)}개 모자라요`) : x.sub;
          return (
            <div key={x.kind} className="flex flex-col gap-1.5 rounded-xl border border-sky-200/15 bg-[#131c2e] px-3 py-2.5">
              <b className="text-[13px]">{x.title}</b>
              <span className={`flex min-h-[30px] items-start gap-1 break-keep text-[10.5px] leading-snug [overflow-wrap:anywhere] ${open && need > 0 ? XMAS.goldSoft : 'text-zinc-500'}`}>
                {need > 0 || !open ? null : <OrnamentIcon size={12} />}
                <span>{sub}</span>
              </span>
              <button
                type="button"
                disabled={!open || ov.available < ORNAMENT_EXCHANGE[x.kind].ornament}
                onClick={() => setModal(x.kind)}
                aria-label={x.label}
                className={`mt-auto rounded-md ${XMAS.actBtn} py-1.5 text-[11px] font-extrabold transition active:scale-[0.97] disabled:bg-zinc-700 disabled:text-zinc-400`}
              >
                교환
              </button>
            </div>
          );
        })}
      </div>

      {/* 장비 교환(2026-10-27) — 6종 각 1개 = 오너먼트 100. 교환 뒤 초월 단계가 내 최고 초월을 넘지 못한다(allowedItemCopies).
          뒤에 오너먼트 바구니 그림을 흐리게 깔고(UI 시안 3), 세트별 두 묶음으로(시안 7). */}
      <div className="relative -mx-4 mt-4 overflow-hidden px-4 pb-2 pt-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetUrl('/sprites/christmas/banner-ornament.png')} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.14]" style={{ imageRendering: 'pixelated' }} />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b1220] via-transparent to-[#0b1220]" />
        <div className="relative">
      <p className="mb-0.5 text-[12.5px] font-bold">크리스마스 장비 교환</p>
      <p className="mb-1.5 text-[10.5px] text-zinc-500">
        {ov.maxTranscend > 0 ? <>내 최고 초월 <b className="text-zinc-300">T{ov.maxTranscend}</b>까지 올릴 수 있어요</> : <>없는 장비를 1개씩 받을 수 있어요(다른 장비 초월이 오르면 더 받을 수 있어요)</>}
      </p>
      {(
        [
          { key: 's1', label: '(임시) 세트 1', dot: 'bg-red-400', text: 'text-red-300', ring: 'border-red-500/25' },
          { key: 's2', label: '(임시) 세트 2', dot: 'bg-emerald-400', text: 'text-emerald-300', ring: 'border-emerald-500/25' },
        ] as const
      ).map((g) => (
        <div key={g.key}>
          <p className={`mb-1 mt-2 flex items-center gap-1.5 text-[10.5px] font-bold ${g.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${g.dot}`} />
            {g.label}
          </p>
          <ul className={`flex flex-col gap-1.5 rounded-xl border p-1.5 ${g.ring}`}>
        {ov.items.filter((it) => it.code.startsWith(`christmas_${g.key}_`)).map((it) => {
          const canPay = ov.available >= ORNAMENT_ITEM_EXCHANGE.ornament;
          const why = !open ? (ov.phase === 'before' ? '시작 전' : '기간 종료') : it.allowed === 0 ? '내 최고 초월 단계예요. 다른 장비 초월이 오르면 더 받을 수 있어요' : !canPay ? (ov.phase === 'claim' ? `오너먼트 ${n(ORNAMENT_ITEM_EXCHANGE.ornament - ov.available)}개 모자라요` : `오너먼트 ${n(ORNAMENT_ITEM_EXCHANGE.ornament - ov.available)}개 더 모으면 교환할 수 있어요`) : null;
          return (
            <li key={it.code} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 rounded-xl border border-sky-200/15 bg-[#131c2e]/90 px-2.5 py-2">
              <ItemImg code={it.code} size={36} />
              <div className="min-w-0">
                {/* 이름 오른쪽에 보유 상태(미보유 / T13 · 진행 7/14), 아래 줄에 가격 · 교환 가능 개수(2026-10-27 사용자 요청 배치). */}
                <div className="flex items-baseline justify-between gap-2">
                  <b className="truncate text-[12.5px]">{it.name}</b>
                  <span className="shrink-0 text-[10.5px] tabular-nums text-zinc-400">{tLabel(it)}</span>
                </div>
                {why ? (
                  <span className={`block break-keep text-[10.5px] leading-snug [overflow-wrap:anywhere] ${open && it.allowed > 0 ? XMAS.goldSoft : 'text-zinc-500'}`}>{why}</span>
                ) : (
                  <span className="flex items-center gap-1 whitespace-nowrap text-[10.5px] text-zinc-500">
                    <OrnamentIcon size={12} /> {n(ORNAMENT_ITEM_EXCHANGE.ornament)} · {allowedLabel(it.allowed)}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={!open || it.allowed === 0 || !canPay}
                onClick={() => setItemModal(it.code)}
                aria-label={`${it.name} 교환`}
                className={`rounded-md ${XMAS.actBtn} px-3 py-1.5 text-[11px] font-extrabold transition active:scale-[0.97] disabled:bg-zinc-700 disabled:text-zinc-400`}
              >
                교환
              </button>
            </li>
          );
        })}
          </ul>
        </div>
      ))}
        </div>
      </div>
      {/* 종료 뒤엔 위 '기간이 끝났어요' 안내와 겹쳐 숨긴다(2026-10-27 최종 검수). */}
      {ov.phase !== 'ended' ? <p className="mt-3 text-[11px] text-zinc-500">대회가 끝난 뒤 {CHRISTMAS_CLAIM_END_DAY}까지 교환할 수 있어요. 그 뒤 남은 오너먼트는 사라져요.</p> : null}

      {modal ? (
        <ExchangeModal kind={modal} available={ov.available} onClose={() => setModal(null)} onSubmit={(count) => exchange(modal, count)} />
      ) : null}
      {itemModal ? (
        <ItemExchangeModal
          item={ov.items.find((i) => i.code === itemModal)!}
          maxTranscend={ov.maxTranscend}
          available={ov.available}
          onClose={() => setItemModal(null)}
          onSubmit={(count) => exchangeItem(itemModal, count)}
        />
      ) : null}
    </div>
  );
}

/** 수량 팝업(공통 팝업) — 상품 하나씩. 개수를 조절하면 받는 것·필요한 오너먼트·교환 뒤 사용 가능이 바뀐다. */
function ExchangeModal({
  kind,
  available,
  onClose,
  onSubmit,
}: {
  kind: OrnamentExchangeKind;
  available: number;
  onClose: () => void;
  onSubmit: (count: number) => void;
}) {
  const def = ORNAMENT_EXCHANGE[kind];
  const max = Math.max(1, Math.min(ORNAMENT_EXCHANGE_MAX_PER_ACTION, Math.floor(available / def.ornament)));
  const [count, setCount] = useState(1);
  const cost = def.ornament * count;
  const get = kind === 'diamond' ? `💎 ${n(ORNAMENT_EXCHANGE.diamond.diamond * count)}` : `📦 ${n(ORNAMENT_EXCHANGE.box.boxes * count)}`;
  const submit = () => {
    if (cost > available) return;
    onSubmit(count);
  };
  const step = (d: number) => setCount((c) => Math.min(max, Math.max(1, c + d)));
  const stepBtn = 'grid h-8 w-8 place-items-center rounded-lg bg-zinc-800 text-[16px] font-extrabold text-zinc-100 disabled:opacity-40';
  const edgeBtn = 'h-8 rounded-lg bg-zinc-800 px-2.5 text-[11px] font-bold text-zinc-300 active:opacity-80 disabled:opacity-40';
  return (
    <ModalShell onClose={onClose} onSubmit={submit} label="오너먼트 교환">
      <ModalLayout
        bodyClass={XMAS.modalBody}
        title={kind === 'diamond' ? `💎 ${n(ORNAMENT_EXCHANGE.diamond.diamond)} 교환` : `📦 상자 ${ORNAMENT_EXCHANGE.box.boxes}개 교환`}
        footer={
          <>
            <ModalButton tone="neutral" onClick={onClose}>
              취소
            </ModalButton>
            <ModalButton tone="xmas" onClick={submit} disabled={cost > available}>
              {`${n(cost)} 오너먼트로 교환`}
            </ModalButton>
          </>
        }
      >
        {/* 최소 · − 수량 + · 최대 — 좌우 대칭 한 줄(2026-09-23). */}
        <div className="flex items-center justify-center gap-3 pb-0.5 pt-1.5">
          <button type="button" onClick={() => setCount(1)} disabled={count <= 1} className={edgeBtn}>
            최소
          </button>
          <button type="button" aria-label="하나 줄이기" onClick={() => step(-1)} disabled={count <= 1} className={stepBtn}>
            −
          </button>
          <b className="min-w-[28px] text-center font-mono text-[22px] tabular-nums text-[#f3d98b]">{count}</b>
          <button type="button" aria-label="하나 늘리기" onClick={() => step(1)} disabled={count >= max} className={stepBtn}>
            +
          </button>
          <button type="button" onClick={() => setCount(max)} disabled={count >= max} className={edgeBtn}>
            최대
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[12px]">
          <dt className="text-zinc-400">받는 것</dt>
          <dd className="text-right font-bold">{get}</dd>
          <dt className="text-zinc-400">필요한 오너먼트</dt>
          <dd className="text-right font-mono tabular-nums">{n(cost)}</dd>
          <dt className="text-zinc-400">교환 뒤 사용 가능</dt>
          <dd className={`text-right font-mono tabular-nums ${available - cost < 0 ? 'text-red-400' : ''}`}>{n(available - cost)}</dd>
        </dl>
      </ModalLayout>
    </ModalShell>
  );
}

/** 장비 교환 수량 팝업 — 상한 = min(교환 가능 개수, 오너먼트로 살 수 있는 개수, 안전핀 10,000). 숫자를 직접 입력할 수 있고, 교환 뒤 초월 상태를 미리 보여 준다. */
function ItemExchangeModal({
  item,
  maxTranscend,
  available,
  onClose,
  onSubmit,
}: {
  item: OrnamentItemState;
  maxTranscend: number;
  available: number;
  onClose: () => void;
  onSubmit: (count: number) => void;
}) {
  const price = ORNAMENT_ITEM_EXCHANGE.ornament;
  // 상한까지 한 번에(2026-10-27 사용자 요청) — 교환 가능 개수와 오너먼트로 살 수 있는 개수 중 작은 값. 숫자 입력도 받는다.
  const max = Math.max(1, Math.min(ORNAMENT_ITEM_EXCHANGE.maxPerAction, item.allowed, Math.floor(available / price)));
  // 입력 칸(typed)이 정본이고 count는 거기서 파생 — 보이는 값과 제출 값이 어긋나지 않게(2026-10-27 리뷰). 빈 값·0이면 제출 불가.
  const [typed, setTyped] = useState('1');
  const parsed = typed === '' ? 0 : Math.min(max, Math.max(0, Math.floor(Number(typed))));
  const count = Math.max(1, parsed);
  const valid = parsed >= 1;
  const setBoth = (c: number) => setTyped(String(Math.min(max, Math.max(1, Math.floor(c)))));
  const cost = price * count;
  const after = simulateItemCopies(item.owned ? { level: item.level, progress: item.progress } : null, count);
  const submit = () => {
    if (!valid || cost > available || count > item.allowed) return;
    onSubmit(count);
  };
  const step = (d: number) => setBoth(count + d);
  const stepBtn = 'grid h-8 w-8 place-items-center rounded-lg bg-zinc-800 text-[16px] font-extrabold text-zinc-100 disabled:opacity-40';
  const edgeBtn = 'h-8 rounded-lg bg-zinc-800 px-2.5 text-[11px] font-bold text-zinc-300 active:opacity-80 disabled:opacity-40';
  return (
    <ModalShell onClose={onClose} onSubmit={submit} label="장비 교환">
      <ModalLayout
        bodyClass={XMAS.modalBody}
        title={`${item.name} 교환`}
        subtitle={maxTranscend > 0 ? `1개에 오너먼트 ${n(price)} · 내 최고 초월 T${maxTranscend}까지 교환할 수 있어요` : `1개에 오너먼트 ${n(price)} · 없는 장비를 1개 받을 수 있어요`}
        footer={
          <>
            <ModalButton tone="neutral" onClick={onClose}>
              취소
            </ModalButton>
            <ModalButton tone="xmas" onClick={submit} disabled={!valid || cost > available || count > item.allowed}>
              {valid ? `${n(cost)} 오너먼트로 교환` : '개수를 입력해 주세요'}
            </ModalButton>
          </>
        }
      >
        <div className="flex items-center gap-2.5 pt-1">
          <ItemImg code={item.code} size={44} />
          <div className="min-w-0 text-[11.5px] text-zinc-400">
            <div>지금 {tLabel(item)}</div>
            <div>교환 뒤 <b className="text-[#f3d98b]">{tLabel({ owned: true, level: after.level, progress: after.progress })}</b>{after.transcended > 0 ? ` (초월 +${after.transcended})` : after.acquired ? ' (획득)' : ''}</div>
          </div>
        </div>
        <div className="flex items-center justify-center gap-3 pb-0.5 pt-2.5">
          <button type="button" onClick={() => setBoth(1)} disabled={count <= 1} className={edgeBtn}>
            최소
          </button>
          <button type="button" aria-label="하나 줄이기" onClick={() => step(-1)} disabled={count <= 1} className={stepBtn}>
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="교환 개수"
            value={typed}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^0-9]/g, '');
              // 상한을 넘기면 그 자리에서 상한으로, 선행 0은 정리. 빈 값은 잠시 허용(제출 불가).
              setTyped(raw === '' ? '' : String(Math.min(max, Number(raw))));
            }}
            onBlur={() => { if (!valid) setTyped('1'); }}
            className="h-9 w-[72px] rounded-lg border border-zinc-700 bg-zinc-950 text-center font-mono text-[20px] font-extrabold tabular-nums text-[#f3d98b] outline-none focus:border-[#d9b45a]"
          />
          <button type="button" aria-label="하나 늘리기" onClick={() => step(1)} disabled={count >= max} className={stepBtn}>
            +
          </button>
          <button type="button" onClick={() => setBoth(max)} disabled={count >= max} className={edgeBtn}>
            최대
          </button>
        </div>
        <p className="mt-1 text-center text-[10.5px] text-zinc-500">한 번에 {n(max)}개까지</p>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[12px]">
          <dt className="text-zinc-400">받는 것</dt>
          <dd className="text-right font-bold">{item.name} ×{n(count)}</dd>
          <dt className="text-zinc-400">필요한 오너먼트</dt>
          <dd className="text-right font-mono tabular-nums">{n(cost)}</dd>
          <dt className="text-zinc-400">교환 뒤 사용 가능</dt>
          <dd className={`text-right font-mono tabular-nums ${available - cost < 0 ? 'text-red-400' : ''}`}>{n(available - cost)}</dd>
          <dt className="text-zinc-400">이 장비 교환 가능</dt>
          <dd className="text-right font-mono tabular-nums">{n(item.allowed)}개</dd>
        </dl>
      </ModalLayout>
    </ModalShell>
  );
}
