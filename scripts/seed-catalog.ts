// 카탈로그 시드 — CATALOG_ITEMS → catalog_items.
// 실행: bun run scripts/seed-catalog.ts
// 멱등 — code(unique) 기반 upsert. code = catalog.key, name = nameKo, slot.
// 등급/성능/스프라이트경로 컬럼 없음(GDD §3.1) — 스프라이트는 code로 매핑(sprite-manifest).

import { config } from 'dotenv';
import postgres from 'postgres';
import { and, eq, notInArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';

import * as schema from '../lib/db/schema';
import { CATALOG_ITEMS } from '../lib/game/equipment/catalog';
import { CHUSEOK_ITEM_KEYS } from '../lib/game/equipment/catalog-v6';
import { HALLOWEEN_ITEM_KEYS } from '../lib/game/equipment/catalog-v7';
import { CHRISTMAS_ITEM_KEYS } from '../lib/game/equipment/catalog-v8';

config({ path: '.env.local' });
config({ path: '.env', override: false });

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL 또는 DIRECT_URL 필요 — .env.local 확인');
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
const db = drizzle(client, { schema });

async function main() {
  console.log(`[catalog] upsert ${CATALOG_ITEMS.length}개`);
  let n = 0;
  // 한가위 6종(2026-09)은 **꺼진 채로** 넣는다 — 확률 공시 24시간 뒤(9/24 00:00 KST)에 크론(lib/game/chuseok/open.ts)이
  // 켠다. 기존 행의 active는 어느 쪽이든 건드리지 않는다(운영 관리).
  // 할로윈 6종(2026-10)도 같은 방식 — 10/28 12:00 KST에 lib/game/halloween/open.ts가 켠다.
  // 크리스마스 6종(2026-12)도 같은 방식 — 12/22 12:00 KST에 lib/game/christmas/open.ts가 켠다.
  const inactiveAtSeed = new Set([...CHUSEOK_ITEM_KEYS, ...HALLOWEEN_ITEM_KEYS, ...CHRISTMAS_ITEM_KEYS]);
  for (const c of CATALOG_ITEMS) {
    await db
      .insert(schema.catalogItems)
      .values({ code: c.key, name: c.nameKo, slot: c.slot, active: !inactiveAtSeed.has(c.key) })
      .onConflictDoUpdate({
        target: schema.catalogItems.code,
        // 로어/이름이 바뀌어도 code는 불변 — name·slot만 동기화. active는 운영이 관리하므로 건드리지 않음.
        set: { name: c.nameKo, slot: c.slot },
      });
    n++;
  }
  // 안전핀 — 카탈로그에 없는 code가 DB에 남아 있으면 비활성화해 드랍에서 뺀다
  // (lib/game/catalog.ts는 active=true만 뽑는다). 정상 상태에선 0건.
  const codes = CATALOG_ITEMS.map((c) => c.key);
  const retired = await db
    .update(schema.catalogItems)
    .set({ active: false })
    .where(and(eq(schema.catalogItems.active, true), notInArray(schema.catalogItems.code, codes)))
    .returning({ code: schema.catalogItems.code });
  if (retired.length) console.log(`[catalog] 비활성 전환 ${retired.length}개:`, retired.map((r) => r.code).join(', '));

  const bySlot = CATALOG_ITEMS.reduce<Record<string, number>>((a, c) => {
    a[c.slot] = (a[c.slot] ?? 0) + 1;
    return a;
  }, {});
  console.log(`[catalog] 완료 ${n}개`, bySlot);
  await client.end();
}

main().catch(async (e) => {
  console.error(e);
  await client.end();
  process.exit(1);
});
