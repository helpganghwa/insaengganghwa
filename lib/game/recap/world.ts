// 2026 결산 1부(대륙)·2부(시상식) 카드 — recap_2026_world.payload(v2)로 만든다.
// 표가 비어 있으면(스냅샷 전·스테이징) world-fallback.json(12/23 낮 프로덕션 숫자)을 쓴다.
// 이름·장비 이름은 유저/운영 입력이라 전부 esc()를 거친다.
import { RAID_BOSSES } from '@/lib/game/raid/bosses';

import { esc } from './cards-esc';
import type { RecapCard } from './player';
import {
  BG, board, cnt, chips, duel, enhReplay, gallery, grid, hb, img, itemImg, lk, md, mdhm, n, p3, paper, plainHeadline,
  quiz, race, receipt, row, sc, slot, t3, tease, tl, tryBox, vs, banner, type Item,
} from './ui';

type Nick = string | null;
type Race = { names: string[]; frames: { label: string; v: number[] }[] };
/* eslint-disable @typescript-eslint/no-explicit-any -- 스냅샷 JSON(집계 스크립트가 만든 모양)을 그대로 읽는다. */
export type WorldPayload = Record<string, any> & { v: number; x?: Record<string, any> };

const q = (s: string) => encodeURIComponent(s);
const e = (s: unknown) => esc(String(s ?? ''));
const nm = (s: Nick) => e(s ?? '알 수 없음');
const bossName = (code: string) => (RAID_BOSSES as Record<string, { name: string }>)[code]?.name ?? code;
const pctOf = (x: number, t: number) => Math.round((x / Math.max(1, t)) * 1000) / 10;
/** 큰 정수 문자열 → 쉼표(1조가 넘는 피해 합계는 Number로 다루면 자릿수가 깨질 수 있다). */
const big = (s: string) => String(s).replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const eok = (s: string) => {
  const v = Number(String(s).replace(/\D/g, ''));
  if (v >= 1e12) return `${(v / 1e12).toFixed(1).replace(/\.0$/, '')}조`;
  if (v >= 1e8) return `${Math.round(v / 1e8).toLocaleString('ko-KR')}억`;
  return `${Math.round(v / 1e4).toLocaleString('ko-KR')}만`;
};

export function buildWorldCards(W: WorldPayload): RecapCard[] {
  const out: RecapCard[] = [];
  const x = W.x ?? {};
  const S = (part: '1부' | '2부', title: string, html: string, bg: string = BG.B, extra: Partial<RecapCard> = {}) =>
    out.push({ part, title, bg, html, ...extra });
  const P1 = (t: string, h: string, bg?: string, ex?: Partial<RecapCard>) => S('1부', t, h, bg, ex);
  const P2 = (t: string, h: string, bg?: string, ex?: Partial<RecapCard>) => S('2부', t, h, bg, ex);

  const E = W.enh as { n: number; s: number; m: number; h: number; d: number };
  const melee = x.melee ?? {};
  const champ: Nick = melee.champ ?? null;

  // ================= 1부 · 대륙 =================
  P1('표지', `${sc('인생강화 2026')}
<p class="st disp mt-2 text-[40px] leading-[1.1]">대륙의<br>첫 넉 달</p>
${p3(['8월 24일 오전 11시에 대장간 문이 열렸어요.', '그날부터 12월 23일까지 대륙에서 있었던 일을 모아 봤어요.'])}`, BG.B, { hero: { src: '/recap/bg-forge.webp', pos: '50% 30%', h: '100%' } });

  const fd: string[] = (x.firstDay ?? []).map(e);
  P1('오픈 첫날', `${sc('8월 24일')}
${t3('오전 11시에 문을 열었어요')}
${tl([['11:00', '첫 길드 · 전설 (지금의 Winners)'], ['11:00:39', '첫 강화 · 대장장이t45b'], ['11:06', '첫 아바타 · 뚜찌빠찌'], ['11:09', '첫 친구 · 여왕 &amp; 지인'], ['11:21', '첫 레이드 · 슬라임 킹']])}
${fd.length ? p3([`그날 들어와서 지금도 매주 들어오는 사람이 <b class="text-amber-200">${fd.length}명</b> 있어요.`]) + chips(fd) : ''}
${lk('/history?day=2026-08-24', '첫날 점령전 보기')}`, BG.G);

  P1('강화 횟수', `${sc('8월 24일부터 12월 23일까지')}
${t3('넉 달 동안 다 같이 누른 강화')}
${board(`<div class="text-center">${slot(n(E.n), 'text-[46px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">번</p></div>`, 'mt-4')}
<div class="st mt-4 flex h-2.5 overflow-hidden rounded-full bg-white/10"><span class="bar-w block bg-emerald-400" data-w="${pctOf(E.s, E.n)}"></span><span class="bar-w block bg-amber-300" data-w="${pctOf(E.m, E.n)}"></span><span class="bar-w block bg-zinc-500" data-w="${pctOf(E.h, E.n)}"></span><span class="bar-w block bg-rose-400" data-w="${pctOf(E.d, E.n)}"></span></div>
<div class="st mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12.5px] text-white/70"><span><b class="text-emerald-300">성공</b> ${Math.round(pctOf(E.s, E.n))}%</span><span><b class="text-amber-300">대성공</b> ${Math.round(pctOf(E.m, E.n))}%</span><span><b class="text-zinc-300">유지</b> ${Math.round(pctOf(E.h, E.n))}%</span><span><b class="text-rose-300">하락</b> ${Math.round(pctOf(E.d, E.n))}%</span></div>
<div class="mt-3">${row('연 보급상자 📦', cnt(W.boxes) + '개')}${row('초월', cnt(W.transcend) + '번')}</div>`);

  const HRS: number[] = W.hours;
  const hm = Math.max(...HRS), hmax = HRS.indexOf(hm), hmin = Math.min(...HRS), hminh = HRS.indexOf(hmin);
  P1('제일 바쁜 시간', `${sc('시간대별 강화')}
${t3(`${hmax === 12 ? '점심시간' : `${hmax}시`}에 제일 많이 눌렀어요`)}
<div class="tipbox st mt-4 touch-none" data-stop><p class="tip mb-1 h-4 text-[12px] font-bold text-amber-200"></p>
<div class="flex h-[122px] items-end gap-[3px]">${HRS.map((v, i) => `<span data-tip="${i}시 · ${n(v)}번" class="bar-h flex-1 rounded-t-sm ${v === hm ? 'bg-amber-300' : 'bg-white/30'}" data-h="${Math.max(3, (v / hm) * 120).toFixed(0)}"></span>`).join('')}</div>
<div class="mt-1 flex justify-between text-[10px] text-white/45"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>23시</span></div></div>
${p3([`제일 조용한 새벽 ${hminh}시에도 ${n(Math.round(hmin / 10000))}만 번은 눌렸어요. 막대를 눌러서 시간마다 볼 수 있어요.`])}`);

  const MH: { h: number; p: number }[] = x.megaHour ?? [];
  if (MH.length) {
    const top = [...MH].sort((a, b) => b.p - a.p)[0]!, low = [...MH].sort((a, b) => a.p - b.p)[0]!;
    const mx = Math.max(...MH.map((r) => r.p));
    P1('대성공 시간', `${sc('강화 속설')}
${t3('대성공이 제일 잘 터지는 시간은 언제일까요?')}
${quiz([{ label: '새벽 4시' }, { label: '점심 12시' }, { label: '밤 11시' }, { label: '시간은 상관없어요' }], 3,
  `<div class="flex h-[70px] items-end gap-[3px]">${MH.map((r) => `<span class="flex-1 rounded-t-sm ${r.h === top.h ? 'bg-amber-300' : 'bg-white/25'}" style="height:${Math.max(4, (r.p / mx) * 70).toFixed(0)}px"></span>`).join('')}</div>
<p class="mt-2 text-[13.5px] leading-[1.7] text-white/80 break-keep">시간마다 ${low.p.toFixed(1)}~${top.p.toFixed(1)}%로 거의 같았어요. 굳이 꼽으면 새벽 ${top.h}시가 ${top.p.toFixed(2)}%로 아주 살짝 높아요.</p>`)}`, BG.V);
  }

  if (x.busyMin) P1('제일 바빴던 1분', `${sc('제일 바빴던 1분')}
${t3(`${mdhm(x.busyMin.m)}`)}
${board(`<div class="text-center">${slot(n(x.busyMin.n), 'text-[64px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">번을 1분 동안</p></div>`, 'mt-4')}
${p3(['크리스마스 장비가 나온 날 점심이에요. 그날 점심 6분이 올해 제일 바쁜 1분 1~6위를 다 차지했어요.'])}`, BG.R);

  const MON = W.months as Record<string, number>;
  const ml = ['8', '9', '10', '11', '12'].map((k) => [k, MON[k] ?? 0] as const);
  const mmx = Math.max(...ml.map((r) => r[1])), mtop = ml.find((r) => r[1] === mmx)![0];
  P1('달마다', `${sc('달마다')}
${t3(`${mtop}월에 제일 많이 눌렀어요`)}
${p3(['10월에는 2일에 무한의 탑, 11일에 첫 월드보스, 28일에 할로윈이 한꺼번에 열렸어요.'], 'mt-2')}
<div class="st mt-8 flex h-[120px] items-end gap-2.5">${ml.map(([k, v]) => `<div class="flex flex-1 flex-col items-center justify-end gap-1"><span class="text-[11px] tabular-nums ${k === mtop ? 'font-bold text-amber-200' : 'text-white/55'}">${Math.round(v / 10000)}만</span><span class="bar-h w-full rounded-t-md ${k === mtop ? 'bg-amber-300' : 'bg-white/25'}" data-h="${Math.max(4, (v / mmx) * 110).toFixed(0)}"></span><span class="text-[12px] text-white/70">${k}월</span></div>`).join('')}</div>`);

  const ea: number = (x.enhAll ?? []).length, ca: number = (x.checkAll ?? []).length;
  if (ea || ca) P1('개근', `${sc('122일')}
${t3('하루도 안 빠진 사람들')}
<div class="mt-4 grid grid-cols-2 gap-2">
${board(`<p class="text-[12px] text-white/60">매일 강화</p><p class="mt-1">${slot(String(ea), 'text-[44px] text-amber-200')}<span class="text-[15px] font-bold"> 명</span></p>`)}
${board(`<p class="text-[12px] text-white/60">매일 출석</p><p class="mt-1">${slot(String(ca), 'text-[44px] text-amber-200')}<span class="text-[15px] font-bold"> 명</span></p>`)}</div>
${p3(['8월 24일부터 12월 23일까지 122일 동안 하루도 빠지지 않았어요.'])}
${tease('개근상')}`);

  const waitH: number = x.waitH ?? 0, gem = x.gem ?? { gems: 0, h: 0 };
  P1('대륙 영수증', `${sc('대륙 영수증')}
${t3('강화를 기다린 시간을 다 합치면')}
${receipt('인생강화 대장간', [
    ['강화', `${n(E.n)}번`],
    ['기다린 시간', `${n(waitH)}시간`],
    ['다이아로 줄인 시간', `${n(gem.h)}시간`],
    ['줄이는 데 쓴 다이아 💎', n(gem.gems)],
  ], ['다 합치면', `${n(Math.round(waitH / 24 / 365))}년`])}
${p3([`다이아로 줄인 시간만 ${n(Math.round(gem.h / 24 / 365))}년이에요.`])}`, BG.G);

  if (x.overdue) P1('늦은 수령', `${sc('제일 늦게 받은 강화')}
${t3('끝난 강화를 받으러 오기까지')}
${board(`<div class="text-center">${slot(n(x.overdue.h), 'text-[54px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">시간 (${n(Math.round(x.overdue.h / 24))}일)</p></div>`, 'mt-4')}
<div class="st mt-3 flex items-center gap-3">${itemImg(x.overdue.item as Item, 'h-12 w-12 shrink-0')}<p class="text-[14px] leading-[1.6] text-white/80 break-keep">${nm(x.overdue.nick)}님의 ${e(x.overdue.item?.name)}. 끝난 지 ${n(Math.round(x.overdue.h / 24))}일 만인 ${md(x.overdue.at)}에 받았어요.</p></div>
${p3(['다 찬 강화는 기다려도 확률이 그대로라, 돌아와서 받아도 손해는 없었어요.'])}`);

  if (x.lucky) P1('0.05%', `${sc('올해 제일 낮은 확률의 성공')}
${t3(`${(x.lucky.bp / 100).toFixed(2)}%를 뚫었어요`)}
${p3([`${md(x.lucky.at)}, ${e(x.lucky.item?.name)} +${x.lucky.from} → +${x.lucky.to}. 평균 ${n(Math.round(10000 / x.lucky.bp))}번은 눌러야 한 번 나오는 확률이에요. 직접 눌러 보세요.`], 'mt-2')}
${tryBox(x.lucky.bp, x.lucky.item as Item, '그날 확률 그대로')}
${tease('기적상')}`, BG.V);

  const sr = x.succRun?.[0];
  if (sr) P1('성공 연속', `${sc('성공 연속')}
${t3('성공이 연달아 몇 번까지 나왔을까요?')}
${board(`<div class="text-center">${slot(String(sr.n), 'text-[72px] text-emerald-300')}<p class="mt-1 text-[13px] text-white/60">번 연속 성공</p></div>`, 'mt-4')}
${p3([x.succRun?.[1] ? `2위는 ${x.succRun[1].n}번이에요. 중간에 유지 한 번 없이 쭉 성공만 나왔어요.` : '중간에 유지 한 번 없이 쭉 성공만 나왔어요.'])}
${tease('폭주기관차상')}`, BG.T);

  if (x.highMega) P1('제일 높은 대성공', `${sc('올해 제일 높은 곳의 대성공')}
${enhReplay(x.highMega.item as Item, x.highMega.from, x.highMega.to, '대성공')}
${p3([`${nm(x.highMega.nick)}님 ${e(x.highMega.item?.name)}, ${mdhm(x.highMega.at)}. 두 단계를 한 번에 올랐어요.`])}`, BG.GLOW);

  const IT = W.itemTop as { item: Item; n: number }[];
  if (IT?.length >= 2) {
    const d = IT[0]!.n - IT[1]!.n;
    P1('제일 많이 강화된 장비', `${sc('장비')}
${t3('어느 쪽이 더 많이 강화됐을까요?')}
${duel([{ top: itemImg(IT[1]!.item, 'mx-auto h-14 w-14'), label: e(IT[1]!.item?.name), sub: `${n(IT[1]!.n)}번` }, { top: itemImg(IT[0]!.item, 'mx-auto h-14 w-14'), label: e(IT[0]!.item?.name), sub: `${n(IT[0]!.n)}번` }], 1,
  `<p class="text-[14px] leading-[1.7] text-white/80 break-keep">${e(IT[0]!.item?.name)}가 1위예요. 넉 달 동안 ${n(IT[0]!.n)}번, 2위와 딱 <b class="text-amber-200">${n(d)}번</b> 차이였어요.</p>`)}`);
  }

  if (x.codex) P1('도감', `${sc('도감')}
${t3(`상자에서 서로 다른 장비 ${x.codex.got}종을<br>처음 다 모은 사람`)}
${grid(x.codex.got, `${nm(x.codex.nick)}님 · ${md(x.codex.at)}`)}
${p3([String(x.codex.nick).startsWith('티끌') ? '티끌 모아 도감. 이름처럼 하나씩 모았어요.' : '상자에서 나온 장비를 하나도 빠짐없이 모았어요.'])}`, BG.GOLD);

  const BD: { d: string; n: number }[] = x.boxDays ?? [];
  if (BD.length >= 2) {
    const opts = [{ d: '2026-08-24', l: '8월 24일 오픈 첫날' }, { d: '2026-09-24', l: '9월 24일 추석 첫날' }, { d: '2026-10-28', l: '10월 28일 할로윈 첫날' }, { d: '2026-12-22', l: '12월 22일 크리스마스 장비 나온 날' }];
    const ans = Math.max(0, opts.findIndex((o) => o.d === BD[0]!.d));
    P1('상자가 제일 많이 열린 날', `${sc('보급상자 📦')}
${t3('상자가 제일 많이 열린 날은?')}
${quiz(opts.map((o) => ({ label: o.l })), ans, `<p class="text-[14px] leading-[1.7] text-white/80 break-keep">${md(BD[0]!.d)}, 하루에 <b class="text-amber-200">${n(BD[0]!.n)}개</b>. 2위 ${md(BD[1]!.d)}와는 ${n(BD[0]!.n - BD[1]!.n)}개 차이였어요.</p>`)}`);
  }

  if (x.drop?.common && x.drop?.rare) P1('흔한 장비와 귀한 장비', `${sc('보급상자 📦')}
${t3('제일 흔한 장비와<br>제일 귀한 장비')}
${vs({ top: itemImg(x.drop.common.item, 'mx-auto h-16 w-16'), name: e(x.drop.common.item?.name), v: `${n(x.drop.common.n)}` }, { top: itemImg(x.drop.rare.item, 'mx-auto h-16 w-16'), name: e(x.drop.rare.item?.name), v: `${n(x.drop.rare.n)}` }, '상자에서 나온 횟수')}
${p3([`${e(x.drop.rare.item?.name)}는 이번 크리스마스에 새로 들어온 장비라 아직 귀해요.`])}`);

  const WN: { item: Item; n: number }[] = x.worn ?? [];
  if (WN.length >= 3) {
    const order = [WN[2]!, WN[0]!, WN[1]!, ...(WN[3] ? [WN[3]] : [])];
    P1('제일 많이 낀 장비', `${sc('지금 이 순간')}
${t3('지금 제일 많은 사람이<br>끼고 있는 장비는?')}
${quiz(order.map((w) => ({ label: e(w.item?.name), sub: `${n(w.n)}명` })), 1, `<div class="flex items-center gap-3">${itemImg(WN[0]!.item, 'h-14 w-14 shrink-0')}<p class="text-[14px] leading-[1.7] text-white/80 break-keep">${e(WN[0]!.item?.name)}, ${n(WN[0]!.n)}명이 지금 끼고 있어요.</p></div>`)}`);
  }

  const EC = x.eqChange;
  if (EC?.top?.length) P1('옷장 문', `${sc('장비 바꾸기')}
${t3('장비를 제일 많이 바꾼 사람')}
${board(`<div class="text-center">${slot(n(EC.top[0].n), 'text-[54px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">번</p></div>`, 'mt-4')}
${p3([`${nm(EC.top[0].nick)}님이에요.${EC.top[1] ? ` 2위 ${nm(EC.top[1].nick)}님도 ${n(EC.top[1].n)}번.` : ''} 대륙 전체로는 ${n(Math.round(EC.total / 10000))}만 번 장비를 바꿨어요.`])}`);

  if (x.unopened) P1('안 연 상자', `${sc('보급상자 📦')}
${t3('아직 안 열린 상자')}
${board(`<div class="text-center">${slot(n(x.unopened.total), 'text-[50px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">개가 대륙 어딘가에 쌓여 있어요</p></div>`, 'mt-4')}
${p3([`그중 <b class="text-amber-200">${n(x.unopened.n)}개</b>가 한 사람 거예요.`])}
${tease('다람쥐상')}`);

  const AV = x.avatar;
  if (AV) P1('아바타', `${sc('아바타')}
${t3('다 같이 만든 아바타')}
${board(`<div class="text-center">${slot(n(AV.made), 'text-[56px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">개 (만들어 본 횟수 ${n(AV.jobs)}번)</p></div>`, 'mt-4')}
${AV.top ? p3([`그중 <b class="text-amber-200">${n(AV.top.n)}개</b>를 한 사람이 만들었어요.`]) + tease('패션왕상') : ''}`, BG.V);

  const RX = x.raid ?? {};
  const RB = Object.fromEntries((W.raidBosses ?? []).map((r: { code: string; n: number }) => [r.code, r.n])) as Record<string, number>;
  const rbRows = Object.entries(RB).sort((a, b) => b[1] - a[1]).map(([c, v]) => [e(bossName(c)), v] as [string, number]);
  P1('레이드', `${sc('레이드')}
${t3('레이드에서 다 같이 준 피해')}
${board(`<div class="text-center">${slot(big(RX.dmg ?? '0'), 'text-[30px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">${eok(RX.dmg ?? '0')}</p></div>`, 'mt-4')}
${hb(rbRows.slice(0, 6))}
${x.raidHit ? p3([`레이드 ${n(RX.raids ?? 0)}번 동안 제일 센 한 방은 ${nm(x.raidHit.nick)}님, ${e(bossName(x.raidHit.boss))}에게 ${eok(x.raidHit.dmg)}이에요.`]) : ''}`, BG.R);

  const RH: [number, number][] = x.raidHours ?? [];
  if (RH.length) {
    const top = [...RH].sort((a, b) => b[1] - a[1])[0]!;
    const cand = [0, 7, 12, 22].includes(top[0]) ? [0, 7, 12, 22] : [top[0], 7, 12, 22];
    P1('레이드 시간', `${sc('레이드')}
${t3('레이드가 제일 많이 열린 시간은?')}
${quiz(cand.map((h) => ({ label: h === 0 ? '밤 12시(0시)' : `${h}시` })), cand.indexOf(top[0]),
  `<p class="text-[14px] leading-[1.7] text-white/80 break-keep">${top[0] === 0 ? '자정' : `${top[0]}시`}이에요. ${top[0] === 0 ? `하루 횟수가 새로 차는 0시, 그것도 0시 5분 안에만 <b class="text-amber-200">${n(x.raidMidnight)}번</b> 열렸어요.` : ''}</p>`)}`);
  }

  if (x.critTop) P1('치명타', `${sc('레이드 치명타')}
${t3('치명타가 유독 잘 터지는<br>사람이 있을까요?')}
${duel([{ label: '있어요', sub: '손맛이 다른 사람이 있다' }, { label: '없어요', sub: '다들 비슷하다' }], 1,
  `<p class="text-[14px] leading-[1.7] text-white/80 break-keep">대륙 평균 ${RX.crit}%, 제일 높은 사람도 ${x.critTop.p}%예요. 3,000번 넘게 때린 사람끼리 비교해도 다들 비슷했어요. 운은 공평했어요.</p>`)}`, BG.T);

  const TH: { f: number; n: number; p: number }[] = x.towerHard ?? [];
  if (TH.length) {
    const opts = [50, 70, 80, 100].includes(TH[0]!.f) ? [50, 70, 80, 100] : [TH[0]!.f, 50, 70, 100].sort((a, b) => a - b);
    P1('제일 어려운 층', banner('/recap/tower-home.webp', 96, '50% 40%') + `${sc('무한의 탑')}
${t3('제일 많이 진 층은 몇 층일까요?')}
${quiz(opts.map((f) => ({ label: `${f}층` })), opts.indexOf(TH[0]!.f),
  `<p class="text-[14px] leading-[1.7] text-white/80 break-keep">${TH[0]!.f}층 승률이 ${TH[0]!.p}%예요. ${TH[1] ? `${TH[1].f}층(${TH[1].p}%)보다도 낮아요.` : ''}</p>`)}
${x.towerGrind ? `<p class="st mt-3 text-[13.5px] text-white/70">한 층에서 제일 많이 싸운 기록은 ${x.towerGrind.f}층 ${n(x.towerGrind.n)}번이에요.</p>` + tease('지박령상') : ''}`);
  }

  const WB = W.wb ?? { n: 0 };
  P1('월드보스', `${sc('월드보스 · 10월 11일부터')}
${t3(`월드보스는 ${WB.n}번 나타났어요`)}
<div class="st mt-3 grid grid-cols-3 gap-2 text-center">${[['/recap/phoenix.webp', '잿불의 불사조'], ['/recap/queen.webp', '거미 여왕'], ['/recap/hydra.webp', '오두룡']].map(([s, l]) => `<button type="button" data-boss="쾅!" class="boss relative rounded-xl border border-zinc-800 bg-zinc-900/80 p-2">${img(s!, 'mx-auto h-14 w-14 object-contain')}<p class="text-[11px] text-white/70">${l}</p></button>`).join('')}</div>
${p3([WB.top ? `개인 최고 점수는 ${nm(WB.top.nick)}님, ${n(Math.floor(Number(WB.top.best) / 10000))}만이에요.` : ''].filter(Boolean))}
${x.weak ? `<p class="st mt-2 text-[13.5px] text-white/70">약점을 제일 많이 찾아낸 사람은 ${n(x.weak.n)}번이에요.</p>` + tease('약점 사냥꾼상') : ''}`);

  if (melee.race?.names?.length) P1('대난투 우승', banner('/recap/melee-hub.webp', 90, '50% 62%') + `${sc('대난투')}
${t3(`대난투 ${melee.total}판, 우승은 누가 몇 번 했을까요`)}
${race(melee.race as Race, (melee.race as Race).names.map(e))}
${p3(['달마다 우승 횟수를 쌓아 봤어요. 우승자는 모두 Winners 길드원이에요.'])}
${lk('/melee', '대난투 기록 보기')}`);

  const st = melee.streak;
  if (st?.n >= 5) P1('30연승', `${sc('대난투')}
${paper(md(st.to), `${nm(st.nick)}, 대난투 ${st.n}연승`, `${md(st.from)}부터 ${md(st.to)}까지 ${st.n}판을 내리 이겼다.${st.breaker ? ` 다음 날 ${nm(st.breaker)}가 연승을 끊었다.` : ''}`)}
${melee.breakers?.length ? p3([`연승을 끊은 사람: ${melee.breakers.map((b: { nick: Nick; n: number }) => `${nm(b.nick)}님 ${b.n}번`).join(', ')}.`]) : ''}
${st.breakId ? lk(`/melee/battle/${st.breakId}`, '연승이 끊긴 판 다시 보기') : ''}`, BG.GOLD);

  if (champ) P1('대난투 1위', `${sc('대난투')}
${t3(`${nm(champ)}님의 대난투`)}
<div class="mt-4 grid grid-cols-2 gap-2">
${board(`<p class="text-[12px] text-white/60">10위 안에 든 판</p><p class="mt-1">${slot(String(melee.champTop10), 'text-[40px] text-amber-200')}<span class="text-[14px] font-bold"> / ${melee.champN}판</span></p>`)}
${board(`<p class="text-[12px] text-white/60">쓰러뜨린 사람</p><p class="mt-1">${slot(n(melee.champVictims), 'text-[40px] text-amber-200')}<span class="text-[14px] font-bold"> 명</span></p>`)}</div>
${p3([melee.champTop10 === melee.champN ? `${melee.champN}판을 한 번도 빠지지 않고, 전부 10위 안에 들었어요.` : `${melee.champN}판 중 ${melee.champTop10}판을 10위 안에 들었어요.`, `쓰러뜨린 횟수는 ${n(melee.champKills)}번이에요.`])}`);

  if (melee.rival) P1('팽팽한 라이벌', `${sc('대난투')}
${t3('제일 팽팽한 라이벌')}
${vs({ name: nm(melee.rival.a), v: String(melee.rival.ab) }, { name: nm(melee.rival.b), v: String(melee.rival.ba) }, '서로 쓰러뜨린 횟수')}
${p3(['넉 달 동안 주고받은 횟수가 거의 같아요.'])}`, BG.R);

  const nk = melee.neverKilled ?? [], aa = melee.attendAll ?? [];
  if (nk.length || aa.length) P1('끝까지 버틴 사람들', `${sc('대난투')}
${t3('끝까지 버틴 사람들')}
${aa.length ? p3([`대난투 ${melee.total}판을 하나도 안 빠지고 다 나간 사람 ${aa.length}명.`], 'mt-2') + chips(aa.map(e)) : ''}
${nk.length ? p3([`그리고 100판 넘게 나가고도 ${nm(champ)}님에게 한 번도 안 잡힌 사람이 있어요.`]) + tease('철벽상') : ''}`);

  const CR = (W.conq?.rival ?? []) as { taker: string; loser: string; n: number }[];
  if (CR.length >= 2) P1('Winners와 로제', banner('/recap/region-kingdom.webp', 90, '50% 45%') + `${sc('점령전')}
${t3(`${e(CR[0]!.taker)}와 ${e(CR[0]!.loser)}가<br>제일 많이 싸웠어요`)}
${vs({ name: e(CR[0]!.taker), v: String(CR[0]!.n) }, { name: e(CR[1]!.taker), v: String(CR[1]!.n) }, '서로 땅을 가져간 횟수')}
${p3([`서로 뺏고 뺏긴 게 ${CR[0]!.n + CR[1]!.n}번이에요.`])}`);

  const CD: { d: string; n: number }[] = x.conqDays ?? [];
  const chron = new Map<string, string>(((x.chron ?? []) as { d: string; headline: string }[]).map((c) => [c.d, c.headline]));
  if (CD.length) {
    const d0 = CD[0]!, h0 = chron.get(d0.d);
    P1('주인이 25번 바뀐 날', `${sc('점령전이 제일 많았던 날')}
${paper(md(d0.d), h0 ? plainHeadline(h0) : `하루에 ${d0.n}번 주인이 바뀌다`, `이날 하루에만 땅 주인이 ${d0.n}번 바뀌었다. 올해 제일 바빴던 점령전이다.`)}
${CD[1] ? (() => { const h1 = chron.get(CD[1]!.d); return paper(md(CD[1]!.d), h1 ? plainHeadline(h1) : `하루에 ${CD[1]!.n}번`, `2위 ${CD[1]!.n}번`, true); })() : ''}
${lk(`/history?day=${d0.d}`, `${md(d0.d)} 점령전 보기`)}`);
  }

  const picks = ['2026-09-09', '2026-09-18', '2026-09-20'].filter((d) => chron.has(d));
  if (picks.length) P1('연대기 명장면', `${sc('대륙 연대기')}
${t3('연대기 명장면')}
${picks.map((d) => paper(md(d), plainHeadline(chron.get(d)!), '', true)).join('')}
${lk(`/history?day=${picks[0]}`, `${md(picks[0]!)} 연대기 보기`)}`, BG.GOLD);

  const BB = x.bigBattle;
  if (BB) P1('제일 큰 전투', `${sc('점령전')}
${t3('제일 큰 전투')}
${board(`<div class="text-center"><p class="text-[13px] text-white/60">${md(BB.d)} · ${e(BB.zone)}</p>${slot(String(BB.n), 'text-[64px] text-amber-200')}<p class="mt-1 text-[13px] text-white/60">명이 한 땅에 나섰어요 (길드 ${BB.guilds}곳)</p></div>`, 'mt-4')}
${x.deploy ? `<p class="st mt-3 text-[13.5px] text-white/70">점령전에 제일 많이 나선 사람은 ${n(x.deploy.n)}번이에요.</p>` + tease('출전왕상') : ''}
${lk(`/history?day=${BB.d}`, `${md(BB.d)} 점령전 보기`)}`, BG.R);

  const ZS: { name: string; x: number; y: number; owners: number; pop: number }[] = x.zones ?? [];
  if (ZS.length && x.zoneTop) {
    const pmx = Math.max(1, ...ZS.map((z) => z.pop));
    P1('세계 지도', `${sc('세계 지도')}
${t3(`${e(x.zoneTop.name)}는 주인 길드가<br>${x.zoneTop.owners}번 바뀌었어요`)}
<div class="st map mt-3">${img('/sprites/guild/worldmap.webp', 'bg')}${ZS.map((z) => {
      const top = z.name === x.zoneTop.name, s = 6 + (z.pop / pmx) * 14;
      return `<div class="pin ${top ? 'top' : ''}" style="left:${z.x}%;top:${z.y}%"><i style="width:${s.toFixed(0)}px;height:${s.toFixed(0)}px;${top ? 'background:#fb7185' : ''}"></i>${top || z.pop >= pmx * 0.8 ? `<span>${e(z.name)}</span>` : ''}</div>`;
    }).join('')}</div>
${p3([`점은 사는 사람 수예요. 그런데도 ${e(x.zoneTop.name)}에 ${n(x.zoneTop.pop)}명이 살아요. 제일 붐비는 땅이에요.`])}`);
  }

  if (x.throne?.race?.names?.length) P1('레이드 왕좌', `${sc('왕좌')}
${t3(`레이드 왕좌는 ${x.throne.people}명이<br>${x.throne.n}번 주고받았어요`)}
${race(x.throne.race as Race, (x.throne.race as Race).names.map(e))}
${p3(['달마다 왕좌에 오른 횟수를 쌓아 봤어요.'])}
${lk('/history/thrones', '왕좌의 계보 보기')}`, BG.GOLD);

  P1('이름', `${sc('사람들')}
${t3('먹을 것 이름이<br>정말 많았어요')}
${chips(['양념게장', '간장게장', '조기구이', '치즈', '붕어빵', '초밥', '용가리치킨', '쿠키', '송편', '초코송이', '젤리', '사과'])}
${p3(['양념게장님과 간장게장님은 레이드도 자주 같이 갔어요.'])}`);

  // ================= 2부 · 시상식 =================
  P2('시상식', `${sc('2부 · 시상식')}
<p class="st disp mt-3 text-[30px] leading-[1.15]">2026<br>인생강화 시상식</p>
${p3(['1부에서 숨겨 둔 이름도 여기서 알려 드릴게요.'])}`, BG.GOLD, { hero: { src: '/recap/hof.webp', pos: '50% 45%', h: '47%' } });

  const mx = W.maxEnh, tw0 = (W.tower ?? [])[0];
  P2('대상', `<div class="flex flex-col items-center text-center">${sc('2부 · 대상')}
<p class="st mt-6 text-[14px] text-white/75">올해의 대상</p>
<div class="st relative mt-3 w-full">${img('/recap/hof-plate.webp', 'block w-full')}<p class="disp absolute inset-0 flex items-center justify-center text-[44px] leading-none text-amber-200" style="text-shadow:0 2px 0 #1c1612">${nm(champ ?? mx?.nick)}</p></div>
<p class="st mt-3 text-[13px] text-white/60">2026 인생강화 시상식</p></div>
${p3(['오픈 첫날 여왕님과 대륙의 첫 친구가 된 바로 그 지인님이에요.'])}
${lk('/u/' + q(String(champ ?? '지인')), `${nm(champ)}님 정보 보기`)}
<div class="mt-4">${mx ? row('최고 강화', `+${mx.lv}`) : ''}${row('대난투 우승', `${(melee.race?.frames?.at(-1)?.v?.[0]) ?? ''}번`)}${tw0 ? row('무한의 탑', `${tw0.floor}층`) : ''}${row('대난투 연승', `${st?.n ?? ''}연승`)}</div>`, BG.GLOW, { confetti: true });

  const card = (award: string, who: string, v: string, note: string) =>
    `<div class="st rounded-2xl bg-white/[0.06] px-3.5 py-2.5"><p class="text-[11.5px] font-extrabold" style="color:#f59e0b">${award}</p>
<div class="mt-0.5 flex items-baseline justify-between gap-2"><p class="text-[17px] font-black leading-tight break-keep">${who}</p><p class="shrink-0 text-[11px] text-white/55 tabular-nums">${v}</p></div>${note ? `<p class="mt-0.5 text-[11.5px] leading-snug text-white/65 break-keep">${note}</p>` : ''}</div>`;
  const group = (title: string, lead: string, cards: string[], bg: string = BG.B) =>
    P2(title, `${sc(title)}${p3([lead], 'mt-1')}<div class="mt-2 grid grid-cols-2 gap-1.5">${cards.filter(Boolean).join('')}</div>`, bg);

  group('기록 부문', '1부에서 이름을 감춰 둔 기록이에요.', [
    x.lucky ? card('기적상', nm(x.lucky.nick), `${(x.lucky.bp / 100).toFixed(2)}%`, `${e(x.lucky.item?.name)} +${x.lucky.to}`) : '',
    sr ? card('폭주기관차상', nm(sr.nick), `${sr.n}연속`, '성공만 쭉') : '',
    x.raidHit ? card('레이드 MVP상', nm(x.raidHit.nick), eok(x.raidHit.dmg), `${e(bossName(x.raidHit.boss))}에게 한 방`) : '',
    x.weak ? card('약점 사냥꾼상', e(x.weak.nick), `${x.weak.n}번`, '월드보스 약점') : '',
    x.towerGrind ? card('지박령상', nm(x.towerGrind.nick), `${n(x.towerGrind.n)}번`, `${x.towerGrind.f}층에서${x.towerGrind.cleared ? ', 결국 통과' : ''}`) : '',
    card('개척자상', '슷파', '첫 기록 7개', '+100~+450 첫 기록'),
  ], BG.G);

  group('끈기 부문', '포기하지 않은 사람들이에요.', [
    nk[0] ? card('철벽상', nm(nk[0].nick), `${nk[0].n}판`, `${nm(champ)}님에게 한 번도 안 잡힘`) : '',
    melee.breakers?.[0] ? card('연승 브레이커상', nm(melee.breakers[0].nick), `${melee.breakers[0].n}번`, `${nm(champ)}님 연승을 끊음`) : '',
    card('무관의 제왕상', 'Eclipse', '3위 안 15번', '우승만 아직'),
    card('칠전팔기상', 'Eclipse', '탑 112패', '그래도 109층'),
    card('생존왕상', '대장장이lvek', '0킬 3위', '817명 중'),
    card('레이드 반장상', '조기구이', '7,956번', '레이드 공격'),
  ]);

  const enhAll: string[] = (x.enhAll ?? []).map(e), chkAll: string[] = (x.checkAll ?? []).map(e);
  if (enhAll.length || chkAll.length) P2('개근상', `${sc('개근상')}
${t3('122일 동안<br>하루도 안 빠졌어요')}
${enhAll.length ? `<p class="st mt-3 text-[13px] font-bold text-white/70">매일 강화 ${enhAll.length}명</p>${chips(enhAll)}` : ''}
${chkAll.length ? `<p class="st mt-3 text-[13px] font-bold text-white/70">매일 출석 ${chkAll.length}명</p>${chips(chkAll)}` : ''}`, BG.T);

  if (AV?.top) P2('패션왕상', `${sc('패션왕상')}
${t3(`${nm(AV.top.nick)}님, 아바타 ${n(AV.top.n)}개`)}
${(AV.gallery ?? []).length ? gallery(AV.gallery as string[]) : ''}
${p3(['대륙 아바타 열 개 중 하나 가까이가 이 사람 옷장에서 나왔어요.'])}
${lk('/u/' + q(String(AV.top.nick ?? '')), `${nm(AV.top.nick)}님 정보 보기`)}`, BG.V);

  group('함께한 사람들', '혼자서는 못 받는 상이에요.', [
    card('단짝상', '헤이론 &amp; 세이렌느', '564번', '같은 레이드'),
    card('명콤비상', '지인 &amp; Eclipse', '553번', '같은 레이드'),
    card('첫 친구상', '여왕 &amp; 지인', '8월 24일', '11:09'),
    card('인싸상', '글라시안', '친구 84명', ''),
  ]);

  P2('라이벌상', `${sc('라이벌상')}
${t3('제일 많이 쓰러뜨린 상대')}
${vs({ name: '지인', v: String(pairOr(W, '지인', '세이렌느', 80)) }, { name: '세이렌느', v: String(pairOr(W, '세이렌느', '지인', 5)) }, '서로 쓰러뜨린 횟수')}
${p3(['한쪽으로 많이 기울었지만, 30연승을 끊은 것도 세이렌느님이었어요.'])}`, BG.R);

  const ho = x.holdOther;
  group('길드 부문', '땅을 지키고, 땅에 나선 사람들이에요.', [
    ho ? card('수비대장상', e(ho.guild), `${ho.days}일`, `${e(ho.zone)}를 지킴`) : '',
    x.deploy ? card('출전왕상', nm(x.deploy.nick), `${n(x.deploy.n)}번`, '점령전 출전') : '',
  ]);

  group('이색 부문', '기록표에는 없지만 다들 아는 상이에요.', [
    x.unopened ? card('다람쥐상', nm(x.unopened.nick), `${n(x.unopened.n)}개`, '안 연 상자') : '',
    card('먹방상', '양념게장 · 간장게장', '', ''),
    card('수다왕상', '휴지인형', '채팅 1위', ''),
    card('인기스타상', 'BIBI', '멘션 1위', ''),
  ]);

  return out;
}

/** 라이벌상 숫자 — 스냅샷에 짝 기록이 없으면 16차 숫자를 쓴다. */
function pairOr(W: WorldPayload, a: string, b: string, d: number): number {
  const r = (W.x?.pairs ?? []).find((p: { a: string; b: string; n: number }) => p.a === a && p.b === b);
  return r?.n ?? d;
}
