'use client';

/**
 * 길드 쟁탈 월드보스(오두룡 카르나스, 0257) 화면 — 시안 v3(12-01 사용자 승인 "이 시안으로 1차 구현"):
 * 목록 대신 **보스 몸 위에서** 머리 다섯을 직접 눌러 고른다. 무대 300px·전신 256px, 머리마다 지금 1등 길드 표식(색·이름·페이즈),
 * 고른 머리는 그림 윤곽 그대로 금빛 테두리(머리별 9프레임 마스크)·나머지는 어둡게. 협곡 석판 판넬·물결 막대·물방울 10타.
 * 운영자 소환 사실은 쓰지 않는다.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';

import { BackFab } from '@/components/BackNav';
import { GuildBadge } from '@/components/GuildBadge';
import { ModalButton, ModalLayout } from '@/components/ModalLayout';
import { ModalShell } from '@/components/ModalShell';
import { useResourceToast } from '@/components/ResourceToast';
import * as haptic from '@/lib/game/haptic';
import { GUILD_PARTS, GUILD_PART_LABEL, GUILD_POOL_PER_PHASE, GUILD_RANK_WEIGHTS, type GuildHit, type GuildPart, guildPartPhase } from '@/lib/game/world-boss/guild';
import type { GuildRunResult } from '@/lib/game/world-boss/guild-server';
import type { GuildBossDetail, GuildRef } from '@/lib/game/world-boss/guild-queries';
import { modalHistory } from '@/lib/ui/modal-history';

import { equipBestAction, guildAttackAction } from '../actions';

const PIX = { imageRendering: 'pixelated' as const };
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
const rankText = (r: number | null) => (r == null ? '순위 밖' : `${r}등`);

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
  return <div className={`wbg-tablet rounded-xl px-3 py-2.5 ${className}`}>{children}</div>;
}
function RankNum({ i }: { i: number }) {
  // 로마 숫자(Ⅰ Ⅱ)는 앱 글꼴에 없어 다른 글꼴로 대체돼 어색했다(12-01 사용자 '폰트가 이상해') — 숫자 그대로, 금빛으로.
  return <span className="wbg-engr w-4 shrink-0 text-center font-black">{i + 1}</span>;
}
/** 흐르는 물결 막대. */
function Ripple({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-[6px] flex-1 rounded-full bg-slate-800">
      <div className="wbg-ripple h-[6px] rounded-full transition-[width] duration-300" style={{ width: `${Math.max(2, Math.min(100, pct))}%`, background: `repeating-linear-gradient(90deg,${color} 0 10px,${color}cc 10px 20px)` }} />
    </div>
  );
}

function remain(ms: number): string {
  const m = Math.ceil(ms / 60_000);
  if (m <= 0) return '곧 마감';
  const h = Math.floor(m / 60);
  return h > 0 ? `마감까지 ${h}시간 ${m % 60}분` : `마감까지 ${m}분`;
}

export type HydraFx = { idle: string; masks: Record<GuildPart, string>; outlines: Record<GuildPart, string> };

/** 무대 — 협곡(눌러 어둡게) + 전신 보스(대기 9프레임) + 고른 머리 테두리(마스크) + 표식 + 누르는 영역. */
function HydraStage({
  d,
  bgSrc,
  fx,
  sel,
  onPick,
  dimOthers = true,
  flags = true,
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
  top: React.ReactNode;
  children?: React.ReactNode;
}) {
  const ended = d.status !== 'active';
  const left = `calc(50% - ${BOSS / 2}px)`;
  return (
    <div className="relative overflow-hidden bg-slate-950" style={{ height: STAGE_H }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bgSrc} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ ...PIX, filter: 'brightness(.5) saturate(.45)' }} />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,23,.65)_0%,transparent_24%,transparent_72%,rgba(2,6,23,.9)_100%)]" />
      <div className={`absolute bottom-0 ${ended ? 'opacity-50 grayscale' : ''}`} style={{ left, width: BOSS, height: BOSS }}>
        <div className={`wbg-idle wbg-fade absolute inset-0 transition-[filter] duration-200 ${sel && dimOthers ? 'wbg-dim' : 'wbg-lit'}`} style={{ backgroundImage: `url(${fx.idle})` }} />
        {sel ? (
          <>
            {/* 고른 머리 밝게(부드러운 마스크 — 목 아래로 흐려짐) */}
            <div key={`m${sel}`} className="wbg-idle wbg-mask absolute inset-0" style={{ backgroundImage: `url(${fx.idle})`, WebkitMaskImage: `url(${fx.masks[sel]})`, maskImage: `url(${fx.masks[sel]})` }} />
            {/* 금빛 윤곽선 — 그림이 배경과 맞닿는 곳만(정확한 테두리) */}
            <div key={`o${sel}`} className="wbg-idle wbg-outline absolute inset-0" style={{ backgroundImage: `url(${fx.outlines[sel]})` }} />
          </>
        ) : null}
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
                  className={`pointer-events-none absolute z-[5] flex -translate-x-1/2 -translate-y-full items-center gap-[3px] whitespace-nowrap rounded-full border bg-slate-950/80 px-[5px] font-mono text-[9px] leading-[1.6] font-extrabold text-slate-100 transition-[opacity,transform] duration-200 ${
                    on ? 'scale-[1.15] border-amber-200 opacity-100 shadow-[0_0_10px_rgba(253,230,138,.6)]' : sel ? 'border-amber-200/40 opacity-35' : 'border-amber-200/45'
                  }`}
                  style={{ left: x, top: y }}
                >
                  <span className="h-[6px] w-[6px] rounded-full" style={{ background: top1 ? colorOf(g, top1.guildId) : '#475569' }} />
                  <span className="max-w-[54px] truncate font-sans">{g?.name ?? '비어 있음'}</span>
                  <span className="text-emerald-300">P{v.stage + 1}</span>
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
                className="cursor-pointer fill-transparent transition-[fill] duration-150 hover:fill-amber-200/[.08] active:fill-amber-200/20"
                onClick={() => onPick(p)}
              />
            ))}
          </svg>
        ) : null}
        {children}
      </div>
      {top}
    </div>
  );
}

type Me = NonNullable<GuildBossDetail['me']>;

export function GuildBossView({ detail, bgSrc, fx, bossName }: { detail: GuildBossDetail; bgSrc: string; fx: HydraFx; bossName: string }) {
  const router = useRouter();
  const { showError } = useResourceToast();
  const [view, setView] = useState<'board' | 'battle'>('board');
  // 처음엔 아무 머리도 고르지 않는다(실수로 공격하지 않게, 시안 v3).
  const [sel, setSel] = useState<GuildPart | null>(null);
  const [run, setRun] = useState<GuildRunResult | null>(null);
  const [sheet, setSheet] = useState<'reward' | 'parts' | 'records' | 'gear' | null>(null);
  const [pending, start] = useTransition();
  const keyRef = useRef<string | null>(null);
  // 낙관적으로 줄인 남은 공격 — 새 데이터(router.refresh)가 오면 base가 달라져 버려진다.
  const [used, setUsed] = useState<{ base: GuildBossDetail } | null>(null);
  const d = detail;
  const me = d.me;
  const active = d.status === 'active';
  const attacksLeft = me && used?.base !== detail ? me.attacksLeftToday : 0;

  // 휴대폰 뒤로가기 — 전투 중이면 결과로, 그 밖은 첫 화면으로(여왕과 같은 방식).
  const battleCtl = useRef<{ skip: () => boolean } | null>(null);
  const onHardBack = useRef<() => boolean>(() => false);
  useEffect(() => {
    onHardBack.current = () => {
      if (view === 'battle' && battleCtl.current?.skip()) return true;
      setRun(null);
      setView('board');
      router.refresh();
      return false;
    };
  }, [view, router]);
  const inSub = view !== 'board';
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
  function attack() {
    if (!sel) return;
    keyRef.current ??= crypto.randomUUID();
    const key = keyRef.current;
    const part = sel;
    start(async () => {
      const r = await guildAttackAction(d.id, part, key).catch(() => ({ status: 'error' as const, code: 'UNKNOWN' as const, message: '연결이 끊겼어요. 다시 눌러 주세요.' }));
      if (r.status !== 'success') {
        showError(r.message);
        if (r.code !== 'UNKNOWN' && r.code !== 'RATE_LIMITED') keyRef.current = null;
        return;
      }
      keyRef.current = null;
      setUsed({ base: detail });
      setRun(r.run);
      setView('battle');
    });
  }
  function equipBest() {
    start(async () => {
      const r = await equipBestAction(d.id).catch(() => ({ status: 'error' as const, message: '연결이 끊겨 바꾸지 못했어요. 다시 시도해 주세요.' }));
      if (r.status !== 'success') showError(r.message ?? '지금은 처리할 수 없어요.');
    });
  }
  function closeBattle() {
    setRun(null);
    setSel(null);
    setView('board');
    router.refresh();
  }

  let cta: React.ReactNode;
  if (!active) cta = <PrimaryButton disabled>{d.status === 'settling' ? '정산 중' : '쟁탈 종료'}</PrimaryButton>;
  else if (!me) cta = <PrimaryButton disabled>로그인이 필요해요</PrimaryButton>;
  else if (!me.guildId) cta = <PrimaryButton disabled>길드에 가입하면 공격할 수 있어요</PrimaryButton>;
  else if (attacksLeft <= 0) cta = <PrimaryButton disabled>오늘 공격을 마쳤어요</PrimaryButton>;
  else if (!sel) cta = <PrimaryButton disabled>공격할 머리를 골라 주세요</PrimaryButton>;
  else
    cta = (
      <PrimaryButton onClick={attack} disabled={pending || (me.loadout?.power ?? 0) <= 0}>
        {(me.loadout?.power ?? 0) <= 0 ? '장비를 장착해 주세요' : `${GUILD_PART_LABEL[sel].name} 공격`}
      </PrimaryButton>
    );

  return (
    <div className="pb-2">
      {view === 'board' && (
        <>
          <HydraStage
            d={d}
            bgSrc={bgSrc}
            fx={fx}
            sel={sel}
            onPick={pick} // 끝난 뒤에도 머리를 눌러 최종 순위를 본다(공격 버튼만 막힌다)
            top={<BoardTop d={d} bossName={bossName} attacksLeft={attacksLeft} sel={sel} onReward={() => setSheet('reward')} onParts={() => setSheet('parts')} onRecords={me && me.hits.length > 0 ? () => setSheet('records') : null} />}
          />
          <div className="space-y-2.5 px-3 pt-3">
            <PartPanel d={d} sel={sel} />
            <RankingTablet d={d} />
          </div>
          <FloatingBar>
            {active && me?.guildId ? <SecondaryButton onClick={() => setSheet('gear')}>장비 보기</SecondaryButton> : null}
            {cta}
          </FloatingBar>
        </>
      )}
      {view === 'battle' && run && <Battle key={run.hitId} d={d} run={run} bgSrc={bgSrc} fx={fx} onDone={closeBattle} ctlRef={battleCtl} />}
      {sheet === 'reward' && <RewardSheet d={d} onClose={() => setSheet(null)} />}
      {sheet === 'parts' && <PartsSheet onClose={() => setSheet(null)} />}
      {sheet === 'records' && me && <RecordsSheet hits={me.hits} onClose={() => setSheet(null)} />}
      {sheet === 'gear' && me && <GearSheet me={me} pending={pending} onEquipBest={equipBest} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ── 첫 화면 ─────────────────────────────────────────────────────────────────

function BoardTop({ d, bossName, attacksLeft, sel, onReward, onParts, onRecords }: { d: GuildBossDetail; bossName: string; attacksLeft: number; sel: GuildPart | null; onReward: () => void; onParts: () => void; onRecords: (() => void) | null }) {
  const active = d.status === 'active';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <BackFab fallback="/guild/map" className="absolute top-3 left-3 z-10" />
      <div className="pointer-events-none absolute top-3 right-[92px] left-[52px] z-[7] flex flex-col">
        <span className="flex items-center gap-1.5">
          <span className={`rounded-[4px] px-1 text-[9px] leading-[1.5] font-extrabold ${active ? 'bg-emerald-700/90 text-emerald-50' : 'bg-slate-700 text-slate-200'}`}>{active ? '길드 쟁탈' : '쟁탈 종료'}</span>
          <h1 className="truncate text-[17px] font-extrabold text-slate-100 [text-shadow:0_1px_3px_#000]">{bossName}</h1>
        </span>
        <span className="text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">{active ? remain(new Date(d.leaveAt).getTime() - now) : d.status === 'settling' ? '정산 중' : '쟁탈이 끝났어요'}</span>
      </div>
      <div className="absolute top-3 right-3 z-[8] flex flex-col items-end gap-1">
        <button type="button" onClick={onReward} className="rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-100">
          보상 안내
        </button>
        <button type="button" onClick={onParts} className="rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-100">
          머리 안내
        </button>
        {onRecords ? (
          <button type="button" onClick={onRecords} className="rounded-full border border-amber-300/60 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-100">
            내 기록
          </button>
        ) : null}
      </div>
      {sel ? (
        <span className="pointer-events-none absolute bottom-2.5 left-1/2 z-[7] -translate-x-1/2 rounded-full border border-amber-200/50 bg-slate-950/60 px-2 text-[12px] font-black text-amber-200 [text-shadow:0_1px_3px_#000]">
          {GUILD_PART_LABEL[sel].name}
        </span>
      ) : active && d.me?.guildId ? (
        <span className="pointer-events-none absolute right-3 bottom-2.5 z-[7] text-right text-[10.5px] text-slate-300 [text-shadow:0_1px_2px_#000]">
          오늘 공격 <b className="text-[15px] text-slate-50">{attacksLeft}</b>번
        </span>
      ) : null}
    </>
  );
}

function PartPanel({ d, sel }: { d: GuildBossDetail; sel: GuildPart | null }) {
  if (!sel) {
    return (
      <Tablet className="text-center text-[12px] text-slate-300">
        {d.status === 'active' ? '공격할 머리를 눌러 주세요' : '머리를 눌러 최종 순위를 볼 수 있어요'}
      </Tablet>
    );
  }
  const v = d.parts.find((p) => p.part === sel)!;
  const top = v.standings.filter((s) => s.rank != null).slice(0, 3);
  const max = Math.max(1, ...top.map((s) => s.damage));
  const gid = d.me?.guildId ?? null;
  return (
    <Tablet>
      <div className="flex items-center gap-1.5">
        <b className="text-[13px] text-slate-100">{GUILD_PART_LABEL[sel].name}</b>
        <span className="font-mono text-[11px] text-emerald-300">P{v.stage + 1}</span>
        <span className="truncate text-[10.5px] text-slate-400">{GUILD_PART_LABEL[sel].desc}</span>
      </div>
      {top.length === 0 ? (
        <div className="mt-2 text-[11px] text-slate-400">아직 아무 길드도 공격하지 않았어요.</div>
      ) : (
        <div className="mt-2 space-y-1 text-[11px]">
          {top.map((s, i) => {
            const g = d.guilds[s.guildId];
            const c = colorOf(g, s.guildId);
            return (
              <div key={s.guildId} className={`flex items-center gap-2 ${s.guildId === gid ? '-mx-1 rounded-md bg-emerald-500/10 px-1' : ''}`}>
                <RankNum i={i} />
                <span className="w-14 shrink-0 truncate font-bold" style={{ color: c }}>
                  {g?.name ?? ''}
                </span>
                <Ripple pct={(s.damage / max) * 100} color={c} />
                <span className="w-[76px] shrink-0 whitespace-nowrap text-right font-mono text-slate-100">{man(s.damage)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Tablet>
  );
}

function RankingTablet({ d }: { d: GuildBossDetail }) {
  const gid = d.me?.guildId ?? null;
  const ended = d.status !== 'active';
  return (
    <Tablet>
      <div className="flex items-center">
        <span className="wbg-engr text-[12px] font-bold tracking-wide">쟁탈 석판</span>
        <span className="ml-auto text-[10px] text-slate-400">{ended ? '길드 세금' : '길드 세금 예상'}</span>
      </div>
      {d.ranking.length === 0 ? (
        <div className="mt-1.5 text-[11.5px] text-slate-400">아직 순위가 없어요.</div>
      ) : (
        <div className="mt-1.5 space-y-1 text-[12px]">
          {d.ranking.map((r, i) => {
            const g = d.guilds[r.guildId];
            return (
              <div key={r.guildId} className={`flex items-center gap-2 ${r.guildId === gid ? '-mx-1 rounded-md bg-emerald-500/10 px-1' : ''}`}>
                <RankNum i={i} />
                <GuildBadge emblemUrl={g?.emblemUrl ?? null} emblemColor={g?.emblemColor ?? null} name={g?.name ?? '사라진 길드'} size={13} className="min-w-0 truncate font-bold text-slate-100" />
                {r.firsts > 0 ? <span className="shrink-0 text-[10px] text-slate-400">1등 {r.firsts}곳</span> : null}
                {r.guildId === gid ? <span className="shrink-0 text-[10px] text-emerald-300">우리</span> : null}
                <span className="ml-auto shrink-0 font-mono text-slate-100">💎{n(r.diamond)}</span>
                <span className="w-[52px] shrink-0 text-right font-mono text-[11px] text-slate-400">📦{n(r.boxes)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Tablet>
  );
}

// ── 전투 ────────────────────────────────────────────────────────────────────

function Battle({ d, run, bgSrc, fx, onDone, ctlRef }: { d: GuildBossDetail; run: GuildRunResult; bgSrc: string; fx: HydraFx; onDone: () => void; ctlRef: React.RefObject<{ skip: () => boolean } | null> }) {
  const [shown, setShown] = useState(0);
  const done = shown >= run.hits.length;
  const [card, setCard] = useState(false);
  const dealt = run.hits.slice(0, shown).reduce((a, h) => a + h.d, 0);
  const last: GuildHit | undefined = run.hits[shown - 1];
  useEffect(() => {
    ctlRef.current = {
      skip: () => {
        if (card) return false;
        setShown(run.hits.length);
        setCard(true);
        return true;
      },
    };
    return () => {
      ctlRef.current = null;
    };
  }, [ctlRef, card, run.hits.length]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setCard(true), 700);
    return () => clearTimeout(t);
  }, [done]);

  const ph = guildPartPhase(run.partBefore + dealt);
  const gid = run.guildId;
  const st = run.standings;
  const myIdx = st.findIndex((s) => s.guildId === gid);
  const near = st.filter((_, i) => Math.abs(i - myIdx) <= 1);
  const mineFinal = myIdx >= 0 ? st[myIdx]!.damage : run.score;
  const shownOf = (s: { guildId: string; damage: number }) => (s.guildId === gid ? mineFinal - run.score + dealt : s.damage);
  const max = Math.max(1, ...near.map(shownOf));
  const [cx, cy] = CENTER[run.part];
  const big = !!last && (last.c || last.r === 'pulse');

  function next() {
    if (done) return;
    haptic.hit();
    setShown((v) => v + 1);
  }

  return (
    <div className="pb-2">
      <HydraStage
        d={d}
        bgSrc={bgSrc}
        fx={fx}
        sel={run.part}
        flags={false}
        top={
          <div className="absolute top-3 right-3 left-3 z-[7] flex items-center gap-1.5">
            <span className="rounded-[4px] bg-emerald-700/90 px-1 text-[9px] font-extrabold text-emerald-50">
              {GUILD_PART_LABEL[run.part].name} P{ph.stage + 1}
            </span>
            <span className="ml-auto text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">
              {shown} / {run.hits.length}
            </span>
          </div>
        }
      >
        {last ? (
          <>
            {last.r !== 'miss' ? <div key={`fx${shown}`} className={`wbg-fx wbg-fx-${run.part} ${big ? 'wbg-fx-big' : ''} pointer-events-none absolute z-[4]`} style={{ left: cx, top: cy }} /> : null}
            <div key={`d${shown}`} className="wbg-pop pointer-events-none absolute z-[6] -translate-x-1/2 text-center" style={{ left: Math.min(200, Math.max(56, cx)), top: Math.max(4, cy - 54) }}>
              <div className={`text-[26px] font-black whitespace-nowrap [text-shadow:0_2px_4px_#000] ${last.r === 'miss' ? 'text-slate-300' : last.c ? 'text-amber-200' : big ? 'text-emerald-200' : 'text-slate-50'}`}>
                {last.r === 'miss' ? '빗나감' : `-${man(last.d)}`}
              </div>
              {big ? <div className="text-[10.5px] font-bold text-amber-300 [text-shadow:0_1px_2px_#000]">{[last.r === 'pulse' ? GUILD_PART_LABEL[run.part].react : null, last.c ? '치명' : null].filter(Boolean).join(' · ')}</div> : null}
            </div>
          </>
        ) : null}
      </HydraStage>
      <div className="space-y-2.5 px-3 py-3">
        <div className="flex justify-between">
          {run.hits.map((h, i) => (
            <div
              key={i}
              className={`wbg-drop grid h-[26px] w-[23px] place-items-center text-[8.5px] font-black tabular-nums ${
                i >= shown ? 'bg-slate-900 text-slate-600' : h.r === 'miss' ? 'bg-slate-700 text-slate-300' : h.c ? 'bg-amber-600 text-amber-50 shadow-[0_0_8px_rgba(251,191,36,.6)]' : 'bg-cyan-700 text-cyan-50 shadow-[0_0_8px_rgba(34,211,238,.5)]'
              }`}
            >
              {i >= shown ? i + 1 : h.r === 'miss' ? '-' : Math.floor(h.d / 1e4)}
            </div>
          ))}
        </div>
        {near.length > 0 ? (
          <Tablet>
            <div className="flex text-[11px] text-slate-400">
              <span>{GUILD_PART_LABEL[run.part].name} 다툼</span>
              <span className="ml-auto">이번 공격 +{man(dealt)}</span>
            </div>
            <div className="mt-1.5 space-y-1 text-[11.5px]">
              {[...near]
                .sort((a, b) => shownOf(b) - shownOf(a))
                .map((s) => {
                  const g = d.guilds[s.guildId];
                  const c = colorOf(g, s.guildId);
                  return (
                    <div key={s.guildId} className="flex items-center gap-2">
                      <b className="w-16 shrink-0 truncate" style={{ color: c }}>
                        {g?.name ?? ''}
                      </b>
                      <Ripple pct={(shownOf(s) / max) * 100} color={c} />
                      <span className="w-[76px] shrink-0 whitespace-nowrap text-right font-mono text-slate-100">{man(shownOf(s))}</span>
                    </div>
                  );
                })}
            </div>
          </Tablet>
        ) : null}
        <button type="button" onClick={next} disabled={done} className={`h-11 w-full ${JADE_BTN}`}>
          {done ? '공격 끝' : `공격 · ${run.hits.length - shown}번 남음`}
        </button>
      </div>
      {card ? <ResultCard d={d} run={run} onDone={onDone} /> : null}
    </div>
  );
}

function ResultCard({ d, run, onDone }: { d: GuildBossDetail; run: GuildRunResult; onDone: () => void }) {
  const g = d.guilds[run.guildId];
  const pb = guildPartPhase(run.partBefore);
  const pa = guildPartPhase(run.partAfter);
  const myIdx = run.standings.findIndex((s) => s.guildId === run.guildId);
  const below = myIdx >= 0 ? run.standings[myIdx + 1] : undefined;
  const above = myIdx > 0 ? run.standings[myIdx - 1] : undefined;
  const mine = myIdx >= 0 ? run.standings[myIdx]! : null;
  const up = (run.rankAfter ?? 99) < (run.rankBefore ?? 99);
  const sub = !mine ? '' : up && below ? `${d.guilds[below.guildId]?.name ?? '다른 길드'}를 ${man(mine.damage - below.damage)} 차이로 앞질렀어요` : above ? `바로 위 길드까지 ${man(above.damage - mine.damage)}` : below ? `2등과 ${man(mine.damage - below.damage)} 차이` : '';
  return (
    <ModalShell onClose={onDone} label="공격 결과">
      <ModalLayout title={`${GUILD_PART_LABEL[run.part].name} · 10타 합`} footer={<ModalButton tone="primary" onClick={onDone}>확인</ModalButton>}>
        <div className="space-y-2.5 text-center">
          <div className="text-[28px] font-black text-slate-50">{man(run.score)}</div>
          <div className="wbg-tablet rounded-xl px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">
              {g?.name ?? '우리 길드'} · {GUILD_PART_LABEL[run.part].name} 순위
            </div>
            <div className="mt-1 flex items-center justify-center gap-3">
              {run.rankBefore !== run.rankAfter ? (
                <>
                  <span className="text-[20px] font-black text-slate-500">{rankText(run.rankBefore)}</span>
                  <span className="text-[18px] text-emerald-300">→</span>
                </>
              ) : null}
              <span className={`text-[26px] font-black ${run.rankAfter === 1 ? 'wbg-engr' : run.rankAfter ? 'text-amber-200' : 'text-slate-400'}`}>{rankText(run.rankAfter)}</span>
            </div>
            {sub ? <div className="text-[11px] text-slate-300">{sub}</div> : null}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-left text-[10.5px]">
            <div className="rounded-lg bg-black/30 px-2 py-1.5">
              <div className="text-slate-400">머리 페이즈</div>
              <b className="text-slate-100">{pb.stage === pa.stage ? `P${pa.stage + 1}` : `P${pb.stage + 1} → P${pa.stage + 1}`}</b>
            </div>
            <div className="rounded-lg bg-black/30 px-2 py-1.5">
              <div className="text-slate-400">길드 세금 예상</div>
              <b className="text-slate-100">{run.diamondBefore === run.diamondAfter ? `💎${n(run.diamondAfter)}` : `💎${n(run.diamondBefore)} → ${n(run.diamondAfter)}`}</b>
            </div>
          </div>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

// ── 시트 ────────────────────────────────────────────────────────────────────

function GearSheet({ me, pending, onEquipBest, onClose }: { me: Me; pending: boolean; onEquipBest: () => void; onClose: () => void }) {
  const power = me.loadout?.power ?? 0;
  return (
    <ModalShell onClose={onClose} label="내 장비">
      <ModalLayout
        title="내 장비"
        subtitle={`한 번 공격 약 ${man(Math.round(power * 10 * 1.05))}`}
        footer={
          <>
            <ModalButton onClick={onClose}>닫기</ModalButton>
            <ModalButton tone="primary" grow={2} onClick={onEquipBest} disabled={pending}>
              추천 장비 장착
            </ModalButton>
          </>
        }
      >
        <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
          {(['weapon', 'armor', 'accessory'] as const).map((slot) => {
            const p = me.loadout?.pieces.find((x) => x.slot === slot);
            return (
              <div key={slot} className="rounded-lg bg-slate-900 py-2">
                {p?.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} alt="" className="mx-auto h-10 w-10" style={PIX} />
                ) : (
                  <div className="mx-auto h-10 w-10 rounded-md bg-slate-800" />
                )}
                <div className={`mt-1 ${p?.av ? 'text-amber-200' : 'text-slate-300'}`}>{p ? `+${p.level}${p.av ? ' · 아바타' : ''}` : '없음'}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[10.5px] leading-snug text-slate-400">대표 아바타를 만들 때 입은 장비와 같은 장비를 끼면 그 부위 전투력이 50% 올라요.</p>
      </ModalLayout>
    </ModalShell>
  );
}

function RewardSheet({ d, onClose }: { d: GuildBossDetail; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="보상 안내">
      <ModalLayout title="보상 안내" subtitle={`지금 보상 총량 💎${n(d.pool.diamond)} 📦${n(d.pool.boxes)}`} footer={<ModalButton onClick={onClose}>닫기</ModalButton>}>
        <div className="space-y-2 text-[11.5px] leading-relaxed text-slate-300">
          <p>
            모든 길드가 넣은 피해가 쌓일수록 보상 총량이 커져요. 피해가 일정량 쌓일 때마다 💎{n(GUILD_POOL_PER_PHASE.diamond)} 📦{n(GUILD_POOL_PER_PHASE.boxes)}씩 늘어나요.
          </p>
          <p>머리마다 길드 피해 순위를 매기고, 1~5등 점수를 더한 비율로 총량을 나눠요. 페이즈가 높은 머리일수록 순위 점수가 커요.</p>
          <div className="flex gap-1 text-center text-[10.5px]">
            {GUILD_RANK_WEIGHTS.map((w, i) => (
              <div key={i} className="flex-1 rounded-md bg-slate-900 py-1">
                <div className="text-slate-400">{i + 1}등</div>
                <b className="text-slate-100">{w}</b>
              </div>
            ))}
          </div>
          <p>순위에 들려면 그 머리 피해의 5% 이상을 넣어야 해요. 보상은 보스가 사라질 때 길드 세금으로 들어가요.</p>
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

function PartsSheet({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="머리 안내">
      <ModalLayout title="머리 안내" subtitle="어느 머리를 쳐도 평균 피해는 같아요" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="divide-y divide-slate-800">
          {GUILD_PARTS.map((p) => (
            <div key={p} className="flex items-center gap-2 px-1 py-2">
              <b className="w-[64px] shrink-0 text-[12.5px] text-slate-100">{GUILD_PART_LABEL[p].name}</b>
              <span className="text-[11px] text-slate-300">{GUILD_PART_LABEL[p].desc}</span>
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}

function RecordsSheet({ hits, onClose }: { hits: Me['hits']; onClose: () => void }) {
  const fmt = useMemo(() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), []);
  return (
    <ModalShell onClose={onClose} label="내 공격 기록">
      <ModalLayout title="내 공격 기록" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="divide-y divide-slate-800">
          {hits.map((h) => (
            <div key={h.id} className="flex items-center gap-2 px-1 py-2 text-[12px]">
              <span className="w-[88px] shrink-0 text-[10.5px] text-slate-400">{fmt.format(new Date(h.at))}</span>
              <b className="text-slate-100">{GUILD_PART_LABEL[h.part].name}</b>
              <span className="ml-auto font-mono text-slate-100">{man(h.score)}</span>
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}
