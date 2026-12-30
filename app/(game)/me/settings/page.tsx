import Link from 'next/link';
import { WikiLink } from '@/components/WikiLink';
import { and, eq } from 'drizzle-orm';

import { getSessionUserId, isReviewerAccount } from '@/lib/auth/session';
import { isCbtPaidHidden } from '@/lib/auth/test-accounts';
import { getActiveServerId } from '@/lib/game/servers';
import { RECAP_SERVER_ID, recapOpen } from '@/lib/game/recap/period';
import { countServers, listServersForUser } from '@/lib/game/server-select';
import { db } from '@/lib/db/client';
import { withTimeout } from '@/lib/db/with-timeout';
import { profiles } from '@/lib/db/schema/profiles';
import { characters } from '@/lib/db/schema/server';
import { SignOutButton } from '@/components/SignOutButton';

import { LocalToggle } from './SettingsControls';
import { PageHeader } from '@/components/ui/PageHeader';
import { NicknameRow } from './NicknameRow';
import { CodeRow } from './CodeRow';
import { PushSettings } from './PushSettings';
import { SupportModal } from './SupportModal';
import { WithdrawButton } from './WithdrawButton';
import { IdentityVerifyRow } from './IdentityVerifyRow';

/** 설정 — WIREFRAMES §9. 알림/서버/계정/가이드/약관/로그아웃. */
export default async function SettingsPage() {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const serverId = await getActiveServerId();
  const serverCount = await countServers().catch(() => 1);
  const serverName =
    serverCount > 1
      ? ((await listServersForUser(userId).catch(() => [])).find((sv) => sv.id === serverId)
          ?.name ?? `${serverId}서버`)
      : '';

  // 콜드 DB 커넥션 hang 시 페이지 무한 대기 방지 — 실패 시 기본값으로 degrade(2026-05-29).
  const pRows = await withTimeout(
    db
      .select({
        nickname: characters.nickname,
        publicCode: profiles.publicCode,
        verifiedAt: profiles.identityVerifiedAt,
        diamond: characters.diamond,
        nicknameChangedCount: characters.nicknameChangedCount,
        pushEnhance: profiles.pushEnhance,
        pushRaid: profiles.pushRaid,
        pushProfile: profiles.pushProfile,
        pushReferral: profiles.pushReferral,
        pushChatMention: profiles.pushChatMention,
        pushGuildJoin: profiles.pushGuildJoin,
        pushExpedition: profiles.pushExpedition,
        pushWorldBoss: profiles.pushWorldBoss,
        pushEnhanceMode: profiles.pushEnhanceMode,
      })
      .from(profiles)
      .leftJoin(
        characters,
        and(eq(characters.userId, profiles.id), eq(characters.serverId, serverId)),
      )
      .where(eq(profiles.id, userId))
      .limit(1),
    3500,
    'settings.profile',
  ).catch(() => []);
  const [p] = pRows;
  // 심사(cbt) 계정은 실명 PASS 인증을 시킬 수 없어 항상 인증 완료로 표시한다(결제 게이트도
  // 동일하게 통과 — purchase.ts createOrder). 실유저 표시는 그대로 profiles 값을 따른다.
  const verified = p?.verifiedAt != null || (await isReviewerAccount().catch(() => false));

  return (
    <>
      <div className="px-4 pt-3 pb-3">
        <PageHeader title="설정" fallback="/me" />
      </div>
      <div className="space-y-4 px-4 pb-4">
        <Section title="알림 / 사운드">
          <LocalToggle storageKey="ig:sound" label="효과음" />
          <Divider />
          {/* 배경음 — 기본 OFF(강제 노출 피로 방지). 켜면 게임 화면에서 즉시 재생(ig:bgm-change). */}
          <LocalToggle
            storageKey="ig:bgm"
            label="배경음"
            defaultOn={false}
            eventName="ig:bgm-change"
          />
          <Divider />
          <PushSettings
            initialEnhance={p?.pushEnhance ?? true}
            initialRaid={p?.pushRaid ?? true}
            initialProfile={p?.pushProfile ?? true}
            initialReferral={p?.pushReferral ?? true}
            initialChatMention={p?.pushChatMention ?? true}
            initialGuildJoin={p?.pushGuildJoin ?? true}
            initialExpedition={p?.pushExpedition ?? true}
            initialWorldBoss={p?.pushWorldBoss ?? true}
            initialEnhanceMode={p?.pushEnhanceMode ?? 'batched'}
          />
        </Section>

        {serverCount > 1 && (
          <Section title="서버">
            <Row label="현재 서버">
              <span className="text-sm font-semibold">{serverName}</span>
            </Row>
            <Divider />
            <p className="px-3 py-2 text-[11px] leading-relaxed text-zinc-500">
              서버 변경은 로그아웃 후 로그인 화면에서 선택하세요.
            </p>
          </Section>
        )}

        <Section title="계정">
          <Row label="닉네임">
            <NicknameRow
              current={p?.nickname ?? '플레이어'}
              changedCount={p?.nicknameChangedCount ?? 0}
              diamond={String(p?.diamond ?? 0n)}
            />
          </Row>
          <Divider />
          {/* 내 코드 — 친구 검색·문의 식별용 공개 코드 조회/복사(2026-07-13 요청). */}
          <Row label="코드">
            <CodeRow code={p?.publicCode ?? '------'} />
          </Row>
          <Divider />
          <Row label="로그인 방식">
            <span className="text-sm text-zinc-500">카카오</span>
          </Row>
          {/* 본인인증 = 결제 전용 → CBT 기간엔 결제와 함께 숨김(isCbtPaidHidden). 노출 시 CBT 유저가
            불필요하게 KMC/PASS 실인증(건당 비용·실명/생년 PII 수집)을 하게 됨. 정식 오픈(게이트 off) 시 노출. */}
          {isCbtPaidHidden() ? null : (
            <>
              <Divider />
              <Row label="본인인증">
                <IdentityVerifyRow
                  verified={verified}
                  storeId={process.env.PORTONE_STORE_ID || process.env.NEXT_PUBLIC_PORTONE_STORE_ID}
                  channelKey={
                    process.env.PORTONE_IDENTITY_CHANNEL_KEY ||
                    process.env.NEXT_PUBLIC_PORTONE_IDENTITY_CHANNEL_KEY
                  }
                />
              </Row>
            </>
          )}
        </Section>

        <Section title="가이드">
          {/* 역사 위키(2026-09-18) — 점령전 기록을 시대별로. 위키와 같은 새 창 규칙. */}
          <SettingLink href="/history" label="역사 위키" hard historyServerId={serverId} />
          <Divider />
          <SettingLink href="/wiki" label="공식 위키" hard />
          {/* 2026 결산 — 배너가 내려간 뒤 다시 보는 자리(첫 대륙만, 12/31 11시 공개 뒤. 스테이징은 늘) */}
          {serverId === RECAP_SERVER_ID && (recapOpen() || process.env.VERCEL_ENV !== 'production') ? (
            <>
              <Divider />
              <SettingLink href="/recap" label="2026 결산" />
            </>
          ) : null}
        </Section>

        <Section title="약관 / 문의">
          <SettingLink href="/legal/terms" label="이용약관" />
          <Divider />
          <SettingLink href="/legal/privacy" label="개인정보처리방침" />
          <Divider />
          <SettingLink href="/legal/refund" label="환불·청약철회 안내" />
          <Divider />
          <SettingLink href="/legal/youth" label="청소년보호정책" />
          <Divider />
          <SettingLink href="/probability" label="확률 공시" />
          <Divider />
          <SupportModal
            nickname={p?.nickname ?? '플레이어'}
            publicCode={p?.publicCode ?? '------'}
            serverName={serverName}
          />
        </Section>

        <SignOutButton className="w-full rounded-xl border border-zinc-200 py-3 text-sm font-medium text-red-600 disabled:opacity-60 dark:border-zinc-800">
          로그아웃
        </SignOutButton>

        <WithdrawButton />
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 px-1 text-xs font-semibold text-zinc-500">{title}</h2>
      <div className="isolate overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        {children}
      </div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 py-2.5">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

function SettingLink({
  href,
  label,
  hard,
  historyServerId,
}: {
  href: string;
  label: string;
  hard?: boolean;
  /** 역사 위키는 서버를 쿼리스트링으로만 구분한다 — 지금 보고 있는 서버를 달아 보낸다(2026-09-21 ⑦). */
  historyServerId?: number;
}) {
  // hard: 위키처럼 viewport를 재정의하는 페이지는 통짜 <a> + 새 창으로 연다 —
  // 소프트 내비는 루트를 재렌더하지 않고, PWA에서도 게임 창을 벗어나 브라우저로 열려야 한다.
  // PWA(standalone)에선 WikiLink가 cross-origin으로 열어 브라우저 뷰를 강제 분리한다.
  if (hard) {
    return (
      <WikiLink
        path={href === '/history' ? '/history' : '/wiki'}
        query={href === '/history' && historyServerId && historyServerId !== 1 ? `?s=${historyServerId}` : ''}
        className="flex items-center px-3 py-2.5"
      >
        <span className="text-sm">{label}</span>
      </WikiLink>
    );
  }
  return (
    <Link prefetch={false} href={href} className="flex items-center px-3 py-2.5">
      <span className="text-sm">{label}</span>
    </Link>
  );
}

function Divider() {
  return <div className="mx-3 border-t border-zinc-100 dark:border-zinc-900" />;
}
