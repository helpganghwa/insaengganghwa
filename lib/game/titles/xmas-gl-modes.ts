/** 크리스마스 2026 WebGL 칭호 fx 이름 → 셰이더 모드(xmas-gl-shader.ts, components/TitleGl.tsx). 순수 모듈. */
export const XMAS_GL_MODE = { xmsanta: 425, xmsnowman: 319, xmchristmas: 428, xmwinter: 2, xmpolaris: 209 } as const;
export type XmasGlFx = keyof typeof XMAS_GL_MODE;
export const isXmasGlFx = (fx: string | undefined): fx is XmasGlFx => !!fx && Object.hasOwn(XMAS_GL_MODE, fx);
