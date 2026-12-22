'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { penFont } from './letter-font';

import { useDiamondActions, useDiamondValue } from '@/components/DiamondContext';
import { useDiamondGate } from '@/components/DiamondGate';
import { ModalShell } from '@/components/ModalShell';
import { TitleTag } from '@/components/TitleTag';
import { ModalButton, ModalLayout } from '@/components/ModalLayout';
import { XMAS } from './xmas-theme';
import { useResourceToast } from '@/components/ResourceToast';
import { assetUrl } from '@/lib/asset-versions';
import { serverNow } from '@/lib/client/server-clock';
import { MILEAGE_PER_MELEE_POINT } from '@/lib/game/balance';
import type { BoardOverview, BoardRollResult, BoardRollRow } from '@/lib/game/christmas/board';
import {
  BOARD_BUY_GEM_PRICES,
  BOARD_BUY_POINT_PRICES,
  BOARD_CARDS,
  BOARD_GIFTS,
  BOARD_MILESTONES,
  BOARD_MULTI,
  BOARD_SIZE,
  BOARD_SOCK,
  BOARD_SOCK_STEP,
  BOARD_TILES,
  boardGemPrice,
  boardLapGem,
  boardLayout,
  boardPointPrice,
  nextBoardMilestone,
  type BoardCard,
} from '@/lib/game/christmas/board-config';
import type { BoardTile } from '@/lib/game/christmas/board-config';
import type { BoardEvent } from '@/lib/game/christmas/board-engine';

import { boardOverviewAction, buyBoardDiceAction, claimBoardDiceAction, rollBoardAction } from './actions';
import s from './board.module.css';
import type { OrnSig } from './orn-sync';
import { BOARD_IMG, cardLabel, LETTER_LINE, describeRoll, n, tileIcon, tileInfo, tileTag, type LogPart } from './board-view';

/**
 * 성탄 보드 탭(12-17 시안 H2 + G 확정). 결과는 서버가 한 번에 정하고(rollBoardAction), 이 화면은 이벤트 목록을 순서대로 재생만 한다.
 * 한 번 굴리기는 주사위·이동·보상 카드·날아가기를 다 보여 주고, 5·10번은 빠르게 이동만 보여 준 뒤 요약 팝업을 띄운다.
 */

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 칸 번호 → 7×7 격자 [행, 열]. 0번(출발)은 오른쪽 아래, 시계 방향. */
function cell(i: number): [number, number] {
  if (i <= 6) return [7, 7 - i];
  if (i <= 12) return [7 - (i - 6), 1];
  if (i <= 18) return [1, 1 + (i - 12)];
  return [1 + (i - 18), 7];
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };

type LogRow = { no: number; die: number; parts: LogPart[] };
type GiftItem = { kind: 'gem' | 'box' | 'dice'; amount: number };
type GiftView = {
  phase: 'pick' | 'shake' | 'mine' | 'all';
  chosen: number;
  items: GiftItem[];
  x2: boolean;
  pick: ((i: number) => void) | null;
  close: (() => void) | null;
};
/** 고르지 않은 두 상자에 보여 줄 남은 선물의 순서 — 결과와 무관한 보여 주기용이라 화면에서 섞는다. */
const shuffled = <T,>(a: readonly T[]): T[] => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
};
const GIFT_W = [37, 38, 39]; // 상자 그림 너비(px, 원본) — 화면에선 1.75배

type Reward = { kind: '' | 'tax' | 'card'; img?: string; emoji?: string; big: string; label: string };
type Popup = 'tot' | 'get' | 'log' | 'guide' | 'mile' | null;

const toRow = (r: BoardRollRow): LogRow => ({ no: r.no, die: r.die, parts: describeRoll(r.events) });

const KC: Record<LogPart['k'], string> = {
  lap: 'font-bold text-[#9a5b00]',
  tax: 'text-[#1f6b34]',
  card: 'text-[#a3281c]',
  move: 'text-[#2a5d8f]',
  reward: 'text-[#3b2412]',
  none: 'text-[#8a6a45]',
};

function Img({ k, className = '' }: { k: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={assetUrl(BOARD_IMG(k))} alt="" aria-hidden draggable={false} className={`${s.px} ${className}`} />;
}

function LogLine({ r, wrap = false }: { r: LogRow; wrap?: boolean }) {
  return (
    <div className={`flex ${wrap ? 'items-start py-1 leading-5' : 'h-7 items-center'} gap-2 border-b border-[#3b2412]/10 text-[12px] last:border-0`}>
      <span className="w-8 flex-none text-[10.5px] tabular-nums text-[#8a6a45]">{r.no}회</span>
      <span className="inline-flex h-5 w-5 flex-none items-center justify-center rounded bg-[#b3261e] text-[11px] font-black text-white">{r.die}</span>
      <span className={`min-w-0 flex-1 ${wrap ? 'break-keep [overflow-wrap:anywhere]' : 'truncate'}`}>
        {/* 굴린 직후 결과가 도착하기 전 — 빈 줄 대신 이동 중으로 보여 준다(12-18 검수). */}
        {r.parts.length === 0 && <span className="text-[#8a6a45]">이동 중…</span>}
        {r.parts.map((p, i) => (
          <span key={i}>
            {i > 0 && <span className="text-[#8a6a45]"> · </span>}
            <span className={KC[p.k]}>{p.t}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

export function BoardPanel({
  initial,
  onDiceChange,
  ornSig,
  onOrnSpend,
  over = false,
}: {
  initial: BoardOverview;
  /** 화면을 연 채 적립 마감(12/31 23:59)이 지났는지 — 서버 국면은 처음 받은 값이라 클라 시계로 막는다(12-21 검수). */
  over?: boolean;
  onDiceChange?: (dice: number, claimable: number) => void;
  /** 오너먼트 탭에서 쓴 오너먼트 신호 — 보드의 '오너먼트로 사기' 남은 수를 맞춘다(12-21 검수). */
  ornSig?: OrnSig | null;
  onOrnSpend?: (delta: number) => void;
}) {
  const { showError, showHeaderToast } = useResourceToast();
  const { optimisticAdjust, holdCredit, releaseCredit } = useDiamondActions();
  const gemGate = useDiamondGate();

  const [ov, setOv] = useState(initial);
  // 다른 탭(오너먼트 교환)에서 쓴 오너먼트를 반영 — 렌더 중 상태 조정 패턴(이펙트 없이).
  const [ornSeen, setOrnSeen] = useState(ornSig?.seq ?? 0);
  if (ornSig && ornSig.seq !== ornSeen) {
    setOrnSeen(ornSig.seq);
    if (ornSig.from !== 'board') setOv((o) => ({ ...o, buy: { ...o.buy, ornAvailable: o.buy.ornAvailable - ornSig.delta } }));
  }
  const [pos, setPos] = useState(initial.state.pos);
  const [lap, setLap] = useState(initial.state.lap);
  // 바퀴마다 칸 섞기(12-21) — 서버 엔진과 같은 (seed, lap)으로 배치를 계산한다.
  const layout = boardLayout(lap, ov.seed);
  const [openLap] = useState(initial.state.lap); // 화면을 연 바퀴 — 이때는 섞이는 동작 없이 그린다.
  const [sock, setSock] = useState(initial.state.sock);
  const [dice, setDice] = useState(initial.dice);
  const [rows, setRows] = useState<LogRow[]>(() => initial.recent.map(toRow));
  const [busy, setBusy] = useState(false);
  const [mult, setMult] = useState(1);
  const [popup, setPopup] = useState<Popup>(null);
  const [guideKind, setGuideKind] = useState<BoardTile['kind'] | null>(null);
  const [summary, setSummary] = useState<{ times: number; r: BoardRollResult } | null>(null);
  const [dim, setDim] = useState(false);
  const [dieShow, setDieShow] = useState(false);
  const [dieToss, setDieToss] = useState(0);
  const [cubeT, setCubeT] = useState({ t: 'rotateX(0deg) rotateY(0deg)', d: '.9s' });
  const [big, setBig] = useState<{ v: number; k: number } | null>(null);
  const [reward, setReward] = useState<Reward | null>(null);
  // 선물 고르기(12-21 개편) — pick(고르기)→shake(흔들림)→mine(고른 상자 열림)→all(나머지 둘도 열림). close가 생기면 화면 어디든 눌러 닫는다.
  const [gift, setGift] = useState<GiftView | null>(null);
  // 산타의 편지 — sealed(두루마리)→open(편지지)→out(말려 닫힘). next는 지금 단계에서 누를 때 부를 함수(없으면 누름 무시).
  const [letter, setLetter] = useState<{ card: BoardCard; phase: 'sealed' | 'open' | 'out'; next: (() => void) | null } | null>(null);
  // 길드 없이 세금 칸 도착 — 안내 팝업을 닫을 때까지 재생을 멈춘다(12-18).
  const [noGuild, setNoGuild] = useState<(() => void) | null>(null);
  const [hidePawn, setHidePawn] = useState(false);
  const [bumpKey, setBumpKey] = useState(0);
  const [pawnBox, setPawnBox] = useState<{ left: number; top: number; size: number; flip: boolean } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const totRef = useRef<HTMLButtonElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const spin = useRef({ x: 0, y: 0 });
  const posRef = useRef(initial.state.pos);
  const pawnRef = useRef<HTMLDivElement>(null);
  const dirRef = useRef(-1);
  const alive = useRef(true);
  const pendingGem = useRef(0);
  /** 굴리기·받기·사기를 할 때마다 올린다 — 다시 맞추기 응답이 그 뒤 상태를 덮지 않게. */
  const opSeq = useRef(0);
  const releaseCreditRef = useRef(releaseCredit);
  useEffect(() => {
    releaseCreditRef.current = releaseCredit;
  }, [releaseCredit]);
  const reduced = useRef(false);

  useEffect(() => {
    alive.current = true;
    reduced.current = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => {
      alive.current = false;
      // 재생 도중 화면을 떠나면 헤더 💎에 못 더한 보상을 여기서 더한다(12-21 검수).
      if (pendingGem.current > 0) releaseCreditRef.current(BigInt(pendingGem.current));
      pendingGem.current = 0;
    };
  }, []);

  const live = ov.phase === 'accrue' && !over;
  const claimable = ov.tasks.filter((t) => t.done && !t.claimed).length;
  useEffect(() => {
    onDiceChange?.(dice, live ? claimable : 0);
  }, [dice, claimable, live, onDiceChange]);

  // 말 위치 — 칸 요소의 실제 위치에서 계산(화면 폭이 바뀌어도 맞게).
  const place = useCallback(() => {
    const el = tileRefs.current[pos];
    if (!el) return;
    // 숨은 탭에선 칸 크기가 0이라 말이 모서리에 놓였다가 탭이 보일 때 제자리로 미끄러져 갔다(12-21 검수).
    // 숨은 동안엔 말을 빼 두고, 보이는 순간 새로 그려 이동 연출 없이 바로 제자리에 놓는다.
    if (el.offsetWidth === 0) {
      setPawnBox(null);
      return;
    }
    if (pos > 0 && pos < 6) dirRef.current = -1;
    else if (pos > 12 && pos < 18) dirRef.current = 1;
    const size = Math.round(el.offsetWidth * 1.12);
    setPawnBox({ left: el.offsetLeft + el.offsetWidth / 2 - size / 2, top: el.offsetTop + el.offsetHeight / 2 - size * 0.74, size, flip: dirRef.current < 0 });
  }, [pos]);
  useLayoutEffect(() => {
    place();
  }, [place]);
  // 탭은 hidden으로 붙어 있어 숨긴 채 처음 그려지면 칸 크기가 0이다 — 보드 크기가 바뀔 때(탭이 보일 때 포함)
  // 말 위치와 기록 스크롤을 다시 맞춘다(12-21 검수: 순위 탭으로 들어오면 말이 안 보이던 문제).
  useEffect(() => {
    const el = boardRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      place();
      if (logRef.current) logRef.current.scrollTop = 1e5;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [place]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = 1e5;
  }, [rows]);

  // ─── 연출 ───────────────────────────────────────────
  const throwDie = async (v: number, fast: boolean) => {
    setDim(true);
    setDieShow(true);
    setDieToss((k) => k + 1);
    spin.current.x += 720 + 360 * (v % 2);
    spin.current.y += 720;
    const [fx, fy] = FACE[v]!;
    setCubeT({ t: `rotateX(${spin.current.x - (spin.current.x % 360) + fx}deg) rotateY(${spin.current.y - (spin.current.y % 360) + fy}deg)`, d: fast ? '.35s' : '.9s' });
    await sleep(fast ? 380 : 950);
    if (!fast) setBig({ v, k: Date.now() });
    await sleep(fast ? 80 : 420);
    setDieShow(false);
    setDim(false);
  };

  const showReward = async (rw: Reward) => {
    setDim(true);
    setReward(rw);
    await sleep(780);
    setReward(null);
    setDim(false);
    await sleep(160);
  };

  /** 편지 칸 — 눌러 펼치고, 다 읽은 뒤 다시 눌러 닫을 때까지 재생을 멈춘다(12-21). */
  const openLetter = async (card: BoardCard) => {
    setDim(true);
    await new Promise<void>((res) => setLetter({ card, phase: 'sealed', next: res }));
    if (!alive.current) return;
    setLetter({ card, phase: 'open', next: null });
    await sleep(reduced.current ? 300 : 650); // 펼쳐지는 동안(움직임 없어도 잠깐)의 누름은 닫기로 치지 않는다
    if (!alive.current) return;
    await new Promise<void>((res) => setLetter({ card, phase: 'open', next: res }));
    if (!alive.current) return;
    setLetter({ card, phase: 'out', next: null });
    await sleep(reduced.current ? 0 : 280);
    setLetter(null);
    setDim(false);
    await sleep(160);
  };

  const fly = async (rw: { img?: string; emoji?: string }) => {
    const root = rootRef.current;
    const c = centerRef.current;
    const to = totRef.current;
    if (!root || !c || !to) return;
    const ph = root.getBoundingClientRect();
    const cb = c.getBoundingClientRect();
    const tb = to.getBoundingClientRect();
    const ps: Promise<unknown>[] = [];
    for (let i = 0; i < 5; i++) {
      const f = document.createElement('div');
      f.className = s.flyer!;
      if (rw.img) {
        const im = document.createElement('img');
        im.src = assetUrl(BOARD_IMG(rw.img));
        im.className = s.px!;
        im.alt = '';
        f.appendChild(im);
      } else {
        f.textContent = rw.emoji ?? '';
        f.style.fontSize = '20px';
      }
      root.appendChild(f);
      const x0 = cb.left - ph.left + cb.width / 2 - 14 + (Math.random() * 60 - 30);
      const y0 = cb.top - ph.top + cb.height / 2 - 14 + (Math.random() * 40 - 20);
      const x1 = tb.left - ph.left + tb.width / 2 - 14;
      const y1 = tb.top - ph.top + tb.height / 2 - 14;
      ps.push(
        f
          .animate(
            [
              { transform: `translate(${x0}px,${y0}px) scale(1)`, opacity: 1 },
              { transform: `translate(${(x0 + x1) / 2 + 30}px,${Math.min(y0, y1) - 30}px) scale(.9)`, opacity: 1, offset: 0.5 },
              { transform: `translate(${x1}px,${y1}px) scale(.5)`, opacity: 0.9 },
            ],
            { duration: 520 + i * 70, easing: 'ease-in', fill: 'forwards' },
          )
          .finished.then(() => f.remove()),
      );
    }
    setTimeout(() => setBumpKey((k) => k + 1), 560);
    await Promise.all(ps);
  };

  const hop = (fast: boolean) => {
    if (reduced.current) return;
    pawnRef.current?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-12px)' }, { transform: 'translateY(0)' }], { duration: fast ? 90 : 170 });
  };

  /**
   * 굴림 하나의 이벤트 재생. fast = 연속 굴리기 또는 '동작 줄이기'(연출 생략).
   * single = 한 번 굴리기 — 편지 열기·선물 고르기·길드 없음 안내는 움직임이 아니라 읽고 고르는 내용이라
   * '동작 줄이기'를 켠 유저에게도 보여 준다(12-21 확정, 움직임 없이 바로 나타남). 연속 굴리기만 건너뛴다.
   */
  const playRoll = async (row: BoardRollRow, fast: boolean, single: boolean) => {
    const ev = row.events;
    await throwDie(row.die, fast);
    if (!alive.current) return;
    setRows((rs) => [...rs, { no: row.no, die: row.die, parts: [] }].slice(-60));
    const addPart = (p: LogPart[]) => setRows((rs) => rs.map((r, i) => (i === rs.length - 1 ? { ...r, parts: [...r.parts, ...p] } : r)));
    for (let i = 0; i < ev.length; i++) {
      if (!alive.current) return;
      const e = ev[i] as BoardEvent;
      switch (e.e) {
        case 'die':
          if (e.x2) addPart(describeRoll([e]));
          break;
        case 'step': {
          const fwd = e.to === (posRef.current + 1) % BOARD_SIZE;
          // 양말은 앞으로 '지나칠' 때만 쌓인다 — 다음 이벤트가 또 한 칸 이동이면 지나친 것(엔진과 같은 규칙).
          const nextStep = ev.slice(i + 1).find((x) => x.e !== 'lap' && x.e !== 'mile');
          if (fwd && e.to === BOARD_SOCK && nextStep?.e === 'step') setSock((v) => v + BOARD_SOCK_STEP);
          posRef.current = e.to;
          setPos(e.to);
          hop(fast);
          await sleep(fast ? 95 : 185);
          break;
        }
        case 'warp':
          setHidePawn(true);
          await sleep(fast ? 60 : 220);
          posRef.current = e.to;
          setPos(e.to);
          setHidePawn(false);
          await sleep(fast ? 60 : 240);
          break;
        case 'lap':
          setLap(e.lap);
          addPart(describeRoll([e]));
          // 완주하면 모서리 넷을 뺀 칸이 섞인다 — 섞이는 동작을 잠깐 보여 준다.
          await sleep(fast ? 120 : 420);
          if (!fast) {
            await showReward({ kind: '', emoji: '💎', big: `+${n(e.gem)}`, label: `${e.lap}바퀴 완주` });
            await fly({ emoji: '💎' });
          }
          break;
        case 'mile':
          addPart(describeRoll([e]));
          if (e.title) showHeaderToast({ title: `${e.lap}바퀴 완주!`, detail: '한정 칭호를 받았어요' });
          if (!fast) {
            if (e.diamond) await showReward({ kind: '', emoji: '💎', big: `+${n(e.diamond)}`, label: `${e.lap}바퀴 보상` });
            if (e.boxes) await showReward({ kind: '', emoji: '📦', big: `+${n(e.boxes)}`, label: `${e.lap}바퀴 보상` });
            await fly({ emoji: e.diamond ? '💎' : '📦' });
          }
          break;
        case 'card':
          addPart(describeRoll([e]));
          if (single) await openLetter(e.card);
          break;
        case 'tile':
          if (e.kind === 'nose') {
            addPart(describeRoll([e]));
            if (!fast) await showReward({ kind: 'card', img: 'nose', big: '다음 이동 2배', label: '순록 질주' });
          } else if (e.kind !== 'start') addPart(describeRoll([e]));
          break;
        case 'noGuild':
          addPart(describeRoll([e]));
          if (!single) break; // 연속 굴리기는 결과 팝업에 같은 안내를 붙인다
          setDim(true);
          await new Promise<void>((res) => setNoGuild(() => res));
          setNoGuild(null);
          setDim(false);
          break;
        case 'gain': {
          addPart(describeRoll([e]));
          if (e.src === 'sock') setSock(0);
          if (e.kind === 'dice') setDice((d) => d + e.amount);
          if (single && e.src === 'gift' && (e.kind === 'gem' || e.kind === 'box' || e.kind === 'dice')) {
            // 고른 상자 = 서버가 이미 정한 선물. 나머지 두 상자 = 남은 두 선물(선물은 세 가지라 그대로 보여 줄 수 있다).
            setDim(true);
            const chosen = await new Promise<number>((res) => setGift({ phase: 'pick', chosen: -1, items: [], x2: e.x2, pick: res, close: null }));
            if (!alive.current) return;
            const rest = shuffled(BOARD_GIFTS.filter((g) => g.kind !== e.kind));
            const items = [0, 1, 2].map((i) => (i === chosen ? { kind: e.kind as GiftItem['kind'], amount: e.amount } : rest.shift()!));
            setGift({ phase: 'shake', chosen, items, x2: e.x2, pick: null, close: null });
            await sleep(reduced.current ? 0 : 420);
            setGift((g) => g && { ...g, phase: 'mine' });
            await sleep(reduced.current ? 300 : 900);
            setGift((g) => g && { ...g, phase: 'all' });
            await sleep(500);
            if (!alive.current) return;
            await new Promise<void>((res) => setGift((g) => g && { ...g, close: res }));
            setGift(null);
            setDim(false);
            if (e.kind !== 'dice' && !fast) await fly({ emoji: e.kind === 'gem' ? '💎' : '📦' });
            break;
          }
          if (fast) break;
          if (e.kind === 'tax' || e.kind === 'taxBox') {
            await showReward({ kind: 'tax', img: 'tax', big: `${e.kind === 'tax' ? '💎' : '📦'} +${n(e.amount)}${e.x2 ? ' (2배)' : ''}`, label: '길드 세금으로' });
            await fly({ img: 'tax' });
          } else if (e.kind === 'dice') {
            await showReward({ kind: '', img: 'dice', big: `+${n(e.amount)}${e.x2 ? ' (2배)' : ''}`, label: e.src === 'gift' ? '선물 상자' : '주사위' });
          } else {
            const icon = { emoji: e.kind === 'gem' ? '💎' : '📦' };
            const label = e.src === 'sock' ? '양말에 쌓인 다이아' : e.src === 'gift' ? '선물 상자' : e.kind === 'gem' ? '다이아' : '보급 상자';
            await showReward({ kind: '', ...icon, big: `+${n(e.amount)}${e.x2 ? ' (2배)' : ''}`, label });
            await fly(icon);
          }
          break;
        }
      }
    }
    await sleep(fast ? 120 : 200);
  };

  /** 받기·사기 응답 대기 수 — 그동안 굴리면 굴림 응답의 주사위 수가 그 몫을 빠뜨린 채 덮어써 모자라 보인다(12-21 검수). */
  const pendingReq = useRef(0);
  const [pendingN, setPendingN] = useState(0);
  const track = <T,>(p: Promise<T>): Promise<T> => {
    pendingReq.current += 1;
    setPendingN(pendingReq.current);
    return p.finally(() => {
      pendingReq.current -= 1;
      setPendingN(pendingReq.current);
    });
  };
  const roll = async () => {
    if (busy || dice < 1 || !live || pendingReq.current > 0) return;
    const times = Math.min(mult, dice);
    opSeq.current += 1;
    setBusy(true);
    // 낙관: 굴릴 주사위를 바로 뺀다(눈·이동·보상은 서버 난수라 응답 뒤 재생). 실패하면 되돌린다.
    setDice((d) => d - times);
    // 서버는 배수(1·5·10)만 받고, 남은 주사위가 적으면 알아서 줄인다(12-21 검수: 3개 남았을 때 ×5가 늘 실패하던 문제).
    const r = await rollBoardAction(mult).catch(() => null);
    if (!r || r.status !== 'success') {
      setDice((d) => d + times);
      setBusy(false);
      showError(r ? r.message : '지금은 굴릴 수 없어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    const res = r.r;
    pendingGem.current = res.gained.gem;
    if (res.gained.gem > 0) holdCredit(BigInt(res.gained.gem));
    const fast = res.rolls.length > 1 || reduced.current;
    for (const row of res.rolls) {
      if (!alive.current) return;
      await playRoll(row, fast, res.rolls.length === 1);
    }
    if (!alive.current) return;
    if (pendingGem.current > 0) releaseCredit(BigInt(pendingGem.current));
    pendingGem.current = 0;
    // 재생이 끝나면 서버 값으로 맞춘다(재생 중 어긋남이 있어도 여기서 정본으로).
    posRef.current = res.state.pos;
    setPos(res.state.pos);
    setLap(res.state.lap);
    setSock(res.state.sock);
    setDice(res.dice);
    setOv((o) => ({
      ...o,
      state: res.state,
      dice: res.dice,
      totals: res.totals,
      guild:
        o.guild && res.guildTotal !== null
          ? { ...o.guild, total: res.guildTotal.gem, totalBox: res.guildTotal.box, members: bumpMe(o.guild.members, res.guildTotal.mineGem, res.guildTotal.mineBox) }
          : o.guild,
    }));
    setRows((rs) => {
      const keep = rs.slice(0, Math.max(0, rs.length - res.rolls.length));
      return [...keep, ...res.rolls.map(toRow)].slice(-60);
    });
    if (res.rolls.length > 1) setSummary({ times: res.rolls.length, r: res });
    setBusy(false);
  };

  // ─── 주사위 얻기 ───────────────────────────────────
  // 낙관적 갱신(12-21): 받기·사기 모두 화면을 먼저 바꾸고, 실패하면 되돌린다. 정본은 응답의 overview.
  const claimSeq = useRef(0);
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  const claim = (task?: (typeof ov.tasks)[number]['task']) => {
    const targets = ov.tasks.filter((t) => t.done && !t.claimed && (!task || t.task === task)).map((t) => t.task);
    if (targets.length === 0 || !live || busyRef.current) return; // 굴리는 중엔 받지 않는다(재생 끝 정본이 받은 것을 덮어씀, 12-21 검수).
    const gain = ov.tasks.filter((t) => targets.includes(t.task)).reduce((a, t) => a + t.dice, 0);
    const mark = (claimed: boolean) => (o: BoardOverview): BoardOverview => ({
      ...o,
      dice: o.dice + (claimed ? gain : -gain),
      tasks: o.tasks.map((t) => (targets.includes(t.task) ? { ...t, claimed } : t)),
    });
    opSeq.current += 1;
    setOv(mark(true));
    setDice((d) => d + gain);
    showHeaderToast({ title: `주사위 ${gain}개 받음`, detail: `남은 주사위 ${dice + gain}개` });
    const seq = ++claimSeq.current;
    const rollback = (msg: string) => {
      setOv(mark(false));
      setDice((d) => d - gain);
      showError(msg);
    };
    track(claimBoardDiceAction(task))
      .then((r) => {
        if (r.status !== 'success') return rollback(r.message);
        if (seq !== claimSeq.current || busyRef.current) return; // 더 나중 요청이나 굴리기 재생 중이면 그쪽 값이 맞춘다.
        setOv(r.overview);
        setDice(r.dice);
      })
      .catch(() => rollback('지금은 받을 수 없어요. 잠시 후 다시 시도해 주세요.'));
  };

  const [getBusy, setGetBusy] = useState(false);
  const buy = (kind: 'melee' | 'mileage' | 'orn' | 'gem') => {
    if (getBusy || !live || busyRef.current) return;
    const b = ov.buy;
    const price = kind === 'orn' ? b.ornPrice : kind === 'gem' ? b.nextGemPrice : b.nextPointPrice;
    if (price === null) return;
    // 💎 부족은 버튼을 막지 않고 충전 유도 팝업으로(공용 useDiamondGate). 차감보다 먼저.
    if (kind === 'gem' && !gemGate.ensure(price)) return;
    const next: BoardOverview['buy'] =
      kind === 'gem'
        ? { ...b, gemBought: b.gemBought + 1, nextGemPrice: boardGemPrice(b.gemBought + 1) }
        : kind === 'orn'
          ? { ...b, ornBought: b.ornBought + 1, ornAvailable: b.ornAvailable - b.ornPrice }
          : {
              ...b,
              pointBought: b.pointBought + 1,
              nextPointPrice: boardPointPrice(b.pointBought + 1),
              melee: kind === 'melee' ? b.melee - price : b.melee,
              mileage: kind === 'mileage' ? b.mileage - price * MILEAGE_PER_MELEE_POINT : b.mileage,
            };
    // 같은 종류를 연달아 누를 때 다음 가격이 응답과 어긋나지 않게, 응답까지 사기 버튼만 잠깐 잠근다(화면 값은 이미 바뀜).
    setGetBusy(true);
    opSeq.current += 1;
    if (kind === 'orn') onOrnSpend?.(b.ornPrice);
    setOv((o) => ({ ...o, buy: next, dice: o.dice + 1 }));
    setDice((d) => d + 1);
    if (kind === 'gem') optimisticAdjust(-BigInt(price));
    showHeaderToast({ title: '주사위 1개 구매', detail: `남은 주사위 ${dice + 1}개` });
    const rollback = (msg: string | null) => {
      setOv((o) => ({ ...o, buy: b, dice: o.dice - 1 }));
      setDice((d) => d - 1);
      if (kind === 'gem') optimisticAdjust(BigInt(price));
      if (kind === 'orn') onOrnSpend?.(-b.ornPrice);
      if (msg === null) gemGate.open(price);
      else showError(msg);
    };
    const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    track(buyBoardDiceAction(kind, key, price))
      .then((r) => {
        if (r.status !== 'success') return rollback(r.code === 'INSUFFICIENT_DIAMOND' ? null : r.message);
        if (kind === 'gem' && r.spent !== price) optimisticAdjust(BigInt(price - r.spent));
        if (busyRef.current) return; // 굴리기 재생 중이면 재생 끝의 정본 맞춤에 맡긴다.
        setOv(r.overview);
        setDice(r.dice);
      })
      .catch(() => rollback('지금은 살 수 없어요. 잠시 후 다시 시도해 주세요.'))
      .finally(() => setGetBusy(false));
  };

  // ─── 다시 맞추기 ───────────────────────────────────
  // 화면을 연 채 KST 자정이 지나거나 앱에 돌아오면 오늘 할 일·구매 횟수가 어제 값에 머문다(12-21 검수).
  // 읽기 전용으로 새로 받아, 그 사이 굴리기·받기·사기가 없었을 때만 덮어쓴다.
  const getBusyRef = useRef(getBusy);
  useEffect(() => {
    getBusyRef.current = getBusy;
  }, [getBusy]);
  /** 시작했으면 true — 굴리는 중이면 건너뛰고 다음 확인 때 다시 시도한다. */
  const resync = useCallback((): boolean => {
    if (busyRef.current || getBusyRef.current || pendingReq.current > 0) return false;
    const seq = opSeq.current;
    boardOverviewAction()
      .then((r) => {
        if (r.status !== 'success' || !alive.current) return;
        if (seq !== opSeq.current || busyRef.current || getBusyRef.current || pendingReq.current > 0) return;
        const o = r.overview;
        setOv(o);
        setDice(o.dice);
        posRef.current = o.state.pos;
        setPos(o.state.pos);
        setLap(o.state.lap);
        setSock(o.state.sock);
        setRows(o.recent.map(toRow));
      })
      .catch(() => {}); // 조용히 넘긴다 — 다음 복귀·자정에 다시 맞춘다.
    return true;
  }, []);
  useEffect(() => {
    if (initial.phase !== 'accrue') return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 30_000) resync();
    };
    document.addEventListener('visibilitychange', onVis);
    // KST 날짜가 바뀌면(서버 시계 기준, 30초마다 확인) 다시 맞춘다 — 며칠 열어 둬도 매일 맞는다.
    const kstDay = () => Math.floor((serverNow() + 9 * 3600_000) / 86_400_000);
    let day = kstDay();
    const t = setInterval(() => {
      const d = kstDay();
      if (d !== day && resync()) day = d;
    }, 30_000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(t);
    };
  }, [initial.phase, resync]);

  // 칸을 누르면 모든 칸 종류 안내 팝업(12-21: 토스트 대신), 누른 칸 종류를 강조.
  const tapTile = (i: number) => {
    if (busy) return;
    setGuideKind(layout[i]!.kind);
    setPopup('guide');
  };

  // ─── 화면 ───────────────────────────────────────────
  const next = nextBoardMilestone(lap);
  // 이정표는 같은 간격 — 채움은 마지막으로 지난 이정표와 다음 이정표 사이를 비율로.
  const M = BOARD_MILESTONES.length;
  const passed = BOARD_MILESTONES.filter((m) => lap >= m.lap).length;
  const prevLap = passed > 0 ? BOARD_MILESTONES[passed - 1]!.lap : 0;
  const seg = passed >= M ? 1 : (passed - 1 + (lap - prevLap) / (BOARD_MILESTONES[passed]!.lap - prevLap)) / (M - 1);
  const fillRatio = Math.max(0, Math.min(1, passed === 0 ? 0 : seg));
  const nodeLeft = (i: number) => `${(i / (M - 1)) * 100}%`;

  return (
    <div ref={rootRef} className="relative mt-3">
      <div className={s.wood}>
        {/* 지붕: 완주 바퀴 · 다음 이정표 · 받은 보상 */}
        <div>
          <div className={s.head}>
            <span className="flex min-w-0 items-center text-[12.5px] font-extrabold text-[#f3e8cf]">
              <span className="whitespace-nowrap">
                완주 <b className="text-[15px] text-white">{lap}</b>바퀴
              </span>
            </span>
            <button
              key={bumpKey}
              ref={totRef}
              type="button"
              onClick={() => setPopup('tot')}
              className={`${s.tbtn} ${s.cream} ${bumpKey ? s.bump : ''} flex-none px-2.5 py-1 text-[10.5px] font-extrabold`}
            >
              받은 보상
            </button>
          </div>
          {/* 노드·라벨을 누르면 전체 보상 단계 팝업(12-18: 토스트 대신). */}
          <div className={s.track}>
            <div className={s.bar} />
            <div className={s.fill} style={{ width: `${fillRatio * 100}%` }} />
            {BOARD_MILESTONES.map((m, i) => {
              const ok = lap >= m.lap;
              const isNext = next?.lap === m.lap;
              return (
                <button
                  key={m.lap}
                  type="button"
                  aria-label={`${m.lap}바퀴 보상 단계 보기`}
                  onClick={() => setPopup('mile')}
                  className={`${s.nd} ${ok ? s.ndOk : isNext ? s.ndNext : ''}`}
                  style={{ left: nodeLeft(i) }}
                >
                  {ok ? '✓' : m.title ? <small>칭호</small> : m.diamond ? '💎' : '📦'}
                </button>
              );
            })}
          </div>
          <div className={s.ndLabels} style={{ gridTemplateColumns: `repeat(${M}, 1fr)` }}>
            {BOARD_MILESTONES.map((m) => (
              <button key={m.lap} type="button" tabIndex={-1} onClick={() => setPopup('mile')} className={lap >= m.lap ? s.ok : next?.lap === m.lap ? s.nx : ''}>
                {m.lap}바퀴
              </button>
            ))}
          </div>
        </div>

        {/* 보드 */}
        <div ref={boardRef} className={s.brd}>
          {layout.map((t, i) => {
            const [r, c] = cell(i);
            const ic = tileIcon(t);
            const corner = t.kind === 'start' || t.kind === 'chim' || t.kind === 'sock';
            return (
              <button
                // 모서리가 아닌 칸은 바퀴가 바뀌면 다시 붙어 섞이는 동작을 한 번 재생한다(12-21 칸 섞기).
                key={corner ? i : `${lap}-${i}`}
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                type="button"
                aria-label={tileInfo(t).title}
                onClick={() => tapTile(i)}
                className={`${s.tile} ${corner ? s.cor : lap !== openLap ? s.shuf : ''} ${pos === i ? s.on : ''}`}
                style={{ gridRow: r, gridColumn: c }}
              >
                {ic.img ? <Img k={ic.img} /> : <span className={s.em}>{ic.emoji}</span>}
                <span className={s.tag}>{tileTag(t, sock)}</span>
              </button>
            );
          })}
          <div ref={centerRef} className={`${s.center} ${dim ? s.dim : ''}`}>
            <Img k="center" />
            <div className={s.shade} />
            <div key={dieToss} className={`${s.dicewrap} ${dieShow ? `${s.show} ${s.toss}` : ''}`}>
              <div className={s.cube} style={{ transform: cubeT.t, transitionDuration: cubeT.d }}>
                {[1, 2, 3, 4, 5, 6].map((f) => (
                  <div key={f} className={`${s.f} ${s[`f${f}` as 'f1']}`}>
                    {Array.from({ length: 9 }, (_, i) => (
                      <i key={i} className={PIPS[f]!.includes(i) ? s.o : ''} />
                    ))}
                  </div>
                ))}
              </div>
              <div className={s.dshadow} />
            </div>
            {big && (
              <div key={big.k} className={`${s.bignum} ${s.go}`}>
                {big.v}
              </div>
            )}
            {reward && (
              <div className={`${s.rw} ${reward.kind === 'tax' ? s.rwTax : reward.kind === 'card' ? s.rwCard : ''}`}>
                <div className={s.ray} />
                <div className={s.ic}>{reward.img ? <Img k={reward.img} /> : <span className={s.emBig}>{reward.emoji}</span>}</div>
                <b>{reward.big}</b>
                <span>{reward.label}</span>
              </div>
            )}
            <span aria-hidden className={`${penFont.className} ${s.ltWarm}`}>
              착한 아이에게 산타 할아버지가 {Object.values(LETTER_LINE).join(' ')}
            </span>
            {letter && (
              <div className={s.ltBtn}>
                {letter.phase === 'sealed' ? (
                  <>
                    <span className={s.ltScroll}>
                      <Img k="letter" />
                    </span>
                    <span className={s.ltHint}>눌러서 편지 펼치기</span>
                  </>
                ) : (
                  <span className={`${s.ltPaper} ${letter.phase === 'out' ? s.ltOut : ''}`}>
                    <span className={s.ltRod} />
                    <span className={s.ltSheet}>
                      <span className={s.ltIn}>
                        <span className={`${penFont.className} ${s.ltTo}`}>착한 아이에게</span>
                        <b className={s.ltWhat}>{cardLabel(letter.card)}</b>
                        <span className={`${penFont.className} ${s.ltBody}`}>{LETTER_LINE[letter.card]}</span>
                        <span className={`${penFont.className} ${s.ltFrom}`}>산타 할아버지가</span>
                        <span className={s.ltStamp}>
                          <Img k="santa-face" />
                        </span>
                        <span className={s.ltHolly}>
                          <i />
                          <i />
                          <b />
                        </span>
                      </span>
                    </span>
                    <span className={s.ltRod} />
                    <span className={s.ltSeal} />
                  </span>
                )}
              </div>
            )}
            {/* 편지는 화면 어디를 눌러도 열리고 닫힌다(12-21 검수) — 화면 전체를 덮는 투명 버튼을 body에 띄운다. */}
            {letter &&
              createPortal(
                <button
                  type="button"
                  className={s.ltCatch}
                  // 키보드·스크린리더도 바로 Enter/Space로 열고 닫게 나타나는 즉시 초점을 준다(12-21 검수).
                  autoFocus
                  aria-label={letter.phase === 'sealed' ? '산타의 편지 펼치기' : '산타의 편지 닫기'}
                  onClick={() => letter.next?.()}
                />,
                document.body,
              )}
            {gift && (
              <div className={s.gifts}>
                <p className={`${s.gfTitle} ${gift.phase === 'pick' ? '' : s.gfHide}`}>선물 상자를 골라 주세요</p>
                <div className={s.gfRow}>
                  {[0, 1, 2].map((i) => {
                    const item = gift.items[i];
                    const mine = i === gift.chosen;
                    const opened = gift.phase === 'all' || (gift.phase === 'mine' && mine);
                    const cls = [
                      s.gfSlot,
                      gift.phase === 'pick' ? s.gfWait : '',
                      opened ? s.gfOpen : '',
                      item && !mine ? s.gfOther : '',
                      (gift.phase === 'shake' || gift.phase === 'mine') && !mine ? s.gfDim : '',
                    ].join(' ');
                    return (
                      <div key={i} className={cls}>
                        <span className={s.gfGlow} />
                        <button
                          type="button"
                          aria-label={`${i + 1}번 상자`}
                          disabled={gift.phase !== 'pick'}
                          onClick={() => gift.pick?.(i)}
                          className={`${s.gfPick} ${gift.phase === 'shake' && mine ? s.gfShake : ''}`}
                          style={{ width: GIFT_W[i]! * 1.75 }}
                        >
                          <Img k={`gift-lid${i}`} className={s.gfLid} />
                          <Img k={`gift-body${i}`} />
                        </button>
                        {item && (
                          <span className={s.gfPrize}>
                            <span className={s.gfIc}>{item.kind === 'dice' ? <Img k="dice" /> : item.kind === 'gem' ? '💎' : '📦'}</span>
                            <b>
                              {item.kind === 'dice' ? `주사위 +${n(item.amount)}` : `+${n(item.amount)}`}
                              {mine && gift.x2 ? ' (2배)' : ''}
                            </b>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {gift?.close &&
              createPortal(<button type="button" className={s.ltCatch} autoFocus aria-label="선물 닫기" onClick={() => gift.close?.()} />, document.body)}
          </div>
          {pawnBox && (
            <div
              ref={pawnRef}
              className={s.pawn}
              style={{ left: pawnBox.left, top: pawnBox.top, width: pawnBox.size, height: pawnBox.size, opacity: hidePawn ? 0 : 1 }}
            >
              <Img k="sleigh" className={pawnBox.flip ? '-scale-x-100' : ''} />
            </div>
          )}
        </div>

        {/* 기록 */}
        <div>
          <div className="mb-1 flex items-center justify-between px-0.5 text-[11px] font-bold text-[#e9d6ae]">
            <span>내 기록</span>
            <button type="button" onClick={() => setPopup('log')} className="text-[#e9d6ae]/80">
              전체 기록 ›
            </button>
          </div>
          <div className={`${s.parch} px-2.5 py-0.5`}>
            <div ref={logRef} className="h-[84px] overflow-y-auto overscroll-contain">
              {rows.length === 0 ? (
                <p className="py-6 text-center text-[11.5px] text-[#8a6a45]">아직 굴린 기록이 없어요</p>
              ) : (
                rows.slice(-20).map((r) => <LogLine key={r.no} r={r} />)
              )}
            </div>
          </div>
        </div>

        {/* 버튼: 얻기 · 굴리기 · 연속 — 세 버튼 높이를 맞춘다 */}
        <div className="flex h-[60px] items-stretch gap-[var(--in)] pb-[5px]">
          <button type="button" onClick={() => setPopup('get')} className={`${s.tbtn} ${s.cream} relative flex w-[60px] flex-none flex-col items-center justify-center text-[10.5px] font-extrabold`}>
            <span className="h-7 w-7">
              <Img k="dice" className="h-full w-full" />
            </span>
            얻기
            {live && claimable > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">{claimable}</span>
            )}
          </button>
          <button type="button" onClick={roll} disabled={busy || dice < 1 || !live || pendingN > 0} className={`${s.tbtn} ${s.red} flex flex-1 flex-col items-center justify-center`}>
            <b className="text-[19px] font-black leading-none">{!live ? '이벤트 종료' : mult > 1 ? `${mult}회 굴리기` : '굴리기'}</b>
            <span className="mt-1 text-[11px] font-bold opacity-85">남은 주사위 {dice}</span>
          </button>
          <button
            type="button"
            aria-label="연속 굴리기 횟수"
            disabled={busy}
            onClick={() => setMult((m) => BOARD_MULTI[(BOARD_MULTI.indexOf(m) + 1) % BOARD_MULTI.length]!)}
            className={`${s.tbtn} ${s.cream} flex w-[60px] flex-none flex-col items-center justify-center`}
          >
            <span className="text-[10px] font-bold text-[#8a6a45]">연속</span>
            <b className="text-[16px] font-black">×{mult}</b>
          </button>
        </div>
      </div>

      {gemGate.modal}
      {noGuild && <NoGuildPopup onClose={noGuild} />}
      {popup === 'tot' && <TotalPopup ov={ov} onClose={() => setPopup(null)} />}
      {popup === 'get' && <GetPopup ov={ov} busy={getBusy || busy} live={live} onClaim={claim} onBuy={buy} onClose={() => setPopup(null)} />}
      {popup === 'log' && <LogPopup rows={rows} onClose={() => setPopup(null)} />}
      {popup === 'guide' && <TileGuidePopup kind={guideKind} sock={sock} lap={lap} onClose={() => setPopup(null)} />}
      {popup === 'mile' && <MilePopup lap={lap} onClose={() => setPopup(null)} />}
      {summary && <SummaryPopup times={summary.times} r={summary.r} onClose={() => setSummary(null)} />}
    </div>
  );
}

/** 내 세금이 바뀌었을 때 길드원 목록의 내 줄만 새 값으로(순위는 다시 정렬). */
function bumpMe(members: NonNullable<BoardOverview['guild']>['members'], myTax: number, myBox: number) {
  const list = members.map((m) => (m.me ? { ...m, tax: myTax, taxBox: myBox } : m));
  return list.sort((a, b) => b.tax - a.tax || b.taxBox - a.taxBox);
}

// ─── 팝업들(공용 ModalShell + ModalLayout) ───────────────

function Row({ icon, label, value, cls = '' }: { icon: React.ReactNode; label: string; value: string; cls?: string }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-white/[.06] py-2 last:border-0">
      <span className="flex h-7 w-7 flex-none items-center justify-center text-[18px]">{icon}</span>
      <span className="flex-1 text-[12.5px] text-zinc-300">{label}</span>
      <b className={`text-[15px] tabular-nums ${cls}`}>{value}</b>
    </div>
  );
}

function CloseFooter({ onClose }: { onClose: () => void }) {
  return (
    <ModalButton tone="neutral" onClick={onClose}>
      닫기
    </ModalButton>
  );
}

/** 완주 보상 단계 전체(12-18: 노드 토스트 대신) — 받음 / 다음(남은 바퀴) / 남음. */
function MilePopup({ lap, onClose }: { lap: number; onClose: () => void }) {
  const next = nextBoardMilestone(lap);
  return (
    <ModalShell onClose={onClose} onSubmit={onClose} label="완주 보상">
      <ModalLayout bodyClass={XMAS.modalBody} title="완주 보상" subtitle={`지금 ${lap}바퀴 완주`} footer={<CloseFooter onClose={onClose} />} bodyPad="sm">
        <ol className="px-2 py-1">
          {BOARD_MILESTONES.map((m) => {
            const ok = lap >= m.lap;
            const isNext = next?.lap === m.lap;
            const reward = [m.diamond ? `💎 ${n(m.diamond)}` : '', m.boxes ? `📦 ${n(m.boxes)}` : ''].filter(Boolean).join(' · ');
            return (
              <li key={m.lap} className={`flex items-center gap-2.5 border-b border-white/5 py-2 text-[12.5px] last:border-0 ${ok ? 'opacity-60' : ''}`}>
                <span className={`w-12 flex-none font-bold tabular-nums ${isNext ? XMAS.gold : 'text-zinc-300'}`}>{m.lap}바퀴</span>
                <span className="flex min-w-0 flex-1 items-center gap-1.5 tabular-nums text-zinc-100">
                  <span className="truncate">{reward}</span>
                  {/* 한정 칭호는 오너먼트 사다리처럼 실제 칭호로 미리보기(12-21 사용자 요청). */}
                  {m.title ? (
                    <span className="shrink-0 text-[11px]">
                      <TitleTag code={m.title} />
                    </span>
                  ) : null}
                </span>
                <span className={`flex-none text-[11px] font-bold ${ok ? 'text-emerald-300' : isNext ? XMAS.gold : 'text-zinc-500'}`}>
                  {ok ? '✓ 받음' : `${m.lap - lap}바퀴 남음`}
                </span>
              </li>
            );
          })}
        </ol>
      </ModalLayout>
    </ModalShell>
  );
}

/** 길드 없이 세금 칸에 멈췄을 때 — 받는 것이 없다는 안내 + 길드 가입 화면으로(12-18 사용자 요청). */
function NoGuildPopup({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} onSubmit={onClose} label="길드 세금">
      <ModalLayout
        bodyClass={XMAS.modalBody}
        title="길드 세금"
        footer={
          <>
            <ModalButton tone="neutral" onClick={onClose}>
              닫기
            </ModalButton>
            <Link prefetch={false} href="/guild" style={{ flex: 1 }} className={`rounded-xl py-2.5 text-center text-[13px] font-bold transition active:opacity-90 ${XMAS.actBtn}`}>
              길드 가입하러 가기
            </Link>
          </>
        }
      >
        <div className="flex items-center gap-3">
          <Img k="tax" className="h-12 w-12 flex-none opacity-60 grayscale" />
          <p className="text-[13px] leading-relaxed text-zinc-200">
            길드가 없어서 세금 칸 보상을 못 받았어요. 길드에 들어가면 세금 칸 보상이 길드로 모여요.
          </p>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

const CANDY_STRIPE = { background: 'repeating-linear-gradient(135deg,#c8281e 0 8px,#fff6e6 8px 16px)' } as const;

/** 받은 보상 — 명세서형(12-21 시안 R1): 양피지 위에 내 💎·📦 두 줄, 길드원 세금을 점선으로 잇고 맨 아래 합계. */
function TotalPopup({ ov, onClose }: { ov: BoardOverview; onClose: () => void }) {
  const g = ov.guild;
  const big = (label: string, value: string) => (
    <div className="mt-2 flex items-baseline justify-between border-b-2 border-[#7a1f16] pb-1 first:mt-0">
      <span className="text-[12px] font-bold">{label}</span>
      <b className="text-[22px] font-black tabular-nums">{value}</b>
    </div>
  );
  return (
    <ModalShell onClose={onClose} label="받은 보상">
      {/* 내용 영역 전체가 명세서, 위아래 사탕 지팡이 띠·호랑가시(12-21 시안 X1). */}
      <ModalLayout bodyClass="relative overflow-hidden border-2 border-[#c8281e] bg-[#f3e8cf] !pt-6 !pb-6 text-[#4a3220]" title="받은 보상" footer={<CloseFooter onClose={onClose} />} maxBodyClass="max-h-[480px]">
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2" style={CANDY_STRIPE} />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-2" style={CANDY_STRIPE} />
        <svg aria-hidden viewBox="0 0 40 28" className="pointer-events-none absolute right-2 top-2.5 h-6 w-9">
          <path d="M20 14 C12 4 4 6 2 12 C6 11 8 14 6 18 C11 15 15 18 20 14Z" fill="#1f7a3e" />
          <path d="M20 14 C28 4 36 6 38 12 C34 11 32 14 34 18 C29 15 25 18 20 14Z" fill="#2a8f4a" />
          <circle cx="17" cy="16" r="3.2" fill="#d22a1f" />
          <circle cx="23" cy="16" r="3.2" fill="#e0372b" />
          <circle cx="20" cy="11.5" r="3.2" fill="#c41f16" />
        </svg>
        <div>
          {big('다이아', `💎 ${n(ov.totals.gem)}`)}
          {big('보급 상자', `📦 ${n(ov.totals.box)}`)}
          <p className="mt-4 text-[11px] font-bold text-[#8a6a45]">길드 세금</p>
          {g ? (
            <>
              <div className="mt-1">
                {g.members.map((m, i) => (
                  <div key={`${m.nickname}-${i}`} className={`flex items-baseline gap-2 py-1 text-[12.5px] ${m.me ? 'font-extrabold text-[#7a1f16]' : ''}`}>
                    <span className="max-w-[45%] truncate">
                      {m.nickname}
                      {m.me ? ' (나)' : ''}
                    </span>
                    <span className="flex-1 border-b border-dotted border-[#8a6a45]/50" />
                    <span className="flex-none tabular-nums">
                      💎 {n(m.tax)} · 📦 {n(m.taxBox)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between border-t-2 border-double border-[#7a1f16] pt-1.5 text-[12.5px] font-black">
                <span>합계</span>
                <span className="tabular-nums">
                  💎 {n(g.total)} · 📦 {n(g.totalBox)}
                </span>
              </div>
            </>
          ) : (
            <p className="mt-1 text-[12px] leading-relaxed text-[#8a6a45]">길드에 들어가면 세금 칸 보상이 길드로 모여요.</p>
          )}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

/** 할 일을 아직 안 했을 때 갈 화면. 접속은 늘 달성. */
const TASK_GO: Record<string, string> = { raid: '/raid', expedition: '/expedition', enhance: '/enhance', tower: '/tower' };

function Pips({ on, total }: { on: number; total: number }) {
  return (
    <span className="flex items-center justify-center gap-[3px]" aria-label={`오늘 ${on}/${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-[5px] w-[5px] rounded-full ${i < on ? 'bg-[#f3d98b]' : 'bg-zinc-700'}`} />
      ))}
    </span>
  );
}

type BuyKind = 'melee' | 'mileage' | 'orn' | 'gem';

const BUY_ASK: Record<BuyKind, string> = {
  melee: '대난투 포인트로 주사위 1개를 살까요?',
  mileage: '마일리지로 주사위 1개를 살까요?',
  gem: '다이아로 주사위 1개를 살까요?',
  orn: '오너먼트로 주사위 1개를 살까요?',
};

/** 주사위 구매 확인 — 가격과 보유량 변화를 한 번 더 보여 주고, 구매를 눌러야 산다. */
function BuyConfirm({ kind, b, disabled, onConfirm, onClose }: { kind: BuyKind; b: BoardOverview['buy']; disabled: boolean; onConfirm: () => void; onClose: () => void }) {
  const pt = b.nextPointPrice;
  const price =
    kind === 'melee' ? (pt === null ? null : `${pt}pt`)
    : kind === 'mileage' ? (pt === null ? null : `마일리지 ${n(pt * MILEAGE_PER_MELEE_POINT)}`)
    : kind === 'gem' ? (b.nextGemPrice === null ? null : `💎${n(b.nextGemPrice)}`)
    : `오너먼트 ${n(b.ornPrice)}`;
  const gems = Number(useDiamondValue());
  const have =
    kind === 'melee' ? (pt === null ? null : [b.melee, b.melee - pt])
    : kind === 'mileage' ? (pt === null ? null : [b.mileage, b.mileage - pt * MILEAGE_PER_MELEE_POINT])
    : kind === 'orn' ? [b.ornAvailable, b.ornAvailable - b.ornPrice]
    : b.nextGemPrice === null ? null : [gems, gems - b.nextGemPrice];
  return (
    <ModalShell onClose={onClose} label="주사위 구매" stacked>
      <ModalLayout
        bodyClass={XMAS.modalBody}
        title="주사위 구매"
        footer={
          <>
            <ModalButton onClick={onClose}>취소</ModalButton>
            <ModalButton tone="xmas" onClick={onConfirm} disabled={disabled || price === null}>
              구매
            </ModalButton>
          </>
        }
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <Img k="dice" className="h-12 w-12" />
          <p className="text-[14px] font-bold">{BUY_ASK[kind]}</p>
          <div className="w-full rounded-xl bg-black/25 px-3 py-2 text-[12px]">
            <div className="flex justify-between">
              <span className="text-zinc-400">가격</span>
              <b className="tabular-nums text-[#f3d98b]">{price ?? '-'}</b>
            </div>
            {have && (
              <div className="mt-1 flex justify-between">
                <span className="text-zinc-400">보유</span>
                {/* 💎만 모자란 채로 누를 수 있다(구매를 누르면 충전 유도 팝업) — 음수 대신 부족으로. */}
                {have[1]! < 0 ? (
                  <span className="tabular-nums">
                    {n(have[0]!)} <span className="text-red-400">(부족)</span>
                  </span>
                ) : (
                  <span className="tabular-nums">
                    {n(have[0]!)} → {n(have[1]!)}
                  </span>
                )}
              </div>
            )}
          </div>
          <p className="text-[11px] text-zinc-400 break-keep">구매한 주사위는 되돌릴 수 없어요.</p>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

/** 주사위 얻기 — 오늘 할 일 다섯 칸 + 구매 네 칸(포인트·마일리지는 한 테두리·점 한 줄, 12-21 시안 6차). */
function GetPopup({
  ov,
  busy,
  live,
  onClaim,
  onBuy,
  onClose,
}: {
  ov: BoardOverview;
  busy: boolean;
  live: boolean;
  onClaim: (task?: BoardOverview['tasks'][number]['task']) => void;
  onBuy: (kind: 'melee' | 'mileage' | 'orn' | 'gem') => void;
  onClose: () => void;
}) {
  const b = ov.buy;
  const claimable = ov.tasks.filter((t) => t.done && !t.claimed).length;
  const doneCount = ov.tasks.filter((t) => t.claimed).length;
  const pt = b.nextPointPrice;
  const ptMax = BOARD_BUY_POINT_PRICES.length;
  const gemMax = BOARD_BUY_GEM_PRICES.length;
  const buyBtn = `mt-0.5 w-full rounded-lg ${XMAS.claimBtn} py-1.5 text-[11px] font-extrabold disabled:bg-zinc-700 disabled:text-zinc-400`;
  const nameCls = 'text-[10.5px] font-bold text-zinc-300';
  const priceCls = 'flex h-[20px] items-center justify-center gap-0.5 whitespace-nowrap text-[14px] font-black leading-none tabular-nums';
  const subCls = 'whitespace-nowrap text-center text-[9px] text-zinc-500';
  const cell = 'flex min-w-0 flex-col items-center gap-1 rounded-xl bg-black/25 px-1 py-2 ring-1 ring-white/[.06]';
  const ornOut = b.ornBought >= b.ornDaily;
  // 구매는 확인 팝업을 거친다(12-22 핫픽스, 보리 #661cxqjm — 할 일 받기를 연달아 누르다 바로 아래 구매까지 눌려 주사위가 사졌다).
  const [ask, setAsk] = useState<BuyKind | null>(null);
  return (
    <ModalShell onClose={onClose} label="주사위 얻기">
      <ModalLayout
        bodyClass={XMAS.modalBody}
        title="주사위 얻기"
        maxBodyClass="max-h-[560px]"
        footer={
          <>
            <ModalButton tone="neutral" onClick={onClose}>
              닫기
            </ModalButton>
            <ModalButton tone="xmas" onClick={() => onClaim()} disabled={!live || busy || claimable === 0}>
              {claimable > 0 ? `모두 받기 (${claimable})` : doneCount === ov.tasks.length ? '모두 받음' : '모두 받기'}
            </ModalButton>
          </>
        }
      >
        <div className="flex items-center gap-3 rounded-xl bg-black/25 px-3 py-2.5">
          <Img k="dice" className="h-9 w-9" />
          <div>
            <p className="text-[11px] text-zinc-400">남은 주사위</p>
            <p className="text-[20px] font-black leading-tight tabular-nums">
              {n(ov.dice)}
              <span className="ml-0.5 text-[12px] font-bold text-zinc-400">개</span>
            </p>
          </div>
        </div>
        <h3 className="mt-3 text-[12px] font-extrabold text-[#f3d98b]">
          오늘 할 일 <span className="font-normal text-zinc-400">{doneCount}/{ov.tasks.length}</span>
        </h3>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {ov.tasks.map((t) => {
            const [l1, ...rest] = t.label.split(' ');
            const label = (
              <span className={`text-center text-[10.5px] font-bold leading-tight ${t.claimed ? 'text-zinc-400' : t.done ? '' : 'text-zinc-300'}`}>
                {l1}
                <br />
                {rest.join(' ')}
              </span>
            );
            if (t.claimed)
              return (
                <div key={t.task} className="relative flex flex-col items-center gap-1 rounded-xl bg-[#1e7a46]/10 px-1 py-2 ring-1 ring-[#1e7a46]/40">
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2fa564] text-[10px] font-black text-white" aria-hidden>
                    ✓
                  </span>
                  <Img k="dice" className="h-7 w-7 opacity-35" />
                  {label}
                  <span className="text-[10.5px] font-extrabold text-[#5fd08f]">받음</span>
                </div>
              );
            if (t.done)
              return (
                <div key={t.task} className="flex flex-col items-center gap-1 rounded-xl bg-[#1e7a46]/20 px-1 py-2 ring-1 ring-[#2fa564]">
                  <Img k="dice" className="h-7 w-7" />
                  {label}
                  <button type="button" disabled={!live || busy} onClick={() => onClaim(t.task)} className="rounded-md bg-[#1e7a46] px-2 py-0.5 text-[10.5px] font-extrabold text-white disabled:opacity-50">
                    받기
                  </button>
                </div>
              );
            return (
              <div key={t.task} className="flex flex-col items-center gap-1 rounded-xl bg-black/20 px-1 py-2 ring-1 ring-white/10">
                <Img k="dice" className="h-7 w-7 opacity-30" />
                {label}
                <Link prefetch={false} href={TASK_GO[t.task] ?? '/'} className="rounded-md border border-[#d9b45a]/60 px-2 py-0.5 text-[10.5px] font-extrabold text-[#f3d98b]">
                  이동 ›
                </Link>
              </div>
            );
          })}
        </div>
        <h3 className="mt-4 text-[12px] font-extrabold text-[#f3d98b]">구매</h3>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          <div className="col-span-2 grid grid-cols-2 gap-x-1.5 gap-y-1 rounded-xl bg-[#d9b45a]/[.06] px-1 py-2 ring-1 ring-[#d9b45a]/50">
            <span className={`text-center ${nameCls}`}>포인트</span>
            <span className={`text-center ${nameCls}`}>마일리지</span>
            <b className={priceCls}>{pt === null ? '-' : `${pt}pt`}</b>
            <b className={priceCls}>{pt === null ? '-' : n(pt * MILEAGE_PER_MELEE_POINT)}</b>
            <div className="col-span-2">
              <Pips on={b.pointBought} total={ptMax} />
            </div>
            <span className={subCls}>보유 {n(b.melee)}</span>
            <span className={subCls}>보유 {n(b.mileage)}</span>
            <button type="button" disabled={!live || busy || pt === null || b.melee < (pt ?? 0)} onClick={() => setAsk('melee')} className={buyBtn}>
              {pt === null ? '내일 다시' : '구매'}
            </button>
            <button type="button" disabled={!live || busy || pt === null || b.mileage < (pt ?? 0) * MILEAGE_PER_MELEE_POINT} onClick={() => setAsk('mileage')} className={buyBtn}>
              {pt === null ? '내일 다시' : '구매'}
            </button>
          </div>
          <div className={cell}>
            <span className={nameCls}>다이아</span>
            <b className={priceCls}>{b.nextGemPrice === null ? '-' : `💎${n(b.nextGemPrice)}`}</b>
            <Pips on={b.gemBought} total={gemMax} />
            <span className={subCls}>
              오늘 {b.gemBought}/{gemMax}
            </span>
            <button type="button" disabled={!live || busy || b.nextGemPrice === null} onClick={() => setAsk('gem')} className={buyBtn}>
              {b.nextGemPrice === null ? '내일 다시' : '구매'}
            </button>
          </div>
          <div className={cell}>
            <span className={nameCls}>오너먼트</span>
            <b className={priceCls}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={assetUrl('/sprites/christmas/ornament.png')} alt="" aria-hidden draggable={false} className={`${s.px} h-4 w-4`} />
              {n(b.ornPrice)}
            </b>
            <Pips on={b.ornBought} total={b.ornDaily} />
            <span className={subCls}>보유 {n(b.ornAvailable)}</span>
            <button type="button" disabled={!live || busy || ornOut || b.ornAvailable < b.ornPrice} onClick={() => setAsk('orn')} className={buyBtn}>
              {ornOut ? '내일 다시' : '구매'}
            </button>
          </div>
        </div>
      </ModalLayout>
      {ask && (
        <BuyConfirm
          kind={ask}
          b={b}
          disabled={
            !live ||
            busy ||
            (ask === 'gem' ? b.nextGemPrice === null : ask === 'orn' ? ornOut || b.ornAvailable < b.ornPrice : ask === 'melee' ? pt === null || b.melee < pt : pt === null || b.mileage < pt * MILEAGE_PER_MELEE_POINT)
          }
          onConfirm={() => {
            setAsk(null);
            onBuy(ask);
          }}
          onClose={() => setAsk(null)}
        />
      )}
    </ModalShell>
  );
}

function LogPopup({ rows, onClose }: { rows: LogRow[]; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="전체 기록">
      <ModalLayout bodyClass={XMAS.modalBody} title="전체 기록" footer={<CloseFooter onClose={onClose} />} maxBodyClass="max-h-[460px]" bodyPad="sm">
        <div className={`${s.parch} px-2.5 py-1`}>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-[12px] text-[#8a6a45]">아직 굴린 기록이 없어요</p>
          ) : (
            [...rows].reverse().map((r) => <LogLine key={r.no} r={r} wrap />)
          )}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

/** 칸 종류 안내(12-21: 칸을 누르면 토스트 대신 이 팝업) — 누른 칸 종류를 맨 위에 강조, 나머지는 보드에 나오는 순서. */
const GUIDE_KINDS: BoardTile['kind'][] = BOARD_TILES.map((t) => t.kind).filter((k, i, a) => a.indexOf(k) === i);

function guideText(kind: BoardTile['kind'], sock: number, lap: number): { title: string; detail: string } {
  const vals = (k: 'gem' | 'box') => [...new Set(BOARD_TILES.filter((t) => t.kind === k).map((t) => t.value!))].sort((x, y) => x - y).map(n).join(' · ');
  switch (kind) {
    case 'start':
      return { title: '출발', detail: `지날 때마다 완주 보상을 받아요. 첫 바퀴 💎 ${n(boardLapGem(1))}, 한 바퀴 더 돌 때마다 ${n(boardLapGem(2) - boardLapGem(1))}씩 늘어요. 지금 완주하면(${lap + 1}바퀴째) 💎 ${n(boardLapGem(lap + 1))}` };
    case 'gem':
      return { title: `💎 ${vals('gem')}`, detail: '멈추면 칸에 적힌 만큼 다이아를 받아요' };
    case 'box':
      return { title: `📦 ${vals('box')}`, detail: '멈추면 칸에 적힌 만큼 보급 상자를 받아요' };
    case 'sock':
      return { title: '양말', detail: `지나갈 때마다 💎 ${BOARD_SOCK_STEP}씩 쌓이고, 딱 멈추면 다 받아요. 지금 💎 ${n(sock)}` };
    default:
      return tileInfo(BOARD_TILES.find((t) => t.kind === kind)!);
  }
}

function TileGuidePopup({ kind, sock, lap, onClose }: { kind: BoardTile['kind'] | null; sock: number; lap: number; onClose: () => void }) {
  // 누른 칸 종류를 맨 위에(강조), 나머지는 보드 순서대로.
  const kinds = kind ? [kind, ...GUIDE_KINDS.filter((k) => k !== kind)] : GUIDE_KINDS;
  return (
    <ModalShell onClose={onClose} onSubmit={onClose} label="칸 안내">
      <ModalLayout bodyClass={XMAS.modalBody} title="칸 안내" subtitle="주사위는 1~6이 각각 1/6로 나와요" footer={<CloseFooter onClose={onClose} />} maxBodyClass="max-h-[480px]" bodyPad="sm">
        <ul className="space-y-1.5 px-1 py-1">
          {kinds.map((k) => {
            const t = BOARD_TILES.find((x) => x.kind === k)!;
            const ic = tileIcon(t);
            const info = guideText(k, sock, lap);
            const on = k === kind;
            return (
              <li
                key={k}
                className={`flex gap-3 rounded-xl border px-3 py-2.5 ${on ? `${XMAS.goldBorder} bg-[#d9b45a]/10` : 'border-white/[.06] bg-black/15'}`}
              >
                <span className="flex h-9 w-9 flex-none items-center justify-center text-[22px]">{ic.img ? <Img k={ic.img} className="h-9 w-9" /> : ic.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] font-extrabold ${on ? XMAS.gold : 'text-zinc-100'}`}>{info.title}</p>
                  <p className="mt-0.5 break-keep text-[12px] leading-relaxed text-zinc-300">{info.detail}</p>
                  {k === 'letter' && (
                    <table className="mt-1.5 w-full text-[11.5px] text-zinc-300">
                      <tbody>
                        {BOARD_CARDS.map((c) => (
                          <tr key={c.card} className="border-b border-white/[.06] last:border-0">
                            <td className="py-1">{c.label}</td>
                            <td className="py-1 text-right tabular-nums">{c.weight}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {k === 'gift' && (
                    <p className="mt-1 break-keep text-[11.5px] text-zinc-400">
                      {BOARD_GIFTS.map((g) => (g.kind === 'gem' ? `💎 ${n(g.amount)}` : g.kind === 'box' ? `📦 ${n(g.amount)}` : `주사위 ${n(g.amount)}개`)).join(' · ')} 중 하나가 각각
                      1/3 확률로 나와요.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </ModalLayout>
    </ModalShell>
  );
}

function SummaryPopup({ times, r, onClose }: { times: number; r: BoardRollResult; onClose: () => void }) {
  const g = r.gained;
  const evs = r.rolls.flatMap((x) => x.events);
  const none = g.gem + g.box + g.dice + g.tax + g.taxBox === 0 && g.titles.length === 0;
  const missed = evs.filter((e) => e.e === 'noGuild').length;
  return (
    <ModalShell onClose={onClose} onSubmit={onClose} label={`${times}회 굴리기 결과`}>
      <ModalLayout bodyClass={XMAS.modalBody} title={`${times}회 굴리기 결과`} footer={<CloseFooter onClose={onClose} />}>
        {none && <p className="py-3 text-center text-[12px] text-zinc-400">이번에는 받은 보상이 없어요</p>}
        {g.gem > 0 && <Row icon="💎" label="다이아" value={`+${n(g.gem)}`} cls="text-sky-200" />}
        {g.box > 0 && <Row icon="📦" label="보급 상자" value={`+${n(g.box)}`} />}
        {g.dice > 0 && <Row icon={<Img k="dice" className="h-7 w-7" />} label="주사위" value={`+${n(g.dice)}`} />}
        {g.tax + g.taxBox > 0 && (
          <Row
            icon={<Img k="tax" className="h-7 w-7" />}
            label="길드 세금"
            value={[g.tax > 0 ? `💎 +${n(g.tax)}` : '', g.taxBox > 0 ? `📦 +${n(g.taxBox)}` : ''].filter(Boolean).join(' · ')}
            cls="text-emerald-300"
          />
        )}
        {g.titles.length > 0 && <p className="mt-2 text-[12px] font-bold text-[#f3d98b]">한정 칭호를 받았어요</p>}
        {missed > 0 && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-black/25 px-3 py-2 text-[11.5px] text-zinc-300">
            <span className="min-w-0 break-keep">길드가 없어 길드 보상을 받지 못했어요</span>
            <Link prefetch={false} href="/guild" className={`flex-none rounded-md px-2.5 py-1 text-[11px] font-extrabold ${XMAS.actBtn}`}>
              길드 가입
            </Link>
          </div>
        )}
      </ModalLayout>
    </ModalShell>
  );
}
