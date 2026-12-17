import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { adhdRouteVerdict } from '../src/adhd/routeGate';

// ⚠️ 必須在載入 `server.ts` 之前設定。成人 ADHD 設了 EMAIL_LOGIN 也不開（ADR-0022 範圍之外）。
process.env.APP_MODE = 'adhd';
process.env.EMAIL_LOGIN = '1';

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
});
afterAll(async () => {
  await client.close();
});

describe('APP_MODE=adhd：邮箱登入不存在', () => {
  const PATHS = [
    '/api/auth/config',
    '/api/auth/email/request',
    '/api/auth/email/verify',
    '/api/account/identity',
    '/api/account/email/request',
    '/api/account/email/verify',
    '/api/account/phone/request',
    '/api/account/phone/verify',
  ];

  it.each(PATHS)('白名單不放行 %s', path => {
    expect(adhdRouteVerdict(path)).toBe('not_found');
  });

  it.each(PATHS)('POST／GET %s 是 404（前端讀設定失敗＝當關著）', async path => {
    expect((await client.postJson(path, { email: 'a@b.cc' })).status).toBe(404);
    expect((await client.get(path)).status).toBe(404);
  });
});
