import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

// ⚠️ 必須在載入 `server.ts` 之前設定。
process.env.EMAIL_LOGIN = '1';
process.env.A_COMPANIES = '1';
process.env.A_PHONE_IDENTITY = '1';

/**
 * 身分開關開著（只在 A，ADR-0020）：邮箱也只看邮箱、不看歸屬（ADR-0022），挑法同手機號
 * （有報告／訂單的先，平手取 id 最小）；綁定時「被別人用了」也是全域看。
 */

const EMAIL = 'parent@example.com';
interface U { id: number; phone: string | null; login_email: string | null; company_id: number | null; has_reports: number }
let users: U[] = [];
let codes: any[] = [];
let nextId = 100;

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => users.find(u => u.id === id) ?? null,
  findUserByLoginEmail: async () => {
    throw new Error('身分開關開著時不該照（歸屬，邮箱）查');
  },
  listUsersByLoginEmail: async (email: string) => users.filter(u => u.login_email === email).map(u => ({ ...u, has_orders: 0 })),
  listUsersByPhone: async (phone: string) => users.filter(u => u.phone === phone).map(u => ({ ...u, has_orders: 0 })),
  createEmailUser: async (email: string, companyId: number | null) => {
    const row = { id: nextId++, phone: null, login_email: email, company_id: companyId, has_reports: 0 };
    users.push(row);
    return row.id;
  },
  bindUserLoginEmail: async (userId: number, email: string) => {
    const u = users.find(x => x.id === userId)!;
    u.login_email = email;
    return true;
  },
  findLatestEmailCode: async (email: string, purpose: string) => {
    const row = [...codes].reverse().find(c => c.email === email && c.purpose === purpose);
    return row ? { ...row, age_sec: 999, is_expired: 0 } : null;
  },
  claimEmailCodeAttempt: async () => true,
  consumeEmailCode: async (id: number) => {
    const r = codes.find(c => c.id === id);
    if (!r || r.consumed_at) return false;
    r.consumed_at = new Date();
    return true;
  },
  findCompanyBySlug: async (slug: string) => (slug === 'jia' ? { id: 7, name: '甲', slug, active: true } : null),
  findCompanyByUserId: async () => null,
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));

let client: TestClient;
let hash = '';
beforeAll(async () => {
  hash = await bcrypt.hash('123456', 4);
  client = await startTestApp(await loadApp());
});
beforeEach(() => {
  codes = [];
  nextId = 100;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(async () => {
  await client.close();
});

const addCode = (email: string, purpose: 'login' | 'bind') =>
  codes.push({ id: codes.length + 1, email, purpose, code_hash: hash, attempts: 0, consumed_at: null });

describe('A_PHONE_IDENTITY 開著的邮箱登入', () => {
  it('已有帳號就登入那個，不管連結帶哪個單位；好幾個時挑有報告的', async () => {
    users = [
      { id: 1, phone: null, login_email: EMAIL, company_id: null, has_reports: 0 },
      { id: 2, phone: '13800138000', login_email: EMAIL, company_id: 8, has_reports: 1 },
    ];
    addCode(EMAIL, 'login');
    const r = await client.postJson('/api/auth/email/verify', { email: EMAIL, code: '123456', companySlug: 'jia' });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toMatchObject({ email: EMAIL, phone: '13800138000' });
    expect(users).toHaveLength(2);
  });

  it('綁定：邮箱在別的歸屬的帳號上也算被用了（409）', async () => {
    users = [
      { id: 1, phone: '13800138000', login_email: null, company_id: null, has_reports: 0 },
      { id: 2, phone: null, login_email: EMAIL, company_id: 7, has_reports: 0 },
    ];
    // 拿一張通行證：用另一個邮箱登入建一個帳號，再把它的邮箱拿掉（替身裡），當成一個還沒綁邮箱的帳號
    addCode('me@example.com', 'login');
    const login = await (await client.postJson('/api/auth/email/verify', { email: 'me@example.com', code: '123456' })).json();
    users.find(u => u.login_email === 'me@example.com')!.login_email = null;
    addCode(EMAIL, 'bind');
    const r = await client.postJson('/api/account/email/verify', { email: EMAIL, code: '123456' }, { Authorization: `Bearer ${login.token}` });
    expect(r.status).toBe(409);
    expect((await r.json()).code).toBe('EMAIL_TAKEN');
  });
});
