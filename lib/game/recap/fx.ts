// 2026 결산 카드 형식별 연출 — 앱(RecapPlayer)과 시안 아티팩트가 같은 코드를 쓴다(브라우저 DOM만 사용, React·서버 의존 없음).
// 카드 HTML은 data-* 속성으로 형식을 고르고, 여기서 진입 연출(enter)과 누름 처리(click)를 붙인다.
// 직접 강화해 보기(F9)·연속 도전의 확률 굴림은 보상 없는 놀이용 화면 연출이라 클라이언트 난수를 쓴다(게임 판정과 무관).
import { josa } from 'josa';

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
  const step = Number(el.dataset.ms ?? '950');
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
  data.frames.forEach((_, fi) => { if (fi) api.later(() => { draw(fi); if (step >= 300 || fi % 5 === 0) api.sfx('tick'); }, 300 + fi * step); });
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

/** 1분 다시 보기 — 정해진 시간 동안 숫자가 오르고 불꽃이 튄다(초시계 0→60). */
function ticker(el: HTMLElement, api: FxApi) {
  const to = Number(el.dataset.tick ?? '0'), ms = Number(el.dataset.ms ?? '6000');
  const num = el.querySelector<HTMLElement>('.tk-n'), sec = el.querySelector<HTMLElement>('.tk-s'), arc = el.querySelector<HTMLElement>('.tk-arc'), sky = el.querySelector<HTMLElement>('.tk-sky');
  const card = el.closest('.card');
  if (api.RM) { if (num) num.textContent = fmt(to); if (sec) sec.textContent = '60'; return; }
  const t0 = performance.now();
  let last = 0;
  const frame = () => {
    if (!card?.classList.contains('on')) return;
    const p = Math.min(1, (performance.now() - t0) / ms);
    const v = Math.round(to * p);
    if (num) num.textContent = fmt(v);
    if (sec) sec.textContent = String(Math.floor(p * 60)).padStart(2, '0');
    if (arc) arc.style.setProperty('--p', String(p));
    if (sky && v > last) {
      for (let k = 0; k < Math.min(4, v - last); k++) {
        const d = document.createElement('i'); d.className = 'tk-spark';
        d.style.left = `${8 + Math.random() * 84}%`; d.style.animationDuration = `${500 + Math.random() * 500}ms`;
        sky.appendChild(d); setTimeout(() => d.remove(), 1100);
      }
      if (Math.random() < 0.25) api.sfx('tick');
    }
    last = v;
    if (p < 1) requestAnimationFrame(frame); else { el.classList.add('done'); api.sfx('ok'); }
  };
  requestAnimationFrame(frame);
}

/** 보여 주기 단계 — 처음 한 장만 보이고, 버튼으로 다음 장을 넘긴다. */
function steps(el: HTMLElement) {
  const sp = [...el.querySelectorAll<HTMLElement>('.sp')];
  el.dataset.i = '0';
  sp.forEach((x, i) => x.classList.toggle('in', i === 0));
  const c = el.querySelector<HTMLElement>('.sp-c');
  if (c) c.textContent = `1 / ${sp.length}`;
}

/** 기록 순서대로 점수 오르기 — 실제 있었던 순서로 한 점씩 더하고 줄다리기 막대를 옮긴다. ev = [[a쪽 득점?, 날짜 글], ...]. */
function score(el: HTMLElement, api: FxApi) {
  let ev: [number, string][];
  try { ev = JSON.parse(el.dataset.score ?? ''); } catch { return; }
  const ms = Number(el.dataset.ms ?? '650');
  const A = el.querySelector<HTMLElement>('.sc-a'), B = el.querySelector<HTMLElement>('.sc-b');
  const L = el.querySelector<HTMLElement>('.sc-l'), bar = el.querySelector<HTMLElement>('.sc-bar');
  const log = el.querySelector<HTMLElement>('.sc-log');
  const card = el.closest('.card');
  const draw = (k: number) => {
    let a = 0, b = 0;
    for (let i = 0; i < k; i++) if (ev[i]![0]) a++; else b++;
    if (A) A.textContent = String(a);
    if (B) B.textContent = String(b);
    // data-start: 첫 점이 나기 전 막대 위치(%). 첫 득점 쪽으로 미리 차 있으면 시작 순간 막대가 튀지 않는다.
    if (bar) bar.style.width = `${a + b ? (a / (a + b)) * 100 : Number(el.dataset.start ?? '50')}%`;
    if (L) L.textContent = k ? ev[k - 1]![1] : '';
    if (log) log.querySelectorAll<HTMLElement>('i').forEach((d, i) => d.classList.toggle('on', i < k));
  };
  if (log) log.innerHTML = ev.map((e) => `<i class="${e[0] ? 'a' : 'b'}"></i>`).join('');
  if (api.RM) { draw(ev.length); el.classList.add('done'); return; }
  el.classList.remove('done');
  draw(0);
  ev.forEach((e, i) => api.later(() => {
    if (!card?.classList.contains('on')) return;
    draw(i + 1);
    const hit = e[0] ? A : B;
    hit?.classList.remove('pop'); void hit?.offsetWidth; hit?.classList.add('pop');
    if (ms >= 300 || i % 6 === 0) api.sfx('tick');
    if (i === ev.length - 1) { el.classList.add('done'); api.sfx('ok'); }
  }, 500 + i * ms));
}

/** 점령전 한 판 다시 보기 — 실제 전투 기록(finale.events)대로 공격자·대상·피해·탈락을 차례로 보여 준다. */
function fight(el: HTMLElement, api: FxApi) {
  type U = { n: string; g: number; av: string; hp: number };
  let d: { u: U[]; ev: [number, number, number, number][]; alive: [number, number]; names: [string, string]; end: string };
  try { d = JSON.parse(el.dataset.fight ?? ''); } catch { return; }
  const ms = Number(el.dataset.ms ?? '520');
  const card = el.closest('.card');
  const q = (s: string) => el.querySelector<HTMLElement>(s);
  const side = (k: 'l' | 'r', u: U, hp: number, dmg?: number) => {
    const box = q(`.fg-${k}`); if (!box) return;
    box.querySelector<HTMLImageElement>('img')!.src = u.av;
    box.querySelector<HTMLElement>('.fg-n')!.textContent = u.n;
    box.querySelector<HTMLElement>('.fg-g')!.textContent = d.names[u.g]!;
    const p = Math.max(0, Math.min(100, (hp / u.hp) * 100));
    box.querySelector<HTMLElement>('.fg-hp i')!.style.width = `${p}%`;
    box.classList.toggle('out', hp <= 0);
    box.classList.remove('hit', 'lunge'); void box.offsetWidth;
    if (dmg != null) {
      box.classList.add('hit');
      const f = document.createElement('b'); f.className = 'fg-dmg'; f.textContent = `-${fmt(dmg)}`;
      box.appendChild(f); setTimeout(() => f.remove(), 800);
    } else box.classList.add('lunge');
  };
  const alive: [number, number] = [d.alive[0], d.alive[1]];
  const cnt = () => { const c = q('.fg-c'); if (c) c.textContent = `${alive[0]} : ${alive[1]}`; };
  const endEl = q('.fg-end');
  endEl?.classList.remove('in');
  if (api.RM) { alive[0] = d.alive[0]; alive[1] = d.alive[1]; for (const e of d.ev) if (e[3] <= 0) alive[d.u[e[1]]!.g]!--; cnt(); endEl?.classList.add('in'); return; }
  cnt();
  const hp = d.u.map((u) => u.hp);
  d.ev.forEach((e, i) => api.later(() => {
    if (!card?.classList.contains('on')) return;
    const [a, t, dmg, after] = e;
    hp[t] = after;
    side('l', d.u[a]!, hp[a]!);
    side('r', d.u[t]!, after, dmg);
    if (after <= 0) { alive[d.u[t]!.g]!--; cnt(); api.sfx('hit'); } else if (i % 3 === 0) api.sfx('tick');
    if (i === d.ev.length - 1) api.later(() => { endEl?.classList.add('in'); api.sfx('jackpot'); }, ms + 200);
  }, 400 + i * ms));
}


// ── 2부 시상 연출 4종(방향 고르기 시안) ──

/** 무대 — 막이 닫힌 채로 시작. 누르면 북소리 뒤 막이 열린다. */
function stage(el: HTMLElement) {
  el.classList.remove('drum', 'open');
  el.querySelectorAll<HTMLElement>('.stg-l').forEach((l) => l.classList.remove('in'));
}
function stageGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('drum') || el.classList.contains('open')) return;
  el.classList.add('drum');
  const roll = api.RM ? 0 : 1500;
  for (let t = 0; t < roll; t += 95) api.later(() => api.sfx('tick'), t);
  api.later(() => { el.classList.add('open'); api.sfx('jackpot'); api.confetti(120); }, roll);
  el.querySelectorAll<HTMLElement>('.stg-l').forEach((l, i) => api.later(() => l.classList.add('in'), roll + 700 + i * 380));
}

/** 후보 지목 — 빛이 후보 사이를 돌다 수상자에서 멈춘다. */
function nom(el: HTMLElement) {
  el.classList.remove('done', 'run');
  el.querySelectorAll<HTMLElement>('.nm-c').forEach((c) => c.classList.remove('hot', 'win', 'out'));
  el.querySelectorAll<HTMLElement>('.nm-r').forEach((r) => r.classList.remove('in'));
}
function nomGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('run') || el.classList.contains('done')) return;
  el.classList.add('run');
  const cs = [...el.querySelectorAll<HTMLElement>('.nm-c')], win = Number(el.dataset.nom ?? '0');
  const hops = api.RM ? 0 : cs.length * 3 + win + 1;
  let t = 0;
  for (let k = 0; k < hops; k++) {
    t += 70 + Math.pow(k / Math.max(1, hops), 3) * 520;
    const i = k % cs.length;
    api.later(() => { cs.forEach((c, j) => c.classList.toggle('hot', j === i)); api.sfx('tick'); }, t);
  }
  api.later(() => {
    cs.forEach((c, j) => { c.classList.remove('hot'); c.classList.add(j === win ? 'win' : 'out'); });
    el.classList.add('done'); api.sfx('jackpot'); api.confetti(100);
  }, t + 380);
  el.querySelectorAll<HTMLElement>('.nm-r').forEach((r, i) => api.later(() => r.classList.add('in'), t + 900 + i * 300));
}

/** 수상 카드 — 뒤집으면 앞면, 앞면은 손가락을 따라 기울며 빛이 흐른다. */
function holo(el: HTMLElement) {
  el.classList.remove('open', 'fresh');
  const c = el.querySelector<HTMLElement>('.ho-card');
  if (c) { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); }
  if (el.dataset.bound === '1') return;
  el.dataset.bound = '1';
  el.addEventListener('pointermove', (ev) => {
    if (!el.classList.contains('open') || !c) return;
    const r = c.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
    c.style.setProperty('--ry', `${(px - 0.5) * 22}deg`); c.style.setProperty('--rx', `${(0.5 - py) * 18}deg`);
    c.style.setProperty('--hx', `${px * 100}%`); c.style.setProperty('--hy', `${py * 100}%`);
  });
  el.addEventListener('pointerleave', () => { c?.style.setProperty('--rx', '0deg'); c?.style.setProperty('--ry', '0deg'); });
}
function holoGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('open')) return;
  el.classList.add('open', 'fresh'); api.sfx('jackpot');
  api.later(() => api.confetti(70), 450);
  api.later(() => el.classList.remove('fresh'), 950);
}

/** 사회자 — 말풍선이 하나씩 나오고 마지막에 수상자가 무대에 오른다. */
function talk(el: HTMLElement, api: FxApi) {
  el.dataset.i = '0';
  const bs = [...el.querySelectorAll<HTMLElement>('.tk-b')];
  bs.forEach((b) => b.classList.remove('in', 'typing'));
  el.classList.remove('done');
  if (bs[0]) api.later(() => bs[0]!.classList.add('in'), 250);
}
function talkGo(el: HTMLElement, api: FxApi) {
  const bs = [...el.querySelectorAll<HTMLElement>('.tk-b')];
  const i = Number(el.dataset.i ?? '0') + 1;
  if (i >= bs.length) return;
  el.dataset.i = String(i);
  const b = bs[i]!, last = i === bs.length - 1;
  b.classList.add('typing');
  api.later(() => {
    b.classList.remove('typing'); b.classList.add('in');
    if (last) { el.classList.add('done'); api.sfx('jackpot'); api.confetti(110); } else api.sfx('page');
    b.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, api.RM ? 0 : last ? 1300 : 650);
}


// ── 후보 발표 5종 — 수치는 발표 뒤에만 보인다 ──

/** 후보 카드 뒤집기 — 낮은 순서부터 한 장씩 뒤집고 수상자는 마지막. */
function nflip(el: HTMLElement) {
  el.classList.remove('run', 'done');
  el.querySelectorAll<HTMLElement>('.nf-c').forEach((c) => c.classList.remove('open', 'win', 'out'));
  el.querySelectorAll<HTMLElement>('.nm-r').forEach((r) => r.classList.remove('in'));
}
function nflipGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('run')) return;
  el.classList.add('run');
  const cs = [...el.querySelectorAll<HTMLElement>('.nf-c')];
  const order = (el.dataset.nf ?? '').split(',').map(Number);
  const win = order[order.length - 1]!;
  order.forEach((i, k) => {
    const last = k === order.length - 1;
    api.later(() => {
      cs[i]?.classList.add('open');
      if (last) {
        cs.forEach((c, j) => c.classList.add(j === win ? 'win' : 'out')); el.classList.add('done'); api.sfx('jackpot'); api.confetti(110);
        el.querySelectorAll<HTMLElement>('.nm-r').forEach((r) => api.later(() => r.classList.add('in'), 700));
      }
      else api.sfx('ok');
    }, api.RM ? 0 : (last ? 900 : 0) + 500 + k * 1100);
  });
}

/** 봉투 — 후보는 이름만, 봉투를 열면 수상자와 모두의 기록. */
function nenv(el: HTMLElement) {
  el.classList.remove('open', 'done');
  el.querySelectorAll<HTMLElement>('.nm-c').forEach((c) => c.classList.remove('win', 'out'));
}
function nenvGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('open')) return;
  el.classList.add('open'); api.sfx('page');
  const win = Number(el.dataset.nenv ?? '0');
  api.later(() => {
    el.querySelectorAll<HTMLElement>('.nm-c').forEach((c, j) => c.classList.add(j === win ? 'win' : 'out'));
    el.classList.add('done'); api.sfx('jackpot'); api.confetti(100);
  }, api.RM ? 0 : 1100);
}

/** 단상 — 누를 때마다 3위·2위·1위 순서로 오른다. */
function pod(el: HTMLElement) {
  el.dataset.i = '0'; el.classList.remove('done');
  el.querySelectorAll<HTMLElement>('.pd-s').forEach((c) => c.classList.remove('in'));
}
function podGo(el: HTMLElement, api: FxApi) {
  const ss = [...el.querySelectorAll<HTMLElement>('.pd-s')].sort((a, b) => Number(a.dataset.k) - Number(b.dataset.k));
  const i = Number(el.dataset.i ?? '0');
  if (i >= ss.length) return;
  ss[i]!.classList.add('in'); el.dataset.i = String(i + 1);
  if (i === ss.length - 1) { el.classList.add('done'); api.sfx('jackpot'); api.confetti(110); } else api.sfx('ok');
}

/** 얼굴 슬롯 — 후보 얼굴이 돌다가 수상자에서 멈춘다. */
function nslot(el: HTMLElement) {
  el.classList.remove('run', 'done');
  const st = el.querySelector<HTMLElement>('.ns-s');
  if (st) { st.style.transition = 'none'; st.style.transform = 'translateY(0)'; }
}
function nslotGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('run')) return;
  el.classList.add('run');
  const st = el.querySelector<HTMLElement>('.ns-s'), n = Number(el.dataset.n ?? '3'), win = Number(el.dataset.nslot ?? '0');
  const h = el.querySelector<HTMLElement>('.ns-w')?.clientHeight ?? 150;
  const stop = n * 6 + win, dur = api.RM ? 0 : 3200;
  if (st) { void st.offsetWidth; st.style.transition = `transform ${dur}ms cubic-bezier(.12,.75,.15,1)`; st.style.transform = `translateY(-${stop * h}px)`; }
  for (let t = 0; t < dur * 0.8; t += 70 + t / 14) api.later(() => api.sfx('tick'), t);
  api.later(() => { el.classList.add('done'); api.sfx('jackpot'); api.confetti(100); }, dur + 150);
}


// ── 실루엣 발표 4종(조명 빔은 후보 지목 nom + .beam) ──

/** 골라 보기 — 이름도 가린 실루엣 셋 중 하나를 누르면 정체가 드러난다. */
function sq(el: HTMLElement) {
  el.classList.remove('done');
  el.querySelectorAll<HTMLElement>('.nm-c').forEach((c) => c.classList.remove('win', 'out', 'pick'));
  el.querySelectorAll<HTMLElement>('.nm-r').forEach((r) => r.classList.remove('in'));
}
function sqGo(el: HTMLElement, tile: HTMLElement, api: FxApi) {
  if (el.classList.contains('done')) return;
  const cs = [...el.querySelectorAll<HTMLElement>('.nm-c')], win = Number(el.dataset.sq ?? '0'), me = cs.indexOf(tile);
  if (me < 0) return;
  tile.classList.add('pick'); el.classList.add('done');
  cs.forEach((c, j) => c.classList.add(j === win ? 'win' : 'out'));
  const ok = me === win;
  const head = el.querySelector<HTMLElement>('.sq-h'), nm = cs[win]?.dataset.nick ?? '';
  if (head) head.textContent = ok ? '맞았어요!' : josa(`아쉬워요. 정답은 ${nm}#{이에요}`);
  api.sfx(ok ? 'jackpot' : 'ng'); api.confetti(ok ? 110 : 60);
  el.querySelectorAll<HTMLElement>('.nm-r').forEach((r, i) => api.later(() => r.classList.add('in'), 600 + i * 250));
}

/** 힌트 — 누를 때마다 힌트 한 줄, 실루엣이 조금씩 밝아지고 마지막에 정체. */
function hint(el: HTMLElement) {
  el.dataset.i = '0'; el.classList.remove('done');
  el.querySelectorAll<HTMLElement>('.hn-l').forEach((l) => l.classList.remove('in'));
  el.style.setProperty('--lv', '0');
}
function hintGo(el: HTMLElement, api: FxApi) {
  const ls = [...el.querySelectorAll<HTMLElement>('.hn-l')];
  const i = Number(el.dataset.i ?? '0');
  if (i < ls.length) {
    ls[i]!.classList.add('in'); el.dataset.i = String(i + 1);
    el.style.setProperty('--lv', String((i + 1) / (ls.length + 1)));
    api.sfx('ok'); return;
  }
  el.classList.add('done'); el.style.setProperty('--lv', '1'); api.sfx('jackpot'); api.confetti(110);
}

/** 그림자 극장 — 불 켜진 창호지 뒤 그림자 셋, 누르면 창호지가 걷힌다. */
function shadow(el: HTMLElement) {
  el.classList.remove('open', 'done');
}
function shadowGo(el: HTMLElement, api: FxApi) {
  if (el.classList.contains('open')) return;
  el.classList.add('open'); api.sfx('page');
  api.later(() => { el.classList.add('done'); api.sfx('jackpot'); api.confetti(110); }, api.RM ? 0 : 1300);
}

/** 한 명씩 퇴장 — 누를 때마다 한 사람이 기록과 함께 물러나고, 남은 한 사람에게 빛. */
function elim(el: HTMLElement) {
  el.dataset.i = '0'; el.classList.remove('done');
  el.querySelectorAll<HTMLElement>('.nm-c').forEach((c) => c.classList.remove('gone', 'win'));
}
function elimGo(el: HTMLElement, api: FxApi) {
  const cs = [...el.querySelectorAll<HTMLElement>('.nm-c')];
  const order = (el.dataset.elim ?? '').split(',').map(Number);
  const i = Number(el.dataset.i ?? '0');
  if (i >= order.length) return;
  el.dataset.i = String(i + 1);
  const last = i === order.length - 1;
  if (last) { cs[order[i]!]?.classList.add('win'); el.classList.add('done'); api.sfx('jackpot'); api.confetti(110); }
  else { cs[order[i]!]?.classList.add('gone'); api.sfx('ng'); }
}


// ── 이야기 발표 — 문장이 차례로 나오고, 누르면 실루엣이 정체를 드러낸다 ──
function tale(el: HTMLElement, api: FxApi) {
  el.classList.remove('done', 'told');
  const ls = [...el.querySelectorAll<HTMLElement>('.tl-l')];
  ls.forEach((l) => l.classList.remove('in'));
  if (el.dataset.tale === 'tap') return;
  ls.forEach((l, i) => api.later(() => { l.classList.add('in'); if (i === ls.length - 1) el.classList.add('told'); }, api.RM ? 0 : 500 + i * 1500));
}
function taleGo(el: HTMLElement, api: FxApi) {
  const ls = [...el.querySelectorAll<HTMLElement>('.tl-l')];
  const next = ls.find((l) => !l.classList.contains('in'));
  if (next) { next.classList.add('in'); if (next === ls[ls.length - 1]) el.classList.add('told'); api.sfx('page'); return; }
  el.classList.add('done'); api.sfx('jackpot'); api.confetti(90);
}

const ENTER: [string, (el: HTMLElement, api: FxApi) => void][] = [
  ['[data-tale]', tale],
  ['[data-sq]', sq],
  ['[data-hint]', hint],
  ['[data-shadow]', shadow],
  ['[data-elim]', elim],
  ['[data-nf]', nflip],
  ['[data-nenv]', nenv],
  ['[data-pod]', pod],
  ['[data-nslot]', nslot],
  ['[data-stage]', stage],
  ['[data-nom]', nom],
  ['[data-holo]', holo],
  ['[data-talk]', talk],
  ['[data-score]', score],
  ['[data-fight]', fight],
  ['[data-tick]', ticker],
  ['[data-steps]', steps],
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
    if (msg) msg.textContent = n < 50 ? '아직이에요. 더 강화해 볼까요?' : n < 1000 ? `${fmt(n)}번째도 실패. 원래 이래요.` : `${fmt(n)}번. 이 확률을 뚫은 거예요.`;
    api.sfx('hit');
  }
}

/** 손 빠르기 — 5초 동안 누른 횟수를 센다. 다 끝나면 그 1분과 견준다. */
function rush(box: HTMLElement, api: FxApi) {
  if (!box || box.dataset.state === 'done') return;
  const nEl = box.querySelector<HTMLElement>('.rs-n'), msg = box.querySelector<HTMLElement>('.rs-msg'), bar = box.querySelector<HTMLElement>('.rs-bar i');
  const ref = Number(box.dataset.rush ?? '0'), secs = 5;
  if (box.dataset.state !== 'run') {
    box.dataset.state = 'run'; box.dataset.n = '0';
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / (secs * 1000));
      if (bar) bar.style.width = `${(1 - p) * 100}%`;
      if (p < 1) { requestAnimationFrame(tick); return; }
      box.dataset.state = 'done';
      const n = Number(box.dataset.n ?? '0');
      const per = ref / 60;
      if (msg) msg.textContent = `5초에 ${fmt(n)}번. 그 1분 동안은 1초에 ${per.toFixed(0)}번씩, 5초면 ${fmt(per * 5)}번이었어요.`;
      api.sfx('ok');
    };
    requestAnimationFrame(tick);
  }
  const n = Number(box.dataset.n ?? '0') + 1;
  box.dataset.n = String(n);
  if (nEl) nEl.textContent = fmt(n);
  box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
  api.sfx('hit');
}

/** 연속 성공 도전 — 실패가 나올 때까지 몇 번 이어지나. */
function streak(box: HTMLElement, api: FxApi) {
  if (!box) return;
  const bp = Number(box.dataset.streak ?? '7000');
  const nEl = box.querySelector<HTMLElement>('.sk-n'), msg = box.querySelector<HTMLElement>('.sk-msg'), dots = box.querySelector<HTMLElement>('.sk-dots');
  const best = Number(box.dataset.best ?? '0');
  if (box.dataset.over === '1') { box.dataset.over = '0'; box.dataset.n = '0'; if (dots) dots.innerHTML = ''; }
  const ok = crypto.getRandomValues(new Uint32Array(1))[0]! % 10000 < bp;
  let n = Number(box.dataset.n ?? '0');
  const d = document.createElement('i'); d.className = ok ? 'ok' : 'ng'; dots?.appendChild(d);
  if (ok) {
    n++; box.dataset.n = String(n);
    if (nEl) nEl.textContent = String(n);
    if (msg) msg.textContent = n >= 10 ? `${n}연속! 계속 가 볼까요?` : '성공! 한 번 더';
    api.sfx('ok');
  } else {
    box.dataset.over = '1';
    if (msg) msg.textContent = `${n}연속에서 멈췄어요. ${best}연속은 이런 걸 ${best}번 이어 간 거예요. 다시 하려면 한 번 더 누르세요.`;
    api.sfx('ng');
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
    const right = q.querySelector<HTMLElement>(`[data-opt="${ans}"]`)?.dataset.label ?? '';
    if (head) head.textContent = ok ? '맞았어요!' : right ? josa(`아쉬워요. 정답은 '${right}'#{이에요}`) : '아쉬워요';
    q.querySelectorAll<HTMLElement>('.qz-reveal').forEach((r, i) => api.later(() => r.classList.add('in'), 150 + i * 120));
    api.sfx(ok ? 'ok' : 'ng');
    if (ok) api.confetti(40);
    return true;
  }
  const rg = t.closest<HTMLElement>('[data-rush-go]');
  if (rg) { rush(rg.closest<HTMLElement>('[data-rush]')!, api); return true; }
  const sk = t.closest<HTMLElement>('[data-streak-go]');
  if (sk) { streak(sk.closest<HTMLElement>('[data-streak]')!, api); return true; }
  const nx = t.closest<HTMLElement>('[data-sp-next]');
  if (nx) {
    const box = nx.closest<HTMLElement>('[data-steps]');
    if (box) {
      const sp = [...box.querySelectorAll<HTMLElement>('.sp')];
      const i = (Number(box.dataset.i ?? '0') + 1) % sp.length;
      box.dataset.i = String(i);
      sp.forEach((x, k) => x.classList.toggle('in', k === i));
      const c = box.querySelector<HTMLElement>('.sp-c');
      if (c) c.textContent = `${i + 1} / ${sp.length}`;
      api.sfx('page');
    }
    return true;
  }
  const tlx = t.closest<HTMLElement>('[data-tale]');
  if (tlx) { if (tlx.classList.contains('done')) return false; taleGo(tlx, api); return true; }
  const sqx = t.closest<HTMLElement>('[data-sq]');
  if (sqx) { if (sqx.classList.contains('done')) return false; const tile = t.closest<HTMLElement>('.nm-c'); if (tile) sqGo(sqx, tile, api); return true; }
  const hn = t.closest<HTMLElement>('[data-hint]');
  if (hn) { if (hn.classList.contains('done')) return false; hintGo(hn, api); return true; }
  const shx = t.closest<HTMLElement>('[data-shadow]');
  if (shx) { if (shx.classList.contains('done')) return false; shadowGo(shx, api); return true; }
  const elx = t.closest<HTMLElement>('[data-elim]');
  if (elx) { if (elx.classList.contains('done')) return false; elimGo(elx, api); return true; }
  const nfx = t.closest<HTMLElement>('[data-nf]');
  if (nfx) { if (nfx.classList.contains('done')) return false; nflipGo(nfx, api); return true; }
  const nev = t.closest<HTMLElement>('[data-nenv]');
  if (nev) { if (nev.classList.contains('done')) return false; if (t.closest('.ne-env')) nenvGo(nev, api); return true; }
  const pd = t.closest<HTMLElement>('[data-pod]');
  if (pd) { if (pd.classList.contains('done')) return false; podGo(pd, api); return true; }
  const nsl = t.closest<HTMLElement>('[data-nslot]');
  if (nsl) { if (nsl.classList.contains('done')) return false; nslotGo(nsl, api); return true; }
  const sg = t.closest<HTMLElement>('[data-stage]');
  if (sg) { if (sg.classList.contains('open')) return false; stageGo(sg, api); return true; }
  const nm = t.closest<HTMLElement>('[data-nom]');
  if (nm) { if (nm.classList.contains('done')) return false; nomGo(nm, api); return true; }
  const ho = t.closest<HTMLElement>('[data-holo]');
  if (ho) { holoGo(ho, api); return true; }
  const tk = t.closest<HTMLElement>('[data-talk]');
  if (tk) { if (tk.classList.contains('done')) return false; talkGo(tk, api); return true; }
  const fl = t.closest<HTMLElement>('[data-flip]');
  if (fl) {
    if (!fl.classList.contains('open')) { fl.classList.add('open'); api.sfx('jackpot'); if (fl.dataset.flip === 'big') api.confetti(80); }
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
