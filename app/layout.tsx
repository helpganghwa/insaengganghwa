import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { headers } from 'next/headers';
import { Geist, Geist_Mono, Hahmlet, Noto_Serif_KR } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';
import '@/components/title-fx.css';
import { AppSessionMark } from '@/components/AppSessionMark';
import { ClientErrorReporter } from '@/components/ClientErrorReporter';
import { ServiceWorkerMount } from '@/components/ServiceWorkerMount';
import { KakaoPixel } from '@/components/KakaoPixel';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

// 후원 칭호 전용 명조(2026-08-26) — 결제 칭호만 세리프로 렌더해 다른 칭호와 서체부터 구분한다.
// preload 안 함(첫 화면 필수 아님) · 한글은 Google이 unicode-range로 분할 제공해 실제 다운로드는 사용 글리프 블록만.
// 900 — 무신 칭호의 한자 '武神'(TitleGl 캔버스가 굽는다, 2026-12-31).
const serifKr = Noto_Serif_KR({
  variable: '--font-serif-kr',
  weight: ['700', '900'],
  subsets: ['latin'],
  preload: false,
  display: 'swap',
});
// 무신 칭호(대난투 우승 100회, 2026-12-31) 한글 '무신' 전용 — 획 끝이 날카로운 굵은 명조. TitleGl 캔버스가 굽는다.
const hahmlet = Hahmlet({
  variable: '--font-hahmlet',
  weight: '900',
  subsets: ['latin'],
  preload: false,
  display: 'swap',
});
// 궁서(2026-09-26) — 최초 이정표 칭호 전용. 조선궁서체(조선일보 무료 배포, 개인·기업 무료·웹 임베딩 허용)를 칭호에 쓰는
// 글자만 서브셋(9KB). 이름이 바뀌면 docs/TITLES.md '최초 이정표 칭호'의 절차로 재서브셋.
const gungseo = localFont({
  src: './fonts/ChosunGs-titles.woff2',
  variable: '--font-gungseo',
  preload: false,
  display: 'swap',
});

export const metadata: Metadata = {
  // 절대 URL — manifest·OG·icons가 절대 경로로 직렬화되어야 PWA 설치 정상.
  // 도메인은 NEXT_PUBLIC_SITE_URL로 주입(서비스 주체/도메인 이전 대응 — docs/MIGRATION.md).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ganghwa.app'),
  // 검색용 title/description은 정보형(SEO 검수 A2·A4), 공유(OG)는 슬로건 유지 — 용도 분리.
  title: { default: '인생강화 — 방치형 강화 RPG', template: '%s — 인생강화' },
  description:
    '기다릴수록 성공 확률이 오르는 방치형 강화 RPG. 무기·방어구·장신구를 강화하고 레이드·대난투에서 겨루세요. 설치 없이 웹에서 무료로.',
  // 파라미터 변형(?s=·?error= 등) 중복 인덱싱 방지 — 페이지별 경로 상속(A3).
  alternates: { canonical: './' },
  applicationName: '인생강화',
  keywords: ['인생강화', '강화 게임', '방치형 RPG', '강화 RPG', '한국식 강화', '모바일 웹게임', 'idle RPG'],
  // 소셜 공유 카드(카카오톡·페북·검색) — 한국 게임 성장 최대 채널. 절대 URL은 metadataBase로 직렬화.
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: '인생강화',
    url: '/',
    title: '인생강화',
    description: '강화는 인생이다',
    images: [{ url: '/og.webp', width: 1200, height: 686, alt: '인생강화 — 강화는 인생이다' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '인생강화',
    description: '강화는 인생이다',
    images: ['/og.webp'],
  },
  // 검색엔진 소유확인 — 구글 서치콘솔 / 네이버 서치어드바이저(인증코드는 공개 메타태그).
  verification: {
    google: 'EJfPFW-vWJoP9tDZpj1_rrMhjkNGQfq0hmqAdazCi2o',
    other: {
      'naver-site-verification': 'd5b63ce66c7e89f5985af78950501db03c9ccc75',
    },
  },
  formatDetection: { telephone: false },
  // 크롬 번역 제안 끄기 — 한국어 전용 서비스라 번역 막대가 뜰 이유가 없고, 앱(TWA)에서는
  // 하단을 가려 UI를 덮는다(2026-09-11 내부 테스트에서 확인). <html translate="no">와 함께 건다.
  other: { google: 'notranslate' },
  // PWA: app/manifest.ts가 자동으로 <link rel="manifest"> 주입.
  // 아이콘은 app/icon.png(favicon) + app/apple-icon.png(iOS)도 Next convention으로
  // 자동 주입되지만, 사이즈/타입 명시를 위해 metadata에도 두 번 선언(중복 무해).
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  // iOS 홈 화면 추가 시 standalone(상단 사파리 chrome 제거) + 스플래쉬 화면.
  // iOS는 manifest를 읽지 않으므로 apple-touch-startup-image link로 직접 지정.
  // 디바이스별 media query 매칭 필수(매칭 안 되면 백색 빈 화면).
  appleWebApp: {
    capable: true,
    title: '인생강화',
    statusBarStyle: 'black-translucent',
    startupImage: [
      // iPhone 14/15 Pro Max (6.7") — 1290x2796
      {
        url: '/icons/splash-1290x2796.png',
        media:
          '(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
      },
      // iPhone 14/15 (6.1") — 1179x2556
      {
        url: '/icons/splash-1179x2556.png',
        media:
          '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
      },
      // iPhone 12/13/14 (6.1") — 1170x2532
      {
        url: '/icons/splash-1170x2532.png',
        media:
          '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
      },
      // iPhone 8/SE 2-3 (4.7") — 750x1334
      {
        url: '/icons/splash-750x1334.png',
        media:
          '(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
      },
    ],
  },
};

// 고정 390 — 출력 메타는 정확히 `<meta name="viewport" content="width=390">`.
// width=390만 있으면 브라우저가 initial-scale=기기폭/390을 자동 계산해 390 레이아웃을
// 화면에 꽉 맞춤(작은 폰 축소·큰 폰 확대, 모든 화면 동일 비율·좌우 여백0·가로 스크롤0).
// ⚠ initial-scale/maximum-scale/user-scalable=no 중 하나라도 들어가면 이 자동 핏이
//   무력화되어 375서 15px 가로 스크롤(검증됨).
//
// ⚠⚠ `initialScale: undefined`는 절대 제거 금지(불필요해 보여도). Next는 viewport
//   export를 기본값 `{ width:'device-width', initialScale:1 }`과 스프레드 병합한 뒤
//   null/undefined가 아닌 필드만 직렬화한다. 즉 `{ width:390 }`만 두면 기본값의
//   initialScale:1 이 살아남아 출력이 `width=390, initial-scale=1` → 375 가로 스크롤
//   재발. `initialScale: undefined`로 기본값 1을 덮어써야 출력에서 빠진다. 이것이
//   metadata API로 순수 width=390을 내는 유일한 방법(리터럴 <meta>는 Next 주입분과
//   중복되어 불가). CLAUDE §5.2.
// SSR에서 User-Agent로 '넓은 모바일 기기'(폴더블·태블릿) 판별 → device-width(정상 크기).
// width=390은 모바일에서 화면폭에 맞춰 스케일업하므로 폴드/태블릿은 과확대됨. 데스크톱은
// 스케일업 안 하므로 영향 없음(그대로 width=390, 390 컬럼 중앙). 펼침/접힘은 UA로 불가라 구분 안 함.
// initialScale: undefined는 순수 width=390 출력에 필수(§5.2).
// ⚠ 최신 크롬 UA 감축(모델→'K')은 Sec-CH-UA-Model 힌트로 보완. ⚠ iPadOS 13+는 Mac UA로
//   위장해 SSR 감지 불가(이 경우 width=390 유지 → 과확대, 클라 감지가 필요하면 추후 보완).
const FOLDABLE_UA = /SM-F9\d{2}|SM-W(?:9|20|21|22|23|24)\d{2}|Pixel Fold|Oppo Find N|vivo X Fold/i;

function isWideMobile(ua: string, model: string): boolean {
  if (FOLDABLE_UA.test(ua) || FOLDABLE_UA.test(model)) return true; // 폴더블
  if (/\bAndroid\b/i.test(ua) && !/\bMobile\b/i.test(ua)) return true; // 안드로이드 태블릿(폰엔 Mobile)
  if (/\biPad\b/i.test(ua)) return true; // 구형 iPad(신형은 Mac UA → 미감지)
  return false;
}

export async function generateViewport(): Promise<Viewport> {
  const h = await headers();
  // UA(비감축) + Sec-CH-UA-Model 힌트(감축 시) 둘 다 확인.
  const ua = h.get('user-agent') ?? '';
  const model = h.get('sec-ch-ua-model') ?? '';
  const wide = isWideMobile(ua, model);
  return wide
    ? { themeColor: '#151518', width: 'device-width', initialScale: 1 }
    : { themeColor: '#151518', width: 390, initialScale: undefined };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // ⚠ html/body에 overflow-x(예: overflow-x-hidden) 절대 금지. overflow가 한 축에만
  //   걸리면 다른 축이 visible→auto로 계산돼 body가 스크롤 컨테이너가 되고,
  //   AppHeader(sticky top-0)·BottomNav(sticky bottom-0)가 실제 스크롤 안 하는
  //   컨테이너 기준이 되어 고정이 풀린다(검증됨). width=390 뷰포트라 가로 오버플로
  //   자체가 없어 가드 불필요. 특정 요소가 390 초과 시 그 요소를 고치고 여기 금지.
  // 구조화 데이터(Schema.org) — 검색 리치 결과 + AI 엔진 인용(SEO 검수 B3, 2026-07-15).
  // description은 슬로건 대신 정보형(메타 description과 동일 방향), 무료·플랫폼·멀티 명시.
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ganghwa.app';
  const gameDescription =
    '기다릴수록 성공 확률이 오르는 방치형 강화 RPG. 무기·방어구·장신구를 강화·초월하고 레이드·대난투·길드 점령전에서 겨룹니다. 설치 없이 웹에서 무료로 플레이.';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${site}/#org`,
        name: '인생강화',
        url: site,
        email: 'help@ganghwa.app',
        logo: `${site}/icons/icon-192.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${site}/#website`,
        url: site,
        name: '인생강화',
        description: gameDescription,
        inLanguage: 'ko-KR',
        publisher: { '@id': `${site}/#org` },
      },
      {
        '@type': 'VideoGame',
        name: '인생강화',
        url: site,
        description: gameDescription,
        inLanguage: 'ko',
        applicationCategory: 'Game',
        genre: ['RPG', 'Idle'],
        operatingSystem: 'Web',
        gamePlatform: ['Web Browser', 'Mobile Web'],
        playMode: ['SinglePlayer', 'MultiPlayer'],
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'KRW', description: '무료 플레이(부분 유료화)' },
        author: { '@id': `${site}/#org` },
        publisher: { '@id': `${site}/#org` },
        image: `${site}/og.webp`,
      },
    ],
  };
  return (
    <html
      lang="ko"
      translate="no"
      className={`notranslate dark ${geistSans.variable} ${geistMono.variable} ${serifKr.variable} ${hahmlet.variable} ${gungseo.variable} h-full overscroll-none antialiased`}
    >
      <body className="flex min-h-full flex-col overscroll-none bg-zinc-950 text-zinc-50">
        {/*
          이른 에러 버퍼 — ClientErrorReporter는 effect에서 리스너를 달기 때문에, **effect가 돌기
          전에 터지는 오류는 구조적으로 수집되지 않는다.** 하이드레이션 실패(React #418)가 그 예다.
          실측으로 확인했다(2026-09-12): 일부러 던진 오류는 수집되는데 하이드레이션 오류는 0건이고,
          수집 이력도 08-24가 마지막이었다. 여기서 먼저 담아 두고 리포터가 마운트되면 넘긴다.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var q=[];window.__igErrQ=q;var add=function(k,m,s){if(window.__igErrReady)return;if(q.length>7)return;q.push({kind:k,message:String(m||'').slice(0,500),stack:s?String(s).slice(0,1500):''})};" +
              "window.addEventListener('error',function(e){add('early-error',e&&e.message,e&&e.error&&e.error.stack)});" +
              "window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;add('early-rejection',(r&&r.message)||r,r&&r.stack)})}catch(_){}})()",
          }}
        />
        {/* 구조화 데이터(JSON-LD) — 검색 리치 결과용. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
        {/* 전역 클라 에러 → 서버 로그 수집(Sentry 없이 v1 관측성). */}
        {/* 앱(TWA) 진입 표식을 sessionStorage로 옮긴다 — proxy.ts의 `/#app` 참조. */}
        <AppSessionMark />
        {/* 서비스워커 — 푸시와 오프라인 폴백. 로그인 전 화면에도 걸어야 폴백이 동작한다. */}
        <ServiceWorkerMount />
        <ClientErrorReporter />
        {/* 카카오 비즈보드 픽셀 — 광고 전환(방문·회원가입·로그인). 트랙 ID 미설정이면 no-op. */}
        <KakaoPixel />
        {/* Google Ads 태그(gtag.js) — 광고 전환 측정(AW-18402269363, 2026-08-22 캠페인 등록). */}
        <Script src="https://www.googletagmanager.com/gtag/js?id=AW-18402269363" strategy="afterInteractive" />
        <Script id="gtag-init" strategy="afterInteractive">{`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', 'AW-18402269363');
        `}</Script>
      </body>
    </html>
  );
}
