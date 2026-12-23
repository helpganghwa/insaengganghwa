// 2026 결산 3부(나의 2026) 카드 — recap_2026.payload(v1)를 카드 HTML 문자열로 바꾼다.
// 1부·2부는 world-cards.json(정적), 3부만 여기서 사람마다 만든다.
// 동적 값은 전부 esc()를 거친다(닉네임·장비 이름은 유저/운영 입력이라 마크업으로 쓰지 않는다).
import { spritePath } from '@/lib/game/equipment/sprite-manifest';
import { RAID_BOSSES } from '@/lib/game/raid/bosses';
import { getBossSprite } from '@/lib/game/raid/boss-sprites';
import { REGION_META, type Region } from '@/lib/game/guild/region-meta';

import { esc } from './cards-esc';

export { esc };

export type RecapCard = {
  part: string;
  title: string;
  bg: string;
  html: string;
  confetti?: boolean;
  hero?: { src: string; pos: string; h: string } | null;
};

type Item = { id?: number; name: string; code: string; slot: string } | null;
export type RecapPayload = {
  v: number;
  nickname: string;
  joined: string;
  avatar: string | null;
  guild: { id: number; name: string; joined: string | null } | null;
  home: string | null;
  moves: number;
  donations: number;
  enh: { n: number; s: number; m: number; h: number; d: number; days: number; rank: number | null; people: number; avg: number } | null;
  hours: number[] | null;
  firstEnh: { at: string; item: Item } | null;
  fav: { item: Item; n: number } | null;
  lucky: { item: Item; from: number; to: number; bp: number; at: string } | null;
  hold: { item: Item; n: number } | null;
  boxes: number;
  boxItem: { item: Item; n: number } | null;
  equip: { owned: number; i100: number; i200: number; i300: number; ttop: number | null } | null;
  best: { item: Item; lv: number; at: string; same: number } | null;
  raids: number;
  raidBoss: { code: string; n: number } | null;
  raidBuddies: { nick: string; n: number }[];
  melee: {
    n: number;
    kills: number;
    best: { rank: number; battleId: number; date: string; people: number } | null;
    killedMe: { nick: string; n: number } | null;
  } | null;
  tower: { best: number; wall: { floor: number; n: number } | null } | null;
  wb: { runs: number; rank: number | null } | null;
  exped: { n: number; region: string | null } | null;
  friends: number;
  checkin: number;
  titles: number;
  avatars: number;
  avatarsMade: number;
  mails: number;
  events: { song: number; candy: number; orn: number };
};

const B = 'linear-gradient(180deg,#1d2026 0%,#151518 55%)';
const G = 'linear-gradient(180deg,#22211d 0%,#151518 55%)';
const GLOW = 'radial-gradient(75% 42% at 50% 36%,#3d2e10 0%,#1a1712 55%,#151518 80%)';

const n = (v: number) => Math.round(v).toLocaleString('ko-KR');
const cnt = (v: number) => `<span class="tabular-nums" data-count="${v}">${n(v)}</span>`;
const md = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : esc(d);
};
const sc = (t: string) => `<p class="st text-[12px] font-extrabold tracking-wide text-amber-300">${t}</p>`;
const t3 = (t: string, size = 'text-[24px]') => `<p class="st disp mt-2 ${size} leading-[1.3] break-keep">${t}</p>`;
const p3 = (ps: string[], mt = 'mt-3') =>
  `<div class="st ${mt} flex flex-col gap-2">` + ps.map((p) => `<p class="text-[15px] leading-[1.75] text-white/80 break-keep">${p}</p>`).join('') + '</div>';
const row = (l: string, v: string) =>
  `<div class="st flex items-baseline justify-between border-b border-white/10 py-2"><span class="text-[13px] text-white/70">${l}</span><span class="text-[15px] font-extrabold">${v}</span></div>`;
const lk = (href: string, label: string) =>
  `<a href="${esc(href)}" data-link class="st mt-3 inline-flex w-fit items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[12.5px] font-bold text-amber-200">${label} <span aria-hidden="true">›</span></a>`;
const tl = (rows: [string, string][], w = 'w-[74px]') =>
  '<div class="mt-3 flex w-full flex-col gap-1.5">' +
  rows.map(([t, x]) => `<div class="st flex items-baseline gap-3 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-left"><span class="${w} shrink-0 text-[12px] font-bold text-amber-300 tabular-nums">${t}</span><span class="text-[15px] font-bold">${x}</span></div>`).join('') +
  '</div>';
const hb = (rows: [string, number][], unit = '번') => {
  const mx = Math.max(1, ...rows.map((r) => r[1]));
  return '<div class="st mt-3 flex flex-col gap-1.5">' + rows.map(([l, v], i) =>
    `<div class="flex items-center gap-2"><span class="w-[78px] shrink-0 truncate text-[12.5px] ${i === 0 ? 'font-bold text-white' : 'text-white/65'}">${l}</span>` +
    `<div class="h-2.5 flex-1 rounded-full bg-white/[0.06]"><span class="bar-w block rounded-full ${i === 0 ? 'bg-amber-300' : 'bg-white/35'}" data-w="${((v / mx) * 100).toFixed(1)}"></span></div>` +
    `<span class="w-[64px] shrink-0 text-right text-[12.5px] font-bold tabular-nums">${n(v)}${unit}</span></div>`).join('') + '</div>';
};
const itemImg = (it: Item, cls = 'h-16 w-16') => {
  const src = it ? spritePath(it.code) : null;
  return src ? `<img src="${esc(src)}" alt="" class="${cls} float object-contain" style="image-rendering:pixelated">` : '';
};
const glowItem = (it: Item, size = 168) => {
  const img = itemImg(it, `relative h-[${size}px] w-[${size}px]`);
  return img ? `<div class="st relative mb-2 flex justify-center"><span class="absolute inset-0 m-auto h-40 w-40 rounded-full bg-amber-400/20 blur-2xl"></span>${img}</div>` : '';
};
const codex = (it: Item) => (it?.id ? lk(`/me/codex/${it.id}`, '도감에서 보기') : '');
const pct = (x: number, t: number) => Math.round((x / Math.max(1, t)) * 100);
const bossName = (code: string) => (RAID_BOSSES as Record<string, { name: string }>)[code]?.name ?? null;
const safeUrl = (u: string | null) => (u && /^https:\/\//.test(u) ? u : null);

/** 3부 카드. 데이터가 없는 카드는 빠진다(강화를 거의 안 한 사람도 표지·마지막 장은 본다). */
export function buildPersonalCards(p: RecapPayload): RecapCard[] {
  const out: RecapCard[] = [];
  const nick = esc(p.nickname);
  const S = (title: string, html: string, bg = B, confetti = false) => out.push({ part: '3부', title, bg, html, confetti });

  // 표지
  const av = safeUrl(p.avatar);
  const sub = [p.guild?.name, p.home].filter(Boolean).map(esc).join(' · ');
  const tlRows: [string, string][] = [[esc(p.joined.slice(5).replace('-', '.')), '가입']];
  if (p.firstEnh?.item) tlRows.push([esc(p.firstEnh.at.slice(11)), `첫 강화 · ${esc(p.firstEnh.item.name)}`]);
  if (p.guild?.joined) tlRows.push([esc(p.guild.joined.slice(5).replace('-', '.')), `${esc(p.guild.name)} 가입`]);
  S('나의 2026', `<div class="flex flex-col items-center text-center">
${sc('3부 · 나의 2026')}
${av ? `<div class="st relative mb-1 mt-3 flex justify-center"><span class="absolute inset-0 m-auto h-40 w-40 rounded-full bg-amber-400/20 blur-2xl"></span><img src="${esc(av)}" alt="" class="relative h-[176px] w-[176px] float object-contain" style="image-rendering:pixelated"></div>` : ''}
<p class="st disp mt-2 text-[32px] leading-[1.15]">${nick}</p>
${sub ? `<p class="st mt-1 text-[13px] text-white/60">${sub}</p>` : ''}
${tl(tlRows)}</div>`, GLOW);

  // 강화 횟수
  const e = p.enh;
  if (e && e.n > 0) {
    const rankLine = e.rank
      ? e.rank <= 100
        ? `대륙 ${n(e.people)}명 중 ${n(e.rank)}번째로 많이 눌렀어요.`
        : `대륙 평균은 ${n(e.avg)}번이에요.${e.n > e.avg ? ` 평균보다 ${(e.n / Math.max(1, e.avg)).toFixed(1)}배 많이 눌렀어요.` : ''}`
      : '';
    S('나의 강화', `${sc('강화')}
${t3(`${nick}님은 강화를<br>${n(e.n)}번 눌렀어요`)}
<div class="st mt-4 flex h-2.5 overflow-hidden rounded-full bg-white/10"><span class="bar-w block bg-emerald-400" data-w="${pct(e.s, e.n)}"></span><span class="bar-w block bg-amber-300" data-w="${pct(e.m, e.n)}"></span><span class="bar-w block bg-zinc-500" data-w="${pct(e.h, e.n)}"></span><span class="bar-w block bg-rose-400" data-w="${pct(e.d, e.n)}"></span></div>
<div class="st mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12.5px] text-white/70"><span><b class="text-emerald-300">성공</b> ${n(e.s)}</span><span><b class="text-amber-300">대성공</b> ${n(e.m)}</span><span><b class="text-zinc-300">유지</b> ${n(e.h)}</span><span><b class="text-rose-300">하락</b> ${n(e.d)}</span></div>
${p3([`${n(e.days)}일 동안 강화했어요. ${rankLine}`])}`);
  }

  // 시간대
  if (p.hours && e && e.n >= 50) {
    const hm = Math.max(...p.hours);
    const top = p.hours.indexOf(hm);
    const night = p.hours.slice(0, 5).reduce((a, b) => a + b, 0);
    const bars = p.hours.map((v, i) => `<span data-tip="${i}시 · ${n(v)}번" class="bar-h flex-1 rounded-t-sm ${v === hm ? 'bg-amber-300' : 'bg-white/30'}" data-h="${Math.max(3, Math.round((v / Math.max(1, hm)) * 120))}"></span>`).join('');
    const hourName = top === 12 ? '점심 12시' : top < 5 ? `새벽 ${top}시` : top < 12 ? `오전 ${top}시` : `${top > 12 ? '오후 ' + (top - 12) : top}시`;
    const nightLine = night >= e.n * 0.15 ? `새벽 0~4시에도 ${n(night)}번 눌렀어요. 잠은 언제 주무세요?` : `제일 많이 누른 시간은 ${hourName}였어요.`;
    S('나의 시간', `${sc('시간대별 강화')}
${t3(`${hourName}에 제일 많이 눌렀어요`)}
<div class="tipbox st mt-4 touch-none" data-stop><p class="tip mb-1 h-4 text-[12px] font-bold text-amber-200"></p>
<div class="flex h-[122px] items-end gap-[3px]">${bars}</div>
<div class="mt-1 flex justify-between text-[10px] text-white/45"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>23시</span></div></div>
${p3([nightLine])}`);
  }

  // 제일 많이 강화한 장비
  if (p.fav?.item && p.fav.n >= 10) {
    S('제일 많이 강화한 장비', `<div class="flex flex-col items-center text-center">${sc('장비')}
${glowItem(p.fav.item)}
${t3(`제일 많이 강화한 장비는<br>${esc(p.fav.item.name)}예요`)}
${p3([`이 장비만 ${n(p.fav.n)}번 눌렀어요.`])}
${codex(p.fav.item)}</div>`);
  }

  // 최고 강화
  if (p.best?.item && p.best.lv >= 10) {
    const same = p.best.same <= 1
      ? `이 장비로 +${p.best.lv}까지 간 사람은 ${nick}님 한 명뿐이에요.`
      : `이 장비로 +${p.best.lv} 넘게 간 사람은 ${nick}님 포함 ${n(p.best.same)}명이에요.`;
    S('제일 높이 간 장비', `<div class="flex flex-col items-center text-center">${sc(`${md(p.best.at)} 기록`)}
${glowItem(p.best.item, 180)}
<p class="st disp text-[60px] leading-none text-amber-200">+${p.best.lv}</p>
<p class="st mt-2 text-[18px] font-black">${esc(p.best.item.name)}</p>
${p3([same])}
${codex(p.best.item)}</div>`, GLOW, p.best.lv >= 100);
  }

  // 운이 좋았던 한 번 + 끈질기게 유지
  const luck = p.lucky?.item && p.lucky.bp > 0 && p.lucky.bp < 3000 ? p.lucky : null;
  const hold = p.hold?.item && p.hold.n >= 20 ? p.hold : null;
  if (luck || hold) {
    const parts: string[] = [];
    if (luck) parts.push(`<div class="st mt-4 flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">${itemImg(luck.item, 'h-14 w-14 shrink-0')}<div class="min-w-0"><p class="text-[11.5px] font-bold text-amber-300">${md(luck.at)} · 성공 확률 ${(luck.bp / 100).toFixed(2)}%</p><p class="text-[16px] font-black leading-snug">${esc(luck.item!.name)} +${luck.from} → +${luck.to}</p></div></div>`);
    if (hold) parts.push(`<div class="st mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">${itemImg(hold.item, 'h-14 w-14 shrink-0')}<div class="min-w-0"><p class="text-[11.5px] font-bold text-white/55">연달아 유지</p><p class="text-[16px] font-black leading-snug">${esc(hold.item!.name)} ${n(hold.n)}번</p></div></div>`);
    const lines: string[] = [];
    if (luck) lines.push(`올해 제일 낮은 확률로 성공한 강화예요.`);
    if (hold) lines.push(`${esc(hold.item!.name)}는 ${n(hold.n)}번 연달아 그대로였어요. 그래도 계속 눌렀어요.`);
    S('운과 끈기', `${sc('강화')}
${t3(luck ? `${(luck.bp / 100).toFixed(2)}% 확률을<br>뚫고 성공했어요` : `${n(hold!.n)}번 연달아 유지됐어요`)}
${parts.join('')}
${p3(lines)}`);
  }

  // 보급상자·도감
  if (p.boxes > 0 || p.equip) {
    const rows: string[] = [];
    if (p.boxes > 0) rows.push(row('연 보급상자 📦', `${cnt(p.boxes)}개`));
    if (p.equip) {
      rows.push(row('모은 장비', `${n(p.equip.owned)}종`));
      if (p.equip.i100 > 0) rows.push(row('+100 넘긴 장비', `${n(p.equip.i100)}개`));
      if (p.equip.ttop) rows.push(row('최고 초월', `${n(p.equip.ttop)}단계`));
    }
    const bi = p.boxItem?.item && p.boxItem.n >= 5 ? p.boxItem : null;
    S('보급상자', `${sc('보급상자')}
${t3(p.boxes > 0 ? `보급상자를<br>${n(p.boxes)}개 열었어요` : `장비를 ${n(p.equip!.owned)}종 모았어요`)}
<div class="mt-3">${rows.join('')}</div>
${bi ? p3([`제일 많이 나온 장비는 ${esc(bi.item!.name)}, ${n(bi.n)}번이에요. 이제 그만 나와도 될 것 같아요.`]) : ''}`, G);
  }

  // 레이드
  if (p.raids > 0) {
    const buddies = p.raidBuddies.slice(0, 3);
    const bn = p.raidBoss ? bossName(p.raidBoss.code) : null;
    const bs = p.raidBoss ? getBossSprite(p.raidBoss.code)?.static : null;
    const lines = [`${nick}님은 레이드를 ${n(p.raids)}번 나갔어요.${bn ? ` 제일 많이 잡은 보스는 ${esc(bn)}, ${n(p.raidBoss!.n)}번이에요.` : ''}`];
    if (bn && p.raidBoss!.n >= 100) lines.push(`${esc(bn)}도 ${nick}님 얼굴은 알 거예요.`);
    S('레이드', `${bs ? `<div class="st mb-2 flex"><img src="${esc(bs)}" alt="" class="h-24 w-24 float object-contain" style="image-rendering:pixelated"></div>` : ''}${sc('레이드')}
${t3(buddies.length ? `${esc(buddies[0]!.nick)}님이랑<br>제일 많이 같이 갔어요` : `레이드를 ${n(p.raids)}번 나갔어요`)}
${buddies.length ? hb(buddies.map((b) => [esc(b.nick), b.n])) : ''}
${p3(lines)}`);
  }

  // 대난투
  const m = p.melee;
  if (m && m.n > 0) {
    const lines: string[] = [`${n(m.n)}판 나가서 ${n(m.kills)}명을 쓰러뜨렸어요.`];
    if (m.best) lines.push(`제일 잘한 판은 ${md(m.best.date)}, ${n(m.best.people)}명 중 ${n(m.best.rank)}위였어요.`);
    if (m.killedMe && m.killedMe.n >= 2) lines.push(`${nick}님을 제일 많이 쓰러뜨린 사람은 ${esc(m.killedMe.nick)}님, ${n(m.killedMe.n)}번이에요.`);
    S('대난투', `${sc('대난투')}
${t3(m.best && m.best.rank <= 10 ? `대난투 최고 ${n(m.best.rank)}위` : `대난투 ${n(m.n)}판`, 'text-[30px]')}
${p3(lines)}
${m.best ? lk(`/melee/battle/${m.best.battleId}`, '그 판 다시 보기') : ''}`);
  }

  // 탑·월드보스
  if (p.tower || p.wb) {
    const lines: string[] = [];
    if (p.tower?.wall && p.tower.wall.n >= 3) lines.push(`제일 오래 막힌 곳은 ${n(p.tower.wall.floor)}층, ${n(p.tower.wall.n)}번 졌어요.`);
    if (p.wb) lines.push(`월드보스는 ${n(p.wb.runs)}번 도전했어요.${p.wb.rank ? ` 최고 순위는 ${n(p.wb.rank)}위예요.` : ''}`);
    S('탑과 월드보스', `${sc('무한의 탑 · 월드보스')}
${t3(p.tower ? `무한의 탑 ${n(p.tower.best)}층까지 올랐어요` : `월드보스 ${n(p.wb!.runs)}번`)}
${p3(lines)}
${p.tower ? lk('/tower', '무한의 탑 가기') : ''}`);
  }

  // 길드·사는 곳·파견
  if (p.guild || p.home || p.exped) {
    const rows: string[] = [];
    if (p.guild) rows.push(row('길드', esc(p.guild.name)));
    if (p.home) rows.push(row('사는 곳', esc(p.home)));
    if (p.moves > 0) rows.push(row('이사', `${n(p.moves)}번`));
    if (p.donations > 0) rows.push(row('길드 기부', `${n(p.donations)}번`));
    if (p.exped) rows.push(row('파견', `${n(p.exped.n)}번`));
    const reg = p.exped?.region ? REGION_META[p.exped.region as Region]?.label : null;
    S('길드와 동네', `${sc('길드 · 동네')}
${t3(p.guild ? `${esc(p.guild.name)}에서 지냈어요` : p.home ? `${esc(p.home)}에 살았어요` : `파견을 ${n(p.exped!.n)}번 보냈어요`)}
<div class="mt-3">${rows.join('')}</div>
${reg ? p3([`파견은 ${esc(reg)}에 제일 많이 보냈어요.`]) : ''}
`);
  }

  // 한 장으로
  const rows: string[] = [];
  if (p.checkin > 0) rows.push(row('출석', `${n(p.checkin)}일`));
  if (p.titles > 0) rows.push(row('모은 칭호', `${n(p.titles)}개`));
  if (p.avatars > 0) rows.push(row('아바타', `${n(p.avatars)}개`));
  if (p.friends > 0) rows.push(row('친구', `${n(p.friends)}명`));
  if (p.mails > 0) rows.push(row('받은 우편', `${n(p.mails)}통`));
  if (p.events.song > 0) rows.push(row('추석 송편', `${n(p.events.song)}개`));
  if (p.events.candy > 0) rows.push(row('할로윈 사탕', `${n(p.events.candy)}개`));
  if (p.events.orn > 0) rows.push(row('크리스마스 오너먼트', `${n(p.events.orn)}개`));
  if (rows.length >= 2) {
    S('그 밖의 기록', `${sc('그 밖의 기록')}
${t3('나머지도 모아 봤어요')}
<div class="mt-3">${rows.join('')}</div>`, G);
  }

  // 마지막
  S('마지막', `<div class="flex flex-col items-center text-center">
${sc('인생강화 2026')}
${t3(`여기까지<br>${nick}님의 넉 달이었어요`, 'text-[28px]')}
${p3(['8월 24일부터 같이 해 줘서 고마워요. 내년에도 대장간은 열려 있어요.'])}
<div class="st mt-6 flex w-full flex-col gap-2">
<button data-restart class="rounded-xl border border-white/15 bg-white/[0.06] py-3 text-[14px] font-bold">처음부터 다시 보기</button>
<button data-close class="rounded-xl bg-amber-400 py-3 text-[14px] font-extrabold text-zinc-950">닫기</button></div></div>`, GLOW, true);

  return out;
}
