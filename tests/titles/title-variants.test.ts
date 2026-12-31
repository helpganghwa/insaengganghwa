import { describe, expect, it } from 'vitest';

import { TITLE_BY_CODE } from '@/lib/game/titles/defs';
import { TITLE_VARIANTS, baseTitleCode, isValidTitleCode, titleDef, titleVariantKey, variantCode } from '@/lib/game/titles/variants';

describe('칭호 색 변형(불멸의 화로 4색)', () => {
  it('기본 색은 접미사 없는 원래 코드 — 기존 보유자는 청염 그대로', () => {
    expect(variantCode('pay_2000', 'b')).toBe('pay_2000');
    expect(titleVariantKey('pay_2000')).toBe('b');
    expect(titleDef('pay_2000')?.style.fx).toBe('patron8b');
  });
  it('다른 색은 @키로 저장되고 표시 정의만 색이 바뀐다', () => {
    expect(variantCode('pay_2000', 'p')).toBe('pay_2000@p');
    expect(baseTitleCode('pay_2000@p')).toBe('pay_2000');
    const d = titleDef('pay_2000@j')!;
    expect(d.label).toBe(TITLE_BY_CODE.get('pay_2000')!.label);
    expect(d.style.fx).toBe('patron8j');
    expect(d.style.pt).toBe('eJ');
  });
  it('정의되지 않은 키·변형 없는 칭호의 접미사는 거부', () => {
    expect(isValidTitleCode('pay_2000@s')).toBe(true);
    expect(isValidTitleCode('pay_2000@x')).toBe(false);
    expect(isValidTitleCode('pay_2000@')).toBe(false);
    expect(isValidTitleCode('melee_100_win@p')).toBe(false);
    expect(isValidTitleCode('melee_100_win')).toBe(true);
    expect(isValidTitleCode('nope')).toBe(false);
  });
  it('모든 변형 칭호의 원래 코드가 카탈로그에 있다', () => {
    for (const base of Object.keys(TITLE_VARIANTS)) expect(TITLE_BY_CODE.has(base)).toBe(true);
  });
});
