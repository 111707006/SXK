import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

/** `EMAIL_LOGIN` 關著（預設）：邮箱與綁定那幾支都不存在（404），設定端點說關著；簡訊登入照舊在。 */

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
});
afterAll(async () => {
  await client.close();
});

describe('EMAIL_LOGIN 關著', () => {
  it('GET /api/auth/config 回 emailLogin: false', async () => {
    const r = await client.get('/api/auth/config');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ emailLogin: false });
  });

  it.each([
    '/api/auth/email/request',
    '/api/auth/email/verify',
    '/api/account/email/request',
    '/api/account/email/verify',
    '/api/account/phone/request',
    '/api/account/phone/verify',
  ])('POST %s 是 404', async path => {
    expect((await client.postJson(path, { email: 'a@b.cc', code: '123456', phone: '13800138000' })).status).toBe(404);
  });

  it('GET /api/account/identity 是 404', async () => {
    expect((await client.get('/api/account/identity')).status).toBe(404);
  });

  it('簡訊登入照舊在（沒有資料庫＝503，不是 404）', async () => {
    expect((await client.postJson('/api/auth/sms/request', { phone: '13800138000' })).status).toBe(503);
  });
});
