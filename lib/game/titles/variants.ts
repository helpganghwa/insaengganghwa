/**
 * 칭호 색 변형 — 한 칭호를 여러 색으로 달 수 있다(불멸의 화로 4색, 2026-12-31).
 * 대표 칭호 코드에 '@키'를 붙여 저장한다(characters.representative_title_code = 'pay_2000@p').
 * 기본 색(첫 항목)은 접미사 없는 원래 코드라 기존 보유자는 그대로 기본 색이다.
 * 칭호 목록·개수·판정·발견은 원래 코드만 다룬다 — 변형 코드는 표시(TitleTag·대표 해석)에서만 쓴다.
 * 순수 모듈(클라·서버 공용).
 */
import { TITLE_BY_CODE, type TitleDef } from './defs';

export type TitleVariant = { key: string; name: string; fx: string; pt: string; swatch: string };

export const TITLE_VARIANTS: Readonly<Record<string, readonly TitleVariant[]>> = {
  pay_2000: [
    { key: 'b', pt: 'eB', name: '청염', fx: 'patron8b', swatch: '#5b8cff' },
    { key: 'p', pt: 'eP', name: '자염', fx: 'patron8p', swatch: '#9a6bff' },
    { key: 'j', pt: 'eJ', name: '비취', fx: 'patron8j', swatch: '#3fcf96' },
    { key: 's', pt: 'eS', name: '백은', fx: 'patron8s', swatch: '#c9d3e3' },
  ],
};

/** 'pay_2000@p' → 'pay_2000'. */
export function baseTitleCode(code: string): string {
  const i = code.indexOf('@');
  return i < 0 ? code : code.slice(0, i);
}

/** 변형 키(없으면 기본 색 키). 변형 없는 칭호는 null. */
export function titleVariantKey(code: string): string | null {
  const vs = TITLE_VARIANTS[baseTitleCode(code)];
  if (!vs) return null;
  const i = code.indexOf('@');
  const k = i < 0 ? vs[0]!.key : code.slice(i + 1);
  return vs.some((v) => v.key === k) ? k : null;
}

/** 원래 코드 + 키 → 저장 코드(기본 색은 접미사 없음). */
export function variantCode(base: string, key: string): string {
  const vs = TITLE_VARIANTS[base];
  if (!vs || vs[0]!.key === key) return base;
  return `${base}@${key}`;
}

/** 저장 코드가 유효한가 — 원래 코드는 그대로, 변형 코드는 정의된 키만. */
export function isValidTitleCode(code: string): boolean {
  const base = baseTitleCode(code);
  if (!TITLE_BY_CODE.has(base)) return false;
  return base === code || titleVariantKey(code) !== null;
}

const VARIANT_DEFS = new Map<string, TitleDef>();
for (const [base, vs] of Object.entries(TITLE_VARIANTS)) {
  const def = TITLE_BY_CODE.get(base);
  if (!def) continue;
  for (const v of vs) {
    const code = variantCode(base, v.key);
    VARIANT_DEFS.set(code, { ...def, code, style: { ...def.style, fx: v.fx, pt: v.pt } });
  }
}

/** 표시용 정의 — 변형 코드면 색만 바꾼 정의, 아니면 원래 정의. */
export function titleDef(code: string): TitleDef | undefined {
  return VARIANT_DEFS.get(code) ?? TITLE_BY_CODE.get(code);
}
