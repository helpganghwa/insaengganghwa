// 크리스마스 아이템 후보(2026-12-15) — Pixellab **객체**(create-1-direction-object) → public/sprites/xmas-cand/<key>.png
// 실행: bun run scripts/gen-xmas-cand.ts --dry            (프롬프트만 출력, 호출 없음)
//       bun run scripts/gen-xmas-cand.ts                  (누락분만 생성 — 재개형, 유료: 실행 전 사용자 확인)
//       bun run scripts/gen-xmas-cand.ts --only=key1,key2 --concurrency=4
//
// 할로윈 후보(gen-halloween-cand.ts)와 같은 방식: 객체 · view=sidescroller · 256px · key3, 객체 id는 obj-map-cand.json.
// 1차(12-15): 세트 후보 아티팩트에서 '괜찮음' 5세트 + 사용자가 미리 채택한 산타클로스 = 6세트 × 3부위 × 1안 = 18장.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { config } from 'dotenv';

import { scriptKeyFor, scriptKeyLabel } from './pixellab-script-key';

config({ path: '.env.local' });
config({ path: '.env', override: false });

const LABEL = scriptKeyLabel('key3'); // GEN_KEY=4 등으로 바꿀 수 있다(12-15 key3 소진 → 순록 2장은 key4)
const PIX = 'https://api.pixellab.ai/v2';
const SIZE = 256;
const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'public', 'sprites', 'xmas-cand');
const MAP_PATH = join(ROOT, 'scripts', 'obj-map-cand.json');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Slot = 'weapon' | 'armor' | 'accessory';
export type XmasCand = {
  key: string;
  nameKo: string;
  set: 'santa' | 'apprentice' | 'ginger' | 'snow' | 'tree' | 'reindeer';
  slot: Slot;
  /** grand = 어른 산타처럼 격식 있는 세트, costume = 귀여운 축제 분장. */
  tone: 'grand' | 'costume';
  concept: string;
  art: string;
  batch: 1;
};

const TAIL_GRAND: Record<Slot, string> = {
  weapon: 'a beautiful clean fantasy anime RPG gacha-game Christmas weapon, luxurious and festive, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a beautiful clean fantasy anime RPG gacha-game Christmas outfit, luxurious and festive, shown as the worn outfit on its own with no head and no neck, a slim full-length figure, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a beautiful clean fantasy anime RPG gacha-game Christmas item, luxurious and festive, a single isolated object on a plain flat empty background, pixel art',
};
const TAIL_COSTUME: Record<Slot, string> = {
  weapon: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume weapon, cute and festive, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume outfit, cute and festive, shown as the worn outfit on its own with no head and no neck, a slim full-length figure, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume item, cute and festive, a single isolated object on a plain flat empty background, pixel art',
};

export const SET_NAME: Record<XmasCand['set'], string> = {
  santa: '산타클로스',
  apprentice: '산타 견습생',
  ginger: '진저브레드 쿠키',
  snow: '눈사람',
  tree: '크리스마스 트리',
  reindeer: '썰매 순록',
};

export const CANDIDATES: XmasCand[] = [
  // ══ 산타클로스(미리 채택) ══
  { key: 'xm_santa_staff', nameKo: '썰매 방울 지팡이', set: 'santa', slot: 'weapon', tone: 'grand', batch: 1,
    concept: '윤나는 짙은 나무 지팡이, 금빛으로 말린 머리에 호랑가시와 금방울 다발, 빨간 벨벳 리본',
    art: "a tall polished dark wood staff topped with a curled golden crook, the crook wrapped in glossy holly leaves and red berries, a cluster of golden sleigh bells hanging from it, a red velvet ribbon bow, clearly a held staff weapon, diagonal" },
  { key: 'xm_santa_coat', nameKo: '산타클로스의 붉은 외투', set: 'santa', slot: 'armor', tone: 'grand', batch: 1,
    concept: '긴 진홍 벨벳 외투, 두툼한 흰 털 테두리, 넓은 검은 가죽 허리띠와 큰 금 버클, 밑단 금실 자수, 검은 장화',
    art: "a long rich crimson velvet coat trimmed with thick white fur at the collar, cuffs, front and hem, a wide black leather belt with a large gold buckle, gold embroidery along the hem, black leather boots" },
  { key: 'xm_santa_hat', nameKo: '흰 방울 산타 모자', set: 'santa', slot: 'accessory', tone: 'grand', batch: 1,
    concept: '진홍 벨벳 산타 모자, 흰 털 테두리, 흰 털방울, 옆에 호랑가시 한 가지',
    art: "a crimson velvet Santa hat with a thick white fur brim, a soft white fur pompom at the drooping tip, a small sprig of holly leaves and red berries on the side" },
  // ══ 산타 견습생 ══
  { key: 'xm_appr_sack', nameKo: '선물 자루 철퇴', set: 'apprentice', slot: 'weapon', tone: 'costume', batch: 1,
    concept: '선물로 불룩한 빨간 자루를 금빛 끈째 휘두름, 위로 리본 상자가 삐죽',
    art: "a bulging red cloth gift sack swung by its golden drawstring rope, wrapped gift boxes with ribbons peeking out of the top, clearly a held sack weapon, diagonal" },
  { key: 'xm_appr_coat', nameKo: '흰 털 단 빨간 코트', set: 'apprentice', slot: 'armor', tone: 'costume', batch: 1,
    concept: '짧은 빨간 벨벳 코트, 흰 털 테두리, 검은 허리띠와 금 버클, 빨간 반바지, 흰 털 장화',
    art: "a cute little Santa costume: a short red velvet coat with white fur trim, a black belt with a gold buckle, red shorts, red-and-white striped stockings and white fur-trimmed red boots" },
  { key: 'xm_appr_list', nameKo: '착한 아이 명단', set: 'apprentice', slot: 'accessory', tone: 'costume', batch: 1,
    concept: '길게 풀려 내려온 양피지 두루마리, 줄줄이 적힌 줄과 금별 도장, 빨간 깃펜',
    art: "a long unrolled parchment scroll curling down, neat rows of small scribbled lines and little gold star stamps, a red quill pen tucked into the roll, no readable text" },
  // ══ 진저브레드 쿠키 ══
  { key: 'xm_ginger_cane', nameKo: '줄무늬 사탕 지팡이', set: 'ginger', slot: 'weapon', tone: 'costume', batch: 1,
    concept: '크게 휜 빨강 흰 나선 줄무늬 사탕 지팡이, 고리 아래 초록 리본',
    art: "a large glossy candy cane held like a spear, bold red and white spiral stripes, a curved hook top with a small green ribbon bow, clearly a held candy cane weapon, diagonal" },
  { key: 'xm_ginger_dress', nameKo: '아이싱 쿠키 드레스', set: 'ginger', slot: 'armor', tone: 'costume', batch: 1,
    concept: '구운 쿠키 빛 갈색 드레스, 흰 아이싱 물결 테두리, 알록달록 젤리 단추',
    art: "a cute gingerbread cookie costume dress: a warm golden-brown dress the color of baked cookie, wavy white icing trim on the collar, sleeves and hem, three round colorful gumdrop buttons down the front, white-and-brown striped stockings and brown shoes" },
  { key: 'xm_ginger_house', nameKo: '과자 집 손가방', set: 'ginger', slot: 'accessory', tone: 'costume', batch: 1,
    concept: '과자 집 모양 작은 손가방, 지붕에 흰 아이싱 눈, 사탕 창문, 사탕 지팡이 손잡이',
    art: "a small handbag shaped like a gingerbread house, cookie walls with white icing snow on the roof, candy windows and a tiny gumdrop door, a candy cane handle" },
  // ══ 눈사람 ══
  { key: 'xm_snow_broom', nameKo: '눈사람의 싸리비', set: 'snow', slot: 'weapon', tone: 'costume', batch: 1,
    concept: '긴 나무 자루 싸리 빗자루, 솔에 눈 뭉치, 자루에 빨간 털실 리본',
    art: "a rustic brushwood broom with a long wooden handle, clumps of white snow stuck in the bristles, a small red knitted ribbon tied on the handle, clearly a held broom weapon, diagonal" },
  { key: 'xm_snow_coat', nameKo: '숯 단추 눈옷', set: 'snow', slot: 'armor', tone: 'costume', batch: 1,
    concept: '둥글고 통통한 흰 패딩 옷, 검은 숯 단추 셋, 빨간 털실 목도리, 나뭇가지 장갑',
    art: "a cute snowman costume: a round puffy white padded coat, three black coal buttons down the front, a red knitted scarf, brown twig-shaped mittens, white puffy trousers and black boots" },
  { key: 'xm_snow_bucket', nameKo: '양동이 모자', set: 'snow', slot: 'accessory', tone: 'costume', batch: 1,
    concept: '찌그러진 양철 양동이 모자, 손잡이에 호랑가시 한 가지',
    art: "a dented old tin bucket worn as a hat, tilted, a sprig of holly leaves and red berries tucked into its handle" },
  // ══ 크리스마스 트리 ══
  { key: 'xm_tree_staff', nameKo: '꼭대기 별 지팡이', set: 'tree', slot: 'weapon', tone: 'costume', batch: 1,
    concept: '상록수 가지 지팡이 끝에 큰 금별, 금 반짝이 줄이 나선으로 감기고 작은 장식볼',
    art: "a slender staff of evergreen pine wood topped with a big shining golden Christmas tree star, a strand of gold tinsel spiralling down the shaft, small red baubles hanging from it, clearly a held staff weapon, diagonal" },
  { key: 'xm_tree_dress', nameKo: '장식볼 트리 드레스', set: 'tree', slot: 'armor', tone: 'costume', batch: 1,
    concept: '전나무 모양 초록 층층 드레스, 빨강 금 장식볼과 반짝이 줄, 밑단에 작은 선물 상자',
    art: "a Christmas tree dress: a green tiered dress shaped like a fir tree, decorated with small red and gold glass baubles and gold tinsel garlands, tiny wrapped gift boxes along the hem" },
  { key: 'xm_tree_wreath', nameKo: '호랑가시 화관', set: 'tree', slot: 'accessory', tone: 'costume', batch: 1,
    concept: '윤나는 호랑가시 잎과 빨간 열매 화관, 앞에 작은 금방울',
    art: "a holly wreath crown woven from glossy dark green holly leaves and clusters of bright red berries, a small golden bell at the front" },
  // ══ 썰매 순록(빨간 코 없음) ══
  { key: 'xm_deer_whip', nameKo: '방울 고삐 채찍', set: 'reindeer', slot: 'weapon', tone: 'costume', batch: 1,
    concept: '빨간 가죽 고삐를 땋은 채찍, 금방울이 줄줄이, 나무 손잡이',
    art: "a braided red leather sleigh-rein whip with a row of small golden sleigh bells along it, a carved wooden handle, clearly a held whip weapon, diagonal" },
  { key: 'xm_deer_cape', nameKo: '순록 털 후드 망토', set: 'reindeer', slot: 'armor', tone: 'costume', batch: 1,
    concept: '갈색 털 후드 케이프(후드에 작은 뿔), 크림색 털 테두리, 가슴에 금방울 썰매 마구',
    art: "a cute reindeer costume: a fluffy brown hooded cape with small antlers on the hood, cream fur trim, a red leather sleigh harness strap with golden bells across the chest, brown shorts and brown boots" },
  { key: 'xm_deer_antlers', nameKo: '나뭇가지 뿔 머리띠', set: 'reindeer', slot: 'accessory', tone: 'costume', batch: 1,
    concept: '작은 갈색 순록 뿔 머리띠, 뿔 밑에 호랑가시와 금방울',
    art: "a headband with small brown reindeer antlers, a sprig of holly and a tiny golden bell at the base of the antlers" },
];

export function promptOf(c: XmasCand): string {
  const tail = (c.tone === 'grand' ? TAIL_GRAND : TAIL_COSTUME)[c.slot];
  return `${c.art}, ${tail}`;
}

function rememberedObject(itemKey: string): string {
  try {
    const m = JSON.parse(readFileSync(MAP_PATH, 'utf8')) as Record<string, { key: string; objectId: string }>;
    return m[itemKey]?.key === LABEL ? (m[itemKey].objectId ?? '') : '';
  } catch {
    return '';
  }
}

function rememberObject(itemKey: string, objectId: string): void {
  let m: Record<string, { key: string; objectId: string }> = {};
  try {
    if (existsSync(MAP_PATH)) m = JSON.parse(readFileSync(MAP_PATH, 'utf8'));
  } catch {
    m = {};
  }
  m[itemKey] = { key: LABEL, objectId };
  writeFileSync(MAP_PATH, JSON.stringify(m, null, 2) + '\n');
}

function pickUrl(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v.startsWith('http') ? v : null;
  if (Array.isArray(v)) {
    for (const x of v) {
      const u = pickUrl(x);
      if (u) return u;
    }
    return null;
  }
  if (typeof v === 'object') {
    for (const x of Object.values(v as Record<string, unknown>)) {
      const u = pickUrl(x);
      if (u) return u;
    }
  }
  return null;
}

async function genOne(c: XmasCand, key: string): Promise<'ok' | 'skip' | 'fail'> {
  const out = join(OUT_DIR, `${c.key}.png`);
  if (existsSync(out)) return 'skip';
  // 생성은 됐는데 내려받다 끊긴 경우 — 기록된 객체 id로 결과만 다시 받는다(추석 11차에서 이중 과금 경험).
  let objectId = rememberedObject(c.key);
  if (objectId) console.log(`  ${c.key} 기록된 객체 재사용(생성 요청 없음)`);
  for (let attempt = 0; attempt < 5 && !objectId; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${PIX}/create-1-direction-object`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ description: promptOf(c), size: SIZE, view: 'sidescroller' }),
      });
    } catch (e) {
      console.error(`  ${c.key} 네트워크 — 재시도: ${(e as Error).message}`);
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (res.status === 429) {
      await sleep(3000 * 2 ** attempt);
      continue;
    }
    if (!res.ok) {
      console.error(`  ${c.key} create HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return 'fail';
    }
    const j = (await res.json()) as { object_id?: string };
    objectId = j.object_id ?? '';
    if (objectId) rememberObject(c.key, objectId);
    break;
  }
  if (!objectId) return 'fail';
  for (let i = 0; i < 100; i++) {
    await sleep(3000);
    let g: Response;
    try {
      g = await fetch(`${PIX}/objects/${objectId}`, { headers: { authorization: `Bearer ${key}` } });
    } catch {
      continue;
    }
    if (!g.ok) continue;
    const gj = (await g.json()) as { status?: string; rotation_urls?: unknown; frame_urls?: unknown; storage_urls?: unknown };
    if (gj.status === 'completed' || gj.status === 'review') {
      const url = pickUrl(gj.rotation_urls) ?? pickUrl(gj.frame_urls) ?? pickUrl(gj.storage_urls);
      if (!url) return 'fail';
      let buf: Buffer | null = null;
      for (let d = 0; d < 4 && !buf; d++) {
        try {
          buf = Buffer.from(await (await fetch(url)).arrayBuffer());
        } catch (e) {
          console.error(`  ${c.key} 내려받기 — 재시도: ${(e as Error).message}`);
          await sleep(1500 * 2 ** d);
        }
      }
      if (!buf || buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50) return 'fail';
      writeFileSync(out, buf);
      return 'ok';
    }
    if (gj.status === 'failed') return 'fail';
  }
  console.error(`  ${c.key} 폴링 타임아웃(객체 id 기록됨: ${objectId})`);
  return 'fail';
}

async function main(): Promise<void> {
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',').filter(Boolean);
  const batchArg = Number(process.argv.find((a) => a.startsWith('--batch='))?.slice(8) ?? 0);
  const pool = batchArg ? CANDIDATES.filter((c) => c.batch === batchArg) : CANDIDATES;
  const list = only ? pool.filter((c) => only.includes(c.key)) : pool;
  if (process.argv.includes('--dry')) {
    for (const c of list) console.log(`[${SET_NAME[c.set]}/${c.slot}] ${c.key} ${c.nameKo}\n  ${promptOf(c)}\n`);
    return;
  }
  const { key, envName } = scriptKeyFor(LABEL);
  if (!key) {
    console.error(`${envName} 필요 — .env.local`);
    process.exit(1);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`크리스마스 후보 ${list.length}종 — Pixellab 객체(sidescroller, ${SIZE}px, ${LABEL})\n`);
  // 동시성: 기본 1(429 회피 관례). --concurrency=N으로 올릴 수 있다(10-20 사용자 요청: 남은 분량 4개씩).
  const concurrency = Math.max(1, Number(process.argv.find((a) => a.startsWith('--concurrency='))?.slice(14) ?? 1) || 1);
  let ok = 0;
  let skip = 0;
  let fail = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const c = list[next++]!;
      const r = await genOne(c, key);
      if (r === 'ok') ok += 1;
      else if (r === 'skip') skip += 1;
      else fail += 1;
      console.log(`  ${r === 'ok' ? '✓' : r === 'skip' ? '·' : '✗'} [${c.slot}] ${c.key.padEnd(26)} ${c.nameKo}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  console.log(`\n완료 — 생성 ${ok} · 스킵 ${skip} · 실패 ${fail}`);
  if (fail > 0) process.exitCode = 1;
}

// 직접 실행할 때만 생성한다 — 검토 페이지 빌더가 CANDIDATES만 가져다 쓸 때 유료 호출이 나가지 않게.
if (process.argv[1]?.endsWith('gen-xmas-cand.ts')) void main();
