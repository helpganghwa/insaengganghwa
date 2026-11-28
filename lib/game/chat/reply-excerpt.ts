/** 답장 인용 본문(0254) — 서버(toReplyRef)와 클라 낙관 렌더(ChatDock)가 같은 결과를 내도록 순수 모듈에 둔다. */

/** 인용 본문 길이 — 한 줄 말줄임이라 길게 보낼 이유가 없다(페이로드 절약). */
export const CHAT_REPLY_EXCERPT = 40;

/**
 * 본문 앞부분 + 유효 멘션의 @ 제거(2026-11-28). 본문 렌더(renderMentionBody)와 같은 규칙 —
 * 서버가 검증한 멘션만 @를 떼고, 무효 @토큰은 쓴 그대로 둔다. 자른 뒤가 아니라 뗀 뒤에 자른다.
 */
export function replyExcerpt(body: string, mentions: readonly { n: string }[] | null | undefined): string {
  const names = new Set((mentions ?? []).map((m) => m.n));
  const plain = names.size
    ? body.replace(/@([^\s@]{1,12})/g, (tok, nick: string) => (names.has(nick) ? nick : tok))
    : body;
  return plain.slice(0, CHAT_REPLY_EXCERPT);
}
