/**
 * 길드 쟁탈 월드보스(다섯 머리 히드라) 그림 1단계 — 정면 보스 3장 + 배경 2장(Pixellab v2 REST, PIXELLAB_API_KEY_2).
 *   bun --env-file=.env.local scripts/gen-guild-boss-art.ts [--only=boss,bg] [--tag=r1] [--force]
 * 대표 색 = 비취(옥빛 녹색) + 앤티크 금(12-01 사용자: 기존 보스와 다른 색 — 불사조 주황·여왕 보라 회피). 주문문은 외형만.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const KEY = process.env.PIXELLAB_API_KEY_2;
if (!KEY) throw new Error('PIXELLAB_API_KEY_2 없음');
const API = 'https://api.pixellab.ai/v2';
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only='))?.slice(7) ?? 'boss,bg').split(',');
const tag = args.find((a) => a.startsWith('--tag='))?.slice(6) ?? 'r1';
const force = args.includes('--force');
const outDir = join('scripts/guild-boss-art/out', tag);
mkdirSync(outDir, { recursive: true });
const manPath = join(outDir, 'manifest.json');
const manifest: Record<string, { kind: string; prompt: string; files: string[] }> = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : {};
const save = () => writeFileSync(manPath, JSON.stringify(manifest, null, 1));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call(path: string, body: unknown): Promise<unknown> {
  for (let i = 0; ; i++) {
    const r = await fetch(API + path, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 429 && i < 6) { await sleep(Math.min(30_000, 2_000 * 2 ** i)); continue; }
    const t = await r.text();
    if (!r.ok) throw new Error(`${path} ${r.status} ${t.slice(0, 300)}`);
    return JSON.parse(t);
  }
}
async function poll(jobId: string): Promise<unknown> {
  for (let i = 0; i < 120; i++) {
    await sleep(6_000);
    const r = await fetch(`${API}/background-jobs/${jobId}`, { headers: { Authorization: `Bearer ${KEY}` } });
    if (!r.ok) continue;
    const j = await r.json();
    if (j.status === 'completed') return j.last_response;
    if (j.status === 'failed') throw new Error(`job failed ${JSON.stringify(j.last_response).slice(0, 200)}`);
  }
  throw new Error('poll timeout');
}
const images = (resp: unknown): string[] => {
  const r = resp as { images?: unknown; image?: unknown } | null;
  const list = (Array.isArray(r?.images) ? r.images : r?.image ? [r.image] : []) as unknown[];
  return list
    .map((x) => (x && typeof x === 'object' && 'base64' in x ? (x as { base64?: unknown }).base64 : x))
    .filter((b: unknown): b is string => typeof b === 'string');
};
const STYLE_REF = readFileSync('public/sprites/boss/slime_king.png').toString('base64');
async function pro(key: string, prompt: string, w: number, h: number, noBg: boolean, styled: boolean) {
  if (!force && manifest[key]?.files?.length) return console.log(`- ${key} 이미 있음`);
  const body: Record<string, unknown> = { description: prompt, image_size: { width: w, height: h }, no_background: noBg };
  if (styled) {
    body.style_image = { image: { type: 'base64', base64: STYLE_REF, format: 'png' }, size: { width: 128, height: 128 } };
    body.style_options = { color_palette: false, outline: true, detail: true, shading: true };
  }
  const r = (await call('/generate-image-v2', body)) as { background_job_id?: string; id?: string };
  const jobId = r.background_job_id ?? r.id;
  if (!jobId) throw new Error(`job id 없음: ${JSON.stringify(r).slice(0, 200)}`);
  const imgs = images(await poll(jobId));
  const dir = join(outDir, key);
  mkdirSync(dir, { recursive: true });
  const files = imgs.map((b, i) => { const f = join(dir, `${i}.png`); writeFileSync(f, Buffer.from(b, 'base64')); return f; });
  manifest[key] = { kind: styled ? 'pro+style' : 'pro', prompt, files };
  save();
  console.log(`✓ ${key} ${files.length}장`);
}

const STYLE_SOLEMN =
  'majestic solemn colossal boss monster, dignified calm noble gaze, awe-inspiring overwhelming presence, grand imposing scale, glowing gold eyes, detailed pixel art rendering with rich texture and shading, not gory, all-ages';
const STYLE_FRONT =
  'pixel art game boss sprite, full body, perfectly symmetrical front view facing the viewer, centered, clean readable silhouette, refined elegant detailed pixel art, no text';
const PAL = 'refined palette of deep jade green, dark teal, aged bronze and antique gold, elegant and luxurious, no orange, no purple';
const HEADS =
  'exactly five serpent dragon heads on five long necks rising from one body and spreading out in a symmetrical fan, the center head is the largest and wears an ornate antique gold crown, the four side heads are each clearly different: one with a crest of pale ice crystals, one with forked horns crackling with pale yellow lightning, one armored with heavy grey stone plates, one with flowing fins like water waves';
const BOSS: Record<string, string> = {
  coiled: `colossal hydra, ${HEADS}, a massive coiled serpent body with jade green scales and an aged bronze armored belly, the long tail coiled around the base`,
  rising: `colossal hydra rising out of dark water, ${HEADS}, broad jade scaled chest with ornate bronze plates and a round gold medallion set in the center of the chest, water splashing at the base`,
  winged: `colossal crowned hydra standing on two heavy clawed forelegs, ${HEADS}, jade green scales with antique gold edges, a pair of small folded bronze wings behind the necks, a thick tail curling around one side`,
};
const STYLE_BG =
  'symmetrical composition, centered front view, pixel art game background scene, refined elegant detailed pixel art, no characters, no creatures, no text, fully filled background edge to edge, full bleed, no borders, no vignette, scene continues to the left and right edges';
const BG: Record<string, string> = {
  lake: 'a vast still ancient lake shrouded in soft mist, the ruins of a great stone temple with broken pillars and arches standing in the shallow water at the center, faint jade green glow under the water surface, a calm dawn sky of pale gold and soft teal behind, refined palette of jade green, misty teal, weathered stone grey and pale gold',
  gorge: 'a deep green canyon with tall cliffs on both sides, several thin waterfalls falling into a wide jade green lake at the bottom, the ruins of an ancient stone gate at the far end of the lake, soft mist and light rays from a pale gold sky above, refined palette of jade green, teal, weathered stone grey and pale gold',
};
const tasks: Promise<void>[] = [];
if (only.includes('boss')) for (const [k, d] of Object.entries(BOSS)) tasks.push(pro(`boss-${k}`, `${d}, ${STYLE_SOLEMN}, ${PAL}, ${STYLE_FRONT}`, 256, 256, true, true));
if (only.includes('bg')) for (const [k, d] of Object.entries(BG)) tasks.push(pro(`bg-${k}`, `${d}, ${STYLE_BG}`, 400, 240, false, false));
const res = await Promise.allSettled(tasks);
for (const r of res) if (r.status === 'rejected') console.error('✗', r.reason?.message ?? r.reason);
