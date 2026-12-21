/**
 * 왕좌 재위 기록(0265 throne_reigns) 첫 채우기 — 역사 위키 '왕좌의 계보'의 8월 24일부터 지금까지.
 *
 * 출처 두 곳을 시간순으로 합친다.
 *  - guild_audit_log(achv_rank_leader): 오픈 첫날부터 남아 있다. 길드원이 1위에 올랐을 때만 적혔다.
 *  - world_events(rank_leader): 9월 22일부터. 길드와 상관없이 모든 1위 교체.
 * 같은 교체가 두 곳에 함께 적힌 경우가 많아, 지표별로 시간순 정렬한 뒤 같은 사람이 이어지면 하나로 합친다.
 * 마지막 줄의 주인이 지금의 1위(ranking_leaders)와 다르면 그 갱신 시각부터 지금의 1위 줄을 붙인다.
 *
 * 서버의 기존 줄을 지우고 다시 넣는다(한 트랜잭션) — 크론이 먼저 열어 둔 줄이 있어도 정본으로 바뀐다. 여러 번 돌려도 같다.
 *
 * 사용:
 *   bun run scripts/backfill-throne-reigns.ts                         # DATABASE_URL, 미리보기(쓰기 없음)
 *   bun run scripts/backfill-throne-reigns.ts --apply                 # DATABASE_URL에 기록
 *   bun run scripts/backfill-throne-reigns.ts --apply PROD_DATABASE_URL --server=1
 */
import { config } from 'dotenv';
import postgres from 'postgres';

config({ path: '.env.local' });

const apply = process.argv.includes('--apply');
const urlEnv = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'DATABASE_URL';
const serverId = Number(process.argv.find((a) => a.startsWith('--server='))?.slice(9) ?? '1');
const url = process.env[urlEnv];
if (!url) {
  console.error(`${urlEnv} 미설정 — .env.local 확인`);
  process.exit(1);
}

type Ev = { metric: string; userId: string; at: Date };
type Reign = { metric: string; userId: string; startedAt: Date; endedAt: Date | null };

const sql = postgres(url, { prepare: false, max: 1 });

async function main(): Promise<void> {
  const evs = await sql<Ev[]>`
    select detail->>'metric' as metric, actor_user_id::text as "userId", created_at as at
      from guild_audit_log
     where server_id = ${serverId} and action = 'achv_rank_leader' and actor_user_id is not null
    union all
    select detail->>'metric', actor_user_id::text, created_at
      from world_events
     where server_id = ${serverId} and type = 'rank_leader' and actor_user_id is not null
     order by 1, 3`;
  const now = await sql<{ metric: string; userId: string; updatedAt: Date }[]>`
    select metric, user_id::text as "userId", updated_at as "updatedAt" from ranking_leaders where server_id = ${serverId}`;

  const reigns: Reign[] = [];
  const byMetric = new Map<string, Ev[]>();
  for (const e of evs) {
    if (!e.metric) continue;
    if (!byMetric.has(e.metric)) byMetric.set(e.metric, []);
    byMetric.get(e.metric)!.push(e);
  }
  for (const cur of now) if (!byMetric.has(cur.metric)) byMetric.set(cur.metric, []);

  for (const [metric, list] of byMetric) {
    const mine: Reign[] = [];
    for (const e of list) {
      const last = mine[mine.length - 1];
      if (last && last.userId === e.userId) continue; // 같은 교체가 두 출처에 함께 적힌 것
      if (last) last.endedAt = e.at;
      mine.push({ metric, userId: e.userId, startedAt: e.at, endedAt: null });
    }
    const cur = now.find((n) => n.metric === metric);
    const last = mine[mine.length - 1];
    if (cur && last?.userId !== cur.userId) {
      const at = last && cur.updatedAt < last.startedAt ? last.startedAt : cur.updatedAt;
      if (last) last.endedAt = at;
      mine.push({ metric, userId: cur.userId, startedAt: at, endedAt: null });
    }
    reigns.push(...mine);
  }

  const summary = new Map<string, number>();
  for (const r of reigns) summary.set(r.metric, (summary.get(r.metric) ?? 0) + 1);
  console.log(`server ${serverId}: 출처 ${evs.length}건 → 재위 ${reigns.length}줄`, Object.fromEntries(summary));
  for (const r of reigns.filter((x) => x.endedAt === null)) console.log(`  지금 ${r.metric}: ${r.userId.slice(0, 8)}… ${r.startedAt.toISOString()}부터`);

  if (!apply) {
    console.log('미리보기 — 기록하려면 --apply');
    return;
  }
  await sql.begin(async (tx) => {
    await tx`delete from throne_reigns where server_id = ${serverId}`;
    for (const r of reigns) {
      await tx`insert into throne_reigns (server_id, metric, user_id, started_at, ended_at)
               values (${serverId}, ${r.metric}, ${r.userId}::uuid, ${r.startedAt}, ${r.endedAt})`;
    }
  });
  console.log(`기록 완료: ${reigns.length}줄`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
