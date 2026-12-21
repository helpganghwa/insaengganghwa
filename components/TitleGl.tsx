'use client';
/**
 * WebGL 칭호(크리스마스 2026 확정 5종) — 시안(index66)의 렌더러를 앱용으로 옮긴 것.
 *
 * 구조: 화면 전체가 **WebGL 컨텍스트 하나**(화면 밖 캔버스)를 같이 쓴다. 칭호마다 글자 모양을 텍스처로 한 번 굽고,
 * 매 프레임 공용 캔버스에 그린 결과를 그 칭호의 2D 캔버스로 복사한다(시안과 같은 방식). 셰이더 문자열(약 48KB)은
 * 크리스마스 칭호가 처음 화면에 나올 때만 동적 import로 받는다.
 *
 * 부하 안전장치
 *  - 화면에 보이는 칭호만 그린다(IntersectionObserver), 그릴 것이 없으면 rAF 자체를 멈춘다.
 *  - 30fps 상한, 탭이 숨으면 정지(visibilitychange).
 *  - 정적 모드(.ttag-still, 채팅 같은 대량 목록)·움직임 줄이기 설정은 대표 장면 한 장만 그린다.
 *  - WebGL이 없거나 컨텍스트를 잃으면 글자색 대체(.nogl)로 내려간다.
 * 글자는 DOM에 그대로 있다(투명 글자 — 스크린리더·복사·줄 높이는 원래 텍스트가 맡는다). 캔버스는 aria-hidden.
 */
import { useEffect, useRef } from 'react';
import { XMAS_GL_MODE, type XmasGlFx } from '@/lib/game/titles/xmas-gl-modes';

/** 정적 모드에서 그릴 장면(초) — 모드마다 완성된 모습이 보이는 순간(시안 캡처로 고름). */
const STILL_T: Record<number, number> = { 425: 2.0, 319: 5.2, 428: 2.0, 2: 6.2, 209: 4.65 };
const FONT = 'system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const GLW = 2048;
const GLH = 512;
const FRAME_MS = 1000 / 30;

type Tag = {
  el: HTMLSpanElement;
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  text: string;
  mode: number;
  still: boolean;
  px: number;
  /** 캔버스 세로 기준(글자 줄 가운데까지) — 요소 높이가 바뀌면 top만 다시 맞춘다. */
  topBase: number;
  /** 마지막으로 맞춘 요소 높이 — 숨긴 탭 안에서 만들어지면 0이다(12-21 검수). */
  h: number;
  tex: WebGLTexture | null;
  W: number;
  H: number;
  em: number;
  box: [number, number, number, number];
  lxa: Float32Array;
  n: number;
  vis: boolean;
  drawnStill: boolean;
  /** 첫 그림을 올렸는지 — 그 뒤에만 DOM 글자를 투명(.glon)으로 바꾼다(그 전엔 대체 색으로 보인다, 12-21 검수). */
  on: boolean;
};

type Prog = { pr: WebGLProgram; U: Record<string, WebGLUniformLocation | null>; al: number };

class Renderer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private frag: string | null = null;
  private progs = new Map<number, Prog | null>();
  private tags = new Set<Tag>();
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private last = 0;
  private dead = false;
  private loading: Promise<void> | null = null;
  private buf: WebGLBuffer | null = null;
  private spr: WebGLTexture | null = null;
  private rm = false;
  private byEl = new Map<Element, Tag>();

  private init(): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const mod = await import('@/lib/game/titles/xmas-gl-shader');
      this.frag = mod.XMAS_TITLE_FRAG;
      if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined);
      const c = document.createElement('canvas');
      c.width = GLW;
      c.height = GLH;
      const gl = c.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: false });
      if (!gl) {
        this.dead = true;
        return;
      }
      c.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.fail();
      });
      this.canvas = c;
      this.gl = gl;
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      // 스프라이트 샘플러(u_spr)는 확정 5종이 쓰지 않는다 — 빈 1px만 묶어 둔다.
      this.spr = gl.createTexture();
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.spr);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      this.rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.io =
        'IntersectionObserver' in window
          ? new IntersectionObserver(
              (es) => {
                for (const e of es) {
                  const t = this.byEl.get(e.target);
                  if (t) t.vis = e.isIntersecting;
                }
                this.kick();
              },
              { rootMargin: '100px' },
            )
          : null;
      this.ro =
        'ResizeObserver' in window
          ? new ResizeObserver((es) => {
              for (const e of es) {
                const t = this.byEl.get(e.target);
                if (!t) continue;
                if (parseFloat(getComputedStyle(t.el).fontSize) !== t.px) this.build(t);
                else if (t.el.offsetHeight !== t.h) {
                  // 숨긴 탭에서 높이 0으로 만들어졌다가 보이게 된 경우 — 세로 위치만 다시 맞춘다.
                  t.h = t.el.offsetHeight;
                  t.cv.style.top = `${t.topBase + t.h / 2}px`;
                }
              }
              this.kick();
            })
          : null;
      document.addEventListener('visibilitychange', () => this.kick());
    })();
    return this.loading;
  }

  private fail() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const t of this.tags) {
      t.el.classList.remove('glon');
      t.el.classList.add('nogl');
      t.cv.remove();
    }
  }

  private prog(mode: number): Prog | null {
    const gl = this.gl!;
    if (this.progs.has(mode)) return this.progs.get(mode)!;
    let out: Prog | null = null;
    try {
      const sh = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
        return s;
      };
      const pr = gl.createProgram()!;
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `#define u_mode ${mode}\n${this.frag}`));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? 'link');
      const U: Prog['U'] = {};
      for (const n of ['u_tex', 'u_tex2', 'u_box2', 'u_res', 'u_t', 'u_em', 'u_box', 'u_lx', 'u_n', 'u_tail', 'u_spr']) U[n] = gl.getUniformLocation(pr, n);
      out = { pr, U, al: gl.getAttribLocation(pr, 'a') };
    } catch (e) {
      console.warn('[title-gl]', e);
    }
    this.progs.set(mode, out);
    return out;
  }

  /** 글자 모양 텍스처 굽기 — 시안 build()와 같은 치수 규칙(여백 0.75em·위 0.95em·아래 0.6em, 라틴 자간 .09em). */
  private build(t: Tag) {
    const gl = this.gl!;
    const px = parseFloat(getComputedStyle(t.el).fontSize) || 9;
    const latin = /^[A-Z]+$/.test(t.text);
    // 기기 배율 2~3 — 큰 글자는 공용 캔버스(2048×512)에 들어가게 낮춘다.
    let dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const fit = Math.min(GLH / (px * 3.4), GLW / (px * (t.text.length * 1.05 + 1.6)));
    dpr = Math.max(1, Math.min(dpr, fit));
    const em = px * dpr;
    const ls = em * (latin ? 0.09 : 0.04);
    const font = `700 ${em}px ${FONT}`;
    const mc = document.createElement('canvas').getContext('2d')!;
    mc.font = font;
    const chars = [...t.text];
    const ws = chars.map((c) => mc.measureText(c).width);
    const tw = ws.reduce((a, b) => a + b, 0) + ls * (chars.length - 1);
    const mt = mc.measureText(t.text);
    const asc = mt.actualBoundingBoxAscent || em * 0.75;
    const desc = mt.actualBoundingBoxDescent || em * 0.15;
    const lineH = em * 1.25;
    const padX = Math.round(em * 0.75);
    const padT = Math.round(em * 0.95);
    const padB = Math.round(em * 0.6);
    const W = Math.min(GLW, Math.ceil(tw + padX * 2));
    const H = Math.min(GLH, Math.ceil(lineH + padT + padB));
    const tc = document.createElement('canvas');
    tc.width = W;
    tc.height = H;
    const c = tc.getContext('2d', { willReadFrequently: true })!;
    c.font = font;
    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    const base = padT + lineH / 2 + (asc - desc) / 2;
    let x = padX;
    const lx: number[] = [];
    chars.forEach((ch, i) => {
      c.fillText(ch, x, base);
      lx.push(x + ws[i]! / 2);
      x += ws[i]! + ls;
    });
    if (t.tex) gl.deleteTexture(t.tex);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
    // 글자 실제 위·아래(픽셀) — 셰이더 u_box.
    let gt = base - asc;
    let gb = base + desc;
    try {
      const id = c.getImageData(0, 0, W, H).data;
      let t0 = -1;
      let t1 = -1;
      for (let y = 0; y < H; y++) {
        let on = false;
        for (let xx = 0; xx < W; xx++) {
          if (id[(y * W + xx) * 4 + 3]! > 128) {
            on = true;
            break;
          }
        }
        if (on) {
          if (t0 < 0) t0 = y;
          t1 = y;
        }
      }
      if (t0 >= 0) {
        gt = t0;
        gb = t1 + 1;
      }
    } catch {
      /* getImageData 불가 — 글꼴 지표로 대체 */
    }
    const el = t.el;
    el.style.width = `${tw / dpr}px`;
    el.style.letterSpacing = `${latin ? 0.09 : 0.04}em`;
    t.cv.width = W;
    t.cv.height = H;
    t.cv.style.width = `${W / dpr}px`;
    t.cv.style.height = `${H / dpr}px`;
    t.cv.style.left = `${-padX / dpr}px`;
    const topBase = -(padT + lineH / 2) / dpr;
    t.cv.style.top = `${topBase + el.offsetHeight / 2}px`;
    const lxa = new Float32Array(12);
    lx.slice(0, 12).forEach((v, i) => (lxa[i] = v));
    Object.assign(t, { px, topBase, h: el.offsetHeight, tex, W, H, em, box: [padX, H - gb, padX + tw, H - gt], lxa, n: Math.min(12, lx.length), drawnStill: false });
  }

  private drawTag(t: Tag, time: number) {
    const gl = this.gl!;
    const P = this.prog(t.mode);
    if (!P || !t.tex) return;
    gl.useProgram(P.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(P.al);
    gl.vertexAttribPointer(P.al, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, t.W, t.H);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.spr);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    const U = P.U;
    gl.uniform1i(U.u_tex!, 0);
    gl.uniform1i(U.u_tex2!, 1);
    gl.uniform1i(U.u_spr!, 2);
    gl.uniform4f(U.u_box2!, t.box[0], t.box[1], t.box[2], t.box[3]);
    gl.uniform2f(U.u_res!, t.W, t.H);
    gl.uniform1f(U.u_t!, time);
    gl.uniform1f(U.u_em!, t.em);
    gl.uniform4f(U.u_box!, t.box[0], t.box[1], t.box[2], t.box[3]);
    gl.uniform1fv(U.u_lx!, t.lxa);
    gl.uniform1f(U.u_n!, t.n);
    gl.uniform1f(U.u_tail!, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    t.ctx.clearRect(0, 0, t.W, t.H);
    t.ctx.drawImage(this.canvas!, 0, GLH - t.H, t.W, t.H, 0, 0, t.W, t.H);
    if (!t.on) {
      t.on = true;
      t.el.classList.add('glon');
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.dead || document.hidden) return;
    let animating = false;
    const due = now - this.last >= FRAME_MS - 1;
    for (const t of this.tags) {
      if (!t.vis || !t.el.isConnected) continue;
      const still = t.still || this.rm;
      if (still) {
        if (!t.drawnStill) {
          this.drawTag(t, STILL_T[t.mode] ?? 2);
          t.drawnStill = true;
        }
        continue;
      }
      animating = true;
      if (due) this.drawTag(t, now / 1000);
    }
    if (due) this.last = now;
    if (animating) this.raf = requestAnimationFrame(this.frame);
  };

  private kick() {
    if (this.dead || !this.gl || this.raf || document.hidden) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  async add(el: HTMLSpanElement, text: string, fx: XmasGlFx, still: boolean): Promise<Tag | null> {
    await this.init();
    if (this.dead || !this.gl || !el.isConnected) {
      el.classList.add('nogl');
      return null;
    }
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    el.appendChild(cv);
    const t: Tag = {
      el,
      cv,
      ctx: cv.getContext('2d')!,
      text,
      mode: XMAS_GL_MODE[fx],
      still,
      px: 0,
      topBase: 0,
      h: 0,
      tex: null,
      W: 0,
      H: 0,
      em: 0,
      box: [0, 0, 0, 0],
      lxa: new Float32Array(12),
      n: 0,
      vis: !this.io,
      drawnStill: false,
      on: false,
    };
    this.build(t);
    if (!this.prog(t.mode)) {
      cv.remove();
      el.classList.add('nogl');
      return null;
    }
    this.tags.add(t);
    this.byEl.set(el, t);
    this.io?.observe(el);
    this.ro?.observe(el);
    this.kick();
    return t;
  }

  remove(t: Tag) {
    this.tags.delete(t);
    this.byEl.delete(t.el);
    this.io?.unobserve(t.el);
    this.ro?.unobserve(t.el);
    if (t.tex && this.gl) this.gl.deleteTexture(t.tex);
    t.tex = null;
    t.cv.remove();
  }
}

let renderer: Renderer | null = null;

export function TitleGl({ fx, label, still }: { fx: XmasGlFx; label: string; still: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    renderer ??= new Renderer();
    const r = renderer;
    let tag: Tag | null = null;
    let gone = false;
    r.add(el, label, fx, still)
      .then((t) => {
        if (gone && t) r.remove(t);
        else tag = t;
      })
      .catch(() => {
        // 셰이더 청크를 못 받는 등 — 글자색 대체로 내려간다.
        if (!gone) el.classList.add('nogl');
      });
    return () => {
      gone = true;
      if (tag) r.remove(tag);
      el.classList.remove('nogl', 'glon');
      el.style.width = '';
      el.style.letterSpacing = '';
    };
  }, [fx, label, still]);
  return (
    <span ref={ref} className={`fx fx-gl fx-${fx}`}>
      {label}
    </span>
  );
}
