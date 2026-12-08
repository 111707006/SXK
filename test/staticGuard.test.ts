import { describe, expect, it } from 'vitest';
import { isPrivateDistPath, spaFallbackVerdict } from '../src/security/staticGuard';

describe('dist 裡不該被瀏覽器拿到的檔', () => {
  it.each(['/server.cjs', '/server.cjs.map', '/SERVER.CJS', '/server.js', '/assets/index-abc.js.map', '/.env', '/.git/config', '/assess/.htaccess'])(
    '%s 擋掉',
    p => expect(isPrivateDistPath(p)).toBe(true),
  );
  it.each(['/', '/admin', '/assets/index-abc.js', '/assess/', '/kefu-qr.jpg', '/.well-known/acme-challenge/x', '/MP_verify_9Rb2Z9bj4OznRjBj.txt', '/server', '/api/server.cjs'])(
    '%s 放行',
    p => expect(isPrivateDistPath(p)).toBe(false),
  );
});

describe('SPA 兜底', () => {
  it.each(['/', '/admin', '/handoff', '/r/AbC_-123', '/assess/', '/a/b/c'])('%s 像一頁 → 回首頁', p =>
    expect(spaFallbackVerdict(p)).toBe('spa'),
  );
  it.each(['/robots.txt', '/favicon.ico', '/x.js', '/wp-login.php', '/a/b.png'])('%s 像一個檔 → 404', p =>
    expect(spaFallbackVerdict(p)).toBe('not_found'),
  );
});
