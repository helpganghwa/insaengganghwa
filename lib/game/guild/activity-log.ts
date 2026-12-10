import 'server-only';

import { and, desc, eq, inArray, ne } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { guildAuditLog } from '@/lib/db/schema/guild';
import { characters } from '@/lib/db/schema/server';
import { profiles } from '@/lib/db/schema/profiles';

/** 길드 홈 활동 피드 1건 — 닉네임·공개코드 해소(actor/target). 프로필 링크는 코드+서버. */
export type GuildLogEntry = {
  id: string;
  action: string;
  serverId: number;
  actorNickname: string | null;
  actorCode: string | null;
  targetNickname: string | null;
  targetCode: string | null;
  detail: Record<string, unknown> | null;
  createdAtIso: string;
};

/**
 * 길드 활동 로그 — guild_audit_log를 최신순으로 limit건. 행위자/대상 닉네임을 한 번에 해소.
 * 해산(disband)은 길드가 사라져 노출될 일이 없으므로 별도 제외 불필요.
 * set_perm(부길드장 권한 변경)은 감사 기록만 남기고 피드에는 숨긴다 — 유저에겐 의미 없는 내부 설정.
 */
export async function getGuildActivityLog(
  guildId: bigint,
  serverId: number,
  limit = 100,
): Promise<GuildLogEntry[]> {
  const rows = await db
    .select({
      id: guildAuditLog.id,
      action: guildAuditLog.action,
      actorUserId: guildAuditLog.actorUserId,
      targetUserId: guildAuditLog.targetUserId,
      detail: guildAuditLog.detail,
      createdAt: guildAuditLog.createdAt,
    })
    .from(guildAuditLog)
    .where(and(eq(guildAuditLog.guildId, guildId), ne(guildAuditLog.action, 'set_perm')))
    .orderBy(desc(guildAuditLog.createdAt))
    .limit(limit);

  const ids = [
    ...new Set(rows.flatMap((r) => [r.actorUserId, r.targetUserId]).filter((v): v is string => !!v)),
  ];
  const nameMap = new Map<string, string>();
  const codeMap = new Map<string, string>();
  if (ids.length) {
    const [chars, profs] = await Promise.all([
      db
        .select({ userId: characters.userId, nickname: characters.nickname })
        .from(characters)
        .where(and(eq(characters.serverId, serverId), inArray(characters.userId, ids))),
      db
        .select({ id: profiles.id, code: profiles.publicCode })
        .from(profiles)
        .where(inArray(profiles.id, ids)),
    ]);
    for (const c of chars) nameMap.set(c.userId, c.nickname);
    for (const p of profs) codeMap.set(p.id, p.code);
  }

  return rows.map((r) => {
    // 계정 삭제로 남은 'leave'는 그때 닉네임을 detail에 담았다 — 캐릭터가 없거나(삭제) 새 캐릭터로 다시 시작해 닉네임이
    // 달라졌으면 그 닉네임을 쓰고 프로필 링크는 걸지 않는다(새 캐릭터와 이어 보이지 않게).
    const snap =
      r.action === 'leave' ? (r.detail as { nickname?: unknown } | null)?.nickname : undefined;
    const current = r.actorUserId ? (nameMap.get(r.actorUserId) ?? null) : null;
    const gone = typeof snap === 'string' && snap !== current;
    return {
      id: r.id.toString(),
      action: r.action,
      serverId,
      actorNickname: gone ? snap : current,
      actorCode: gone ? null : r.actorUserId ? (codeMap.get(r.actorUserId) ?? null) : null,
      targetNickname: r.targetUserId ? (nameMap.get(r.targetUserId) ?? null) : null,
      targetCode: r.targetUserId ? (codeMap.get(r.targetUserId) ?? null) : null,
      detail: (r.detail as Record<string, unknown> | null) ?? null,
      createdAtIso: r.createdAt.toISOString(),
    };
  });
}
