/**
 * page-flip(StPageFlip 2.0.7) 타입 — 패키지에 d.ts가 없다. 왕좌의 계보 책 화면이 쓰는 것만 적는다.
 */
declare module 'page-flip/dist/js/page-flip.module.js' {
  export type FlipCorner = 'top' | 'bottom';
  export type PageFlipEvent = { data: unknown; object: PageFlip };
  export class PageFlip {
    constructor(el: HTMLElement, settings: Record<string, unknown>);
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    on(event: 'flip' | 'changeOrientation' | 'changeState' | 'init', cb: (e: PageFlipEvent) => void): this;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): 'portrait' | 'landscape';
    flip(page: number, corner?: FlipCorner): void;
    flipNext(corner?: FlipCorner): void;
    flipPrev(corner?: FlipCorner): void;
    turnToPage(page: number): void;
    destroy(): void;
  }
}
