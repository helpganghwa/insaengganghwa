'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { bgmEnabled, playBgm, stopBgm } from '@/lib/audio/bgm';
import { mountRecap, recapHtml, type RecapCard } from '@/lib/game/recap/player';

import './recap.css';

/** 결산 카드 넘김 화면 — 넘김·연출은 lib/game/recap/player(시안 아티팩트와 같은 코드)가 맡는다. */
export function RecapPlayer({ cards }: { cards: RecapCard[] }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => recapHtml(cards), [cards]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return mountRecap(root, {
      close: () => { if (window.history.length > 1) router.back(); else router.push('/'); },
      link: (href) => router.push(href),
      playBgm: () => playBgm('forge-dawn'),
      stopBgm,
      keepBgm: bgmEnabled,
    });
  }, [router, html]);

  return <div ref={rootRef} className="rc" dangerouslySetInnerHTML={{ __html: html }} />;
}
