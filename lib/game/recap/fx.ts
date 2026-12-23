// 2026 결산 카드 형식별 연출 — 앱(RecapPlayer)과 시안 아티팩트가 같은 코드를 쓴다(브라우저 DOM만 사용, React·서버 의존 없음).
// 카드 HTML은 data-* 속성으로 형식을 고르고, 여기서 진입 연출(enter)과 누름 처리(click)를 붙인다.
// 직접 강화해 보기(F9)의 확률 굴림은 보상 없는 놀이용 화면 연출이라 클라이언트 난수를 쓴다(게임 판정과 무관).

export type FxApi = {
  sfx: (k: 'page' | 'jackpot' | 'hit' | 'tick' | 'ok' | 'ng') => void;
  later: (fn: () => void, ms: number) => void;
  confetti: (n?: number) => void;
  RM: boolean;
};

const fmt = (v: number) => Math.round(v).toLocaleString('ko-KR');

/** F25 전광판 숫자 — 자리마다 0~9 띠를 굴려 목표 숫자에 멈춘다. 숫자가 아닌 글자(쉼표 등)는 그대로 둔다. */
function slot(el: HTMLElement, api: FxApi) {
  const text = el.dataset.slot ?? el.textContent ?? '';
  if (api.RM) { el.textContent = text; return; }
  el.innerHTML = '';
  let k = 0;
  for (const ch of text) {
    if (!/\d/.test(ch)) { const s = document.createElement('span'); s.textContent = ch; el.appendChild(s); continue; }
    const d = Number(ch), loops = 2 + (k % 3);
    const box = document.createElement('span'); box.className = 'slot-d';
    const strip = document.createElement('span'); strip.className = 'slot-s';
    strip.textContent = Array.from({ length: loops * 10 + d + 1 }, (_, i) => String(i % 10)).join('\n');
    box.appendChild(strip); el.appendChild(box);
    const steps = loops * 10 + d, delay = 60 + k * 35;
    strip.style.transition = 'none'; strip.style.transform = 'translateY(0)';
    api.later(() => { strip.style.transition = `transform ${750 + k * 55}ms cubic-bezier(.15,.85,.2,1)`; strip.style.transform = `translateY(-${steps}em)`; }, delay);
    k++;
  }
  api.later(() => api.sfx('tick'), 300);
}

/** F13 막대 경주 — 달마다 누적 값으로 막대 길이·순서를 바꾼다. */
function race(el: HTMLElement, api: FxApi) {
  let data: { names: string[]; frames: { label: string; v: number[] }[] };
  try { data = JSON.parse(el.dataset.race ?? ''); } catch { return; }
  const n = data.names.length, rowH = 34, max = Math.max(1, ...data.frames.flatMap((f) => f.v));
  const label = el.querySelector<HTMLElement>('.race-l');
  el.querySelectorAll('.race-r').forEach((r) => r.remove());
  const rows = data.names.map((name, i) => {
    const r = document.createElement('div'); r.className = 'race-r';
    r.innerHTML = `<span class="race-n"></span><span class="race-b"><i></i></span><span class="race-v">0</span>`;
    r.querySelector<HTMLElement>('.race-n')!.textContent = name;
    r.style.transform = `translateY(${i * rowH}px)`; el.appendChild(r); return r;
  });
  el.style.height = `${n * rowH + 26}px`;
  const draw = (fi: number) => {
    const f = data.frames[fi]!;
    const order = f.v.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    order.forEach(([v, i], pos) => {
      const r = rows[i]!;
      r.style.transform = `translateY(${pos * rowH}px)`;
      r.querySelector<HTMLElement>('i')!.style.width = `${(v / max) * 100}%`;
      r.querySelector<HTMLElement>('.race-v')!.textContent = fmt(v);
      r.classList.toggle('lead', pos === 0 && v > 0);
    });
    if (label) label.textContent = f.label;
  };
  if (api.RM) { draw(data.frames.length - 1); return; }
  draw(0);
  data.frames.forEach((_, fi) => { if (fi) api.later(() => { draw(fi); api.sfx('tick'); }, 300 + fi * 950); });
}

/** F26 순위표 — 표가 위에서부터 내려가다 내 줄에서 멈춘다. */
function rankScroll(el: HTMLElement, api: FxApi) {
  const list = el.querySelector<HTMLElement>('.rk-list'), me = el.querySelector<HTMLElement>('.rk-me');
  if (!list || !me) return;
  const target = Math.max(0, me.offsetTop - el.clientHeight / 2 + me.offsetHeight / 2);
  list.style.transition = 'none'; list.style.transform = 'translateY(0)';
  if (api.RM) { list.style.transform = `translateY(-${target}px)`; return; }
  api.later(() => { list.style.transition = 'transform 2.2s cubic-bezier(.3,.1,.2,1)'; list.style.transform = `translateY(-${target}px)`; }, 350);
  api.later(() => { me.classList.add('hit'); api.sfx('ok'); }, 2500);
}

/** F17 도감 칸 채우기 — 칸이 하나씩 켜진다. */
function grid(el: HTMLElement, api: FxApi) {
  const cells = [...el.querySelectorAll<HTMLElement>('.gd-c')];
  cells.forEach((c) => c.classList.remove('on'));
  const total = api.RM ? 0 : 1600;
  cells.forEach((c, i) => api.later(() => c.classList.add('on'), api.RM ? 0 : 200 + (i / cells.length) * total));
  const done = el.querySelector<HTMLElement>('.gd-done');
  if (done) { done.classList.remove('in'); api.later(() => { done.classList.add('in'); api.sfx('ok'); }, api.RM ? 0 : total + 300); }
}

/** F14 영수증 — 줄이 한 줄씩 찍혀 나온다. */
function receipt(el: HTMLElement, api: FxApi) {
  const lines = [...el.querySelectorAll<HTMLElement>('.rl')];
  lines.forEach((l) => l.classList.remove('in'));
  lines.forEach((l, i) => api.later(() => { l.classList.add('in'); if (i < lines.length - 1) api.sfx('tick'); }, api.RM ? 0 : 300 + i * 380));
}

/** F21 아바타 갤러리 — 한 장씩 돌아간다. 카드를 벗어나면(연결 끊김) 멈춘다. */
function gallery(el: HTMLElement, api: FxApi) {
  const imgs = [...el.querySelectorAll<HTMLElement>('.gl-i')];
  if (imgs.length < 2) { imgs[0]?.classList.add('on'); return; }
  let i = 0;
  const card = el.closest('.card');
  const tick = () => {
    if (!card?.classList.contains('on')) return;
    imgs.forEach((x, k) => x.classList.toggle('on', k === i));
    i = (i + 1) % imgs.length;
    api.later(tick, 750);
  };
  tick();
}

/** F22 강화 결과 재현 — 게이지가 차고 번쩍이며 결과 숫자가 튀어나온다. */
function enhReplay(el: HTMLElement, api: FxApi) {
  el.classList.remove('go', 'done');
  void el.offsetWidth;
  if (api.RM) { el.classList.add('done'); return; }
  api.later(() => el.classList.add('go'), 200);
  api.later(() => { el.classList.add('done'); api.sfx('jackpot'); api.confetti(90); }, 1700);
}

const ENTER: [string, (el: HTMLElement, api: FxApi) => void][] = [
  ['[data-slot]', slot],
  ['[data-race]', race],
  ['[data-rank]', rankScroll],
  ['[data-grid]', grid],
  ['[data-receipt]', receipt],
  ['[data-gallery]', gallery],
  ['[data-enh]', enhReplay],
];

export function fxEnter(card: HTMLElement, api: FxApi) {
  for (const [sel, f] of ENTER) card.querySelectorAll<HTMLElement>(sel).forEach((el) => f(el, api));
}

/** F9 직접 강화해 보기 — 그날 확률로 눌러 본다. 1번 / 100번 묶음. */
function tryEnhance(box: HTMLElement, times: number, api: FxApi) {
  const bp = Number(box.dataset.try ?? '0');
  const nEl = box.querySelector<HTMLElement>('.try-n'), msg = box.querySelector<HTMLElement>('.try-msg');
  if (box.dataset.won === '1') return;
  let n = Number(box.dataset.n ?? '0'), won = false;
  for (let i = 0; i < times; i++) {
    n++;
    if (crypto.getRandomValues(new Uint32Array(1))[0]! % 10000 < bp) { won = true; break; }
  }
  box.dataset.n = String(n);
  if (nEl) nEl.textContent = fmt(n);
  box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
  if (won) {
    box.dataset.won = '1'; box.classList.add('won');
    if (msg) msg.textContent = `${fmt(n)}번 만에 성공했어요!`;
    api.sfx('jackpot'); api.confetti(100);
  } else {
    if (msg) msg.textContent = n < 50 ? '아직이에요. 더 눌러 볼까요?' : n < 1000 ? `${fmt(n)}번째도 실패. 원래 이래요.` : `${fmt(n)}번. 이 확률을 뚫은 거예요.`;
    api.sfx('hit');
  }
}

/** 누름 처리 — 형식 요소를 눌렀으면 true(카드 넘김을 막는다). */
export function fxClick(t: HTMLElement, api: FxApi): boolean {
  const opt = t.closest<HTMLElement>('[data-opt]');
  if (opt) {
    const q = opt.closest<HTMLElement>('[data-quiz]');
    if (!q || q.dataset.done === '1') return true;
    q.dataset.done = '1';
    const ans = q.dataset.quiz ?? '';
    const ok = opt.dataset.opt === ans;
    q.querySelectorAll<HTMLElement>('[data-opt]').forEach((o) => {
      if (o.dataset.opt === ans) o.classList.add('ok');
      else if (o === opt) o.classList.add('ng');
      else o.classList.add('dim');
    });
    q.classList.add('answered');
    const head = q.querySelector<HTMLElement>('.qz-head');
    if (head) head.textContent = ok ? '맞았어요!' : '아쉬워요, 정답은 초록색이에요';
    q.querySelectorAll<HTMLElement>('.qz-reveal').forEach((r, i) => api.later(() => r.classList.add('in'), 150 + i * 120));
    api.sfx(ok ? 'ok' : 'ng');
    if (ok) api.confetti(40);
    return true;
  }
  const tr = t.closest<HTMLElement>('[data-try-go]');
  if (tr) {
    const box = tr.closest<HTMLElement>('[data-try]');
    if (box) tryEnhance(box, Number(tr.dataset.tryGo ?? '1'), api);
    return true;
  }
  const re = t.closest<HTMLElement>('[data-enh-again]');
  if (re) {
    const box = re.closest<HTMLElement>('.card')?.querySelector<HTMLElement>('[data-enh]');
    if (box) enhReplay(box, api);
    return true;
  }
  const sh = t.closest<HTMLElement>('[data-share]');
  if (sh) { void shareCard(sh); return true; }
  return false;
}

/** F24 공유 카드 — 내 대표 숫자를 캔버스 한 장으로 그려 공유(되면) 또는 저장한다. */
async function shareCard(btn: HTMLElement) {
  let d: { nick: string; rows: [string, string][] };
  try { d = JSON.parse(btn.dataset.share ?? ''); } catch { return; }
  const W = 720, H = 960, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  if (!c) return;
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a2416'); g.addColorStop(0.6, '#151518'); g.addColorStop(1, '#101012');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(252,211,77,.45)'; c.lineWidth = 3; c.strokeRect(28, 28, W - 56, H - 56);
  const font = (w: number, s: number) => `${w} ${s}px "Pretendard","Apple SD Gothic Neo","Noto Sans KR",sans-serif`;
  c.textAlign = 'center';
  c.fillStyle = '#fcd34d'; c.font = font(800, 26); c.fillText('인생강화 2026 결산', W / 2, 110);
  c.fillStyle = '#ffffff'; c.font = font(900, 64); c.fillText(d.nick, W / 2, 200);
  c.textAlign = 'left';
  d.rows.slice(0, 6).forEach(([l, v], i) => {
    const y = 300 + i * 100;
    c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(70, y - 52, W - 140, 80);
    c.fillStyle = 'rgba(255,255,255,.7)'; c.font = font(600, 26); c.fillText(l, 100, y);
    c.fillStyle = '#ffffff'; c.font = font(900, 36); c.textAlign = 'right'; c.fillText(v, W - 100, y + 4); c.textAlign = 'left';
  });
  c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,.45)'; c.font = font(600, 22); c.fillText('ganghwa.app', W / 2, H - 70);
  const blob: Blob | null = await new Promise((r) => cv.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'insaeng-2026.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  try {
    if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: '인생강화 2026 결산' }); return; }
  } catch { /* 공유 취소 */ return; }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'insaeng-2026.png'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
