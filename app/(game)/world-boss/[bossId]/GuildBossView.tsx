'use client';

/**
 * 길드 토벌 월드보스(오두룡 카르나스, 0257·0258) 화면.
 * - 첫 화면(시안 v3 + 12-03 시안 PYfgr3Md): 보스 몸 위에서 머리 다섯을 직접 눌러 고른다. 오늘의 공격 · 고른 머리(급류 확률 곡선·순위별 보상·순위)
 *   · 우리 길드 공격(머리별·모든 날짜) · 길드 순위. 순위 줄은 여왕 순위 줄처럼 오른쪽 배경에 아바타(길드 줄은 가장 많이 넣은 길드원).
 *   마감 3시간 전부터 물안개 — 서버가 다른 길드 순위를 빼고 내려보내고, 화면은 그 자리를 흐르는 안개로 덮는다.
 * - 전투(12-03 시안 25mEBjKA): 공격 5타를 버튼으로 한 타씩 → 급류 '한 번 더'·'멈추기'. 한 타마다 서버에 저장(나가도 이어 친다).
 * 운영자 소환 사실은 쓰지 않는다.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';

import { BackFab } from '@/components/BackNav';
import { type FaceBox, meleeFaceCropStyle } from '@/components/faceCrop';
import { GearBasisToggle, useGearBasis } from '@/components/GearBasisToggle';
import { GuildBadge } from '@/components/GuildBadge';
import { ModalButton, ModalLayout } from '@/components/ModalLayout';
import { ModalShell } from '@/components/ModalShell';
import { useResourceToast } from '@/components/ResourceToast';
import * as haptic from '@/lib/game/haptic';
import { sounds } from '@/lib/game/sound';
import { GUILD_BASE_HITS, GUILD_EXTRA, GUILD_EXTRA_MAX, GUILD_PARTS, GUILD_PART_LABEL,
  GUILD_FOG_MS, GUILD_PART_LORE, GUILD_POOL_PER_PHASE, GUILD_RANK_WEIGHTS, GUILD_REC_BONUS, guildPiecePower, type GuildExtraHit, type GuildHit, type GuildPart, guildPartPhase, isCounter } from '@/lib/game/world-boss/guild';
import type { GuildRunState } from '@/lib/game/world-boss/guild-server';
import type { GuildAvatarOpt, GuildBossDetail, GuildOwnedPiece, GuildRef, GuildRunRow } from '@/lib/game/world-boss/guild-queries';
import { WEAK_SLOTS, type WeakSlot, avatarBonusOn } from '@/lib/game/world-boss/weak';
import { assetUrl } from '@/lib/asset-versions';
import { modalHistory } from '@/lib/ui/modal-history';

import { guildEquipAction, guildEquipBestAction, guildEquipRawBestAction, guildPickAvatarAction, guildStepAction } from '../actions';

// 숫자 — 여왕·불사조 화면과 같은 고정폭 굵은 글씨(12-04: 따로 쓰던 Black Han Sans가 이질감).
const NUM = { className: 'font-mono font-black tracking-tight' };

const PIX = { imageRendering: 'pixelated' as const };
/** 1~3위 — 여왕 순위·레이드와 같은 메달. */
const MEDAL = ['🥇', '🥈', '🥉'];
/** 머리 고유 색(12-04 사용자: F안 막대 경주) — 이름·막대·카드 테두리·추천 장비에 쓴다. */
const HEAD_COLOR: Record<GuildPart, string> = { crown: '#f5d76e', ice: '#a9d8ff', bolt: '#c9a8ff', stone: '#d9c9ac', wave: '#5fd3c6' };
const n = (v: number) => v.toLocaleString('ko-KR');
function man(v: number): string {
  if (v >= 1e8) {
    const m = Math.floor((v % 1e8) / 1e4);
    return `${Math.floor(v / 1e8)}억${m ? ` ${n(m)}만` : ''}`;
  }
  if (v >= 1e4) {
    const x = v / 1e4;
    return `${(x < 100 ? Math.round(x * 10) / 10 : Math.floor(x)).toLocaleString('ko-KR')}만`;
  }
  return n(v);
}
const PALETTE = ['#60a5fa', '#f472b6', '#fb923c', '#a3e635', '#facc15', '#c084fc', '#22d3ee', '#f87171'];
function colorOf(g: GuildRef | undefined, id: string): string {
  // 길드 대표색이 너무 어두우면(어두운 무대에서 막대·글자가 안 보임) 정해진 밝은 색으로.
  if (g?.emblemColor && /^#[0-9a-f]{6}$/i.test(g.emblemColor)) {
    const v = parseInt(g.emblemColor.slice(1), 16);
    const lum = (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
    if (lum >= 0.35) return g.emblemColor;
  }
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

// ── 그림 좌표(정지 그림 256px 기준) ─────────────────────────────────────────────
/** 누르는 영역 — 머리와 목(몸통 가운데는 누르지 않음). 테두리는 이 다각형이 아니라 머리별 윤곽선(그림이 배경과 맞닿는 곳)으로 그린다. */
const HIT: Record<GuildPart, [number, number][]> = {
  // 머리 + 목(몸통에 닿기 전까지) — 마스크(scripts 생성)와 같은 경계. 목 사이 어두운 경계선을 따라 나눠 서로 겹치지 않는다.
  ice: [[0, 80], [62, 80], [70, 114], [76, 122], [77, 150], [80, 166], [90, 176], [92, 194], [62, 198], [42, 184], [28, 166], [0, 166]],
  bolt: [[48, 40], [104, 40], [104, 88], [104, 166], [80, 168], [77, 150], [76, 122], [70, 114], [56, 112]],
  crown: [[100, 14], [156, 14], [152, 60], [150, 166], [104, 166], [104, 60]],
  stone: [[150, 52], [206, 52], [206, 114], [186, 118], [184, 166], [150, 166]],
  wave: [[194, 84], [256, 84], [256, 168], [206, 168], [202, 186], [186, 200], [162, 198], [166, 178], [182, 166], [184, 140], [188, 118]],
};
/** 표식 자리(아래 끝 가운데). */
const FLAG: Record<GuildPart, [number, number]> = { ice: [38, 80], bolt: [76, 42], crown: [129, 14], stone: [178, 54], wave: [220, 84] };
/** 머리 가운데 — 전투 효과·피해 숫자 자리. */
const CENTER: Record<GuildPart, [number, number]> = { ice: [38, 124], bolt: [80, 80], crown: [129, 58], stone: [178, 84], wave: [220, 124] };
const STAGE_H = 300;
const BOSS = 256;

function FloatingBar({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-24" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 mx-auto max-w-[390px]">
        <div className="bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent px-3 pt-6 pb-[calc(env(safe-area-inset-bottom)+72px+var(--chat-dock-h,0px))]">
          <div className="pointer-events-auto flex h-12 gap-2 [&>*]:shadow-[0_6px_18px_rgba(0,0,0,.55)]">{children}</div>
        </div>
      </div>
    </>
  );
}
const JADE_BTN = 'rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 text-[14px] font-black text-emerald-50 shadow-[inset_0_0_0_1px_rgba(253,230,138,.5)] active:scale-[.97] disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-800 disabled:text-slate-400 disabled:shadow-none disabled:active:scale-100';
function PrimaryButton({ children, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} className={`flex-[2] ${JADE_BTN} ${className}`}>
      {children}
    </button>
  );
}
function SecondaryButton({ children, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} className={`flex-1 rounded-xl border border-emerald-400/40 bg-slate-950 text-[13px] font-extrabold text-slate-200 disabled:text-slate-500 ${className}`}>
      {children}
    </button>
  );
}

/** 협곡 석판 판넬. */
function Tablet({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  // overflow-hidden — 마지막 줄(배경·막대)이 둥근 모서리 밖으로 넘치지 않게(12-04).
  return <div className={`wbg-tablet overflow-hidden rounded-xl px-3 py-2.5 ${className}`}>{children}</div>;
}
function remain(ms: number): string {
  const m = Math.ceil(ms / 60_000);
  if (m <= 0) return '곧 마감';
  const h = Math.floor(m / 60);
  return h > 0 ? `마감까지 ${h}시간 ${m % 60}분` : `마감까지 ${m}분`;
}

export type HydraFx = { idle: string; sprite: string; masks: Record<GuildPart, string>; outlines: Record<GuildPart, string> };

/** 무대 — 협곡(눌러 어둡게) + 전신 보스(대기 9프레임) + 고른 머리 테두리(마스크) + 표식 + 누르는 영역. */
function HydraStage({
  d,
  bgSrc,
  fx,
  sel,
  onPick,
  dimOthers = true,
  flags = true,
  fog = false,
  top,
  children,
}: {
  d: GuildBossDetail;
  bgSrc: string;
  fx: HydraFx;
  sel: GuildPart | null;
  onPick?: (p: GuildPart) => void;
  dimOthers?: boolean;
  flags?: boolean;
  fog?: boolean;
  top: React.ReactNode;
  children?: React.ReactNode;
}) {
  const ended = d.status !== 'active';
  const left = `calc(50% - ${BOSS / 2}px)`;
  // 머리 위에 올리면 그 머리만 부드럽게 밝힌다(고른 머리와 같은 마스크, 더 옅게) — 누르는 다각형을 칠하면 각져 보였다(12-04).
  const [hover, setHover] = useState<GuildPart | null>(null);
  return (
    <div className="relative overflow-hidden bg-slate-950" style={{ height: STAGE_H }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bgSrc} alt="" className="absolute inset-0 h-full w-full scale-[1.06] object-cover" style={{ ...PIX, filter: 'brightness(.5) saturate(.45)' }} />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,23,.65)_0%,transparent_24%,transparent_72%,rgba(2,6,23,.9)_100%)]" />
      <div className="absolute bottom-0" style={{ left, width: BOSS, height: BOSS }}>
        {/* 종료 뒤엔 보스 그림만 흐리게 — 머리 위 1위 길드·페이즈 표시는 또렷하게 둔다(12-05 사용자). */}
        <div className={`absolute inset-0 ${ended ? 'opacity-50 grayscale' : ''}`}>
          <div className={`wbg-idle wbg-fade absolute inset-0 transition-[filter] duration-200 ${sel && dimOthers ? 'wbg-dim' : 'wbg-lit'}`} style={{ backgroundImage: `url(${fx.idle})` }} />
          {sel ? (
            <>
              {/* 고른 머리 밝게(부드러운 마스크 — 목 아래로 흐려짐) */}
              <div key={`m${sel}`} className="wbg-idle wbg-mask absolute inset-0" style={{ backgroundImage: `url(${fx.idle})`, WebkitMaskImage: `url(${fx.masks[sel]})`, maskImage: `url(${fx.masks[sel]})` }} />
              {/* 금빛 윤곽선 — 그림이 배경과 맞닿는 곳만(정확한 테두리) */}
              <div key={`o${sel}`} className="wbg-idle wbg-outline absolute inset-0" style={{ backgroundImage: `url(${fx.outlines[sel]})` }} />
            </>
          ) : null}
          {hover && hover !== sel ? (
            <div key={`h${hover}`} className="wbg-idle wbg-mask wbg-hover pointer-events-none absolute inset-0" style={{ backgroundImage: `url(${fx.idle})`, WebkitMaskImage: `url(${fx.masks[hover]})`, maskImage: `url(${fx.masks[hover]})` }} />
          ) : null}
        </div>
        {flags
          ? GUILD_PARTS.map((p) => {
              const v = d.parts.find((x) => x.part === p)!;
              const top1 = v.standings[0]?.rank === 1 ? v.standings[0] : null;
              const g = top1 ? d.guilds[top1.guildId] : undefined;
              const [x, y] = FLAG[p];
              const on = sel === p;
              return (
                <div
                  key={p}
                  className={`pointer-events-none absolute z-[5] flex -translate-x-1/2 -translate-y-full items-center gap-[3px] whitespace-nowrap rounded-full border bg-slate-950/80 px-[5px] font-mono text-[9px] leading-[1.6] font-extrabold text-slate-100 transition-[color,transform] duration-200 ${
                    on ? 'scale-[1.15] border-amber-200 shadow-[0_0_10px_rgba(253,230,138,.6)]' : sel ? 'border-amber-200/25 !text-slate-400' : 'border-amber-200/45'
                  }`}
                  style={{ left: x, top: y }}
                >
                  {fog ? (
                    <span className="h-[6px] w-[6px] rounded-full bg-slate-400" />
                  ) : top1 && g?.emblemUrl ? (
                    <GuildBadge emblemUrl={g.emblemUrl} emblemColor={g.emblemColor} size={10} />
                  ) : top1 ? (
                    <span className="h-[6px] w-[6px] rounded-full" style={{ background: colorOf(g, top1.guildId) }} />
                  ) : null}
                  {fog ? <span className="max-w-[54px] truncate font-sans">???</span> : g ? <span className="max-w-[54px] truncate font-sans">{g.name}</span> : null}
                  <span className="text-emerald-300">{v.stage}페이즈</span>
                </div>
              );
            })
          : null}
        {onPick ? (
          <svg viewBox="0 0 256 256" className="absolute inset-0 z-[6] h-full w-full" aria-label="공격할 머리 고르기">
            {GUILD_PARTS.map((p) => (
              <polygon
                key={p}
                points={HIT[p].map(([x, y]) => `${x},${y}`).join(' ')}
                role="button"
                aria-label={GUILD_PART_LABEL[p].name}
                className="cursor-pointer fill-transparent outline-none"
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover((h) => (h === p ? null : h))}
                onClick={() => onPick(p)}
              />
            ))}
          </svg>
        ) : null}
        {children}
      </div>
      {fog ? <FogLayer className="z-[6]" /> : null}
      {top}
    </div>
  );
}

/** 흐르는 물안개 — SVG 난류 무늬를 천천히 움직인다(그림 파일 없이). */
function FogLayer({ className = '', strength = 0.55 }: { className?: string; strength?: number }) {
  const id = `wbgfog${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} preserveAspectRatio="none" viewBox="0 0 390 400" aria-hidden>
      <defs>
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.007 0.022" numOctaves={3} seed={4}>
            <animate attributeName="baseFrequency" dur="18s" values="0.007 0.022;0.0083 0.026;0.007 0.022" repeatCount="indefinite" />
          </feTurbulence>
          <feColorMatrix type="matrix" values={`0 0 0 0 .89  0 0 0 0 .91  0 0 0 0 .94  0 0 0 ${strength * 2.4} -${strength * 0.95}`} />
        </filter>
      </defs>
      <rect width="430" height="400" filter={`url(#${id})`}>
        <animate attributeName="x" dur="25s" values="0;-24;0" repeatCount="indefinite" />
      </rect>
    </svg>
  );
}

type Me = NonNullable<GuildBossDetail['me']>;

export function GuildBossView({ detail, bgSrc, fx, bossName }: { detail: GuildBossDetail; bgSrc: string; fx: HydraFx; bossName: string }) {
  const router = useRouter();
  const { showError } = useResourceToast();
  const [view, setView] = useState<'board' | 'prep' | 'battle' | 'replay'>('board');
  const [replayRun, setReplayRun] = useState<GuildRunState | null>(null);
  // 장착·아바타 낙관적 갱신 — 액션 응답이 새 상세를 실어 오면(base가 바뀌면) 버린다.
  const [meOpt, setMeOpt] = useState<{ base: Me; v: Me } | null>(null);
  const d = detail;
  const me = meOpt && detail.me && meOpt.base === detail.me ? meOpt.v : detail.me;
  // 진행 중인 공격(하다 나왔으면) — 보스마다 2번, 날짜 무관(12-04).
  const today = me?.current ?? null;
  const active = d.status === 'active';
  // 처음엔 아무 머리도 고르지 않는다(실수로 공격하지 않게) — 공격을 하다 나왔으면 그 머리.
  const [sel, setSel] = useState<GuildPart | null>(today && today.status !== 'done' ? today.part : null);
  const [sheet, setSheet] = useState<'reward' | 'parts' | 'records' | 'gear' | 'avatar' | null>(null);
  const [gearSlot, setGearSlot] = useState<WeakSlot>('weapon');
  const [, start] = useTransition();

  // 휴대폰 뒤로가기 — 준비·전투·다시보기에서 첫 화면으로(한 타마다 저장돼 있어 그대로 나와도 된다).
  // 다시보기는 기록을 바꾸지 않아 다시 읽을 필요가 없다.
  const onHardBack = useRef<() => boolean>(() => false);
  useEffect(() => {
    onHardBack.current = () => {
      const wasReplay = view === 'replay';
      setView('board');
      if (!wasReplay) router.refresh();
      return false;
    };
  }, [router, view]);
  const inSub = view !== 'board';
  // 머리를 고른 상태도 한 칸(12-04 사용자: 뒤로가기가 어색함) — 뒤로가기는 먼저 머리 상세를 닫고, 그다음 화면을 떠난다.
  const hasSel = sel !== null;
  useEffect(() => {
    if (!hasSel) return;
    const h = modalHistory.open(() => setSel(null));
    return () => h.release();
  }, [hasSel]);
  // 첫 화면 위치 기억 — 준비·전투·다시보기에서 돌아오면 누르기 전 자리(목록 아래 등)로 돌아간다. 들어갈 땐 무대부터.
  const rootRef = useRef<HTMLDivElement>(null);
  const saved = useRef<{ y: number; els: [HTMLElement, number][] } | null>(null);
  function enter(v: 'prep' | 'battle' | 'replay') {
    if (view === 'board') {
      const els: [HTMLElement, number][] = [];
      for (let el = rootRef.current?.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) els.push([el, el.scrollTop]);
      saved.current = { y: window.scrollY, els };
    }
    setView(v);
  }
  useEffect(() => {
    if (view === 'board') {
      const sv = saved.current;
      saved.current = null;
      if (sv)
        requestAnimationFrame(() => {
          window.scrollTo(0, sv.y);
          for (const [el, t] of sv.els) el.scrollTop = t;
        });
      return;
    }
    window.scrollTo(0, 0);
    for (let el = rootRef.current?.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) el.scrollTop = 0;
  }, [view]);
  useEffect(() => {
    if (!inSub) return;
    let h: ReturnType<typeof modalHistory.open> | null = null;
    let alive = true;
    const arm = () => {
      h = modalHistory.open(() => {
        if (onHardBack.current()) setTimeout(() => alive && arm(), 0);
      });
    };
    arm();
    return () => {
      alive = false;
      h?.release();
    };
  }, [inSub]);

  function pick(p: GuildPart) {
    haptic.tap();
    setSel((cur) => (cur === p ? null : p));
  }
  /** 낙관적 실행(여왕과 같다) — 먼저 바꿔 보이고, 실패하면 직전 상태로 되돌린다. */
  function optimistic(next: Me, call: () => Promise<{ status: string; message?: string }>, onOk?: () => void) {
    const base = detail.me;
    if (!base) return;
    const before = meOpt;
    setMeOpt({ base, v: next });
    start(async () => {
      const r = await call().catch(() => ({ status: 'error', message: '연결이 끊겨 바꾸지 못했어요. 다시 시도해 주세요.' }));
      if (r.status !== 'success') {
        setMeOpt(before);
        showError(r.message ?? '지금은 처리할 수 없어요.');
        return;
      }
      onOk?.();
    });
  }
  const rec = recSetOf(sel ? d.parts.find((x) => x.part === sel) : undefined, d.avatarLegacy);
  function equipBest() {
    if (!me || !sel) return;
    const b = bestOverall(me, rec);
    optimistic(meWith(me, b.picks, b.id, rec), () => guildEquipBestAction(d.id, sel));
  }
  /** 장비만 추천 장착(#747) — 아바타 효과를 뺀 가장 센 장비로. create면 장착 뒤 아바타 만들기로(아바타는 장착 장비로 만들어진다). */
  function equipRawBest(create: boolean) {
    if (!me || !sel) return;
    const b = bestFor(me.owned, null, rec);
    const changed = WEAK_SLOTS.some((sl) => b.picks[sl] && !b.picks[sl]!.on);
    if (!changed) {
      if (create) router.push('/me/create');
      return;
    }
    optimistic(meWith(me, b.picks, null, rec), () => guildEquipRawBestAction(d.id, sel), create ? () => router.push('/me/create') : undefined);
  }
  function equipOne(ueid: string) {
    if (!me) return;
    const it = me.owned.find((x) => x.ueid === ueid);
    if (!it || it.on) return;
    const picks = { ...equippedPicks(me), [it.slot]: it };
    optimistic(meWith(me, picks, null, rec), () => guildEquipAction(d.id, ueid));
  }
  function pickAvatar(id: string) {
    if (!me) return;
    const av = me.avatars.find((a) => a.id === id);
    if (!av || av.active) return;
    setSheet(null);
    optimistic(meWith(me, bestFor(me.owned, av.keys, rec).picks, id, rec), () => guildPickAvatarAction(d.id, id, sel ?? undefined));
  }
  function closeBattle() {
    setView('board');
    router.refresh();
  }

  const battlePart: GuildPart | null = today && today.status !== 'done' ? today.part : sel;
  let cta: React.ReactNode;
  if (!active) cta = <PrimaryButton disabled>{d.status === 'settling' ? '정산 중' : '토벌 종료'}</PrimaryButton>;
  else if (!me) cta = <PrimaryButton disabled>로그인이 필요해요</PrimaryButton>;
  else if (today) cta = <PrimaryButton onClick={() => enter('battle')}>{`이어서 공격 · ${GUILD_PART_LABEL[today.part].name}`}</PrimaryButton>;
  else if (!me.guildId) cta = <PrimaryButton disabled>길드에 가입하면 공격할 수 있어요</PrimaryButton>;
  else if (me.attacksLeft <= 0) cta = <PrimaryButton disabled>공격 기회를 모두 썼어요</PrimaryButton>;
  else if (!sel) cta = <PrimaryButton disabled>공격할 머리를 골라 주세요</PrimaryButton>;
  else cta = <PrimaryButton onClick={() => enter('prep')}>{`${GUILD_PART_LABEL[sel].name} 공격`}</PrimaryButton>;

  return (
    <div ref={rootRef} className="pb-2">
      {view === 'board' && (
        <>
          <HydraStage
            d={d}
            bgSrc={bgSrc}
            fx={fx}
            sel={sel}
            fog={d.fogged}
            onPick={pick} // 끝난 뒤에도 머리를 눌러 최종 순위를 본다(공격 버튼만 막힌다)
            top={<BoardTop d={d} bossName={bossName} onReward={() => setSheet('reward')} onParts={() => setSheet('parts')} onRecords={me && me.history.length > 0 ? () => setSheet('records') : null} />}
          />
          <div className="space-y-5 pt-3">
            {active && !d.fogged ? <FogNotice leaveAt={d.leaveAt} /> : null}
            {sel ? (
              <>
                <PartPanel d={d} sel={sel} onAll={() => setSel(null)} />
                <GuildRunsList
                  rows={d.guildRuns.filter((r) => r.part === sel)}
                  onReplay={(run) => {
                    setReplayRun(run);
                    enter('replay');
                  }}
                />
              </>
            ) : (
              <>
                {d.status === 'left' ? <EndedCard d={d} /> : null}
                <HeadList d={d} onPick={pick} />
              </>
            )}
          </div>
          <FloatingBar>{cta}</FloatingBar>
        </>
      )}
      {view === 'prep' && sel && me ? (
        <Prep
          d={d}
          me={me}
          part={sel}
          bgSrc={bgSrc}
          onBack={() => setView('board')}
          onEquipBest={equipBest}
          onRawBest={equipRawBest}
          onSlot={(s) => {
            setGearSlot(s);
            setSheet('gear');
          }}
          onAvatar={() => setSheet('avatar')}
          onParts={() => setSheet('parts')}
          onGo={() => enter('battle')}
        />
      ) : null}
      {view === 'battle' && battlePart ? <Battle d={d} part={battlePart} initial={today && today.status !== 'done' ? today : null} bgSrc={bgSrc} fx={fx} onExit={closeBattle} /> : null}
      {view === 'replay' && replayRun ? <Battle key={replayRun.id} d={d} part={replayRun.part} initial={null} replay={replayRun} bgSrc={bgSrc} fx={fx} onExit={() => setView('board')} /> : null}
      {sheet === 'reward' && <RewardSheet d={d} onClose={() => setSheet(null)} />}
      {sheet === 'parts' && <PartsSheet onClose={() => setSheet(null)} />}
      {sheet === 'records' && me && <RecordsSheet history={me.history} onClose={() => setSheet(null)} />}
      {sheet === 'gear' && me && <GearSheet me={me} rec={rec} slot={gearSlot} onSlot={setGearSlot} onEquip={equipOne} onClose={() => setSheet(null)} />}
      {sheet === 'avatar' && me && <AvatarSheet me={me} rec={rec} onPick={pickAvatar} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ── 첫 화면 ─────────────────────────────────────────────────────────────────

/** 물안개 예고(12-04 사용자 제안 채택) — 물안개 1시간 전부터 첫 화면 위에 띠. 물안개가 끼면 무대가 직접 보여 줘서 띠는 없다. */
const FOG_NOTICE_MS = 60 * 60 * 1000;
function FogNotice({ leaveAt }: { leaveAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  const left = new Date(leaveAt).getTime() - GUILD_FOG_MS - now;
  if (left <= 0 || left > FOG_NOTICE_MS) return null;
  const min = Math.max(1, Math.ceil(left / 60_000));
  return (
    <div className="relative mx-3 overflow-hidden rounded-xl border border-slate-500/40 bg-slate-800/60 px-3 py-2">
      <FogLayer strength={0.35} />
      <div className="relative flex items-baseline gap-2">
        <b className="shrink-0 text-[13px] text-slate-50">물안개까지 {min}분</b>
        <span className="min-w-0 text-[11.5px] text-slate-300 break-keep">물안개가 끼면 마감 때까지 순위가 가려져요</span>
      </div>
    </div>
  );
}

function BoardTop({ d, bossName, onReward, onParts, onRecords }: { d: GuildBossDetail; bossName: string; onReward: () => void; onParts: () => void; onRecords: (() => void) | null }) {
  const active = d.status === 'active';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // 여왕·불사조 히어로와 같은 배치(12-04): 왼쪽 위 이름·구역, 오른쪽 위 안내 알약, 아래 줄 큰 숫자(누적 보상)·남은 시간.
  const pill = 'rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-50';
  return (
    <>
      <BackFab fallback="/guild/map" className="absolute top-3 left-3 z-10" />
      <div className="pointer-events-none absolute top-3 right-[92px] left-[52px] z-[7] flex flex-col">
        <span className="flex items-center gap-1.5">
          <span className={`rounded-[4px] px-1 text-[9px] leading-[1.5] font-extrabold ${active ? 'bg-emerald-700/90 text-emerald-50' : 'bg-slate-700 text-slate-200'}`}>{active ? '길드 토벌' : '토벌 종료'}</span>
          <h1 className="truncate text-[17px] font-extrabold text-slate-100 [text-shadow:0_1px_3px_#000]">{bossName}</h1>
        </span>
        <span className="text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">{d.zoneName}</span>
      </div>
      <div className="absolute top-3 right-3 z-[8] flex flex-col items-end gap-1">
        <button type="button" onClick={onReward} className={pill}>
          보상 안내
        </button>
        <button type="button" onClick={onParts} className={pill}>
          머리 안내
        </button>
        {onRecords ? (
          <button type="button" onClick={onRecords} className="rounded-full border border-amber-300/60 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-100">
            내 기록
          </button>
        ) : null}
      </div>
      <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-[8] flex items-end justify-between gap-2">
        <span className="flex flex-col">
          <span className="text-[10.5px] text-slate-300 [text-shadow:0_1px_2px_#000]">{active ? '누적 보상' : '최종 보상'}</span>
          <b className={`text-[24px] leading-none font-black [text-shadow:0_1px_3px_#000] ${active ? 'text-emerald-300' : 'text-slate-300'}`}>
            💎{n(d.pool.diamond)} <span className="text-[16px] text-slate-100">📦{n(d.pool.boxes)}</span>
          </b>
        </span>
        <span className={`text-[10.5px] [text-shadow:0_1px_2px_#000] ${d.fogged ? 'font-bold text-slate-100' : 'text-slate-300'}`}>
          {active ? remain(new Date(d.leaveAt).getTime() - now) : d.status === 'settling' ? '정산 중' : '토벌 종료'}
        </span>
      </div>
    </>
  );
}

const sumBase = (r: GuildRunState) => r.base.reduce((a, h) => a + h.d, 0);
const extraHits = (r: { extra: GuildExtraHit[] }) => r.extra.filter((h) => !isCounter(h));

function endText(ended: GuildRunState['ended'], extraDone: number): string {
  if (ended === 'counter') return `급류 ${extraDone + 1}타째에 반격을 맞았어요`;
  if (ended === 'max') return '급류 10타를 끝까지 쳤어요';
  if (ended === 'midnight' || ended === 'settle') return extraDone ? `급류 ${extraDone}타까지 · 쌓인 피해 확정` : '공격이 확정됐어요';
  return extraDone ? `급류 ${extraDone}타에서 멈췄어요` : '급류 없이 끝냈어요';
}

/** 공격 5타·급류 10타 진행 칸(초록·하늘·회색 빗나감·빨강 반격). */
function PipStrip({ base, extra, vertical = false }: { base: number; extra: readonly GuildExtraHit[]; vertical?: boolean }) {
  const pip = 'h-[6px] w-[6px] rounded-[1.5px]';
  return (
    <span className={`flex items-center gap-[2px] ${vertical ? 'shrink-0' : 'mt-1'}`} aria-hidden>
      {Array.from({ length: GUILD_BASE_HITS }, (_, i) => (
        <i key={`b${i}`} className={`${pip} ${i < base ? 'bg-emerald-500' : 'bg-slate-800'}`} />
      ))}
      <i className="w-[3px]" />
      {Array.from({ length: GUILD_EXTRA_MAX }, (_, i) => {
        const h = extra[i];
        return <i key={`e${i}`} className={`${pip} ${!h ? 'bg-slate-800' : isCounter(h) ? 'bg-red-500' : h.r === 'miss' ? 'bg-slate-500' : 'bg-cyan-400'}`} />;
      })}
    </span>
  );
}

const riskColor = (p: number) => (p >= 0.8 ? '#5eead4' : p >= 0.6 ? '#fcd34d' : '#f87171');

function PartPanel({ d, sel, onAll }: { d: GuildBossDetail; sel: GuildPart; onAll: () => void }) {
  const v = d.parts.find((p) => p.part === sel)!;
  const gid = d.me?.guildId ?? null;
  const c = HEAD_COLOR[sel];
  // 물안개엔 우리 줄만 남아 1위처럼 꽉 차 보이지 않게 — 막대는 이 머리 누적 중 우리 몫.
  const max = d.fogged ? Math.max(1, v.total) : Math.max(1, ...v.standings.map((s) => s.damage));
  const [recOpen, setRecOpen] = useState(false);
  return (
    <div className="px-3">
      <div className="overflow-hidden rounded-xl border bg-[#17191e]" style={headCardStyle(sel)}>
        <HeadHead
          v={v}
          mine={myRunsOn(d, sel)}
          right={
            <button type="button" onClick={onAll} className="shrink-0 rounded-full border border-slate-600 bg-black/30 px-2 py-0.5 text-[10.5px] font-bold text-slate-200">
              머리 전체
            </button>
          }
        />
        {/* 추천 장비(12-04) — 중요도가 낮아 한 줄로 접어 둔다(12-04 사용자). 펼치면 부위별 5개. 공격 준비 화면에도 있다. */}
        {WEAK_SLOTS.some((sl) => v.rec[sl].length > 0) ? (
          <div className="mx-2 mt-2 rounded-lg bg-black/25">
            <button type="button" onClick={() => setRecOpen((x) => !x)} aria-expanded={recOpen} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[11px]">
              <b className="shrink-0 text-slate-200">추천 장비</b>
              <span className="min-w-0 flex-1 truncate text-teal-300/90">장착하면 그 부위 +{Math.round(GUILD_REC_BONUS * 100)}%</span>
              <span className="shrink-0 text-slate-400">{recOpen ? '접기 ▴' : '보기 ▾'}</span>
            </button>
            {recOpen ? (
              <div className="px-2.5 pb-2">
                {WEAK_SLOTS.map((sl) => (
                  <div key={sl} className="mt-1 flex items-center gap-1.5 first:mt-0">
                    <span className="w-[38px] flex-none text-[10.5px] text-slate-400">{SLOT_KO[sl]}</span>
                    {v.rec[sl].map((it) => (
                      <span key={it.code} title={it.name} className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-md border border-teal-700/60 bg-slate-950/70">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {it.src ? <img src={it.src} alt={it.name} className="h-[20px] w-[20px]" style={PIX} /> : null}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-baseline justify-between px-3 pt-3 pb-1.5 text-[11px]">
          <b className="text-slate-200">순위</b>
          {d.status === 'left' ? <span className="text-slate-400">최종</span> : null}
        </div>
        <div className="flex flex-col gap-1 px-2 pb-2.5">
          {v.standings.length === 0 && v.hidden === 0 ? <span className="px-1 py-1.5 text-[12px] text-slate-400">아직 아무 길드도 공격하지 않았어요</span> : null}
          {v.standings.map((s) =>
            d.fogged || s.rank == null ? (
              <RaceRow key={s.guildId} rank={99} place={d.fogged ? '?' : '-'} g={d.guilds[s.guildId]} me={s.guildId === gid} damage={s.damage} max={max} color={c} dim={!d.fogged} />
            ) : (
              <RaceRow key={s.guildId} rank={s.rank} place={s.rank <= 3 ? MEDAL[s.rank - 1]! : String(s.rank)} g={d.guilds[s.guildId]} me={s.guildId === gid} damage={s.damage} max={max} color={c} prize={v.prize[s.rank - 1]} />
            ),
          )}
          {d.fogged && v.hidden > 0 ? (
            <ul className="overflow-hidden rounded-lg">
              <FogRows count={v.hidden} />
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** 물안개에 묻힌 줄 — 몇 길드가 있는지만 보인다. */
function FogRows({ count }: { count: number }) {
  return (
    <li className="relative overflow-hidden" aria-label={`물안개에 가려진 길드 ${count}곳`}>
      {Array.from({ length: Math.min(count, 5) }, (_, i) => (
        <div key={i} className="flex h-[44px] items-center gap-2.5 border-b border-slate-800/70 px-3">
          <span className="w-6 text-center font-mono text-[13px] font-extrabold text-slate-500">?</span>
          <span className="h-3 w-[46%] rounded bg-slate-500/30 blur-[3px]" />
          <span className="ml-auto h-3 w-16 rounded bg-slate-500/25 blur-[3px]" />
        </div>
      ))}
      <FogLayer strength={0.7} />
      {count > 5 ? <div className="absolute right-3 bottom-1 text-[10px] text-slate-300">외 {count - 5}곳</div> : null}
    </li>
  );
}

/** 등수별 배경 틴트 — 여왕·대난투 순위 줄과 같은 방식(금·은·동, 우리는 옥빛). 오른쪽 아바타를 덮지 않게 좌→우. */
function rowTint(rank: number | null, me: boolean): string {
  if (rank === 1) return 'from-amber-400/30 via-amber-500/10';
  if (rank === 2) return 'from-slate-300/25 via-slate-300/8';
  if (rank === 3) return 'from-orange-600/25 via-orange-700/8';
  return me ? 'from-emerald-500/30 via-emerald-500/8' : 'from-slate-400/10 via-transparent';
}
function rowAccent(rank: number | null, me: boolean): string {
  if (rank === 1) return 'text-amber-200';
  if (rank === 2) return 'text-slate-100';
  if (rank === 3) return 'text-orange-200';
  return me ? 'text-emerald-200' : 'text-slate-300';
}

/** 순위 한 줄 — 여왕 순위 줄과 같은 구성(오른쪽 배경 얼굴 + 좌→우 틴트·암막, 등수 | 구분선 | 이름·작은 줄 | 오른쪽 값, 아래 가장자리 막대). */
function AvatarRow({
  rank,
  placeLabel,
  placeSmall = false,
  me,
  avatar,
  faceBox,
  emblem = null,
  name,
  sub,
  extra,
  right,
  bar,
  barColor,
  onClick,
}: {
  rank: number | null;
  placeLabel: React.ReactNode;
  /** 날짜처럼 긴 왼쪽 칸 — 작은 글씨. */
  placeSmall?: boolean;
  me: boolean;
  avatar: string | null;
  faceBox: FaceBox | null;
  /** 길드 줄 — 오른쪽 배경에 아바타 대신 길드 문양을 크게(12-04 사용자). */
  emblem?: GuildRef | null;
  name: React.ReactNode;
  sub?: React.ReactNode;
  extra?: React.ReactNode;
  right: React.ReactNode;
  bar?: number;
  barColor?: string;
  onClick?: () => void;
}) {
  const sh = 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]';
  return (
    <li
      className={`relative flex min-h-[52px] items-center overflow-hidden border-b border-slate-800/70 px-3 py-1.5 ${onClick ? 'cursor-pointer active:bg-white/5' : ''}`}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick()) : undefined}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {emblem?.emblemUrl ? (
        <div className="pointer-events-none absolute inset-y-0 right-14 flex items-center">
          <GuildBadge emblemUrl={emblem.emblemUrl} emblemColor={emblem.emblemColor} size={46} />
        </div>
      ) : avatar ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-36">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatar} alt="" aria-hidden loading="lazy" decoding="async" className="absolute inset-0 h-full w-full" style={meleeFaceCropStyle(faceBox)} />
        </div>
      ) : null}
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${rowTint(rank, me)} to-transparent`} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/70 to-transparent" />
      <div className="relative z-10 flex w-full items-center gap-2.5">
        <span className={`shrink-0 text-center ${sh} ${rowAccent(rank, me)} ${placeSmall ? 'w-8 text-[10.5px] font-bold' : `w-6 ${NUM.className} text-[15px]`}`}>{placeLabel}</span>
        <div className="w-px shrink-0 self-stretch bg-slate-700/60" />
        <div className="min-w-0 flex-1">
          {name}
          {sub ? <div className={`truncate text-[10px] leading-tight text-slate-300 ${sh}`}>{sub}</div> : null}
          {extra}
        </div>
        <div className={`shrink-0 text-right ${sh}`}>{right}</div>
      </div>
      {bar != null ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[2px] bg-black/40">
          <span className="block h-full" style={{ width: `${Math.max(1, Math.min(100, bar))}%`, background: barColor ?? '#2dd4bf' }} />
        </span>
      ) : null}
    </li>
  );
}

/** 다시보기 머리말 — 목록과 같은 '첫 번째 공격' 표기. */
function runLabel(d: GuildBossDetail, id: string): string {
  const n = d.guildRuns.find((r) => r.id === id)?.runNo ?? 1;
  return `${n === 1 ? '첫 번째' : n === 2 ? '두 번째' : `${n}번째`} 공격`;
}

function statusText(r: GuildRunRow): string {
  if (r.status === 'base') return `공격 ${r.baseDone}/${GUILD_BASE_HITS} 진행 중`;
  if (r.status === 'push') return `급류 ${r.extraDone}타 진행 중`;
  return endText(r.ended, r.extraDone);
}


/** 우리 길드 공격 — 고른 머리 하나, 이 보스의 모든 날짜(12-03 사용자). */
function GuildRunsList({ rows, onReplay }: { rows: GuildRunRow[]; onReplay: (run: GuildRunState) => void }) {
  const total = rows.reduce((a, r) => a + r.banked + r.pending, 0);
  // 정렬(12-04 사용자) — 최근순(기본)·피해순. 피해순에서 진행 중인 공격은 피해가 아직 정해지지 않아 맨 위에 따로 둔다.
  const [order, setOrder] = useState<'time' | 'dmg'>('time');
  const list = [...rows].sort((a, b) =>
    order === 'time' ? b.at - a.at : Number(b.status !== 'done') - Number(a.status !== 'done') || b.banked + b.pending - (a.banked + a.pending) || b.at - a.at,
  );
  return (
    <Tablet className="!px-0 !pb-0">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0 leading-none">
          <b className="text-[14px] font-extrabold text-slate-100">우리 길드 공격</b>
          {rows.length ? (
            <div className="mt-1 text-[10.5px] text-slate-400">
              {rows.length}회 · 합계 {man(total)}
            </div>
          ) : null}
        </div>
        {rows.length > 1 ? (
          <div role="group" aria-label="정렬" className="flex shrink-0 rounded-lg border border-slate-700/70 bg-slate-950/60 p-0.5">
            {(
              [
                ['time', '최근순'],
                ['dmg', '피해순'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={order === k}
                onClick={() => setOrder(k)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold ${order === k ? 'bg-emerald-800 text-emerald-50 ring-1 ring-emerald-400/45 ring-inset' : 'text-slate-400'}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="border-t border-slate-800/80">
        {rows.length === 0 ? <li className="flex h-[44px] items-center justify-center text-[11.5px] text-slate-500">아직 이 머리를 친 길드원이 없어요</li> : null}
        {list.map((r) => {
          const live = r.status !== 'done';
          return (
            <AvatarRow
              key={r.id}
              rank={null}
              placeLabel={r.runNo === 1 ? '첫 번째' : r.runNo === 2 ? '두 번째' : `${r.runNo}번째`}
              placeSmall
              me={r.me}
              avatar={r.avatar}
              faceBox={r.faceBox}
              name={
                <span className="flex min-w-0 items-center gap-1">
                  <b className="min-w-0 truncate text-[12.5px] font-extrabold text-slate-50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{r.nickname}</b>
                  {r.me ? <span className="shrink-0 rounded bg-emerald-500/30 px-1 text-[8.5px] font-black text-emerald-200">나</span> : null}
                  {live ? <span className="wbg-live h-[6px] w-[6px] shrink-0 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" aria-label="진행 중" /> : null}
                </span>
              }
              sub={<span className={r.ended === 'counter' ? 'text-red-300' : live ? 'text-cyan-200' : ''}>{statusText(r)}</span>}
              extra={<PipStrip base={r.baseDone} extra={Array.from({ length: r.extraDone + (r.ended === 'counter' ? 1 : 0) }, (_, i) => (i < r.extraDone ? ({ d: 1, c: false, r: null } as GuildHit) : ({ x: true } as const)))} />}
              right={
                // 줄 높이를 모든 줄에서 같게(12-04 사용자) — 다시보기 칸이 있어도 없어도 오른쪽 칸 높이는 고정.
                <div className="flex h-[34px] flex-col items-end justify-center">
                  <div className={`${NUM.className} text-[13px] leading-none text-slate-50`}>{man(r.banked + r.pending)}</div>
                  {r.replay ? (
                    <button
                      type="button"
                      onClick={() => onReplay(r.replay!)}
                      className="pointer-events-auto mt-[4px] inline-flex h-[17px] items-center gap-[3px] rounded-md border border-emerald-400/50 bg-emerald-950/75 px-[7px] text-[10px] leading-none font-extrabold text-emerald-200 active:scale-[.97]"
                    >
                      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
                        <path d="M1 .5 7 4 1 7.5Z" fill="currentColor" />
                      </svg>
                      다시보기
                    </button>
                  ) : null}
                </div>
              }
            />
          );
        })}
      </ul>
    </Tablet>
  );
}

/** 순위 한 줄(머리 목록·고른 머리 공용) — 머리 색 막대(1위 대비 피해) 위에 등수·문양·이름·피해·지금 기준 보상. */
function RaceRow({ rank, place, g, me, damage, max, color, prize, dim = false }: { rank: number; place: string; g: GuildRef | undefined; me: boolean; damage: number; max: number; color: string; prize?: { diamond: number; boxes: number }; dim?: boolean }) {
  const alpha = rank === 1 ? '59' : rank === 2 ? '3d' : rank === 3 ? '2b' : '1f';
  // 길드 문양을 아바타 순위 줄처럼 크게 배경으로(12-04 사용자: 길드명·문양 강조) — 이름 뒤에 깔고 오른쪽으로 갈수록 흐려진다.
  return (
    <span className="relative flex h-[40px] items-center overflow-hidden rounded-lg bg-black/30">
      <span className="absolute inset-y-0 left-0 rounded-lg" style={{ width: `${Math.max(6, Math.round((damage / Math.max(1, max)) * 100))}%`, background: `${color}${alpha}` }} />
      {g?.emblemUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={g.emblemUrl}
          alt=""
          aria-hidden
          loading="lazy"
          className="pointer-events-none absolute top-1/2 left-[24px] h-[64px] w-[64px] -translate-y-1/2 object-contain drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
          style={PIX}
        />
      ) : null}
      {me ? <span className="absolute inset-0 rounded-lg ring-1 ring-emerald-400/70 ring-inset" /> : null}
      <span className="relative flex w-full items-center gap-1.5 px-2">
        <span className={`w-5 shrink-0 text-center ${rank <= 3 && !dim ? 'text-[14px]' : 'text-[12px] font-extrabold text-slate-300'} drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]`}>{place}</span>
        {/* 문양이 있으면 큰 배경 문양이 작은 문양 자리를 맡는다(겹쳐 보이지 않게) — 이름은 문양 오른쪽 절반 위에서 시작. */}
        {g?.emblemUrl ? (
          <span className="w-[46px] shrink-0" />
        ) : (
          <svg width={20} height={20} viewBox="0 0 16 16" aria-hidden className="shrink-0" style={{ color: g?.emblemColor ?? '#a5b4fc' }}>
            <path d="M8 1.2 2.6 3.1v5.2c0 3 2.3 5.4 5.4 6.5 3.1-1.1 5.4-3.5 5.4-6.5V3.1L8 1.2Z" fill="currentColor" />
          </svg>
        )}
        <span className={`min-w-0 flex-1 truncate text-[14.5px] font-black tracking-tight [text-shadow:0_1px_3px_#000,0_0_6px_rgba(0,0,0,.6)] ${me ? 'text-emerald-200' : 'text-white'}`}>{g?.name ?? '사라진 길드'}</span>
        {me ? <span className="shrink-0 rounded bg-emerald-500/35 px-1 text-[9px] font-black text-emerald-50">우리</span> : null}
        <span className="shrink-0 text-[13px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{man(damage)}</span>
        {prize ? (
          <span className="w-[86px] shrink-0 text-right text-[11px] leading-tight font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            <span className="text-sky-200">💎{n(prize.diamond)}</span> <span className="text-amber-100">📦{n(prize.boxes)}</span>
          </span>
        ) : dim ? (
          <span className="w-[86px] shrink-0 text-right text-[10.5px] text-slate-400">순위 밖</span>
        ) : null}
      </span>
    </span>
  );
}

/** 머리 카드 머리말 — 이름·페이즈·누적, 설명·다음 페이즈 막대(머리 목록·고른 머리 공용). */
/** 내가 이 머리를 친 공격 — '첫 번째'·'두 번째'(12-04 사용자: 내가 어디를 쳤는지 안내). */
function myRunsOn(d: GuildBossDetail, part: GuildPart): string | null {
  const ns = d.guildRuns
    .filter((r) => r.me && r.part === part)
    .map((r) => r.runNo)
    .sort((a, b) => a - b);
  if (ns.length === 0) return null;
  const ko = (n: number) => (n === 1 ? '첫' : n === 2 ? '두' : String(n));
  // 두 번 다 친 머리는 '첫·두 번째'로 줄인다 — 머리 상세 위쪽에서 '머리 전체' 버튼과 한 줄에 들어가게(12-05 검수).
  return ns.length > 1 ? `${ns.map(ko).join('·')} 번째` : `${ko(ns[0]!)} 번째 공격`;
}

function HeadHead({ v, mine, right }: { v: GuildBossDetail['parts'][number]; mine: string | null; right: React.ReactNode }) {
  // 설명·다음 페이즈까지 남은 양은 빼고 이름·페이즈·누적만(12-04 사용자: 깔끔하게). 머리 설명은 머리 안내·전투 화면에.
  return (
    <span className="flex items-center gap-1.5 px-3 pt-2.5">
      <b className="shrink-0 text-[14.5px] font-extrabold" style={{ color: HEAD_COLOR[v.part] }}>
        {GUILD_PART_LABEL[v.part].name}
      </b>
      <span className="shrink-0 rounded-md bg-white/[.07] px-1.5 py-px text-[11px] font-bold text-slate-100">{v.stage}페이즈</span>
      {mine ? <span className="min-w-0 truncate rounded-md bg-emerald-500/20 px-1.5 py-px text-[10.5px] font-extrabold text-emerald-200 ring-1 ring-emerald-400/40">{mine}</span> : null}
      <span className="ml-auto shrink-0 text-[11px] text-slate-400">
        누적 <b className="text-[12px] text-slate-100">{man(v.total)}</b>
      </span>
      {right}
    </span>
  );
}

const headCardStyle = (part: GuildPart) => ({ borderColor: `${HEAD_COLOR[part]}40`, backgroundImage: `linear-gradient(135deg, ${HEAD_COLOR[part]}1f, transparent 45%)` });

function HeadList({ d, onPick }: { d: GuildBossDetail; onPick: (p: GuildPart) => void }) {
  const gid = d.me?.guildId ?? null;
  // 머리별 피해 경주(12-04 사용자 F안 + 정보 보강): 머리마다 1~3위 길드를 머리 색 막대로, 문양·피해·지금 기준 보상까지.
  return (
    <div className="px-3">
      <div className="flex items-baseline justify-between gap-2 pb-2.5">
        <b className="text-[14px] font-extrabold text-slate-100">머리별 순위</b>
        <span className="text-[10.5px] text-slate-400">{d.status === 'left' ? '최종 순위' : '눌러서 머리 고르기'}</span>
      </div>
      <ul className="space-y-2.5">
        {d.parts.map((v) => {
          const top3 = d.fogged ? [] : v.standings.filter((x) => x.rank != null && x.rank <= 3);
          const max = top3[0]?.damage ?? 1;
          return (
            <li key={v.part}>
              <button type="button" onClick={() => onPick(v.part)} className="block w-full overflow-hidden rounded-xl border bg-[#17191e] text-left active:scale-[.99]" style={headCardStyle(v.part)}>
                <HeadHead v={v} mine={myRunsOn(d, v.part)} right={<span className="text-[15px] leading-none text-slate-500">›</span>} />
                <span className="mt-2 flex flex-col gap-1 px-2 pb-2.5">
                  {d.fogged ? (
                    // 물안개에도 우리 길드 줄은 보인다(12-04 사용자) — 등수는 '?', 막대는 이 머리 누적 중 우리 몫.
                    <>
                      {v.standings
                        .filter((x) => x.guildId === gid)
                        .map((x) => (
                          <RaceRow key={x.guildId} rank={99} place="?" g={d.guilds[x.guildId]} me damage={x.damage} max={Math.max(1, v.total)} color={HEAD_COLOR[v.part]} />
                        ))}
                      <span className="px-1 py-1 text-[11.5px] text-slate-400">{v.standings.some((x) => x.guildId === gid) ? '다른 길드 순위는 물안개로 가려졌어요' : '물안개로 순위가 가려졌어요'}</span>
                    </>
                  ) : top3.length === 0 ? (
                    <span className="px-1 py-1.5 text-[12px] text-slate-400">
                      아직 공격한 길드가 없어요 · 1등 보상 💎{n(v.prize[0]?.diamond ?? 0)} 📦{n(v.prize[0]?.boxes ?? 0)}
                    </span>
                  ) : (
                    top3.map((x, i) => <RaceRow key={x.guildId} rank={i + 1} place={MEDAL[i]!} g={d.guilds[x.guildId]} me={x.guildId === gid} damage={x.damage} max={max} color={HEAD_COLOR[v.part]} prize={v.prize[i]} />)
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EndedCard({ d }: { d: GuildBossDetail }) {
  const gid = d.me?.guildId ?? null;
  const mine = gid ? d.ranking.find((r) => r.guildId === gid) : undefined;
  if (!gid) return null;
  const g = d.guilds[gid];
  return (
    <div className="mx-3 flex items-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-950/25 px-3 py-2.5">
      <GuildBadge emblemUrl={g?.emblemUrl ?? null} emblemColor={g?.emblemColor ?? null} size={34} />
      <div className="min-w-0 flex-1">
        <div className="text-[10.5px] font-bold text-slate-400">우리 길드 · {g?.name ?? ''}</div>
        {mine ? (
          <div className="text-[14px] font-extrabold text-slate-50">
            받은 보상 💎{n(mine.diamond)} 📦{n(mine.boxes)}
          </div>
        ) : (
          <div className="text-[13px] font-bold text-slate-300">이번 토벌에서는 순위에 들지 못했어요</div>
        )}
        {d.rowInfo[gid] ? <div className="text-[11px] text-slate-400">길드원 {d.rowInfo[gid]!.members}명이 함께했어요</div> : null}
      </div>
    </div>
  );
}

// ── 공격 준비(여왕과 같은 흐름: 공격 → 장비 세팅 → 출발) ─────────────────────

type Picks = Partial<Record<WeakSlot, GuildOwnedPiece>>;
type AvKeys = GuildAvatarOpt['keys'];
/** 고른 머리의 추천 장비 코드(12-04, 비었으면 보너스 없음) + 이 보스의 아바타 규칙(옛 보스면 추천 장비도 아바타 보너스 유지). */
type Rec = { has: (code: string) => boolean; legacy: boolean };
function recSetOf(v: GuildBossDetail['parts'][number] | undefined, legacy: boolean): Rec {
  const codes = new Set(v ? WEAK_SLOTS.flatMap((sl) => v.rec[sl].map((x) => x.code)) : []);
  return { has: (c) => codes.has(c), legacy };
}
/** 카르나스 부위 전투력 — 서버 guildPowerOf와 같은 식(아바타 +50%, 그 머리 추천 장비 +100%). */
const scoreOf = (p: GuildOwnedPiece, keys: AvKeys, rec: Rec) => guildPiecePower(p.cp, !!keys && keys[p.slot] === p.code, !!keys, rec.has(p.code), rec.legacy);
/** 그 부위에 아바타 +50%가 붙는가 — 표시도 계산(scoreOf)과 같은 규칙으로. */
const avOf = (keys: AvKeys, slot: WeakSlot, code: string, rec: Rec) => avatarBonusOn(!!keys && keys[slot] === code, !!keys, rec.has(code), rec.legacy);
function equippedPicks(me: Me): Picks {
  const out: Picks = {};
  for (const p of me.owned) if (p.on) out[p.slot] = p;
  return out;
}
/** 이 아바타(keys) 기준 부위마다 가장 센 장비 — 같은 값이면 지금 장착을 둔다(서버 pickBestLoadoutBy와 같은 규칙). */
function bestFor(owned: GuildOwnedPiece[], keys: AvKeys, rec: Rec): { picks: Picks; total: number } {
  const picks: Picks = {};
  let total = 0;
  for (const slot of WEAK_SLOTS) {
    let best: { p: GuildOwnedPiece; v: number } | null = null;
    for (const p of owned) {
      if (p.slot !== slot) continue;
      const v = scoreOf(p, keys, rec);
      if (!best || v > best.v || (v === best.v && p.on && !best.p.on)) best = { p, v };
    }
    if (best) {
      picks[slot] = best.p;
      total += best.v;
    }
  }
  return { picks, total: Math.round(total) };
}
/** 추천 장착 — 보유 아바타 전부(+ 지금 대표가 기본이면 '그대로') 중 가장 센 조합(bestLoadoutOf와 같은 후보). */
function bestOverall(me: Me, rec: Rec): { id: string | null; picks: Picks; total: number } {
  const customs = me.avatars.filter((a) => a.keys);
  const cands: { id: string | null; keys: AvKeys }[] = customs.some((a) => a.active) ? customs : [{ id: null, keys: null }, ...customs];
  let top: { id: string | null; picks: Picks; total: number } | null = null;
  for (const c of cands) {
    const b = bestFor(me.owned, c.keys, rec);
    if (!top || b.total > top.total) top = { id: c.id, ...b };
  }
  return top!;
}
/** 장착·아바타가 바뀐 뒤의 내 정보(낙관적) — 장착 표시·전투력·추천 장착 미리 보기까지 다시 맞춘다. */
function meWith(me: Me, picks: Picks, avatarId: string | null, rec: Rec): Me {
  const avatars = avatarId ? me.avatars.map((a) => ({ ...a, active: a.id === avatarId })) : me.avatars;
  const keys = avatars.find((a) => a.active)?.keys ?? null;
  const on = new Set(Object.values(picks).map((p) => p!.ueid));
  const owned = me.owned.map((p) => ({ ...p, on: on.has(p.ueid) }));
  const pieces = WEAK_SLOTS.flatMap((slot) => {
    const p = picks[slot];
    return p ? [{ ueid: p.ueid, slot, code: p.code, name: p.name, cp: p.cp, level: p.level, transcend: p.transcend, src: p.src, av: avOf(keys, slot, p.code, rec), weak: rec.has(p.code) }] : [];
  });
  const power = Math.round(WEAK_SLOTS.reduce((s, slot) => s + (picks[slot] ? scoreOf(picks[slot]!, keys, rec) : 0), 0));
  const avatarGear = keys ? WEAK_SLOTS.flatMap((slot) => (keys[slot] ? [{ slot, code: keys[slot]!, src: null, on: picks[slot]?.code === keys[slot] }] : [])) : [];
  const loadout = { pieces, hasAvatar: !!keys, avatarGear, power, weakCount: 0, avatarCount: pieces.filter((p) => p.av).length };
  const next: Me = { ...me, avatars, owned, loadout };
  const best = bestOverall(next, rec);
  return { ...next, bestPower: best.total > power ? best.total : null };
}

/** 장비만 기준의 아래 칸(#747) — 아바타 효과를 뺀 가장 센 장비 카드: 바뀌는 부위·만들면 오르는 전투력·[장착만]/[장착하고 아바타 만들기]. */
function RawBestBlock({ me, rec, picks, power, onEquip, onCreate }: { me: Me; rec: Rec; picks: Picks; power: number; onEquip: () => void; onCreate: () => void }) {
  const best = bestFor(me.owned, null, rec);
  const changes = WEAK_SLOTS.filter((sl) => best.picks[sl] && best.picks[sl]!.ueid !== picks[sl]?.ueid);
  // 이 장비로 아바타를 만들면 세 부위 모두 아바타 효과가 붙는다(만든 아바타의 스냅샷 = 지금 장착).
  const allKeys = Object.fromEntries(WEAK_SLOTS.flatMap((sl) => (best.picks[sl] ? [[sl, best.picks[sl]!.code]] : []))) as AvKeys;
  const withAv = Math.round(WEAK_SLOTS.reduce((a, sl) => a + (best.picks[sl] ? scoreOf(best.picks[sl]!, allKeys, rec) : 0), 0));
  return (
    <>
      <div className="flex items-center justify-between gap-2 py-2 text-[12px] tabular-nums">
        <span className="text-[10.5px] text-slate-500">아바타 효과를 뺀 숫자예요</span>
        <span className="flex-none pl-2 text-slate-400">
          장비만 <b className="text-[14px] text-amber-100">{n(power)}</b>
        </span>
      </div>
      {WEAK_SLOTS.some((sl) => best.picks[sl]) ? (
        <div className="mb-2 rounded-xl border border-sky-800/70 bg-sky-950/25 px-2.5 py-2">
          <div className="flex items-baseline justify-between">
            <b className="text-[11.5px] text-sky-100">아바타 빼고 최고 장비</b>
            <span className="text-[10px] text-slate-500">이 머리 기준</span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {WEAK_SLOTS.map((sl) => {
              const p = best.picks[sl];
              if (!p) return null;
              return (
                <span key={sl} title={p.name} className={`flex h-8 w-8 flex-none items-center justify-center rounded-md border ${changes.includes(sl) ? 'border-sky-400/80 bg-sky-950/60' : 'border-slate-700 bg-slate-900'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.src ? <img src={p.src} alt={p.name} className="h-6 w-6" style={PIX} /> : null}
                </span>
              );
            })}
            <span className="ml-auto text-right leading-tight tabular-nums">
              <b className="block text-[13px] text-sky-100">{n(best.total)}</b>
              {changes.length ? <span className="text-[10px] text-slate-500">지금 {n(power)}</span> : null}
            </span>
          </div>
          {changes.length ? (
            <p className="mt-1.5 text-[10.5px] leading-snug text-slate-400">
              바뀌는 장비:{' '}
              {changes.map((sl, i) => (
                <span key={sl}>
                  {i ? ' · ' : ''}
                  {SLOT_KO[sl]} <span className="text-slate-200">{picks[sl] ? `${picks[sl]!.name} → ` : ''}{best.picks[sl]!.name}</span>
                </span>
              ))}
            </p>
          ) : (
            <p className="mt-1.5 text-[10.5px] leading-snug text-slate-400">지금 장착이 아바타 빼고 가장 센 장비예요.</p>
          )}
          <p className="text-[10.5px] leading-snug text-slate-400">
            이 장비로 아바타를 만들면 <b className="whitespace-nowrap text-amber-200">{n(withAv)}</b>까지 올라요.
          </p>
          <div className="mt-2 flex gap-1.5">
            {changes.length ? (
              <button type="button" onClick={onEquip} className="flex-1 rounded-lg border border-slate-600 bg-slate-800 py-1.5 text-[11px] font-black text-slate-100">
                장착만
              </button>
            ) : null}
            <button type="button" onClick={onCreate} className="flex-[1.6] rounded-lg bg-sky-500 py-1.5 text-[11px] font-black text-sky-950">
              {changes.length ? '장착하고 아바타 만들기' : '이 장비로 아바타 만들기'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** 장착하고 아바타 만들기 확인(#747) — 장착이 바뀌니 바뀌는 부위를 보여 주고 한 번 묻는다. 바뀔 게 없으면 바로 이동 안내만. */
function RawAvatarConfirm({ me, rec, picks, onClose, onOk }: { me: Me; rec: Rec; picks: Picks; onClose: () => void; onOk: () => void }) {
  const best = bestFor(me.owned, null, rec);
  const changes = WEAK_SLOTS.filter((sl) => best.picks[sl] && best.picks[sl]!.ueid !== picks[sl]?.ueid);
  return (
    <ModalShell onClose={onClose} label="아바타 만들기">
      <ModalLayout
        title={changes.length ? '장비를 바꾸고 아바타 만들기로 갈까요?' : '아바타 만들기로 갈까요?'}
        subtitle="아바타는 지금 장착한 장비로 만들어져요"
        footer={
          <>
            <ModalButton tone="neutral" onClick={onClose}>
              취소
            </ModalButton>
            <ModalButton onClick={onOk}>{changes.length ? '바꾸고 이동' : '이동'}</ModalButton>
          </>
        }
      >
        <div className="text-left">
          {WEAK_SLOTS.map((sl) => {
            const b = best.picks[sl];
            const ch = changes.includes(sl);
            return (
              <div key={sl} className="flex items-center gap-2 py-1">
                <span className="w-[38px] flex-none text-[10.5px] text-slate-400">{SLOT_KO[sl]}</span>
                <span className={`min-w-0 flex-1 truncate text-[11.5px] ${ch ? 'font-bold text-sky-100' : 'text-slate-400'}`}>
                  {ch ? `${picks[sl] ? `${picks[sl]!.name} → ` : ''}${b!.name}` : `${picks[sl]?.name ?? '장착 없음'} 그대로`}
                </span>
              </div>
            );
          })}
          <p className="mt-2 text-[10.5px] leading-snug text-slate-500">지금 대표 아바타는 그대로예요. 새 아바타는 만들고 나서 고를 수 있어요.</p>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

/** 장비 고르기(여왕 요구 장비 목록과 같은 모양) — 부위 탭 · 장착 중 맨 위 · 나머지는 이 아바타 기준 센 순. */
function GearSheet({ me, rec, slot, onSlot, onEquip, onClose }: { me: Me; rec: Rec; slot: WeakSlot; onSlot: (s: WeakSlot) => void; onEquip: (ueid: string) => void; onClose: () => void }) {
  const [basis, setBasis] = useGearBasis();
  const realKeys = me.avatars.find((a) => a.active)?.keys ?? null;
  const keys = basis === 'raw' ? null : realKeys; // 장비만(#747) — 아바타 효과를 뺀 값·순서
  const rows = me.owned
    .filter((x) => x.slot === slot)
    .map((p) => ({ p, v: Math.round(scoreOf(p, keys, rec)), av: avOf(keys, slot, p.code, rec), rc: rec.has(p.code), off: basis === 'raw' && avOf(realKeys, slot, p.code, rec) }))
    .sort((a, b) => Number(b.p.on) - Number(a.p.on) || b.v - a.v);
  return (
    <ModalShell onClose={onClose} label="장비">
      <ModalLayout title="장비" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm" maxBodyClass="max-h-[62vh]">
        <div className="grid grid-cols-3 gap-1 p-1">
          {WEAK_SLOTS.map((s) => (
            <button key={s} type="button" onClick={() => onSlot(s)} className={`rounded-lg border py-1.5 text-[11.5px] font-extrabold tabular-nums ${slot === s ? 'border-amber-300/70 bg-amber-950/40 text-amber-100' : 'border-slate-800 bg-slate-950 text-slate-400'}`}>
              {SLOT_KO[s]} {me.owned.filter((x) => x.slot === s).length}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 px-1 pt-1.5">
          <span className="text-[11px] font-bold text-slate-400">전투력 순</span>
          <GearBasisToggle basis={basis} onChange={setBasis} />
        </div>
        {basis === 'raw' ? <p className="px-1 pt-1 text-[10.5px] leading-snug text-slate-400">아바타 효과를 뺀 장비 전투력이에요.</p> : null}
        <div className="mt-1 flex flex-col gap-1.5 p-1">
          {rows.length === 0 ? <p className="py-3 text-center text-[11.5px] text-slate-500">이 부위 장비가 아직 없어요.</p> : null}
          {rows.map(({ p, v, av, rc, off }) => (
            <div key={p.ueid} className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${p.on ? 'border-amber-300 bg-amber-950/30' : 'border-slate-800 bg-slate-950'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.src ? <img src={p.src} alt="" className="h-9 w-9 flex-none rounded-md bg-slate-900" style={PIX} /> : <span className="h-9 w-9" />}
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-[12px] text-slate-100">{p.name}</b>
                <span className="text-[10px] text-slate-400">
                  +{p.level}
                  {p.transcend ? ` · 초월 ${p.transcend}` : ''}
                </span>
              </span>
              <span className="flex-none text-right leading-tight">
                <b className={`block text-[13px] tabular-nums ${rc ? 'text-teal-200' : av ? 'text-amber-300' : 'text-slate-100'}`}>{n(v)}</b>
                {rc || av ? <span className={`text-[9.5px] font-bold ${rc ? 'text-teal-300' : 'text-amber-300/90'}`}>{rc && av ? '추천·아바타' : rc ? '추천 +100%' : '아바타 +50%'}</span> : off ? <span className="text-[9.5px] font-bold text-slate-500">아바타 빼고</span> : null}
              </span>
              {p.on ? (
                <span className="w-[52px] flex-none text-center text-[10.5px] font-black text-amber-200">장착 중</span>
              ) : (
                <button type="button" onClick={() => onEquip(p.ueid)} className="w-[52px] flex-none rounded-lg bg-amber-500 py-1.5 text-[11px] font-black text-amber-950 disabled:opacity-50">
                  장착
                </button>
              )}
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

/** 아바타 고르기(여왕과 같은 모양) — 고르면 그 아바타 기준 가장 센 장비로 맞췄을 때 전투력 순. */
function AvatarSheet({ me, rec, onPick, onClose }: { me: Me; rec: Rec; onPick: (id: string) => void; onClose: () => void }) {
  const rows = me.avatars.map((a) => ({ a, b: bestFor(me.owned, a.keys, rec) })).sort((x, y) => Number(y.a.active) - Number(x.a.active) || y.b.total - x.b.total);
  return (
    <ModalShell onClose={onClose} label="아바타">
      <ModalLayout title="아바타" subtitle="고르면 그 아바타에 맞는 장비로 함께 바꿔요" bodyPad="sm" maxBodyClass="max-h-[56vh]" footer={<ModalButton tone="neutral" onClick={onClose}>닫기</ModalButton>}>
        <div className="flex flex-col gap-1.5">
          {rows.map(({ a, b }) => (
            <button key={a.id} type="button" onClick={() => onPick(a.id)} className={`flex h-[56px] w-full items-center gap-2.5 rounded-xl border px-2.5 text-left ${a.active ? 'border-amber-300 bg-amber-500/10' : 'border-slate-800'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {a.south ? <img src={a.south} alt="" className="h-10 w-auto" style={PIX} /> : <span className="h-10 w-8" />}
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block text-[12px]">{a.isDefault ? '기본 아바타' : '나만의 아바타'}</b>
                {a.keys ? (
                  <span className="mt-1 flex gap-1">
                    {WEAK_SLOTS.map((sl) => {
                      const k = a.keys?.[sl];
                      const on = !!k && b.picks[sl]?.code === k;
                      return (
                        <span key={sl} className={`relative flex h-6 w-6 flex-none items-center justify-center rounded-[5px] border ${on ? 'border-amber-400 bg-amber-950/60 shadow-[0_0_8px_rgba(251,191,36,.35)]' : 'border-slate-700 bg-slate-900 opacity-40 grayscale'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {k ? <img src={assetUrl(`/sprites/${sl}/${k}.png`)} alt="" className="h-[19px] w-[19px]" style={PIX} /> : null}
                        </span>
                      );
                    })}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">만들 때 입은 장비 없음</span>
                )}
              </span>
              <span className="flex-none text-[10.5px] text-slate-300 tabular-nums">
                전투력 <b className="text-amber-200">{n(b.total)}</b>
              </span>
            </button>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

const SLOT_KO: Record<string, string> = { weapon: '무기', armor: '방어구', accessory: '장신구' };

function Prep({ d, me, part, bgSrc, onBack, onEquipBest, onRawBest, onSlot, onAvatar, onParts, onGo }: {
  d: GuildBossDetail; me: Me; part: GuildPart; bgSrc: string; onBack: () => void; onEquipBest: () => void; onRawBest: (create: boolean) => void; onSlot: (s: WeakSlot) => void; onAvatar: () => void; onParts: () => void; onGo: () => void;
}) {
  const cur = me.avatars.find((a) => a.active) ?? null;
  const [basis, setBasis] = useGearBasis();
  const raw = basis === 'raw';
  // 장비만(#747) = 아바타 효과를 뺀 값으로 보여 준다(keys 없음과 같은 계산). 실제 출발 전투력은 서버가 아바타 효과를 넣어 정한다.
  const keys = raw ? null : (cur?.keys ?? null);
  const [confirmAv, setConfirmAv] = useState(false);
  const v = d.parts.find((x) => x.part === part)!;
  const rec = recSetOf(v, d.avatarLegacy);
  // 전투력은 이 머리 기준(추천 장비 +100%)으로 화면에서 다시 센다 — 서버가 첫 타 때 같은 식(guildPowerOf)으로 정한다.
  const picks = equippedPicks(me);
  const power = Math.round(WEAK_SLOTS.reduce((a, sl) => a + (picks[sl] ? scoreOf(picks[sl]!, keys, rec) : 0), 0));
  const best = bestOverall(me, rec);
  const bestPower = best.total > power ? best.total : null;
  const ownedCodes = new Set(me.owned.map((x) => x.code));
  return (
    <>
      {/* 위쪽 얇은 무대 — 여왕 준비 화면과 같은 틀 */}
      <div className="relative h-[76px] overflow-hidden bg-slate-950">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bgSrc} alt="" className="absolute inset-0 h-full w-full object-cover opacity-55" style={PIX} />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/50 to-slate-950/80" />
        <button type="button" onClick={onBack} aria-label="뒤로" className="absolute top-1/2 left-3 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/45 pb-0.5 text-xl leading-none font-bold text-white">
          ‹
        </button>
        <div className="absolute inset-y-0 right-3 left-[56px] z-[2] flex flex-col justify-center">
          <b className="text-[15px] font-extrabold text-slate-100 [text-shadow:0_1px_3px_#000]">공격 준비</b>
          <span className="text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            <b style={{ color: HEAD_COLOR[part] }}>{GUILD_PART_LABEL[part].name}</b> · {v.stage}페이즈
          </span>
        </div>
        {/* 머리 안내는 아래 버튼 줄에서 상단 배너로(12-04 사용자) — 첫 화면의 안내 알약과 같은 모양. */}
        <div className="absolute top-1/2 right-3 z-[2] flex -translate-y-1/2 flex-col items-end gap-1">
          <button type="button" onClick={onParts} className="rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-50">
            머리 안내
          </button>
          <span className="rounded-full border border-amber-300/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-100">남은 공격 {me.attacksLeft}번</span>
        </div>
      </div>
      <div className="mx-3 mt-2.5">
        {/* 이 머리 추천 장비(12-04) — 장착하면 그 부위 +100%. 가진 것만 밝게, 장착 중은 테두리. */}
        <div className="mb-2 rounded-lg border border-teal-400/25 bg-teal-950/20 px-2.5 py-2">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="text-[11px] font-bold text-teal-200">{GUILD_PART_LABEL[part].short} 머리 추천 장비</span>
            <span className="text-[10px] text-teal-300/80">장착하면 그 부위 +{Math.round(GUILD_REC_BONUS * 100)}%</span>
          </div>
          {WEAK_SLOTS.map((sl) => (
            <div key={sl} className="flex items-center gap-1.5 py-0.5">
              <span className="w-[38px] flex-none text-[10px] text-slate-400">{SLOT_KO[sl]}</span>
              {v.rec[sl].map((it) => {
                const own = ownedCodes.has(it.code);
                const on = picks[sl]?.code === it.code;
                return (
                  <span key={it.code} title={it.name} className={`flex h-7 w-7 flex-none items-center justify-center rounded-[5px] border ${on ? 'border-teal-300 bg-teal-900/60 shadow-[0_0_8px_rgba(94,234,212,.35)]' : own ? 'border-teal-700/70 bg-slate-900' : 'border-slate-800 bg-slate-950 opacity-35 grayscale'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.src ? <img src={it.src} alt={it.name} className="h-[22px] w-[22px]" style={PIX} /> : null}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-bold text-slate-300">내 장비 <span className="font-normal text-slate-500">· 눌러서 바꾸기</span></span>
          <GearBasisToggle basis={basis} onChange={setBasis} />
        </div>
        {WEAK_SLOTS.map((slot) => {
          const own = picks[slot];
          const pc = own ? { ...own, av: avOf(keys, slot, own.code, rec), rc: rec.has(own.code) } : undefined;
          const score = own ? Math.round(scoreOf(own, keys, rec)) : 0;
          return (
            <button
              key={slot}
              type="button"
              onClick={() => onSlot(slot)}
              className={`-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-2.5 border-b border-l-2 border-white/[.07] py-1.5 pr-3 pl-2.5 text-left active:bg-white/5 ${pc?.av ? 'border-l-amber-400 bg-amber-500/10' : pc ? 'border-l-emerald-500/70' : 'border-l-slate-700'}`}
            >
              <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-md border ${pc?.av ? 'border-amber-400 bg-amber-950/60 shadow-[0_0_8px_rgba(251,191,36,.35)]' : 'border-emerald-700/70 bg-slate-900'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {pc?.src ? <img src={pc.src} alt="" className="h-7 w-7" style={PIX} /> : null}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[12px] text-slate-100">
                  {pc ? pc.name : '장착 없음'}
                  {pc ? <span className="text-slate-500"> +{pc.level}</span> : null}
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-[10.5px] text-slate-500">
                  {pc?.rc ? <span className="rounded bg-teal-400 px-1 text-[9.5px] leading-[1.5] font-black text-teal-950">추천 +100%</span> : null}
                  {pc?.av ? <span className="rounded bg-amber-400 px-1 text-[9.5px] leading-[1.5] font-black text-amber-950">아바타 +50%</span> : null}
                  {SLOT_KO[slot]}
                </span>
              </span>
              <b className={`flex-none tabular-nums ${pc?.rc ? 'text-[13px] text-teal-200' : pc?.av ? 'text-[13px] text-amber-300' : 'text-[12.5px] text-slate-100'}`}>{pc ? n(score) : '-'}</b>
              <span className="flex-none text-[14px] text-slate-600">›</span>
            </button>
          );
        })}
        {/* 아바타 — 여왕 준비 화면처럼 이 자리에서 고른다(고르면 그 아바타 기준 가장 센 장비로 함께 맞춘다). */}
        {me.avatars.length > 0 ? (
          <button type="button" onClick={onAvatar} className="flex w-full items-center gap-2 border-b border-white/[.07] py-1.5 text-left text-[12px] active:bg-white/5">
            <span className="flex-none text-slate-400">아바타</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {cur?.south ? <img src={cur.south} alt="" className="h-8 w-auto" style={PIX} /> : null}
            <span className="text-[10.5px] text-slate-500">{cur?.keys ? '나만의 아바타' : '기본 아바타'}</span>
            <span className="ml-auto font-bold text-amber-200">변경 ›</span>
          </button>
        ) : null}
        {raw ? (
          <RawBestBlock me={me} rec={rec} picks={picks} power={power} onEquip={() => onRawBest(false)} onCreate={() => setConfirmAv(true)} />
        ) : (
        <div className="flex items-center justify-between gap-2 py-2 text-[12px] tabular-nums">
          {bestPower != null ? (
            <button type="button" onClick={onEquipBest} className="flex min-w-0 items-center gap-1.5 rounded-lg border border-amber-300/60 bg-amber-950/30 px-2 py-1 text-[11px] font-bold text-amber-100 disabled:opacity-50">
              추천 장착
              <span className="font-mono text-amber-50">
                {man(power)} → <b className="text-amber-300">{man(bestPower)}</b>
              </span>
            </button>
          ) : (
            <span className="text-[10.5px] text-slate-500">지금이 가장 강력한 조합이에요</span>
          )}
          <span className="flex-none pl-2 text-slate-400">
            전투력 <b className="text-[14px] text-amber-100">{n(power)}</b>
          </span>
        </div>
        )}
      </div>
      {confirmAv ? (
        <RawAvatarConfirm
          me={me}
          rec={rec}
          picks={picks}
          onClose={() => setConfirmAv(false)}
          onOk={() => {
            setConfirmAv(false);
            onRawBest(true);
          }}
        />
      ) : null}
      <FloatingBar>
        <PrimaryButton onClick={onGo} disabled={power <= 0 || me.attacksLeft <= 0}>
          {power <= 0 ? '장비를 장착해 주세요' : '출발'}
        </PrimaryButton>
      </FloatingBar>
    </>
  );
}

// ── 전투(급류 공격) ─────────────────────────────────────────────────────────

const B_STAGE = 330;
const B_BOSS = 270;
const B_SC = B_BOSS / BOSS;
const B_LEFT = (390 - B_BOSS) / 2; // 가운데(12-04 사용자) — 급류 기둥은 오른쪽 위에 겹쳐 둔다
const B_TOP = B_STAGE - 36 - B_BOSS;

/** 레이드 게이지와 같은 색 순환(RaidSessionCard PHASE_PALETTE) — 페이즈를 넘길 때마다 다음 색. */
const PHASE_BAR = [
  { bar: 'bg-emerald-400 shadow-emerald-400/60', text: 'text-emerald-300' },
  { bar: 'bg-sky-400 shadow-sky-400/60', text: 'text-sky-300' },
  { bar: 'bg-violet-400 shadow-violet-400/60', text: 'text-violet-300' },
  { bar: 'bg-amber-400 shadow-amber-400/60', text: 'text-amber-300' },
  { bar: 'bg-rose-400 shadow-rose-400/60', text: 'text-rose-300' },
  { bar: 'bg-cyan-400 shadow-cyan-400/60', text: 'text-cyan-300' },
];
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Pop = { id: number; text: string; color: string; sub?: string; size: number; stay?: boolean; x: number; y: number };
type Particle = { x: number; y: number; vx: number; vy: number; r: number; l: number; c: string; sl?: boolean; a?: number; g?: number; sh?: 'shard' | 'ring'; spin?: number };
/** 머리마다 다른 타격 연출(12-04 사용자 제안 채택) — 색·떨어지는 무게·모양. 그림 생성 없이 캔버스 입자로. */
const HEAD_FX: Record<GuildPart, { colors: string[]; big: string[]; g: number; speed: number; sh?: 'shard' }> = {
  crown: { colors: ['#fef3c7', '#fde68a', '#f5d76e'], big: ['#fffbeb', '#fde68a', '#f59e0b'], g: 0.45, speed: 1 },
  ice: { colors: ['#f0f9ff', '#bae6fd', '#7dd3fc'], big: ['#ffffff', '#e0f2fe', '#a9d8ff'], g: 0.22, speed: 0.9, sh: 'shard' },
  bolt: { colors: ['#f5f3ff', '#c4b5fd', '#a78bfa'], big: ['#ffffff', '#ddd6fe', '#facc15'], g: 0.18, speed: 1.6 },
  stone: { colors: ['#e7e5e4', '#a8a29e', '#78716c'], big: ['#f5f5f4', '#d6d3d1', '#a8a29e'], g: 0.8, speed: 0.8 },
  wave: { colors: ['#ccfbf1', '#5eead4', '#14b8a6'], big: ['#f0fdfa', '#99f6e4', '#2dd4bf'], g: 0.5, speed: 1.1 },
};

/** 다시보기 장면 — 끝난 공격 기록을 한 타씩 쌓은 상태 목록(마지막 = 기록 그대로). */
function replayFrames(f: GuildRunState): GuildRunState[] {
  const blank: GuildRunState = { ...f, base: [], extra: [], pending: 0, banked: 0, status: 'base', ended: null };
  const out: GuildRunState[] = [];
  let banked = 0;
  f.base.forEach((h, i) => {
    banked += h.d;
    out.push({ ...blank, base: f.base.slice(0, i + 1), banked, status: i + 1 >= GUILD_BASE_HITS ? 'push' : 'base' });
  });
  let pending = 0;
  f.extra.forEach((h, j) => {
    if (j === f.extra.length - 1) return; // 마지막 한 타는 기록 그대로(반격·10타·멈춤 확정까지 한 번에)
    pending += isCounter(h) ? 0 : h.d;
    out.push({ ...blank, base: f.base, banked, extra: f.extra.slice(0, j + 1), pending, status: 'push' });
  });
  out.push(f);
  return out;
}
/** 다시보기 간격 — 실제로 칠 때와 같은 속도(12-04 사용자). 공격 5타는 빠르게, 급류는 한 타씩 판단하던 만큼. */
const REPLAY_BASE_MS = 900;
const REPLAY_EXTRA_MS = 1300;

function Battle({ d, part, initial, replay, bgSrc, fx, onExit }: { d: GuildBossDetail; part: GuildPart; initial: GuildRunState | null; replay?: GuildRunState; bgSrc: string; fx: HydraFx; onExit: () => void }) {
  const { showError } = useResourceToast();
  const [run, setRun] = useState<GuildRunState | null>(initial);
  const [busy, setBusy] = useState(false);
  const [pops, setPops] = useState<Pop[]>([]);
  const [lostAmt, setLostAmt] = useState(0);
  // 다시보기는 이 공격이 들어가기 전 누적에서 시작해 공격만큼 차오른다.
  const total0 = d.parts.find((x) => x.part === part)!.total - (replay ? replay.banked : 0);
  const [barSt, setBarSt] = useState(() => {
    const p0 = guildPartPhase(total0);
    return { stage: p0.stage, pct: (p0.into / p0.need) * 100, anim: false };
  });
  const barRef = useRef(barSt);
  barRef.current = barSt;
  const barTok = useRef(0);
  const [phaseUp, setPhaseUp] = useState(0);
  const banked0 = useRef(initial?.banked ?? 0);
  const frames = useMemo(() => (replay ? replayFrames(replay) : []), [replay]);
  const [shown, setShown] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const inRef = useRef<HTMLDivElement>(null);
  const bossRef = useRef<HTMLDivElement>(null);
  const litRef = useRef<HTMLDivElement>(null);
  const redRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const parts = useRef<Particle[]>([]);
  const running = useRef(false);
  const popId = useRef(0);
  const reduce = useRef(false);
  useEffect(() => {
    reduce.current = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [cx0, cy0] = CENTER[part];
  const hx = B_LEFT + cx0 * B_SC;
  const hy = B_TOP + cy0 * B_SC;

  function kick(el: HTMLElement | null, cls: string) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
  function tick() {
    const cv = cvRef.current;
    const cx = cv?.getContext('2d');
    if (!cv || !cx) {
      running.current = false;
      return;
    }
    cx.clearRect(0, 0, cv.width, cv.height);
    parts.current = parts.current.filter((p) => p.l > 0);
    for (const p of parts.current) {
      if (p.sl) {
        cx.save();
        cx.translate(p.x, p.y);
        cx.rotate(-0.7 + (p.a ?? 0));
        cx.globalAlpha = p.l;
        const g = cx.createLinearGradient(-120, 0, 120, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(236,254,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        cx.fillStyle = g;
        cx.beginPath();
        cx.ellipse(0, 0, 130 * (1.2 - p.l * 0.2), 7 * p.l, 0, 0, Math.PI * 2);
        cx.fill();
        cx.restore();
        p.l -= 0.09;
        continue;
      }
      if (p.sh === 'ring') {
        // 왕관 머리 치명타 — 금빛 고리가 퍼진다.
        cx.globalAlpha = Math.max(0, p.l);
        cx.strokeStyle = p.c;
        cx.lineWidth = 6 * p.l;
        cx.beginPath();
        cx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        cx.stroke();
        p.r += 9;
        p.l -= 0.05;
        continue;
      }
      p.vy += p.g ?? 0.45;
      p.x += p.vx;
      p.y += p.vy;
      p.l -= 0.022;
      cx.globalAlpha = Math.max(0, p.l);
      cx.fillStyle = p.c;
      if (p.sh === 'shard') {
        // 서리 머리 — 얼음 조각(가늘고 길쭉한 마름모)이 돌며 떨어진다.
        p.a = (p.a ?? 0) + (p.spin ?? 0.2);
        cx.save();
        cx.translate(p.x, p.y);
        cx.rotate(p.a);
        cx.beginPath();
        cx.moveTo(0, -p.r * 2.2);
        cx.lineTo(p.r * 0.7, 0);
        cx.lineTo(0, p.r * 2.2);
        cx.lineTo(-p.r * 0.7, 0);
        cx.closePath();
        cx.fill();
        cx.restore();
        continue;
      }
      cx.beginPath();
      cx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      cx.fill();
    }
    cx.globalAlpha = 1;
    if (parts.current.length) requestAnimationFrame(tick);
    else {
      running.current = false;
      cx.clearRect(0, 0, cv.width, cv.height);
    }
  }
  function spray(count: number, colors: string[], speed = 1, slash = false, o: { g?: number; sh?: 'shard'; r?: number } = {}) {
    if (reduce.current) return;
    // 연출용 흩날림 — 결과(피해)와 무관한 화면 효과라 Math.random을 쓴다.
    if (slash) parts.current.push({ x: hx * 2, y: hy * 2, vx: 0, vy: 0, r: 0, l: 1, c: '', sl: true, a: Math.random() * 0.8 - 0.4 });
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1.5 + Math.random() * 4) * speed;
      parts.current.push({ x: hx * 2, y: hy * 2, vx: Math.cos(a) * v * 2, vy: Math.sin(a) * v * 2 - 4, r: (o.r ?? 1) * (2 + Math.random() * 3.5), l: 1, c: colors[i % colors.length]!, g: o.g, sh: o.sh, a: Math.random() * Math.PI, spin: Math.random() * 0.4 - 0.2 });
    }
    if (!running.current) {
      running.current = true;
      requestAnimationFrame(tick);
    }
  }
  /** 머리별 타격 연출 — big = 치명·강타, k = 급류 몇 번째(물결 머리는 칠수록 물보라가 커진다). */
  function headSpray(big: boolean, k = 0) {
    const f = HEAD_FX[part];
    const wave = part === 'wave' ? Math.min(2, 1 + k * 0.12) : 1;
    const count = Math.round((big ? 30 : 18) * (part === 'stone' ? 1.6 : 1) * wave);
    spray(count, big ? f.big : f.colors, f.speed * (big ? 1.3 : 1) * (part === 'wave' ? wave * 0.9 : 1), true, { g: f.g, sh: f.sh, r: part === 'stone' ? 0.6 : part === 'wave' ? wave : 1 });
    if (part === 'crown' && big && !reduce.current) parts.current.push({ x: hx * 2, y: hy * 2, vx: 0, vy: 0, r: 20, l: 1, c: '#fde68a', sh: 'ring' });
  }
  function pop(text: string, color: string, o: { sub?: string; size?: number; stay?: boolean; dy?: number } = {}) {
    const id = ++popId.current;
    const jx = o.stay ? 0 : Math.random() * 56 - 28;
    const jy = o.stay ? 0 : Math.random() * 20 - 10;
    const p: Pop = { id, text, color, sub: o.sub, size: o.size ?? 30, stay: o.stay, x: Math.min(250, Math.max(90, hx + jx)), y: Math.max(70, hy + (o.dy ?? -30) + jy) };
    setPops((cur) => (o.stay ? [p] : [...cur.filter((x) => !x.stay).slice(-3), p]));
    if (!o.stay) setTimeout(() => setPops((cur) => cur.filter((x) => x.id !== id)), 1050);
  }
  function flashHead() {
    const l = litRef.current;
    if (!l) return;
    l.classList.add('wbg-headhit');
    setTimeout(() => l.classList.remove('wbg-headhit'), 90);
  }

  /** 서버가 돌려준 새 상태와 이전 상태를 비교해 연출한다(결과는 전부 서버가 정함). */
  function animate(prev: GuildRunState | null, next: GuildRunState) {
    const pb = prev?.base.length ?? 0;
    if (next.base.length > pb) {
      const h = next.base[next.base.length - 1]!;
      if (h.c) sounds.raidCrit();
      else sounds.raidHit();
      flashHead();
      headSpray(h.c);
      kick(inRef.current, h.c ? 'wbg-shake' : 'wbg-punch');
      pop(man(h.d), h.c ? '#fde68a' : '#f8fafc', { sub: h.c ? '치명타' : undefined, size: h.c ? 34 : 28 });
      if (next.status === 'push' && prev?.status !== 'push')
        setTimeout(() => {
          pop('급류', '#a5f3fc', { size: 26, dy: -70 });
          sounds.towerEnrage();
        }, 420);
      return;
    }
    const pe = prev?.extra.length ?? 0;
    if (next.extra.length > pe) {
      const h = next.extra[next.extra.length - 1]!;
      if (isCounter(h)) {
        haptic.error();
        sounds.meleeKo();
        setLostAmt(h.l ?? 0);
        kick(bossRef.current, 'wbg-lunge');
        kick(inRef.current, 'wbg-shake');
        kick(redRef.current, 'on');
        spray(24, ['#fecaca', '#ef4444', '#7f1d1d'], 1.3);
        pop('반격!', '#fca5a5', { sub: h.l ? `급류 ${man(h.l)} 휩쓸림` : undefined, size: 40, stay: true });
        return;
      }
      const i = next.extra.length - 1;
      if (h.r === 'miss') {
        sounds.enhanceKeep();
        // 서리 머리 빗나감 — 얼음 비늘에 미끄러져 얼음 조각이 튄다.
        spray(part === 'ice' ? 22 : 10, part === 'ice' ? HEAD_FX.ice.colors : ['#e2e8f0', '#cbd5e1'], 0.9, false, part === 'ice' ? { g: 0.22, sh: 'shard', r: 1.2 } : {});
        pop('빗나감', '#cbd5e1', { sub: GUILD_PART_LABEL[part].react, size: 24 });
      } else {
        const m = GUILD_EXTRA[part].mult(i);
        const pulse = h.r === 'pulse';
        const big = pulse || m >= 2.5;
        if (big) {
          haptic.crit();
          sounds.raidCrit();
        } else {
          haptic.hit();
          sounds.raidHit();
        }
        flashHead();
        headSpray(big, i);
        if (part === 'bolt' || pulse) kick(flashRef.current, 'on');
        kick(inRef.current, big ? 'wbg-shake' : 'wbg-punch');
        pop(man(h.d), h.c || pulse ? '#fde68a' : '#a5f3fc', { sub: [...new Set([pulse ? GUILD_PART_LABEL[part].react : '', h.c ? '치명타' : ''])].filter(Boolean).join(' · ') || undefined, size: Math.min(42, 26 + m * 3.5) });
      }
      if (next.status === 'done' && next.ended === 'max') setTimeout(() => bankFx(next.banked - (prev?.banked ?? 0), true), 450);
      return;
    }
    if (next.status === 'done' && prev?.status === 'push') bankFx(next.banked - prev.banked);
  }
  function bankFx(got: number, full = false) {
    haptic.success();
    if (full) sounds.raidVictory();
    else if (got > 0) sounds.reward();
    spray(26, ['#fef3c7', '#fde68a', '#d6b66a'], 0.9);
    pop(got > 0 ? `+${man(got)}` : '오늘은 여기까지', got > 0 ? '#fde68a' : '#e2e8f0', { sub: got > 0 ? '급류를 거뒀어요' : undefined, size: got > 0 ? 36 : 24, stay: true });
  }

  // 다시보기 재생 — 저장된 결과를 실제 공격과 같은 연출로 차례로 보여 준다(서버 호출 없음, 기록 불변).
  useEffect(() => {
    if (!replay) return;
    let prev: GuildRunState | null = null;
    let at = 700;
    frames.forEach((f, i) => {
      const p = prev;
      timers.current.push(
        setTimeout(() => {
          setRun(f);
          setShown(i + 1);
          animate(p, f);
        }, at),
      );
      at += f.status === 'base' || (f.status === 'push' && f.extra.length === 0) ? REPLAY_BASE_MS : REPLAY_EXTRA_MS;
      prev = f;
    });
    const list = timers.current;
    return () => list.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay, frames]);
  function skipReplay() {
    if (!replay) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const last = replay.extra[replay.extra.length - 1];
    if (last && isCounter(last)) setLostAmt(last.l ?? 0);
    setPops([]);
    setRun(replay);
    setShown(frames.length);
  }

  async function act(action: 'hit' | 'more' | 'stop') {
    if (busy) return;
    setBusy(true);
    const prev = run;
    // 낙관적 갱신(12-04 사용자) — '멈추고 확정'은 결과가 정해져 있어(쌓인 급류를 확정) 먼저 보여 준다.
    // 공격·한 번 더는 결과(RNG)가 서버에만 있어 누르는 즉시 휘두르는 연출만 먼저 하고 숫자는 응답에서.
    const optimisticStop = action === 'stop' && prev && prev.status === 'push';
    if (optimisticStop) {
      const next: GuildRunState = { ...prev, status: 'done', ended: 'stop', banked: prev.banked + prev.pending, pending: 0 };
      setRun(next);
      animate(prev, next);
    } else {
      haptic.tap();
      kick(bossRef.current, 'wbg-brace');
    }
    const r = await guildStepAction(d.id, { action, part, step: prev?.step ?? 0 }).catch(() => ({ status: 'error' as const, code: 'UNKNOWN' as const, message: '연결이 끊겼어요. 다시 눌러 주세요.' }));
    setBusy(false);
    if (r.status !== 'success') {
      if (optimisticStop) {
        setRun(prev);
        setPops([]);
      }
      showError(r.message);
      return;
    }
    setRun(r.run);
    if (!r.stale && !optimisticStop) animate(prev, r.run);
  }

  const s = run;
  const baseN = s?.base.length ?? 0;
  const inPush = !!s && (s.status === 'push' || (s.status === 'done' && baseN >= GUILD_BASE_HITS));
  const k = s?.extra.length ?? 0;
  const e = GUILD_EXTRA[part];
  const ph = guildPartPhase(total0 + Math.max(0, (s?.banked ?? 0) - banked0.current));
  const phPct = (ph.into / ph.need) * 100;
  // 페이즈 돌파(레이드·다른 월드보스와 같은 연출, 12-04 사용자) — 막대가 100%까지 찬 뒤 다음 색으로 0부터, PHASE n 알약이 튄다.
  useEffect(() => {
    const target = { stage: ph.stage, pct: phPct };
    const token = ++barTok.current;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduceMotion() ? 0 : ms));
    void (async () => {
      let cur = barRef.current.stage;
      while (cur < target.stage && token === barTok.current) {
        setBarSt({ stage: cur, pct: 100, anim: true });
        await wait(440);
        if (token !== barTok.current) return;
        cur += 1;
        setBarSt({ stage: cur, pct: 0, anim: false });
        setPhaseUp((x) => x + 1);
        pop(`${cur}페이즈`, '#99f6e4', { size: 22, dy: -40 });
        sounds.levelup();
        await wait(60);
      }
      if (token === barTok.current) setBarSt({ stage: target.stage, pct: target.pct, anim: true });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph.stage, Math.round(phPct)]);
  const pal = PHASE_BAR[barSt.stage % PHASE_BAR.length]!;
  const done = s?.status === 'done';
  const sh = 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]';

  const c = HEAD_COLOR[part];
  const baseCells = Array.from({ length: GUILD_BASE_HITS }, (_, i) => s?.base[i]);
  const wash = s?.ended === 'counter';
  return (
    <div className="pb-2">
      {/* 무대 — 여왕·불사조처럼 위엔 이름·페이즈만, 아래 가장자리에 페이즈 막대(12-04 사용자: 다른 보스와 같은 느낌). */}
      <div className="relative overflow-hidden bg-slate-950" style={{ height: B_STAGE }}>
        <div ref={inRef} className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bgSrc} alt="" className="absolute inset-0 h-full w-full scale-[1.06] object-cover" style={{ ...PIX, filter: 'brightness(.62) saturate(.7) contrast(1.05)' }} />
          <div className="wbg-rays pointer-events-none absolute inset-0" />
          <div ref={bossRef} className="absolute" style={{ left: B_LEFT, top: B_TOP, width: B_BOSS, height: B_BOSS }}>
            <div className="wbg-idle wbg-fade wbg-dim absolute inset-0" style={{ backgroundImage: `url(${fx.idle})` }} />
            <div ref={litRef} className="wbg-idle wbg-mask absolute inset-0" style={{ backgroundImage: `url(${fx.idle})`, WebkitMaskImage: `url(${fx.masks[part]})`, maskImage: `url(${fx.masks[part]})` }} />
            <div className="wbg-idle wbg-outline absolute inset-0" style={{ backgroundImage: `url(${fx.outlines[part]})` }} />
          </div>
          <div className="wbg-ripples pointer-events-none absolute bottom-[44px] left-[65px] h-[30px] w-[260px]">
            <i />
            <i />
            <i />
          </div>
          <div className="wbg-mist" />
          <div className="wbg-mist m2" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_55%,rgba(1,6,8,.75)_100%),linear-gradient(to_bottom,rgba(2,6,23,.7)_0,transparent_18%,transparent_66%,rgba(3,8,10,.96)_100%)]" />
          <canvas ref={cvRef} width={780} height={B_STAGE * 2} className="pointer-events-none absolute inset-0 z-[6] h-full w-full" />
          <div className="pointer-events-none absolute inset-0 z-[7]">
            {pops.map((p) => (
              <div key={p.id} className={`wbg-hpop ${p.stay ? 'stay' : ''}`} style={{ left: p.x, top: p.y }}>
                <div className={`v ${NUM.className}`} style={{ fontSize: p.size, color: p.color }}>
                  {p.text}
                </div>
                {p.sub ? <div className="s">{p.sub}</div> : null}
              </div>
            ))}
          </div>
        </div>
        <div className="absolute top-3 left-3 z-[9] flex items-center gap-1.5">
          <span key={phaseUp} className={`rounded-[4px] px-1 text-[9px] leading-[1.5] font-extrabold text-slate-950 ${phaseUp ? 'animate-phase-up' : ''}`} style={{ background: c }}>
            {barSt.stage}페이즈
          </span>
          <b className="text-[13px] font-extrabold text-slate-100 [text-shadow:0_1px_3px_#000]">{GUILD_PART_LABEL[part].name}</b>
        </div>
        {replay ? (
          <div className="absolute top-3 right-3 z-[9] inline-flex items-center gap-[5px] rounded-full border border-emerald-400/60 bg-emerald-950/90 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-100">
            <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
              <path d="M1 .5 7 4 1 7.5Z" fill="currentColor" />
            </svg>
            다시보기
          </div>
        ) : (
          <div className="absolute top-3 right-3 z-[9] rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[11px] font-bold text-slate-100">
            {done ? (wash ? '반격에 휩쓸림' : '공격 끝') : inPush ? `급류 ${k}/${GUILD_EXTRA_MAX}` : `공격 ${baseN}/${GUILD_BASE_HITS}`}
          </div>
        )}
        <div className="absolute inset-x-3 bottom-2.5 z-[9]">
          <div className="flex items-baseline justify-between text-[10.5px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            <span>
              다음 페이즈까지 <b className="font-mono text-slate-50">{man(Math.max(0, ph.need - ph.into))}</b>
            </span>
            <span>
              누적 <b className="text-slate-50">{man(total0 + Math.max(0, (s?.banked ?? 0) - banked0.current))}</b>
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-black/55 ring-1 ring-white/10">
            <div className={`h-full rounded-full shadow-[0_0_10px] ${pal.bar}`} style={{ width: `${Math.max(2, barSt.pct)}%`, transition: barSt.anim ? 'width 380ms ease-out' : 'none' }} />
          </div>
        </div>
        <div ref={redRef} className="wbg-redv pointer-events-none absolute inset-0 z-[8]" />
        <div ref={flashRef} className="wbg-wflash pointer-events-none absolute inset-0 z-[8]" />
      </div>

      {/* 숫자 — 여왕 '이번 피해'와 같은 자리. 확정 피해(굴러 올라감)와 반격 때 잃을 급류. */}
      <div className="mx-3 mt-2.5 flex items-end justify-between">
        <div>
          <div className="text-[10.5px] text-slate-500">확정 피해</div>
          <RollNum value={s?.banked ?? 0} className="font-mono text-[26px] leading-none font-black tabular-nums" style={{ color: c }} />
        </div>
        <div className="text-right text-[10.5px] leading-snug">
          {wash ? (
            <>
              <span className="text-red-300">반격으로 잃음</span>
              <br />
              <b className="font-mono text-[15px] text-red-200 line-through">{man(lostAmt)}</b>
            </>
          ) : inPush && !done ? (
            <>
              <span className="text-slate-500">쌓인 급류 · 반격 시 잃음</span>
              <br />
              <b className="font-mono text-[15px] text-cyan-200">+{man(s?.pending ?? 0)}</b>
            </>
          ) : (
            <span className="text-slate-500">{GUILD_PART_LABEL[part].desc}</span>
          )}
        </div>
      </div>
      {/* 칸 — 공격 5타, 급류 10타(여왕의 10칸처럼 친 만큼 채워진다). */}
      <div className="mx-3 mt-2">
        <div className="mb-1 text-[10px] font-bold text-slate-500">공격</div>
        <div className="grid grid-cols-5 gap-1">
          {baseCells.map((h, i) => (
            <span key={i} className={`flex h-[34px] items-center justify-center rounded-md text-[11.5px] font-extrabold tabular-nums transition-colors ${h ? (h.c ? 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/60' : 'bg-white/[.07] text-slate-100 ring-1 ring-white/15') : i === baseN && !done ? 'border border-dashed border-slate-500 text-slate-500' : 'border border-dashed border-slate-800 text-slate-700'}`}>
              {h ? man(h.d) : i + 1}
            </span>
          ))}
        </div>
        <div className="mt-2 mb-1 flex items-baseline justify-between text-[10px] font-bold">
          <span className="text-slate-500">급류</span>
          {inPush && !done ? <span className="text-amber-300">{headTip(part, k)}</span> : null}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {Array.from({ length: GUILD_EXTRA_MAX }, (_, i) => {
            const h = s?.extra[i];
            const next = !h && i === k && s?.status === 'push';
            const cls = !h
              ? next
                ? 'border border-dashed text-slate-200 wbg-nextcell'
                : 'border border-dashed border-slate-800 text-slate-700'
              : isCounter(h)
                ? 'bg-red-600/40 text-red-100 ring-1 ring-red-400/70'
                : h.r === 'miss'
                  ? 'bg-slate-700/50 text-slate-400'
                  : wash
                    ? 'bg-red-950/50 text-red-300/80 line-through'
                    : h.c || h.r === 'pulse'
                      ? 'wbg-rush gold text-amber-50 ring-1 ring-amber-300/70'
                      : 'wbg-rush text-cyan-50 ring-1 ring-cyan-300/60';
            return (
              <span key={i} className={`flex h-[34px] flex-col items-center justify-center rounded-md text-[11px] leading-tight font-extrabold tabular-nums transition-colors ${cls}`} style={next ? { borderColor: c } : undefined}>
                {!h ? (next ? `${Math.round(e.p[k]! * 100)}%` : i + 1) : isCounter(h) ? '반격' : h.r === 'miss' ? '빗나감' : man(h.d)}
              </span>
            );
          })}
        </div>
      </div>

      {/* 조작부 — 다른 보스와 같은 버튼(옥빛 주 버튼 + 보조 버튼). */}
      <div className="space-y-2.5 px-3 pt-3 pb-[calc(env(safe-area-inset-bottom)+64px+var(--chat-dock-h,0px))]">
        {replay ? (
          shown < frames.length ? (
            <>
              <div className="rounded-xl border border-white/[.06] bg-[#17191e] px-3 py-3">
                <div className="flex items-baseline justify-between text-[11px] font-bold">
                  <span className="text-slate-400">
                    {runLabel(d, replay.id)} · {GUILD_PART_LABEL[part].name}
                  </span>
                  <span className="text-slate-300">
                    {frames.length}타 중 {Math.max(1, shown)}타째
                  </span>
                </div>
                <div className="mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
                  {frames.map((_, i) => (
                    <i key={i} className={`flex-1 ${i < shown ? (i < GUILD_BASE_HITS ? 'bg-emerald-400' : 'bg-cyan-400') : 'bg-slate-800'}`} />
                  ))}
                </div>
              </div>
              <div className="flex h-14 gap-2">
                <SecondaryButton onClick={onExit}>닫기</SecondaryButton>
                <PrimaryButton onClick={skipReplay} className="!flex-[1.4]">
                  건너뛰기
                  <span className="block text-[10.5px] font-bold opacity-80">결과 바로 보기</span>
                </PrimaryButton>
              </div>
            </>
          ) : (
            <>
              <MyBattle run={replay} lost={lostAmt} />
              <div className="flex h-12">
                <PrimaryButton onClick={onExit}>닫기</PrimaryButton>
              </div>
            </>
          )
        ) : !s || s.status === 'base' ? (
          <PrimaryButton onClick={() => act('hit')} aria-busy={busy} className="!h-14 !flex-none w-full">
            공격 <span className="text-[12px] font-bold opacity-75">· {baseN + 1}번째 타격</span>
          </PrimaryButton>
        ) : s.status === 'push' ? (
          <>
            <div className="flex items-center gap-3 rounded-xl border border-white/[.06] bg-[#17191e] px-3 py-2">
              <div className="wbg-dial !h-[64px] !w-[64px]" style={{ ['--p' as string]: Math.round(e.p[k]! * 100), ['--c' as string]: riskColor(e.p[k]!) } as React.CSSProperties}>
                <div>
                  <b className="block font-mono text-[18px] leading-none font-black [text-shadow:0_1px_3px_#000]" style={{ color: riskColor(e.p[k]!) }}>
                    {Math.round(e.p[k]! * 100)}%
                  </b>
                  <small className="mt-0.5 block text-[9px] font-extrabold text-slate-200">성공</small>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-slate-400">{k + 1}번째 급류 · 예상 피해</div>
                <div className="font-mono text-[18px] font-black text-slate-50">{man(s.power * e.mult(k) * (1 - e.miss))}</div>
                <div className="text-[10.5px] text-slate-400">반격 당하면 쌓인 급류 데미지를 잃어요</div>
              </div>
            </div>
            <div className="flex h-14 gap-2">
              <SecondaryButton onClick={() => act('stop')} aria-busy={busy}>
                {k ? '멈추고 확정' : '급류 없이 끝내기'}
                {s.pending > 0 ? <span className="block text-[10.5px] font-bold opacity-80">+{man(s.pending)}</span> : null}
              </SecondaryButton>
              <PrimaryButton onClick={() => act('more')} aria-busy={busy} className="!flex-[1.4]">
                한 번 더
                <span className="block text-[10.5px] font-bold opacity-80">성공 {Math.round(e.p[k]! * 100)}%</span>
              </PrimaryButton>
            </div>
          </>
        ) : (
          <>
            <MyBattle run={s} lost={lostAmt} />
            <div className="flex h-12">
              <PrimaryButton onClick={onExit}>확인</PrimaryButton>
            </div>
          </>
        )}
        {replay ? null : s && !done ? (
          <div className="flex justify-end text-[10.5px]">
            <button type="button" onClick={onExit} className="rounded-md border border-slate-700 px-2 py-0.5 text-slate-400">
              나가기
            </button>
          </div>
        ) : !s ? (
          <button type="button" onClick={onExit} className={`w-full text-center text-[11px] text-slate-500 ${sh}`}>
            돌아가기
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** 굴러 올라가는 숫자(여왕 rollNumber와 같은 느낌) — 값이 바뀌면 0.45초 동안 이어서 센다. */
function RollNum({ value, className, style }: { value: number; className?: string; style?: React.CSSProperties }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || reduceMotion()) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const q = Math.min(1, (t - t0) / 450);
      const v = Math.round(start + (value - start) * (1 - (1 - q) ** 3));
      setShown(v);
      if (q < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value]);
  return (
    <b className={className} style={style}>
      {n(shown)}
    </b>
  );
}

function headTip(part: GuildPart, i: number): string {
  if (part === 'crown') return i % 3 === 2 ? '이번 급류에서 치명타 발동 · ×3.43' : `${i + 3 - (i % 3)}번째 급류에서 치명타 발동 · ×3.43`;
  if (part === 'ice') return '맞으면 ×2.33 · 25%는 빗나감';
  if (part === 'bolt') return '한 방 ×2.85 · 성공 확률이 낮음';
  if (part === 'stone') return '한 방 ×1.55 · 성공 확률이 높음';
  return `칠수록 강해짐 · 이번 급류 ×${GUILD_EXTRA.wave.mult(i).toFixed(2)}`;
}

/** 나의 전투 — 공격 5타와 급류가 각각 얼마였는지. */
function MyBattle({ run, lost }: { run: GuildRunState; lost: number }) {
  const ex = extraHits(run);
  const cut = run.ended === 'counter';
  const bs = sumBase(run);
  const vals = (arr: readonly GuildHit[], tone: string) =>
    arr.map((h, i) => (
      <span key={i}>
        {i ? <i className="mx-1 text-slate-600 not-italic">·</i> : null}
        <span className={h.r === 'miss' ? 'text-slate-500' : h.c ? 'text-amber-300' : tone}>{h.r === 'miss' ? '빗나감' : Math.floor(h.d / 1e4)}</span>
      </span>
    ));
  return (
    <div className="rounded-xl border bg-[#17191e] px-3.5 py-3" style={{ borderColor: `${HEAD_COLOR[run.part]}40`, backgroundImage: `linear-gradient(135deg, ${HEAD_COLOR[run.part]}1f, transparent 45%)` }}>
      <div className="flex items-baseline gap-2">
        <span className="text-[13px] font-extrabold text-slate-100">나의 전투 · <span style={{ color: HEAD_COLOR[run.part] }}>{GUILD_PART_LABEL[run.part].name}</span></span>
        <span className={`font-mono ml-auto text-[22px] font-black text-slate-50`}>{man(run.banked)}</span>
      </div>
      <div className="mt-2.5 border-t border-white/[.07] pt-2 text-[12px]">
        <div className="flex font-extrabold text-slate-200">
          <span>공격 {GUILD_BASE_HITS}타</span>
          <span className="ml-auto text-teal-200">{man(bs)} 확정</span>
        </div>
        <div className={`${NUM.className} mt-0.5 text-[13px] text-slate-300`}>{vals(run.base, 'text-slate-300')}</div>
      </div>
      <div className="mt-2.5 border-t border-white/[.07] pt-2 text-[12px]">
        <div className="flex font-extrabold text-slate-200">
          <span>
            급류 {ex.length}타{cut ? ` · ${ex.length + 1}번째에 반격` : ''}
          </span>
          <span className={`ml-auto ${cut ? 'text-red-300 line-through' : 'text-teal-200'}`}>{cut ? `${man(lost)} 휩쓸림` : `+${man(run.banked - bs)} 확정`}</span>
        </div>
        {/* 첫 급류에서 반격이면 친 급류가 없을 뿐 '급류 없이 끝냄'은 아니다. */}
        {ex.length ? <div className={`${NUM.className} mt-0.5 text-[13px] ${cut ? 'opacity-55' : ''}`}>{vals(ex as GuildHit[], 'text-cyan-200')}</div> : cut ? null : <div className="mt-0.5 text-[11.5px] text-slate-500">급류 없이 끝냈어요</div>}
      </div>
    </div>
  );
}

// ── 시트 ────────────────────────────────────────────────────────────────────

function RewardSheet({ d, onClose }: { d: GuildBossDetail; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="보상 안내">
      <ModalLayout title="보상 안내" subtitle={`지금 보상 총량 💎${n(d.pool.diamond)} 📦${n(d.pool.boxes)}`} footer={<ModalButton onClick={onClose}>닫기</ModalButton>}>
        <div className="space-y-2 text-[11.5px] leading-relaxed text-slate-300">
          <p>
            모든 길드가 넣은 피해가 쌓일수록 보상 총량이 커져요. 피해가 일정량 쌓일 때마다 💎{n(GUILD_POOL_PER_PHASE.diamond)} 📦{n(GUILD_POOL_PER_PHASE.boxes)}씩 늘어나요.
          </p>
          <p>머리마다 길드 피해 순위를 매기고, 1~{GUILD_RANK_WEIGHTS.length}등 점수를 더한 비율로 총량을 나눠요. 페이즈가 높은 머리일수록 순위 점수가 커요.</p>
          <div className="grid grid-cols-5 gap-1 text-center text-[10.5px]">
            {GUILD_RANK_WEIGHTS.map((w, i) => (
              <div key={i} className="rounded-md bg-slate-900 py-1">
                <div className="text-slate-400">{i + 1}등</div>
                <b className="text-slate-100">{w}</b>
              </div>
            ))}
          </div>
          <p>보상은 마감 때 길드 세금으로 들어가요.</p>
          <p>마감 3시간 전부터는 물안개가 껴서 순위가 가려지고, 마감 뒤에 걷혀요.</p>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

function PartsSheet({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="머리 안내">
      <ModalLayout title="머리 안내" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="divide-y divide-slate-800">
          {GUILD_PARTS.map((p) => (
            <div key={p} className="px-1 py-2">
              <div className="flex items-center gap-2">
                <b className="w-[64px] shrink-0 text-[12.5px]" style={{ color: HEAD_COLOR[p] }}>
                  {GUILD_PART_LABEL[p].name}
                </b>
                <span className="text-[11px] text-slate-300">{GUILD_PART_LABEL[p].desc}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400 break-keep">{GUILD_PART_LORE[p]}</p>
              <div className="mt-1 text-[10px] text-slate-500">성공 확률 {GUILD_EXTRA[p].p.map((x) => Math.round(x * 100)).join(' · ')}%</div>
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

function RecordsSheet({ history, onClose }: { history: Me['history']; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="내 공격 기록">
      <ModalLayout title="내 공격 기록" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="divide-y divide-slate-800">
          {history.map((h) => (
            <div key={h.id} className="flex items-center gap-2 px-1 py-2 text-[12px]">
              <span className="w-[44px] shrink-0 text-[10.5px] text-slate-400">{h.kstDate.slice(5).replace('-', '.')}</span>
              <b className="text-slate-100">{GUILD_PART_LABEL[h.part].name}</b>
              <span className="truncate text-[10.5px] text-slate-500">{h.ended === 'counter' ? '반격' : h.ended === 'max' ? '급류 끝까지' : h.ended ? '' : '진행 중'}</span>
              <span className="ml-auto font-mono text-slate-100">{man(h.score)}</span>
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}
