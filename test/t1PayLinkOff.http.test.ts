import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** `T1_PAY_LINK` 沒設（預設）：收費開著也沒有付款連結的端點，`/api/t1/access` 的回應與以前一字不差。 */
process.env.APP_MODE = 't1only';
process.env.T1_PAYWALL = '1';
process.env.T1_PAY_LINK = '';
process.env.SESSION_SECRET ||= 'test-session-secret-for-t1-pay-link-off';

vi.mock('../src/db/t1Pay', async importOriginal => ({
  ...(await importOriginal<object>()), t1AccessOfUser: async () => ({ locked: true, companySlug: 'jia', ownPriceFen: null }) }));
vi.mock('../src/db/mysql', async importOriginal => ({
  ...(await importOriginal<object>()),
  isConfigured: () => true,
  findUserById: async (id: number) => ({ id, phone: '13800000000' }),
}));

let c: TestClient;
beforeAll(async () => { c = await startTestApp(await loadApp()); }, 60_000);
afterAll(async () => { await c.close(); });

it('四支都是 404，access 沒有多一欄，輪詢照舊算在整個來源的額度裡', async () => {
  const all = await Promise.all(['', '/open', '/pay', '/status'].map(p => c.postJson(`/api/t1/pay-link${p}`, {}, bearer(1))));
  expect(all.map(r => r.status)).toEqual([404, 404, 404, 404]);
  const left = async () => Number((await c.get('/api/t1/access', bearer(1))).headers.get('ratelimit-remaining'));
  expect(await left() - await left()).toBe(1);
  expect(Object.keys(await (await c.get('/api/t1/access', bearer(1))).json()).sort()).toEqual(['companySlug', 'enabled', 'locked', 'payReady', 'priceFen']);
});
