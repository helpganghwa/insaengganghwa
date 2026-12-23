// 2026 결산 3부(나의 2026) 카드 — recap_2026.payload(v2)를 카드 HTML 문자열로 바꾼다.
// 동적 값은 전부 esc()를 거친다(닉네임·장비 이름은 유저/운영 입력이라 마크업으로 쓰지 않는다).
// 칭호는 이름만 보여 준다(획득 조건 노출 금지, TITLES.md §3.5).
import { TITLE_BY_CODE } from '@/lib/game/titles/defs';

import { esc } from './cards-esc';
import type { RecapCard } from './player';
import {
  BG, board, chips, codexLink, hb, itemImg, lk, md, n, p3, paper, plainHeadline, rankTable, receipt, row, sc, slot, t3, tl, tryBox, vs, type Item,
} from './ui';

export { esc };
export type { RecapCard } from './player';

export type RecapPayload = {
  v: number;
  nickname: string;
  joined: string;
  avatar: string | null;
  guild: { id: number; name: string; joined: string | null } | null;
  home: string | null;
  enh: { n: number; s: number; m: number; h: number; d: number; days: number; rank: number | null; people: number; avg: number } | null;
  hours: number[] | null;
  firstEnh: { at: string; item: Item } | null;
  lucky: { item: Item; from: number; to: number; bp: number; at: string } | null;
  best: { item: Item; lv: number; at: string; same: number } | null;
  raids: number;
  raidBuddies: { nick: string; n: number }[];
  melee: {
    n: number;
    kills: number;
    best: { rank: number; battleId: number; date: string; people: number } | null;
    killedMe: { nick: string; n: number } | null;
  } | null;
  tower: { best: number; wall: { floor: number; n: number } | null } | null;
  // ── v2 ──
  wall?: { item: Item; level: number; n: number; passed: boolean } | null;
  runs?: { s: number; h: number; d: number; m: number; days: number; sRank: number | null } | null;
  dayMax?: { d: string; n: number } | null;
  time?: { waitH: number; gemH: number; gems: number } | null;
  claim?: { sec: number; rank: number | null; of: number } | null;
  twin?: { nick: string; sim: number; hours: number[] } | null;
  tops?: { k: string; label: string; rank: number; of: number; v: number; pct: number; near: { nick: string; v: number; me: boolean; rank: number }[]; top: { nick: string; v: number; rank: number }[] }[];
  soloTitles?: string[];
  raidDmg?: { total: string; top: string } | null;
  victims?: number;
  myVictim?: { nick: string; n: number } | null;
  chron?: { d: string; headline: string }[];
  order?: { n: number | null; of: number; sameDay: number };
};

const safeUrl = (u: string | null) => (u && /^https:\/\//.test(u) ? u : null);
const eok = (s: string) => {
  const v = Number(String(s).replace(/\D/g, ''));
  if (v >= 1e12) return `${(v / 1e12).toFixed(1).replace(/\.0$/, '')}조`;
  if (v >= 1e8) return `${Math.round(v / 1e8).toLocaleString('ko-KR')}억`;
  if (v >= 1e4) return `${Math.round(v / 1e4).toLocaleString('ko-KR')}만`;
  return n(v);
};
const unitOf: Record<string, string> = { enh: '번', boxes: '개', raids: '번', raidDmg: '', kills: '번', tower: '층', titles: '개', friends: '명', checkin: '일', avatars: '개', succRun: '연속', wall: '번' };
const fmtV = (k: string, v: number) => (k === 'raidDmg' ? eok(String(v)) : `${n(v)}${unitOf[k] ?? ''}`);
const hourName = (h: number) => (h === 0 ? '밤 12시' : h === 12 ? '점심 12시' : h < 5 ? `새벽 ${h}시` : h < 12 ? `오전 ${h}시` : `오후 ${h - 12}시`);

/** 기록으로 정하는 모험가 유형(규칙 기반). 제일 높은 상위 % 기록이 유형, 새벽 비중이 크면 앞에 '새벽의'. */
const TYPES: Record<string, [string, string]> = {
  enh: ['대장간 붙박이', '망치를 내려놓는 법을 모르는 사람'],
  boxes: ['상자깡 장인', '상자 뚜껑 여는 소리가 제일 좋은 사람'],
  raids: ['레이드 단골', '보스가 얼굴을 기억하는 사람'],
  raidDmg: ['한 방의 주인공', '레이드에서 제일 무서운 사람'],
  kills: ['난투꾼', '대난투에 나타나면 다들 긴장하는 사람'],
  tower: ['등반가', '꼭대기가 보이면 올라가야 하는 사람'],
  titles: ['수집가', '이름 뒤에 붙일 게 많은 사람'],
  friends: ['마당발', '대륙 어디를 가도 아는 사람이 있는 사람'],
  checkin: ['성실왕', '하루도 빼먹지 않는 사람'],
  avatars: ['멋쟁이', '옷장이 제일 꽉 찬 사람'],
  succRun: ['행운아', '확률이 편을 들어 주는 사람'],
  wall: ['한 우물', '될 때까지 누르는 사람'],
};

/** 3부 카드. 데이터가 없는 카드는 빠진다(강화를 거의 안 한 사람도 표지·마지막 장은 본다). */
export function buildPersonalCards(p: RecapPayload): RecapCard[] {
  const out: RecapCard[] = [];
  const nick = esc(p.nickname);
  const S = (title: string, html: string, bg: string = BG.B, confetti = false) => out.push({ part: '3부', title, bg, html, confetti });
  const e = p.enh;

  // 표지 + 첫날 그 사람
  const av = safeUrl(p.avatar);
  const sub = [p.guild?.name, p.home].filter(Boolean).map((s) => esc(String(s))).join(' · ');
  const tlRows: [string, string][] = [[esc(p.joined.slice(5, 10).replace('-', '.')), '가입']];
  if (p.firstEnh?.item) tlRows.push([esc(p.firstEnh.at.slice(11)), `첫 강화 · ${esc(p.firstEnh.item.name)}`]);
  if (p.guild?.joined) tlRows.push([esc(p.guild.joined.slice(5).replace('-', '.')), `${esc(p.guild.name)} 가입`]);
  const ord = p.order;
  S('나의 2026', `<div class="flex flex-col items-center text-center">
${sc('3부 · 나의 2026')}
${av ? `<div class="st relative mb-1 mt-3 flex justify-center"><span class="absolute inset-0 m-auto h-40 w-40 rounded-full bg-amber-400/20 blur-2xl"></span><img src="${esc(av)}" alt="" class="relative h-[176px] w-[176px] float object-contain" style="image-rendering:pixelated"></div>` : ''}
<p class="st disp mt-2 text-[32px] leading-[1.15]">${nick}</p>
${sub ? `<p class="st mt-1 text-[13px] text-white/60">${sub}</p>` : ''}
${ord?.n ? `<p class="st mt-2 text-[13.5px] leading-[1.6] text-white/75 break-keep">대륙에 <b class="text-amber-200">${n(ord.n)}번째</b>로 온 사람${ord.sameDay > 1 ? `. 같은 날 온 사람 중 ${n(ord.sameDay - 1)}명이 아직 같이 하고 있어요` : ''}</p>` : ''}
${tl(tlRows)}</div>`, BG.GLOW);

  // 하루 최다
  if (p.dayMax && p.dayMax.n >= 30) S('나의 하루 최다', `${sc('제일 많이 누른 날')}
${t3(`${md(p.dayMax.d)}`)}
${board(`<div class="text-center">${slot(n(p.dayMax.n), 'text-[60px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">번을 하루에</p></div>`, 'mt-4')}
${p3([e ? `넉 달 동안 강화한 날은 ${n(e.days)}일, 다 합쳐 ${n(e.n)}번이에요.` : ''].filter(Boolean))}`, BG.R);

  // 나의 벽
  const w = p.wall;
  if (w?.item && w.n >= 20) S('나의 벽', `${sc('나의 벽')}
${t3(`${esc(w.item.name)} +${w.level}`)}
<div class="st mt-3 flex justify-center">${itemImg(w.item, 'h-24 w-24')}</div>
${board(`<div class="text-center">${slot(n(w.n), 'text-[54px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">번을 이 단계에서</p></div>`, 'mt-3')}
${p3([w.passed ? '그리고 결국 넘었어요.' : '아직 넘는 중이에요. 다음 번이 그 번일지도 몰라요.'])}
${codexLink(w.item)}`);

  // 나의 기적 — 직접 눌러 보기
  const luck = p.lucky?.item && p.lucky.bp > 0 && p.lucky.bp < 3000 ? p.lucky : null;
  if (luck) S('나의 기적', `${sc('나의 기적')}
${t3(`${(luck.bp / 100).toFixed(2)}%를 뚫었어요`)}
${p3([`${md(luck.at)}, ${esc(luck.item!.name)} +${luck.from} → +${luck.to}. 제일 낮은 확률로 성공한 강화예요. 그 확률로 직접 눌러 보세요.`], 'mt-2')}
${tryBox(luck.bp, luck.item, '그날 확률 그대로')}`, BG.V);

  // 연속 기록
  const r = p.runs;
  if (r && (r.s >= 5 || r.h >= 10)) S('나의 연속 기록', `${sc('연속 기록')}
${t3('제일 길게 이어진 기록')}
<div class="mt-4 grid grid-cols-3 gap-2 text-center">
${board(`<p class="text-[11.5px] text-emerald-300">성공</p><p class="mt-1">${slot(String(r.s), 'text-[34px]')}</p><p class="text-[11px] text-white/50">연속</p>`)}
${board(`<p class="text-[11.5px] text-zinc-300">유지</p><p class="mt-1">${slot(String(r.h), 'text-[34px]')}</p><p class="text-[11px] text-white/50">연속</p>`)}
${board(`<p class="text-[11.5px] text-rose-300">하락</p><p class="mt-1">${slot(String(r.d), 'text-[34px]')}</p><p class="text-[11px] text-white/50">연속</p>`)}</div>
${p3([r.sRank && r.sRank <= 100 ? `성공 연속은 대륙에서 ${n(r.sRank)}번째로 길어요.` : r.h > r.s * 3 ? '유지가 길게 이어져도 계속 눌렀어요.' : '성공이 이어질 때 기분, 기억나요?'])}`, BG.T);

  // 개근
  if (r && e && e.days >= 7) S('나의 개근', `${sc('강화한 날')}
${t3(`${n(e.days)}일 동안 강화했어요`)}
${board(`<div class="text-center"><p class="text-[12px] text-white/60">하루도 안 빠지고 이어진 날</p>${slot(String(r.days), 'text-[60px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">일 연속</p></div>`, 'mt-4')}
${p3([e.days >= 122 ? '오픈부터 하루도 안 빠졌어요. 2부 개근상에 이름이 있어요.' : `넉 달 122일 중 ${n(e.days)}일이에요.`])}`);

  // 수령 속도
  const c = p.claim;
  if (c && e && e.n >= 100) S('나의 수령 속도', `${sc('강화가 끝나고 받기까지')}
${t3('끝난 강화를 받는 데 걸린 시간')}
${board(`<div class="text-center">${slot(c.sec < 60 ? c.sec.toFixed(1) : n(Math.round(c.sec / 60)), 'text-[60px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">${c.sec < 60 ? '초' : '분'} (가운데 값)</p></div>`, 'mt-4')}
${p3([c.rank && c.rank <= c.of / 3 ? `1,000번 넘게 받은 ${n(c.of)}명 중 ${n(c.rank)}번째로 빨라요.` : '', c.sec < 2 ? '끝나자마자 받는 편이에요.' : c.sec > 600 ? '느긋하게 받는 편이에요. 다 찬 강화는 기다려도 확률이 그대로라 손해는 없어요.' : ''].filter(Boolean))}`);

  // 시간 영수증
  const t = p.time;
  if (t && e && t.waitH >= 10) S('나의 영수증', `${sc('나의 영수증')}
${t3('강화에 쓴 시간')}
${receipt(`${nick}님의 대장간`, [
    ['강화', `${n(e.n)}번`],
    ['기다린 시간', `${n(t.waitH)}시간`],
    ...(t.gemH > 0 ? [['다이아로 줄인 시간', `${n(t.gemH)}시간`] as [string, string], ['줄이는 데 쓴 다이아 💎', n(t.gems)] as [string, string]] : []),
  ], ['다 합치면', t.waitH >= 48 ? `${n(Math.round(t.waitH / 24))}일` : `${n(t.waitH)}시간`])}`, BG.G);

  // 생활 리듬 쌍둥이
  if (p.twin?.hours?.length === 24 && p.hours) {
    const mine = p.hours, tw = p.twin.hours;
    const mm = Math.max(1, ...mine), tm = Math.max(1, ...tw);
    const bars = (v: number[], mx: number, cls: string) => `<div class="flex h-[54px] items-end gap-[2px]">${v.map((x) => `<span class="flex-1 rounded-t-sm ${cls}" style="height:${Math.max(2, (x / mx) * 54).toFixed(0)}px"></span>`).join('')}</div>`;
    const top = mine.indexOf(mm);
    S('생활 리듬 쌍둥이', `${sc('생활 리듬 쌍둥이')}
${t3(`${esc(p.twin.nick)}님이랑<br>강화하는 시간이 제일 닮았어요`)}
<div class="st mt-4 flex flex-col gap-2 rounded-2xl bg-black/25 p-3">
<p class="text-[12px] font-bold text-amber-200">${nick}</p>${bars(mine, mm, 'bg-amber-300/80')}
<p class="mt-1 text-[12px] font-bold text-sky-200">${esc(p.twin.nick)}</p>${bars(tw, tm, 'bg-sky-300/70')}
<div class="flex justify-between text-[10px] text-white/45"><span>0시</span><span>12시</span><span>23시</span></div></div>
${p3([`${nick}님은 ${hourName(top)}에 제일 많이 눌렀어요. 시간대별로 누른 모양이 ${p.twin.sim}% 닮았어요.`])}`, BG.V);
  }

  // 상위 % — 제일 높은 기록은 순위표로
  const tops = p.tops ?? [];
  if (tops.length) {
    const b = tops[0]!;
    const rows: ({ rank: number; nick: string; v: string; me?: boolean } | 'gap')[] = [];
    const nearMin = Math.min(...b.near.map((x) => x.rank));
    for (const x of b.top) if (x.rank < nearMin) rows.push({ rank: x.rank, nick: esc(x.nick), v: fmtV(b.k, x.v) });
    if (b.top.length && nearMin > (b.top.at(-1)?.rank ?? 0) + 1) rows.push('gap');
    for (const x of b.near) rows.push({ rank: x.rank, nick: esc(x.nick), v: fmtV(b.k, x.v), me: x.me });
    S('내가 상위 몇 %', `${sc('내 기록 중 제일 높은 순위')}
${t3(`${esc(b.label)}<br>대륙 상위 ${b.pct}%`)}
${rankTable(rows)}
${tops.length > 1 ? `<div class="mt-3">${tops.slice(1).map((x) => row(esc(x.label), `상위 ${x.pct}% · ${fmtV(x.k, x.v)}`)).join('')}</div>` : ''}`, BG.GOLD);
  }

  // 나만 가진 칭호
  const solo = (p.soloTitles ?? []).map((code) => TITLE_BY_CODE.get(code)?.label).filter((x): x is string => !!x);
  if (solo.length) S('나만 가진 칭호', `${sc('칭호')}
${t3('대륙에서 나만 가진 칭호')}
${chips(solo.map(esc))}
${p3([`${solo.length > 1 ? '이 칭호들은' : '이 칭호는'} 대륙에서 ${nick}님 한 명만 가지고 있어요.`])}
${lk('/me/titles', '내 칭호 보기')}`, BG.GOLD);

  // 레이드: 피해 합계 + 단짝
  if (p.raids > 0 && p.raidDmg) {
    const buddies = p.raidBuddies.slice(0, 3);
    S('나의 레이드', `${sc('레이드')}
${t3('레이드에서 준 피해를 다 합치면')}
${board(`<div class="text-center">${slot(n(Number(p.raidDmg.total)), 'text-[34px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">${eok(p.raidDmg.total)} · 레이드 ${n(p.raids)}번</p></div>`, 'mt-4')}
${buddies.length ? `<p class="st mt-4 text-[13px] font-bold text-white/70">제일 많이 같이 간 사람</p>${hb(buddies.map((x) => [esc(x.nick), x.n]))}` : ''}
${p3([`제일 센 한 방은 ${eok(p.raidDmg.top)}이었어요.`])}`, BG.R);
  }

  // 대난투: 천적과 단골 + 쓰러뜨린 사람 수 + 최고의 판
  const m = p.melee;
  if (m && m.n > 0) {
    const both = m.killedMe && p.myVictim;
    S('나의 대난투', `${sc('대난투')}
${t3(m.best && m.best.rank <= 10 ? `대난투 최고 ${n(m.best.rank)}위` : `대난투 ${n(m.n)}판`, 'text-[28px]')}
${both ? vs({ name: esc(p.myVictim!.nick), v: `${n(p.myVictim!.n)}번` }, { name: esc(m.killedMe!.nick), v: `${n(m.killedMe!.n)}번` }, '내가 제일 많이 쓰러뜨린 사람 · 나를 제일 많이 쓰러뜨린 사람') : ''}
${p3([`${n(m.n)}판 나가서 서로 다른 ${n(p.victims ?? 0)}명을 ${n(m.kills)}번 쓰러뜨렸어요.`, m.best ? `제일 잘한 판은 ${md(m.best.date)}, ${n(m.best.people)}명 중 ${n(m.best.rank)}위였어요.` : ''].filter(Boolean))}
${m.best ? lk(`/melee/battle/${m.best.battleId}`, '그 판 다시 보기') : ''}`);
  }

  // 연대기에 내 이름
  const ch = p.chron ?? [];
  if (ch.length) S('연대기 속 나', `${sc('대륙 연대기')}
${t3(`연대기 1면에<br>${nick}님 이름이 ${ch.length}번 나왔어요`)}
${ch.slice(0, 2).map((x, i) => paper(md(x.d), plainHeadline(x.headline), '', i > 0)).join('')}
${lk(`/history?day=${ch[0]!.d}`, `${md(ch[0]!.d)} 연대기 보기`)}`, BG.GOLD);

  // 나는 어떤 모험가
  if (tops.length && e && e.n >= 50) {
    const [name, line] = TYPES[tops[0]!.k] ?? ['모험가', '대륙 곳곳을 다닌 사람'];
    const night = p.hours ? p.hours.slice(0, 5).reduce((a, b) => a + b, 0) / Math.max(1, e.n) : 0;
    S('나는 어떤 모험가', `<div class="flex flex-col items-center text-center">${sc('나는 어떤 모험가')}
<p class="st mt-5 text-[14px] text-white/70">${nick}님은</p>
<p class="st disp mt-2 text-[40px] leading-[1.15] text-amber-200">${night >= 0.2 ? '새벽의 ' : ''}${name}</p>
<p class="st mt-3 text-[15px] text-white/80">${line}</p>
<p class="st mt-6 text-[12px] leading-[1.6] text-white/45 break-keep">제일 높은 순위인 ${esc(tops[0]!.label)} 기록으로 정했어요${night >= 0.2 ? '. 강화의 20% 넘게 새벽 0~4시에 눌렀어요' : ''}</p></div>`, BG.GLOW);
  }

  // 숫자 한 장 — 공유
  const share: [string, string][] = [];
  if (e) share.push(['강화', `${n(e.n)}번`]);
  if (p.best?.lv) share.push(['최고 강화', `+${p.best.lv}`]);
  if (p.raids) share.push(['레이드', `${n(p.raids)}번`]);
  if (m?.best) share.push(['대난투 최고', `${n(m.best.rank)}위`]);
  if (p.tower?.best) share.push(['무한의 탑', `${n(p.tower.best)}층`]);
  if (tops[0]) share.push([tops[0].label, `상위 ${tops[0].pct}%`]);
  if (share.length >= 2) S('숫자 한 장', `${sc('나의 2026 한 장')}
<div class="st mt-3 rounded-2xl border border-amber-300/40 bg-gradient-to-b from-[#2a2416] to-[#151518] p-4">
<p class="text-center text-[12px] font-extrabold text-amber-300">인생강화 2026 결산</p>
<p class="disp mt-1 text-center text-[28px]">${nick}</p>
<div class="mt-3">${share.slice(0, 6).map(([l, v]) => row(esc(l), v)).join('')}</div></div>
<button type="button" class="st mt-4 w-full rounded-xl bg-amber-300 py-3 text-[14px] font-extrabold text-zinc-900" data-share="${esc(JSON.stringify({ nick: p.nickname, rows: share.slice(0, 6) }))}">이미지로 저장하기</button>`, BG.GOLD);

  // 마지막
  S('마지막', `<div class="flex flex-col items-center text-center">
${sc('인생강화 2026')}
${t3(`여기까지<br>${nick}님의 넉 달이었어요`, 'text-[28px]')}
${p3(['8월 24일부터 같이 해 줘서 고마워요. 내년에도 대장간은 열려 있어요.'])}
<div class="st mt-6 flex w-full flex-col gap-2">
<button type="button" data-restart class="rounded-xl border border-white/15 bg-white/[0.06] py-3 text-[14px] font-bold">처음부터 다시 보기</button>
<button type="button" data-close class="rounded-xl bg-amber-400 py-3 text-[14px] font-extrabold text-zinc-950">닫기</button></div></div>`, BG.GLOW, true);

  return out;
}
