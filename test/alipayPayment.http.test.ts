import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { generateOutTradeNo } from '../src/utils/outTradeNo';

/**
 * 支付寶付款的整條路（2026-12-22）：下單 → 通知／查單 → 結算發權益，用自己產的鑰匙與假閘道。
 * 重點在不該發的時候不發：簽名、金額、收款方、付款方式任何一個對不上都不開通。
 */
const app = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ali = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const der = (k: crypto.KeyObject, type: 'pkcs8' | 'spki') => (k.export({ format: 'der', type } as any) as Buffer).toString('base64');
const APP_ID = '2021000000000001';
const SELLER = '2088000000000001';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140';
const WX = 'Mozilla/5.0 (iPhone) Mobile MicroMessenger/8.0';

const db = vi.hoisted(() => ({
  payments: {} as Record<string, any>,
  created: [] as any[],
  grants: [] as any[],
  passes: [] as any[],
  open: [] as Array<{ outTradeNo: string; channel: 'wechat' | 'alipay' }>,
  duplicate: null as string | null,
  wxClosed: [] as string[],
}));

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => (id === 1 ? { id, phone: '13800000000' } : null),
  hasT2Unlock: async () => false,
  listUnlockedDimensions: async () => [],
  findPaymentByOutTradeNo: async (o: string) => db.payments[o] ?? null,
  markPaymentSuccess: async (o: string, tx: string) => {
    if (db.payments[o]?.status !== 'pending') return false;
    Object.assign(db.payments[o], { status: 'success', transaction_id: tx });
    return true;
  },
  markPaymentRefunded: async (o: string) => {
    if (db.payments[o]?.status !== 'success') return false;
    db.payments[o].status = 'refunded';
    return true;
  },
  listOpenPayments: async () => db.open,
  findDuplicatePaid: async () => db.duplicate,
  grantUnlock: async (input: any) => { db.grants.push(input); },
  createPayment: async (input: any) => { db.created.push(input); return 99; },
  getUserDataByUserId: async () => null,
  getUserDataByDevice: async () => null,
  saveUserData: async () => {},
  parseUserDataRow: () => null,
}));
vi.mock('../src/db/trainingPasses', () => ({
  listTrainingPasses: async () => [],
  insertTrainingPass: async (userId: number, p: any) => { db.passes.push({ userId, ...p }); return true; },
  hasScaleT2Findings: async () => false,
}));
vi.mock('../src/wechatPay', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/wechatPay')>()),
  loadConfig: () => ({ config: { appid: 'x', mchid: 'y', verifyMode: 'platform_cert', platformKeyId: '', platformPublicKey: '', apiV3Key: '' }, missing: [] }),
  queryOrderByOutTradeNo: async () => ({ tradeState: 'NOTPAY', transactionId: null, amountFen: null, appid: 'x', mchid: 'y' }),
  placeOrder: async () => ({ h5Url: 'https://wx.example/h5' }),
  closeOrder: async (_c: unknown, no: string) => { db.wxClosed.push(no); },
}));

let gateway: http.Server;
let trade: Record<string, unknown>;
const gatewayAsked: string[] = [];
let client: TestClient;

beforeAll(async () => {
  gateway = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const q = new URLSearchParams(body);
      gatewayAsked.push(`${q.get('method')} ${JSON.parse(q.get('biz_content')!).out_trade_no}`);
      const node = JSON.stringify(q.get('method') === 'alipay.trade.close' ? { code: '10000' } : { out_trade_no: JSON.parse(q.get('biz_content')!).out_trade_no, ...trade });
      const sign = crypto.createSign('RSA-SHA256').update(node, 'utf8').sign(ali.privateKey, 'base64');
      res.end(`{"${q.get('method')!.replace(/\./g, '_')}_response":${node},"sign":"${sign}"}`);
    });
  });
  await new Promise<void>(r => gateway.listen(0, '127.0.0.1', r));
  Object.assign(process.env, {
    TRAINING_PLAN: '1', TRAINING_PUSH_V3: '1', TRAINING_PLAN_PRICES_FEN: '1:2990,3:7990,6:13990',
    ALIPAY: '1', ALIPAY_APP_ID: APP_ID, ALIPAY_SELLER_ID: SELLER,
    ALIPAY_PRIVATE_KEY: der(app.privateKey, 'pkcs8'), ALIPAY_PUBLIC_KEY: der(ali.publicKey, 'spki'),
    ALIPAY_NOTIFY_URL: 'https://sxkscreen.com/api/pay/alipay/notify',
    ALIPAY_GATEWAY: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/gateway.do`,
  });
  client = await startTestApp(await loadApp());
}, 60_000);
afterAll(async () => {
  await client?.close();
  gateway?.close();
});

const NO = generateOutTradeNo();
const WX_NO = generateOutTradeNo();
beforeEach(() => {
  db.payments = {
    [NO]: { id: 31, user_id: 1, status: 'pending', scope: 'plan', dimension_id: null, months: 3, amount_fen: 7990, channel: 'alipay' },
    [WX_NO]: { id: 32, user_id: 1, status: 'pending', scope: 'plan', dimension_id: null, months: 3, amount_fen: 7990 },
  };
  Object.assign(db, { created: [], grants: [], passes: [], open: [], duplicate: null, wxClosed: [] });
  gatewayAsked.length = 0;
  trade = { code: '40004', sub_code: 'ACQ.TRADE_NOT_EXIST' };
});

const create = (body: Record<string, unknown>, ua = PC) =>
  client.postJson('/api/payment/create', { scope: 'plan', months: 3, ...body }, { ...bearer(1), 'user-agent': ua } as any);

const NOTIFY = { app_id: APP_ID, seller_id: SELLER, out_trade_no: NO, trade_no: '2026122222001', total_amount: '79.90', trade_status: 'TRADE_SUCCESS', charset: 'utf-8', body: '' };
async function notify(over: Record<string, string> = {}, key = ali.privateKey): Promise<string> {
  const n: Record<string, string> = { ...NOTIFY, ...over };
  const content = Object.keys(n).sort().map(k => `${k}=${n[k]}`).join('&');
  const sign = crypto.createSign('RSA-SHA256').update(content, 'utf8').sign(key, 'base64');
  const resp = await client.request('/api/pay/alipay/notify', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: new URLSearchParams({ ...n, sign, sign_type: 'RSA2' }).toString(),
  });
  return resp.text();
}

describe('下單', () => {
  it('電腦上選支付寶：回付款網址，金額照伺服器的價錢，回來帶單號；訂單記支付寶', async () => {
    const body = await (await create({ channel: 'alipay' })).json();
    expect(body).toMatchObject({ tradeType: 'alipay', amountFen: 7990 });
    const q = new URL(body.payUrl).searchParams;
    expect(q.get('method')).toBe('alipay.trade.page.pay');
    expect(JSON.parse(q.get('biz_content')!)).toMatchObject({ out_trade_no: body.outTradeNo, total_amount: '79.90' });
    expect(q.get('return_url')).toMatch(new RegExp(`/\\?pay_order=${body.outTradeNo}$`));
    expect(db.created[0]).toMatchObject({ channel: 'alipay', months: 3, amountFen: 7990 });
  });
  it('微信照舊：不帶付款方式那一欄', async () => {
    expect((await (await create({})).json()).h5Url).toBe('https://wx.example/h5');
    expect(db.created[0]).not.toHaveProperty('channel');
  });
  it('在微信裡選支付寶：不開單，說要用瀏覽器', async () => {
    const resp = await create({ channel: 'alipay' }, WX);
    expect(resp.status).toBe(409);
    expect((await resp.json()).code).toBe('BROWSER_ONLY');
    expect(db.created).toEqual([]);
  });
  it('有還沒付的微信單：先關掉再開支付寶的', async () => {
    db.open = [{ outTradeNo: WX_NO, channel: 'wechat' }];
    expect((await create({ channel: 'alipay' })).status).toBe(200);
    expect(db.wxClosed).toEqual([WX_NO]);
    expect(db.created).toHaveLength(1);
  });
  it('舊的支付寶單其實付了：直接結算，不再開單', async () => {
    db.open = [{ outTradeNo: NO, channel: 'alipay' }];
    trade = { code: '10000', trade_no: 'T1', total_amount: '79.90', trade_status: 'TRADE_SUCCESS' };
    expect(await (await create({})).json()).toEqual({ alreadyUnlocked: true });
    expect(db.created).toEqual([]);
    expect(db.passes).toHaveLength(1);
  });
  it('/api/unlocks 告訴前端可以選支付寶', async () => {
    expect((await (await client.get('/api/unlocks', bearer(1))).json()).alipay).toBe(true);
  });
});

describe('異步通知', () => {
  it('付了：回剛好 success，發一段使用權、記交易號；重送不多發', async () => {
    expect(await notify()).toBe('success');
    expect(await notify()).toBe('success');
    expect(db.passes).toHaveLength(1);
    expect(db.payments[NO]).toMatchObject({ status: 'success', transaction_id: '2026122222001' });
  });
  it.each([
    ['簽名不是支付寶的', {}, 'fail', true],
    ['金額不對', { total_amount: '0.01' }, 'success', false],
    ['收款方不是我們', { seller_id: '2088999999999999' }, 'success', false],
    ['別的應用', { app_id: '2021999999999999' }, 'success', false],
    ['還沒付', { trade_status: 'WAIT_BUYER_PAY' }, 'success', false],
    ['拿支付寶的付款結微信的單', { out_trade_no: WX_NO }, 'success', false],
    ['查無此單（要它重送）', { out_trade_no: 'SXKNOSUCHORDER' }, 'fail', false],
  ])('%s：不開通', async (_name, over, reply, forged) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await notify(over as any, forged ? app.privateKey : ali.privateKey)).toBe(reply);
    expect(db.passes).toEqual([]);
    expect(Object.values(db.payments).every(p => p.status === 'pending')).toBe(true);
    err.mockRestore();
  });
  it('全額退款：訂單標成已退款；部分退款不動', async () => {
    await notify();
    expect(await notify({ trade_status: 'TRADE_SUCCESS', refund_fee: '10.00' })).toBe('success');
    expect(db.payments[NO].status).toBe('success');
    expect(await notify({ trade_status: 'TRADE_CLOSED', refund_fee: '79.90' })).toBe('success');
    expect(db.payments[NO].status).toBe('refunded');
    expect(db.passes).toHaveLength(1);
  });
  it('同一樣東西付了兩次：照開通，記下來通知人退', async () => {
    db.duplicate = WX_NO;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await notify();
    await vi.waitFor(() => expect(err.mock.calls.some(c => String(c[0]).includes('possible duplicate payment'))).toBe(true));
    expect(db.passes).toHaveLength(1);
    err.mockRestore();
  });
});

describe('回來查單', () => {
  const status = async () => (await client.get(`/api/payment/status?outTradeNo=${NO}`, bearer(1))).json();
  it('還沒在支付寶確認過：仍是待付款，不是錯誤', async () => {
    expect(await status()).toMatchObject({ status: 'pending', tradeState: 'NOT_EXIST' });
  });
  it('付了：結算並開通', async () => {
    trade = { code: '10000', trade_no: 'T1', total_amount: '79.90', trade_status: 'TRADE_FINISHED' };
    expect(await status()).toMatchObject({ status: 'success', scope: 'plan' });
    expect(db.passes).toHaveLength(1);
  });
  it('金額對不上：不開通，請客服看', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    trade = { code: '10000', trade_no: 'T1', total_amount: '1.00', trade_status: 'TRADE_SUCCESS' };
    expect(await status()).toMatchObject({ status: 'pending', review: true });
    expect(db.passes).toEqual([]);
    err.mockRestore();
  });
});
