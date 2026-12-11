'use client';

import { useState } from 'react';

import { LANE_KEYS, planPreset, presetDisplayName, type EnhancePreset, type RunningLanes } from '@/lib/game/enhance/preset-plan';

import { PresetModal, type PresetOpen } from './PresetModal';

export type PresetSummary = { presets: EnhancePreset[]; running: RunningLanes };

/**
 * 강화 프리셋 진입 줄(10-21 결정 E6) — 헤더 바로 아래 고정, 프리셋 3개가 이름 칩으로 보인다.
 * 칩을 누르면 그 프리셋의 적용 확인(바뀌는 칸이 없으면 편집)으로, 오른쪽 '편집'은 세트 카드 목록으로.
 * 서버가 그린 요약(이름·칸·지금 올라간 것)으로 시작하고, 팝업이 새 데이터를 받을 때마다 갱신한다.
 */
export function PresetBar({ initial }: { initial: PresetSummary }) {
  const [summary, setSummary] = useState(initial);
  const [base, setBase] = useState(initial);
  // 서버가 다시 그리면(적용·강화 완료 뒤 revalidate) 서버 값이 진실 — 팝업은 그대로 두고 요약만 되돌린다.
  if (initial !== base) {
    setBase(initial);
    setSummary(initial);
  }
  const [open, setOpen] = useState<PresetOpen | null>(null);
  // 미리 읽기 없음(2026-12-11 렉 점검, 사용자 확정) — 종전엔 강화 화면을 열 때마다 600ms 뒤 프리셋 전체를 읽었는데
  // 프리셋을 여는 유저는 일부다. 이제 팝업을 열 때 읽는다(완성된 팝업만 그리므로 자리 이동은 없고, 처음 열 때 잠깐 늦게 뜬다).
  return (
    <>
      <div className="sticky top-0 z-20 flex h-10 shrink-0 items-center gap-1.5 border-b border-zinc-200 bg-white/95 px-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <button type="button" onClick={() => setOpen({ step: 'list' })} className="mr-0.5 shrink-0 text-[11px] font-semibold text-zinc-500">
          프리셋
        </button>
        {summary.presets.map((p) => {
          const hasItem = LANE_KEYS.some((k) => p.lanes[k]?.kind === 'item');
          const active = hasItem && planPreset(p.lanes, summary.running).changed === 0;
          return (
            <button
              key={p.presetNo}
              type="button"
              onClick={() => setOpen({ step: 'confirm', presetNo: p.presetNo })}
              className={`min-w-0 truncate rounded-full border px-2.5 py-1 text-[11px] font-bold transition active:scale-[0.97] ${
                active
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                  : hasItem
                    ? 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                    : 'border-dashed border-zinc-300 text-zinc-400 dark:border-zinc-700 dark:text-zinc-500'
              }`}
            >
              {presetDisplayName(p)}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen({ step: 'list' })}
          className="ml-auto shrink-0 py-1 pl-2 text-[11px] font-bold text-amber-600 dark:text-amber-400"
        >
          편집
        </button>
      </div>
      {open ? (
        <PresetModal
          open={open}
          serverRunning={initial.running}
          onClose={() => setOpen(null)}
          onData={(d) => setSummary({ presets: d.presets, running: d.running })}
        />
      ) : null}
    </>
  );
}
