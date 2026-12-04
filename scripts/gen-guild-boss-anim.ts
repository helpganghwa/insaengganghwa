/**
 * 오두룡 카르나스(길드 토벌 월드보스) 대기 애니 — key2 REST /v2/animate-with-text-v3 (여왕 대기 애니와 같은 방식:
 * 256px 첫 프레임 + frame_count 8 → 9장, no_background). 12-01 사용자 승인.
 *   bun --env-file=.env.local scripts/gen-guild-boss-anim.ts [--tag=a1] [--force]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
const KEY = process.env.PIXELLAB_API_KEY_2;
if (!KEY) throw new Error('PIXELLAB_API_KEY_2 없음');
const API = 'https://api.pixellab.ai/v2';
const args = process.argv.slice(2);
const tag = args.find((a) => a.startsWith('--tag='))?.slice(6) ?? 'a1';
const force = args.includes('--force');
const FIRST = readFileSync('scripts/guild-boss-art/out/r1/boss-rising/0.png').toString('base64');
const ACTION =
  'idle breathing loop, the five headed hydra stays in place, its five long necks sway very slightly one after another, the heads tilt gently, the chest rises and lowers slowly, the water at the base ripples softly, majestic calm and subtle movement, same pose at the end as at the start';
const dir = join('scripts/guild-boss-art/anim', tag, 'idle');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!force && existsSync(join(dir, '9.png'))) { console.log('이미 있음', dir); process.exit(0); }
mkdirSync(dir, { recursive: true });
let r!: Response;
for (let i = 0; ; i++) {
  r = await fetch(`${API}/animate-with-text-v3`, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ first_frame: { type: 'base64', base64: FIRST, format: 'png' }, action: ACTION, frame_count: 8, no_background: true }) });
  if (r.status === 429 && i < 6) { await sleep(2000 * 2 ** i); continue; }
  break;
}
const t = await r.text();
if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`);
const j = JSON.parse(t); const job = j.background_job_id ?? j.id;
let last: Record<string, unknown> | null = null;
for (let i = 0; i < 120; i++) {
  await sleep(6000);
  const q = await fetch(`${API}/background-jobs/${job}`, { headers: { Authorization: `Bearer ${KEY}` } });
  if (!q.ok) continue;
  const s = await q.json();
  if (s.status === 'completed') { last = s.last_response; break; }
  if (s.status === 'failed') throw new Error('job failed ' + JSON.stringify(s.last_response).slice(0, 300));
}
if (!last) throw new Error('poll timeout');
writeFileSync(join(dir, 'response-keys.json'), JSON.stringify(Object.keys(last)));
const imgs = (last.images ?? last.frames ?? []) as Array<string | { base64: string; width?: number; height?: number }>;
let n = 0;
for (const im of imgs) {
  n++;
  const meta = typeof im === 'string' ? { base64: im } : im;
  const b64 = meta.base64;
  const buf = Buffer.from(b64, 'base64');
  const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
  const out = join(dir, `${n}.png`);
  if (isPng) writeFileSync(out, buf);
  else await sharp(buf, { raw: { width: meta.width ?? 256, height: meta.height ?? 256, channels: 4 } }).png().toFile(out);
}
const frames = await Promise.all(Array.from({ length: n }, (_, i) => sharp(join(dir, `${i + 1}.png`)).resize(256, 256, { kernel: 'nearest' }).png().toBuffer()));
await sharp({ create: { width: 256 * n, height: 256, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(frames.map((input, i) => ({ input, left: i * 256, top: 0 })))
  .webp({ lossless: true }).toFile(join(dir, 'idle-strip.webp'));
console.log(`✓ ${n}장`, dir);
