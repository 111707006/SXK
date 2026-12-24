import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** 跨站免重新登入沒設 `SSO_SECRET`（預設）：專案 A 四支都是 404、`/api/home/config` 一欄不多。 */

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

describe('SSO_SECRET 沒設（專案 A）', () => {
  it.each(['/api/sso/start', '/internal/sso/redeem', '/api/sso/redeem', '/api/sso/accept'])('POST %s 是 404', async path => {
    expect((await client.postJson(path, { target: 'adhd', code: 'a'.repeat(32), consent: true }, bearer(7))).status).toBe(404);
  });

  it('/api/home/config 沒有 sso 這一欄', async () => {
    expect(Object.keys(await (await client.get('/api/home/config')).json()).sort()).toEqual(['companies', 'enabled', 'homeMedia']);
  });
});
