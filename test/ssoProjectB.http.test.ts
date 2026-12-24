import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** 專案 B 沒有跨站免重新登入：設了 `SSO_*` 也不讀（設一半照樣起得來），四支都是 404。⚠️ 要在載入 `server.ts` 之前設定。 */
process.env.APP_MODE = 't1only';
process.env.SSO_SECRET = 'a'.repeat(40);
process.env.SSO_SOURCE_ORIGIN = 'not a url';

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => ({ id, phone: '13800138000', company_id: null }),
}));

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => {
  await client?.close();
});

describe('專案 B', () => {
  it.each(['/api/sso/start', '/internal/sso/redeem', '/api/sso/redeem', '/api/sso/accept'])('POST %s 是 404', async path => {
    expect((await client.postJson(path, { target: 'adhd', code: 'a'.repeat(32) }, bearer(7))).status).toBe(404);
  });
});
