import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

/** 專案 B 設了 `MALL_V2` 也不生效：沒有商城、一支端點都不多。 */
process.env.APP_MODE = 't1only';
process.env.MALL_V2 = '1';
process.env.SESSION_SECRET ||= 'test-session-secret-for-mall-off';

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const god = { id: 30, email: 'god@sxk.com', role: 'global_admin' as const, companyId: null, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-god-123', 4) };
  return {
    isAvailable: () => true,
    findAdminUserByEmail: async (email: string) => (email === god.email ? god : null),
    findAdminUserById: async (id: number) => (id === god.id ? god : null),
    listCompanies: async () => [],
  };
});

let client: TestClient;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
});
afterAll(async () => {
  await client.close();
});

describe('專案 B 設了 MALL_V2', () => {
  it('report-config 不帶 mallV2、公開清單 404', async () => {
    expect(await (await client.get('/api/report-config')).json()).toEqual({ noWeeklyPlan: false, bilingual: false });
    expect((await client.get('/api/mall/products')).status).toBe(404);
  });

  it('後台那幾支 404、/me 不帶 mall', async () => {
    const { token } = await (await client.postJson('/api/admin/login', { email: 'god@sxk.com', password: 'pw-god-123' })).json();
    const auth = { Authorization: `Bearer ${token}` };
    expect((await client.get('/api/admin/mall-products', auth)).status).toBe(404);
    expect((await client.request('/api/admin/mall-products/starter', { method: 'POST', headers: auth })).status).toBe(404);
    expect((await (await client.get('/api/admin/me', auth)).json()).shape).not.toHaveProperty('mall');
  });
});
