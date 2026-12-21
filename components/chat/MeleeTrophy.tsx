// 대난투 1~3등 표시(다음 발표 전까지) — 닉네임 앞 🏆 + 닉네임 색 금·은·동.
// 2·3등 트로피는 같은 이모지에 색 필터만 씌운다(이미지 자산 없음, 기기 이모지 그대로).

const TROPHY_FILTER: Record<number, string | undefined> = {
  2: 'grayscale(1) brightness(1.4) contrast(0.95)',
  3: 'hue-rotate(-20deg) saturate(1.25) brightness(0.68) contrast(1.1)',
};

const RANK_LABEL: Record<number, string> = { 1: '대난투 우승', 2: '대난투 2등', 3: '대난투 3등' };

/** 닉네임 색 — 1~3등이면 금·은·동, 아니면 fallback(원래 색 클래스). */
export function meleeNameClass(rank: number | null | undefined, fallback: string): string {
  if (rank === 1) return 'text-amber-400';
  if (rank === 2) return 'text-slate-200';
  if (rank === 3) return 'text-[#d98c4f]';
  return fallback;
}

export function MeleeTrophy({ rank, gap = false }: { rank: number | null | undefined; gap?: boolean }) {
  if (rank !== 1 && rank !== 2 && rank !== 3) return null;
  return (
    <span
      role="img"
      aria-label={RANK_LABEL[rank]}
      className={`inline-block${gap ? ' mr-1' : ''}`}
      style={TROPHY_FILTER[rank] ? { filter: TROPHY_FILTER[rank] } : undefined}
    >
      🏆
    </span>
  );
}
