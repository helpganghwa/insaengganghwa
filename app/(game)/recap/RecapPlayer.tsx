'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { bgmEnabled, playBgm, stopBgm } from '@/lib/audio/bgm';
import type { RecapCard } from '@/lib/game/recap/cards';
import { esc } from '@/lib/game/recap/cards-esc';

import './recap.css';

const POS_KEY = 'recap2026:pos';
const SND_KEY = 'recap2026:sound';

function cardHtml(c: RecapCard): string {
  const hero = c.hero
    ? `<div class="hero-wrap" style="height:${esc(c.hero.h)}"><img src="${esc(c.hero.src)}" alt="" class="hero" style="object-position:${esc(c.hero.pos)}"><div class="hero-fade"></div></div>`
    : '';
  return `<section class="card${c.hero ? ' has-hero' : ''}" data-part="${esc(c.part)}"${c.confetti ? ' data-confetti="1"' : ''} style="background:${esc(c.bg)};background-color:#151518">${hero}<div class="body">${c.html}</div></section>`;
}

const PART_LABEL: Record<string, string> = { '1부': '1부 대륙', '2부': '2부 시상식', '3부': '3부 나의 2026' };

/**
 * 결산 카드 넘김 화면 — 시안(player11.js)을 그대로 옮긴 것.
 * 카드는 서버가 만든 HTML 문자열(동적 값은 서버에서 이스케이프 완료)이라 DOM을 직접 다룬다.
 */
export function RecapPlayer({ cards }: { cards: RecapCard[] }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const phone = root.querySelector<HTMLElement>('.rc-phone')!;
    const els = [...phone.querySelectorAll<HTMLElement>('.card')];
    const segWrap = root.querySelector<HTMLElement>('[data-segs]')!;
    const partLabel = root.querySelector<HTMLElement>('[data-partlabel]')!;
    const hint = root.querySelector<HTMLElement>('[data-hint]')!;
    const sndBtn = root.querySelector<HTMLElement>('.rc-snd')!;
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => { timers.push(window.setTimeout(fn, ms)); };
    const fmt = (v: number) => Math.round(v).toLocaleString('ko-KR');

    // ── 소리: 게임 BGM(lib/audio/bgm 공용 재생기) + 짧은 합성 효과음 ──
    let soundOn = true;
    try { soundOn = sessionStorage.getItem(SND_KEY) !== '0'; } catch {}
    let ac: AudioContext | null = null, master: GainNode | null = null;
    const ctx = () => {
      if (!ac) {
        try { ac = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return null; }
        master = ac.createGain(); master.gain.value = 1.2; master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    };
    const tone = (o: { freq: number; freqEnd?: number; type?: OscillatorType; dur: number; vol?: number; delay?: number; attack?: number }) => {
      const a = ctx(); if (!a || !master) return;
      const t0 = a.currentTime + (o.delay ?? 0), os = a.createOscillator(), g = a.createGain();
      os.type = o.type ?? 'sine'; os.frequency.setValueAtTime(o.freq, t0);
      if (o.freqEnd) os.frequency.exponentialRampToValueAtTime(o.freqEnd, t0 + o.dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.vol ?? 0.15, t0 + (o.attack ?? 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      os.connect(g).connect(master); os.start(t0); os.stop(t0 + o.dur + 0.02);
    };
    const SFX: Record<string, () => void> = {
      page: () => tone({ freq: 900, freqEnd: 1350, type: 'triangle', dur: 0.05, vol: 0.07, attack: 0.002 }),
      jackpot: () => { [523, 659, 784, 1047, 1568].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.22, vol: 0.13, delay: i * 0.06 })); tone({ freq: 1047, dur: 0.5, vol: 0.12, delay: 0.34 }); },
      hit: () => tone({ freq: 170, freqEnd: 70, type: 'square', dur: 0.1, vol: 0.16 }),
      tick: () => tone({ freq: 1500, dur: 0.03, vol: 0.04, attack: 0.002 }),
    };
    const sfx = (k: string) => { if (soundOn) try { SFX[k]!(); } catch {} };
    let bgmOn = false;
    const startBgm = () => { if (!soundOn || bgmOn) return; ctx(); void playBgm('forge-dawn').then((ok) => { bgmOn = ok; }); };
    const renderSnd = () => { sndBtn.dataset.on = soundOn ? '1' : '0'; };
    const setSound = (on: boolean) => {
      soundOn = on; renderSnd();
      try { sessionStorage.setItem(SND_KEY, on ? '1' : '0'); } catch {}
      if (on) startBgm(); else { bgmOn = false; stopBgm(); }
    };
    renderSnd(); startBgm();
    const kick = () => startBgm();
    window.addEventListener('pointerdown', kick, { capture: true, passive: true });
    window.addEventListener('keydown', kick, { capture: true });

    // ── 카드 진입 연출 ──
    const countUp = (el: HTMLElement) => {
      const to = parseFloat(el.dataset.count ?? '0');
      if (RM) { el.textContent = fmt(to); return; }
      const dur = Math.min(1500, 450 + String(Math.round(to)).length * 120), t0 = performance.now();
      const step = (t: number) => { const p = Math.min(1, (t - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - p, 3))); if (p < 1 && el.isConnected) requestAnimationFrame(step); };
      el.textContent = '0'; requestAnimationFrame(step);
    };
    const confetti = (n = 80) => {
      if (RM) return;
      const cols = ['#fcd34d', '#f5d66b', '#fde68a', '#ffffff']; n = Math.round(n * 0.6);
      for (let i = 0; i < n; i++) {
        const s = document.createElement('i'); s.className = 'cf'; s.style.left = '50%'; s.style.top = '35%'; s.style.background = cols[i % cols.length]!;
        const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 170;
        s.style.setProperty('--dx', Math.cos(a) * v + 'px'); s.style.setProperty('--dy', Math.sin(a) * v - 60 + 'px'); s.style.setProperty('--r', Math.random() * 720 - 360 + 'deg');
        s.style.animationDelay = Math.random() * 120 + 'ms'; phone.appendChild(s); later(() => s.remove(), 1700);
      }
    };
    const enter = (card: HTMLElement) => {
      card.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
      card.querySelectorAll<HTMLElement>('[data-h]').forEach((b, i) => { b.style.height = '0px'; later(() => { b.style.height = b.dataset.h + 'px'; }, RM ? 0 : 80 + i * 22); });
      card.querySelectorAll<HTMLElement>('[data-w]').forEach((b, i) => { b.style.width = '0%'; later(() => { b.style.width = b.dataset.w + '%'; }, RM ? 0 : 120 + i * 70); });
      card.querySelectorAll<HTMLElement>('.st').forEach((s, i) => { s.classList.remove('in'); later(() => s.classList.add('in'), RM ? 0 : 100 + i * 90); });
      if (card.dataset.confetti) later(() => { confetti(120); sfx('jackpot'); }, 450);
    };

    // ── 넘김 ──
    const parts = [...new Set(els.map((x) => x.dataset.part ?? ''))];
    let cur = 0, taps = 0;
    try { const s = Number(sessionStorage.getItem(POS_KEY)); if (s > 0 && s < els.length) cur = s; } catch {}
    const show = (i: number, dir?: number) => {
      i = Math.max(0, Math.min(els.length - 1, i));
      if (i === cur && dir !== 0) return;
      const d = dir ?? (i > cur ? 1 : -1);
      const prev = els[cur]!; prev.classList.remove('on'); prev.style.transform = `translateX(${d * -40}px)`;
      cur = i; const c = els[cur]!;
      c.style.transition = 'none'; c.style.transform = `translateX(${d * 40}px)`; void c.offsetWidth; c.style.transition = ''; c.style.transform = ''; c.classList.add('on');
      const part = c.dataset.part ?? '', inPart = els.filter((x) => x.dataset.part === part), pos = inPart.indexOf(c), pi = parts.indexOf(part);
      segWrap.innerHTML = parts.map((_, k) => {
        const f = k < pi ? 100 : k > pi ? 0 : ((pos + 1) / inPart.length) * 100;
        return `<span class="relative h-[3px] flex-1 overflow-hidden rounded-full bg-white/20"><span class="absolute inset-y-0 left-0 rounded-full bg-white" style="width:${f}%;transition:width .45s cubic-bezier(.2,.8,.2,1)"></span></span>`;
      }).join('');
      partLabel.textContent = PART_LABEL[part] ?? part;
      hint.style.opacity = taps > 2 || cur === els.length - 1 ? '0' : '1';
      try { sessionStorage.setItem(POS_KEY, String(cur)); } catch {}
      enter(c); if (dir !== 0) sfx('page');
    };

    const close = () => {
      try { sessionStorage.removeItem(POS_KEY); } catch {}
      if (!bgmEnabled()) stopBgm();
      if (window.history.length > 1) router.back(); else router.push('/');
    };

    let sx: number | null = null, sy = 0, st = 0;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('button,a,[data-stop],input')) { sx = null; return; }
      sx = e.clientX; sy = e.clientY; st = performance.now();
    };
    const onUp = (e: PointerEvent) => {
      if (sx == null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { taps++; show(cur + (dx < 0 ? 1 : -1)); return; }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && performance.now() - st < 500) {
        const r = phone.getBoundingClientRect(); taps++; show(cur + (e.clientX - r.left < r.width * 0.3 ? -1 : 1));
      }
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const a = t.closest<HTMLAnchorElement>('a[data-link]');
      if (a) {
        e.preventDefault();
        const href = a.getAttribute('href') ?? '';
        if (href.startsWith('/')) { if (!bgmEnabled()) stopBgm(); router.push(href); }
        return;
      }
      if (t.closest('[data-restart]')) { show(0); return; }
      if (t.closest('[data-close]')) { close(); return; }
      if (t.closest('.rc-snd')) { e.stopPropagation(); setSound(!soundOn); return; }
      const boss = t.closest<HTMLElement>('[data-boss]');
      if (boss) {
        boss.classList.remove('bump'); void boss.offsetWidth; boss.classList.add('bump'); sfx('hit');
        const f = document.createElement('span'); f.className = 'floaty'; f.textContent = boss.dataset.boss ?? ''; boss.appendChild(f); later(() => f.remove(), 900);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(cur + 1); }
      if (e.key === 'ArrowLeft') show(cur - 1);
      if (e.key === 'Escape') close();
    };
    phone.addEventListener('pointerdown', onDown);
    phone.addEventListener('pointerup', onUp);
    root.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);

    // 막대: 눌러서·끌어서 값 보기
    const tipOff: (() => void)[] = [];
    phone.querySelectorAll<HTMLElement>('.tipbox').forEach((box) => {
      const bars = [...box.querySelectorAll<HTMLElement>('[data-tip]')], tip = box.querySelector<HTMLElement>('.tip');
      let last: HTMLElement | null = null;
      const pick = (x: number) => {
        let best = bars[0]!, bd = 1e9;
        bars.forEach((b) => { const r = b.getBoundingClientRect(), dd = Math.abs(r.left + r.width / 2 - x); if (dd < bd) { bd = dd; best = b; } });
        if (best === last) return; last = best; bars.forEach((b) => b.classList.remove('sel')); best.classList.add('sel');
        if (tip) tip.textContent = best.dataset.tip ?? ''; sfx('tick');
      };
      const down = (e: PointerEvent) => { box.setPointerCapture(e.pointerId); pick(e.clientX); };
      const move = (e: PointerEvent) => { if (e.buttons || e.pointerType === 'mouse') pick(e.clientX); };
      box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move);
      tipOff.push(() => { box.removeEventListener('pointerdown', down); box.removeEventListener('pointermove', move); });
    });

    els[cur]!.classList.add('on');
    show(cur, 0);

    return () => {
      timers.forEach(clearTimeout);
      tipOff.forEach((f) => f());
      phone.removeEventListener('pointerdown', onDown);
      phone.removeEventListener('pointerup', onUp);
      root.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', kick, { capture: true });
      window.removeEventListener('keydown', kick, { capture: true });
      if (!bgmEnabled()) stopBgm();
      void ac?.close().catch(() => {});
    };
  }, [router]);

  const html = cards.map(cardHtml).join('');
  return (
    <div ref={rootRef} className="rc">
      <div className="rc-phone">
        <div className="pointer-events-none absolute inset-x-5 z-10" style={{ top: 'calc(16px + env(safe-area-inset-top, 0px))' }}>
          <div data-segs className="flex gap-1" />
          <div className="mt-2 flex items-center justify-between text-[11px] text-white/70">
            <span data-partlabel />
            <span className="pointer-events-auto flex items-center gap-4">
              <button type="button" className="rc-snd text-white/85" data-on="1" aria-label="소리 켜기/끄기">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 5 6 9H3v6h3l5 4z" />
                  <path className="on" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
                  <path className="off" d="m22 9-6 6M16 9l6 6" />
                </svg>
              </button>
              <button type="button" data-close className="text-[12px] font-bold text-white/85">닫기</button>
            </span>
          </div>
        </div>
        <div className="absolute inset-0" dangerouslySetInnerHTML={{ __html: html }} />
        <p data-hint className="pointer-events-none absolute inset-x-0 z-10 text-center text-[11px] text-white/45 transition-opacity" style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
          화면을 누르면 다음 장으로 넘어가요
        </p>
      </div>
    </div>
  );
}
