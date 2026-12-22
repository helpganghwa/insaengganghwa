'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { PageFlip } from 'page-flip/dist/js/page-flip.module.js';

import './book.css';

export type BookPage = { run: string; body: ReactNode };

const NARROW = '(max-width: 820px)';
function subscribeNarrow(cb: () => void) {
  const mq = matchMedia(NARROW);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** 글씨를 줄이는 하한 — 이보다 작으면 읽기 어렵다. */
const MIN_FIT = 0.7;

/**
 * 왕좌의 계보 책(2026-12-22, 확정 시안 site11) — 책장을 끌어 넘기는 StPageFlip.
 *
 * page-flip은 넘겨받은 쪽 노드를 자기 구조 안으로 옮기고, destroy() 때 책 요소째 지운다. React가 가진 노드를 넘기면
 * 언마운트·재렌더 때 충돌하므로, 쪽은 숨긴 원본(template)으로 그려 두고 **복제본**을 직접 만든 책 요소에 넣는다.
 * 원본은 검색·스크린리더용 텍스트로 남는다. 넓은 화면은 두 쪽 펼침, 좁은 화면(820px 이하)은 한 쪽씩.
 */
export function ThroneBook({ pages, startPage }: { pages: BookPage[]; startPage: number }) {
  const tplRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(startPage);
  const pfRef = useRef<PageFlip | null>(null);
  const narrow = useSyncExternalStore<boolean | null>(subscribeNarrow, () => matchMedia(NARROW).matches, () => null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [nav, setNav] = useState({ label: '', prev: true, next: true });
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (narrow === null || !tplRef.current || !hostRef.current) return;
    const host = hostRef.current;
    const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = narrow ? Math.min(420, innerWidth - 32) : 470;
    const h = narrow ? Math.max(520, Math.min(740, innerHeight - 190)) : Math.max(560, Math.min(690, innerHeight - 190));
    const el = document.createElement('div');
    el.className = 'book';
    for (const p of tplRef.current.querySelectorAll<HTMLElement>(':scope > .page')) el.appendChild(p.cloneNode(true));
    host.appendChild(el);
    let pf: PageFlip | null = null;
    let dead = false;
    const upd = () => {
      if (!pf) return;
      const i = pf.getCurrentPageIndex();
      const n = pf.getPageCount();
      const two = pf.getOrientation() === 'landscape';
      pageRef.current = i;
      setNav({
        label: two ? `${i + 1}–${Math.min(i + 2, n)} / ${n}` : `${i + 1} / ${n}`,
        prev: i <= 0,
        next: two ? i >= n - 2 : i >= n - 1,
      });
    };
    // 차례의 장 이름 — 복제본에는 React 핸들러가 없으므로 위임으로 받는다.
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (!b || !pf) return;
      e.stopPropagation();
      pf.flip(Number(b.dataset.go) - 1, 'top');
    };
    el.addEventListener('click', onClick, true);
    // 쪽 안 스크롤 없이 — 이 책 크기에서 가장 많이 넘치는 쪽에 맞춘 한 비율로 모든 쪽 글씨를 똑같이 줄인다
    // (쪽마다 글씨 크기가 달라지지 않게). 글꼴이 다 받아진 뒤 잰다.
    const fitPages = () => {
      el.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
      el.style.removeProperty('--s');
      let over = 1;
      for (const pg of el.querySelectorAll<HTMLElement>(':scope > .page')) {
        pg.style.cssText = `position:relative;width:${w}px;height:${h}px`;
        const fit = pg.querySelector<HTMLElement>('.fit');
        if (fit) over = Math.max(over, fit.scrollHeight / Math.max(1, fit.clientHeight));
        pg.style.cssText = '';
      }
      el.style.cssText = '';
      if (over > 1.001) el.style.setProperty('--s', String(Math.max(MIN_FIT, Math.floor((0.99 / over) * 1000) / 1000)));
    };
    Promise.all([document.fonts.ready, import('page-flip/dist/js/page-flip.module.js')]).then(([, { PageFlip: PF }]) => {
      if (dead) return;
      fitPages();
      setSize({ w: narrow ? w : w * 2, h });
      pf = new PF(el, {
        width: w,
        height: h,
        size: 'fixed',
        usePortrait: narrow,
        autoSize: false,
        showCover: false,
        drawShadow: true,
        maxShadowOpacity: 0.25,
        flippingTime: rm ? 1 : 900,
        showPageCorners: false,
        mobileScrollSupport: false,
        swipeDistance: 24,
        clickEventForward: true,
        startPage: Math.min(pageRef.current, pages.length - 1),
      });
      pf.loadFromHTML(el.querySelectorAll<HTMLElement>('.page'));
      pfRef.current = pf;
      pf.on('flip', () => {
        upd();
        setTouched(true);
      });
      pf.on('changeOrientation', upd);
      upd();
    });
    return () => {
      dead = true;
      el.removeEventListener('click', onClick, true);
      pfRef.current = null;
      if (pf) pf.destroy();
      el.remove();
    };
  }, [narrow, pages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') pfRef.current?.flipNext();
      if (e.key === 'ArrowLeft') pfRef.current?.flipPrev();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`tb${narrow ? ' narrow' : ''}`}>
      <div ref={tplRef} hidden>
        {pages.map((p, i) => (
          <div key={i} className="page">
            <div className="pgwrap">
              <div className="run">{p.run}</div>
              <div className="inner">
                <div className="fit">{p.body}</div>
              </div>
              <div className="folio">{i + 1}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="flipwrap">
        <div ref={hostRef} style={size ? { width: size.w, height: size.h } : { height: 560 }} />
      </div>
      <div className="ctrl">
        <button type="button" aria-label="이전 쪽" disabled={nav.prev} onClick={() => pfRef.current?.flipPrev('top')}>
          ‹
        </button>
        <span className="num">{nav.label}</span>
        <button type="button" aria-label="다음 쪽" disabled={nav.next} onClick={() => pfRef.current?.flipNext('top')}>
          ›
        </button>
      </div>
      <div className="tip" style={{ opacity: touched ? 0 : 1 }}>
        책장 모서리를 끌어 넘겨 보세요
      </div>
    </div>
  );
}
