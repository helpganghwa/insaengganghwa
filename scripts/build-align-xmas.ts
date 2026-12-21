// 크리스마스 6종 애니 수동 프레임 정렬(평행이동) 아티팩트 — build-align-halloween.ts와 같은 화면·조작(2026-12-21).
//   실행: bun run scripts/build-align-xmas.ts <out.html>
// 스트립은 data URL로 싣는다(아티팩트는 로컬 sprites/를 못 읽는다).
// 내보낸 JSON은 그대로 scripts/apply-align.ts에 넣는다.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
if (!OUT) throw new Error('출력 경로가 필요합니다');
const ROOT = process.cwd();
const man = JSON.parse(readFileSync(join(ROOT, 'public/sprites/anim3.json'), 'utf8')) as { cell: number; items: Record<string, { frames: number }> };
const LIST: { id: string; name: string; slot: string }[] = [
  { id: 'xm10_santaA_wpn1', name: '산타의 선물 자루', slot: 'weapon' },
  { id: 'xm16_santaA_arm3', name: '털깃 산타 드레스', slot: 'armor' },
  { id: 'xm16_santaA_hat3', name: '산타 모자', slot: 'accessory' },
  { id: 'xm7_nut1_wpn', name: '호두 깨는 군도', slot: 'weapon' },
  { id: 'xm7_nut1_arm', name: '금줄 장식 병정복', slot: 'armor' },
  { id: 'xm7_nut1_acc', name: '깃털 병정 군모', slot: 'accessory' },
];
const items = LIST.flatMap((it) => {
  const [id, alt] = it.id.split(':');
  const p = join(ROOT, alt ? 'public/sprites/anim3-alt' : 'public/sprites/anim3', `${id}.webp`);
  const frames = man.items[id!]?.frames ?? 0;
  if (!frames || !existsSync(p)) return [];
  return [{ ...it, frames, src: `data:image/webp;base64,${readFileSync(p).toString('base64')}` }];
});
const CELL = man.cell ?? 256;

const tpl = readFileSync(join(ROOT, 'scripts/build-align-anim3.ts'), 'utf8');
const body = tpl.slice(tpl.indexOf('<style>'), tpl.lastIndexOf('</script>') + '</script>'.length)
  .replace(/\$\{CELL \* 1\.6\}/g, String(CELL * 1.6))
  .replace(/\$\{CELL\}/g, String(CELL))
  .replace('const ITEMS=${JSON.stringify(items)};', `const ITEMS=${JSON.stringify(items).replace(/</g, '\\u003c')};`)
  .replace("const LSK='align3';", "const LSK='align-xmas-v1';")
  .replace("img.src='sprites/anim3/'+it.id+'.webp?ts='+Date.now();", 'img.src=it.src;')
  .replace("o.textContent=(it.slot[0].toUpperCase())+' · '+it.name+' ('+it.id+')';", "o.textContent={weapon:'무기',armor:'방어구',accessory:'장신구'}[it.slot]+' · '+it.name;")
  .replace('$(\'#slot\').textContent=it.slot;', "$('#slot').textContent={weapon:'무기',armor:'방어구',accessory:'장신구'}[it.slot];")
  .replace(':root{color-scheme:dark}', ':root{color-scheme:dark}\nhtml,body{background:#0b0b0e}')
  .replace(/\\`/g, '`').replace(/\\\$/g, '$');
const intro = `<div style="padding:12px 16px 0;max-width:900px;color:#c9c9d2;font-size:13.5px;line-height:1.6">
<b style="font-size:17px;color:#fff">크리스마스 6종 애니 프레임 보정</b><br>
할로윈 때와 같은 수동 정렬 화면입니다. 위 목록에서 아이템을 고르고, 프레임을 눌러 방향키로 1px씩 옮겨 흔들림을 잡아 주세요(<b>0</b> 리셋, <b>스페이스</b> 재생·정지, <b>잔상</b>으로 겹쳐 보기). 끝나면 <b>보정값 내보내기</b>로 나온 JSON을 복사해 채팅에 붙여 주시면 그대로 적용합니다.
자동 정렬은 이미 적용된 상태라, 흔들림이 보이는 프레임만 손보면 됩니다.</div>`;
const html = `<title>크리스마스 애니 보정</title>\n${body.replace('<header>', `${intro}\n<header>`)}`.replace('</style></head><body>', '</style>');
writeFileSync(OUT, html);
console.log(`[align-xmas] ${items.length}종 → ${OUT} (${Math.round(html.length / 1024)} KB)`);
