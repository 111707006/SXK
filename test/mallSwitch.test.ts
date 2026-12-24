import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

/** `MALL_V2`：認不得的值讓程序起不來；後台每一支都先過全域管理員。 */

afterEach(() => {
  delete process.env.MALL_V2;
  vi.resetModules();
});

it('認不得的值起不來', async () => {
  process.env.MALL_V2 = 'yes';
  process.env.SESSION_SECRET ||= 'test-session-secret-for-mall-switch';
  const { loadApp } = await import('./helpers/httpApp');
  await expect(loadApp()).rejects.toThrow(/MALL_V2 is not recognised/);
}, 90_000);

describe('後台端點', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/mall/adminRoutes.ts'), 'utf8');
  const routes = source.split(/\n  router\./).slice(1);

  it('每一支的第一句都是 requireGlobal', () => {
    expect(routes).toHaveLength(6);
    for (const r of routes) expect(r.split('\n')[1], r.slice(0, 60)).toMatch(/^    if \(!requireGlobal\(req, res\)\)/);
  });

  it('不自己碰資料庫', () => {
    expect(source).not.toMatch(/db\/mysql|SELECT |INSERT |UPDATE /);
  });
});
