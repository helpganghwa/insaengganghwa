/**
 * 크리스마스 보급 우편 3통 예약(프로덕션) — 기본은 드라이런(읽기 전용 확인만). --apply 일 때만 등록.
 * 실행: bun --env-file=.env.local scripts/christmas-schedule-mails.ts [--apply]
 * ⚠ 크리스마스 코드(우편 payload.xmasDice 수령)가 프로덕션에 배포된 뒤에만 --apply(사용자 결정 12-18).
 * 전 서버(server_id null)·푸시 켬·payload 💎1,000 + 📦 3슬롯 10개씩 + 성탄 보드 주사위 5.
 */
import postgres from 'postgres';
const APPLY = process.argv.includes('--apply');
const sql = postgres(process.env.PROD_DATABASE_URL!, { prepare: false, max: 1 });
const payload = { diamond: 1000, boxes: { weapon: 10, armor: 10, accessory: 10 }, xmasDice: 5 };
const MAILS = [
  { at: '2026-12-24T20:00:00+09:00', title: '이브의 선물 자루', body: '산타가 하루 일찍 대장간에 들렀습니다. 선물 자루에 성탄 보드 주사위도 함께 넣어 두었습니다.' },
  { at: '2026-12-25T20:00:00+09:00', title: '메리 크리스마스', body: '성탄 밤입니다. 트리 아래 선물을 열고, 주사위를 굴려 보세요.' },
  { at: '2026-12-26T20:00:00+09:00', title: '마지막 선물 자루', body: '산타의 마지막 보급입니다. 성탄 보드와 강화 대회는 12월 31일 밤 11시 59분까지 열려 있습니다.' },
];
const ro = await sql.begin('read only', async (tx) => {
  const last = await tx`select admin_id::text a from admin_scheduled_mails order by id desc limit 1`;
  const around = await tx`select id::text, title, scheduled_at, push, sent_at, canceled_at from admin_scheduled_mails
    where scheduled_at between '2026-12-22' and '2027-01-05' order by scheduled_at`;
  const dup = await tx`select id::text, title from admin_scheduled_mails where title = any(${MAILS.map((m) => m.title)}) and canceled_at is null and scheduled_at > now() - interval '30 days'`;
  return { admin: last[0]?.a as string | undefined, around, dup };
});
console.log(JSON.stringify({ adminFound: !!ro.admin, around: ro.around, dup: ro.dup }, null, 1));
if (!ro.admin) throw new Error('admin 없음');
if (APPLY) {
  if (ro.dup.length) throw new Error('이미 같은 제목 예약 있음');
  const ids = await sql.begin(async (tx) => {
    const out: string[] = [];
    for (const m of MAILS) {
      const [r] = await tx`insert into admin_scheduled_mails (admin_id, title, body, payload, push, server_id, scheduled_at)
        values (${ro.admin!}::uuid, ${m.title}, ${m.body}, ${sql.json(payload)}, true, null, ${m.at}::timestamptz) returning id::text id`;
      out.push(r!.id);
    }
    return out;
  });
  const chk = await sql`select id::text, title, jsonb_typeof(payload) t, payload, push, server_id, scheduled_at from admin_scheduled_mails where id = any(${ids}::bigint[]) order by id`;
  console.log('APPLIED', JSON.stringify(chk, null, 1));
} else {
  console.log('DRY RUN — 등록 예정:', JSON.stringify(MAILS.map((m) => ({ ...m, payload, push: true, server: '전체' })), null, 1));
}
await sql.end();
