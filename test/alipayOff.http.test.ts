import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** 沒設支付寶（正式站現在就是這樣）：沒有通知端點、不能開支付寶的單、`/api/unlocks` 不提、不查新的那一欄。 */
const touched = vi.hoisted(() => [] as string[]);
vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => ({ id, phone: '13800000000' }),
  hasT2Unlock: async () => false,
  listUnlockedDimensions: async () => [],
  createPayment: async (input: any) => { touched.push(`create:${JSON.stringify(input)}`); return 1; },
  listOpenPayments: async () => { touched.push('listOpenPayments'); return []; },
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));

let client: TestClient;
beforeAll(async () => { client = await startTestApp(await loadApp()); }, 60_000);
afterAll(async () => { await client?.close(); });

it('通知端點不存在、選支付寶被拒、unlocks 沒有 alipay、照舊的下單不碰新欄位', async () => {
  expect((await client.request('/api/pay/alipay/notify', { method: 'POST' })).status).toBe(404);
  const body = { scope: 't3', dimensionId: 'gross_motor' };
  const refused = await client.postJson('/api/payment/create', { ...body, channel: 'alipay' }, bearer(1));
  expect(refused.status).toBe(409);
  expect(touched).toEqual([]);
  await client.postJson('/api/payment/create', body, bearer(1));
  expect(touched.some(t => t.includes('channel') || t === 'listOpenPayments')).toBe(false);
  expect(await (await client.get('/api/unlocks', bearer(1))).json()).not.toHaveProperty('alipay');
});
