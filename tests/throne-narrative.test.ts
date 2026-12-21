import { describe, expect, it } from 'vitest';

import { validatePiece } from '@/lib/game/history/throne-narrative';
import type { Piece } from '@/lib/game/history/throne-pieces';

const piece: Piece = {
  key: 'throne:combat',
  kind: 'throne',
  lines: [],
  names: ['지인', '대장장이0cwp'],
  numbers: [8, 24, 9, 28],
  markers: ['{N|combat}'],
  fallback: { paras: ['x'] },
};
const para = (s: string) => s.padEnd(60, ' 왕좌는 조용했다.');

describe('validatePiece', () => {
  it('사실표의 숫자·표식·이름 속 숫자는 통과', () => {
    expect(validatePiece({ paras: [para('8월 24일 오전, 지인이 왕좌에 앉았다. 대장장이0cwp도 이름을 올렸다.'), para('9월 28일까지. 오늘로 {N|combat}다.')] }, piece)).toBeNull();
  });
  it('사실표에 없는 숫자는 거부', () => {
    expect(validatePiece({ paras: [para('8월 24일 오전, 지인이 30일을 지켰다.'), para('오늘로 {N|combat}다.')] }, piece)).toMatch(/^number/);
  });
  it('허용되지 않은 표식·대명사·금지어는 거부', () => {
    expect(validatePiece({ paras: [para('오늘로 {N|melee}다.'), para('지인.')] }, piece)).toMatch(/^marker/);
    expect(validatePiece({ paras: [para('그는 왕좌에 앉았다.'), para('지인.')] }, piece)).toBe('pronoun');
    expect(validatePiece({ paras: [para('지인이 1위가 되었다.'), para('지인.')] }, piece)).toBe('forbidden');
  });
  it('날짜가 거꾸로면 거부', () => {
    expect(validatePiece({ paras: [para('9월 28일, 지인.'), para('8월 24일, 지인.')] }, piece)).toMatch(/^date order/);
  });
});
