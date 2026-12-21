import Link from 'next/link';
import { and, eq, gt, gte, inArray, isNull, lt, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { paymentAlerts } from '@/lib/db/schema/payment';
import { clientErrors } from '@/lib/db/schema/ops';
import { userProfiles, profileGenerationJobs } from '@/lib/db/schema/avatar';
import { supportInquiries } from '@/lib/db/schema/support';
import { countPendingEraProposals } from '@/lib/game/history/era-store';
import { countPendingThroneProposals } from '@/lib/game/history/throne-store';

/**
 * 관리자 허브 — /admin. (admin) 레이아웃이 접근을 게이트하므로 여기선 메뉴만.
 * 각 운영 페이지로 진입하는 카드 링크 + 미처리 건수 배지. 새 admin 페이지 추가 시 MENU에 1줄 추가.
 */
export const dynamic = 'force-dynamic';

/** 페이지별 미처리(액션 필요) 건수 — href 키로 배지 매핑. */
async function pendingCounts(): Promise<Record<string, number>> {
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  // 아바타 검수 배지 = 오늘(KST) 미검수 = 종결 상태(통과/AI거절/실패)인데 운영자 결정 전.
  const kstToday = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const dayMs = new Date(`${kstToday}T00:00:00+09:00`).getTime();
  const dayStart = new Date(dayMs);
  const dayEnd = new Date(dayMs + 24 * 3600 * 1000);
  const [alerts, reports, genTodo, cerrors, supportOpen, eraProposals, throneProposals] = await Promise.all([
    // 미해결 결제 사고.
    one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(paymentAlerts)
        .where(eq(paymentAlerts.resolved, false)),
    ),
    // 신고 누적(운영자 미조치) 프로필 수.
    one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(userProfiles)
        .where(gt(userProfiles.reportCount, 0)),
    ),
    // 오늘 미검수(운영자 결정 전 종결 잡).
    one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(profileGenerationJobs)
        .where(
          and(
            inArray(profileGenerationJobs.status, ['accepted', 'rejected_ai', 'failed']),
            isNull(profileGenerationJobs.adminDecision),
            gte(profileGenerationJobs.createdAt, dayStart),
            lt(profileGenerationJobs.createdAt, dayEnd),
          ),
        ),
    ),
    // 미해결 클라이언트 에러 그룹.
    one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(clientErrors)
        .where(eq(clientErrors.resolved, false)),
    ),
    // 미답변 고객센터 문의(마이그레이션 미적용 시 0으로 degrade — 허브 보호).
    one(
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(supportInquiries)
        .where(eq(supportInquiries.status, 'open')),
    ).catch(() => 0),
    // 적용을 기다리는 역사 시대 요약 제안(0203 적용 전이면 0).
    countPendingEraProposals(),
    countPendingThroneProposals(),
  ]);
  return {
    '/admin/alerts': alerts,
    '/admin/reports': reports,
    '/admin/profile-gen': genTodo,
    '/admin/client-errors': cerrors,
    '/admin/support': supportOpen,
    '/admin/history-eras': eraProposals,
    '/admin/history-thrones': throneProposals,
  };
}

const MENU: { href: string; icon: string; title: string; desc: string; external?: boolean }[] = [
  {
    href: '/admin/dashboard',
    icon: '📊',
    title: '운영 대시보드',
    desc: '오늘 가입·DAU·매출·활동 + 헬스 인바리언트(크론·정산 침묵 장애 감지)',
  },
  {
    href: '/admin/users',
    icon: '👤',
    title: '유저 조회',
    desc: '닉네임 검색 → 계정 360도(지갑·장착·결제·아바타) + 선제 정지/경고',
  },
  {
    href: '/admin/history-eras',
    icon: '📜',
    title: '역사 시대 요약',
    desc: '역사 페이지 장(章) 요약 검수 — 이야기꾼 제안 확인 후 적용·수정, 새 제안 받기',
  },
  {
    href: '/admin/history-thrones',
    icon: '👑',
    title: '왕좌의 계보',
    desc: '역사 위키 왕좌의 계보 글 검수 — 이야기꾼 제안 확인 후 적용·수정, 새 제안 받기',
  },
  {
    href: '/admin/avatar-returns',
    icon: '↩️',
    title: '아바타 반환 검토',
    desc: '반환 신청(즉시 회수됨)의 지급액 판정 — 전액(결과 하자)/절반(변심), 우편 지급',
  },
  {
    href: '/admin/profile-gen',
    icon: '🎨',
    title: '아바타 생성 검수',
    desc: '생성 성공·실패 내역 조회, 통과 회수+환불 / 실패 아바타 지급 (분쟁 처리)',
  },
  {
    href: '/admin/emblem-review',
    icon: '🛡️',
    title: '길드 문양 검수',
    desc: '생성 문양 조회·제거(활성 해제+길드장 통지), 유료 재생성 환불 (분쟁 처리)',
  },
  {
    href: '/admin/chat',
    icon: '🗨️',
    title: '채팅 검수',
    desc: '일반·길드·귓속말 원본 열람(숨김 포함), 숨김·채팅 금지, 채팅 ON/OFF 킬스위치',
  },
  {
    href: '/admin/reports',
    icon: '🚩',
    title: '프로필 신고',
    desc: '신고 누적 프로필 확인 및 비공개 조치',
  },
  {
    href: '/admin/support',
    icon: '💬',
    title: '고객센터 문의',
    desc: '유저 문의 확인·답변 (우편 + 앱 알림 발송)',
  },
  {
    href: '/admin/announcements',
    icon: '📋',
    title: '공지사항',
    desc: '전역 공지 작성·발행·고정 (홈 게시판·강제 팝업 노출)',
  },
  {
    href: '/admin/preview',
    icon: '🔍',
    title: '공개 전 검수',
    desc: '점령전 연대기(자정 공개)·대난투 우승 트로피(10시 공개) 미리보기·수정·재생성',
  },
  {
    href: '/admin/mail',
    icon: '📬',
    title: '운영자 우편 발송',
    desc: '유저에게 다이아·보급상자·공지 우편 발송',
  },
  {
    href: '/admin/payments',
    icon: '💳',
    title: '결제 내역 · 환불',
    desc: '결제건 조회, 결제완료 건 환불(포트원 취소 + 재화 회수)',
  },
  {
    href: '/admin/alerts',
    icon: '🔔',
    title: '결제 사고 알림',
    desc: '미지급·환불 미회수·금액불일치 등 사고 감지 내역, 자동치유 재시도/해결 처리',
  },
  {
    href: '/admin/servers',
    icon: '🗄️',
    title: '서버 상태',
    desc: '정상/포화/닫힘 전환 — 포화는 신규 생성만 차단, 닫힘은 크론 순회에서 제외',
  },
  {
    href: '/admin/world-boss',
    icon: '🔥',
    title: '월드보스 소환',
    desc: '서버·구역 지정 즉시/예약 소환 · 예정 취소 · 동시에 2마리는 한 번 더 확인',
  },
  {
    href: '/admin/maintenance',
    icon: '🔧',
    title: '서버 점검',
    desc: '점검/긴급정지 토글(시간지정·무기한). 일반 유저는 점검화면, 어드민은 정상 접근',
  },
  {
    href: '/admin/client-errors',
    icon: '🐞',
    title: '클라이언트 에러',
    desc: '사용자 기기 전역 에러 수집(그룹화·발생횟수). 해결 처리',
  },
  {
    href: '/admin/christmas',
    icon: '🎄',
    title: '크리스마스 강화 대회 정산',
    desc: '장비별 최종 순위 확인(마감 시각 기준) → 마감 뒤 정산·지급(우편 💎📦 + 칭호). 서버당 1회',
  },
];

export default async function AdminHubPage() {
  const counts = await pendingCounts();
  return (
    <div className="mx-auto w-full max-w-[760px] space-y-4 px-4 py-6 text-zinc-100">
      <h1 className="text-xl font-bold">🛠️ 관리자 메뉴</h1>
      <p className="text-xs text-zinc-500">운영 페이지로 이동합니다. 숫자 배지 = 미처리 건수.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {MENU.map((m) => {
          const n = counts[m.href] ?? 0;
          const inner = (
            <>
              <div className="relative text-2xl">
                {m.icon}
                {n > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {n > 99 ? '99+' : n}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-bold">
                  {m.title}
                  {n > 0 && <span className="text-xs font-bold text-red-400">{n}</span>}
                </div>
                <div className="mt-0.5 text-xs text-zinc-400">{m.desc}</div>
              </div>
            </>
          );
          const cls = `flex items-start gap-3 rounded-2xl border bg-zinc-900/50 p-4 transition hover:bg-zinc-900 ${
            n > 0 ? 'border-red-800/60 hover:border-red-600' : 'border-zinc-800 hover:border-amber-600'
          }`;
          // prefetch=false — 어드민 페이지는 전부 force-dynamic 중쿼리라, 메뉴 진입만으로
          // 10여 페이지가 동시 렌더되며 DB 풀 버스트를 만든다(2026-07-07 장애 증폭 요인).
          return m.external ? (
            <a key={m.href} href={m.href} target="_blank" rel="noopener noreferrer" className={cls}>
              {inner}
            </a>
          ) : (
            <Link key={m.href} href={m.href} prefetch={false} className={cls}>
              {inner}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
