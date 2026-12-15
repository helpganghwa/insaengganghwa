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
  batch: 1 | 2;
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
  reindeer: '빨간 코 순록',
};

export const CANDIDATES: XmasCand[] = [
  // 2차(12-15): "크리스마스 코스튬 느낌이 확실히" — 장신구=분장 머리, 갑옷=전신 코스튬, 무기=캐릭터 소품.
  { key: 'xm2_santa_sack', nameKo: '선물 가득 산타 자루', set: 'santa', slot: 'weapon', tone: 'grand', batch: 2,
    concept: '선물 상자가 넘칠 듯 불룩한 큰 빨간 벨벳 자루, 금빛 끈, 흰 털 테두리',
    art: "a huge bulging red velvet Santa gift sack slung by its thick golden drawstring rope, white fur trim around the opening, wrapped gift boxes with gold ribbons and a teddy bear spilling out of the top, clearly a held sack weapon, diagonal" },
  { key: 'xm2_santa_suit', nameKo: '산타클로스 슈트', set: 'santa', slot: 'armor', tone: 'grand', batch: 2,
    concept: '통통한 산타 슈트, 흰 털 테두리, 넓은 검은 벨트와 큰 금 버클, 빨간 바지, 흰 장갑, 검은 장화',
    art: "a classic plump Santa Claus suit: a round red velvet jacket with thick white fur trim down the front, cuffs and hem, a wide black leather belt with a big shiny gold buckle, red velvet trousers tucked into tall black boots, white gloves" },
  { key: 'xm2_santa_beard', nameKo: '산타 모자와 흰 수염', set: 'santa', slot: 'accessory', tone: 'grand', batch: 2,
    concept: '진홍 산타 모자에 풍성한 흰 곱슬 수염과 콧수염이 함께 달린 분장 세트',
    art: "a Santa Claus costume headpiece: a crimson velvet Santa hat with a thick white fur brim and white pompom, attached to a big fluffy curly white beard and a curled white mustache hanging below it, no face" },
  { key: 'xm2_appr_hammer', nameKo: '선물 상자 망치', set: 'apprentice', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '리본 묶은 빨간 선물 상자가 머리인 망치, 사탕 지팡이 자루',
    art: "a toy mallet whose head is a red wrapped Christmas gift box tied with a big gold ribbon bow, the handle is a red and white striped candy cane, clearly a held hammer weapon, diagonal" },
  { key: 'xm2_appr_dress', nameKo: '산타 견습생 원피스', set: 'apprentice', slot: 'armor', tone: 'costume', batch: 2,
    concept: '흰 털 테두리 빨간 벨벳 원피스, 털 후드 달린 짧은 망토, 검은 벨트, 줄무늬 스타킹, 털 장화',
    art: "a cute Santa girl costume: a red velvet dress with white fur trim on the hem and cuffs, a short red capelet with a white fur-trimmed hood hanging down the back, a black belt with a small gold buckle, red and white striped stockings, red boots with white fur cuffs" },
  { key: 'xm2_appr_minihat', nameKo: '꼬마 산타 모자 머리띠', set: 'apprentice', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '머리띠에 비스듬히 얹은 작은 산타 모자, 흰 털방울, 작은 금방울',
    art: "a hairband with a small red velvet Santa hat perched on it at a jaunty tilt, white fur brim and a white fur pompom, a tiny golden bell and a sprig of holly at the side" },
  { key: 'xm2_ginger_cookie', nameKo: '진저브레드맨 쿠키 막대', set: 'ginger', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '막대 끝에 커다란 진저브레드맨 쿠키, 흰 아이싱 테두리와 젤리 단추',
    art: "a giant gingerbread man cookie on a long red and white striped candy stick, the cookie has white icing squiggle outlines, two icing dot eyes, a smile and three colorful gumdrop buttons, clearly a held club weapon, diagonal" },
  { key: 'xm2_ginger_suit', nameKo: '진저브레드 쿠키 옷', set: 'ginger', slot: 'armor', tone: 'costume', batch: 2,
    concept: '구운 쿠키 빛 갈색 전신 옷, 손목·발목에 흰 아이싱 지그재그, 젤리 단추 셋, 둥근 손발',
    art: "a cute gingerbread man costume: a one-piece warm golden-brown suit the color of baked cookie, white icing zigzag lines around the wrists, ankles and neckline, three round red and green gumdrop buttons down the front, rounded brown mitten hands and rounded brown feet" },
  { key: 'xm2_ginger_hood', nameKo: '아이싱 쿠키 후드', set: 'ginger', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '쿠키 빛 갈색 후드, 테두리에 흰 아이싱 물결, 꼭대기에 빨간 젤리',
    art: "a costume hood shaped like a gingerbread cookie head, warm golden-brown with a wavy white icing trim around the face opening, a shiny red gumdrop on top, no face inside" },
  { key: 'xm2_snow_twig', nameKo: '눈사람 나뭇가지 팔', set: 'snow', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '갈래진 긴 갈색 나뭇가지, 끝에 빨간 털장갑, 가지에 눈',
    art: "a long forked brown twig like a snowman's stick arm, a red knitted mitten on the tip, small clumps of snow on the twigs, clearly a held staff weapon, diagonal" },
  { key: 'xm2_snow_suit', nameKo: '눈사람 옷', set: 'snow', slot: 'armor', tone: 'costume', batch: 2,
    concept: '눈덩이 두 개를 쌓은 모양의 둥근 흰 옷, 검은 숯 단추, 빨강 초록 털실 목도리, 흰 장화',
    art: "a cute snowman costume: a round white body shaped like two stacked snowballs, a big round lower ball and a smaller upper ball, three black coal buttons, a long red and green striped knitted scarf, small twig-shaped arms, white boots" },
  { key: 'xm2_snow_head', nameKo: '당근 코 눈사람 후드', set: 'snow', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '숯 눈과 당근 코가 달린 흰 뜨개 후드, 위에 작은 검은 실크햇',
    art: "a snowman costume hood: a round white knitted hood with two black coal eyes and a pointy orange carrot nose sticking out of the front, a small black top hat with a red ribbon band on top" },
  { key: 'xm2_tree_star', nameKo: '전구 감은 별 지팡이', set: 'tree', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '꼭대기에 큰 금별, 색색 전구 줄이 나선으로 감긴 초록 지팡이',
    art: "a green staff topped with a big shining golden Christmas tree topper star, a string of glowing multicolored Christmas light bulbs coiled around the shaft, small red baubles, clearly a held staff weapon, diagonal" },
  { key: 'xm2_tree_dress', nameKo: '크리스마스 트리 드레스', set: 'tree', slot: 'armor', tone: 'costume', batch: 2,
    concept: '원뿔형 층층 전나무 드레스, 색 전구 줄, 빨강 금 장식볼, 반짝이 줄',
    art: "a cute Christmas tree costume: a cone-shaped green dress layered like fir branches, wrapped with a string of glowing multicolored light bulbs, red and gold glass baubles, gold tinsel garland, a brown trunk-colored hem and red shoes" },
  { key: 'xm2_tree_topper', nameKo: '트리 꼭대기 별 머리띠', set: 'tree', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '머리띠 위에 큰 금별, 아래 작은 전나무 가지와 장식볼',
    art: "a headband with a big shining golden Christmas tree topper star standing on top, a small sprig of fir branches and two tiny red baubles at its base" },
  { key: 'xm2_deer_lantern', nameKo: '빨간 코 등불 지팡이', set: 'reindeer', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '나무 지팡이 끝에 빨갛게 빛나는 둥근 등불, 금방울과 빨간 리본',
    art: "a wooden staff with a round glowing bright red orb lantern hanging from its curved tip, golden jingle bells and a red ribbon tied below it, clearly a held staff weapon, diagonal" },
  { key: 'xm2_deer_suit', nameKo: '순록 털옷', set: 'reindeer', slot: 'armor', tone: 'costume', batch: 2,
    concept: '갈색 털 순록 전신 옷, 크림색 배, 작은 흰 꼬리, 발굽 장화와 장갑, 금방울 빨간 목줄',
    art: "a cute reindeer costume: a fluffy brown one-piece reindeer suit with a cream belly patch, a small white fluffy tail, dark brown hoof-shaped boots and mittens, a red leather collar with a big golden jingle bell" },
  { key: 'xm2_deer_hood', nameKo: '빨간 코 순록 후드', set: 'reindeer', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '뿔과 처진 귀가 달린 갈색 순록 후드, 앞에 반짝이는 둥근 빨간 코',
    art: "a reindeer costume hood: a fluffy brown hood with two branching antlers, floppy brown ears, and a big shiny round red nose on the front of the hood, no face inside" },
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
