'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { ConfirmButton } from '@/components/ui/ConfirmButton';

/**
 * 팝업 내부 레이아웃 — 헤더 · 컨텐츠 · 푸터 3단(사이는 투명 여백).
 *
 * `ModalShell`이 포털·백드롭·Esc·포커스·aria를 담당하고, 이 컴포넌트는 **패널 안쪽 모양만** 맡는다.
 * 호출처마다 흩어져 있던 폭(6종)·패딩(3종)·제목 크기·닫기 수단(4종)을 여기 한 곳으로 모은다.
 *
 * 제목을 카드 밖에 두는 이유: 무엇에 대한 팝업인지가 먼저 읽히고, 카드 안에는 정보만 남는다.
 * 푸터를 카드 밖에 두는 이유: 컨텐츠가 길어져 스크롤이 생겨도 버튼이 늘 같은 자리에 있다.
 */
// 제목에 text-balance를 쓰지 않는다(2026-09-04) — 단어 단위 일반 개행(줄 길이 균등화가 왼쪽 쏠림처럼 보임).
export function ModalLayout({
  title,
  subtitle,
  icon,
  footer,
  children,
  /** 컨텐츠 카드 높이 상한 — 지정하면 그 안에서만 스크롤된다. 기본은 무제한(내부 스크롤 없음). */
  maxBodyClass,
  /** 컨텐츠 카드 패딩 — 목록형은 'sm'으로 줄여 행이 가장자리에 붙게 한다. */
  bodyPad = 'md',
  /** 카드 배경 없이 컨텐츠를 그대로 두고 싶을 때(이미지 헤더 등 자체 배경을 가진 경우). */
  bare = false,
  /** 카드 바탕 교체(이벤트 테마 등) — 주면 기본 흰/회색 바탕 대신 이 클래스를 쓴다. */
  bodyClass,
}: {
  /** 생략 가능 — 이미지 헤더가 제목 역할을 하는 팝업(구역 정보)에서는 넣지 않는다. */
  title?: React.ReactNode;
  /** 제목 아래 한 줄 — 대상·수치·상태를 라벨로 덧붙인다. */
  subtitle?: React.ReactNode;
  /** 제목 위 큰 아이콘(경고 등). */
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  maxBodyClass?: string;
  bodyPad?: 'sm' | 'md';
  bare?: boolean;
  bodyClass?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const [offsetY, setOffsetY] = useState(0);

  /**
   * 세로 위치 보정 — 셸은 팝업 **전체 높이** 기준으로 가운데를 맞춘다. 헤더(제목+부제 55~70px)가
   * 푸터(버튼 한 줄 44px)보다 커서, 정작 눈이 머무는 컨텐츠는 화면 중심보다 아래로 내려간다
   * (내려가는 양 = (헤더−푸터)/2). 팝업마다 헤더 높이가 달라 위치도 흔들린다(2026-07-29 제보).
   *
   * ① 균형 보정: 컨텐츠 중심을 화면 중심에 맞춘다.
   * ② 시각 보정: 거기서 조금 더 올린다 — 시각적 중심은 기하학적 중심보다 위에 있다.
   * 화면을 거의 채우는 팝업은 보정하면 잘리므로 건드리지 않는다.
   */
  const measure = useCallback(() => {
    const total = rootRef.current?.offsetHeight ?? 0;
    const vh = window.innerHeight;
    if (total === 0 || total > vh * 0.86) {
      setOffsetY(0);
      return;
    }
    const balance = ((footRef.current?.offsetHeight ?? 0) - (headRef.current?.offsetHeight ?? 0)) / 2;
    const optical = Math.min(20, vh * 0.03);
    setOffsetY(Math.round(balance - optical));
  }, []);
  // 내용이 바뀌는 렌더마다 **그리기 전에** 다시 잰다 — 같은 팝업 안에서 단계가 바뀔 때(목록 → 적용 확인 등)
  // ResizeObserver는 그린 뒤에 와서 옛 위치로 한 프레임 보였다가 옮겨지는 '움찔'이 있었다(2026-10-22 제보).
  useLayoutEffect(() => {
    measure();
  });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(measure);
    if (rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  return (
    // 셸 패널은 폭을 지정하지 않으므로 여기서 못 박는다 — w-full만 두면 flex 안에서
    // 내용 길이에 따라 폭이 줄어 팝업마다 넓이가 달라진다(2026-07-29 제보).
    <div
      ref={rootRef}
      className="flex w-[320px] max-w-full flex-col gap-2.5"
      style={{ transform: `translateY(${offsetY}px)` }}
    >
      {title || subtitle || icon ? (
        <div ref={headRef} className="px-1 text-center">
          {icon ? <div className="text-[26px] leading-none">{icon}</div> : null}
          {title ? (
            <h2 className={`text-[15px] font-extrabold ${icon ? 'mt-1' : ''}`}>{title}</h2>
          ) : null}
          {subtitle ? (
            <p className="mt-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">{subtitle}</p>
          ) : null}
        </div>
      ) : null}

      <div
        className={
          bare
            ? `overflow-hidden rounded-2xl ${maxBodyClass ?? ''}`
            : `rounded-2xl ${bodyClass ?? 'bg-white dark:bg-zinc-900'} ${bodyPad === 'sm' ? 'p-2' : 'p-5'} ${
                maxBodyClass ? `${maxBodyClass} overflow-y-auto` : ''
              }`
        }
      >
        {children}
      </div>

      {footer ? (
        <div ref={footRef} className="flex gap-2">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/** 팝업 푸터 버튼 — 톤만 고르면 크기·라운드가 통일된다. */
export function ModalButton({
  tone = 'ghost',
  grow = 1,
  onClick,
  disabled,
  children,
}: {
  tone?: 'primary' | 'danger' | 'info' | 'success' | 'neutral' | 'ghost' | 'contrast' | 'xmas';
  /** flex 비율 — 주 동작을 넓히고 싶을 때 2. */
  grow?: number;
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const TONE: Record<string, string> = {
    primary: 'bg-amber-600 text-white',
    danger: 'bg-red-600 text-white',
    info: 'bg-sky-600 text-white',
    success: 'bg-emerald-600 text-white',
    neutral: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
    contrast: 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900',
    // 크리스마스 이벤트 팝업의 주 동작(성탄 빨강).
    xmas: 'bg-[#b8322a] text-white',
    // 불투명 바탕(10-10 사용자: 투명하면 뒤 화면이 비쳐 가독성이 떨어졌다) — 모든 팝업의 취소 버튼이 이 톤.
    ghost:
      'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ flex: grow }}
      className={`rounded-xl py-2.5 text-[13px] font-bold transition active:opacity-90 disabled:opacity-50 ${TONE[tone]}`}
    >
      {children}
    </button>
  );
}

/**
 * 팝업 푸터의 결제 버튼 — 3초 재확인(ConfirmButton). 첫 탭 = 무장(남은 초 표시), 3초 안에 다시 탭 = 실행.
 * 다이아·포인트를 쓰는 팝업의 주 동작에 쓴다(2026-10-06: 아바타 보관함·추가 횟수). 크기·톤은 ModalButton primary와 같다.
 * onArm이 false를 돌려주면 무장하지 않는다(잔액 부족 팝업 등).
 */
export function ModalConfirmButton({
  grow = 2,
  onConfirm,
  onArm,
  disabled,
  children,
  armedVerb = '구매',
  tone = 'primary',
}: {
  grow?: number;
  /** 색 — 기본 결제(주황). 되돌릴 수 없는 취소류는 danger(빨강, 2026-11-04 파견 취소). */
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onArm?: () => void | boolean;
  disabled?: boolean;
  children: React.ReactNode;
  /** 무장 뒤 문구의 동사 — 기본 '구매', 요구 장비 다시 뽑기는 '뽑기'(10-16). */
  armedVerb?: string;
}) {
  return (
    <span style={{ flex: grow }} className="flex">
      <ConfirmButton
        onConfirm={onConfirm}
        onArm={onArm}
        disabled={disabled}
        className={`w-full rounded-xl ${tone === 'danger' ? 'bg-red-600' : 'bg-amber-600'} py-2.5 text-[13px] font-bold text-white transition active:opacity-90 disabled:opacity-50`}
        armedClassName={`w-full rounded-xl ${tone === 'danger' ? 'bg-red-700' : 'bg-amber-700'} py-2.5 text-[13px] font-bold text-white transition active:opacity-90 disabled:opacity-50`}
        pulseClassName={tone === 'danger' ? 'bg-red-500' : 'bg-amber-500'}
      >
        {(armed, left) => (armed ? `한 번 더 누르면 ${armedVerb} · ${left}` : children)}
      </ConfirmButton>
    </span>
  );
}
