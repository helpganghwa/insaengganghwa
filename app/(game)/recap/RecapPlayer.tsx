'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { bgmEnabled, isBgmPlaying, playBgm, stopBgm } from '@/lib/audio/bgm';
import { getAudioContext } from '@/lib/audio/sfx';

/**
 * 결산 화면 — 1부(카드 넘김)와 크레딧은 정적 문서(public/recap/2026)를 iframe으로 띄운다.
 * 같은 출처라 postMessage로만 주고받는다: 1부 → {recap:'close'|'link'}(마지막 장 다음 /recap#credits = 크레딧으로),
 * 크레딧 → {recap:'close'|'again'}(다시 보기 = 1부 첫 장부터), 그 안의 '그리고 오늘' → {recap:'home'}.
 * 배경음: 게임 배경음(forge-dawn)을 앱이 튼다 — 1부·크레딧을 오가도 끊기지 않게. 문서 상단 단추 → {recap:'bgm',on}.
 * 결산에서는 기본으로 켜고(설정의 배경음과 별개, 'recap2026:sound'), 나가면 설정대로 되돌린다.
 * 앱 → 문서: 내 닉네임(1부 '내가 받은 상'·크레딧 금색 이름, 2026년 가입이면 명단 끝에 추가), 크레딧엔 내 장면 데이터도.
 */const PART1 = '/recap/2026/part1.html';
const CREDITS = '/recap/2026/credits.html';
const SOUND_KEY = 'recap2026:sound';
const TRACK = 'forge-dawn';

/** 배경음 — 브라우저는 터치 전 소리를 막으므로, 문서 안 터치(onLoad에서 붙인 리스너) 때 다시 시도한다. */
let pending = false;
function startBgm(playing: { current: boolean }) {
  // 시작 중에 또 부르면 앞의 시도를 취소하고 처음부터 다시 받으므로, 끝날 때까지는 한 번만.
  if (isBgmPlaying() || pending || !soundOn() || document.visibilityState !== 'visible') return;
  pending = true;
  void playBgm(TRACK)
    .then((ok) => {
      playing.current = ok;
    })
    .finally(() => {
      pending = false;
    });
}

function soundOn(): boolean {
  try {
    return sessionStorage.getItem(SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

export function RecapPlayer({ nick, join2026, today }: { nick: string; join2026: boolean; today: unknown }) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState(PART1);
  const playing = useRef(false);
  const loaded = useRef<Window | null>(null);


  useEffect(() => {
    startBgm(playing);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        playing.current = false;
        stopBgm(0.3);
      } else startBgm(playing);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      // 나갈 때는 설정을 따른다 — 설정에서 배경음을 켠 사람은 게임 화면에서 계속 들린다.
      if (bgmEnabled()) void playBgm(TRACK);
      else stopBgm();
    };
  }, []);

  useEffect(() => {
    const close = () => {
      if (window.history.length > 1) router.back();
      else router.push('/');
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { recap?: string; href?: string } | null;
      if (!d || typeof d !== 'object') return;
      if (d.recap === 'close') close();
      else if (d.recap === 'bgm') {
        if ((d as { on?: boolean }).on) startBgm(playing);
        else {
          playing.current = false;
          stopBgm();
        }
      }
      else if (d.recap === 'link' && d.href === '/recap#credits') {
        // 1부를 끝까지 봤으면 기억한 위치(마지막 장)를 지운다 — 크레딧에서 나갔다 다시 들어오면 첫 장부터.
        try {
          sessionStorage.removeItem('recap2026:pos');
        } catch {}
        setSrc(CREDITS);
      }
      else if (d.recap === 'again') {
        // 다시 보기는 1부 첫 장부터 — 1부가 기억해 둔 위치(같은 출처 sessionStorage)를 지운다.
        try {
          sessionStorage.removeItem('recap2026:pos');
        } catch {}
        setSrc(PART1);
      }
      else if (
        d.recap === 'link' &&
        typeof d.href === 'string' &&
        d.href.startsWith('/') &&
        !d.href.startsWith('//')
      )
        router.push(d.href);
      else if (d.recap === 'home') router.push('/');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [router]);

  const onLoad = () => {
    const w = frame.current?.contentWindow;
    if (!w || loaded.current === w) return;
    loaded.current = w;
    // 문서 안 터치는 앱 창에 오지 않는다 — 같은 출처라 문서에 직접 붙여, 그 터치 안에서 소리를 연다.
    const unlock = () => {
      const ac = getAudioContext();
      if (ac && ac.state === 'suspended') void ac.resume().catch(() => undefined);
      startBgm(playing);
    };
    try {
      w.addEventListener('pointerdown', unlock, { capture: true, passive: true });
      w.addEventListener('touchend', unlock, { capture: true, passive: true });
      w.addEventListener('keydown', unlock, { capture: true });
    } catch {}
    if (src === PART1) {
      w.postMessage({ recap: 'me', nick }, window.location.origin);
      // 1부를 보는 동안 크레딧 문서를 미리 받아 둬 마지막 카드에서 바로 넘어가게 한다.
      if (!document.querySelector(`link[href="${CREDITS}"]`)) {
        const l = document.createElement('link');
        l.rel = 'prefetch';
        l.href = CREDITS;
        document.head.appendChild(l);
      }
    }
    else {
      w.postMessage({ recap: 'me', nick, join2026 }, window.location.origin);
      w.postMessage({ recap: 'today', today }, window.location.origin);
    }
    w.focus();
  };

  // 문서가 하이드레이션보다 먼저 다 열리면 onLoad가 불리지 않는다 — 그때는 직접 부른다(같은 창이면 한 번만).
  useEffect(() => {
    const f = frame.current;
    if (f?.contentDocument?.readyState === 'complete' && f.contentWindow?.location.href.includes('/recap/2026/')) onLoad();
  });

  return (
    <div className="fixed inset-0 z-[70] bg-[#0b0b0d]">
      <iframe
        key={src}
        ref={frame}
        src={src}
        title="인생강화 2026 결산"
        onLoad={onLoad}
        className="mx-auto block h-full w-full max-w-[390px] border-0"
      />
    </div>
  );
}
