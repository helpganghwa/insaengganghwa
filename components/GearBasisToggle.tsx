'use client';

/**
 * 장비 전투력 기준 — '아바타 포함'(기본, 실제 공격 전투력) / '장비만'(아바타 효과를 뺀 값, 세이렌느 #747, 12-31 시안 확정).
 * 표시·정렬·장비만 추천에만 쓰인다. 실제 공격 전투력은 언제나 아바타 효과를 넣어 계산한다.
 * 고른 기준은 기기에 기억하고(localStorage), 같은 화면의 팝업·준비 화면이 이벤트로 함께 바뀐다.
 */
import { useSyncExternalStore } from 'react';

export type GearBasis = 'av' | 'raw';
const KEY = 'ig:gear-basis';
const EVT = 'ig:gear-basis';

// 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서도 이번 방문 동안은 바뀌게 메모리 값을 둔다.
let mem: GearBasis = 'av';
function read(): GearBasis {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'raw' || v === 'av' ? v : mem;
  } catch {
    return mem;
  }
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb); // 다른 탭에서 바꾼 것도 따라간다
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useGearBasis(): [GearBasis, (b: GearBasis) => void] {
  // 서버 렌더는 기본값(아바타 포함) — 하이드레이션 뒤 기억한 값으로 바뀐다.
  const basis = useSyncExternalStore(subscribe, read, () => 'av' as const);
  const set = (b: GearBasis) => {
    mem = b;
    try {
      localStorage.setItem(KEY, b);
    } catch {
      /* 저장 못 하면 메모리 값으로 이번 방문 동안만 */
    }
    window.dispatchEvent(new Event(EVT));
  };
  return [basis, set];
}

/** [아바타 포함 | 장비만] — 카르나스 공격 기록 정렬(최근순·피해순)과 같은 모양. */
export function GearBasisToggle({ basis, onChange }: { basis: GearBasis; onChange: (b: GearBasis) => void }) {
  return (
    <div role="group" aria-label="전투력 기준" className="flex shrink-0 rounded-lg border border-slate-700/70 bg-slate-950/60 p-0.5">
      {(
        [
          ['av', '아바타 포함'],
          ['raw', '장비만'],
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={basis === k}
          onClick={() => onChange(k)}
          className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold ${basis === k ? 'bg-emerald-800 text-emerald-50 ring-1 ring-emerald-400/45 ring-inset' : 'text-slate-400'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
