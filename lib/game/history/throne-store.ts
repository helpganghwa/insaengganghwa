import 'server-only';

import { createHash } from 'node:crypto';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { characters } from '@/lib/db/schema/server';
import { userProfiles } from '@/lib/db/schema/avatar';
import { throneBookTexts, throneReigns, type ThroneBookTextRow } from '@/lib/db/schema/world';

import { buildThroneBook, type RawReign, type ThroneBook } from './throne-facts';
import { buildPieces, LEFT_NAME, type Piece, type PieceText } from './throne-pieces';
import { narratePiece } from './throne-narrative';

/**
 * 왕좌의 계보 저장소(0265·0266).
 *  - 읽기: 재위 기록 → 사실(throne-facts) → 글 조각(throne-pieces). 이름·얼굴은 지금 캐릭터에서(탈퇴자는 '떠난 대장장이').
 *  - 동기화(크론·어드민): 사실표가 바뀐 조각에만 이야기꾼 **제안**을 쌓는다. 정본(body)은 운영자만 바꾼다.
 *  - 처음 보는 조각은 집계 문장을 정본으로 넣고, 지금 사실표에 없는 조각은 retired로 숨긴다.
 */
/** 왕좌의 계보를 여는 서버(1서버만 — 2서버는 '준비 중', 2026-12-21 결정). */
export const THRONE_SERVER_IDS = [1] as const;

export type Holder = { userId: string; name: string; left: boolean; avatarUrl: string | null; faceBox: unknown };

export type ThroneData = { book: ThroneBook; raw: RawReign[]; holders: Map<string, Holder>; pieces: Piece[] };

export async function loadThroneData(serverId: number, now = new Date()): Promise<ThroneData> {
  const rows = await db
    .select({ metric: throneReigns.metric, userId: throneReigns.userId, startedAt: throneReigns.startedAt, endedAt: throneReigns.endedAt })
    .from(throneReigns)
    .where(eq(throneReigns.serverId, serverId))
    .catch(() => [] as RawReign[]);
  const raw: RawReign[] = rows.map((r) => ({ ...r }));
  const ids = [...new Set(raw.map((r) => r.userId))];
  const chars = ids.length
    ? await db
        .select({ userId: characters.userId, nickname: characters.nickname, rotations: userProfiles.rotations, options: userProfiles.options })
        .from(characters)
        .leftJoin(userProfiles, eq(userProfiles.id, characters.activeProfileId))
        .where(and(eq(characters.serverId, serverId), inArray(characters.userId, ids)))
        .catch(() => [])
    : [];
  // 미접속 회수로 기본형이 된 이름은 회수 전 이름으로(0267) — 책은 그 사람이 왕좌에 있던 때의 이름을 적는다.
  // 본인이 돌아와 새 이름을 정하면(지금 이름 ≠ 회수 때 새 이름) 지금 이름을 따른다.
  const reclaimed = ids.length
    ? ((await db
        .execute(
          sql`select distinct on (user_id) user_id::text as user_id, old_name, new_name from nickname_reclaims
              where server_id = ${serverId} and user_id in (${sql.join(
                ids.map((i) => sql`${i}::uuid`),
                sql`, `,
              )})
              order by user_id, created_at desc`,
        )
        .catch(() => [])) as unknown as { user_id: string; old_name: string | null; new_name: string | null }[])
    : [];
  const holders = new Map<string, Holder>();
  for (const id of ids) {
    const c = chars.find((x) => x.userId === id);
    const rot = (c?.rotations ?? null) as Record<string, string> | null;
    const rc = reclaimed.find((r) => r.user_id === id);
    const name = c && rc?.old_name && rc.new_name === c.nickname ? rc.old_name : c?.nickname;
    holders.set(id, {
      userId: id,
      name: name ?? LEFT_NAME,
      left: !c,
      avatarUrl: rot?.south ?? null,
      faceBox: (c?.options as Record<string, unknown> | null)?.faceBox ?? null,
    });
  }
  const book = buildThroneBook(raw, now);
  const pieces = buildPieces(book, raw, (id) => holders.get(id)?.name ?? LEFT_NAME);
  return { book, raw, holders, pieces };
}

export function pieceHash(p: Piece): string {
  return createHash('sha1').update(JSON.stringify([p.key, p.lines, p.markers])).digest('hex').slice(0, 20);
}

export async function readThroneTexts(serverId: number): Promise<Map<string, ThroneBookTextRow>> {
  const rows = await db
    .select()
    .from(throneBookTexts)
    .where(eq(throneBookTexts.serverId, serverId))
    .catch(() => [] as ThroneBookTextRow[]);
  return new Map(rows.map((r) => [r.key, r]));
}

export async function countPendingThroneProposals(): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(throneBookTexts)
    .where(and(isNotNull(throneBookTexts.proposed), eq(throneBookTexts.retired, false)))
    .catch(() => [{ n: 0 }]);
  return rows[0]?.n ?? 0;
}

export type ThroneSyncResult = { proposed: number; skipped: number; failed: number; retired: number };

/** 사실표가 바뀐 조각에만 제안을 만든다. force면 모든 조각에 새 제안, only면 그 조각만. */
export async function syncThroneTexts(serverId: number, opts: { force?: boolean; only?: string } = {}): Promise<ThroneSyncResult> {
  const { pieces } = await loadThroneData(serverId);
  const stored = await readThroneTexts(serverId);
  const out: ThroneSyncResult = { proposed: 0, skipped: 0, failed: 0, retired: 0 };
  const live = new Set(pieces.map((p) => p.key));
  for (const [key, row] of stored) {
    if (live.has(key) === !row.retired) continue;
    await db
      .update(throneBookTexts)
      .set({ retired: !live.has(key) })
      .where(and(eq(throneBookTexts.serverId, serverId), eq(throneBookTexts.key, key)));
    if (!live.has(key)) out.retired += 1;
  }
  for (const p of pieces) {
    if (opts.only && opts.only !== p.key) continue;
    const row = stored.get(p.key);
    const hash = pieceHash(p);
    const seen = row && (row.factsHash === hash || row.proposedFactsHash === hash);
    if (seen && !opts.force) {
      out.skipped += 1;
      continue;
    }
    let text: PieceText | null = null;
    try {
      text = await narratePiece(p);
    } catch (e) {
      console.warn('[history.throne] 생성 실패:', p.key, (e as Error).message);
    }
    if (text) out.proposed += 1;
    else out.failed += 1;
    const proposal = text ? { proposed: text, proposedFactsHash: hash, proposedAt: new Date() } : {};
    if (!row) {
      await db
        .insert(throneBookTexts)
        .values({ serverId, key: p.key, body: p.fallback, factsHash: '', source: 'code', ...proposal })
        .onConflictDoNothing();
    } else if (text) {
      await db
        .update(throneBookTexts)
        .set(proposal)
        .where(and(eq(throneBookTexts.serverId, serverId), eq(throneBookTexts.key, p.key)));
    }
  }
  return out;
}

/** 제안 적용 — 제안 글이 정본이 되고, 그 사실표 해시가 정본의 해시가 된다. */
export async function applyThroneProposal(serverId: number, key: string): Promise<'ok' | 'NO_PROPOSAL'> {
  const rows = await db
    .update(throneBookTexts)
    .set({
      body: sql`${throneBookTexts.proposed}`,
      factsHash: sql`coalesce(${throneBookTexts.proposedFactsHash}, ${throneBookTexts.factsHash})`,
      source: 'ai',
      proposed: null,
      proposedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(throneBookTexts.serverId, serverId), eq(throneBookTexts.key, key), isNotNull(throneBookTexts.proposed)))
    .returning({ key: throneBookTexts.key });
  return rows.length > 0 ? 'ok' : 'NO_PROPOSAL';
}

/** 제안 버림 — 해시는 남겨 같은 사실표로 다시 제안하지 않는다. */
export async function dismissThroneProposal(serverId: number, key: string): Promise<void> {
  await db
    .update(throneBookTexts)
    .set({ proposed: null, proposedAt: null })
    .where(and(eq(throneBookTexts.serverId, serverId), eq(throneBookTexts.key, key)));
}

/** 운영자 수정 저장 — 기다리던 제안이 있었다면 그 사실표까지 보고 쓴 글로 쳐서 제안을 닫는다. */
export async function saveThroneTextManual(serverId: number, key: string, body: PieceText): Promise<'ok' | 'NO_ROW'> {
  const rows = await db
    .update(throneBookTexts)
    .set({
      body,
      source: 'manual',
      factsHash: sql`coalesce(${throneBookTexts.proposedFactsHash}, ${throneBookTexts.factsHash})`,
      proposed: null,
      proposedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(throneBookTexts.serverId, serverId), eq(throneBookTexts.key, key)))
    .returning({ key: throneBookTexts.key });
  return rows.length > 0 ? 'ok' : 'NO_ROW';
}
