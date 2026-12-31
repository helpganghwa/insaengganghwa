/** 불멸의 화로 WebGL 불길 fx 이름 → 셰이더 색 모드(patron-gl-shader.ts) · 파티클 색. 순수 모듈. */
export const PATRON_GL_MODE = { patron8b: 1, patron8p: 2, patron8j: 3, patron8s: 4 } as const;
export type PatronGlFx = keyof typeof PATRON_GL_MODE;
export const isPatronGlFx = (fx: string | undefined): fx is PatronGlFx => !!fx && Object.hasOwn(PATRON_GL_MODE, fx);
