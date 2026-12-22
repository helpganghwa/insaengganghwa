import 'server-only';

import { unstable_cache } from 'next/cache';

import { kstDateString } from '@/lib/kst';

import { withHistoryDb } from './db';
import { THRONE_LABEL, THRONE_METRICS, type Reign, type ThroneMetric } from './throne-facts';
import { md, type PieceText } from './throne-pieces';
import { loadThroneData, readThroneTexts, type Holder } from './throne-store';

/**
 * 왕좌의 계보 책 화면 재료(2026-12-22) — 재위 사실 + 운영자가 적용한 글(없으면 집계 문장)을 화면이 바로 그릴 수 있는
 * 직렬화 가능한 모양으로 묶는다. 'N일째'는 날마다 바뀌므로 여기서 세지 않고 시작 시각(ISO)만 넘긴다 — 화면이 요청
 * 시각으로 센다({N|왕좌} 표식도 같은 방식).
 *
 * 읽기는 역사 DB 스코프(스테이징=프로덕션 읽기 전용 history_reader). 하루 한두 번 바뀌는 데이터라 10분 캐시 +
 * 태그 'history-thrones'(어드민 적용·저장 시 즉시 비움). 캐시 키에 KST 날짜를 넣어 자정에 새 항목으로 넘어간다.
 */

export type BookPerson = { name: string; left: boolean; avatar: string | null };
export type BookRow = { label: string; name?: string; from: string; to: string | null; days: number; startIso: string | null };
export type ThroneView = {
  firstDay: string;
  today: string;
  /** {N|metric}·{N|all} 표식과 '지금 N일째'의 기준 시각. */
  markers: Record<string, string>;
  eras: {
    key: string;
    title: string;
    period: string;
    paras: string[];
    holders: { p: BookPerson; label: string }[];
    longest: { label: string; since: string; startIso: string; name: string } | null;
  }[];
  king: { p: BookPerson; count: number; paras: string[]; rows: BookRow[] } | null;
  lineage: { metric: ThroneMetric; label: string; nodes: { p: BookPerson; from: string; to: string | null }[] }[];
  thrones: { metric: ThroneMetric; label: string; current: string | null; paras: string[]; rows: BookRow[] }[];
  formers: { p: BookPerson; metrics: number; paras: string[]; rows: BookRow[] }[];
  ending: string[];
};

const DAY = 86_400_000;
const LEFT: BookPerson = { name: '떠난 대장장이', left: true, avatar: null };

async function build(serverId: number): Promise<ThroneView | null> {
  const now = new Date();
  const { book, pieces, holders } = await loadThroneData(serverId, now);
  if (book.byMetric.size === 0) return null;
  const stored = await readThroneTexts(serverId);
  const person = (id: string): BookPerson => {
    const h: Holder | undefined = holders.get(id);
    return h ? { name: h.name, left: h.left, avatar: h.left ? null : h.avatarUrl } : LEFT;
  };
  const textOf = (key: string): PieceText => {
    const row = stored.get(key);
    const piece = pieces.find((p) => p.key === key);
    const body = row && !row.retired ? (row.body as PieceText | null) : null;
    return body?.paras?.length ? body : (piece?.fallback ?? { paras: [] });
  };
  const row = (label: string, r: Reign, name?: string): BookRow => ({
    label,
    name,
    from: md(r.from),
    to: r.to ? md(r.to) : null,
    days: Math.max(1, Math.round(r.days)),
    startIso: r.to ? null : r.from.toISOString(),
  });

  const markers: Record<string, string> = {};
  for (const [m, r] of book.current) markers[m] = r.from.toISOString();
  const king = book.king;
  if (king && book.current.size === THRONE_METRICS.length && [...book.current.values()].every((r) => r.userId === king))
    markers.all = new Date(Math.max(...[...book.current.values()].map((r) => r.from.getTime()))).toISOString();

  const eras = book.eras.map((era) => {
    const t0 = new Date(`${era.from}T00:00:00+09:00`).getTime();
    const t1 = era.ongoing ? now.getTime() : new Date(`${era.to}T00:00:00+09:00`).getTime() + DAY;
    // 왕좌마다 이 시대에 가장 오래 앉아 있던 사람 → 사람별로 묶는다.
    const byPerson = new Map<string, ThroneMetric[]>();
    for (const [m, list] of book.byMetric) {
      let best: { id: string; ms: number } | null = null;
      for (const r of list) {
        const ms = Math.min(t1, (r.to ?? now).getTime()) - Math.max(t0, r.from.getTime());
        if (ms > 0 && (!best || ms > best.ms)) best = { id: r.userId, ms };
      }
      if (best) byPerson.set(best.id, [...(byPerson.get(best.id) ?? []), m]);
    }
    const holdersList = [...byPerson.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3)
      .map(([id, ms]) => ({
        p: person(id),
        label: ms.length === THRONE_METRICS.length ? '여섯 왕좌 모두' : ms.map((m) => THRONE_LABEL[m]).join(' · '),
      }));
    const longestCur = era.ongoing ? [...book.current.values()].sort((a, b) => a.from.getTime() - b.from.getTime())[0] : undefined;
    const t = textOf(`era:${era.from}`);
    return {
      key: era.from,
      title: t.title ?? (era.leader ? `${person(era.leader).name}의 시대` : '다툼의 시대'),
      period: `${md(new Date(t0))} ~ ${era.ongoing ? '지금' : md(new Date(t1 - DAY))}`,
      paras: t.paras,
      holders: holdersList,
      longest: longestCur
        ? { label: THRONE_LABEL[longestCur.metric], since: md(longestCur.from), startIso: longestCur.from.toISOString(), name: person(longestCur.userId).name }
        : null,
    };
  });

  const kingView = king
    ? {
        p: person(king),
        count: [...book.current.values()].filter((r) => r.userId === king).length,
        paras: textOf('king').paras,
        rows: THRONE_METRICS.flatMap((m) => {
          const r = book.current.get(m);
          return r && r.userId === king ? [row(THRONE_LABEL[m], r)] : [];
        }).sort((a, b) => (a.startIso ?? '').localeCompare(b.startIso ?? '')),
      }
    : null;

  const lineage = THRONE_METRICS.filter((m) => book.byMetric.has(m)).map((m) => ({
    metric: m,
    label: THRONE_LABEL[m],
    nodes: book.byMetric.get(m)!.map((r) => ({ p: person(r.userId), from: md(r.from), to: r.to ? md(r.to) : null })),
  }));

  const thrones = THRONE_METRICS.filter((m) => book.byMetric.has(m)).map((m) => {
    const cur = book.current.get(m);
    return {
      metric: m,
      label: THRONE_LABEL[m],
      current: cur ? person(cur.userId).name : null,
      paras: textOf(`throne:${m}`).paras,
      rows: book.byMetric.get(m)!.map((r, i) => row(`${i + 1}대`, r, person(r.userId).name)),
    };
  });

  const formers = book.formerHolders.slice(0, 3).map((f) => ({
    p: person(f.userId),
    metrics: f.metrics.length,
    paras: textOf(`former:${f.userId}`).paras,
    rows: [...book.byMetric.entries()]
      .flatMap(([m, l]) => l.filter((r) => r.userId === f.userId).map((r) => ({ m, r })))
      .sort((a, b) => a.r.from.getTime() - b.r.from.getTime())
      .map(({ m, r }) => row(THRONE_LABEL[m], r)),
  }));

  return {
    firstDay: book.firstDay ? md(new Date(`${book.firstDay}T00:00:00+09:00`)) : md(now),
    today: md(now),
    markers,
    eras,
    king: kingView,
    lineage,
    thrones,
    formers,
    ending: textOf('ending').paras,
  };
}

const cached = unstable_cache(async (serverId: number, _today: string) => build(serverId), ['history-thrones-v1'], {
  revalidate: 600,
  tags: ['history-thrones'],
});

export function loadThroneView(serverId: number): Promise<ThroneView | null> {
  if (process.env.HISTORY_NO_CACHE === '1') return withHistoryDb(() => build(serverId));
  return withHistoryDb(() => cached(serverId, kstDateString()));
}
