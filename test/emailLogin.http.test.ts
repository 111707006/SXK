import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

// ⚠️ 必須在載入 `server.ts` 之前設定。專案 A（預設 APP_MODE），開合作公司才驗得到歸屬。
process.env.EMAIL_LOGIN = '1';
process.env.A_COMPANIES = '1';

/**
 * 邮箱验证码登入與帳號綁定（ADR-0023）。防護與簡訊登入同一套（`test/smsLogin.http.test.ts`）：
 * 先寫再寄、只存雜湊、冷卻、當日上限、嘗試次數、作廢、歸屬；綁定不合併帳號、撞了 409。
 */

const VALID_SLUG = 'jia';
const COMPANY_ID = 7;
const EMAIL = 'parent@example.com';
const PHONE = '13800138000';
const companyKey = (companyId: number | null) => companyId ?? 0;

interface CodeRow {
  id: number;
  key: string; // email 或 phone
  purpose: 'login' | 'bind';
  code_hash: string;
  expires_at: Date;
  attempts: number;
  consumed_at: Date | null;
  request_ip: string | null;
  created_at: Date;
}
interface UserRow {
  id: number;
  phone: string | null;
  login_email: string | null;
  email: string | null;
  company_id: number | null;
  disabled_at: Date | null;
}

let emailCodes: CodeRow[] = [];
let smsCodes: CodeRow[] = [];
let users: UserRow[] = [];
let nextId = 1;
let mailOpen = true;
const mails: Array<{ to: string; code: string; subject: string; text: string }> = [];
const smsSent: Array<{ phone: string; code: string }> = [];

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000);
const latestOf = (rows: CodeRow[], key: string, purpose?: string) => {
  const row = [...rows].reverse().find(c => c.key === key && (purpose === undefined || c.purpose === purpose));
  if (!row) return null;
  return {
    ...row,
    age_sec: Math.floor((Date.now() - row.created_at.getTime()) / 1000),
    is_expired: row.expires_at.getTime() <= Date.now() ? 1 : 0,
  };
};
const newCode = (key: string, input: any, purpose: 'login' | 'bind'): CodeRow => ({
  id: nextId++,
  key,
  purpose,
  code_hash: input.codeHash,
  expires_at: new Date(Date.now() + input.ttlSec * 1000),
  attempts: 0,
  consumed_at: null,
  request_ip: input.requestIp,
  created_at: new Date(),
});
const claim = (rows: CodeRow[]) => async (id: number, max: number) => {
  const r = rows.find(c => c.id === id);
  if (!r || r.attempts >= max) return false;
  r.attempts += 1;
  return true;
};
const consume = (rows: () => CodeRow[]) => async (id: number) => {
  const r = rows().find(c => c.id === id);
  if (!r || r.consumed_at) return false;
  r.consumed_at = new Date();
  return true;
};
const dup = () => Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => users.find(u => u.id === id) ?? null,
  findUserByPhone: async (companyId: number | null, phone: string) =>
    users.find(u => u.phone === phone && companyKey(u.company_id) === companyKey(companyId) && !u.disabled_at) ?? null,
  listUsersByPhone: async (phone: string) =>
    users.filter(u => u.phone === phone && !u.disabled_at).map(u => ({ ...u, has_reports: 0, has_orders: 0 })),
  createPhoneUser: async (phone: string, companyId: number | null) => {
    if (users.some(u => u.phone === phone && companyKey(u.company_id) === companyKey(companyId))) throw dup();
    const row = { id: nextId++, phone, login_email: null, email: null, company_id: companyId, disabled_at: null };
    users.push(row);
    return row.id;
  },
  findUserByLoginEmail: async (companyId: number | null, email: string) =>
    users.find(u => u.login_email === email && companyKey(u.company_id) === companyKey(companyId) && !u.disabled_at) ?? null,
  listUsersByLoginEmail: async (email: string) =>
    users.filter(u => u.login_email === email && !u.disabled_at).map(u => ({ ...u, has_reports: 0, has_orders: 0 })),
  createEmailUser: async (email: string, companyId: number | null) => {
    if (users.some(u => u.login_email === email && companyKey(u.company_id) === companyKey(companyId))) throw dup();
    const row = { id: nextId++, phone: null, login_email: email, email: null, company_id: companyId, disabled_at: null };
    users.push(row);
    return row.id;
  },
  bindUserLoginEmail: async (userId: number, email: string) => {
    const u = users.find(x => x.id === userId);
    if (!u || u.login_email) return false;
    if (users.some(x => x.login_email === email && companyKey(x.company_id) === companyKey(u.company_id))) throw dup();
    u.login_email = email;
    return true;
  },
  bindUserPhone: async (userId: number, phone: string) => {
    const u = users.find(x => x.id === userId);
    if (!u || u.phone) return false;
    if (users.some(x => x.phone === phone && companyKey(x.company_id) === companyKey(u.company_id))) throw dup();
    u.phone = phone;
    return true;
  },
  createEmailCode: async (input: any) => {
    const row = newCode(input.email, input, input.purpose);
    emailCodes.push(row);
    return row.id;
  },
  deleteEmailCode: async (id: number) => {
    emailCodes = emailCodes.filter(c => c.id !== id);
  },
  findLatestEmailCode: async (email: string, purpose: string) => latestOf(emailCodes, email, purpose),
  countRecentEmailCodesByEmail: async (email: string, h: number) =>
    emailCodes.filter(c => c.key === email && c.created_at >= hoursAgo(h)).length,
  countRecentEmailCodesByIp: async (ip: string, h: number) =>
    emailCodes.filter(c => c.request_ip === ip && c.created_at >= hoursAgo(h)).length,
  claimEmailCodeAttempt: (id: number, max: number) => claim(emailCodes)(id, max),
  consumeEmailCode: (id: number) => consume(() => emailCodes)(id),
  createSmsCode: async (input: any) => {
    const row = newCode(input.phone, input, 'login');
    smsCodes.push(row);
    return row.id;
  },
  deleteSmsCode: async (id: number) => {
    smsCodes = smsCodes.filter(c => c.id !== id);
  },
  findLatestSmsCode: async (phone: string) => latestOf(smsCodes, phone),
  countRecentSmsCodesByPhone: async (phone: string, h: number) =>
    smsCodes.filter(c => c.key === phone && c.created_at >= hoursAgo(h)).length,
  countRecentSmsCodesByIp: async (ip: string, h: number) =>
    smsCodes.filter(c => c.request_ip === ip && c.created_at >= hoursAgo(h)).length,
  claimSmsCodeAttempt: (id: number, max: number) => claim(smsCodes)(id, max),
  consumeSmsCode: (id: number) => consume(() => smsCodes)(id),
  findCompanyBySlug: async (slug: string) =>
    slug === VALID_SLUG ? { id: COMPANY_ID, name: '甲机构', slug, wecomWebhookUrl: null, active: true } : null,
  findCompanyByUserId: async () => null,
  getUserDataByUserId: async () => null,
  parseUserDataRow: () => null,
}));

vi.mock('../src/mail', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/mail')>();
  return {
    ...actual,
    sendVerificationMail: async (message: any, code: string) => {
      if (!mailOpen) return { ok: false, provider: 'aliyun', reason: 'not_configured', detail: '缺少：ALI_DM_ACCOUNT_NAME' };
      mails.push({ to: message.to, code, subject: message.subject, text: message.text });
      return { ok: true, provider: 'aliyun', detail: 'sent' };
    },
  };
});

vi.mock('../src/sms', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/sms')>();
  return {
    ...actual,
    sendVerificationCode: async (phone: string, code: string) => {
      smsSent.push({ phone, code });
      return { ok: true, provider: 'aliyun', detail: 'sent' };
    },
  };
});

let client: TestClient;

beforeAll(async () => {
  client = await startTestApp(await loadApp());
});

beforeEach(() => {
  emailCodes = [];
  smsCodes = [];
  users = [];
  nextId = 1;
  mailOpen = true;
  mails.length = 0;
  smsSent.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterAll(async () => {
  await client.close();
});

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function requestEmailCode(email = EMAIL): Promise<string> {
  const r = await client.postJson('/api/auth/email/request', { email });
  expect(r.status).toBe(200);
  return mails[mails.length - 1].code;
}

async function emailLogin(email = EMAIL, extra: Record<string, unknown> = {}) {
  const code = await requestEmailCode(email);
  const r = await client.postJson('/api/auth/email/verify', { email, code, ...extra });
  expect(r.status).toBe(200);
  return r.json();
}

async function smsLogin(phone = PHONE) {
  expect((await client.postJson('/api/auth/sms/request', { phone })).status).toBe(200);
  const code = smsSent[smsSent.length - 1].code;
  const r = await client.postJson('/api/auth/sms/verify', { phone, code });
  expect(r.status).toBe(200);
  return r.json();
}

describe('設定與索取', () => {
  it('GET /api/auth/config 公開、說開著', async () => {
    const r = await client.get('/api/auth/config');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ emailLogin: true });
  });

  it('地址不對：400、不寫、不寄', async () => {
    for (const email of ['', 'abc', 'a@b', null, 'a b@c.com']) {
      expect((await client.postJson('/api/auth/email/request', { email })).status).toBe(400);
    }
    expect(emailCodes).toEqual([]);
    expect(mails).toEqual([]);
  });

  it('寄出：存雜湊、回應不帶驗證碼、地址正規化、記來源', async () => {
    const r = await client.postJson('/api/auth/email/request', { email: '  Parent@Example.COM ' });
    expect(r.status).toBe(200);
    const body = await r.text();
    const code = mails[0].code;
    expect(mails[0].to).toBe(EMAIL);
    expect(body).not.toContain(code);
    expect(emailCodes[0].code_hash).not.toContain(code);
    expect(emailCodes[0].request_ip).toBeTruthy();
    expect(emailCodes[0].purpose).toBe('login');
    expect(mails[0].text).toContain(code);
    expect(mails[0].text).toContain('如非本人操作');
  });

  it('冷卻期內 429、不寫不寄；過了可以再要', async () => {
    await requestEmailCode();
    const r = await client.postJson('/api/auth/email/request', { email: EMAIL });
    expect(r.status).toBe(429);
    expect((await r.json()).retryAfterSec).toBeGreaterThan(0);
    expect(mails).toHaveLength(1);
    emailCodes[0].created_at = new Date(Date.now() - 10 * 60 * 1000);
    expect((await client.postJson('/api/auth/email/request', { email: EMAIL })).status).toBe(200);
  });

  it('同一個邮箱一天 10 次', async () => {
    for (let i = 0; i < 10; i++) emailCodes.push(newCode(EMAIL, { codeHash: 'x', ttlSec: 300, requestIp: null }, 'login'));
    for (const c of emailCodes) c.created_at = new Date(Date.now() - 2 * 60 * 1000);
    const r = await client.postJson('/api/auth/email/request', { email: EMAIL });
    expect(r.status).toBe(429);
    expect((await r.json()).error).toContain('本邮箱今日');
  });

  it('同一個來源的上限與簡訊分開算', async () => {
    // 簡訊那一邊滿了不影響邮箱
    for (let i = 0; i < 60; i++) smsCodes.push(newCode(`1380000${String(i).padStart(4, '0')}`, { codeHash: 'x', ttlSec: 300, requestIp: '127.0.0.1' }, 'login'));
    expect((await client.postJson('/api/auth/email/request', { email: EMAIL })).status).toBe(200);
    // 邮箱這一邊滿了就擋
    for (let i = 0; i < 60; i++) emailCodes.push(newCode(`x${i}@e.com`, { codeHash: 'x', ttlSec: 300, requestIp: emailCodes[0].request_ip }, 'login'));
    const r = await client.postJson('/api/auth/email/request', { email: 'other@example.com' });
    expect(r.status).toBe(429);
    expect((await r.json()).error).toContain('当前网络');
  });

  it('通道沒開：503「暂未开放」、那一列收回', async () => {
    mailOpen = false;
    const r = await client.postJson('/api/auth/email/request', { email: EMAIL });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain('邮件验证码暂未开放');
    expect(emailCodes).toEqual([]);
  });
});

describe('核對與登入', () => {
  it('第一次成功即建帳號，回 email 與 token；再登一次是同一個帳號', async () => {
    const first = await emailLogin();
    expect(first).toMatchObject({ success: true, email: EMAIL });
    expect(first.token).toBeTruthy();
    expect(first.phone).toBeUndefined();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ login_email: EMAIL, phone: null, email: null });
    emailCodes.forEach(c => (c.created_at = new Date(Date.now() - 10 * 60 * 1000)));
    await emailLogin();
    expect(users).toHaveLength(1);
  });

  it('驗證碼錯：401 並說剩幾次；5 次後鎖住，對的也不行', async () => {
    const code = await requestEmailCode();
    const wrong = code === '000000' ? '111111' : '000000';
    const r = await client.postJson('/api/auth/email/verify', { email: EMAIL, code: wrong });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toContain('还可以再试 4 次');
    for (let i = 0; i < 4; i++) await client.postJson('/api/auth/email/verify', { email: EMAIL, code: wrong });
    const locked = await client.postJson('/api/auth/email/verify', { email: EMAIL, code });
    expect(locked.status).toBe(401);
    expect((await locked.json()).error).toContain('错误次数过多');
    expect(users).toEqual([]);
  });

  it('用過的、過期的、沒要過的：同一句話', async () => {
    const code = await requestEmailCode();
    expect((await client.postJson('/api/auth/email/verify', { email: EMAIL, code })).status).toBe(200);
    const again = await client.postJson('/api/auth/email/verify', { email: EMAIL, code });
    const never = await client.postJson('/api/auth/email/verify', { email: 'nobody@example.com', code: '123456' });
    emailCodes.forEach(c => (c.created_at = new Date(Date.now() - 10 * 60 * 1000)));
    const code2 = await requestEmailCode();
    emailCodes[emailCodes.length - 1].expires_at = new Date(Date.now() - 1000);
    const expired = await client.postJson('/api/auth/email/verify', { email: EMAIL, code: code2 });
    const msgs = await Promise.all([again, never, expired].map(async r => [r.status, (await r.json()).error]));
    expect(new Set(msgs.map(m => JSON.stringify(m))).size).toBe(1);
    expect(msgs[0]).toEqual([401, '验证码错误或已失效，请重新获取。']);
  });

  it('綁定用的碼不能拿來登入', async () => {
    emailCodes.push(newCode(EMAIL, { codeHash: await (await import('bcryptjs')).default.hash('123456', 4), ttlSec: 300, requestIp: null }, 'bind'));
    const r = await client.postJson('/api/auth/email/verify', { email: EMAIL, code: '123456' });
    expect(r.status).toBe(401);
  });

  it('歸屬：同一個邮箱在兩個歸屬是兩位家長（身分開關關著）', async () => {
    await emailLogin(EMAIL, { companySlug: VALID_SLUG });
    emailCodes.forEach(c => (c.created_at = new Date(Date.now() - 10 * 60 * 1000)));
    await emailLogin(EMAIL);
    expect(users.map(u => u.company_id).sort()).toEqual([7, null].sort());
  });

  it('400：缺欄位', async () => {
    expect((await client.postJson('/api/auth/email/verify', { email: EMAIL, code: '12' })).status).toBe(400);
    expect((await client.postJson('/api/auth/email/verify', { email: 'bad', code: '123456' })).status).toBe(400);
  });
});

describe('綁定', () => {
  it('手機號帳號綁邮箱 → 用邮箱登入是同一個帳號，回應帶 phone', async () => {
    const { token } = await smsLogin();
    const phoneUserId = users[0].id;
    expect((await client.postJson('/api/account/email/request', { email: EMAIL }, bearer(token))).status).toBe(200);
    expect(emailCodes[0].purpose).toBe('bind');
    const code = mails[0].code;
    const r = await client.postJson('/api/account/email/verify', { email: EMAIL, code }, bearer(token));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ success: true, phone: PHONE, email: EMAIL });
    expect(users[0].login_email).toBe(EMAIL);

    const login = await emailLogin();
    expect(users).toHaveLength(1);
    expect(login).toMatchObject({ email: EMAIL, phone: PHONE });
    const id = await client.get('/api/account/identity', bearer(login.token));
    expect(await id.json()).toEqual({ phone: PHONE, email: EMAIL });
    expect(users[0].id).toBe(phoneUserId);
  });

  it('邮箱已屬於別的帳號：409，不合併、不作廢那一組碼以外的東西', async () => {
    await emailLogin(); // 帳號 1：邮箱帳號
    const { token } = await smsLogin(); // 帳號 2：手機號帳號
    expect((await client.postJson('/api/account/email/request', { email: EMAIL }, bearer(token))).status).toBe(200);
    const code = mails[mails.length - 1].code;
    const r = await client.postJson('/api/account/email/verify', { email: EMAIL, code }, bearer(token));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toContain('已被其他账户使用');
    expect(users.find(u => u.phone === PHONE)!.login_email).toBeNull();
    expect(users).toHaveLength(2);
  });

  it('邮箱帳號綁手機號 → 用手機號登入是同一個帳號', async () => {
    const { token } = await emailLogin();
    expect((await client.postJson('/api/account/phone/request', { phone: PHONE }, bearer(token))).status).toBe(200);
    const code = smsSent[smsSent.length - 1].code;
    const r = await client.postJson('/api/account/phone/verify', { phone: PHONE, code }, bearer(token));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ success: true, phone: PHONE, email: EMAIL });
    smsCodes.forEach(c => (c.created_at = new Date(Date.now() - 10 * 60 * 1000)));
    const login = await smsLogin();
    expect(users).toHaveLength(1);
    expect(login.phone).toBe(PHONE);
  });

  it('手機號已屬於別的帳號：409', async () => {
    await smsLogin();
    smsCodes.forEach(c => (c.created_at = new Date(Date.now() - 10 * 60 * 1000)));
    const { token } = await emailLogin();
    expect((await client.postJson('/api/account/phone/request', { phone: PHONE }, bearer(token))).status).toBe(200);
    const code = smsSent[smsSent.length - 1].code;
    const r = await client.postJson('/api/account/phone/verify', { phone: PHONE, code }, bearer(token));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toContain('该手机号已被其他账户使用');
  });

  it('已經綁了就 409（不做更換）；沒登入 401', async () => {
    const { token } = await smsLogin();
    expect((await client.postJson('/api/account/phone/request', { phone: '13900139000' }, bearer(token))).status).toBe(409);
    expect((await client.postJson('/api/account/email/request', { email: EMAIL })).status).toBe(401);
    expect((await client.postJson('/api/account/phone/verify', { phone: PHONE, code: '123456' })).status).toBe(401);
    expect((await client.get('/api/account/identity')).status).toBe(401);
  });

  it('綁定時錯的碼照樣算嘗試次數', async () => {
    const { token } = await smsLogin();
    await client.postJson('/api/account/email/request', { email: EMAIL }, bearer(token));
    const code = mails[0].code;
    const wrong = code === '000000' ? '111111' : '000000';
    const r = await client.postJson('/api/account/email/verify', { email: EMAIL, code: wrong }, bearer(token));
    expect(r.status).toBe(401);
    expect(emailCodes[0].attempts).toBe(1);
  });
});
