'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { applyThroneAction, dismissThroneAction, regenerateThroneAction, saveThroneAction, syncThronesAction } from './actions';

type Body = { title?: string; paras: string[] };
type R = { status: 'success'; note?: string } | { status: 'error'; code: string };
const SOURCE_KO: Record<string, string> = { ai: '이야기꾼(적용함)', code: '집계 문장', manual: '운영자 수정', none: '미저장(화면은 집계 문장)' };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '-');

export function SyncThronesButton({ serverId }: { serverId: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2 text-[11px]">
      {msg ? <span className="text-zinc-400">{msg}</span> : null}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await syncThronesAction(serverId);
            setMsg(r.status === 'success' ? (r.note ?? '완료') : `실패: ${r.code}`);
            router.refresh();
          })
        }
        className="rounded-md border border-zinc-700 px-2.5 py-1 font-semibold hover:bg-zinc-800 disabled:opacity-50"
      >
        {pending ? '제안 받는 중…' : '바뀐 조각 제안 받기'}
      </button>
    </div>
  );
}

function BodyView({ b }: { b: Body }) {
  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed text-zinc-200">
      {b.title ? <p className="font-bold text-amber-300">「{b.title}」</p> : null}
      {b.paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

export function ThroneEditor(props: {
  serverId: number;
  pieceKey: string;
  label: string;
  isEra: boolean;
  body: Body;
  source: string;
  updatedAt: string | null;
  facts: string[];
  fallback: Body;
  proposal: { body: Body; at: string | null } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(props.body.title ?? '');
  const [text, setText] = useState(props.body.paras.join('\n\n'));
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = text !== props.body.paras.join('\n\n') || title !== (props.body.title ?? '');
  const run = (fn: () => Promise<R>, ok: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.status === 'success' ? ok : `실패: ${r.code}`);
      router.refresh();
    });
  const btn = 'rounded-md border border-zinc-700 px-2.5 py-1 font-semibold hover:bg-zinc-800 disabled:opacity-40';
  const primary = 'rounded-md bg-amber-600 px-2.5 py-1 font-semibold text-white disabled:opacity-40';
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[13px] font-bold">{props.label}</div>
        <div className="text-[11px] text-zinc-400">
          {SOURCE_KO[props.source] ?? props.source} · {fmt(props.updatedAt)}
        </div>
      </div>
      {props.proposal ? (
        <div className="mt-2 rounded-md border border-amber-700/60 bg-amber-950/30 p-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px]">
            <span className="font-bold text-amber-400">이야기꾼 제안 · 적용 전</span>
            <span className="text-zinc-400">{fmt(props.proposal.at)}</span>
          </div>
          <div className="mt-1.5">
            <BodyView b={props.proposal.body} />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
            <button type="button" disabled={pending} onClick={() => run(() => applyThroneAction(props.serverId, props.pieceKey), '제안을 적용했습니다')} className={primary}>
              제안 적용
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setTitle(props.proposal!.body.title ?? '');
                setText(props.proposal!.body.paras.join('\n\n'));
                setMsg('편집기로 가져왔습니다. 고친 뒤 저장하세요.');
              }}
              className={btn}
            >
              고쳐서 쓰기
            </button>
            <button type="button" disabled={pending} onClick={() => run(() => dismissThroneAction(props.serverId, props.pieceKey), '제안을 버렸습니다')} className={btn}>
              제안 버리기
            </button>
          </div>
        </div>
      ) : null}
      {props.isEra ? (
        <>
          <label className="mt-2 block text-[11px] text-zinc-400">시대 이름</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 p-2 text-[12.5px]" />
        </>
      ) : null}
      <label className="mt-2 block text-[11px] text-zinc-400">지금 위키에 나가는 글(문단은 빈 줄로 나눔, 표식 {'{N|combat}'} 등은 그대로 두면 화면이 &apos;N일째&apos;로 바꿈)</label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 p-2 text-[12.5px] leading-relaxed" />
      <details className="mt-2 text-[11px] text-zinc-500">
        <summary className="cursor-pointer">사실표(이야기꾼이 본 것)</summary>
        <pre className="mt-1 whitespace-pre-wrap font-sans">{props.facts.join('\n')}</pre>
      </details>
      <details className="mt-1 text-[11px] text-zinc-500">
        <summary className="cursor-pointer">집계 문장</summary>
        <div className="mt-1 space-y-1">
          {props.fallback.paras.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </details>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <button type="button" disabled={pending || !dirty} onClick={() => run(() => saveThroneAction(props.serverId, props.pieceKey, title, text), '저장했습니다')} className={primary}>
          저장
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => regenerateThroneAction(props.serverId, props.pieceKey), '새 제안이 왔습니다')} className={btn}>
          새 제안 받기
        </button>
        {msg ? <span className="text-zinc-400">{msg}</span> : null}
      </div>
    </div>
  );
}
