'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { ModalButton, ModalLayout } from '@/components/ModalLayout';
import { ModalShell } from '@/components/ModalShell';

/**
 * 추천 장착 고르기(01-01, #747) — [추천 장착]을 누르면 바로 장착하지 않고 두 가지를 보여 준다.
 * 위: 가진 아바타로 가장 센 조합([장착]) · 아래: 이 장비로 아바타를 새로 만들면 가장 센 조합([장착하고 아바타 만들기]).
 * 카르나스·여왕·월드보스 공통. 고르면 팝업은 바로 닫히고 장착은 낙관적으로 먼저 보인다(부모의 optimistic).
 */
export type BestEquipPiece = { slot: string; name: string; src: string | null; changed: boolean };
export type BestEquipOption = { pieces: BestEquipPiece[]; power: number };

const PIX = { imageRendering: 'pixelated' } as const;
const n = (v: number) => Math.round(v).toLocaleString('ko-KR');

function Icons({ pieces, tone }: { pieces: BestEquipPiece[]; tone: 'amber' | 'sky' }) {
  return (
    <div className="mt-2 flex items-center gap-1.5">
      {pieces.map((p) => (
        <span
          key={p.slot}
          title={p.name}
          className={`flex h-8 w-8 flex-none items-center justify-center rounded-md border ${
            p.changed ? (tone === 'amber' ? 'border-amber-400/80 bg-amber-950/60' : 'border-sky-400/80 bg-sky-950/60') : 'border-slate-700 bg-slate-900'
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.src ? <img src={p.src} alt={p.name} className="h-6 w-6" style={PIX} /> : null}
        </span>
      ))}
    </div>
  );
}

export function BestEquipSheet({
  from,
  now,
  fresh,
  onEquip,
  onCreate,
  onClose,
}: {
  /** 지금 전투력 */
  from: number;
  /** 가진 아바타(지금 아바타 포함)로 가장 센 조합 — null이면 지금이 그 조합 */
  now: BestEquipOption | null;
  /** 새 아바타로 가장 센 조합 — null이면 보여 주지 않음(후보 장비 없음) */
  fresh: (BestEquipOption & { changed: boolean }) | null;
  onEquip: () => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  // 새 아바타가 지금 아바타 추천(없으면 지금 전투력)보다 세야만 보여 준다 — 같거나 약하면 같은 아바타를 또 만들게 되거나 더 약한 선택지다.
  const freshBetter = fresh && fresh.power > (now?.power ?? from) ? fresh : null;
  // 아바타 만들기로 바로 넘어갈 수 있게 미리 받아 둔다(누른 뒤 화면 전환 대기를 줄인다).
  useEffect(() => {
    if (freshBetter) router.prefetch('/me/create');
  }, [freshBetter, router]);
  return (
    <ModalShell onClose={onClose} label="추천 장착">
      <ModalLayout title="추천 장착" subtitle="이 보스에서 가장 센 장비예요" footer={<ModalButton tone="neutral" onClick={onClose}>닫기</ModalButton>} bodyPad="sm">
        <div className="flex flex-col gap-2 p-1 text-left">
          <div className="rounded-xl border border-amber-300/50 bg-amber-950/25 px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <b className="text-[12px] text-amber-100">가진 아바타로</b>
              {now ? (
                <span className="text-[11px] tabular-nums">
                  <span className="text-slate-500">{n(from)} → </span>
                  <b className="text-[14px] text-amber-300">{n(now.power)}</b>
                </span>
              ) : (
                <b className="text-[13px] tabular-nums text-amber-200">{n(from)}</b>
              )}
            </div>
            {now ? (
              <>
                <Icons pieces={now.pieces} tone="amber" />
                <button type="button" onClick={onEquip} className="mt-2.5 w-full rounded-lg bg-amber-500 py-2 text-[12px] font-black text-amber-950 active:scale-[.98]">
                  장착
                </button>
              </>
            ) : (
              <p className="mt-1.5 text-[11px] text-slate-400">지금이 가장 센 조합이에요</p>
            )}
          </div>
          {freshBetter ? (
            <div className="rounded-xl border border-sky-700/70 bg-sky-950/30 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <b className="text-[12px] text-sky-100">새 아바타로</b>
                <span className="text-[11px] tabular-nums">
                  <span className="text-slate-500">{n(from)} → </span>
                  <b className="text-[14px] text-sky-200">{n(freshBetter.power)}</b>
                </span>
              </div>
              <Icons pieces={freshBetter.pieces} tone="sky" />
              <button
                type="button"
                // 바꿀 장비가 없으면 팝업을 닫지 않고 바로 이동한다 — 닫으며 생기는 뒤로가기가 이동보다 늦게 처리되면 보스 화면으로 되돌아온다
                // (modal-history: 라우트가 바뀐 뒤 언마운트되면 되돌리지 않는다). 바꿀 장비가 있으면 부모가 닫고 낙관적으로 장착한 뒤 이동한다.
                onClick={freshBetter.changed ? onCreate : () => router.push('/me/create')}
                className="mt-2.5 w-full rounded-lg bg-sky-500 py-2 text-[12px] font-black text-sky-950 active:scale-[.98]">
                {freshBetter.changed ? '장착하고 아바타 만들기' : '이 장비로 아바타 만들기'}
              </button>
            </div>
          ) : null}
        </div>
      </ModalLayout>
    </ModalShell>
  );
}
