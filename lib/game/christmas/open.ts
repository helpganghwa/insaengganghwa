import 'server-only';

import { revalidateTag } from 'next/cache';
import { sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { CHRISTMAS_ITEM_KEYS } from '@/lib/game/equipment/catalog-v8';
import { buildProbabilityPayloadCore } from '@/lib/game/probability-payload';

import { CHRISTMAS_START_ISO, CHRISTMAS_START_MS } from './config';

/**
 * 크리스마스 6종 자동 개방(추석 2026-09-22 결정과 같은 방식).
 *
 * seed-catalog가 active=false로 넣어 둔 6종을 시작 시각(CHRISTMAS_START_ISO, 12/22 12:00 KST)이 지나면 켠다.
 * 켜는 순서 = 게임산업법 §33 절차(docs/CHRISTMAS.md): 확률 변경 공지는 운영자가 시작 24시간 전에 내고, 여기서
 *  ① catalog_items.active=true → ② 'catalog' 캐시 무효화(확률 공시·보급 풀이 같은 순간 바뀐다) →
 *  ③ probability_snapshots에 공시 전문 기록(활성 수 반영 뒤). 멱등 — 켤 것이 없으면 아무것도 안 한다.
 * 예약 발행 크론(5분 주기)이 매번 부르므로 플래그는 12:02~12:07에 켜진다. **노출·추첨은 플래그가 아니라 서버 시각**
 * (getActiveCatalog·supply/open.ts의 christmasItemsOpen/now() 게이트)으로 정각에 열리므로(2026-09-23), 여기서는 DB 플래그와
 * 공시 스냅샷(effective_at = 시작 정각)을 기록하는 뒷정리만 한다.
 */
export async function openChristmasCatalogIfDue(now = Date.now()): Promise<{ opened: number; snapshotId: string | null }> {
  if (now < CHRISTMAS_START_MS) return { opened: 0, snapshotId: null };
  const codes = [...CHRISTMAS_ITEM_KEYS];
  // 플래그와 공시 스냅샷은 한 트랜잭션 — 따로 두면 스냅샷 insert가 실패했을 때 다음 틱엔 켤 행이 없어 §33 기록이
  // 영영 빠진다(2026-09-23 감사 L1).
  const out = await db.transaction(async (tx) => {
    const rows = (await tx.execute(sql`
      update catalog_items set active = true
       where active = false and code = any(array[${sql.join(codes.map((c) => sql`${c}`), sql`, `)}]::text[])
      returning code
    `)) as unknown as { code: string }[];
    if (rows.length === 0) return null;
    // 공시 스냅샷 — scripts/record-probability-snapshot.ts와 같은 단일 출처(buildProbabilityPayloadCore).
    const slotCounts = (await tx.execute(sql`
      select slot, count(*)::int as n from catalog_items where active = true group by slot order by slot
    `)) as unknown as { slot: string; n: number }[];
    const payload = { ...buildProbabilityPayloadCore(slotCounts), note: `크리스마스 6종 개방(${rows.map((r) => r.code).join(', ')})` };
    const [snap] = (await tx.execute(sql`
      insert into probability_snapshots (effective_at, payload) values (${CHRISTMAS_START_ISO}::timestamptz, ${JSON.stringify(payload)}::jsonb) returning id
    `)) as unknown as { id: string }[];
    return { opened: rows.length, snapshotId: snap?.id ?? null };
  });
  if (!out) return { opened: 0, snapshotId: null };
  revalidateTag('catalog', 'max');
  console.log(`[christmas-open] 개방 ${out.opened}종, 공시 스냅샷 id=${out.snapshotId ?? '?'}`);
  return out;
}
