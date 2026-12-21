import { describe, it, expect, beforeAll, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

/**
 * 審核專用的測試帳號（`src/reviewLogin.ts`，微信支付 H5 審核用）。
 *
 * 要釘住：**只有那一支號碼**拿固定驗證碼、不送簡訊；別的號碼照舊送簡訊、固定碼登不進去。
 */

const REVIEW_CODE = '482913';
const REVIEW_PHONE = '19900001111';
const OTHER_PHONE = '13800138000';

// 在載入 server.ts 之前設：它在模組層級就讀掉了。
process.env.APP_MODE = 'full';
process.env.REVIEW_LOGIN_PHONE = REVIEW_PHONE;
process.env.REVIEW_LOGIN_CODE = REVIEW_CODE;
delete process.env.DEMO_LOGIN_CODE;

interface CodeRow { id: number; phone: string; code_hash: string; attempts: number; consumed_at: Date | null; expires_at: Date }
let codes: CodeRow[] = [];
let users: Array<{ id: number; phone: string; email: null; company_id: null }> = [];

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => users.find(u => u.id === id) ?? null,
  findUserByPhone: async (_companyId: number | null, phone: string) => users.find(u => u.phone === phone) ?? null,
  createPhoneUser: async (phone: string) => {
    const row = { id: users.length + 1, phone, email: null, company_id: null };
    users.push(row);
    return row.id;
  },
  createSmsCode: async (input: any) => {
    const row: CodeRow = {
      id: codes.length + 1,
      phone: input.phone,
      code_hash: input.codeHash,
      attempts: 0,
      consumed_at: null,
      expires_at: new Date(Date.now() + input.ttlSec * 1000),
    };
    codes.push(row);
    return row.id;
  },
  findLatestSmsCode: async (phone: string) => {
    const row = [...codes].reverse().find(c => c.phone === phone);
    return row ? { ...row, age_sec: 0, is_expired: row.expires_at.getTime() <= Date.now() ? 1 : 0 } : null;
  },
  countRecentSmsCodesByPhone: async () => 0,
  countRecentSmsCodesByIp: async () => 0,
  deleteSmsCode: async () => {},
  claimSmsCodeAttempt: async (id: number, max: number) => {
    const row = codes.find(c => c.id === id);
    if (!row || row.attempts >= max) return false;
    row.attempts += 1;
    return true;
  },
  consumeSmsCode: async (id: number) => {
    const row = codes.find(c => c.id === id);
    if (!row || row.consumed_at) return false;
    row.consumed_at = new Date();
    return true;
  },
  findCompanyBySlug: async () => null,
  findCompanyByUserId: async () => null,
  getUserDataByUserId: async () => null,
  getUserDataByDevice: async () => null,
  parseUserDataRow: () => null,
}));

const sent: string[] = [];
vi.mock('../src/sms', () => ({
  sendVerificationCode: async (phone: string) => {
    sent.push(phone);
    return { ok: true, provider: 'aliyun', detail: 'sent' };
  },
}));

let client: TestClient;

beforeAll(async () => {
  client = await startTestApp(await loadApp());
});

describe('設了 REVIEW_LOGIN_PHONE／REVIEW_LOGIN_CODE（專案 A）', () => {
  it('審核號碼索取驗證碼：成功、不送簡訊、回應裡沒有驗證碼、只存雜湊', async () => {
    const res = await client.postJson('/api/auth/sms/request', { phone: REVIEW_PHONE });
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toContain(REVIEW_CODE);
    expect(sent).toEqual([]);
    expect(codes.at(-1)!.code_hash).not.toBe(REVIEW_CODE);
  });

  it('審核號碼用固定碼登入；錯的碼不給進；同一組只能用一次', async () => {
    await client.postJson('/api/auth/sms/request', { phone: REVIEW_PHONE });
    expect((await client.postJson('/api/auth/sms/verify', { phone: REVIEW_PHONE, code: '000001' })).status).not.toBe(200);
    const ok = await client.postJson('/api/auth/sms/verify', { phone: REVIEW_PHONE, code: REVIEW_CODE });
    expect(ok.status).toBe(200);
    expect(typeof (await ok.json()).token).toBe('string');
    expect((await client.postJson('/api/auth/sms/verify', { phone: REVIEW_PHONE, code: REVIEW_CODE })).status).not.toBe(200);
  });

  it('別的號碼照舊送簡訊，固定碼登不進去', async () => {
    const res = await client.postJson('/api/auth/sms/request', { phone: OTHER_PHONE });
    expect(res.status).toBe(200);
    expect(sent).toEqual([OTHER_PHONE]);
    expect((await client.postJson('/api/auth/sms/verify', { phone: OTHER_PHONE, code: REVIEW_CODE })).status).not.toBe(200);
    expect(users.map(u => u.phone)).toEqual([REVIEW_PHONE]);
  });
});
