/** 무신 WebGL fx — 글자가 두 벌(한글 ⇄ 한자)이라 TitleGl이 두 번째 텍스처를 굽는다. 순수 모듈. */
export const MUSHIN_GL = { mushin: { alt: '武神' } } as const;
export type MushinGlFx = keyof typeof MUSHIN_GL;
export const isMushinGlFx = (fx: string | undefined): fx is MushinGlFx => !!fx && Object.hasOwn(MUSHIN_GL, fx);
