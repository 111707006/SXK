import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';

/** 成人篩查沒設 `SSO_SECRET`：白名單放行了那兩支，但端點沒掛上，四支照樣是 404。⚠️ 要在載入 `server.ts` 之前設定。 */
process.env.APP_MODE = 'adhd';

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => {
  await client?.close();
});

describe('SSO_SECRET 沒設（成人篩查）', () => {
  it.each(['/api/sso/start', '/internal/sso/redeem', '/api/sso/redeem', '/api/sso/accept'])('POST %s 是 404', async path => {
    expect((await client.postJson(path, { code: 'a'.repeat(32), pending: 'x', consent: true })).status).toBe(404);
  });
});
