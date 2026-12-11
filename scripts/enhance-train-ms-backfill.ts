// 강화 누적 표 단련 시간 백필(2026-12-11, 0261) — enhance_stats.train_ms를 기존 강화 기록의 합으로 채운다.
//   실행: bun run scripts/enhance-train-ms-backfill.ts [--apply] [DATABASE_URL]   (기본 dry-run · .env.local DATABASE_URL)
//   순서: 0261 적용 → 이 스크립트 --apply → 코드 배포(하루 활동 통산이 train_ms를 읽는다).
//   프로덕션은 URL을 명시(PROD_DATABASE_URL 값).
//   - 0261 적용 직후부터 새 수령은 train_ms에 더해진다. 유저마다 두 단계로 덮어쓴다(검수 12-11 — 기록 200만 건 유저의 합을
//     행 잠금을 쥔 채 구하면 그동안 그 유저의 수령이 수 초 막혔다):
//       1) 잠금 없이 id ≤ m 기록의 합·개수를 구한다(m = 그 시점 최대 id).
//       2) 행을 for update로 잠근 뒤 최근 5분(cut 이후) 기록 중 id ≤ m 개수가 그대로인지 확인하고(id는 커밋 전에 매겨져
//          늦게 커밋된 작은 id가 있을 수 있다 — 그런 기록은 진행 중이던 수령뿐이라 최근 5분 안에 있다. 다르면 잠금 안에서
//          전체 합으로 다시 구한다), cut 이후·id > m 기록만 더해 덮어쓴다. 두 확인 모두 (user_id, created_at) 인덱스로 짧게 끝난다.
//     잠금 뒤 문장은 새 스냅샷이라 잠금 전 커밋된 수령은 합에 들어가고, 뒤에 오는 수령은 잠금을 기다렸다가 이 값 위에
//     더해진다 — 빠지거나 두 번 세는 기록이 없다.
//   - 단련 시간 정의는 enhance_stats_next와 같다: elapsed_ms + reduced_ms.
//   - 이미 맞는 행(합과 같음)은 갱신하지 않는다 — 재실행 안전.
//   - 기록 많은 유저는 수 초 걸린다. statement_timeout은 트랜잭션 안에서만 푼다(SET LOCAL — 세션 SET은 풀러로 샌다).
import postgres from 'postgres';

const apply = process.argv.includes('--apply');
const url = process.argv.find((a) => a.startsWith('postgres')) ?? process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL 필요');
const sql = postgres(url, { prepare: false, max: 1 });

type Target = { user_id: string; server_id: number; total: number };

async function main(): Promise<void> {
  const list = (await sql.begin('read only', (tx) => tx`
    select user_id::text, server_id, total from enhance_stats where ready and total > 0 order by total
  `)) as unknown as Target[];
  console.log(`대상 ${list.length}행 · 최대 기록 ${(list.at(-1)?.total ?? 0).toLocaleString()}건`);
  if (!apply) {
    console.log('dry-run — --apply로 실행');
    return;
  }
  let changed = 0;
  let done = 0;
  const t0 = Date.now();
  for (const t of list) {
    const t1 = Date.now();
    const [pre] = (await sql.begin('read only', async (tx) => {
      await tx`set local statement_timeout = 0`;
      // max(id + 0) — 그냥 max(id)면 플래너가 기본키를 거꾸로 훑으며 이 유저 행을 찾아 행마다 수 초(12-11 실측 526만 행 훑기).
      return tx`
        with m as (select coalesce(max(id + 0), 0) m, now() - interval '5 minutes' cut from enhancement_logs
                   where user_id = ${t.user_id}::uuid and server_id = ${t.server_id})
        select m.m::text m, m.cut::text cut, coalesce(sum(l.elapsed_ms + l.reduced_ms), 0)::text v,
               count(l.id) filter (where l.created_at >= m.cut)::text nr
        from m left join enhancement_logs l
          on l.user_id = ${t.user_id}::uuid and l.server_id = ${t.server_id} and l.id <= m.m
        group by m.m, m.cut
      `;
    })) as unknown as { m: string; cut: string; v: string; nr: string }[];
    const [r] = await sql.begin(async (tx) => {
      await tx`set local statement_timeout = 0`;
      await tx`set local lock_timeout = '10s'`;
      await tx`select 1 from enhance_stats where user_id = ${t.user_id}::uuid and server_id = ${t.server_id} for update`;
      return tx`
        with recent as (
          select id, elapsed_ms + reduced_ms ms from enhancement_logs
          where user_id = ${t.user_id}::uuid and created_at >= ${pre.cut}::timestamptz and server_id = ${t.server_id}
        ),
        s as (
          select case when (select count(*) from recent where id <= ${pre.m}::bigint) = ${pre.nr}::bigint
                   then ${pre.v}::bigint + coalesce((select sum(ms) from recent where id > ${pre.m}::bigint), 0)
                   else (select coalesce(sum(elapsed_ms + reduced_ms), 0) from enhancement_logs
                          where user_id = ${t.user_id}::uuid and server_id = ${t.server_id})
                 end::bigint v
        )
        update enhance_stats e set train_ms = s.v from s
        where e.user_id = ${t.user_id}::uuid and e.server_id = ${t.server_id} and e.train_ms is distinct from s.v
        returning 1 as ok
      `;
    });
    done++;
    if (r) changed++;
    const ms = Date.now() - t1;
    if (ms > 2000 || done % 500 === 0 || done === list.length) {
      console.log(`${done}/${list.length} · ${t.user_id.slice(0, 8)} s${t.server_id} ${t.total.toLocaleString()}건 ${ms}ms`);
    }
  }
  console.log(`완료 ${done}행 · 갱신 ${changed} · ${Math.round((Date.now() - t0) / 1000)}s`);
}

main()
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e);
    await sql.end();
    process.exit(1);
  });
