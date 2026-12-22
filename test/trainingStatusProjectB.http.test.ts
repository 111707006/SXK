import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

/**
 * 「训练情况」只在專案 A：篩查系統（B）就算 .env 設了 `TRAINING_PLAN=1`，三支端點也不註冊、`/me` 不帶那個旗標、
 * 家長列表不多欄位、訓練那幾張表一次都不讀。載整個 server.ts，看的是真的接線。
 */
process.env.APP_MODE = 't1only';
process.env.TRAINING_PLAN = '1';
process.env.SESSION_SECRET ||= 'test-session-secret-for-training-project-b';

const calls = vi.hoisted(() => [] as string[]);
vi.mock('../src/admin/adminStore', () => ({
  isAvailable: () => true,
  async findAdminUserById(id: number) {
    return id === 2 ? { id, email: 'm@x.com', role: 'company_member', companyId: 7, active: true, companyActive: true, createdAt: null } : null;
  },
  async listCompanies() { return []; },
  async findCompanyById() { return { id: 7, name: '甲', slug: 'a', active: true }; },
  async listParents() { return [{ id: 1, childName: '孩子' }]; },
  async listTrainingSources() { calls.push('list'); return []; },
  async getTrainingDetailSource() { calls.push('detail'); return null; },
}));

let client: TestClient;
let auth: Record<string, string>;
beforeAll(async () => {
  client = await startTestApp(await loadApp());
  const { signAdminToken } = await import('../src/admin/adminAuth');
  auth = { Authorization: `Bearer ${signAdminToken({ aid: 2, email: 'm@x.com', role: 'company_member', companyId: 7, sel: null } as any)}` };
}, 120_000);
afterAll(() => client.close());

describe('專案 B', () => {
  it('三支都不存在', async () => {
    expect((await client.get('/api/admin/training-status', auth)).status).toBe(404);
    expect((await client.postJson('/api/admin/training-status/export', {}, auth)).status).toBe(404);
    const detail = await client.get('/api/admin/parents/1/training', auth);
    expect(detail.status).toBe(404);
    expect(await detail.text()).not.toContain('找不到该家长');
  });

  it('/me 與家長列表一個欄位都不多', async () => {
    const me = (await (await client.get('/api/admin/me', auth)).json()) as any;
    expect(me.shape).not.toHaveProperty('trainingStatus');
    const list = (await (await client.get('/api/admin/parents', auth)).json()) as any;
    expect(list.parents[0]).not.toHaveProperty('training');
    expect(calls).toEqual([]);
  });
});
