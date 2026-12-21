'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

/**
 * 위키 외부 열기 링크 — PWA(standalone)에서만 cross-origin 주소로 연다(2026-08-21 버그 수정).
 *
 * 같은 오리진의 /wiki는 PWA 스코프 안이라 target=_blank여도 iOS standalone이 앱 안에서
 * 열어버린다(390 고정 스케일과 위키 device-width viewport가 섞이는 원인 증상). cross-origin
 * URL은 OS가 브라우저 뷰(iOS in-app Safari·Android CCT)로 강제 분리해 연다 — Vercel 기본
 * 도메인이 같은 배포를 서빙하므로 콘텐츠 동일. 일반 브라우저는 기존처럼 ganghwa.app 새 탭
 * (브랜드 주소 유지 — 첫 페인트는 서버 렌더와 동일한 /wiki라 하이드레이션 불일치 없음).
 */
// 브랜드 서브도메인(2026-08-30) — 프로덕션 도메인이라 콘텐츠 동일, 다른 오리진이라 PWA가 브라우저 뷰로 분리해 연다.
// (이전 insaengganghwa.vercel.app은 스테이징을 가리켜 사고 — 프로젝트 기본 .vercel.app 주소는 쓰지 않는다)
const PWA_WIKI_ORIGIN = 'https://wiki.ganghwa.app';

const noop = () => () => {};
function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  );
}

export function WikiLink({
  className,
  children,
  path = '/wiki',
  query = '',
}: {
  className?: string;
  children: ReactNode;
  /** 열 경로 — 역사 위키(/history)도 위키처럼 device-width viewport라 같은 새 창 규칙을 쓴다(2026-09-18). */
  path?: '/wiki' | '/history' | `/history/${string}`;
  /** 뒤에 붙일 쿼리스트링('?s=2' 등) — 역사 위키는 서버를 이 값으로만 구분한다(2026-09-21 ⑦). */
  query?: string;
}) {
  // 주소는 매 렌더 props에서 만든다 — 상태에 한 번 담아 두면 path·query가 바뀌어도(랭킹 탭 전환) 옛 주소로 열렸다(2026-12-21).
  const standalone = useSyncExternalStore(noop, isStandalone, () => false);
  const href = `${standalone ? PWA_WIKI_ORIGIN : ''}${path}${query}`;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}
