import { afterAll, beforeAll, expect, it } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** `T1_PAYWALL` 沒設（預設）：B 沒有付款與兌換的路由，`/api/report` 照舊不必登入。 */
process.env.APP_MODE = 't1only';
process.env.T1_PAYWALL = '';
process.env.SESSION_SECRET ||= 'test-session-secret-for-t1-paywall-off';

let c: TestClient;
beforeAll(async () => { c = await startTestApp(await loadApp()); }, 60_000);
afterAll(async () => { await c.close(); });

it('問得到「沒開」，其他幾支都是 404', async () => {
  expect(await (await c.get('/api/t1/access')).json()).toEqual({ enabled: false, locked: false });
  const h = bearer(1);
  const all = await Promise.all([
    c.postJson('/api/t1/redeem', { code: 'x' }, h), c.postJson('/api/payment/create', { scope: 't1' }, h),
    c.get('/api/payment/status?outTradeNo=SXKT1abc', h), c.postJson('/api/pay/wechat/notify', {}), c.get('/api/wechat/oauth/status', h),
  ]);
  expect(all.map(r => r.status)).toEqual(Array(5).fill(404));
});

it('沒登入照舊出報告', async () => {
  const resp = await c.postJson('/api/report', { child: { name: '测', ageMonth: 40, gender: 'boy' }, scores: [] });
  expect(resp.status).toBe(200);
}, 30_000);
