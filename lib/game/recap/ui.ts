// 2026 결산 카드 HTML 조각 — 1부·2부(world.ts)와 3부(cards.ts)가 같이 쓴다.
// 인자로 받는 문자열 중 유저/운영 입력(닉네임·장비·길드 이름)은 호출부가 esc()를 거쳐 넘긴다. 여기서 만드는 속성값은 다시 esc한다.
import { spritePath } from '@/lib/game/equipment/sprite-manifest';

import { esc } from './cards-esc';

export type Item = { id?: number; name: string; code: string; slot: string } | null;

export const BG = {
  B: 'linear-gradient(180deg,#1d2026 0%,#151518 55%)',
  G: 'linear-gradient(180deg,#22211d 0%,#151518 55%)',
  R: 'linear-gradient(180deg,#2a1d22 0%,#151518 55%)',
  V: 'linear-gradient(180deg,#1f1d2c 0%,#151518 55%)',
  T: 'linear-gradient(180deg,#17262a 0%,#151518 55%)',
  GOLD: 'linear-gradient(180deg,#2a2517 0%,#151518 60%)',
  GLOW: 'radial-gradient(75% 42% at 50% 36%,#3d2e10 0%,#1a1712 55%,#151518 80%)',
} as const;

export const n = (v: number) => Math.round(v).toLocaleString('ko-KR');
export const cnt = (v: number) => `<span class="tabular-nums" data-count="${v}">${n(v)}</span>`;
export const md = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : esc(d);
};
/** 'MM-DD HH:MI' 또는 'YYYY-MM-DD HH:MI' → '12월 22일 12시 22분' */
export const mdhm = (s: string) => {
  const m = /(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/.exec(s.trim());
  if (!m) return esc(s);
  return `${Number(m[1])}월 ${Number(m[2])}일` + (m[3] ? ` ${Number(m[3])}시 ${Number(m[4])}분` : '');
};
export const sc = (t: string) => `<p class="st text-[12px] font-extrabold tracking-wide text-amber-300">${t}</p>`;
export const t3 = (t: string, size = 'text-[24px]') => `<p class="st disp mt-2 ${size} leading-[1.3] break-keep">${t}</p>`;
export const p3 = (ps: string[], mt = 'mt-3') =>
  `<div class="st ${mt} flex flex-col gap-2">` + ps.map((p) => `<p class="text-[15px] leading-[1.75] text-white/80 break-keep">${p}</p>`).join('') + '</div>';
export const row = (l: string, v: string) =>
  `<div class="st flex items-baseline justify-between gap-3 border-b border-white/10 py-2"><span class="text-[13px] text-white/70">${l}</span><span class="text-right text-[15px] font-extrabold">${v}</span></div>`;
export const lk = (href: string, label: string) =>
  `<a href="${esc(href)}" data-link class="st mt-3 inline-flex w-fit items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[12.5px] font-bold text-amber-200">${label} <span aria-hidden="true">›</span></a>`;
export const chips = (names: string[]) =>
  `<div class="st mt-3 flex flex-wrap gap-1.5">${names.map((x) => `<span class="rounded-full bg-white/[0.07] px-3 py-1.5 text-[13.5px] font-bold">${x}</span>`).join('')}</div>`;
export const tl = (rows: [string, string][], w = 'w-[74px]') =>
  '<div class="mt-3 flex w-full flex-col gap-1.5">' +
  rows.map(([t, x]) => `<div class="st flex items-baseline gap-3 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-left"><span class="${w} shrink-0 text-[12px] font-bold text-amber-300 tabular-nums">${t}</span><span class="text-[15px] font-bold">${x}</span></div>`).join('') +
  '</div>';
export const hb = (rows: [string, number][], unit = '번') => {
  const mx = Math.max(1, ...rows.map((r) => r[1]));
  return '<div class="st mt-3 flex flex-col gap-1.5">' + rows.map(([l, v], i) =>
    `<div class="flex items-center gap-2"><span class="w-[78px] shrink-0 truncate text-[12.5px] ${i === 0 ? 'font-bold text-white' : 'text-white/65'}">${l}</span>` +
    `<div class="h-2.5 flex-1 rounded-full bg-white/[0.06]"><span class="bar-w block rounded-full ${i === 0 ? 'bg-amber-300' : 'bg-white/35'}" data-w="${((v / mx) * 100).toFixed(1)}"></span></div>` +
    `<span class="w-[64px] shrink-0 text-right text-[12.5px] font-bold tabular-nums">${n(v)}${unit}</span></div>`).join('') + '</div>';
};
export const img = (src: string, cls: string) => `<img src="${esc(src)}" alt="" class="${cls}" style="image-rendering:pixelated">`;
export const itemImg = (it: Item, cls = 'h-16 w-16') => {
  const src = it ? spritePath(it.code) : null;
  return src ? `<img src="${esc(src)}" alt="" class="${cls} float object-contain" style="image-rendering:pixelated">` : '';
};
export const glowItem = (it: Item, size = 168) => {
  const im = itemImg(it, `relative h-[${size}px] w-[${size}px]`);
  return im ? `<div class="st relative mb-2 flex justify-center"><span class="absolute inset-0 m-auto h-40 w-40 rounded-full bg-amber-400/20 blur-2xl"></span>${im}</div>` : '';
};
export const banner = (src: string, h: number, pos = '50% 50%') =>
  `<div class="st -mx-[22px] mb-3 overflow-hidden" style="height:${h}px"><img src="${esc(src)}" alt="" class="h-full w-full object-cover" style="object-position:${pos};image-rendering:pixelated"></div>`;
/** 2부에서 이름을 밝힐 기록 — 1부에서는 누군지 감춘다. */
export const tease = (award: string) => `<p class="st mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[12.5px] font-bold text-white/70">누군지는 2부 <b class="text-amber-200">${award}</b>에서 알려 드릴게요</p>`;

// ── 형식 ──

/** F25 전광판 숫자. text는 표시할 숫자 문자열(쉼표 포함 가능). */
export const slot = (text: string, cls = 'text-[52px]') =>
  `<span class="slot disp ${cls}" data-slot="${esc(text)}">${esc(text)}</span>`;
export const board = (inner: string, cls = '') => `<div class="st board ${cls}">${inner}</div>`;

/** F2 퀴즈. ans는 정답 보기의 순번(0부터). reveal은 답한 뒤 드러나는 설명. */
export const quiz = (opts: { label: string; sub?: string; text?: string }[], ans: number, reveal: string) =>
  `<div class="st mt-4" data-quiz="${ans}" data-stop>
<p class="qz-head text-[12.5px] font-bold text-amber-200">눌러서 골라 보세요</p>
<div class="mt-2 flex flex-col gap-2">${opts.map((o, i) => `<button type="button" class="qz-o" data-opt="${i}" data-label="${esc(o.text ?? o.label.replace(/<[^>]+>/g, ''))}"><span class="flex-1">${o.label}${o.sub ? `<span class="qz-sub">${o.sub}</span>` : ''}</span></button>`).join('')}</div>
<div class="qz-reveal mt-3">${reveal}</div></div>`;

/** F3 누가 먼저/어느 쪽이 더 — 두 칸 대결. */
export const duel = (opts: { label: string; top?: string; sub?: string; text?: string }[], ans: number, reveal: string) =>
  `<div class="st mt-4" data-quiz="${ans}" data-stop>
<p class="qz-head text-[12.5px] font-bold text-amber-200">눌러서 골라 보세요</p>
<div class="duel mt-2">${opts.map((o, i) => `<button type="button" class="qz-o" data-opt="${i}" data-label="${esc(o.text ?? o.label.replace(/<[^>]+>/g, ''))}">${o.top ?? ''}<span class="mt-1">${o.label}</span>${o.sub ? `<span class="qz-sub">${o.sub}</span>` : ''}</button>`).join('')}</div>
<div class="qz-reveal mt-3">${reveal}</div></div>`;

/** F9 직접 강화해 보기. bp = 성공 확률(1만분율). */
export const tryBox = (bp: number, it: Item, caption: string) =>
  `<div class="st try mt-4" data-try="${bp}" data-stop>
<div class="flex items-center gap-3"><div class="try-item shrink-0">${itemImg(it, 'h-14 w-14')}</div>
<div class="min-w-0 flex-1"><p class="text-[12px] text-white/60">${caption}</p><p class="text-[20px] font-black text-amber-200">${(bp / 100).toFixed(2)}%</p></div>
<div class="text-right"><p class="text-[11px] text-white/50">강화 횟수</p><p class="try-n text-[22px] font-black tabular-nums">0</p></div></div>
<p class="try-msg mt-2 h-5 text-[13px] font-bold text-white/80">한번 강화해 보세요</p>
<div class="mt-2 grid grid-cols-2 gap-2"><button type="button" class="try-btn bg-amber-300 text-zinc-900" data-try-go="1">강화 1번</button><button type="button" class="try-btn bg-white/10" data-try-go="100">100번 한꺼번에</button></div></div>`;

/** F13 막대 경주. */
export const race = (data: { names: string[]; frames: { label: string; v: number[] }[] }, names: string[]) =>
  `<div class="st race mt-4" data-race="${esc(JSON.stringify({ names, frames: data.frames }))}"><span class="race-l"></span></div>`;

/** F14 영수증. lines는 [항목, 값]. */
export const receipt = (title: string, lines: [string, string][], total: [string, string] | null) =>
  `<div class="st mt-4 px-2"><div class="rcpt" data-receipt><p class="text-center text-[13px] font-black tracking-[.2em]">${title}</p><p class="mb-2 text-center text-[11px] opacity-60">2026.08.24 ~ 2026.12.23</p>
${lines.map(([l, v]) => `<div class="rl"><span>${l}</span><b>${v}</b></div>`).join('')}${total ? `<div class="rl tot"><span>${total[0]}</span><span>${total[1]}</span></div>` : ''}</div></div>`;

/** F15 신문 1면. */
export const paper = (date: string, head: string, sub: string, small = false) =>
  `<div class="st paper ${small ? 'mt-3' : 'mt-4'}"><div class="flex items-baseline justify-between text-[10px] font-bold opacity-70"><span>대륙 연대기</span><span>2026년 ${date}</span></div><hr>
<p class="paper-h ${small ? 'text-[16px]' : 'text-[22px]'} leading-[1.3] break-keep">${head}</p>${sub ? `<p class="mt-1.5 text-[12.5px] leading-[1.6] opacity-80 break-keep">${sub}</p>` : ''}</div>`;

/** F17 도감 칸 채우기. */
export const grid = (cells: number, done: string) =>
  `<div class="st mt-4" data-grid><div class="gd">${'<i class="gd-c"></i>'.repeat(cells)}</div><p class="gd-done mt-3 text-center text-[15px] font-black text-amber-200">${done}</p></div>`;

/** F18 VS. */
export const vs = (a: { top?: string; name: string; v: string }, b: { top?: string; name: string; v: string }, cap = '') =>
  `<div class="st mt-4">${cap ? `<p class="mb-2 text-center text-[12px] text-white/60">${cap}</p>` : ''}<div class="vs">
<div class="vs-s">${a.top ?? ''}<p class="text-[14px] font-black break-keep">${a.name}</p><p class="mt-1 text-[24px] font-black text-amber-200 tabular-nums">${a.v}</p></div>
<span class="vs-x">VS</span>
<div class="vs-s">${b.top ?? ''}<p class="text-[14px] font-black break-keep">${b.name}</p><p class="mt-1 text-[24px] font-black text-rose-200 tabular-nums">${b.v}</p></div></div></div>`;

/** F21 갤러리. srcs는 https 주소나 /경로. */
export const gallery = (srcs: string[]) =>
  `<div class="st gl mt-2" data-gallery>${srcs.map((s) => `<img src="${esc(s)}" alt="" class="gl-i">`).join('')}</div>`;

/** F22 강화 결과 재현. */
export const enhReplay = (it: Item, from: number, to: number, label: string) =>
  `<div class="st enh mt-2" data-enh><span class="enh-flash"></span><div class="enh-item relative flex justify-center"><span class="absolute inset-0 m-auto h-36 w-36 rounded-full bg-amber-400/20 blur-2xl"></span>${itemImg(it, 'relative h-[150px] w-[150px]')}</div>
<div class="enh-g"><i></i></div>
<div class="enh-res mt-3"><p class="text-[15px] font-black text-amber-300">${label}</p><p class="disp text-[48px] leading-none text-amber-100">+${from} <span class="text-white/50">→</span> +${to}</p></div>
<button type="button" class="mt-3 rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold text-white/70" data-enh-again>다시 보기</button></div>`;

/** F26 순위표. rows는 화면에 보일 줄(앞은 1~3위, 사이 끊김은 gap). */
export const rankTable = (rows: ({ rank: number; nick: string; v: string; me?: boolean } | 'gap')[]) =>
  `<div class="st rk mt-3" data-rank><div class="rk-list" style="padding:96px 0">${rows.map((r) =>
    r === 'gap' ? '<div class="rk-gap">···</div>'
      : `<div class="rk-row ${r.me ? 'rk-me' : ''}"><b>${n(r.rank)}위</b><span class="flex-1 truncate font-bold">${r.nick}</span><span class="font-black tabular-nums">${r.v}</span></div>`).join('')}</div></div>`;

/** 연대기 헤드라인의 {g|이름|id}·{z|이름|id}·{u|닉네임|코드} 마커를 이름만 남기고 이스케이프한다. */
export const plainHeadline = (h: string) =>
  esc(h.replace(/\{[guz]\|([^|}]*)(?:\|[^}]*)?\}/g, '$1'));

/** 그 장비 도감(순위) 링크. */
export const codexLink = (it: Item) => (it?.id ? lk(`/me/codex/${it.id}`, '도감에서 보기') : '');

// ── 18차 형식 ──

/** 1분 다시 보기 — to까지 ms 동안 오른다. */
export const ticker = (to: number, ms: number, cap: string) =>
  `<div class="st tk mt-4" data-tick="${to}" data-ms="${ms}"><div class="tk-sky"></div>
<div class="tk-arc"><div class="tk-in"><p class="text-[11px] text-white/55">${cap}</p><p class="disp tk-n text-[58px] leading-none text-amber-200 tabular-nums">0</p><p class="mt-1 text-[12px] text-white/55"><span class="tk-s tabular-nums">00</span>초</p></div></div></div>`;

/** 손 빠르기 — ref는 1분 동안의 실제 횟수. */
export const rushBox = (ref: number) =>
  `<div class="st rs mt-4" data-rush="${ref}" data-stop><div class="rs-bar"><i></i></div>
<button type="button" class="rs-btn" data-rush-go><span class="rs-n disp text-[44px] leading-none tabular-nums">0</span><span class="mt-1 block text-[12.5px] font-bold">5초 동안 최대한 빨리 눌러 보세요</span></button>
<p class="rs-msg mt-2 min-h-[40px] text-[13px] leading-[1.6] font-bold text-white/80 break-keep"></p></div>`;

/** 연속 성공 도전. */
export const streakBox = (bp: number, best: number, cap: string) =>
  `<div class="st sk mt-4" data-streak="${bp}" data-best="${best}" data-stop>
<div class="flex items-center justify-between"><p class="text-[12px] text-white/60">${cap}</p><p class="text-[12px] text-white/60">지금 <b class="sk-n text-[20px] text-emerald-300 tabular-nums">0</b>연속</p></div>
<div class="sk-dots mt-2"></div>
<p class="sk-msg mt-2 min-h-[40px] text-[13px] leading-[1.6] font-bold text-white/80 break-keep">눌러서 연속 성공에 도전해 보세요</p>
<button type="button" class="try-btn mt-1 w-full bg-emerald-300 text-zinc-900" data-streak-go>강화하기</button></div>`;

/** 한 장씩 넘겨 보기. items는 각 장의 HTML. */
export const stepper = (items: string[], btn = '다음') =>
  `<div class="st spx mt-3" data-steps data-stop><div class="sp-w">${items.map((h) => `<div class="sp">${h}</div>`).join('')}</div>
<div class="mt-2 flex items-center justify-between"><span class="sp-c text-[12px] text-white/50 tabular-nums"></span><button type="button" class="rounded-full bg-white/10 px-4 py-1.5 text-[12.5px] font-bold" data-sp-next>${btn} ›</button></div></div>`;

/** 눌러서 열기 — front는 덮개, back은 열린 뒤. big이면 꽃가루. */
export const flipBox = (front: string, back: string, big = false) =>
  `<div class="st fl mt-4" data-flip="${big ? 'big' : '1'}" data-stop><div class="fl-front">${front}</div><div class="fl-back">${back}</div></div>`;
