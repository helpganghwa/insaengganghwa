import type { CatalogItem } from './catalog';

/**
 * 8차 편성(2026-12) — 크리스마스 6종(docs/CHRISTMAS.md). 슬롯당 2종을 더해 44 → 46.
 *
 * ⚠ 뼈대(2026-12-15): 세트 컨셉·그림은 아직 미정이라 이름은 '(임시)', 그림은 할로윈 6종을 임시로 복사해 두었다.
 *   세트가 확정되면 code(christmas_s1_* · christmas_s2_*)를 확정 code로 바꾸고, 이름·로어·art·wornDesc·그림을 교체한다
 *   (lib/game/christmas/config.ts CHRISTMAS_CONTEST_ITEMS의 code도 함께).
 * 지역은 '일반'(파견 시너지·필터·위키 문구를 건드리지 않는다). 등급·성능 없음(GDD §3.1).
 *
 * DB 행은 seed-catalog가 active=false로 넣고, 시작 시각에 예약 발행 크론(lib/game/christmas/open.ts)이 켠다 —
 *   확률 공시(§33)는 그 24시간 전에 나간다. 노출·추첨은 서버 시각 게이트(christmasItemsOpen).
 */
const TEMP = { region: '일반', tone: '위트', lore: '(임시) 크리스마스 장비 — 세트 확정 뒤 로어를 쓴다.' } as const;

export const CATALOG_V8: CatalogItem[] = [
  { key: 'christmas_s1_weapon', slot: 'weapon', nameKo: '(임시) 세트1 무기', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
  { key: 'christmas_s1_armor', slot: 'armor', nameKo: '(임시) 세트1 방어구', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
  { key: 'christmas_s1_acc', slot: 'accessory', nameKo: '(임시) 세트1 장신구', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
  { key: 'christmas_s2_weapon', slot: 'weapon', nameKo: '(임시) 세트2 무기', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
  { key: 'christmas_s2_armor', slot: 'armor', nameKo: '(임시) 세트2 방어구', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
  { key: 'christmas_s2_acc', slot: 'accessory', nameKo: '(임시) 세트2 장신구', ...TEMP, art: 'placeholder', wornDesc: 'placeholder' },
];

/** 크리스마스 6종의 code — seed-catalog는 이 code를 active=false로 넣고, 개방은 lib/game/christmas/open.ts가 한다. */
export const CHRISTMAS_ITEM_KEYS: readonly string[] = CATALOG_V8.map((c) => c.key);
