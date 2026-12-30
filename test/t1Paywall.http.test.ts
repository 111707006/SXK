import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/**
 * T1 篩查站收費（`T1_PAYWALL`，只在專案 B，docs/specs/t1-paywall-2026-12-30.md）。
 * 要抓的錯：不付錢直接打 `/api/report` 拿到報告、前端自己報金額、微信外開了付不了的單、付了又開第二張單、
 * 結算把 T1 當成別的東西發出去、公司的帳號碰得到收費開關、A 的付款路由跟著在 B 打開。
 */
process.env.APP_MODE = 't1only';
process.env.T1_PAYWALL = '1';
process.env.SESSION_SECRET ||= 'test-session-secret-for-t1-paywall';
process.env.PUBLIC_BASE_URL = 'https://t1.example.com';
process.env.WECHATPAY_APPID = 'x';
process.env.WECHAT_MP_APPSECRET = 's';

const LOCKED = 1;
const OPEN = 2;
const w = vi.hoisted(() => ({
  locked: new Set<number>(), openid: 'oid' as string | null, remote: 'NOTPAY', paidFen: 990, down: false,
  price: null as number | null, prices: [] as any[], payments: [] as any[], granted: [] as any[], redeemed: [] as any[], targets: [] as any[], made: [] as any[], reports: 0,
}));

vi.mock('../src/db/t1Pay', () => ({
  t1AccessOfUser: async (id: number) => {
    if (w.down) throw new Error('db down');
    return { locked: w.locked.has(id), companySlug: 'jia', ownPriceFen: w.price };
  },
  grantT1Unlock: async (g: any) => { w.granted.push(g); w.locked.delete(g.userId); },
  redeemT1Code: async (userId: number, code: string) => {
    if (code === 'ALREADYQ23') return 'already';
    if (code !== 'ABCDEFGH23') return 'invalid';
    w.redeemed.push(userId);
    w.locked.delete(userId);
    return 'redeemed';
  },
  listT1Targets: async () => [],
  setT1Target: async (companyId: number | null, enabled: boolean, adminId: number) => {
    if (companyId === 99) return null;
    w.targets.push({ companyId, enabled, adminId });
    return { exempted: 3 };
  },
  setT1Price: async (companyId: number | null, priceFen: number | null) => { if (companyId === 99) return false; w.prices.push([companyId, priceFen]); return true; },
  listT1Codes: async () => [],
  createT1Codes: async (i: any) => { w.made.push(i); return Array.from({ length: i.quantity }, () => i.generate()); },
  voidT1Code: async (id: number) => id === 5,
  findT1Parents: async () => [],
  setT1Parent: async () => true,
}));

vi.mock('../src/db/mysql', async importOriginal => ({
  ...(await importOriginal<object>()),
  isConfigured: () => true,
  findUserById: async (id: number) => (id === LOCKED || id === OPEN ? { id, phone: '13800000000' } : null),
  createPayment: async (p: any) => { w.payments.push({ id: 7, user_id: p.userId, out_trade_no: p.outTradeNo, amount_fen: p.amountFen, status: 'pending', scope: p.scope, dimension_id: null }); return 7; },
  findPaymentByOutTradeNo: async (no: string) => w.payments.find(p => p.out_trade_no === no) ?? null,
  listOpenPayments: async () => w.payments.filter(p => p.status === 'pending').map(p => ({ outTradeNo: p.out_trade_no, channel: 'wechat' })),
  markPaymentSuccess: async (no: string) => {
    const p = w.payments.find(x => x.out_trade_no === no);
    if (!p || p.status !== 'pending') return false;
    p.status = 'success';
    return true;
  },
  findDuplicatePaid: async () => null,
  grantUnlock: async () => { throw new Error('T1 不該發 T2／T3 的權益'); },
}));

vi.mock('../src/db/wechatOpenids', () => ({ findOpenid: async () => w.openid, saveOpenid: async () => {} }));

vi.mock('../src/wechatPay', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/wechatPay')>()),
  loadConfig: () => ({ config: { appid: 'x', mchid: 'y', verifyMode: 'platform_cert', platformKeyId: '', platformPublicKey: '', apiV3Key: '' }, missing: [] }),
  queryOrderByOutTradeNo: async () => ({ tradeState: w.remote, transactionId: 'tx', amountFen: w.paidFen, appid: 'x', mchid: 'y' }),
  placeOrder: async () => ({ prepayId: 'pre' }),
  buildJsapiPayParams: () => ({ paySign: 'sig' }),
  closeOrder: async () => {},
}));

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const admins = [
    { id: 30, email: 'god@sxk.com', role: 'global_admin', companyId: null, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-god-123', 4) },
    { id: 10, email: 'a@jia.com', role: 'company_member', companyId: 7, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-jia-123', 4) },
  ];
  return {
    isAvailable: () => true,
    findAdminUserByEmail: async (e: string) => admins.find(a => a.email === e) ?? null,
    findAdminUserById: async (id: number) => admins.find(a => a.id === id) ?? null,
    listCompanies: async () => [{ id: 7, name: '甲', slug: 'jia', active: true, logoUrl: null, wecomWebhookUrl: null }],
    findCompanyById: async () => ({ id: 7, name: '甲', slug: 'jia', active: true, logoUrl: null, wecomWebhookUrl: null }),
  };
});

let c: TestClient;
beforeAll(async () => { c = await startTestApp(await loadApp()); }, 60_000);
afterAll(async () => { await c.close(); });
beforeEach(() => {
  w.locked = new Set([LOCKED]);
  Object.assign(w, { openid: 'oid', remote: 'NOTPAY', paidFen: 990, down: false, price: null, prices: [], payments: [], granted: [], redeemed: [], targets: [], made: [] });
});

const report = (headers?: Record<string, string>) =>
  c.postJson('/api/report', { child: { name: '测', ageMonth: 40, gender: 'boy' }, scores: [] }, headers);
const create = (id: number, body: object = {}) => c.postJson('/api/payment/create', { scope: 't1', channel: 'jsapi', ...body }, bearer(id));

describe('要不要付', () => {
  it('擋著的人看得到價錢與公司識別碼；沒登入 401', async () => {
    expect(await (await c.get('/api/t1/access', bearer(LOCKED))).json()).toEqual({ enabled: true, locked: true, companySlug: 'jia', priceFen: 990, payReady: true });
    expect((await (await c.get('/api/t1/access', bearer(OPEN))).json()).locked).toBe(false);
    expect((await c.get('/api/t1/access')).status).toBe(401);
  });

  it('不付錢直接打 /api/report：沒登入 401、擋著 403，資料庫壞了 503；都沒有報告', async () => {
    expect((await report()).status).toBe(401);
    const resp = await report(bearer(LOCKED));
    expect(resp.status).toBe(403);
    expect((await resp.json()).code).toBe('T1_LOCKED');
    w.down = true;
    expect((await report(bearer(OPEN))).status).toBe(503);
  });

  it('解鎖的人照舊拿得到報告', async () => {
    const resp = await report(bearer(OPEN));
    expect(resp.status).toBe(200);
    expect((await resp.json()).report).toBeTruthy();
  }, 30_000);
});

describe('付款', () => {
  it('金額照伺服器（前端送的不算），單號分得出是 T1 站', async () => {
    const body = await (await create(LOCKED, { amountFen: 1 })).json();
    expect(body).toMatchObject({ amountFen: 990, tradeType: 'jsapi', wechatReady: true });
    expect(body.outTradeNo).toMatch(/^SXKT1\d{14}/);
    expect(w.payments[0]).toMatchObject({ scope: 't1', amount_fen: 990, user_id: LOCKED });
  });

  it('那一家自己設了價錢：畫面與開單都用那個價，別的公司照預設', async () => {
    w.price = 1990;
    expect((await (await c.get('/api/t1/access', bearer(LOCKED))).json()).priceFen).toBe(1990);
    expect((await (await create(LOCKED, { amountFen: 990 })).json()).amountFen).toBe(1990);
    expect(w.payments[0].amount_fen).toBe(1990);
  });

  it('微信外、還沒授權、買別的東西：都不開單', async () => {
    const outside = await create(LOCKED, { channel: undefined });
    expect([outside.status, (await outside.json()).code]).toEqual([409, 'WECHAT_ONLY']);
    w.openid = null;
    expect((await (await create(LOCKED)).json()).code).toBe('OPENID_REQUIRED');
    expect((await create(LOCKED, { scope: 't2' })).status).toBe(400);
    expect(w.payments).toEqual([]);
  });

  it('已經能做的人不開單', async () => {
    expect(await (await create(OPEN)).json()).toEqual({ alreadyUnlocked: true });
    expect(w.payments).toEqual([]);
  });

  it('付了而回調沒到：查單就解鎖，只發一次', async () => {
    const { outTradeNo } = await (await create(LOCKED)).json();
    w.remote = 'SUCCESS';
    for (let i = 0; i < 2; i++) expect((await (await c.get(`/api/payment/status?outTradeNo=${outTradeNo}`, bearer(LOCKED))).json()).status).toBe('success');
    expect(w.granted).toEqual([{ userId: LOCKED, source: 'payment', paymentId: 7 }]);
  });

  it('付了又按一次付款：先結算舊單，不開第二張', async () => {
    await create(LOCKED);
    w.remote = 'SUCCESS';
    expect(await (await create(LOCKED)).json()).toEqual({ alreadyUnlocked: true });
    expect(w.payments).toHaveLength(1);
  });

  it('微信說的金額對不上：不解鎖', async () => {
    const { outTradeNo } = await (await create(LOCKED)).json();
    Object.assign(w, { remote: 'SUCCESS', paidFen: 1 });
    expect((await (await c.get(`/api/payment/status?outTradeNo=${outTradeNo}`, bearer(LOCKED))).json()).review).toBe(true);
    expect(w.granted).toEqual([]);
  });

  it('A 才有的付款路由在 B 仍是 404', async () => {
    expect((await c.get('/api/unlocks', bearer(LOCKED))).status).toBe(404);
  });
});

describe('兌換碼', () => {
  const redeem = (id: number, code: string) => c.postJson('/api/t1/redeem', { code }, bearer(id));
  it('大小寫與分隔符不拘；錯的 400；已經能做的人不用掉碼', async () => {
    expect((await redeem(LOCKED, 'ZZZZZZZZZZ')).status).toBe(400);
    expect(await (await redeem(LOCKED, 'abcd-efgh-23')).json()).toEqual({ unlocked: true, codeUsed: true });
    expect(await (await redeem(OPEN, 'ABCDEFGH23')).json()).toEqual({ unlocked: true, codeUsed: false });
    expect(w.redeemed).toEqual([LOCKED]);
  });

  it('連點：前一下已經解鎖了，後一下回成功、不說碼錯，也沒用掉碼', async () => {
    const resp = await redeem(LOCKED, 'ALREADYQ23');
    expect([resp.status, await resp.json()]).toEqual([200, { unlocked: true, codeUsed: false }]);
  });

  it('一直試會被擋', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await redeem(LOCKED, 'ZZZZZZZZZZ')).status;
    expect(last).toBe(429);
  });
});

describe('後台', () => {
  const login = async (email: string, password: string) =>
    ({ Authorization: `Bearer ${(await (await c.postJson('/api/admin/login', { email, password })).json()).token}` });
  const put = (path: string, body: object, headers: Record<string, string>) =>
    c.request(path, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  it('公司的帳號每一支都 403', async () => {
    const h = await login('a@jia.com', 'pw-jia-123');
    const all = await Promise.all([
      c.get('/api/admin/t1-paywall', h), put('/api/admin/t1-paywall/target', { companyId: 7, enabled: false }, h),
      c.get('/api/admin/t1-paywall/codes?company=7', h), c.postJson('/api/admin/t1-paywall/codes', { companyId: 7, quantity: 1 }, h),
      c.postJson('/api/admin/t1-paywall/codes/5/void', {}, h), c.get('/api/admin/t1-paywall/parents?phone=13800000000', h),
      put('/api/admin/t1-paywall/parents/1', { unlocked: true }, h), put('/api/admin/t1-paywall/price', { companyId: 7, priceFen: 1 }, h),
    ]);
    expect(all.map(r => r.status)).toEqual(Array(8).fill(403));
    expect([w.targets, w.made, w.prices]).toEqual([[], [], []]);
  });

  it('全域管理員改價：整數分、null 回預設；0、小數、太大、漏送都不收', async () => {
    const h = await login('god@sxk.com', 'pw-god-123');
    for (const priceFen of [1990, null]) expect((await put('/api/admin/t1-paywall/price', { companyId: 7, priceFen }, h)).status).toBe(200);
    for (const priceFen of [0, 9.9, 100_001, '990', undefined]) expect((await put('/api/admin/t1-paywall/price', { companyId: 7, priceFen }, h)).status, String(priceFen)).toBe(400);
    expect((await put('/api/admin/t1-paywall/price', { companyId: 99, priceFen: 1 }, h)).status).toBe(404);
    expect(w.prices).toEqual([[7, 1990], [7, null]]);
  });

  it('全域管理員：開關、產碼；漏送公司不當成「不限公司」', async () => {
    const h = await login('god@sxk.com', 'pw-god-123');
    expect((await (await c.get('/api/admin/me', h)).json()).shape.t1Paywall).toBe(true);
    expect(await (await put('/api/admin/t1-paywall/target', { companyId: 7, enabled: true }, h)).json()).toEqual({ exempted: 3 });
    expect((await put('/api/admin/t1-paywall/target', { companyId: 99, enabled: true }, h)).status).toBe(404);
    expect((await put('/api/admin/t1-paywall/target', { enabled: true }, h)).status).toBe(400);
    expect(w.targets).toEqual([{ companyId: 7, enabled: true, adminId: 30 }]);
    expect((await c.postJson('/api/admin/t1-paywall/codes', { quantity: 1 }, h)).status).toBe(400);
    expect((await c.postJson('/api/admin/t1-paywall/codes', { companyId: 7, quantity: 501 }, h)).status).toBe(400);
    const { codes } = await (await c.postJson('/api/admin/t1-paywall/codes', { companyId: null, quantity: 2, note: ' 赠送 ' }, h)).json();
    expect(codes).toHaveLength(2);
    expect(codes[0]).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{2}$/);
    expect(w.made[0]).toMatchObject({ companyId: null, note: '赠送', createdBy: 30 });
  });
});
