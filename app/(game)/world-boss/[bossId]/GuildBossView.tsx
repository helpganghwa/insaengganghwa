'use client';

/**
 * 길드 쟁탈 월드보스(오두룡 카르나스, 0257) 화면 — 시안 v5(12-01 사용자 승인): 여왕과 같은 흐름(첫 화면 → 준비 → 10타 → 마무리)에
 * 부위(머리 다섯)와 길드 순위를 더했다. 대표 색 비취. 무대 배경은 어둡게 눌러 비취 보스가 묻히지 않게(12-01 비교 V2).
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

/** 머리 자리(정지 그림 256px 기준) — 전투 무대가 원본을 잘라 키운다(12-01 사용자: 새로 생성하지 않고 잘라 쓰기). */
const HEAD_BOX: Record<GuildPart, [number, number, number, number]> = {
  ice: [4, 88, 72, 164],
  bolt: [50, 44, 110, 116],
  crown: [96, 18, 160, 98],
  stone: [146, 44, 206, 116],
  wave: [184, 88, 252, 164],
};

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
function PrimaryButton({ children, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} className={`flex-1 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 text-[14px] font-black text-emerald-50 shadow-[0_2px_10px_rgba(0,0,0,.4)] active:scale-[.97] disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-800 disabled:text-slate-400 disabled:active:scale-100 ${className}`}>
      {children}
    </button>
  );
}
/** 대기 애니(9프레임 왕복) + 금빛 테두리. size = 화면 px. */
function HydraIdle({ idleSrc, size, className = '', style }: { idleSrc: string; size: number; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      role="img"
      aria-label="오두룡 카르나스"
      className={`wbg-idle ${className}`}
      style={{ ...PIX, width: size, height: size, backgroundImage: `url(${idleSrc})`, backgroundSize: '900% 100%', filter: 'drop-shadow(0 0 1px #fde68a) drop-shadow(0 0 6px rgba(253,230,138,.45))', ...style }}
    />
  );
}

/** 무대 배경 — 협곡을 눌러 보스가 앞으로 나오게. */
function StageBg({ bgSrc }: { bgSrc: string }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bgSrc} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ ...PIX, filter: 'brightness(.5) saturate(.45)' }} />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,23,0.6)_0%,transparent_30%,transparent_55%,rgba(2,6,23,0.95)_100%)]" />
    </>
  );
}

function remain(ms: number): string {
  const m = Math.ceil(ms / 60_000);
  if (m <= 0) return '곧 마감';
  const h = Math.floor(m / 60);
  return h > 0 ? `마감까지 ${h}시간 ${m % 60}분` : `마감까지 ${m}분`;
}

type Me = NonNullable<GuildBossDetail['me']>;

export function GuildBossView({ detail, spriteSrc, bgSrc, idleSrc, bossName }: { detail: GuildBossDetail; spriteSrc: string; bgSrc: string; idleSrc: string; bossName: string }) {
  const router = useRouter();
  const { showError } = useResourceToast();
  const [view, setView] = useState<'board' | 'prep' | 'battle'>('board');
  const [part, setPart] = useState<GuildPart>(() => bestDefaultPart(detail));
  const [run, setRun] = useState<GuildRunResult | null>(null);
  const [sheet, setSheet] = useState<'reward' | 'parts' | 'records' | null>(null);
  const [pending, start] = useTransition();
  const keyRef = useRef<string | null>(null);
  // 낙관적으로 줄인 남은 공격 — 새 데이터(router.refresh)가 오면 base가 달라져 버려진다.
  const [used, setUsed] = useState<{ base: GuildBossDetail } | null>(null);
  const d = detail;
  const me = d.me;
  const active = d.status === 'active';
  const attacksLeft = me && used?.base !== detail ? me.attacksLeftToday : 0;

  // 휴대폰 뒤로가기 — 준비·전투에 있는 동안 기록 한 칸(여왕과 같은 방식). 전투 중이면 결과로, 그 밖은 첫 화면으로.
  const battleCtl = useRef<{ skip: () => boolean } | null>(null);
  const onHardBack = useRef<() => boolean>(() => false);
  useEffect(() => {
    onHardBack.current = () => {
      if (view === 'battle' && battleCtl.current?.skip()) return true;
      const fromBattle = view === 'battle';
      setRun(null);
      setView('board');
      if (fromBattle) router.refresh();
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

  function attack() {
    keyRef.current ??= crypto.randomUUID();
    const key = keyRef.current;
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
    setView('board');
    router.refresh();
  }

  let cta: React.ReactNode;
  if (!active) cta = <PrimaryButton disabled>{d.status === 'settling' ? '정산 중' : '쟁탈 종료'}</PrimaryButton>;
  else if (!me) cta = <PrimaryButton disabled>로그인이 필요해요</PrimaryButton>;
  else if (!me.guildId) cta = <PrimaryButton disabled>길드에 가입하면 공격할 수 있어요</PrimaryButton>;
  else if (attacksLeft <= 0) cta = <PrimaryButton disabled>오늘 공격을 마쳤어요</PrimaryButton>;
  else cta = <PrimaryButton onClick={() => setView('prep')}>공격하기</PrimaryButton>;

  return (
    <div className="pb-2">
      {view === 'board' && (
        <>
          <Hero d={d} bgSrc={bgSrc} idleSrc={idleSrc} bossName={bossName} attacksLeft={attacksLeft} onReward={() => setSheet('reward')} onParts={() => setSheet('parts')} onRecords={me && me.hits.length > 0 ? () => setSheet('records') : null} />
          <PartsBoard d={d} />
          <RankingBoard d={d} />
          <FloatingBar>{cta}</FloatingBar>
        </>
      )}
      {view === 'prep' && me && (
        <Prep d={d} me={me} part={part} onPart={setPart} onBack={() => setView('board')} onEquipBest={equipBest} onGo={attack} pending={pending} />
      )}
      {view === 'battle' && run && (
        <Battle key={run.hitId} d={d} run={run} spriteSrc={spriteSrc} bgSrc={bgSrc} onDone={closeBattle} ctlRef={battleCtl} />
      )}
      {sheet === 'reward' && <RewardSheet d={d} onClose={() => setSheet(null)} />}
      {sheet === 'parts' && <PartsSheet spriteSrc={spriteSrc} onClose={() => setSheet(null)} />}
      {sheet === 'records' && me && <RecordsSheet hits={me.hits} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** 처음 고른 부위 — 우리 길드가 이미 순위에 든 부위 중 가장 높은 페이즈, 없으면 왕관 머리. */
function bestDefaultPart(d: GuildBossDetail): GuildPart {
  const gid = d.me?.guildId;
  if (gid) {
    const mine = d.parts.filter((p) => p.standings.some((s) => s.guildId === gid && s.rank != null)).sort((a, b) => b.total - a.total);
    if (mine[0]) return mine[0].part;
  }
  return 'crown';
}

// ── 첫 화면 ─────────────────────────────────────────────────────────────────

function Hero({ d, bgSrc, idleSrc, bossName, attacksLeft, onReward, onParts, onRecords }: { d: GuildBossDetail; bgSrc: string; idleSrc: string; bossName: string; attacksLeft: number; onReward: () => void; onParts: () => void; onRecords: (() => void) | null }) {
  const active = d.status === 'active';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="relative h-[200px] overflow-hidden bg-slate-950">
      <StageBg bgSrc={bgSrc} />
      <BackFab fallback="/guild/map" className="absolute top-3 left-3 z-10" />
      <HydraIdle idleSrc={idleSrc} size={240} className={`absolute top-1 left-1/2 z-[1] -ml-[120px] ${active ? '' : 'opacity-50 grayscale'}`} />
      <div className="absolute top-3 right-[92px] left-[52px] z-[2] flex flex-col">
        <span className="flex items-center gap-1.5">
          <span className={`rounded-[4px] px-1 text-[9px] leading-[1.5] font-extrabold ${active ? 'bg-emerald-700/90 text-emerald-50' : 'bg-slate-700 text-slate-200'}`}>{active ? '길드 쟁탈' : '쟁탈 종료'}</span>
          <h1 className="truncate text-[17px] font-extrabold text-slate-100 [text-shadow:0_1px_3px_#000]">{bossName}</h1>
        </span>
        <span className="text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">{active ? remain(new Date(d.leaveAt).getTime() - now) : d.status === 'settling' ? '정산 중' : d.zoneName}</span>
      </div>
      <div className="absolute top-3 right-3 z-[3] flex flex-col items-end gap-1">
        <button type="button" onClick={onReward} className="rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-100">
          보상 안내
        </button>
        <button type="button" onClick={onParts} className="rounded-full border border-emerald-400/50 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-emerald-100">
          부위 안내
        </button>
        {onRecords ? (
          <button type="button" onClick={onRecords} className="rounded-full border border-amber-300/60 bg-slate-950/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-100">
            내 기록
          </button>
        ) : null}
      </div>
      <div className="absolute inset-x-3 bottom-2.5 z-[2] flex items-end justify-between gap-2">
        <span className="flex flex-col">
          <b className={`text-[24px] leading-none font-black [text-shadow:0_1px_3px_#000] ${active ? 'text-emerald-300' : 'text-slate-300'}`}>{active ? `서버 ${d.serverPhase}페이즈` : `최종 ${d.serverPhase}페이즈`}</b>
          <span className="mt-1 text-[10.5px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            보상 총량 💎{n(d.pool.diamond)} 📦{n(d.pool.boxes)}
          </span>
        </span>
        {active && d.me?.guildId ? (
          <span className="text-right text-[10.5px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            오늘 공격 <b className="text-[15px] text-slate-50">{attacksLeft}</b>번 남음
          </span>
        ) : null}
      </div>
    </div>
  );
}

function PartsBoard({ d }: { d: GuildBossDetail }) {
  const gid = d.me?.guildId ?? null;
  return (
    <div className="px-3 pt-3">
      <div className="mb-1 flex px-1 text-[10.5px] text-slate-500">
        <span>머리 · 색 = 지금 1등 길드</span>
        {gid ? <span className="ml-auto">우리 길드</span> : null}
      </div>
      <div className="divide-y divide-slate-800 overflow-hidden rounded-xl bg-slate-900/60 ring-1 ring-white/[.06]">
        {[...d.parts]
          .sort((a, b) => b.total - a.total)
          .map((p) => {
            const top = p.standings[0];
            const mine = gid ? p.standings.find((s) => s.guildId === gid) : undefined;
            const myIdx = gid ? p.standings.findIndex((s) => s.guildId === gid) : -1;
            const above = myIdx > 0 ? p.standings[myIdx - 1] : null;
            return (
              <div key={p.part} className="flex items-center gap-2 px-2.5 py-2">
                <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: top ? colorOf(d.guilds[top.guildId], top.guildId) : '#334155' }} />
                <b className="w-[64px] shrink-0 text-[12.5px] text-slate-100">{GUILD_PART_LABEL[p.part].name}</b>
                <span className="w-9 shrink-0 font-mono text-[11px] text-emerald-300">P{p.stage + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-400">{top ? d.guilds[top.guildId]?.name ?? '' : '아직 아무도 치지 않았어요'}</span>
                {gid ? (
                  <span className={`shrink-0 text-[10.5px] font-bold ${mine?.rank === 1 ? 'text-emerald-300' : mine?.rank ? 'text-amber-200' : 'text-slate-500'}`}>
                    {mine?.rank ? `${mine.rank}등` : '순위 밖'}
                    {mine?.rank && above ? <span className="ml-1 font-normal text-slate-400">{man(above.damage - mine.damage)} 뒤</span> : null}
                  </span>
                ) : null}
              </div>
            );
          })}
      </div>
    </div>
  );
}

function RankingBoard({ d }: { d: GuildBossDetail }) {
  const gid = d.me?.guildId ?? null;
  const ended = d.status !== 'active';
  return (
    <div className="px-3 pt-3">
      <div className="mb-1 flex px-1 text-[10.5px] text-slate-500">
        <span>길드 순위</span>
        <span className="ml-auto">{ended ? '길드 세금' : '길드 세금 예상'}</span>
      </div>
      {d.ranking.length === 0 ? (
        <div className="rounded-xl bg-slate-900/60 px-3 py-4 text-center text-[11.5px] text-slate-400 ring-1 ring-white/[.06]">아직 순위가 없어요. 먼저 공격해 부위를 차지해 보세요.</div>
      ) : (
        <div className="divide-y divide-slate-800 overflow-hidden rounded-xl bg-slate-900/60 text-[12px] ring-1 ring-white/[.06]">
          {d.ranking.map((r) => {
            const g = d.guilds[r.guildId];
            return (
              <div key={r.guildId} className={`flex items-center gap-2 px-2.5 py-1.5 ${r.guildId === gid ? 'bg-emerald-500/10' : ''}`}>
                <b className={`w-4 text-center ${r.rank === 1 ? 'text-amber-300' : 'text-slate-300'}`}>{r.rank}</b>
                <GuildBadge emblemUrl={g?.emblemUrl ?? null} emblemColor={g?.emblemColor ?? null} name={g?.name ?? '사라진 길드'} size={14} className="min-w-0 truncate font-bold" />
                {r.firsts > 0 ? <span className="shrink-0 text-[10px] text-slate-400">1등 {r.firsts}곳</span> : null}
                <span className="ml-auto shrink-0 font-mono text-slate-100">💎{n(r.diamond)}</span>
                <span className="w-14 shrink-0 text-right font-mono text-[11px] text-slate-400">📦{n(r.boxes)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── 준비 ────────────────────────────────────────────────────────────────────

function Prep({ d, me, part, onPart, onBack, onEquipBest, onGo, pending }: { d: GuildBossDetail; me: Me; part: GuildPart; onPart: (p: GuildPart) => void; onBack: () => void; onEquipBest: () => void; onGo: () => void; pending: boolean }) {
  const gid = me.guildId;
  const pv = d.parts.find((p) => p.part === part)!;
  const top = pv.standings.slice(0, 3);
  const max = Math.max(1, ...pv.standings.map((s) => s.damage));
  const myIdx = gid ? pv.standings.findIndex((s) => s.guildId === gid) : -1;
  const mine = myIdx >= 0 ? pv.standings[myIdx] : undefined;
  const power = me.loadout?.power ?? 0;
  const expect = Math.round(power * 10 * 1.05);
  let hint: string;
  if (!mine) hint = pv.total > 0 ? `순위에 들려면 이 부위 피해의 5% 이상이 필요해요` : '아직 아무도 치지 않은 부위예요';
  else if (mine.rank === 1) hint = pv.standings[1] ? `2등과 ${man(mine.damage - pv.standings[1].damage)} 차이로 1등이에요` : '혼자 1등이에요';
  else if (myIdx > 0) hint = `${mine.rank ? `${mine.rank}등` : '순위 밖'} · 바로 위 길드까지 ${man(pv.standings[myIdx - 1]!.damage - mine.damage)}`;
  else hint = '';
  return (
    <div className="pb-2">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <button type="button" onClick={onBack} className="grid h-8 w-8 place-items-center rounded-full bg-slate-900 text-slate-200" aria-label="뒤로">
          ‹
        </button>
        <b className="text-[15px] text-slate-100">어느 머리를 칠까요?</b>
      </div>
      <div className="grid grid-cols-5 gap-1 px-3">
        {GUILD_PARTS.map((p) => {
          const v = d.parts.find((x) => x.part === p)!;
          const r = gid ? v.standings.find((s) => s.guildId === gid)?.rank ?? null : null;
          const on = p === part;
          return (
            <button key={p} type="button" onClick={() => onPart(p)} className={`rounded-lg py-1.5 text-center ${on ? 'bg-emerald-500/15 ring-2 ring-emerald-400' : 'bg-slate-900 ring-1 ring-white/[.06]'}`}>
              <div className={`text-[11px] ${on ? 'font-black text-slate-50' : 'font-bold text-slate-200'}`}>{GUILD_PART_LABEL[p].name.replace(' 머리', '')}</div>
              <div className="font-mono text-[9.5px] text-emerald-300">P{v.stage + 1}</div>
              <div className={`text-[9.5px] font-bold ${r === 1 ? 'text-emerald-300' : r ? 'text-amber-200' : 'text-slate-500'}`}>{r ? `${r}등` : '-'}</div>
            </button>
          );
        })}
      </div>
      <div className="mx-3 mt-2.5 rounded-xl bg-black/30 p-2.5 ring-1 ring-white/[.06]">
        <div className="flex items-center gap-1.5">
          <b className="text-[13px] text-slate-100">{GUILD_PART_LABEL[part].name}</b>
          <span className="text-[10.5px] text-slate-400">
            {GUILD_PART_LABEL[part].react} · {GUILD_PART_LABEL[part].desc}
          </span>
        </div>
        {top.length > 0 ? (
          <div className="mt-1.5 space-y-1 text-[11px]">
            {top.map((s, i) => {
              const g = d.guilds[s.guildId];
              return (
                <div key={s.guildId} className="flex items-center gap-2">
                  <b className="w-3 text-slate-400">{s.rank ?? '-'}</b>
                  <span className="w-[72px] truncate font-bold" style={{ color: colorOf(g, s.guildId) }}>
                    {g?.name ?? ''}
                  </span>
                  <div className="h-1.5 flex-1 rounded bg-slate-800">
                    <div className="h-1.5 rounded" style={{ width: `${(s.damage / max) * 100}%`, background: colorOf(g, s.guildId) }} />
                  </div>
                  <span className={`w-[76px] shrink-0 whitespace-nowrap text-right font-mono ${i === myIdx ? 'text-emerald-200' : 'text-slate-200'}`}>{man(s.damage)}</span>
                </div>
              );
            })}
          </div>
        ) : null}
        {hint ? <div className="mt-2 rounded-md bg-emerald-500/10 px-2 py-1 text-[10.5px] text-emerald-100">{hint}</div> : null}
      </div>
      <div className="mx-3 mt-2.5 rounded-xl bg-black/30 p-2.5 ring-1 ring-white/[.06]">
        <div className="flex text-[10.5px] text-slate-400">
          <span>내 장비</span>
          <button type="button" onClick={onEquipBest} disabled={pending} className="ml-auto font-bold text-emerald-300 disabled:text-slate-500">
            추천 장비 장착
          </button>
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-[10px]">
          {(['weapon', 'armor', 'accessory'] as const).map((slot) => {
            const p = me.loadout?.pieces.find((x) => x.slot === slot);
            return (
              <div key={slot} className="rounded-lg bg-slate-900 py-1.5">
                {p?.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} alt="" className="mx-auto h-9 w-9" style={PIX} />
                ) : (
                  <div className="mx-auto h-9 w-9 rounded-md bg-slate-800" />
                )}
                <div className={`mt-0.5 ${p?.av ? 'text-amber-200' : 'text-slate-300'}`}>{p ? `+${p.level}${p.av ? ' · 아바타' : ''}` : '없음'}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex text-[11px]">
          <span className="text-slate-400">한 번 공격 예상</span>
          <b className="ml-auto font-mono text-slate-100">약 {man(expect)}</b>
        </div>
      </div>
      <FloatingBar>
        <PrimaryButton onClick={onGo} disabled={pending || power <= 0}>
          {power <= 0 ? '장비를 장착해 주세요' : `${GUILD_PART_LABEL[part].name} 공격`}
        </PrimaryButton>
      </FloatingBar>
    </div>
  );
}

// ── 전투 ────────────────────────────────────────────────────────────────────

function HeadCloseup({ spriteSrc, part, shake }: { spriteSrc: string; part: GuildPart; shake: number }) {
  const [x0, y0, x1, y1] = HEAD_BOX[part];
  const w = x1 - x0;
  const h = y1 - y0;
  const scale = Math.min(150 / w, 150 / h);
  return (
    <div key={shake} className={`relative overflow-hidden ${shake ? 'wbg-hit' : ''}`} style={{ width: w * scale, height: h * scale }}>
      <div
        className="absolute"
        style={{
          ...PIX,
          width: 256 * scale,
          height: 256 * scale,
          left: -x0 * scale,
          top: -y0 * scale,
          backgroundImage: `url(${spriteSrc})`,
          backgroundSize: '100% 100%',
          filter: 'drop-shadow(0 0 1px #fde68a) drop-shadow(0 0 8px rgba(253,230,138,.35))',
        }}
      />
    </div>
  );
}

function Battle({ d, run, spriteSrc, bgSrc, onDone, ctlRef }: { d: GuildBossDetail; run: GuildRunResult; spriteSrc: string; bgSrc: string; onDone: () => void; ctlRef: React.RefObject<{ skip: () => boolean } | null> }) {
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

  const partNow = run.partBefore + dealt;
  const ph = guildPartPhase(partNow);
  const gid = run.guildId;
  // 순위 다툼 막대 — 공격 뒤 순위표 기준으로 우리 길드와 바로 위·아래 길드. 우리 길드 막대는 이번 피해만큼 차오른다.
  const st = run.standings;
  const myIdx = st.findIndex((s) => s.guildId === gid);
  const near = st.filter((_, i) => Math.abs(i - myIdx) <= 1);
  const mineFinal = myIdx >= 0 ? st[myIdx]!.damage : run.score;
  const shownOf = (s: { guildId: string; damage: number }) => (s.guildId === gid ? mineFinal - run.score + dealt : s.damage);
  const max = Math.max(1, ...near.map(shownOf));

  function next() {
    if (done) return;
    haptic.hit();
    setShown((v) => v + 1);
  }

  return (
    <div className="pb-2">
      <div className="relative h-[200px] overflow-hidden bg-slate-950">
        <StageBg bgSrc={bgSrc} />
        <div className="absolute top-3 right-3 left-3 z-[2] flex items-center gap-1.5">
          <span className="rounded-[4px] bg-emerald-700/90 px-1 text-[9px] font-extrabold text-emerald-50">
            {GUILD_PART_LABEL[run.part].name} P{ph.stage + 1}
          </span>
          <span className="ml-auto text-[11px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            {shown} / {run.hits.length}
          </span>
        </div>
        <div className="absolute inset-0 z-[1] grid place-items-center pt-2">
          <HeadCloseup spriteSrc={spriteSrc} part={run.part} shake={shown} />
        </div>
        {last ? (
          <div key={shown} className="wbg-pop absolute inset-x-0 top-[54px] z-[2] text-center">
            <div className={`text-[30px] font-black [text-shadow:0_2px_4px_#000] ${last.r === 'miss' ? 'text-slate-300' : last.c ? 'text-amber-200' : last.r === 'pulse' ? 'text-emerald-200' : 'text-slate-50'}`}>
              {last.r === 'miss' ? '빗나감' : `-${man(last.d)}`}
            </div>
            {last.c || last.r === 'pulse' ? (
              <div className="text-[11px] font-bold text-amber-300 [text-shadow:0_1px_2px_#000]">{[last.r === 'pulse' ? GUILD_PART_LABEL[run.part].react : null, last.c ? '치명' : null].filter(Boolean).join(' · ')}</div>
            ) : null}
          </div>
        ) : null}
        <div className="absolute inset-x-3 bottom-2.5 z-[2]">
          <div className="flex text-[10px] text-slate-300 [text-shadow:0_1px_2px_#000]">
            <span>
              P{ph.stage + 1} → P{ph.stage + 2}까지
            </span>
            <span className="ml-auto">{man(ph.need - ph.into)} 남음</span>
          </div>
          <div className="mt-1 h-1.5 rounded bg-slate-800">
            <div className="h-1.5 rounded bg-emerald-400 transition-[width] duration-300" style={{ width: `${(ph.into / ph.need) * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="px-3 py-3">
        <div className="grid grid-cols-5 gap-1">
          {run.hits.map((h, i) => (
            <div
              key={i}
              className={`flex h-[30px] flex-col items-center justify-center rounded-md text-[9.5px] leading-[1.05] font-extrabold tabular-nums ${
                i >= shown ? 'bg-slate-900 text-slate-600' : h.r === 'miss' ? 'bg-slate-800 text-slate-400' : h.c ? 'bg-amber-700 text-amber-50' : h.r === 'pulse' ? 'bg-emerald-800 text-emerald-50' : 'bg-slate-800 text-slate-100'
              }`}
            >
              {i >= shown ? i + 1 : h.r === 'miss' ? '빗나감' : man(h.d)}
            </div>
          ))}
        </div>
        {near.length > 0 ? (
          <div className="mt-3 rounded-xl bg-black/30 px-3 py-2 ring-1 ring-white/[.06]">
            <div className="flex text-[11px] text-slate-400">
              <span>{GUILD_PART_LABEL[run.part].name} 순위 다툼</span>
              <span className="ml-auto">이번 공격 +{man(dealt)}</span>
            </div>
            <div className="mt-1.5 space-y-1 text-[11.5px]">
              {[...near]
                .sort((a, b) => shownOf(b) - shownOf(a))
                .map((s) => {
                  const g = d.guilds[s.guildId];
                  return (
                    <div key={s.guildId} className="flex items-center gap-2">
                      <b className="w-16 truncate" style={{ color: colorOf(g, s.guildId) }}>
                        {g?.name ?? ''}
                      </b>
                      <div className="h-2 flex-1 rounded bg-slate-800">
                        <div className="h-2 rounded transition-[width] duration-300" style={{ width: `${(shownOf(s) / max) * 100}%`, background: colorOf(g, s.guildId) }} />
                      </div>
                      <span className="w-[76px] shrink-0 whitespace-nowrap text-right font-mono text-slate-100">{man(shownOf(s))}</span>
                    </div>
                  );
                })}
            </div>
          </div>
        ) : null}
        <button type="button" onClick={next} disabled={done} className="mt-3 h-11 w-full rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 text-[14px] font-black text-emerald-50 active:scale-[.97] disabled:from-slate-700 disabled:to-slate-800 disabled:text-slate-400">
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
  const up = (run.rankAfter ?? 99) < (run.rankBefore ?? 99);
  const myIdx = run.standings.findIndex((s) => s.guildId === run.guildId);
  const below = myIdx >= 0 ? run.standings[myIdx + 1] : undefined;
  const above = myIdx > 0 ? run.standings[myIdx - 1] : undefined;
  const mine = myIdx >= 0 ? run.standings[myIdx]! : null;
  const sub = !mine ? '' : up && below ? `${d.guilds[below.guildId]?.name ?? '다른 길드'}를 ${man(mine.damage - below.damage)} 차이로 앞질렀어요` : above ? `바로 위 길드까지 ${man(above.damage - mine.damage)}` : below ? `2등과 ${man(mine.damage - below.damage)} 차이` : '';
  return (
    <ModalShell onClose={onDone} label="공격 결과">
      <ModalLayout title={`${GUILD_PART_LABEL[run.part].name} · 10타 합`} footer={<ModalButton tone="primary" onClick={onDone}>확인</ModalButton>}>
        <div className="space-y-2.5 text-center">
          <div className="text-[28px] font-black text-slate-50">{man(run.score)}</div>
          <div className="rounded-xl bg-black/40 px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">{g?.name ?? '우리 길드'} · {GUILD_PART_LABEL[run.part].name} 순위</div>
            <div className="mt-1 flex items-center justify-center gap-3">
              {run.rankBefore !== run.rankAfter ? (
                <>
                  <span className="text-[20px] font-black text-slate-500">{rankText(run.rankBefore)}</span>
                  <span className="text-[18px] text-emerald-300">→</span>
                </>
              ) : null}
              <span className={`text-[26px] font-black ${run.rankAfter === 1 ? 'text-emerald-300' : run.rankAfter ? 'text-amber-200' : 'text-slate-400'}`}>{rankText(run.rankAfter)}</span>
            </div>
            {sub ? <div className="text-[11px] text-slate-300">{sub}</div> : null}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-left text-[10.5px]">
            <div className="rounded-lg bg-black/30 px-2 py-1.5">
              <div className="text-slate-400">부위 페이즈</div>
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

// ── 안내 시트 ────────────────────────────────────────────────────────────────

function RewardSheet({ d, onClose }: { d: GuildBossDetail; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="보상 안내">
      <ModalLayout title="보상 안내" subtitle={`서버 ${d.serverPhase}페이즈 · 💎${n(d.pool.diamond)} 📦${n(d.pool.boxes)}`} footer={<ModalButton onClick={onClose}>닫기</ModalButton>}>
        <div className="space-y-2 text-[11.5px] leading-relaxed text-slate-300">
          <p>
            모든 길드가 넣은 피해가 쌓일수록 서버 페이즈가 오르고, 보상 총량은 서버 페이즈마다 💎{n(GUILD_POOL_PER_PHASE.diamond)} 📦{n(GUILD_POOL_PER_PHASE.boxes)}씩 늘어나요.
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

function PartsSheet({ spriteSrc, onClose }: { spriteSrc: string; onClose: () => void }) {
  return (
    <ModalShell onClose={onClose} label="부위 안내">
      <ModalLayout title="부위 안내" subtitle="어느 머리를 쳐도 평균 피해는 같아요" footer={<ModalButton onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="divide-y divide-slate-800">
          {GUILD_PARTS.map((p) => (
            <div key={p} className="flex items-center gap-2.5 px-1 py-2">
              <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-900">
                <HeadCloseupSmall spriteSrc={spriteSrc} part={p} />
              </div>
              <div className="min-w-0">
                <b className="text-[12.5px] text-slate-100">{GUILD_PART_LABEL[p].name}</b>
                <div className="text-[10.5px] text-slate-400">
                  {GUILD_PART_LABEL[p].react} · {GUILD_PART_LABEL[p].desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}
function HeadCloseupSmall({ spriteSrc, part }: { spriteSrc: string; part: GuildPart }) {
  const [x0, y0, x1, y1] = HEAD_BOX[part];
  const scale = Math.min(44 / (x1 - x0), 44 / (y1 - y0));
  return (
    <div className="relative overflow-hidden" style={{ width: (x1 - x0) * scale, height: (y1 - y0) * scale }}>
      <div className="absolute" style={{ ...PIX, width: 256 * scale, height: 256 * scale, left: -x0 * scale, top: -y0 * scale, backgroundImage: `url(${spriteSrc})`, backgroundSize: '100% 100%' }} />
    </div>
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
