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

import { buildArt, type ItemV2 } from './items-v2';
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
  set: 'santa' | 'apprentice' | 'ginger' | 'snow' | 'tree' | 'reindeer' | 'santa2' | 'santa3' | 'appr2' | 'appr3' | 'snow2' | 'snow3' | 'tree2' | 'tree3' | 'santa4' | 'santa5' | 'snow4' | 'snow5' | 'nut1' | 'nut2' | 'santaA' | 'santaB' | 'santaC' | 'santaD' | 'snowA' | 'snowB' | 'snowC' | 'snowD';
  slot: Slot;
  /** grand = 어른 산타처럼 격식 있는 세트, costume = 귀여운 축제 분장. */
  tone: 'grand' | 'costume';
  concept: string;
  art: string;
  batch: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17;
};

const TAIL_GRAND: Record<Slot, string> = {
  weapon: 'a beautiful clean fantasy anime RPG gacha-game Christmas weapon, luxurious and festive, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a beautiful clean fantasy anime RPG gacha-game Christmas outfit, luxurious and festive, shown as the worn outfit on its own with no head and no neck, a slim full-length figure, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a beautiful clean fantasy anime RPG gacha-game Christmas item, luxurious and festive, a single isolated object on a plain flat empty background, pixel art',
};
const TAIL_PRETTY: Record<Slot, string> = {
  weapon: 'a beautiful clean fantasy anime RPG gacha-game Christmas weapon, cute, pretty and elegant, slender and long, fine detail, rich soft colors with gold accents, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a beautiful clean fantasy anime RPG gacha-game Christmas outfit, cute, pretty and elegant, shown as the worn outfit on its own with no head and no neck, a slim full-length figure with slender proportions, fine detail, rich soft colors with gold accents, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a beautiful clean fantasy anime RPG gacha-game Christmas accessory, cute, pretty and elegant, small and dainty, fine detail, rich soft colors with gold accents, a single isolated object on a plain flat empty background, pixel art',
};
const TAIL_COSTUME: Record<Slot, string> = {
  weapon: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume weapon, cute and festive, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume outfit, cute and festive, shown as the worn outfit on its own with no head and no neck, a slim full-length figure, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a beautiful clean fantasy anime RPG gacha-game Christmas costume item, cute and festive, a single isolated object on a plain flat empty background, pixel art',
};

// 4차(12-17): 사용자 '실제 의상 같다 → 게임 아바타 코스튬처럼 예쁘고 멋있게'. 산타는 산타 그대로, 표현만 게임식(또렷한 실루엣·큰 포인트·채도·굵은 외곽선·광택, 천 주름·질감 묘사 덜기).
const TAIL_GAME: Record<Slot, string> = {
  weapon: 'a stylized mobile game avatar costume weapon, cute and stunning, simple bold readable silhouette, oversized charming details, vibrant saturated festive colors, bold clean dark outline, glossy highlights, cel shaded, not realistic, a single isolated object on a plain flat empty background, large, pixel art',
  armor: 'a stylized mobile game avatar costume outfit, cute and stunning, shown as the worn outfit on its own with no head and no neck, a slim full-length figure with stylish game proportions, simple bold readable silhouette, oversized charming details, vibrant saturated festive colors, bold clean dark outline, glossy highlights, cel shaded, not realistic, a single isolated object on a plain flat empty background, pixel art',
  accessory: 'a stylized mobile game avatar costume accessory, cute and stunning, simple bold readable silhouette, oversized charming details, vibrant saturated festive colors, bold clean dark outline, glossy highlights, cel shaded, not realistic, a single isolated object on a plain flat empty background, pixel art',
};

export const SET_NAME: Record<XmasCand['set'], string> = {
  santa: '산타클로스',
  apprentice: '산타 견습생',
  ginger: '진저브레드 쿠키',
  snow: '눈사람',
  tree: '크리스마스 트리',
  reindeer: '빨간 코 순록',
  santa2: '산타 아가씨',
  santa3: '산타 기사',
  appr2: '산타의 요정',
  appr3: '선물 배달부',
  snow2: '눈꽃 공주',
  snow3: '눈사람 기사',
  tree2: '트리 요정',
  tree3: '트리 기사',
  santa4: '산타 공주',
  santa5: '썰매 기수',
  snow4: '눈사람 마법사',
  snow5: '눈사람 왕자',
  nut1: '호두까기 병정',
  nut2: '사탕 요정',
  santaA: '산타클로스 A(정통)',
  santaB: '산타클로스 B(금장)',
  santaC: '산타클로스 C(통통)',
  santaD: '산타클로스 D(벨벳)',
  snowA: '눈사람 A(정통)',
  snowB: '눈사람 B(빙결)',
  snowC: '눈사람 C(통통)',
  snowD: '눈사람 D(니트)',
};

export const CANDIDATES: XmasCand[] = [
  // 8차(12-21): 장비 한눈에 검토 — 호두까기 병정만 남기고 산타클로스(선물 보따리·산타복 남/여·산타 모자)·눈사람(나뭇가지 지팡이·코스튬·니트 모자)을 4가지 결로.
  { key: 'xm8_santaA_wpn', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '선물 보따리',
    art: "Santa's gift sack — a big bulging sack overflowing with wrapped presents, tied with a rope, classic, bright red and pure white" },
  { key: 'xm8_santaA_armm', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 남자',
    art: "a men's Santa Claus suit — a red jacket with white fur trim, a wide black belt with a gold buckle, red trousers and black boots, classic, bright red and pure white" },
  { key: 'xm8_santaA_armf', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 여자',
    art: "a women's Santa Claus outfit — a red dress with white fur trim, a black belt with a gold buckle and black boots, classic, bright red and pure white" },
  { key: 'xm8_santaA_acc', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '산타 모자',
    art: "a Santa hat — a red hat with a white fur brim and a white pompom on the drooping tip, classic, bright red and pure white" },
  { key: 'xm8_santaB_wpn', nameKo: '선물 보따리', set: 'santaB', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '선물 보따리',
    art: "Santa's gift sack — a big bulging sack overflowing with wrapped presents, tied with a rope, deep crimson with rich gold trim and gold embroidery, luxurious" },
  { key: 'xm8_santaB_armm', nameKo: '산타 옷(남)', set: 'santaB', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 남자',
    art: "a men's Santa Claus suit — a red jacket with white fur trim, a wide black belt with a gold buckle, red trousers and black boots, deep crimson with rich gold trim and gold embroidery, luxurious" },
  { key: 'xm8_santaB_armf', nameKo: '산타 옷(여)', set: 'santaB', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 여자',
    art: "a women's Santa Claus outfit — a red dress with white fur trim, a black belt with a gold buckle and black boots, deep crimson with rich gold trim and gold embroidery, luxurious" },
  { key: 'xm8_santaB_acc', nameKo: '산타 모자', set: 'santaB', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '산타 모자',
    art: "a Santa hat — a red hat with a white fur brim and a white pompom on the drooping tip, deep crimson with rich gold trim and gold embroidery, luxurious" },
  { key: 'xm8_santaC_wpn', nameKo: '선물 보따리', set: 'santaC', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '선물 보따리',
    art: "Santa's gift sack — a big bulging sack overflowing with wrapped presents, tied with a rope, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_santaC_armm', nameKo: '산타 옷(남)', set: 'santaC', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 남자',
    art: "a men's Santa Claus suit — a red jacket with white fur trim, a wide black belt with a gold buckle, red trousers and black boots, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_santaC_armf', nameKo: '산타 옷(여)', set: 'santaC', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 여자',
    art: "a women's Santa Claus outfit — a red dress with white fur trim, a black belt with a gold buckle and black boots, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_santaC_acc', nameKo: '산타 모자', set: 'santaC', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '산타 모자',
    art: "a Santa hat — a red hat with a white fur brim and a white pompom on the drooping tip, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_santaD_wpn', nameKo: '선물 보따리', set: 'santaD', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '선물 보따리',
    art: "Santa's gift sack — a big bulging sack overflowing with wrapped presents, tied with a rope, dark wine red velvet with ivory fur and small gold details, refined and elegant" },
  { key: 'xm8_santaD_armm', nameKo: '산타 옷(남)', set: 'santaD', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 남자',
    art: "a men's Santa Claus suit — a red jacket with white fur trim, a wide black belt with a gold buckle, red trousers and black boots, dark wine red velvet with ivory fur and small gold details, refined and elegant" },
  { key: 'xm8_santaD_armf', nameKo: '산타 옷(여)', set: 'santaD', slot: 'armor', tone: 'costume', batch: 8,
    concept: '산타 옷 여자',
    art: "a women's Santa Claus outfit — a red dress with white fur trim, a black belt with a gold buckle and black boots, dark wine red velvet with ivory fur and small gold details, refined and elegant" },
  { key: 'xm8_santaD_acc', nameKo: '산타 모자', set: 'santaD', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '산타 모자',
    art: "a Santa hat — a red hat with a white fur brim and a white pompom on the drooping tip, dark wine red velvet with ivory fur and small gold details, refined and elegant" },
  { key: 'xm8_snowA_wpn', nameKo: '나뭇가지 지팡이', set: 'snowA', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '눈사람 나뭇가지 지팡이',
    art: "a snowman twig staff — a long forked brown tree branch staff like a snowman's arm, dusted with snow, with a small mitten hung on it, shown diagonally, classic, pure white snow with a red and green scarf accent" },
  { key: 'xm8_snowA_arm', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 8,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a round white snowman body suit with black coal buttons down the front and a knitted scarf, classic, pure white snow with a red and green scarf accent" },
  { key: 'xm8_snowA_acc', nameKo: '눈사람 니트 모자', set: 'snowA', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '눈사람 니트 모자',
    art: "a snowman knit beanie — a white knitted hat with a big pompom, a snowman face with coal eyes and a carrot nose on the front, classic, pure white snow with a red and green scarf accent" },
  { key: 'xm8_snowB_wpn', nameKo: '나뭇가지 지팡이', set: 'snowB', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '눈사람 나뭇가지 지팡이',
    art: "a snowman twig staff — a long forked brown tree branch staff like a snowman's arm, dusted with snow, with a small mitten hung on it, shown diagonally, icy pale blue and white, frosted with small ice crystals and a silver sheen" },
  { key: 'xm8_snowB_arm', nameKo: '눈사람 코스튬', set: 'snowB', slot: 'armor', tone: 'costume', batch: 8,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a round white snowman body suit with black coal buttons down the front and a knitted scarf, icy pale blue and white, frosted with small ice crystals and a silver sheen" },
  { key: 'xm8_snowB_acc', nameKo: '눈사람 니트 모자', set: 'snowB', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '눈사람 니트 모자',
    art: "a snowman knit beanie — a white knitted hat with a big pompom, a snowman face with coal eyes and a carrot nose on the front, icy pale blue and white, frosted with small ice crystals and a silver sheen" },
  { key: 'xm8_snowC_wpn', nameKo: '나뭇가지 지팡이', set: 'snowC', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '눈사람 나뭇가지 지팡이',
    art: "a snowman twig staff — a long forked brown tree branch staff like a snowman's arm, dusted with snow, with a small mitten hung on it, shown diagonally, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_snowC_arm', nameKo: '눈사람 코스튬', set: 'snowC', slot: 'armor', tone: 'costume', batch: 8,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a round white snowman body suit with black coal buttons down the front and a knitted scarf, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_snowC_acc', nameKo: '눈사람 니트 모자', set: 'snowC', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '눈사람 니트 모자',
    art: "a snowman knit beanie — a white knitted hat with a big pompom, a snowman face with coal eyes and a carrot nose on the front, round, chubby and soft looking, cheerful bright colors" },
  { key: 'xm8_snowD_wpn', nameKo: '나뭇가지 지팡이', set: 'snowD', slot: 'weapon', tone: 'costume', batch: 8,
    concept: '눈사람 나뭇가지 지팡이',
    art: "a snowman twig staff — a long forked brown tree branch staff like a snowman's arm, dusted with snow, with a small mitten hung on it, shown diagonally, cozy cream white with chunky cable knit textures and a red accent" },
  { key: 'xm8_snowD_arm', nameKo: '눈사람 코스튬', set: 'snowD', slot: 'armor', tone: 'costume', batch: 8,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a round white snowman body suit with black coal buttons down the front and a knitted scarf, cozy cream white with chunky cable knit textures and a red accent" },
  { key: 'xm8_snowD_acc', nameKo: '눈사람 니트 모자', set: 'snowD', slot: 'accessory', tone: 'costume', batch: 8,
    concept: '눈사람 니트 모자',
    art: "a snowman knit beanie — a white knitted hat with a big pompom, a snowman face with coal eyes and a carrot nose on the front, cozy cream white with chunky cable knit textures and a red accent" },
  // 7차(12-17): 6차 리뷰 — 산타 아가씨(여자 산타)·눈사람은 다른 결로 2세트씩 다시, 새 컨셉 호두까기 인형(병정·사탕 요정) 2세트. 드레스는 옷만, 무기는 대각선.
  { key: 'xm7_santa4_wpn', nameKo: '선물 상자 홀', set: 'santa4', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '선물 상자 홀',
    art: "a Santa princess scepter — a slender gold scepter topped with a tiny red gift box tied with a gold ribbon and a small shining star, shown diagonally, regal and pretty" },
  { key: 'xm7_santa4_arm', nameKo: '산타 공주 드레스', set: 'santa4', slot: 'armor', tone: 'costume', batch: 7,
    concept: '산타 공주 드레스',
    art: "a Santa princess gown — a red and white ball gown with gold embroidery, white fur on the shoulders and a big red bow at the waist, elegant and luxurious" },
  { key: 'xm7_santa4_acc', nameKo: '호랑가시 왕관', set: 'santa4', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '호랑가시 왕관',
    art: "a holly crown — a small gold crown set with red berries, holly leaves and a tiny white pompom, delicate and radiant" },
  { key: 'xm7_santa5_wpn', nameKo: '사탕 지팡이 마법봉', set: 'santa5', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '사탕 지팡이 마법봉',
    art: "a candy cane magic wand — a red and white striped candy cane wand with a gold star charm and a little bell, shown diagonally, cute and magical" },
  { key: 'xm7_santa5_arm', nameKo: '썰매 기수 코트 원피스', set: 'santa5', slot: 'armor', tone: 'costume', batch: 7,
    concept: '썰매 기수 코트 원피스',
    art: "a sleigh rider coat dress — a double-breasted red coat dress with gold buttons, a short hooded white-fur cape and a flared skirt hem, smart and pretty" },
  { key: 'xm7_santa5_acc', nameKo: '방울 리본 머리핀', set: 'santa5', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '방울 리본 머리핀',
    art: "a bell ribbon hairpin — a big red velvet ribbon bow with two small gold jingle bells and a sprig of holly, cute and clean" },
  { key: 'xm7_snow4_wpn', nameKo: '고드름 지팡이', set: 'snow4', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '고드름 지팡이',
    art: "a snowman mage staff — a twisted wooden branch staff topped with a glowing ice crystal and icicles, a tiny red mitten tied on, shown diagonally, magical" },
  { key: 'xm7_snow4_arm', nameKo: '눈사람 마법사 로브', set: 'snow4', slot: 'armor', tone: 'costume', batch: 7,
    concept: '눈사람 마법사 로브',
    art: "a snowman mage robe — a soft white fluffy robe with three round coal buttons, a long red and green striped scarf and silver snowflake trim, cozy and magical" },
  { key: 'xm7_snow4_acc', nameKo: '눈사람 니트 모자', set: 'snow4', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '눈사람 니트 모자',
    art: "a snowman knit hat — a white knitted beanie with a big fluffy pompom, a little carrot nose charm and two coal button eyes, cute and clean" },
  { key: 'xm7_snow5_wpn', nameKo: '고드름 세검', set: 'snow5', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '고드름 세검',
    art: "a snow prince rapier — a slender rapier with a clear icicle blade and a silver snowflake hand guard, shown diagonally, elegant" },
  { key: 'xm7_snow5_arm', nameKo: '눈사람 왕자 연미복', set: 'snow5', slot: 'armor', tone: 'costume', batch: 7,
    concept: '눈사람 왕자 연미복',
    art: "a snow prince tailcoat — a white tailcoat with round black coal buttons, a red scarf, silver epaulettes and a pale blue sash, dapper and elegant" },
  { key: 'xm7_snow5_acc', nameKo: '눈꽃 실크햇', set: 'snow5', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '눈꽃 실크햇',
    art: "a snowflake top hat — a small white top hat with a red ribbon band and a silver snowflake pin, dapper and clean" },
  { key: 'xm7_nut1_wpn', nameKo: '호두까기 병정 군도', set: 'nut1', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '호두까기 병정 군도',
    art: "a nutcracker soldier saber — a curved silver saber with a gold hilt and a red tassel, shown diagonally, toy soldier style and heroic" },
  { key: 'xm7_nut1_arm', nameKo: '호두까기 병정 제복', set: 'nut1', slot: 'armor', tone: 'costume', batch: 7,
    concept: '호두까기 병정 제복',
    art: "a nutcracker soldier uniform — a bright red military jacket with gold braids, gold epaulettes and buttons, a white belt and white trousers, toy soldier style, smart" },
  { key: 'xm7_nut1_acc', nameKo: '깃털 장식 병정 모자', set: 'nut1', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '깃털 장식 병정 모자',
    art: "a nutcracker shako — a tall black soldier hat with a gold badge, a gold chin strap and a white feather plume, toy soldier style" },
  { key: 'xm7_nut2_wpn', nameKo: '사탕 요정 지팡이', set: 'nut2', slot: 'weapon', tone: 'costume', batch: 7,
    concept: '사탕 요정 지팡이',
    art: "a sugar plum fairy wand — a slender gold wand topped with a sparkling pink and violet sugar plum jewel and tiny stars, shown diagonally, sweet and magical" },
  { key: 'xm7_nut2_arm', nameKo: '사탕 요정 튀튀 드레스', set: 'nut2', slot: 'armor', tone: 'costume', batch: 7,
    concept: '사탕 요정 튀튀 드레스',
    art: "a sugar plum fairy tutu dress — a pink and violet ballet tutu dress with a jeweled bodice, sparkling layered tulle and gold trim, sweet and elegant" },
  { key: 'xm7_nut2_acc', nameKo: '사탕 요정 티아라', set: 'nut2', slot: 'accessory', tone: 'costume', batch: 7,
    concept: '사탕 요정 티아라',
    art: "a sugar plum tiara — a delicate gold tiara with pink and violet sugar plum gems and small sparkles, sweet and radiant" },
  // 6차(12-17): 5차 보류 4세트(산타·견습생·눈사람·트리)를 다른 결로 2세트씩 — 치마 산타·갑옷·요정·공주 등. 5차와 같은 방식(공통 꼬리표 + 짧은 설명).
  { key: 'xm6_santa2_bell', nameKo: '금방울 지팡이', set: 'santa2', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '금방울 지팡이',
    art: "a Santa girl's bell staff — a slender red and white staff topped with a cluster of golden jingle bells and a red velvet bow with white fur, festive and pretty" },
  { key: 'xm6_santa2_dress', nameKo: '산타 아가씨 드레스', set: 'santa2', slot: 'armor', tone: 'costume', batch: 6,
    concept: '산타 아가씨 드레스',
    art: "a Santa girl dress — a red velvet dress with a full flared skirt trimmed in white fur, a short fur-trimmed capelet and a gold-buckled black belt, white stockings and red boots, pretty and elegant" },
  { key: 'xm6_santa2_beret', nameKo: '털방울 산타 베레모', set: 'santa2', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '털방울 산타 베레모',
    art: "a Santa beret — a soft red velvet beret with a white fur band, a fluffy white pompom and a small gold bell, clean and minimal" },
  { key: 'xm6_santa3_sword', nameKo: '금방울 대검', set: 'santa3', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '금방울 대검',
    art: "a Santa knight's sword — a long silver blade with a red and gold hilt, a crossguard wrapped in white fur and a golden jingle bell on the pommel, festive and heroic" },
  { key: 'xm6_santa3_armor', nameKo: '산타 기사 갑옷', set: 'santa3', slot: 'armor', tone: 'costume', batch: 6,
    concept: '산타 기사 갑옷',
    art: "a Santa knight armor — polished red plate armor with gold edging and white fur trim on the collar and cuffs, a black belt with a gold buckle and a short red cape, heroic and festive" },
  { key: 'xm6_santa3_helm', nameKo: '털방울 기사 투구', set: 'santa3', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '털방울 기사 투구',
    art: "a Santa knight helmet — a small red and gold helmet with a white fur rim and a white pompom crest, clean and heroic" },
  { key: 'xm6_appr2_hammer', nameKo: '장난감 공방 망치', set: 'appr2', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '장난감 공방 망치',
    art: "a toymaker elf's hammer — a small wooden mallet with a red and green striped handle and a brass bell, a tiny toy star tied to it, playful and charming" },
  { key: 'xm6_appr2_tunic', nameKo: '요정 공방 옷', set: 'appr2', slot: 'armor', tone: 'costume', batch: 6,
    concept: '요정 공방 옷',
    art: "a Christmas elf outfit — a green tunic dress with red and white trim and golden bells, a brown leather belt with tiny tools, striped stockings and curled pointy shoes, cute and playful" },
  { key: 'xm6_appr2_hat', nameKo: '방울 달린 요정 모자', set: 'appr2', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '방울 달린 요정 모자',
    art: "an elf hat — a pointy green and red felt hat with a curled tip and a little golden bell, clean and minimal" },
  { key: 'xm6_appr3_lance', nameKo: '리본 실타래 창', set: 'appr3', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '리본 실타래 창',
    art: "a gift courier's lance — a slender gold lance wound with a long red satin ribbon, a ribbon bow and a small gift tag near the tip, festive and elegant" },
  { key: 'xm6_appr3_coat', nameKo: '선물 배달부 코트', set: 'appr3', slot: 'armor', tone: 'costume', batch: 6,
    concept: '선물 배달부 코트',
    art: "a gift courier uniform — a navy double-breasted coat with red trim and gold buttons, a red scarf, a leather satchel full of small presents, white gloves and boots, smart and festive" },
  { key: 'xm6_appr3_cap', nameKo: '배달부 모자', set: 'appr3', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '배달부 모자',
    art: "a courier cap — a small navy cap with a red band, a gold star badge and a sprig of holly, clean and minimal" },
  { key: 'xm6_snow2_wand', nameKo: '눈꽃 결정 지팡이', set: 'snow2', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '눈꽃 결정 지팡이',
    art: "a snow princess wand — a slender silver wand topped by a large sparkling snowflake crystal, pale blue ribbons trailing, delicate and radiant" },
  { key: 'xm6_snow2_gown', nameKo: '눈꽃 공주 드레스', set: 'snow2', slot: 'armor', tone: 'costume', batch: 6,
    concept: '눈꽃 공주 드레스',
    art: "a snow princess gown — a white and pale blue layered dress with snowflake embroidery, a soft white fur stole and silver details, elegant and graceful" },
  { key: 'xm6_snow2_tiara', nameKo: '눈꽃 티아라', set: 'snow2', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '눈꽃 티아라',
    art: "a snowflake tiara — a delicate silver tiara set with small snowflake crystals and pale blue gems, clean and radiant" },
  { key: 'xm6_snow3_mace', nameKo: '눈덩이 철퇴', set: 'snow3', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '눈덩이 철퇴',
    art: "a snowman knight's mace — a long wooden handle topped by a round packed snowball studded with ice, a red and green knitted scarf tied below it, playful and sturdy" },
  { key: 'xm6_snow3_armor', nameKo: '눈사람 기사 갑옷', set: 'snow3', slot: 'armor', tone: 'costume', batch: 6,
    concept: '눈사람 기사 갑옷',
    art: "a snowman knight armor — rounded white plate armor with three black coal buttons on the chest, a striped red and green knitted scarf and white boots, cute and sturdy" },
  { key: 'xm6_snow3_muffs', nameKo: '털 귀마개', set: 'snow3', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '털 귀마개',
    art: "winter earmuffs — fluffy white fur earmuffs on a red band with a small snowflake charm, clean and minimal" },
  { key: 'xm6_tree2_wand', nameKo: '트리 꼭대기 별 완드', set: 'tree2', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '트리 꼭대기 별 완드',
    art: "a tree fairy wand — a slender gold wand topped by a shining star with tiny lights spiraling down the shaft, magical and pretty" },
  { key: 'xm6_tree2_dress', nameKo: '트리 요정 드레스', set: 'tree2', slot: 'armor', tone: 'costume', batch: 6,
    concept: '트리 요정 드레스',
    art: "a Christmas tree fairy dress — a green dress with a tiered skirt like fir branches, decorated with tiny gold stars and ornaments and a sheer golden shawl, pretty and festive" },
  { key: 'xm6_tree2_crown', nameKo: '호랑가시 화관', set: 'tree2', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '호랑가시 화관',
    art: "a holly wreath crown — a small wreath of holly leaves and red berries with tiny gold bells and a ribbon, clean and pretty" },
  { key: 'xm6_tree3_spear', nameKo: '전나무 창', set: 'tree3', slot: 'weapon', tone: 'costume', batch: 6,
    concept: '전나무 창',
    art: "a fir knight's spear — a slender green and gold spear with a star-shaped blade, small ornament balls and a gold tinsel tassel below the head, festive and heroic" },
  { key: 'xm6_tree3_armor', nameKo: '트리 기사 갑옷', set: 'tree3', slot: 'armor', tone: 'costume', batch: 6,
    concept: '트리 기사 갑옷',
    art: "a Christmas tree knight armor — emerald green plate armor with gold tinsel trim and small ornament studs, a red cape and a star emblem on the chest, heroic and festive" },
  { key: 'xm6_tree3_helm', nameKo: '별 장식 투구', set: 'tree3', slot: 'accessory', tone: 'costume', batch: 6,
    concept: '별 장식 투구',
    art: "a tree knight helmet — a small emerald and gold helmet with a gold star on the brow and a sprig of holly, clean and heroic" },
  // 5차(12-17): 4차는 그림체·비율이 기존 장비와 달라 리젝. 이전 이벤트(추석·할로윈 채택작)와 같이 'a <종류> — 핵심 특징 2~3개' 짧은 설명 + 기존 장비 공통 꼬리표(items-v2 TAIL).
  { key: 'xm5_santa_sack', nameKo: '산타의 선물 자루', set: 'santa', slot: 'weapon', tone: 'grand', batch: 5,
    concept: '산타의 선물 자루',
    art: "a Santa's gift sack weapon — a round crimson sack with white fur trim tied with a gold ribbon, little presents peeking out, swung on a gold cord, festive and charming" },
  { key: 'xm5_santa_coat', nameKo: '산타클로스 코스튬', set: 'santa', slot: 'armor', tone: 'grand', batch: 5,
    concept: '산타클로스 코스튬',
    art: "a Santa Claus costume — a crimson coat with white fur trim and a gold-buckled black belt, red trousers and black boots, festive and stylish" },
  { key: 'xm5_santa_hat', nameKo: '산타 모자', set: 'santa', slot: 'accessory', tone: 'grand', batch: 5,
    concept: '산타 모자',
    art: "a Santa hat — a small crimson hat with a white fur brim and a white pompom on the drooping tip, clean and minimal" },
  { key: 'xm5_appr_hammer', nameKo: '선물 상자 망치', set: 'apprentice', slot: 'weapon', tone: 'costume', batch: 5,
    concept: '선물 상자 망치',
    art: "a gift box hammer — a slender candy-striped handle topped by a small red gift box tied with a gold bow, playful and charming" },
  { key: 'xm5_appr_dress', nameKo: '산타 견습생 원피스', set: 'apprentice', slot: 'armor', tone: 'costume', batch: 5,
    concept: '산타 견습생 원피스',
    art: "a little Santa helper costume — a red fur-trimmed dress with a short hooded capelet, striped stockings and red boots, cute and festive" },
  { key: 'xm5_appr_minihat', nameKo: '꼬마 산타 모자 머리띠', set: 'apprentice', slot: 'accessory', tone: 'costume', batch: 5,
    concept: '꼬마 산타 모자 머리띠',
    art: "a mini Santa hat headband — a tiny tilted red Santa hat with a white pompom on a thin band, clean and minimal" },
  { key: 'xm5_ginger_lance', nameKo: '사탕 지팡이 창', set: 'ginger', slot: 'weapon', tone: 'costume', batch: 5,
    concept: '사탕 지팡이 창',
    art: "a candy cane spear — a slender red and white striped shaft with a small gingerbread cookie charm and a green ribbon near the tip, sweet and charming" },
  { key: 'xm5_ginger_dress', nameKo: '진저브레드 쿠키 드레스', set: 'ginger', slot: 'armor', tone: 'costume', batch: 5,
    concept: '진저브레드 쿠키 드레스',
    art: "a gingerbread cookie costume dress — a cookie-brown dress with wavy white icing trim and gumdrop buttons, a cream apron, sweet and cute" },
  { key: 'xm5_ginger_pin', nameKo: '진저브레드 리본 머리핀', set: 'ginger', slot: 'accessory', tone: 'costume', batch: 5,
    concept: '진저브레드 리본 머리핀',
    art: "a gingerbread ribbon hairpin — a red ribbon bow with a small gingerbread man cookie in the center, clean and minimal" },
  { key: 'xm5_snow_twig', nameKo: '눈사람 나뭇가지 팔', set: 'snow', slot: 'weapon', tone: 'costume', batch: 5,
    concept: '눈사람 나뭇가지 팔',
    art: "a snowman twig staff — a long forked brown branch with a red knitted mitten on its tip and a little snow, playful and charming" },
  { key: 'xm5_snow_coat', nameKo: '눈사람 코트', set: 'snow', slot: 'armor', tone: 'costume', batch: 5,
    concept: '눈사람 코트',
    art: "a snowman costume — a white padded coat with three black coal buttons and a striped red and green knitted scarf, white boots, cute and cozy" },
  { key: 'xm5_snow_tophat', nameKo: '눈사람 실크햇', set: 'snow', slot: 'accessory', tone: 'costume', batch: 5,
    concept: '눈사람 실크햇',
    art: "a snowman top hat — a small black top hat with a red band and a tiny carrot and holly sprig, clean and minimal" },
  { key: 'xm5_tree_star', nameKo: '전구 별 지팡이', set: 'tree', slot: 'weapon', tone: 'costume', batch: 5,
    concept: '전구 별 지팡이',
    art: "a Christmas star wand — a slender green wand wrapped in tiny colorful lights, topped by a shining gold star, festive and magical" },
  { key: 'xm5_tree_dress', nameKo: '크리스마스 트리 드레스', set: 'tree', slot: 'armor', tone: 'costume', batch: 5,
    concept: '크리스마스 트리 드레스',
    art: "a Christmas tree costume dress — a tiered green dress like a fir tree hung with small ornaments and gold tinsel, festive and pretty" },
  { key: 'xm5_tree_topper', nameKo: '트리 별 머리띠', set: 'tree', slot: 'accessory', tone: 'costume', batch: 5,
    concept: '트리 별 머리띠',
    art: "a tree topper headband — a thin band with a small shining gold star and holly leaves, clean and minimal" },
  { key: 'xm5_deer_lantern', nameKo: '빨간 코 등불 지팡이', set: 'reindeer', slot: 'weapon', tone: 'costume', batch: 5,
    concept: '빨간 코 등불 지팡이',
    art: "a red-nose lantern staff — a slender wooden staff with a small antler fork holding a glowing round red lantern and a gold bell, warm and charming" },
  { key: 'xm5_deer_suit', nameKo: '순록 코스튬', set: 'reindeer', slot: 'armor', tone: 'costume', batch: 5,
    concept: '순록 코스튬',
    art: "a reindeer costume — a soft brown fur onesie with a cream belly and a red collar with a gold jingle bell, simple and cute" },
  { key: 'xm5_deer_antlers', nameKo: '순록 뿔 머리띠', set: 'reindeer', slot: 'accessory', tone: 'costume', batch: 5,
    concept: '순록 뿔 머리띠',
    art: "a reindeer antler headband — two small brown antlers and soft ears on a thin band, clean and minimal" },
  { key: 'xm4_santa_sack', nameKo: '산타의 선물 자루', set: 'santa', slot: 'weapon', tone: 'grand', batch: 4,
    concept: '산타 선물 자루 무기, 큰 금 리본',
    art: "a big round red Santa gift sack with white fur trim and a big gold ribbon bow, colorful presents peeking out, held by a long gold cord, clearly a held sack weapon, diagonal" },
  { key: 'xm4_santa_coat', nameKo: '산타클로스 코스튬', set: 'santa', slot: 'armor', tone: 'grand', batch: 4,
    concept: '산타 코스튬, 흰 털 테두리, 금 버클',
    art: "a classic Santa Claus costume: a red coat with thick white fur trim, a wide black belt with a big shiny gold buckle, red pants, black boots, white gloves" },
  { key: 'xm4_santa_hat', nameKo: '산타 모자', set: 'santa', slot: 'accessory', tone: 'grand', batch: 4,
    concept: '산타 모자, 큰 털방울',
    art: "a classic red Santa hat with a thick white fur brim and a big fluffy white pompom on the bent tip, a little gold bell" },
  { key: 'xm4_appr_hammer', nameKo: '선물 상자 망치', set: 'apprentice', slot: 'weapon', tone: 'costume', batch: 4,
    concept: '사탕 줄무늬 자루, 선물 상자 머리',
    art: "a toy hammer with a red and white candy-striped handle and a head shaped like a red gift box with a big gold bow, clearly a held hammer weapon, diagonal" },
  { key: 'xm4_appr_dress', nameKo: '산타 견습생 원피스', set: 'apprentice', slot: 'armor', tone: 'costume', batch: 4,
    concept: '털 테두리 빨간 원피스, 짧은 망토, 줄무늬 스타킹',
    art: "a cute Santa girl costume: a short red dress with white fur trim, a little red capelet with a fur-trimmed hood, a black belt with a gold buckle, red and white striped stockings, red fur-cuffed boots" },
  { key: 'xm4_appr_minihat', nameKo: '꼬마 산타 모자 머리띠', set: 'apprentice', slot: 'accessory', tone: 'costume', batch: 4,
    concept: '머리띠 위 작은 산타 모자',
    art: "a headband with a tiny tilted red Santa hat with a white fur brim and pompom, a small gold bell" },
  { key: 'xm4_ginger_lance', nameKo: '사탕 지팡이 창', set: 'ginger', slot: 'weapon', tone: 'costume', batch: 4,
    concept: '빨강 흰 사탕 지팡이 창, 쿠키 장식',
    art: "a long spear whose shaft is a red and white striped candy cane, a gingerbread man cookie charm and a green ribbon near the tip, clearly a held spear weapon, diagonal" },
  { key: 'xm4_ginger_dress', nameKo: '진저브레드 쿠키 드레스', set: 'ginger', slot: 'armor', tone: 'costume', batch: 4,
    concept: '쿠키색 드레스, 흰 아이싱 테두리, 젤리 단추',
    art: "a cute gingerbread cookie costume dress: cookie brown dress with wavy white icing trim, three gumdrop buttons, a little cream apron, striped stockings" },
  { key: 'xm4_ginger_pin', nameKo: '진저브레드 리본 머리핀', set: 'ginger', slot: 'accessory', tone: 'costume', batch: 4,
    concept: '진저브레드맨 쿠키 달린 빨간 리본',
    art: "a big red ribbon hair bow with a smiling gingerbread man cookie in the center, white icing details, a tiny candy cane" },
  { key: 'xm4_snow_twig', nameKo: '눈사람 나뭇가지 팔', set: 'snow', slot: 'weapon', tone: 'costume', batch: 4,
    concept: '나뭇가지 지팡이, 끝에 빨간 털장갑',
    art: "a long forked brown twig staff with a red knitted mitten on the end and a little snow on the branches, clearly a held staff weapon, diagonal" },
  { key: 'xm4_snow_coat', nameKo: '눈사람 코트', set: 'snow', slot: 'armor', tone: 'costume', batch: 4,
    concept: '흰 털 코트, 숯 단추, 줄무늬 목도리',
    art: "a cute snowman costume: a puffy white coat with three black coal buttons, a red and green striped knitted scarf, white boots" },
  { key: 'xm4_snow_tophat', nameKo: '눈사람 실크햇', set: 'snow', slot: 'accessory', tone: 'costume', batch: 4,
    concept: '작은 검은 실크햇, 빨간 띠, 당근',
    art: "a small black top hat with a red band, a sprig of holly and a tiny carrot on the side, a little snow on the brim" },
  { key: 'xm4_tree_star', nameKo: '전구 별 지팡이', set: 'tree', slot: 'weapon', tone: 'costume', batch: 4,
    concept: '큰 금별 머리, 전구 감은 초록 지팡이',
    art: "a magic wand staff with a big shining gold star on top, a green shaft wrapped in a spiral of colorful lights, clearly a held staff weapon, diagonal" },
  { key: 'xm4_tree_dress', nameKo: '크리스마스 트리 드레스', set: 'tree', slot: 'armor', tone: 'costume', batch: 4,
    concept: '층진 초록 트리 드레스, 오너먼트, 금줄',
    art: "a cute Christmas tree costume dress: a tiered green dress shaped like a tree, decorated with colorful ornament balls, gold tinsel garland and little lights" },
  { key: 'xm4_tree_topper', nameKo: '트리 별 머리띠', set: 'tree', slot: 'accessory', tone: 'costume', batch: 4,
    concept: '금별 머리띠, 호랑가시',
    art: "a headband with a big shining gold star on top and holly leaves with red berries at the sides" },
  { key: 'xm4_deer_lantern', nameKo: '빨간 코 등불 지팡이', set: 'reindeer', slot: 'weapon', tone: 'costume', batch: 4,
    concept: '순록 뿔 갈래 지팡이 끝에 빨간 등불',
    art: "a wooden staff with a small antler fork at the top holding a glowing red round lantern, a gold jingle bell, clearly a held staff weapon, diagonal" },
  { key: 'xm4_deer_suit', nameKo: '순록 코스튬', set: 'reindeer', slot: 'armor', tone: 'costume', batch: 4,
    concept: '갈색 순록 털옷, 흰 털 배, 방울 목걸이',
    art: "a cute reindeer costume: a fluffy brown fur outfit with a cream belly patch, a red collar with a big gold jingle bell, brown hoof boots and mittens" },
  { key: 'xm4_deer_antlers', nameKo: '순록 뿔 머리띠', set: 'reindeer', slot: 'accessory', tone: 'costume', batch: 4,
    concept: '순록 뿔 머리띠, 작은 귀, 빨간 방울',
    art: "a reindeer antler headband with two brown antlers, small fluffy ears and a red pompom, a holly sprig" },
  // 2차(12-15): "크리스마스 코스튬 느낌이 확실히" — 장신구=분장 머리, 갑옷=전신 코스튬, 무기=캐릭터 소품.
  { key: 'xm3_santa_sack', nameKo: '금실 수놓은 선물 자루', set: 'santa', slot: 'weapon', tone: 'grand', batch: 3,
    concept: '진홍 벨벳 선물 자루, 금실 별 자수, 흰 털 테두리, 리본 상자가 살짝, 긴 금빛 끈',
    art: "an elegant crimson velvet Santa gift sack embroidered with little gold stars, soft white fur trim around the opening, a few ribbon-tied gift boxes peeking out, swung on a long braided golden cord with tassels, clearly a held sack weapon, diagonal" },
  { key: 'xm3_santa_coat', nameKo: '산타클로스의 긴 외투', set: 'santa', slot: 'armor', tone: 'grand', batch: 3,
    concept: '날씬한 긴 진홍 벨벳 외투, 흰 털 테두리, 검은 가죽 벨트와 금 버클, 밑단 금실 자수, 흰 장갑, 검은 장화',
    art: "a slim long crimson velvet Santa Claus coat with soft white fur trim on the collar, front, cuffs and hem, a black leather belt with a shiny gold buckle, delicate gold embroidery along the hem, white gloves, polished black boots" },
  { key: 'xm3_santa_hat', nameKo: '흰 털방울 산타 모자', set: 'santa', slot: 'accessory', tone: 'grand', batch: 3,
    concept: '작은 진홍 벨벳 산타 모자, 흰 털 테두리와 털방울, 금방울과 호랑가시',
    art: "a small crimson velvet Santa hat with a soft white fur brim and a fluffy white pompom on the drooping tip, a tiny golden bell and a sprig of holly with red berries on the brim" },
  { key: 'xm3_appr_hammer', nameKo: '리본 선물 망치', set: 'apprentice', slot: 'weapon', tone: 'costume', batch: 3,
    concept: '가늘고 긴 사탕 줄무늬 자루, 작은 선물 상자 모양 머리에 금 리본, 금방울',
    art: "a slender long war hammer with a red and white candy-striped shaft, its small head shaped like a red gift box tied with a gold ribbon bow, a tiny golden bell hanging below, clearly a held hammer weapon, diagonal" },
  { key: 'xm2_appr_dress', nameKo: '산타 견습생 원피스', set: 'apprentice', slot: 'armor', tone: 'costume', batch: 2,
    concept: '흰 털 테두리 빨간 벨벳 원피스, 털 후드 달린 짧은 망토, 검은 벨트, 줄무늬 스타킹, 털 장화',
    art: "a cute Santa girl costume: a red velvet dress with white fur trim on the hem and cuffs, a short red capelet with a white fur-trimmed hood hanging down the back, a black belt with a small gold buckle, red and white striped stockings, red boots with white fur cuffs" },
  { key: 'xm2_appr_minihat', nameKo: '꼬마 산타 모자 머리띠', set: 'apprentice', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '머리띠에 비스듬히 얹은 작은 산타 모자, 흰 털방울, 작은 금방울',
    art: "a hairband with a small red velvet Santa hat perched on it at a jaunty tilt, white fur brim and a white fur pompom, a tiny golden bell and a sprig of holly at the side" },
  { key: 'xm3_ginger_lance', nameKo: '사탕 지팡이 창', set: 'ginger', slot: 'weapon', tone: 'costume', batch: 3,
    concept: '빨강 흰 나선 사탕 지팡이 자루의 가는 창, 끝에 작은 진저브레드맨 쿠키 장식과 초록 리본',
    art: "a slender long spear with a glossy red and white spiral candy cane shaft, a small sugar-glass spear tip, a tiny gingerbread man cookie charm and a green ribbon bow tied below the tip, clearly a held spear weapon, diagonal" },
  { key: 'xm3_ginger_dress', nameKo: '진저브레드 쿠키 드레스', set: 'ginger', slot: 'armor', tone: 'costume', batch: 3,
    concept: '쿠키 빛 갈색 드레스, 흰 아이싱 물결 테두리, 젤리 단추 셋, 크림색 레이스, 줄무늬 스타킹',
    art: "a gingerbread cookie dress: a warm golden-brown dress the color of baked cookie, wavy white icing trim on the collar, puffed sleeves and hem, three red and green gumdrop buttons, a cream lace apron, brown and white striped stockings, little brown shoes" },
  { key: 'xm3_ginger_pin', nameKo: '진저브레드 리본 머리핀', set: 'ginger', slot: 'accessory', tone: 'costume', batch: 3,
    concept: '작은 진저브레드맨 쿠키가 달린 빨간 리본 머리핀, 흰 아이싱, 작은 사탕 지팡이',
    art: "a hair clip with a red satin ribbon bow, a small gingerbread man cookie with white icing outlines sitting in its center, a tiny candy cane tucked beside it" },
  { key: 'xm2_snow_twig', nameKo: '눈사람 나뭇가지 팔', set: 'snow', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '갈래진 긴 갈색 나뭇가지, 끝에 빨간 털장갑, 가지에 눈',
    art: "a long forked brown twig like a snowman's stick arm, a red knitted mitten on the tip, small clumps of snow on the twigs, clearly a held staff weapon, diagonal" },
  { key: 'xm3_snow_coat', nameKo: '숯 단추 눈송이 코트', set: 'snow', slot: 'armor', tone: 'costume', batch: 3,
    concept: '날씬한 흰 털 코트, 검은 숯 단추 셋, 빨강 초록 줄무늬 털실 목도리, 은빛 눈송이 자수, 흰 장화',
    art: "a slim white fluffy fur coat dress, three round black coal buttons down the front, a long red and green striped knitted scarf, silver snowflake embroidery on the hem, white mittens, white fur boots" },
  { key: 'xm3_snow_tophat', nameKo: '당근 장식 실크햇', set: 'snow', slot: 'accessory', tone: 'costume', batch: 3,
    concept: '작은 검은 실크햇, 빨간 리본 띠, 옆에 작은 당근과 호랑가시, 눈 조금',
    art: "a small black top hat with a red ribbon band, a tiny orange carrot and a sprig of holly tucked into the band, a little white snow on the brim" },
  { key: 'xm2_tree_star', nameKo: '전구 감은 별 지팡이', set: 'tree', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '꼭대기에 큰 금별, 색색 전구 줄이 나선으로 감긴 초록 지팡이',
    art: "a green staff topped with a big shining golden Christmas tree topper star, a string of glowing multicolored Christmas light bulbs coiled around the shaft, small red baubles, clearly a held staff weapon, diagonal" },
  { key: 'xm2_tree_dress', nameKo: '크리스마스 트리 드레스', set: 'tree', slot: 'armor', tone: 'costume', batch: 2,
    concept: '원뿔형 층층 전나무 드레스, 색 전구 줄, 빨강 금 오너먼트, 반짝이 줄',
    art: "a cute Christmas tree costume: a cone-shaped green dress layered like fir branches, wrapped with a string of glowing multicolored light bulbs, red and gold glass baubles, gold tinsel garland, a brown trunk-colored hem and red shoes" },
  { key: 'xm2_tree_topper', nameKo: '트리 꼭대기 별 머리띠', set: 'tree', slot: 'accessory', tone: 'costume', batch: 2,
    concept: '머리띠 위에 큰 금별, 아래 작은 전나무 가지와 오너먼트',
    art: "a headband with a big shining golden Christmas tree topper star standing on top, a small sprig of fir branches and two tiny red baubles at its base" },
  { key: 'xm2_deer_lantern', nameKo: '빨간 코 등불 지팡이', set: 'reindeer', slot: 'weapon', tone: 'costume', batch: 2,
    concept: '나무 지팡이 끝에 빨갛게 빛나는 둥근 등불, 금방울과 빨간 리본',
    art: "a wooden staff with a round glowing bright red orb lantern hanging from its curved tip, golden jingle bells and a red ribbon tied below it, clearly a held staff weapon, diagonal" },
  { key: 'xm3_deer_suit', nameKo: '순록 털옷', set: 'reindeer', slot: 'armor', tone: 'costume', batch: 3,
    concept: '날씬한 갈색 순록 털옷, 크림색 배와 털 테두리, 작은 꼬리, 발굽 장화, 금방울 빨간 목줄',
    art: "a slim fluffy brown reindeer outfit with slender proportions, a cream belly patch and cream fur trim, a small white fluffy tail, dark brown hoof-shaped boots and mittens, a red velvet collar with a golden jingle bell" },
  { key: 'xm3_deer_antlers', nameKo: '빨간 코 순록 뿔 머리띠', set: 'reindeer', slot: 'accessory', tone: 'costume', batch: 3,
    concept: '갈색 순록 뿔 머리띠, 작은 갈색 귀, 가운데 작은 빨간 방울, 호랑가시와 금방울',
    art: "a headband with two small branching brown reindeer antlers and two little soft brown ears, a small shiny round red pompom in the middle, a sprig of holly and a tiny golden bell at the base of the antlers" },
  { key: 'xm9_santaA_wpn1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 9,
    concept: '선물 보따리',
    art: "Santa's gift sack slung over the shoulder — a long tall red sack gathered at the top and tied with a gold rope, wrapped presents peeking out of the opening, held by the rope as a long upright shape, classic, bright red and pure white" },
  { key: 'xm9_santaA_wpn2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 9,
    concept: '선물 보따리',
    art: "Santa's gift sack on a stick — a long wooden pole with a big red sack of presents hanging from its end, ribbon-tied gifts poking out, shown diagonally, classic, bright red and pure white" },
  { key: 'xm9_santaA_wpn3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 9,
    concept: '선물 보따리',
    art: "a tall slim Santa gift bag — an elongated red velvet sack with a white fur cuff and a drawstring handle, a candy cane and wrapped gifts sticking out of the top, standing tall and narrow, classic, bright red and pure white" },
  { key: 'xm9_santaA_armm1', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(남)',
    art: "a modern party Santa costume for men — a fitted short red velvet jacket with white fluffy fur trim and a black belt, slim red trousers and shiny black boots, stylish costume-shop look, bright red and pure white" },
  { key: 'xm9_santaA_armm2', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(남)',
    art: "a modern Santa costume for men — a red velvet tailored blazer with a white fur collar and cuffs, a white shirt with a small red bow tie, slim black pants and black boots, chic party look, bright red and pure white" },
  { key: 'xm9_santaA_armm3', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(남)',
    art: "a modern Santa costume for men — a cropped red fur-trimmed hooded jacket worn open over a white turtleneck, a black belt with a gold buckle, red slim pants and white-cuffed black boots, trendy, bright red and pure white" },
  { key: 'xm9_santaA_armf1', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(여)',
    art: "a modern Santa party dress — a short fitted red velvet mini dress with white fluffy fur trim on the hem and off-shoulder neckline, a black belt with a gold buckle, white fur-cuffed red knee-high boots, cute and stylish, bright red and pure white" },
  { key: 'xm9_santaA_armf2', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(여)',
    art: "a modern Santa costume for women — a cropped red velvet top with white fur trim and puffy sleeves, a flared red mini skirt with a white fur hem, a thin black belt, black knee-high boots, idol stage costume look, bright red and pure white" },
  { key: 'xm9_santaA_armf3', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '산타 옷(여)',
    art: "a modern Santa costume for women — a red velvet hooded mini dress with a white fur hood and cuffs, a big white fur pompom tie at the chest, white thigh-high socks and red ankle boots, playful and cute, bright red and pure white" },
  { key: 'xm9_snowA_arm1', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '눈사람 코스튬',
    art: "a cute snowman mascot costume — a big round puffy white plush body suit like a stuffed toy, three round black buttons, small stubby arms and legs, soft and chubby, pure white snow with a red and green accent" },
  { key: 'xm9_snowA_arm2', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '눈사람 코스튬',
    art: "a cute snowman plush onesie — a soft white fluffy full-body onesie shaped like a chubby snowman, round black buttons, little twig-shaped arm patches, white mitten hands and round feet, pure white snow with a red and green accent" },
  { key: 'xm9_snowA_arm3', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 9,
    concept: '눈사람 코스튬',
    art: "a cute snowman mascot suit — a round two-ball snowman body costume made of soft white plush, black coal buttons, a tiny red mitten on each hand, short round legs, toy-like and adorable, pure white snow with a red and green accent" },
  { key: 'xm9_snowA_acc1', nameKo: '눈사람 목도리', set: 'snowA', slot: 'accessory', tone: 'costume', batch: 9,
    concept: '눈사람 목도리',
    art: "a snowman scarf — a thick chunky knitted scarf with red and green stripes and tassels on both ends, coiled loosely, cozy, pure white snow with a red and green accent" },
  { key: 'xm9_snowA_acc2', nameKo: '눈사람 목도리', set: 'snowA', slot: 'accessory', tone: 'costume', batch: 9,
    concept: '눈사람 목도리',
    art: "a snowman scarf — a long soft red knitted scarf with a white snowflake pattern and white pompom tassels at the ends, wrapped in a loose loop, pure white snow with a red and green accent" },
  { key: 'xm9_snowA_acc3', nameKo: '눈사람 목도리', set: 'snowA', slot: 'accessory', tone: 'costume', batch: 9,
    concept: '눈사람 목도리',
    art: "a snowman scarf — a fluffy green and white checkered knitted scarf with fringed ends and a small snowman face patch, tied in a loose knot, pure white snow with a red and green accent" },
  { key: 'xm10_santaA_wpn1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 10,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a plain red cloth drawstring sack tied with a white cord, slightly bulging, one small wrapped present peeking out, simple and clean, bright red and pure white" },
  { key: 'xm10_santaA_wpn2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 10,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a small soft red canvas bag with a white fur trim at the opening and a gold bell on the cord, casual and cute, bright red and pure white" },
  { key: 'xm10_santaA_wpn3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 10,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a plain burlap-like red sack with a white snowflake print, cinched with a red ribbon bow, light and casual, bright red and pure white" },
  { key: 'xm10_santaA_armm1', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(남)',
    art: "a men's Santa costume suit — shiny red satin party costume jacket with thick fluffy white plush trim, a black vinyl belt with a big gold buckle, red satin pants and black boot covers, costume-shop Santa suit, bright red and pure white" },
  { key: 'xm10_santaA_armm2', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(남)',
    art: "a men's Santa costume — a soft red plush velour costume coat with oversized fluffy white cuffs and hem, big round white pompom buttons, a wide black belt, red pants tucked into black boots, cute costume look, bright red and pure white" },
  { key: 'xm10_santaA_armm3', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(남)',
    art: "a men's Santa costume — a classic red Santa costume with a white fluffy fur cape collar, a black belt with a shiny gold buckle, red pants and black boots, playful dress-up costume, bright red and pure white" },
  { key: 'xm10_santaA_armf1', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(여)',
    art: "a women's Santa costume — a shiny red satin party dress with thick fluffy white plush trim on the hem and sleeves, a black belt with a big gold buckle, white fur-topped red boots, costume-shop Santa dress, bright red and pure white" },
  { key: 'xm10_santaA_armf2', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(여)',
    art: "a women's Santa costume — a soft red plush velour costume dress with a fluffy white fur capelet and big white pompom buttons, a wide black belt, black boots, cute dress-up costume, bright red and pure white" },
  { key: 'xm10_santaA_armf3', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '산타 옷(여)',
    art: "a women's Santa costume — a classic red Santa dress costume with a white fluffy fur collar and hem, puffy short sleeves, a black belt with a gold buckle and red boots with white fur cuffs, playful, bright red and pure white" },
  { key: 'xm10_snowA_arm1', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '눈사람 코스튬',
    art: "a slim snowman costume suit — a white plush full-body snowman costume with a round open neckline, three round black buttons down the front, fluffy white cuffs at wrists and ankles, white padded mitten hands and padded feet, soft and cuddly but slim fitting, pure white with a red accent" },
  { key: 'xm10_snowA_arm2', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '눈사람 코스튬',
    art: "a slim snowman kigurumi — a soft white fleece one-piece snowman suit with black coal buttons, a small orange carrot-nose patch on the chest, fluffy white trim at the cuffs, rounded padded feet, cute and slender, pure white with a red accent" },
  { key: 'xm10_snowA_arm3', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 10,
    concept: '눈사람 코스튬',
    art: "a slim snowman costume — a white fuzzy plush full-body suit with a round open neckline, round black buttons, little brown twig-shaped patches on the sleeves, white mitten paws and padded boots, adorable and slim, pure white with a red accent" },
  { key: 'xm11_santaA_wpn1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 11,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a soft plain red cloth sack cinched at the top with a white cord, rounded and full, a gold star tag hanging from the cord, clean and simple, bright red and pure white" },
  { key: 'xm11_santaA_wpn2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 11,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a plain red drawstring sack with a neat white fur band around the opening and two wrapped presents peeking out, tidy and cute, bright red and pure white" },
  { key: 'xm11_santaA_wpn3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 11,
    concept: '선물 보따리',
    art: "a simple Santa gift sack — a small round red linen sack tied with a white satin bow, a sprig of holly tucked in the knot, minimal and pretty, bright red and pure white" },
  { key: 'xm11_santaA_armm1', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(남)',
    art: "a simple men's Santa suit — a clean fitted red jacket with a neat white fur trim down the front and on the cuffs, a slim black belt with a small gold buckle, red trousers and black boots, simple and handsome, bright red and pure white" },
  { key: 'xm11_santaA_armm2', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(남)',
    art: "a simple men's Santa outfit — a short red double-breasted coat with white fur collar and cuffs, white gloves, slim red pants and polished black boots, elegant and tidy, bright red and pure white" },
  { key: 'xm11_santaA_armm3', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(남)',
    art: "a simple men's Santa outfit — a red knit-trimmed jacket with a white fur hem, a black belt, straight red pants and short black boots, minimal and neat, bright red and pure white" },
  { key: 'xm11_santaA_armf1', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(여)',
    art: "a simple women's Santa dress — a clean red A-line dress with a neat white fur hem and cuffs, a slim black belt with a small gold buckle, black boots, simple and pretty, bright red and pure white" },
  { key: 'xm11_santaA_armf2', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(여)',
    art: "a simple women's Santa outfit — a short red coat dress with a white fur collar and hem, white gloves and red boots, elegant and lovely, bright red and pure white" },
  { key: 'xm11_santaA_armf3', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '산타 옷(여)',
    art: "a simple women's Santa dress — a red velvet knee-length dress with short puffed sleeves trimmed in white fur, a white fur hem and a black ribbon belt, tidy and pretty, bright red and pure white" },
  { key: 'xm11_snowA_arm1', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a white plush one-piece suit shaped like a slim snowman body made of two stacked round snowballs, three black coal buttons down the front, white mitten hands and round padded feet, cute, pure white snow with black coal buttons" },
  { key: 'xm11_snowA_arm2', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a soft white snowball-textured full-body suit with a rounded belly, black coal buttons, small brown twig arms sewn on the sleeves, white padded feet, snowman-like and cute, pure white snow with black coal buttons" },
  { key: 'xm11_snowA_arm3', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 11,
    concept: '눈사람 코스튬',
    art: "a snowman costume — a white fluffy full-body suit with a lumpy packed-snow texture and soft round shapes, three big black coal buttons, white mitten paws and stubby snowball feet, adorable, pure white snow with black coal buttons" },
  { key: 'xm12_santaA_wpn1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 12,
    concept: '선물 보따리',
    art: "a cute Santa gift sack held as a weapon: a plump red cloth sack cinched with a thick white rope, the rope end looped into a carrying handle, a little green holly sprig and a tiny gold bell tied at the knot, the top of a striped present peeking out, clearly a held sack weapon, diagonal, cute and festive" },
  { key: 'xm12_santaA_wpn2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 12,
    concept: '선물 보따리',
    art: "a Santa gift sack slung on a short candy-cane staff: a round red velvet sack with a white fur rim hanging from the hooked end of a red-and-white striped candy cane, a small gold star tag on the cord, clearly a held weapon, diagonal, cute and festive" },
  { key: 'xm12_santaA_wpn3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 12,
    concept: '선물 보따리',
    art: "a small Santa gift sack swung by its cord: a soft red sack embroidered with a white snowflake, tied shut with a long white satin ribbon, two wrapped presents in green and gold poking out of the top, clearly a held weapon, diagonal, finely crafted" },
  { key: 'xm12_santaA_armm1', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(남)',
    art: "a cute little men's Santa costume on its own: a bright red jacket with fluffy white fur trim on the collar, cuffs and hem, three white pompom buttons, a wide black belt with a shiny gold buckle, red trousers tucked into little black boots with white fur tops, cute and festive" },
  { key: 'xm12_santaA_armm2', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(남)',
    art: "a men's Santa costume on its own: a short red coat with a white fur collar and a white fur stripe down the front, a black belt with a square gold buckle, white gloves tucked in the belt, red pants and polished black boots, neat and festive, finely crafted" },
  { key: 'xm12_santaA_armm3', nameKo: '산타 옷(남)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(남)',
    art: "a cute men's Santa outfit on its own: a red hooded short cape with white fur trim and a gold clasp, over a red jacket with a black belt, red knee pants with white fur cuffs and striped red-and-white stockings with little black shoes, cute and festive" },
  { key: 'xm12_santaA_armf1', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(여)',
    art: "a cute women's Santa costume on its own: a red dress with a full skirt and a fluffy white fur hem, short puffed sleeves with white fur cuffs, a black belt with a small gold buckle, a tiny holly brooch at the collar, red boots with white fur tops, cute and festive" },
  { key: 'xm12_santaA_armf2', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(여)',
    art: "a women's Santa costume on its own: a short red velvet capelet with white fur trim and a red ribbon bow, over a red A-line dress with a white fur hem, white gloves and black buckled shoes, elegant and festive, finely crafted" },
  { key: 'xm12_santaA_armf3', nameKo: '산타 옷(여)', set: 'santaA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '산타 옷(여)',
    art: "a cute women's Santa outfit on its own: a red pinafore dress with white fur trim and a big white pompom tie at the chest, a white frilled blouse under it, striped red-and-white stockings and little red boots, cute and festive" },
  { key: 'xm12_snowA_arm1', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '눈사람 코스튬',
    art: "a cute snowman costume on its own: a plush white full-body suit shaped like a slim snowman, a round open neckline, three round black coal buttons down the front, soft lumpy snow texture, white mitten hands and round padded snowball feet, soft and cuddly" },
  { key: 'xm12_snowA_arm2', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '눈사람 코스튬',
    art: "a snowman costume on its own: a soft white fleece onesie with a gently rounded snowball belly, little brown twig shapes stitched on both sleeves like snowman arms, three black coal buttons, white padded feet, cute and festive" },
  { key: 'xm12_snowA_arm3', nameKo: '눈사람 코스튬', set: 'snowA', slot: 'armor', tone: 'costume', batch: 12,
    concept: '눈사람 코스튬',
    art: "a cute snowman kigurumi on its own: a fluffy white one-piece suit with a soft packed-snow texture, two big round black coal buttons, tiny sparkling snowflakes stuck to the fabric, white mitten paws and stubby round feet, soft and cuddly" },
  // 13차(12-21 사용자 메모): 선물 보따리 → 막대사탕 지팡이.
  { key: 'xm13_santaA_wpn1', nameKo: '막대사탕 지팡이', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 13,
    concept: '막대사탕 지팡이',
    art: "a candy cane staff: a long glossy candy cane with a hooked top, twisted red-and-white stripes, a red satin bow and a small green holly sprig tied below the hook, a tiny gold bell hanging from the bow, clearly a held staff weapon, diagonal, cute and festive" },
  { key: 'xm13_santaA_wpn2', nameKo: '막대사탕 지팡이', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 13,
    concept: '막대사탕 지팡이',
    art: "a lollipop staff: a slim red-and-white striped candy stick topped with a big round swirl lollipop in red, white and green, a white ribbon bow under the lollipop, glossy sugar shine, clearly a held staff weapon, diagonal, cute and festive" },
  { key: 'xm13_santaA_wpn3', nameKo: '막대사탕 지팡이', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 13,
    concept: '막대사탕 지팡이',
    art: "an elegant candy cane staff: a tall polished candy cane with fine red, white and thin green spiral stripes, a gold cap ring at the base of the hook, a little gold star charm and a red velvet ribbon wrapped at the grip, clearly a held staff weapon, diagonal, finely crafted" },
  // 14차(12-21): 산타 무기 대안 — 썰매 고삐 채찍 · 성탄 종 철퇴.
  { key: 'xm14_santaA_whip1', nameKo: '썰매 고삐 채찍', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '썰매 고삐 채찍',
    art: "a sleigh-rein whip: a short red-and-gold wooden handle with a fluffy white fur cuff, a long red leather rein lash curling in a big loose S-curve, a row of large shiny gold sleigh bells strung along the lash, clearly a held whip weapon, cute and festive" },
  { key: 'xm14_santaA_whip2', nameKo: '썰매 고삐 채찍', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '썰매 고삐 채찍',
    art: "a festive bell whip: a polished gold handle wrapped in green velvet with a holly sprig, a thick braided red-and-white rope lash coiling in a wide spiral, five big round gold jingle bells along the rope and a red tassel at the tip, clearly a held whip weapon, finely crafted" },
  { key: 'xm14_santaA_whip3', nameKo: '썰매 고삐 채찍', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '썰매 고삐 채찍',
    art: "a reindeer-sleigh whip: an elegant ivory-and-gold handle topped with a small gold star, a long glossy crimson leather lash snaking in a graceful curve, studded with gleaming gold sleigh bells and tiny white fur pompoms, clearly a held whip weapon, cute and festive" },
  { key: 'xm14_santaA_bell1', nameKo: '성탄 종 철퇴', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '성탄 종 철퇴',
    art: "a Christmas bell flail: a red-and-white striped handle wrapped with a red ribbon and a green holly sprig, a short gold chain ending in one big shiny gold church bell with a red bow on top, clearly a held flail weapon, diagonal, cute and festive" },
  { key: 'xm14_santaA_bell2', nameKo: '성탄 종 철퇴', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '성탄 종 철퇴',
    art: "a jingle-bell mace: a sturdy gold-trimmed red handle with a white fur grip, topped with a huge round gold jingle bell with a slit mouth, holly leaves and red berries tied at the neck with a satin bow, clearly a held mace weapon, diagonal, cute and festive" },
  { key: 'xm14_santaA_bell3', nameKo: '성탄 종 철퇴', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 14,
    concept: '성탄 종 철퇴',
    art: "an elegant bell flail: a polished dark-wood handle with gold rings and a red velvet wrap, a gold chain holding a large ornate gold bell engraved with snowflakes, a green holly sprig and a red ribbon at its crown, clearly a held flail weapon, diagonal, finely crafted" },
  // 15차(12-21 사용자: 산타·호두까기 2세트 확정, 산타 그림이 아쉬움) — 병정 세트만큼 장식을 올린 고급판.
  { key: 'xm15_santaA_arm1', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 15,
    concept: '산타 옷',
    art: "an elegant Santa Claus dress on its own: a rich crimson velvet dress with a fitted bodice, a thick fluffy white fur collar, fur cuffs and a wide fur hem, delicate gold embroidery of holly leaves along the hem, a wide black leather belt with an ornate gold buckle, black boots with white fur tops, finely crafted" },
  { key: 'xm15_santaA_arm2', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 15,
    concept: '산타 옷',
    art: "a luxurious Santa coat dress on its own: a long crimson velvet coat-dress with white fur trim down the front opening and along the flared hem, a row of shiny gold buttons, gold braid on the cuffs, a black belt with a gold buckle, black boots with fur tops, finely crafted, rich and festive" },
  { key: 'xm15_santaA_arm3', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 15,
    concept: '산타 옷',
    art: "a royal Santa outfit on its own: a crimson velvet tunic dress with a white fur capelet over the shoulders fastened by a gold holly brooch, white fur cuffs and hem, gold filigree trim, a black belt with a gold buckle, black boots with white fur tops, finely crafted" },
  { key: 'xm15_santaA_arm4', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 15,
    concept: '산타 옷',
    art: "a festive Santa uniform on its own: a fitted crimson velvet jacket-dress with a big fluffy white fur collar, white fur cuffs and hem, gold snowflake embroidery on the chest, three gold bell buttons, a wide black belt with a large gold buckle, black boots with fur tops, finely crafted" },
  { key: 'xm15_santaA_hat1', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 15,
    concept: '산타 모자',
    art: "an elegant Santa hat on its own: a rich crimson velvet Santa hat with a thick plush white fur brim, a long drooping tip ending in a big fluffy white pompom, a small gold bell and a green holly sprig with red berries pinned on the brim, finely crafted" },
  { key: 'xm15_santaA_hat2', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 15,
    concept: '산타 모자',
    art: "a luxurious Santa hat on its own: a crimson velvet Santa hat with a thick white fur brim edged with a thin gold braid, delicate gold snowflake embroidery on the hat, a long curling tip ending in a fluffy white pompom, finely crafted" },
  { key: 'xm15_santaA_hat3', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 15,
    concept: '산타 모자',
    art: "a festive Santa hat on its own: a deep red velvet Santa hat with a plush white fur brim, a gold star charm on the front of the brim, a long floppy tip with a round white fur pompom and a tiny gold jingle bell, finely crafted, rich and cozy" },
  { key: 'xm15_santaA_hat4', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 15,
    concept: '산타 모자',
    art: "a royal Santa hat on its own: a crimson velvet Santa hat with a wide white fur brim, a red satin ribbon bow with holly leaves and red berries on one side, gold trim along the brim, a long drooping tip with a big white pompom, finely crafted" },
  { key: 'xm15_santaA_sack1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 15,
    concept: '선물 보따리',
    art: "a grand Santa gift sack: a big plump crimson velvet sack held by its gathered neck, tied with a thick gold rope and a red bow, gold embroidered snowflakes on the cloth, wrapped presents with gold ribbons peeking out of the top, finely crafted" },
  { key: 'xm15_santaA_sack2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 15,
    concept: '선물 보따리',
    art: "an elegant Santa gift sack: a large rich red sack with a white fur band around the neck, cinched with a gold cord and a small gold bell, a green holly sprig tied on, two wrapped presents and a candy cane peeking out of the top, finely crafted" },
  // 16차(12-21 사용자 확정: 보따리·산타 옷·산타 모자) — 아바타 착용 설명(WORN)은 그대로, 그림만 같은 생김새로 품질을 올린다.
  { key: 'xm16_santaA_sack1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 16,
    concept: '선물 보따리',
    art: "a big plump red cloth Santa gift sack, held by its gathered neck, cinched with a white rope tied in a neat bow, a small green-and-gold wrapped present peeking out of the top, soft cloth folds and gentle shine, finely crafted" },
  { key: 'xm16_santaA_sack2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 16,
    concept: '선물 보따리',
    art: "a big plump red cloth Santa gift sack, held by its gathered neck, cinched with a white rope tied in a neat bow, a small green-and-gold wrapped present peeking out of the top, soft cloth folds and gentle shine, finely crafted" },
  { key: 'xm16_santaA_sack3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 16,
    concept: '선물 보따리',
    art: "a big plump red cloth Santa gift sack, held by its gathered neck, cinched with a white rope tied in a neat bow, a small green-and-gold wrapped present peeking out of the top, soft cloth folds and gentle shine, finely crafted" },
  { key: 'xm16_santaA_arm1', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 16,
    concept: '산타 옷',
    art: "a women's Santa costume on its own: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops, soft velvet sheen, finely crafted" },
  { key: 'xm16_santaA_arm2', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 16,
    concept: '산타 옷',
    art: "a women's Santa costume on its own: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops, soft velvet sheen, finely crafted" },
  { key: 'xm16_santaA_arm3', nameKo: '산타 옷', set: 'santaA', slot: 'armor', tone: 'costume', batch: 16,
    concept: '산타 옷',
    art: "a women's Santa costume on its own: a red fitted dress with a fluffy white fur collar, white fur cuffs and a wide white fur hem on the flared skirt, a black belt with a gold buckle at the waist, black tights and black boots with white fur tops, soft velvet sheen, finely crafted" },
  { key: 'xm16_santaA_hat1', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 16,
    concept: '산타 모자',
    art: "a classic red Santa hat with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side, soft velvet sheen and plush fur texture, finely crafted" },
  { key: 'xm16_santaA_hat2', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 16,
    concept: '산타 모자',
    art: "a classic red Santa hat with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side, soft velvet sheen and plush fur texture, finely crafted" },
  { key: 'xm16_santaA_hat3', nameKo: '산타 모자', set: 'santaA', slot: 'accessory', tone: 'costume', batch: 16,
    concept: '산타 모자',
    art: "a classic red Santa hat with a thick fluffy white fur brim and a long floppy tip ending in a round white pompom drooping to the side, soft velvet sheen and plush fur texture, finely crafted" },
  // 17차(12-21 사용자 메모): 10차 보따리 바탕 — 선물이 아주 조금 더 보이고, 보따리 천은 매끈하게. 착용 설명은 10차 그대로.
  { key: 'xm17_santaA_sack1', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 17,
    concept: '선물 보따리',
    art: "a big plump red cloth Santa gift sack held by its gathered neck, cinched with a white rope tied in a neat bow, a green-and-gold wrapped present with a gold ribbon peeking clearly out of the top, smooth sleek glossy red cloth with soft clean highlights and few wrinkles, simple and clean" },
  { key: 'xm17_santaA_sack2', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 17,
    concept: '선물 보따리',
    art: "a big rounded red Santa gift sack, smooth satin-like red cloth with a clean glossy sheen, gathered at the neck and tied with a white rope bow, a green present with a shiny gold bow sitting slightly higher out of the opening, simple and clean" },
  { key: 'xm17_santaA_sack3', nameKo: '선물 보따리', set: 'santaA', slot: 'weapon', tone: 'costume', batch: 17,
    concept: '선물 보따리',
    art: "a plump smooth red Santa gift sack with a sleek polished cloth surface and gentle highlights, the neck cinched with a white rope tied in a bow, the top of a green-and-gold wrapped present and its gold ribbon bow visible above the opening, simple and clean" },
];

export function promptOf(c: XmasCand): string {
  if (c.batch >= 5) return buildArt({ key: c.key, slot: c.slot, art: c.art } as unknown as ItemV2);
  const tail = (c.batch === 4 ? TAIL_GAME : c.batch === 3 ? TAIL_PRETTY : c.tone === 'grand' ? TAIL_GRAND : TAIL_COSTUME)[c.slot];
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
