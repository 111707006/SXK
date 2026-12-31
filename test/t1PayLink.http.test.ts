import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { openPayToken, sealPayToken } from '../src/t1pay/payLink';

/**
 * T1 付款連結（`T1_PAY_LINK`，docs/specs/t1-paywall-2026-12-30.md 第 11 節）。
 * 要抓的錯：連結能登入或讀到別的東西、付款人的 openid 寫進帳號、openid 由客戶端自己報、過期或竄改的連結還付得了、
 * 兩個人同時掃碼留下兩張付得了的單、價錢變了照新價偷偷開單、付到一半過期就查不到結果。
 */
process.env.APP_MODE = 't1only';
process.env.T1_PAYWALL = '1';
process.env.T1_PAY_LINK = '1';
process.env.SESSION_SECRET = 'test-session-secret-for-t1-pay-link';
process.env.PUBLIC_BASE_URL = 'https://t1.example.com';
process.env.WECHAT_OAUTH_REDIRECT_URI = 'https://main.example.com/wechat/t1-callback';
process.env.WECHATPAY_APPID = 'x';
process.env.WECHAT_MP_APPSECRET = 's';
const SECRET = process.env.SESSION_SECRET;

const OWNER = 1;
const OTHER = 2;
const w = vi.hoisted(() => ({
  locked: new Set<number>(), price: null as number | null, down: false,
  payments: [] as any[], granted: [] as any[], saved: [] as any[], placed: [] as any[], closed: [] as string[],
  paidNos: new Set<string>(), paidOnClose: new Set<string>(), placeDelay: 0, unlockSource: null as string | null,
}));

vi.mock('../src/db/t1Pay', async importOriginal => ({
  ...(await importOriginal<object>()),
  t1AccessOfUser: async (id: number) => {
    if (w.down) throw new Error('db down');
    return id === 1 || id === 2 ? { locked: w.locked.has(id), companySlug: 'jia', ownPriceFen: w.price } : null;
  },
  grantT1Unlock: async (g: any) => { w.granted.push(g); w.locked.delete(g.userId); },
  activeT1UnlockSource: async () => w.unlockSource,
  redeemT1Code: async (userId: number) => { w.locked.delete(userId); return 'redeemed'; },
}));

vi.mock('../src/db/mysql', async importOriginal => ({
  ...(await importOriginal<object>()),
  isConfigured: () => true,
  findUserById: async (id: number) => (id === 1 || id === 2 ? { id, phone: `1380000123${id}` } : null),
  createPayment: async (p: any) => {
    const id = w.payments.length + 1;
    w.payments.push({ id, user_id: p.userId, out_trade_no: p.outTradeNo, amount_fen: p.amountFen, status: 'pending', scope: p.scope, dimension_id: null });
    return id;
  },
  findPaymentByOutTradeNo: async (no: string) => w.payments.find(p => p.out_trade_no === no) ?? null,
  listOpenPayments: async ({ userId }: any) =>
    w.payments.filter(p => p.user_id === userId && p.status === 'pending' && !w.closed.includes(p.out_trade_no)).map(p => ({ outTradeNo: p.out_trade_no, channel: 'wechat' })),
  markPaymentSuccess: async (no: string) => {
    const p = w.payments.find(x => x.out_trade_no === no);
    if (!p || p.status !== 'pending') return false;
    p.status = 'success';
    return true;
  },
  findDuplicatePaid: async () => null,
}));

vi.mock('../src/db/wechatOpenids', () => ({ findOpenid: async () => null, saveOpenid: async (...a: any[]) => { w.saved.push(a); } }));

vi.mock('../src/wechatOauth', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/wechatOauth')>()),
  exchangeCodeForOpenid: async (_cfg: unknown, code: string) => {
    if (!code.startsWith('code-')) throw new Error('bad code');
    return `openid_${code.slice(5)}`;
  },
}));

vi.mock('../src/wechatPay', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/wechatPay')>()),
  loadConfig: () => ({ config: { appid: 'x', mchid: 'y', verifyMode: 'platform_cert', platformKeyId: '', platformPublicKey: '', apiV3Key: '' }, missing: [] }),
  queryOrderByOutTradeNo: async (_c: unknown, no: string) => ({
    tradeState: w.paidNos.has(no) ? 'SUCCESS' : 'NOTPAY', transactionId: 'tx', amountFen: w.payments.find(p => p.out_trade_no === no)?.amount_fen, appid: 'x', mchid: 'y',
  }),
  placeOrder: async (_c: unknown, _t: unknown, o: any) => {
    await new Promise(r => setTimeout(r, w.placeDelay));
    w.placed.push({ openid: o.openid, no: o.outTradeNo, fen: o.amountFen });
    return { prepayId: 'pre' };
  },
  buildJsapiPayParams: () => ({ paySign: 'sig' }),
  closeOrder: async (_c: unknown, no: string) => {
    if (w.paidOnClose.has(no)) { w.paidNos.add(no); throw new Error('ORDERPAID'); }
    w.closed.push(no);
  },
}));

let c: TestClient;
beforeAll(async () => { c = await startTestApp(await loadApp()); }, 60_000);
afterAll(async () => { await c.close(); });
beforeEach(() => {
  Object.assign(w, {
    locked: new Set([OWNER, OTHER]), price: null, down: false, payments: [], granted: [], saved: [], placed: [], closed: [],
    paidNos: new Set(), paidOnClose: new Set(), placeDelay: 0, unlockSource: null,
  });
});

const API = '/api/t1/pay-link';
const newLink = async (id = OWNER) => {
  const body = await (await c.postJson(API, {}, bearer(id))).json();
  return body.url.split('#')[1] as string;
};
const linkAt = (msFromNow: number, userId = OWNER) => sealPayToken('link', { userId, expiresAt: Date.now() + msFromNow }, SECRET);
const call = async (name: string, body: object, cookie?: string) => {
  const r = await c.postJson(`${API}${name}`, body, cookie ? { Cookie: cookie } : undefined);
  return { status: r.status, body: await r.json() };
};
/** 走一趟微信授權：從連結拿到授權網址，微信帶 code 回來，回傳 cookie 與轉去的網址。 */
const authorize = async (token: string, who: string) => {
  const { body } = await call('/open', { token });
  const state = new URL(body.authorizeUrl).searchParams.get('state')!;
  const resp = await c.request(`/api/wechat/oauth/callback?code=code-${who}&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
  return { state, location: resp.headers.get('location')!, setCookie: resp.headers.get('set-cookie') ?? '', cookie: (resp.headers.get('set-cookie') ?? '').split(';')[0] };
};

describe('產連結', () => {
  it('要登入；收費頁問得到有這個功能；不用付的人不產', async () => {
    expect((await c.postJson(API, {})).status).toBe(401);
    expect((await (await c.get('/api/t1/access', bearer(OWNER))).json()).payLink).toBe(true);
    const body = await (await c.postJson(API, {}, bearer(OWNER))).json();
    expect(body.expiresInSec).toBe(1800);
    // 憑證在 # 後面（不進日誌），網址短到二維碼好掃
    expect(body.url).toMatch(/^https:\/\/t1\.example\.com\/pay#[A-Za-z0-9_-]+[A-Za-z0-9]$/);
    expect(body.url.length).toBeLessThan(90);
    w.locked.delete(OWNER);
    expect(await (await c.postJson(API, {}, bearer(OWNER))).json()).toEqual({ alreadyUnlocked: true });
  });
});

describe('打開連結', () => {
  it('只看得到金額與手機尾號', async () => {
    const { status, body } = await call('/open', { token: await newLink() });
    expect(status).toBe(200);
    expect(body).toEqual({ state: 'pay', priceFen: 990, phoneTail: '1231', authorized: false, authorizeUrl: expect.any(String) });
    const url = new URL(body.authorizeUrl);
    expect(url.searchParams.get('redirect_uri')).toBe('https://main.example.com/wechat/t1-callback');
    expect(url.searchParams.get('state')!.length).toBeLessThanOrEqual(128);
  });

  it('過期、竄改、別的用途的憑證、登入通行證：410，不開單', async () => {
    const good = await newLink();
    const { state, cookie } = await authorize(good, 'mum');
    const flipped = (good[20] === 'A' ? 'B' : 'A');
    const bad = [linkAt(-1000), good.slice(0, 20) + flipped + good.slice(21), state, cookie.split('=')[1], bearer(OWNER).Authorization.slice(7), '', undefined, 123];
    for (const token of bad) {
      expect((await call('/open', { token })).status, String(token)).toBe(410);
      expect((await call('/pay', { token, priceFen: 990 }, cookie)).status, String(token)).toBe(410);
    }
    expect(w.payments).toEqual([]);
  });

  it('已經付過、用了碼、公司關了收費：說不用付、不開單；連結過期了也一樣', async () => {
    const token = await newLink();
    const { cookie } = await authorize(token, 'mum');
    w.locked.delete(OWNER);
    expect((await call('/open', { token })).body).toEqual({ state: 'unlocked' });
    expect((await call('/pay', { token, priceFen: 990 }, cookie)).body).toEqual({ state: 'unlocked' });
    expect((await call('/open', { token: linkAt(-60_000) })).body).toEqual({ state: 'unlocked' });
    expect(w.payments).toEqual([]);
  });

  it('資料庫壞了：503，不說過期', async () => {
    const token = await newLink();
    w.down = true;
    expect((await call('/open', { token })).status).toBe(503);
  });

  it('連結不是登入：拿它當通行證打別的端點都是 401', async () => {
    const h = { Authorization: `Bearer ${await newLink()}` };
    const all = await Promise.all([
      c.get('/api/t1/access', h), c.get('/api/db/load', h), c.postJson(API, {}, h), c.postJson('/api/t1/redeem', { code: 'x' }, h),
      c.postJson('/api/payment/create', { scope: 't1', channel: 'jsapi' }, h), c.get('/api/payment/status?outTradeNo=SXKT120260101000000abcdef', h),
      c.get('/api/wechat/oauth/status', h), c.postJson('/api/report', { child: {}, scores: [] }, h),
    ]);
    expect(all.map(r => r.status).filter(s => s !== 401)).toEqual([]);
  });
});

describe('微信授權與付款', () => {
  it('付款人的 openid 只進這一筆：不寫進帳號、訂單掛在帳號本人名下', async () => {
    const token = await newLink();
    const auth = await authorize(token, 'grandma');
    expect(auth.location).toMatch(/^\/pay\?back=1#/);
    expect(auth.setCookie).toMatch(/Path=\/api\/t1\/pay-link; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
    expect(auth.setCookie).not.toContain('grandma');
    // 授權一趟不會把連結延長
    expect(openPayToken('link', auth.location.split('#')[1], SECRET)).toEqual(openPayToken('link', token, SECRET));

    expect((await call('/open', { token }, auth.cookie)).body.authorized).toBe(true);
    const { body } = await call('/pay', { token, priceFen: 990, openid: 'openid_evil', amountFen: 1 }, auth.cookie);
    expect(body).toEqual({ state: 'ordered', outTradeNo: expect.stringMatching(/^SXKT1/), jsapi: { paySign: 'sig' } });
    expect(w.placed).toEqual([{ openid: 'openid_grandma', no: body.outTradeNo, fen: 990 }]);
    expect(w.payments[0]).toMatchObject({ user_id: OWNER, scope: 't1' });
    expect(w.saved).toEqual([]);

    expect((await call('/status', { token, outTradeNo: body.outTradeNo })).body).toEqual({ state: 'pending' });
    w.paidNos.add(body.outTradeNo);
    // 付到一半連結過期了，結果照樣查得到
    expect((await call('/status', { token: linkAt(-1000), outTradeNo: body.outTradeNo })).body).toEqual({ state: 'paid' });
    expect(w.granted).toEqual([{ userId: OWNER, source: 'payment', paymentId: 1 }]);
    expect((await (await c.get('/api/t1/access', bearer(OWNER))).json()).locked).toBe(false);
  });

  it('沒授權過、cookie 是別的帳號的連結留下的、自己編的：都要先授權，不開單', async () => {
    const token = await newLink();
    const { cookie } = await authorize(await newLink(OTHER), 'mum');
    for (const ck of [undefined, cookie, 't1_payer=openid_mum']) {
      const { status, body } = await call('/pay', { token, priceFen: 990 }, ck);
      expect([status, body.code]).toEqual([409, 'OPENID_REQUIRED']);
    }
    expect(w.payments).toEqual([]);
  });

  it('授權失敗：回付款頁、不給 cookie；state 不是我們的回首頁', async () => {
    const token = await newLink();
    const failed = await authorize(token, 'x').then(a => c.request(`/api/wechat/oauth/callback?code=nope&state=${a.state}`, { redirect: 'manual' }));
    expect(failed.headers.get('location')).toMatch(/^\/pay\?back=1#/);
    expect(failed.headers.get('set-cookie')).toBeNull();
    // 連結本身不能拿來當 state
    const forged = await c.request(`/api/wechat/oauth/callback?code=code-x&state=${token}`, { redirect: 'manual' });
    expect([forged.headers.get('location'), forged.headers.get('set-cookie')]).toEqual(['/', null]);
  });

  it('價錢剛改：先給新價錢看，不照新價開單', async () => {
    const token = await newLink();
    const { cookie } = await authorize(token, 'mum');
    w.price = 1990;
    const { status, body } = await call('/pay', { token, priceFen: 990 }, cookie);
    expect([status, body]).toEqual([409, { code: 'PRICE_CHANGED', priceFen: 1990 }]);
    expect(w.payments).toEqual([]);
    expect((await call('/pay', { token, priceFen: 1990 }, cookie)).body.state).toBe('ordered');
  });

  it('不是這個帳號的單查不到', async () => {
    const token = await newLink();
    const { cookie } = await authorize(token, 'mum');
    const { body } = await call('/pay', { token, priceFen: 990 }, cookie);
    expect((await call('/status', { token: await newLink(OTHER), outTradeNo: body.outTradeNo })).status).toBe(404);
  });
});

describe('兩個人同時掃碼', () => {
  it('一起按付款：只留一張付得了的單', async () => {
    const token = await newLink();
    const [mum, dad] = [await authorize(token, 'mum'), await authorize(token, 'dad')];
    w.placeDelay = 30;
    await Promise.all([mum, dad].map(p => call('/pay', { token, priceFen: 990 }, p.cookie)));
    expect(w.placed).toHaveLength(2);
    expect(w.payments.filter(p => !w.closed.includes(p.out_trade_no))).toHaveLength(1);
  });

  it('第一個人付了、回調還沒到：第二個人不會再開單', async () => {
    const token = await newLink();
    const [mum, dad] = [await authorize(token, 'mum'), await authorize(token, 'dad')];
    const first = await call('/pay', { token, priceFen: 990 }, mum.cookie);
    w.paidNos.add(first.body.outTradeNo);
    expect((await call('/pay', { token, priceFen: 990 }, dad.cookie)).body).toEqual({ state: 'unlocked' });
    expect(w.payments).toHaveLength(1);
  });

  it('關舊單的那一刻剛好付了：認得出來，不開第二張', async () => {
    const token = await newLink();
    const [mum, dad] = [await authorize(token, 'mum'), await authorize(token, 'dad')];
    const first = await call('/pay', { token, priceFen: 990 }, mum.cookie);
    w.paidOnClose.add(first.body.outTradeNo);
    expect((await call('/pay', { token, priceFen: 990 }, dad.cookie)).body).toEqual({ state: 'unlocked' });
    expect(w.payments).toHaveLength(1);
    expect(w.granted).toHaveLength(1);
  });

  it('用兌換碼解鎖後，把還沒付的單關掉；還是付進來的記一筆告警', async () => {
    const token = await newLink();
    const { cookie } = await authorize(token, 'mum');
    const { body } = await call('/pay', { token, priceFen: 990 }, cookie);
    await c.postJson('/api/t1/redeem', { code: 'ABCDEFGH23' }, bearer(OWNER));
    await vi.waitFor(() => expect(w.closed).toEqual([body.outTradeNo]));
    w.unlockSource = 'code';
    w.paidNos.add(body.outTradeNo);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call('/status', { token, outTradeNo: body.outTradeNo })).body.state).toBe('paid');
    expect(log.mock.calls.flat().join()).toMatch(/ALERT paid after unlock/);
    log.mockRestore();
  });
});

describe('限流', () => {
  it('等付款的輪詢不吃整個來源的額度；公開端點有自己的上限', async () => {
    expect((await c.get('/api/t1/access', bearer(OWNER))).headers.get('ratelimit-limit')).toBe('800');
    const first = await c.get('/api/db/status');
    for (let i = 0; i < 5; i++) await c.get('/api/t1/access', bearer(OWNER));
    const second = await c.get('/api/db/status');
    const left = (r: Response) => Number(r.headers.get('ratelimit-remaining'));
    expect(left(first) - left(second)).toBe(1);
    let last = 0;
    for (let i = 0; i < 301 && last !== 429; i++) last = (await c.postJson(`${API}/open`, { token: 'x' })).status;
    expect(last).toBe(429);
  }, 30_000);
});
