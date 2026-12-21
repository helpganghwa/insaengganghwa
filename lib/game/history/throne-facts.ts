/**
 * 역사 위키 '왕좌의 계보'(2026-12-21) — 재위 기록(throne_reigns)에서 책에 들어갈 사실을 계산한다. 순수 함수(DB·시계 없음).
 *
 * 규칙(시안 확정본과 같은 기준):
 *  - 하루가 안 되는 재위는 계보에서 뺀다(지금의 주인은 예외). 빠진 뒤 같은 사람이 이어지면 한 번의 재위로 합친다.
 *  - '지금 N일째'는 합친 재위의 시작부터 센다(기준 시각 now).
 *  - 시대 — 날마다(KST) 가장 많은 왕좌를 쥔 한 사람(동률이면 없음)을 그날의 주인으로 보고, 같은 주인이 이어진 구간을 하나로 묶는다.
 *    7일이 안 되는 구간은 다음 구간(마지막이면 앞 구간)에 붙인다. 주인이 없는 구간은 '다툼'으로 남는다.
 */

export const THRONE_METRICS = ['combat', 'max', 'sum', 'raid', 'melee', 'tower'] as const;
export type ThroneMetric = (typeof THRONE_METRICS)[number];
export const THRONE_LABEL: Record<ThroneMetric, string> = {
  combat: '전투력',
  max: '최고 강화',
  sum: '합산 강화',
  raid: '레이드 처치',
  melee: '대난투',
  tower: '무한의 탑',
};

export type RawReign = { metric: string; userId: string; startedAt: Date; endedAt: Date | null };
export type Reign = { metric: ThroneMetric; userId: string; from: Date; to: Date | null; days: number };

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const MIN_ERA_DAYS = 7;

export function isThroneMetric(m: string): m is ThroneMetric {
  return (THRONE_METRICS as readonly string[]).includes(m);
}

/** 한 왕좌의 재위를 시간순으로 정리 — 하루 미만 제외(지금 주인은 예외) 후 같은 사람 연속 병합. */
export function mergeReigns(raw: RawReign[], now: Date): Reign[] {
  const out: Reign[] = [];
  const sorted = [...raw].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const r of sorted) {
    if (!isThroneMetric(r.metric)) continue;
    const end = r.endedAt ?? now;
    if (r.endedAt && end.getTime() - r.startedAt.getTime() < DAY) continue;
    const last = out[out.length - 1];
    if (last && last.userId === r.userId) {
      last.to = r.endedAt;
      continue;
    }
    if (last && last.to === null) last.to = r.startedAt; // 안전장치 — 열린 줄 뒤에 줄이 오면 닫는다
    out.push({ metric: r.metric, userId: r.userId, from: r.startedAt, to: r.endedAt, days: 0 });
  }
  for (const r of out) r.days = ((r.to ?? now).getTime() - r.from.getTime()) / DAY;
  return out;
}

/** 'N일째'(오늘이 며칠째인지) — 시작 당일이 1일째. */
export function dayCount(from: Date, now: Date): number {
  const d0 = Math.floor((from.getTime() + KST) / DAY);
  const d1 = Math.floor((now.getTime() + KST) / DAY);
  return d1 - d0 + 1;
}

/** 기간 길이 표기 — 2일 미만은 '하루', 그 외 반올림 일수. */
export function spanDays(r: Pick<Reign, 'days'>): number {
  return Math.max(1, Math.round(r.days));
}

export type Era = { leader: string | null; from: string; to: string; ongoing: boolean };

const dayStr = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
const kstDay = (t: number) => dayStr(Math.floor((t + KST) / DAY));

/** 시대 구분 — 위 규칙. 날짜는 KST 'YYYY-MM-DD'. */
export function computeEras(byMetric: Map<ThroneMetric, Reign[]>, now: Date): Era[] {
  const all = [...byMetric.values()].flat();
  if (all.length === 0) return [];
  const startDay = Math.floor((Math.min(...all.map((r) => r.from.getTime())) + KST) / DAY);
  const endDay = Math.floor((now.getTime() + KST) / DAY);
  const runs: { leader: string | null; from: number; to: number }[] = [];
  for (let d = startDay; d <= endDay; d++) {
    // 그날이 끝나는 시각(오늘이면 지금)의 주인들.
    const at = Math.min((d + 1) * DAY - KST - 1, now.getTime());
    const count = new Map<string, number>();
    for (const list of byMetric.values()) {
      const r = list.find((x) => x.from.getTime() <= at && (x.to === null || x.to.getTime() > at));
      if (r) count.set(r.userId, (count.get(r.userId) ?? 0) + 1);
    }
    const top = [...count.entries()].sort((a, b) => b[1] - a[1]);
    const leader = top.length > 0 && (top.length === 1 || top[0]![1] > top[1]![1]) ? top[0]![0] : null;
    const last = runs[runs.length - 1];
    if (last && last.leader === leader) last.to = d;
    else runs.push({ leader, from: d, to: d });
  }
  // 짧은 구간 흡수 — 다음 구간에(마지막이면 앞 구간에).
  for (let i = 0; i < runs.length && runs.length > 1; ) {
    const r = runs[i]!;
    if (r.to - r.from + 1 >= MIN_ERA_DAYS) {
      i++;
      continue;
    }
    if (i + 1 < runs.length) runs[i + 1]!.from = r.from;
    else runs[i - 1]!.to = r.to;
    runs.splice(i, 1);
    // 흡수 뒤 이웃이 같은 주인이면 합친다.
    for (let j = 1; j < runs.length; j++) {
      if (runs[j]!.leader === runs[j - 1]!.leader) {
        runs[j - 1]!.to = runs[j]!.to;
        runs.splice(j, 1);
        j--;
      }
    }
    i = 0;
  }
  return runs.map((r, i) => ({
    leader: r.leader,
    from: dayStr(r.from),
    to: dayStr(r.to),
    ongoing: i === runs.length - 1,
  }));
}

export type ThroneBook = {
  byMetric: Map<ThroneMetric, Reign[]>;
  current: Map<ThroneMetric, Reign>;
  eras: Era[];
  /** 지금 가장 많은 왕좌를 쥔 한 사람(동률이면 null). */
  king: string | null;
  /** 지금 주인이 아니었던 적이 있는 사람들 — 재위 합계 일수 내림차순. */
  formerHolders: { userId: string; days: number; metrics: ThroneMetric[] }[];
  firstDay: string | null;
  now: Date;
};

export function buildThroneBook(raw: RawReign[], now: Date): ThroneBook {
  const byMetric = new Map<ThroneMetric, Reign[]>();
  for (const m of THRONE_METRICS) {
    const list = mergeReigns(
      raw.filter((r) => r.metric === m),
      now,
    );
    if (list.length > 0) byMetric.set(m, list);
  }
  const current = new Map<ThroneMetric, Reign>();
  for (const [m, list] of byMetric) {
    const last = list[list.length - 1]!;
    if (last.to === null) current.set(m, last);
  }
  const held = new Map<string, number>();
  for (const r of current.values()) held.set(r.userId, (held.get(r.userId) ?? 0) + 1);
  const top = [...held.entries()].sort((a, b) => b[1] - a[1]);
  const king = top.length > 0 && (top.length === 1 || top[0]![1] > top[1]![1]) ? top[0]![0] : null;

  const totals = new Map<string, { days: number; metrics: Set<ThroneMetric> }>();
  for (const [m, list] of byMetric)
    for (const r of list) {
      if (r.userId === king) continue;
      const t = totals.get(r.userId) ?? { days: 0, metrics: new Set<ThroneMetric>() };
      t.days += r.days;
      t.metrics.add(m);
      totals.set(r.userId, t);
    }
  const formerHolders = [...totals.entries()]
    .map(([userId, t]) => ({ userId, days: t.days, metrics: THRONE_METRICS.filter((m) => t.metrics.has(m)) }))
    .sort((a, b) => b.days - a.days);
  const firstAt = raw.length > 0 ? Math.min(...raw.map((r) => r.startedAt.getTime())) : null;
  return {
    byMetric,
    current,
    eras: computeEras(byMetric, now),
    king,
    formerHolders,
    firstDay: firstAt === null ? null : kstDay(firstAt),
    now,
  };
}
