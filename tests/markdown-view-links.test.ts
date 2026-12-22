import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MarkdownView } from '@/components/MarkdownView';

const html = (s: string) => renderToStaticMarkup(createElement(MarkdownView, { source: s }));

describe('MarkdownView 링크', () => {
  it('허용 주소(우리 도메인)는 새 창 링크로', () => {
    const h = html('- 자세한 내용은 [역사 위키](https://ganghwa.app/history/thrones)에서 볼 수 있습니다.');
    expect(h).toContain('href="https://ganghwa.app/history/thrones"');
    expect(h).toContain('target="_blank"');
    expect(h).toContain('>역사 위키</a>');
    expect(h).not.toContain('](');
  });
  it('굵게 안쪽 링크도', () => {
    expect(html('**[왕좌의 계보](https://ganghwa.app/history/thrones)**')).toMatch(/<strong><a [^>]*>왕좌의 계보<\/a><\/strong>/);
  });
  it('허용 밖 주소·javascript:는 원문 그대로', () => {
    const h = html('[x](https://evil.example/a) [y](javascript:alert(1))');
    expect(h).not.toContain('<a ');
    expect(h).toContain('[x](https://evil.example/a)');
  });
  it('링크 없는 굵게는 그대로', () => {
    expect(html('**굵게** 보통')).toContain('<strong><span>굵게</span></strong>');
  });
});
