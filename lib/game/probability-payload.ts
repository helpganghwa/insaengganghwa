// 확률 공시 전문(payload) 빌더 — 스냅샷 기록 스크립트(record-probability-snapshot.ts)와
// 운영 대시보드의 "스냅샷 최신성" 인바리언트가 공유하는 단일 출처.
// 게임산업법 §33: balance.ts/카탈로그가 바뀌면 스냅샷을 다시 기록해야 한다 — 이 코어의
// 지문(fingerprint)이 최신 스냅샷과 다르면 "미기록 변경"으로 감지된다.
import { BOARD_CARDS, BOARD_GIFTS } from './christmas/board-config';
import { CHRISTMAS_CLAIM_END_MS } from './christmas/config';
import {
  baseSuccessRateBp,
  downRateBp,
  MEGA_OF_SUCCESS_BP,
  transcendFodderForStep,
  transcendFodderCumulative,
  transcendBonusBp,
  supplyItemProbability,
  RAID_CRIT_RATE_BP,
  RAID_CRIT_MULT,
  TOWER_HUNT_BOX_BP,
  TOWER_HUNT_DOUBLE_BP,
  TOWER_HUNT_SPREAD,
  towerHuntBox,
  towerHuntRange,
  towerOpenFloors,
} from './balance';

export type SlotCount = { slot: string; n: number };

/** 공시 전문 코어 — note(기록 사유) 제외 전 항목. 값이 하나라도 바뀌면 재기록 대상. */
export function buildProbabilityPayloadCore(slotCounts: SlotCount[], now: number = Date.now()) {
  const enhance = Array.from({ length: 100 }, (_, lv) => ({
    level: lv,
    successBp: baseSuccessRateBp(lv),
    downBp: downRateBp(lv),
  }));
  const transcend = Array.from({ length: 10 }, (_, i) => {
    const t = i + 1;
    return {
      toLevel: t,
      fodder: transcendFodderForStep(t),
      fodderCumulative: transcendFodderCumulative(t),
      bonusBp: transcendBonusBp(t),
    };
  });
  const supply = [...slotCounts]
    .sort((a, b) => a.slot.localeCompare(b.slot))
    .map((s) => ({ slot: s.slot, activeCount: s.n, itemProbability: supplyItemProbability(s.n) }));
  return {
    version: 1,
    enhance: { table: enhance, megaOfSuccessBp: MEGA_OF_SUCCESS_BP },
    transcend,
    supply,
    raid: { critRateBp: RAID_CRIT_RATE_BP, critMult: RAID_CRIT_MULT },
    // 무한의 탑 토벌(10-06 공시 추가) — 이긴 판마다 💎 범위 균등 · 두 배 · 상자.
    // 층마다 💎 범위·상자 수까지 — 공시 페이지가 보여 주는 값이 바뀌면 지문도 바뀌어 '미기록 변경'으로 잡힌다.
    // 층 수는 '지금 열린 층'(11구간 정각부터 110층·12구간 정각부터 120층, 스테이징은 바로) — 11구간 정각 전문은 스냅샷 id 9(2026-10-15), 12구간은 개방 크론이 남긴다(lib/game/tower/open.ts).
    // NODE_ENV는 안 본다 — 로컬에서 프로덕션 DB로 스냅샷 스크립트를 돌려도 프로덕션과 같은 전문이 나오게.
    towerHunt: {
      doubleBp: TOWER_HUNT_DOUBLE_BP,
      boxBp: TOWER_HUNT_BOX_BP,
      spread: TOWER_HUNT_SPREAD,
      floors: Array.from({ length: towerOpenFloors(now, process.env.VERCEL_ENV) }, (_, i) => ({ floor: i + 1, ...towerHuntRange(i + 1), box: towerHuntBox(i + 1) })),
    },
    // 크리스마스 성탄 보드(12-17 공시 추가) — 시작 24시간 전부터 교환 마감(1/3 23:59)까지 공시한다. 마감 뒤 빠지면 지문이 바뀌므로 스냅샷을 새로 남긴다.
    ...(now < CHRISTMAS_CLAIM_END_MS
      ? {
          christmasBoard: {
            dieFaces: 6,
            cards: BOARD_CARDS.map((c) => ({ card: c.card, label: c.label, weight: c.weight })),
            gifts: BOARD_GIFTS.map((g) => ({ kind: g.kind, amount: g.amount })),
          },
        }
      : {}),
  };
}

/**
 * 키 정렬 canonical JSON 지문 — Postgres jsonb는 키 순서를 보존하지 않으므로
 * 왕복한 payload와 새로 만든 객체를 비교하려면 깊은 키 정렬이 필요하다.
 */
export function probabilityFingerprint(v: unknown): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort);
    if (x && typeof x === 'object') {
      return Object.fromEntries(
        Object.entries(x as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, val]) => [k, sort(val)]),
      );
    }
    return x;
  };
  return JSON.stringify(sort(v));
}
