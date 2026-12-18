'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** 스크롤 이벤트가 이만큼 끊기면 스크롤이 끝났다고 보고 보이는 행의 효과를 다시 튼다. */
const SCROLL_IDLE_MS = 200;

/**
 * 채팅 목록 칭호 효과 범위 제한(2026-12-18) — 목록(.chat-fxscope) 안의 칭호 애니메이션은 기본
 * 정지이고, **화면에 보이는 행**(data-fxrun)만 움직인다. 스크롤하는 동안은 보이는 행도 멈춘다.
 *
 * 왜: 최근 전체 채팅 작성자의 약 73%가 움직이는 칭호를 달아, 200행 목록에서 화면 밖까지
 * 효과 140여 개가 늘 페인트를 일으켰다. 종전 방식(목록 컨테이너에 .chat-scrolling 토글)은
 * 스크롤 시작·끝마다 200행 전체 칭호의 스타일을 다시 계산했다. 이제 토글 대상은 보이는
 * 10~15행뿐이고, 목록 밖 행은 아예 돌지 않는다.
 *
 * 구현: 목록의 직계 자식(행·날짜 구분선, 귓속말은 바닥 정렬 래퍼의 자식)을 IntersectionObserver로 보고, 자식이 바뀌면
 * MutationObserver로 관찰 대상을 맞춘다. 속성은 직접 DOM에 쓴다(React 리렌더 0, React가
 * 관리하지 않는 data 속성이라 행 재렌더에도 지워지지 않는다).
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
              if (!scrollingRef.current) e.target.setAttribute('data-fxrun', '');
            } else {
              visible.delete(e.target);
              e.target.removeAttribute('data-fxrun');
            }
          }
        },
        // 위아래 반 줄 정도 여유 — 가장자리에서 막 들어오는 행이 멈춘 채 보이지 않게.
        { root: el, rootMargin: '24px 0px' },
      );
      const watch = (n: Node) => {
        if (n instanceof Element) io.observe(n);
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
      for (const v of visibleRef.current) v.removeAttribute('data-fxrun');
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      scrollingRef.current = false;
      for (const v of visibleRef.current) v.setAttribute('data-fxrun', '');
    }, SCROLL_IDLE_MS);
  }, []);

  return { attach, onScrollFx };
}
