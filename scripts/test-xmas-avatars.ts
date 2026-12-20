// 크리스마스 최종 후보로 시험 아바타 만들기(2026-12-21) — 실서버와 같은 생성 경로(createCharacterV3: Claude 비전 합성 +
// Pixellab create-character-v3)를 **key3**로 돌려, 후보 장비를 입힌 아바타가 어떻게 나오는지 채택 전에 본다. 유저·DB 무관.
// 실행: bun --conditions react-server scripts/test-xmas-avatars.ts            (누락 조합만 — 재개형, 유료)
//       bun --conditions react-server scripts/test-xmas-avatars.ts --dry      (조합만 출력)
// 출력: scripts/out/xmas-avatars/<n>.png(정면) + <n>.json — scripts/out은 커밋 제외.
//
// 후보는 카탈로그에 없으므로 **이 프로세스 안에서만** 카탈로그·스프라이트 표에 잠시 더한다(test-halloween-avatars와 같은 방식).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { config } from 'dotenv';

import { CATALOG_ITEMS, type CatalogItem } from '../lib/game/equipment/catalog';
import { SPRITE_MANIFEST } from '../lib/game/equipment/sprite-manifest';
import { createCharacterV3 } from '../lib/game/profile/pipeline-v3';
import { pixellabKeyByIdx } from '../lib/game/profile/pixellab-keys';
import { CANDIDATES } from './gen-xmas-cand';

config({ path: '.env.local' });
config({ path: '.env', override: false });

const KEY_IDX = 3;
const OUT = join(process.cwd(), 'scripts', 'out', 'xmas-avatars');
const CONCURRENCY = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 생성된 그림을 보고 쓴 착용 묘사(영문) — compose가 이미지와 함께 읽는다. */
export const WORN: Record<string, string> = {
  xm13_santaA_wpn1:
    'a long candy cane staff with glossy twisted red-and-white stripes and a hooked top, a red satin bow with a small gold bell and a green holly sprig with red berries tied just below the hook, thin gold rings on the shaft and a gold pointed end cap',
  xm10_santaA_wpn1:
    "a big plump red cloth Santa gift sack held by its gathered neck, cinched with a white rope tied in a bow, a small green-and-gold wrapped present peeking out of the top",
  xm8_santaA_armf:
    "a women's Santa costume: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops",
  xm8_santaA_acc:
    'a classic red Santa hat worn on the head with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side',
  xm8_snowA_wpn:
    'a crooked brown tree-branch staff with little twigs at the top dusted with snow, a red-and-green striped knit scarf tied around the upper shaft and a tiny red mitten hanging from a twig',
  xm11_snowA_arm3:
    'a snowman costume: a white fluffy full-body suit with a soft lumpy packed-snow texture and rounded padded shapes, three big round black coal buttons down the front, white mitten hands and stubby round snowball feet',
  xm9_snowA_acc3:
    'a chunky green-and-white checkered knit scarf wrapped around the neck with fringed ends hanging down the front, a small snowman face patch stitched near one end',
  xm8_snowA_acc:
    'a white cable-knit beanie worn on the head with a cute snowman face knitted on the front (coal-dot eyes, an orange carrot nose and rosy cheeks), a red-and-green striped knit brim and a big red, white and green pompom on top',
  xm7_nut1_wpn:
    'a slender curved silver cavalry saber with a gleaming blade, an ornate gold basket hilt guard and a red grip, a red tassel hanging from the pommel',
  xm7_nut1_arm:
    'a nutcracker soldier uniform: a red military tunic with gold braided frogging across the chest, gold fringed epaulettes and a high collar, a white belt with a gold buckle, white gloves, white trousers and tall black boots',
  xm7_nut1_acc:
    'a tall black nutcracker shako hat worn on the head with gold rope trim and a gold chain band, a red band at the base, a gold sunburst badge with a red gem on the front and a white feather plume on top',
};

type Combo = { gender: 'male' | 'female'; weapon: string; armor: string; accessory: string; note: string };
const CANDY = 'xm13_santaA_wpn1', SACK = 'xm10_santaA_wpn1', SANTA_F = 'xm8_santaA_armf', SANTA_HAT = 'xm8_santaA_acc';
const BRANCH = 'xm8_snowA_wpn', SNOW_SUIT = 'xm11_snowA_arm3', SCARF = 'xm9_snowA_acc3', KNIT = 'xm8_snowA_acc';
const NUT_W = 'xm7_nut1_wpn', NUT_A = 'xm7_nut1_arm', NUT_C = 'xm7_nut1_acc';
const KW = 'kingdom_ribbon_rapier', KA = 'kingdom_azure_outfit', KC = 'kingdom_regalia_crown';
const both = (c: Omit<Combo, 'gender'>, times = 1): Combo[] =>
  Array.from({ length: times }, () => [{ gender: 'male' as const, ...c }, { gender: 'female' as const, ...c }]).flat();
export const COMBOS: Combo[] = [
  // 산타 세트 완성형 — 무기 두 안 × 남녀(지팡이는 2회, 편차 확인)
  ...both({ weapon: CANDY, armor: SANTA_F, accessory: SANTA_HAT, note: '산타 세트: 막대사탕 지팡이' }, 2),
  ...both({ weapon: SACK, armor: SANTA_F, accessory: SANTA_HAT, note: '산타 세트: 심플 보따리' }, 2),
  // 눈사람 세트 완성형 — 장신구 두 안 × 남녀 2회
  ...both({ weapon: BRANCH, armor: SNOW_SUIT, accessory: SCARF, note: '눈사람 세트: 목도리' }, 2),
  ...both({ weapon: BRANCH, armor: SNOW_SUIT, accessory: KNIT, note: '눈사람 세트: 니트 모자' }, 2),
  // 호두까기 병정 세트 완성형 × 남녀 2회
  ...both({ weapon: NUT_W, armor: NUT_A, accessory: NUT_C, note: '호두까기 병정 세트' }, 2),
  // 크리스마스 한 부위 + 기존 장비
  ...both({ weapon: CANDY, armor: KA, accessory: KC, note: '막대사탕 지팡이 + 기존 기사복·왕관' }),
  ...both({ weapon: KW, armor: SNOW_SUIT, accessory: KC, note: '기존 검 + 눈사람 코스튬 + 기존 왕관' }),
  ...both({ weapon: KW, armor: KA, accessory: SANTA_HAT, note: '기존 검·기사복 + 산타 모자' }),
  ...both({ weapon: KW, armor: KA, accessory: KNIT, note: '기존 검·기사복 + 눈사람 니트 모자' }),
  // 세트 섞기
  ...both({ weapon: CANDY, armor: SNOW_SUIT, accessory: SANTA_HAT, note: '섞기: 지팡이 + 눈사람 코스튬 + 산타 모자' }),
  ...both({ weapon: NUT_W, armor: SANTA_F, accessory: SCARF, note: '섞기: 병정 군도 + 산타 옷 + 목도리' }),
  ...both({ weapon: SACK, armor: NUT_A, accessory: KNIT, note: '섞기: 보따리 + 병정 제복 + 니트 모자' }),
];

/** 쓰이는 후보만 이 프로세스의 카탈로그·스프라이트 표에 더한다(파일·DB 변경 없음). */
function injectCandidates(): void {
  const used = new Set(COMBOS.flatMap((c) => [c.weapon, c.armor, c.accessory]));
  for (const c of CANDIDATES) {
    if (!used.has(c.key) || CATALOG_ITEMS.some((x) => x.key === c.key)) continue;
    if (!WORN[c.key]) throw new Error(`착용 묘사(WORN) 없음: ${c.key}`);
    (CATALOG_ITEMS as CatalogItem[]).push({ key: c.key, slot: c.slot, nameKo: c.nameKo, region: '일반', lore: '', art: c.art, wornDesc: WORN[c.key] } as CatalogItem);
    SPRITE_MANIFEST[c.key] = `/sprites/xmas-cand/${c.key}.png`;
  }
  for (const k of used) if (!CATALOG_ITEMS.some((x) => x.key === k)) throw new Error(`후보 없음: ${k}`);
}

async function waitSouth(characterId: string, key: string): Promise<string | null> {
  for (let i = 0; i < 160; i++) {
    await sleep(6000);
    let r: Response;
    try {
      r = await fetch(`https://api.pixellab.ai/v2/characters/${characterId}`, { headers: { authorization: `Bearer ${key}` } });
    } catch {
      continue;
    }
    if (!r.ok) continue;
    const j = (await r.json()) as { rotation_urls?: Record<string, string | null> };
    const south = j.rotation_urls?.south;
    if (typeof south === 'string' && south) return south;
  }
  return null;
}

async function one(n: number, c: Combo, key: string): Promise<boolean> {
  const png = join(OUT, `${n}.png`);
  const meta = join(OUT, `${n}.json`);
  if (existsSync(png)) return true;
  let id: string | null = existsSync(meta) ? (JSON.parse(readFileSync(meta, 'utf8')) as { characterId: string }).characterId : null;
  for (let attempt = 0; !id && attempt < 4; attempt++) {
    try {
      const r = await createCharacterV3({ gender: c.gender, weaponKey: c.weapon, armorKey: c.armor, accessoryKey: c.accessory, keyIdx: KEY_IDX });
      writeFileSync(meta, JSON.stringify({ ...c, characterId: r.characterId, appearance: r.appearance, description: r.description }, null, 2));
      id = r.characterId;
      console.log(`  발주 ${n} ${c.gender} → ${r.characterId}`);
    } catch (e) {
      const msg = (e as Error).message;
      console.error(`  발주 ${n} 실패(${attempt + 1}): ${msg.slice(0, 160)}`);
      if (!msg.includes('429')) return false;
      await sleep(15000 * (attempt + 1));
    }
  }
  if (!id) return false;
  const url = await waitSouth(id, key);
  if (!url) {
    console.error(`  ${n} 대기 시간 초과(${id})`);
    return false;
  }
  writeFileSync(png, Buffer.from(await (await fetch(url)).arrayBuffer()));
  console.log(`  ✓ ${n} 완성`);
  return true;
}

async function main(): Promise<void> {
  if (process.argv.includes('--dry')) {
    COMBOS.forEach((c, i) => console.log(`${String(i + 1).padStart(2)}. ${c.gender === 'male' ? '남' : '여'} ${c.weapon} · ${c.armor} · ${c.accessory} — ${c.note}`));
    return;
  }
  injectCandidates();
  mkdirSync(OUT, { recursive: true });
  const key = pixellabKeyByIdx(KEY_IDX);
  let next = 0;
  let ok = 0;
  const worker = async () => {
    while (next < COMBOS.length) {
      const i = next++;
      if (await one(i + 1, COMBOS[i]!, key)) ok += 1;
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\n완료 — 완성 ${ok} / ${COMBOS.length}`);
  if (ok < COMBOS.length) process.exitCode = 1;
}

if (process.argv[1]?.endsWith('test-xmas-avatars.ts')) void main();
