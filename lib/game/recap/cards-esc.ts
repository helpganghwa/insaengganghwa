// 결산 카드용 HTML 이스케이프 — 클라(RecapPlayer)도 쓰므로 카탈로그 같은 무거운 import 없이 따로 둔다.
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
