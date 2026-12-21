/**
 * 왕좌의 계보 — 책의 글 조각(시대·지금의 왕·왕좌마다·먼저 앉았던 사람·맺음)마다 이야기꾼에게 줄 사실표와,
 * 검수 전에 나갈 기본 문장을 만든다. 순수 함수.
 *
 * 사실표에는 '오늘 기준 일수'를 넣지 않는다 — 날마다 바뀌어 매일 새 초안이 생기기 때문이다. 대신 글 안에서
 * {N|왕좌} 표식을 쓰면 화면이 그날의 'N일째'로 바꿔 넣는다({N|all}은 여섯 왕좌를 모두 쥔 날부터).
 */
import { THRONE_LABEL, THRONE_METRICS, type RawReign, type ThroneBook, type ThroneMetric } from './throne-facts';

export const LEFT_NAME = '떠난 대장장이';
const DAY = 86_400_000;
const KST = 9 * 3_600_000;

export type PieceKind = 'era' | 'king' | 'throne' | 'former' | 'ending';
export type PieceText = { title?: string; paras: string[] };
export type Piece = {
  key: string;
  kind: PieceKind;
  /** 이야기꾼에게 줄 사실 — 사람이 읽는 줄 목록(이 순서대로). */
  lines: string[];
  /** 글에 나올 수 있는 이름 — 검사용. */
  names: string[];
  /** 글에 쓸 수 있는 숫자(날짜의 월·일, 기간 일수·시간·분, 개수). */
  numbers: number[];
  /** 쓸 수 있는 {N|…} 표식. */
  markers: string[];
  /** 검수 전 기본 문장. */
  fallback: PieceText;
};

export const md = (d: Date) => {
  const k = new Date(d.getTime() + KST);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
};
const part = (d: Date) => {
  const h = new Date(d.getTime() + KST).getUTCHours();
  return h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '저녁';
};
const mdNums = (d: Date) => {
  const k = new Date(d.getTime() + KST);
  return [k.getUTCMonth() + 1, k.getUTCDate()];
};
/** 짧은 기간 표기 — 1시간 미만 'N분', 하루 미만 'N시간', 그 외 'N일'. */
function dur(ms: number): { text: string; n: number } {
  const m = Math.round(ms / 60_000);
  if (m < 60) return { text: `${m}분`, n: m };
  const h = Math.round(ms / 3_600_000);
  if (h < 24) return { text: `${h}시간`, n: h };
  const d = Math.max(1, Math.round(ms / DAY));
  return { text: d < 2 ? '하루' : `${d}일`, n: d };
}

export function buildPieces(book: ThroneBook, raw: RawReign[], nameOf: (userId: string) => string): Piece[] {
  const pieces: Piece[] = [];
  const now = book.now;
  const king = book.king;
  const kingName = king ? nameOf(king) : null;
  const allHeldSince =
    king && book.current.size === THRONE_METRICS.length && [...book.current.values()].every((r) => r.userId === king)
      ? new Date(Math.max(...[...book.current.values()].map((r) => r.from.getTime())))
      : null;

  const P = (key: string, kind: PieceKind) => {
    const p: Piece = { key, kind, lines: [], names: [], numbers: [], markers: [], fallback: { paras: [] } };
    pieces.push(p);
    return p;
  };
  const addName = (p: Piece, n: string) => {
    if (!p.names.includes(n)) p.names.push(n);
    return n;
  };
  const addDate = (p: Piece, d: Date) => {
    p.numbers.push(...mdNums(d));
    return md(d);
  };
  const addCurrentMarkers = (p: Piece) => {
    for (const [m, r] of book.current) {
      p.markers.push(`{N|${m}}`);
      p.lines.push(`지금 ${THRONE_LABEL[m]}의 주인: ${addName(p, nameOf(r.userId))}, ${addDate(p, r.from)}부터 (글에서 오늘까지의 날수는 {N|${m}}로 적는다)`);
    }
    if (allHeldSince) {
      p.markers.push('{N|all}');
      p.lines.push(`여섯 왕좌를 모두 한 사람이 쥔 날: ${addDate(p, allHeldSince)}부터 (오늘까지의 날수는 {N|all})`);
    }
  };
  /** 하루 미만으로 스쳐 간 재위(계보에서 빠진 것) — 왕좌별 첫 주인과 횟수. */
  const shortOf = (m: ThroneMetric) =>
    raw
      .filter((r) => r.metric === m && r.endedAt && r.endedAt.getTime() - r.startedAt.getTime() < DAY)
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());

  /** 짧은 교체의 사람별 횟수 — '지인 30번, 슷파 25번'. */
  const whoCounts = (p: Piece, list: RawReign[]) => {
    const c = new Map<string, number>();
    for (const r of list) c.set(nameOf(r.userId), (c.get(nameOf(r.userId)) ?? 0) + 1);
    return [...c.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([n, k]) => {
        p.numbers.push(k);
        return `${addName(p, n)} ${k}번`;
      })
      .join(', ');
  };

  // 시대
  book.eras.forEach((era, i) => {
    const p = P(`era:${era.from}`, 'era');
    const from = new Date(`${era.from}T00:00:00+09:00`);
    const to = new Date(`${era.to}T00:00:00+09:00`);
    const leader = era.leader ? addName(p, nameOf(era.leader)) : null;
    p.lines.push(`제${i + 1}시대: ${addDate(p, from)}부터 ${era.ongoing ? '지금까지 (진행 중)' : `${addDate(p, to)}까지`}`);
    p.numbers.push(i + 1);
    p.lines.push(leader ? `이 시대에 가장 많은 왕좌를 쥔 사람: ${leader}` : '이 시대에는 한 사람이 가장 많은 왕좌를 쥐지 못했다');
    if (i === 0) p.lines.push(`${addDate(p, from)}가 기록의 첫날이다. 그 앞의 일은 기록에 없다.`);
    const ev: { t: number; text: string }[] = [];
    for (const [m, list] of book.byMetric)
      for (const r of list) {
        const t = r.from.getTime();
        if (t < from.getTime() || t >= to.getTime() + DAY) continue;
        ev.push({ t, text: `${addDate(p, r.from)} ${part(r.from)}, ${addName(p, nameOf(r.userId))}이(가) ${THRONE_LABEL[m]}의 왕좌에 앉음` + (r.to ? ` (${dur(r.to.getTime() - t).text} 동안)` : ' (지금까지)') });
        if (r.to) p.numbers.push(dur(r.to.getTime() - t).n);
      }
    for (const m of THRONE_METRICS) {
      const s = shortOf(m).filter((r) => r.startedAt.getTime() >= from.getTime() && r.startedAt.getTime() < to.getTime() + DAY);
      if (s.length === 0) continue;
      const first = s[0]!;
      const d = dur(first.endedAt!.getTime() - first.startedAt.getTime());
      p.numbers.push(d.n, s.length);
      ev.push({ t: first.startedAt.getTime(), text: `${addDate(p, first.startedAt)} ${part(first.startedAt)}, ${addName(p, nameOf(first.userId))}이(가) ${THRONE_LABEL[m]}의 왕좌에 잠깐 앉음(${d.text})` + (s.length > 1 ? `. 이 시대에 ${THRONE_LABEL[m]}의 왕좌는 하루를 넘기지 못한 주인이 모두 ${s.length}번 바뀜(${whoCounts(p, s)})` : '') });
    }
    ev.sort((a, b) => a.t - b.t);
    if (ev.length) p.lines.push('연표(시간순):', ...ev.map((e) => `· ${e.text}`));
    if (era.ongoing) addCurrentMarkers(p);
    p.fallback = { title: leader ? `${leader}의 시대` : '다툼의 시대', paras: [`${md(from)}부터 ${era.ongoing ? '지금까지' : `${md(to)}까지`}의 기록이다.${leader ? ` 이 시기 가장 많은 왕좌는 ${leader}의 것이었다.` : ''}`] };
  });

  // 지금의 왕
  if (king && kingName) {
    const p = P('king', 'king');
    addName(p, kingName);
    p.lines.push(`지금 가장 많은 왕좌를 쥔 사람: ${kingName} (${[...book.current.values()].filter((r) => r.userId === king).length}개)`);
    const mine = [...book.byMetric.entries()].flatMap(([m, l]) => l.filter((r) => r.userId === king).map((r) => ({ m, r })));
    mine.sort((a, b) => a.r.from.getTime() - b.r.from.getTime());
    const firstRaw = raw.filter((r) => r.userId === king).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())[0];
    if (firstRaw) p.lines.push(`${kingName}의 이름이 처음 왕좌에 오른 날: ${addDate(p, firstRaw.startedAt)} (${THRONE_LABEL[firstRaw.metric as ThroneMetric] ?? firstRaw.metric})`);
    p.lines.push('지금의 왕이 지나온 재위(시간순):', ...mine.map(({ m, r }) => {
      if (r.to) p.numbers.push(dur(r.to.getTime() - r.from.getTime()).n);
      return `· ${addDate(p, r.from)} ${part(r.from)} ${THRONE_LABEL[m]}` + (r.to ? `, ${addDate(p, r.to)}에 내줌 (${dur(r.to.getTime() - r.from.getTime()).text})` : ', 지금까지');
    }));
    addCurrentMarkers(p);
    p.fallback = { paras: [`지금 대륙에서 가장 많은 왕좌를 쥔 사람은 ${kingName}이다.`] };
  }

  // 왕좌마다
  for (const m of THRONE_METRICS) {
    const list = book.byMetric.get(m);
    if (!list) continue;
    const p = P(`throne:${m}`, 'throne');
    p.lines.push(`왕좌: ${THRONE_LABEL[m]}`);
    const s = shortOf(m);
    if (s[0] && s[0].startedAt.getTime() <= list[0]!.from.getTime()) {
      const d = dur(s[0].endedAt!.getTime() - s[0].startedAt.getTime());
      p.numbers.push(d.n);
      p.lines.push(`처음 이름을 올린 사람: ${addName(p, nameOf(s[0].userId))}, ${addDate(p, s[0].startedAt)} ${part(s[0].startedAt)} (${d.text}만 머묾)`);
    }
    if (s.length > 0) {
      p.numbers.push(s.length);
      p.lines.push(`하루를 넘기지 못한 짧은 주인 교체: 모두 ${s.length}번 (${whoCounts(p, s)}) — 누가 누구에게서 가져갔는지는 기록에 없다`);
    }
    p.lines.push('하루 이상 지킨 주인(시간순):', ...list.map((r) => {
      const d = dur((r.to ?? now).getTime() - r.from.getTime());
      if (r.to) p.numbers.push(d.n);
      return `· ${addName(p, nameOf(r.userId))}, ${addDate(p, r.from)} ${part(r.from)}부터 ` + (r.to ? `${addDate(p, r.to)}까지 (${d.text})` : `지금까지 (날수는 {N|${m}})`);
    }));
    const cur = book.current.get(m);
    if (cur) p.markers.push(`{N|${m}}`);
    p.fallback = { paras: [cur ? `${md(cur.from)}부터 ${THRONE_LABEL[m]}의 왕좌는 ${nameOf(cur.userId)}의 것이다.` : `${THRONE_LABEL[m]}의 기록이다.`] };
  }

  // 먼저 왕좌에 앉았던 사람(하루 이상 지킨 적이 있는 사람만, 많아도 셋)
  for (const f of book.formerHolders.slice(0, 3)) {
    const p = P(`former:${f.userId}`, 'former');
    const nm = addName(p, nameOf(f.userId));
    const total = dur(f.days * DAY);
    p.numbers.push(total.n);
    p.lines.push(`인물: ${nm}`, `왕좌에 앉아 있던 날을 모두 합치면: ${total.text}`);
    const mine = [...book.byMetric.entries()].flatMap(([m, l]) => l.filter((r) => r.userId === f.userId).map((r) => ({ m, r })));
    mine.sort((a, b) => a.r.from.getTime() - b.r.from.getTime());
    p.lines.push('재위(시작 순서):', ...mine.map(({ m, r }) => {
      const d = dur((r.to ?? now).getTime() - r.from.getTime());
      if (!r.to) return `· ${THRONE_LABEL[m]}, ${addDate(p, r.from)} ${part(r.from)}부터 지금까지`;
      p.numbers.push(d.n);
      const next = book.byMetric.get(m)!.find((x) => x.from.getTime() >= r.to!.getTime());
      return `· ${THRONE_LABEL[m]}, ${addDate(p, r.from)} ${part(r.from)}부터 ${addDate(p, r.to)}까지 (${d.text})` + (next ? `, 그 뒤 ${addName(p, nameOf(next.userId))}의 것이 됨` : '');
    }));
    p.lines.push('날짜를 쓸 때는 이 목록의 시작 순서를 지킨다(끝난 날을 먼저 쓰지 않는다).');
    p.fallback = { paras: [`${nm}이 왕좌에 앉아 있던 날을 모두 합치면 ${total.text}이다.`] };
  }

  // 맺으며
  {
    const p = P('ending', 'ending');
    const first = raw.length ? new Date(Math.min(...raw.map((r) => r.startedAt.getTime()))) : now;
    const people = new Set(raw.filter((r) => (THRONE_METRICS as readonly string[]).includes(r.metric)).map((r) => r.userId));
    const shortest = raw
      .filter((r) => r.endedAt && (THRONE_METRICS as readonly string[]).includes(r.metric))
      .map((r) => r.endedAt!.getTime() - r.startedAt.getTime())
      .sort((a, b) => a - b)[0];
    p.numbers.push(people.size);
    p.lines.push(`기록의 첫날: ${addDate(p, first)}. 그 앞의 일은 어디에도 기록되어 있지 않다.`, `지금까지 왕좌에 이름을 올린 사람: ${people.size}명`);
    if (shortest !== undefined) {
      const d = dur(shortest);
      p.numbers.push(d.n);
      p.lines.push(`가장 짧게 머문 주인: ${d.text}`);
    }
    addCurrentMarkers(p);
    p.fallback = { paras: [`${md(first)} 이전의 일은 어디에도 기록되어 있지 않다.`, '이 책은 여기서 멈춘다. 다음 쪽은 누군가 왕좌를 빼앗는 날 쓰일 것이다.'] };
  }
  return pieces;
}
