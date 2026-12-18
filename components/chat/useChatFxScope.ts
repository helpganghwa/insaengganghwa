'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** 스크롤 이벤트가 이만큼 끊기면 스크롤이 끝났다고 보고 보이는 행의 효과를 다시 켠다. */
const SCROLL_IDLE_MS = 200;
const STILL = 'ttag-still';

/** 행 안 칭호의 정적 모드(title-fx.css .ttag-still — 색은 그대로, 애니메이션·파티클 끔)를 붙이거나 뗀다. */
function setStill(row: Element, still: boolean) {
  row.querySelectorAll('.ttag').forEach((t) => {
    if (t.classList.contains(STILL) !== still) t.classList.toggle(STILL, still);
  });
}

/**
 * 채팅 목록 칭호 효과 범위 제한(2026-12-18) — **화면에 보이는 행**의 칭호만 효과가 돌고, 화면 밖 행과
 * 스크롤 중인 행은 정적 모드(.ttag-still)다. 스크롤이 200ms 멈추면 보이는 행만 다시 켠다(효과는 처음 박자부터).
 *
 * 왜: 최근 전체 채팅 작성자의 약 73%가 움직이는 칭호를 달아 200행 목록이 늘 무거웠다. 종전의
 * animation-play-state:paused(스크롤 중 정지)는 측정해 보니 비용이 재생과 거의 같아 효과가 없었다
 * (CPU 4배·가만히 3초: 재생 1,500ms ≈ 전부 정지 1,510ms, 애니메이션 끔 620ms). 그래서 멈춤 대신 끈다.
 *
 * 구현: 목록의 행(직계 자식, 귓속말은 바닥 정렬 래퍼의 자식)을 IntersectionObserver로 보고, 행이 바뀌면
 * MutationObserver로 관찰 대상을 맞춘다. 새 행은 관찰을 시작하는 즉시(페인트 전 마이크로태스크) 정적 모드.
 * 클래스는 직접 DOM에 쓴다(React 리렌더 0). TitleTag의 className이 바뀌는 드문 재렌더에선 떨어질 수 있으나
 * 다음 보임/스크롤 판정 때 다시 맞춰진다.
 *
 * 반환: 목록 div에 줄 ref 콜백(listRef도 함께 채운다)과 onScroll에서 부를 함수.
 */
export function useChatFxScope(
  listRef: RefObject<HTMLDivElement | null>,
  /** 행이 목록의 직계 자식이 아니라 첫 자식(바닥 정렬 래퍼) 안에 있을 때 — 귓속말 스레드. */
  rowsInFirstChild = false,
) {
  const visibleRef = useRef(new Set<Element>());
  const scrollingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const attach = useCallback(
    (el: HTMLDivElement | null) => {
      listRef.current = el;
      if (!el || typeof IntersectionObserver === 'undefined') return;
      const visible = visibleRef.current;
      visible.clear();
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              visible.add(e.target);
              if (!scrollingRef.current) setStill(e.target, false);
            } else {
              visible.delete(e.target);
              setStill(e.target, true);
            }
          }
        },
        // 위아래 반 줄 정도 여유 — 가장자리에서 막 들어오는 행이 꺼진 채 보이지 않게.
        { root: el, rootMargin: '24px 0px' },
      );
      const watch = (n: Node) => {
        if (!(n instanceof Element)) return;
        setStill(n, true);
        io.observe(n);
      };
      const rowsBox = rowsInFirstChild ? el.firstElementChild : el;
      if (!rowsBox) {
        io.disconnect();
        return;
      }
      rowsBox.childNodes.forEach(watch);
      const mo = new MutationObserver((records) => {
        for (const r of records) {
          r.addedNodes.forEach(watch);
          r.removedNodes.forEach((n) => {
            if (n instanceof Element) {
              io.unobserve(n);
              visible.delete(n);
            }
          });
        }
      });
      mo.observe(rowsBox, { childList: true });
      return () => {
        mo.disconnect();
        io.disconnect();
        visible.clear();
        if (listRef.current === el) listRef.current = null;
      };
    },
    [listRef, rowsInFirstChild],
  );

  const onScrollFx = useCallback(() => {
    if (!scrollingRef.current) {
      scrollingRef.current = true;
      for (const v of visibleRef.current) setStill(v, true);
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      scrollingRef.current = false;
      for (const v of visibleRef.current) setStill(v, false);
    }, SCROLL_IDLE_MS);
  }, []);

  return { attach, onScrollFx };
}
