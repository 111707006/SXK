import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/** 沒開的時候（正式站現在就是這樣）與另外兩個產品：端點給不出任何東西、資料表一次都不碰。 */
const touched = vi.hoisted(() => [] as string[]);
vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => ({ id, phone: '13800000000' }),
  createPayment: async () => { touched.push('createPayment'); return 1; },
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));
vi.mock('../src/db/fitness', () => new Proxy({}, {
  has: () => true,
  get: (_t, name) => (typeof name === 'string' && name !== 'then' ? async () => { touched.push(name); return []; } : undefined),
}));

const SECRET = 's'.repeat(40);
const ON = { FITNESS_H5_URL: 'https://fit.example/app', FITNESS_PARTNER_SECRET: SECRET, FITNESS_PRICES_FEN: '1:9900' };
const KEYS = [...Object.keys(ON), 'APP_MODE'];
let client: TestClient | null = null;
async function open(env: Record<string, string>): Promise<TestClient> {
  await client?.close();
  KEYS.forEach(k => delete process.env[k]);
  Object.assign(process.env, env);
  vi.resetModules();
  client = await startTestApp(await loadApp());
  touched.length = 0;
  return client;
}
afterAll(async () => { await client?.close(); KEYS.forEach(k => delete process.env[k]); });

const partner = async (c: TestClient) => [
  await c.postJson('/partner/fitness/redeem', { ticket: 'A'.repeat(32) }, { Authorization: `Bearer ${SECRET}` }),
  await c.get(`/partner/fitness/members/fm_${'a'.repeat(32)}`, { Authorization: `Bearer ${SECRET}` }),
];

describe('沒開', () => {
  it('專案 A 沒設：狀態回關、發不了票據、開不了單、合作方兩支 404', async () => {
    const c = await open({});
    expect(await (await c.get('/api/fitness/status', bearer(1))).json()).toEqual({ enabled: false });
    expect((await c.postJson('/api/fitness/start', {}, bearer(1))).status).toBe(404);
    // 跟以前認不得的 scope 一樣
    const pay = await c.postJson('/api/payment/create', { scope: 'fitness', months: 1 }, bearer(1));
    expect(pay.status).toBe(400);
    expect(await pay.json()).toEqual({ error: '购买范围不正确。' });
    for (const r of await partner(c)) expect(r.status).toBe(404);
    expect(touched).toEqual([]);
  }, 90_000);

  it('專案 B 就算設了也沒有：每一支都是 404', async () => {
    const c = await open({ ...ON, APP_MODE: 't1only' });
    expect((await c.get('/api/fitness/status', bearer(1))).status).toBe(404);
    expect((await c.postJson('/api/fitness/start', {}, bearer(1))).status).toBe(404);
    expect((await c.postJson('/api/payment/create', { scope: 'fitness', months: 1 }, bearer(1))).status).toBe(404);
    for (const r of await partner(c)) expect(r.status).toBe(404);
    expect(touched).toEqual([]);
  }, 90_000);

  it('設一半：程序起不來', async () => {
    await expect(open({ FITNESS_H5_URL: ON.FITNESS_H5_URL })).rejects.toThrow(/FITNESS_PARTNER_SECRET/);
    client = null;
  }, 90_000);
});
