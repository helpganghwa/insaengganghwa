import { loadThroneData, readThroneTexts, THRONE_SERVER_IDS } from '@/lib/game/history/throne-store';
import { THRONE_LABEL, isThroneMetric } from '@/lib/game/history/throne-facts';
import type { Piece } from '@/lib/game/history/throne-pieces';

import { SyncThronesButton, ThroneEditor } from './ThroneEditor';

export const dynamic = 'force-dynamic';

/**
 * 왕좌의 계보 본문 검수(0266) — 이야기꾼은 글 조각마다 **제안**만 하고, 위키의 글은 여기서 [제안 적용]·[저장]을 눌러야 바뀐다.
 * 매일 자정 공개 직전 사실표가 바뀐 조각에 새 제안이 쌓인다. 날수는 표식이라 하루가 지나도 사실표가 바뀌지 않는다.
 */
function labelOf(p: Piece, nameOf: (id: string) => string): string {
  const [kind, rest] = [p.key.split(':')[0], p.key.slice(p.key.indexOf(':') + 1)];
  if (kind === 'era') return `시대 · ${rest}부터`;
  if (kind === 'king') return '지금의 왕';
  if (kind === 'ending') return '맺음';
  if (kind === 'throne') return `왕좌 · ${isThroneMetric(rest) ? THRONE_LABEL[rest] : rest}`;
  if (kind === 'former') return `먼저 앉았던 사람 · ${nameOf(rest)}`;
  return p.key;
}

export default async function AdminHistoryThronesPage() {
  const blocks = await Promise.all(
    THRONE_SERVER_IDS.map(async (serverId) => {
      const [data, stored] = await Promise.all([loadThroneData(serverId), readThroneTexts(serverId)]);
      return { serverId, data, stored };
    }),
  );
  return (
    <div className="space-y-8 p-4">
      <div>
        <h1 className="text-lg font-bold">왕좌의 계보</h1>
        <p className="mt-1 text-[12px] text-zinc-400">
          이야기꾼은 제안만 하고, 역사 위키의 글은 여기서 [제안 적용]이나 [저장]을 눌러야 바뀐다. 처음 생긴 조각은 적용 전까지 집계 문장이 나간다. 이야기꾼이
          기록에 없는 비교(&apos;가장 오래&apos; 등)를 쓸 때가 있으니 사실표와 대조해 적용한다.
        </p>
      </div>
      {blocks.map(({ serverId, data, stored }) => {
        const nameOf = (id: string) => data.holders.get(id)?.name ?? id.slice(0, 8);
        const pending = [...stored.values()].filter((r) => r.proposed != null && !r.retired).length;
        return (
          <section key={serverId} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[14px] font-bold">
                서버 {serverId} · 조각 {data.pieces.length}
                {pending > 0 ? <span className="ml-2 text-[12px] font-semibold text-amber-400">적용 대기 {pending}</span> : null}
              </h2>
              <SyncThronesButton serverId={serverId} />
            </div>
            {data.pieces.length === 0 ? <p className="text-[12px] text-zinc-500">재위 기록이 없습니다.</p> : null}
            {data.pieces.map((p) => {
              const row = stored.get(p.key);
              return (
                <ThroneEditor
                  key={`${p.key}:${row?.updatedAt.getTime() ?? 0}:${row?.proposedAt?.getTime() ?? 0}`}
                  serverId={serverId}
                  pieceKey={p.key}
                  label={labelOf(p, nameOf)}
                  isEra={p.kind === 'era'}
                  body={row?.body ?? p.fallback}
                  source={row ? row.source : 'none'}
                  updatedAt={row ? row.updatedAt.toISOString() : null}
                  facts={p.lines}
                  fallback={p.fallback}
                  proposal={row?.proposed ? { body: row.proposed, at: row.proposedAt ? row.proposedAt.toISOString() : null } : null}
                />
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
