import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ADULT_PAGES } from '../src/adhd/page';
import { buildPageFiles } from '../src/adhd/pageFiles';
import { clientPageCspDirectives, cspHeaderName, cspHeaderValue, inlineScriptHashes } from '../src/security/csp';

describe('內嵌 script 的雜湊', () => {
  it('只算沒有 src 的那幾段，內容一字不差', () => {
    const html = '<script src="/a.js"></script><script>let a = 1;</script><SCRIPT type="x">\nb\n</SCRIPT>';
    const h = (s: string) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
    expect(inlineScriptHashes(html)).toEqual([h('let a = 1;'), h('\nb\n')]);
  });
});

it('換行先正規化成 LF 再算（瀏覽器就是這樣算的）', () => {
  expect(inlineScriptHashes('<script>a\r\nb\rc</script>')).toEqual(inlineScriptHashes('<script>a\nb\nc</script>'));
});

describe.each(Object.values(ADULT_PAGES))('客戶單頁 $path 的 CSP', page => {
  const { html } = buildPageFiles(process.cwd(), page);
  const directives = clientPageCspDirectives(html);

  it('script-src 沒有 unsafe-inline／unsafe-eval，每段內嵌 script 都有雜湊', () => {
    const src = directives['script-src'];
    expect(src).not.toContain("'unsafe-inline'");
    expect(src).not.toContain("'unsafe-eval'");
    expect(src[0]).toBe("'self'");
    expect(src.length - 1).toBe(inlineScriptHashes(html).length);
    expect(src.length).toBeGreaterThan(1);
  });

  it('頁面沒有雜湊放行不了的東西：內嵌事件、eval、javascript: 連結、外站 script', () => {
    expect(html).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=\s*["']/i);
    expect(html).not.toMatch(/\beval\s*\(|new Function\s*\(/);
    expect(html).not.toMatch(/href\s*=\s*["']javascript:/i);
    expect(html).not.toMatch(/<script[^>]*\ssrc\s*=\s*["']https?:/i);
  });

  it('連線與圖片都不出站', () => {
    expect(directives['connect-src']).toEqual(["'self'"]);
    expect(directives['img-src']).not.toContain('https:');
    expect(cspHeaderValue(directives)).toContain("object-src 'none'");
  });
});

it('標頭名字跟著模式', () => {
  expect(cspHeaderName('report')).toBe('Content-Security-Policy-Report-Only');
  expect(cspHeaderName('enforce')).toBe('Content-Security-Policy');
});
