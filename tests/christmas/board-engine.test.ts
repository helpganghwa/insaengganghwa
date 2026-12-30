import { describe, expect, it } from 'vitest';

import {
  BOARD_CARDS,
  BOARD_GIFTS,
  BOARD_MILESTONES,
  BOARD_GEM,
  BOARD_BOX,
  BOARD_TAX,
  BOARD_SIZE,
  BOARD_SOCK_STEP,
  BOARD_TILES,
  BOARD_CORNERS,
  boardLapGem,
  boardLayout,
  boardPointPrice,
  boardSeed,
} from '@/lib/game/christmas/board-config';
import { rollOnce, type BoardState } from '@/lib/game/christmas/board-engine';

const S0: BoardState = { pos: 0, lap: 0, sock: 0, nextDouble: false, nextMove2: false };
const fixed = (v: number) => () => v;

describe('성탄 보드 규칙 상수', () => {
  it('24칸·모서리 배치', () => {
    expect(BOARD_TILES).toHaveLength(BOARD_SIZE);
    expect(BOARD_TILES[0]!.kind).toBe('start');
    expect(BOARD_TILES[6]!.kind).toBe('chim');
    expect(BOARD_TILES[12]!.kind).toBe('sock');
    expect(BOARD_TILES[18]!.kind).toBe('chim');
    expect(BOARD_TILES[20]!.kind).toBe('gift');
  });
  it('편지 확률 합 100(%) — 공시와 1:1', () => {
    expect(BOARD_CARDS.reduce((a, c) => a + c.weight, 0)).toBe(100);
  });
  it('상자는 전부 3의 배수(3슬롯 균등)', () => {
    for (const t of BOARD_TILES) if (t.kind === 'box') expect(t.value! % 3).toBe(0);
    for (const g of BOARD_GIFTS) if (g.kind === 'box') expect(g.amount % 3).toBe(0);
    for (const m of BOARD_MILESTONES) expect((m.boxes ?? 0) % 3).toBe(0);
  });
  it('완주 보상은 💎, 바퀴마다 50씩 커진다', () => {
    expect(boardLapGem(1)).toBe(250);
    expect(boardLapGem(10)).toBe(700);
  });
  it('보드에서는 오너먼트가 나오지 않는다(12-18)', () => {
    for (const t of BOARD_TILES) expect(['gem', 'box', 'dice', 'tax', 'taxBox', 'letter', 'chim', 'hill', 'nose', 'gift', 'sock', 'start']).toContain(t.kind);
    for (const g of BOARD_GIFTS) expect(['gem', 'box', 'dice']).toContain(g.kind);
  });
  it('포인트 구매는 하루 10번, 값 3pt 고정', () => {
    expect(Array.from({ length: 10 }, (_, i) => boardPointPrice(i))).toEqual(Array(10).fill(3));
    expect(boardPointPrice(10)).toBeNull();
  });
  it('칭호는 30바퀴 이정표 하나(12-22 40→30), 35·40바퀴는 보상만', () => {
    const t = BOARD_MILESTONES.filter((m) => m.title);
    expect(t).toHaveLength(1);
    expect(t[0]!.lap).toBe(30);
    expect(t[0]!.diamond).toBe(5_000);
    expect(BOARD_MILESTONES.find((m) => m.lap === 40)).toEqual({ lap: 40, diamond: 8_000 });
  });
});

describe('rollOnce', () => {
  it('💎 칸에 멈추면 그 값', () => {
    const r = rollOnce(S0, 1, fixed(0), true);
    expect(r.state.pos).toBe(1);
    expect(r.totals.gem).toBe(BOARD_GEM.s);
  });
  it('출발을 지나면 완주 보상, 5바퀴 이정표 지급', () => {
    const r = rollOnce({ ...S0, pos: 22, lap: 4 }, 3, fixed(0), true);
    expect(r.state.lap).toBe(5);
    expect(r.state.pos).toBe(1);
    // 완주 순간 5바퀴 배치로 바뀌므로 멈춘 칸은 lap 5 배치(seed 0)의 1번 칸.
    const t = boardLayout(5, 0)[1]!;
    const tileGem = t.kind === 'gem' ? t.value! : 0;
    expect(r.totals.gem - tileGem).toBe(boardLapGem(5));
    expect(r.totals.box).toBeGreaterThanOrEqual(30);
  });
  it('굴뚝은 맞은편 굴뚝으로 — 앞(6)→뒤(18)는 바퀴가 늘지 않는다', () => {
    const r = rollOnce(S0, 6, fixed(0), true);
    expect(r.state.pos).toBe(18);
    expect(r.state.lap).toBe(0);
    expect(r.events.some((e) => e.e === 'lap')).toBe(false);
  });
  it('뒤 굴뚝(18)→앞 굴뚝(6)은 출발을 건너가므로 한 바퀴', () => {
    const r = rollOnce({ ...S0, pos: 12, lap: 4 }, 6, fixed(0), true);
    expect(r.state.pos).toBe(6);
    expect(r.state.lap).toBe(5);
    expect(r.totals.gem).toBe(boardLapGem(5));
    expect(r.totals.box).toBe(30); // 5바퀴 이정표
    const ev = r.events.map((e) => e.e);
    expect(ev.indexOf('warp')).toBeLessThan(ev.indexOf('lap'));
  });
  it('세금 칸 — 길드 있으면 곳간, 없으면 받는 것 없음(2배도 남겨 둠)', () => {
    const g = rollOnce(S0, 4, fixed(0), true);
    expect(g.totals.tax).toBe(BOARD_TAX.gem);
    expect(g.totals.gem).toBe(0);
    const n = rollOnce({ ...S0, nextDouble: true }, 4, fixed(0), false);
    expect(n.totals).toMatchObject({ tax: 0, gem: 0, box: 0, dice: 0 });
    expect(n.events.some((e) => e.e === 'noGuild')).toBe(true);
    expect(n.state.nextDouble).toBe(true);
  });
  it('세금 📦 칸 — 길드 곳간 상자, 다음 보상 2배 적용', () => {
    const b = rollOnce({ ...S0, pos: 12 }, 4, fixed(0.99), true);
    expect(b.state.pos).toBe(16);
    expect(b.totals.taxBox).toBe(BOARD_TAX.box);
    const d = rollOnce({ ...S0, pos: 12, nextDouble: true }, 4, fixed(0.99), true);
    expect(d.totals.taxBox).toBe(BOARD_TAX.box * 2);
    expect(d.state.nextDouble).toBe(false);
    const g2 = rollOnce({ ...S0, nextDouble: true }, 4, fixed(0), true);
    expect(g2.totals.tax).toBe(BOARD_TAX.gem * 2);
  });
  it('주사위 칸도 다음 보상 2배', () => {
    const r = rollOnce({ ...S0, pos: 12, nextDouble: true }, 2, fixed(0.99), true);
    expect(r.state.pos).toBe(14);
    expect(r.totals.dice).toBe(2);
  });
  it('양말은 지나칠 때 쌓이고 정확히 멈추면 받는다', () => {
    const pass = rollOnce({ ...S0, pos: 10 }, 3, fixed(0), true);
    expect(pass.state.sock).toBe(BOARD_SOCK_STEP);
    const hit = rollOnce({ ...S0, pos: 10, sock: 80 }, 2, fixed(0), true);
    expect(hit.totals.gem).toBe(80);
    expect(hit.state.sock).toBe(0);
  });
  it('순록 질주 뒤 다음 이동은 2배', () => {
    const a = rollOnce({ ...S0, pos: 14 }, 3, fixed(0), true);
    expect(a.state.nextMove2).toBe(true);
    const b = rollOnce(a.state, 2, fixed(0), true);
    expect(b.state.pos).toBe(21);
    expect(b.state.nextMove2).toBe(false);
  });
  it('편지 "다음 보상 2배"는 다음 보상 칸에 적용', () => {
    // fixed(0) → 첫 카드(double)
    const a = rollOnce(S0, 2, fixed(0), true);
    expect(a.state.nextDouble).toBe(true);
    const b = rollOnce(a.state, 1, fixed(0), true);
    // 3번 칸 = 📦 중간
    expect(b.totals.box).toBe(BOARD_BOX.m * 2);
    expect(b.state.nextDouble).toBe(false);
  });
  it('선물 고르기의 주사위는 주사위로 들어온다', () => {
    const r = rollOnce({ ...S0, pos: 19 }, 1, fixed(0.9), true);
    expect(r.state.pos).toBe(20);
    expect(r.totals.dice).toBe(2);
  });
  it('입력 상태를 바꾸지 않는다', () => {
    const s = { ...S0 };
    rollOnce(s, 5, fixed(0.5), true);
    expect(s).toEqual(S0);
  });
  it('몬테카를로 — 주사위 60개 가치가 설계 범위(📦=💎25)', () => {
    let st = { ...S0 };
    let seed = 7;
    const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let gem = 0,
      box = 0;
    const N = 60;
    for (let i = 0; i < N; i++) {
      const r = rollOnce(st, 1 + Math.floor(rng() * 6), rng, true);
      st = r.state;
      gem += r.totals.gem;
      box += r.totals.box;
    }
    const value = gem + box * 25;
    // 60개 ≈ 9바퀴 → 할로윈 100~200위 평균(💎9,600) 근처를 겨냥.
    expect(st.lap).toBeGreaterThanOrEqual(7);
    expect(value).toBeGreaterThan(5_000);
    expect(value).toBeLessThan(20_000);
  });
});

describe('바퀴마다 칸 섞기(12-21)', () => {
  const kinds = (ts: readonly { kind: string; value?: number }[]) => ts.map((t) => `${t.kind}:${t.value ?? ''}`).sort();
  it('첫 바퀴는 시안 배치 그대로, 같은 씨앗·바퀴는 늘 같은 배치', () => {
    expect(boardLayout(0, 123)).toBe(BOARD_TILES);
    expect(boardLayout(3, 123)).toEqual(boardLayout(3, 123));
    expect(boardLayout(3, 123)).not.toEqual(boardLayout(4, 123));
  });
  it('모서리 넷 고정·칸 구성 불변·편지는 1번 칸에 오지 않음(씨앗 200 × 바퀴 60)', () => {
    for (let sd = 0; sd < 200; sd++) {
      const seed = boardSeed(`user-${sd}`, 1 + (sd % 2));
      for (let lap = 1; lap <= 60; lap++) {
        const L = boardLayout(lap, seed);
        expect(L).toHaveLength(BOARD_SIZE);
        for (const c of BOARD_CORNERS) expect(L[c]).toBe(BOARD_TILES[c]);
        expect(L[1]!.kind).not.toBe('letter');
        expect(kinds(L)).toEqual(kinds(BOARD_TILES));
      }
    }
  });
  it('엔진은 멈춘 순간 바퀴의 배치로 칸을 읽는다', () => {
    const seed = boardSeed('abc', 1);
    const L = boardLayout(2, seed);
    const pos = L.findIndex((t, i) => i > 0 && t.kind === 'gem');
    const r = rollOnce({ ...S0, lap: 2, pos: pos - 1 }, 1, fixed(0), true, seed);
    expect(r.state.pos).toBe(pos);
    expect(r.totals.gem).toBe(L[pos]!.value!);
  });
  it('뒤로 2칸으로 출발을 거꾸로 넘지 않아 바퀴가 두 번 세지지 않음(긴 모의)', () => {
    let seed = 11;
    const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const bs = boardSeed('sim', 1);
    let st = { ...S0 };
    let laps = 0;
    for (let i = 0; i < 5000; i++) {
      const r = rollOnce(st, 1 + Math.floor(rng() * 6), rng, true, bs);
      let prev = st.pos;
      for (const e of r.events) {
        if (e.e === 'step') {
          expect(prev === 0 && e.to === BOARD_SIZE - 1).toBe(false); // 0 → 23 = 출발을 거꾸로 넘음
          prev = e.to;
        } else if (e.e === 'warp') prev = e.to;
      }
      laps += r.events.filter((e) => e.e === 'lap').length;
      st = r.state;
    }
    expect(laps).toBe(st.lap);
  });
});
