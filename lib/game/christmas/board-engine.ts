/**
 * 성탄 보드 한 번 굴리기의 순수 엔진 — 상태 + 주사위 눈 + 난수 → 다음 상태 + 이벤트 목록.
 * DB·시계 없음: 서버(board.ts)가 crypto 난수로 호출하고 결과를 한 트랜잭션에 반영한다(CLAUDE.md §3.1 — RNG는 서버만).
 * 클라는 이벤트 목록을 그대로 재생(애니메이션)만 한다.
 */
import {
  BOARD_CARDS,
  BOARD_CHIMNEYS,
  BOARD_GIFTS,
  BOARD_HILL_STEPS,
  BOARD_MILESTONES,
  BOARD_SIZE,
  BOARD_SOCK,
  BOARD_SOCK_STEP,
  type BoardCard,
  boardLapGem,
  boardLayout,
} from './board-config';

export type BoardState = {
  pos: number;
  lap: number;
  sock: number;
  /** 다음에 받는 칸 보상 2배(편지 카드). */
  nextDouble: boolean;
  /** 다음 굴림 이동 2배(순록 질주). */
  nextMove2: boolean;
};

export type GainKind = 'gem' | 'box' | 'dice' | 'tax' | 'taxBox';

export type BoardEvent =
  | { e: 'die'; n: number; x2: boolean }
  | { e: 'step'; to: number }
  | { e: 'warp'; to: number }
  | { e: 'lap'; lap: number; gem: number }
  | { e: 'mile'; lap: number; diamond: number; boxes: number; title: string | null }
  | { e: 'gain'; kind: GainKind; amount: number; src: 'gem' | 'box' | 'dice' | 'tax' | 'taxBox' | 'sock' | 'gift' | 'card'; x2: boolean }
  | { e: 'card'; card: BoardCard }
  | { e: 'tile'; kind: 'chim' | 'hill' | 'nose' | 'start' }
  /** 길드 없이 세금 칸에 멈춤 — 받는 것 없음, 화면은 길드 가입 안내를 띄운다(12-18). */
  | { e: 'noGuild' };

export type BoardTotals = { gem: number; box: number; dice: number; tax: number; taxBox: number; titles: string[] };

export const emptyTotals = (): BoardTotals => ({ gem: 0, box: 0, dice: 0, tax: 0, taxBox: 0, titles: [] });

/** [0,1) 난수. 서버는 crypto 기반을 넘긴다. */
export type Rng = () => number;

function pickCard(rng: Rng): BoardCard {
  const sum = BOARD_CARDS.reduce((a, c) => a + c.weight, 0);
  let r = rng() * sum;
  for (const c of BOARD_CARDS) {
    r -= c.weight;
    if (r < 0) return c.card;
  }
  return BOARD_CARDS[BOARD_CARDS.length - 1]!.card;
}

/**
 * 한 번 굴리기. die = 1~6(서버가 정한 눈). hasGuild = 세금 칸이 길드 곳간으로 가는지(없으면 보상 없음, 12-18).
 * seed = 바퀴마다 칸 섞기 씨앗(boardSeed) — 멈춘 칸은 그 순간 바퀴의 배치로 읽는다(지나가며 완주하면 새 배치).
 * 반환 state는 새 객체(입력 불변).
 */
export function rollOnce(input: BoardState, die: number, rng: Rng, hasGuild: boolean, seed = 0): { state: BoardState; events: BoardEvent[]; totals: BoardTotals } {
  const s: BoardState = { ...input };
  const ev: BoardEvent[] = [];
  const tot = emptyTotals();

  const x2 = s.nextMove2;
  s.nextMove2 = false;
  ev.push({ e: 'die', n: die, x2 });
  const moveN = die * (x2 ? 2 : 1);

  const completeLap = () => {
    s.lap += 1;
    const gem = boardLapGem(s.lap);
    tot.gem += gem;
    ev.push({ e: 'lap', lap: s.lap, gem });
    const m = BOARD_MILESTONES.find((x) => x.lap === s.lap);
    if (m) {
      tot.gem += m.diamond ?? 0;
      tot.box += m.boxes ?? 0;
      if (m.title) tot.titles.push(m.title);
      ev.push({ e: 'mile', lap: m.lap, diamond: m.diamond ?? 0, boxes: m.boxes ?? 0, title: m.title ?? null });
    }
  };

  const step = (n: number) => {
    const d = n > 0 ? 1 : -1;
    for (let i = 0; i < Math.abs(n); i++) {
      s.pos = (s.pos + d + BOARD_SIZE) % BOARD_SIZE;
      ev.push({ e: 'step', to: s.pos });
      // 양말은 앞으로 '지나칠' 때만 쌓인다(정확히 멈추는 마지막 칸은 받기).
      if (d > 0 && s.pos === BOARD_SOCK && i < Math.abs(n) - 1) s.sock += BOARD_SOCK_STEP;
      if (d > 0 && s.pos === 0) completeLap();
    }
  };

  const warp = (to: number) => {
    s.pos = to;
    ev.push({ e: 'warp', to });
  };

  const mul = () => {
    const m = s.nextDouble ? 2 : 1;
    s.nextDouble = false;
    return m;
  };

  const gain = (kind: GainKind, amount: number, src: Extract<BoardEvent, { e: 'gain' }>['src'], x2m = false) => {
    if (amount <= 0) return;
    tot[kind] += amount;
    ev.push({ e: 'gain', kind, amount, src, x2: x2m });
  };

  const land = (depth: number) => {
    const t = boardLayout(s.lap, seed)[s.pos]!;
    switch (t.kind) {
      case 'gem': {
        const m = mul();
        gain('gem', t.value! * m, 'gem', m > 1);
        break;
      }
      case 'box': {
        const m = mul();
        gain('box', t.value! * m, 'box', m > 1);
        break;
      }
      case 'dice': {
        const m = mul();
        gain('dice', m, 'dice', m > 1);
        break;
      }
      case 'tax':
      case 'taxBox': {
        // 길드가 없으면 받는 것이 없다(12-18 사용자 확정) — '다음 보상 2배'도 쓰지 않고 남겨 둔다.
        if (!hasGuild) {
          ev.push({ e: 'noGuild' });
          break;
        }
        const m = mul();
        gain(t.kind, t.value! * m, t.kind, m > 1);
        break;
      }
      case 'sock': {
        const m = mul();
        const v = s.sock * m;
        s.sock = 0;
        gain('gem', v, 'sock', m > 1);
        break;
      }
      case 'chim': {
        ev.push({ e: 'tile', kind: 'chim' });
        const fromBack = s.pos === BOARD_CHIMNEYS[1];
        warp(fromBack ? BOARD_CHIMNEYS[0] : BOARD_CHIMNEYS[1]);
        // 뒤 굴뚝(18)→앞 굴뚝(6)은 앞으로 출발을 건너가는 이동이라 한 바퀴로 센다(12-24 유저 문의 #730·#733, 사용자 확정).
        // 반대(6→18)는 출발을 지나지 않으니 바퀴가 늘지 않는다.
        if (fromBack) completeLap();
        break;
      }
      case 'hill':
        ev.push({ e: 'tile', kind: 'hill' });
        step(BOARD_HILL_STEPS);
        if (depth < 2) land(depth + 1);
        break;
      case 'nose':
        ev.push({ e: 'tile', kind: 'nose' });
        s.nextMove2 = true;
        break;
      case 'gift': {
        const g = BOARD_GIFTS[Math.min(BOARD_GIFTS.length - 1, Math.floor(rng() * BOARD_GIFTS.length))]!;
        const m = mul();
        gain(g.kind, g.amount * m, 'gift', m > 1);
        break;
      }
      case 'letter': {
        const c = pickCard(rng);
        ev.push({ e: 'card', card: c });
        if (c === 'double') s.nextDouble = true;
        else if (c === 'fwd3') {
          step(3);
          if (depth < 2) land(depth + 1);
        } else if (c === 'back2') {
          step(-2);
          if (depth < 2) land(depth + 1);
        } else if (c === 'start') {
          warp(0);
          completeLap();
        } else if (c === 'dice') {
          const m = mul();
          gain('dice', m, 'card', m > 1);
        }
        else if (c === 'sock') {
          warp(BOARD_SOCK);
          if (depth < 2) land(depth + 1);
        } else if (c === 'gift') {
          warp(boardLayout(s.lap, seed).findIndex((x) => x.kind === 'gift'));
          if (depth < 2) land(depth + 1);
        }
        break;
      }
      case 'start':
        break;
    }
  };

  step(moveN);
  land(0);
  return { state: s, events: ev, totals: tot };
}
