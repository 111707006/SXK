import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';
import { generateOutTradeNo } from '../src/utils/outTradeNo';
import { nextFitnessRange } from '../src/fitness/pass';
import { reconcilePendingOnce } from '../src/payments/reconcile';

/**
 * 線上體適能會員的付款（docs/specs/client-changes-2026-12-25-four-items.md 第 4 節）：下單 → 微信回調／查單／支付寶通知／舊單補結
 * → 發一段會員。微信回調用自己產的鑰匙真的簽一次、支付寶用假閘道；兩邊都不出這台機器。
 */
const wx = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const app = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ali = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const der = (k: crypto.KeyObject, type: 'pkcs8' | 'spki') => (k.export({ format: 'der', type } as any) as Buffer).toString('base64');
const V3KEY = 'k'.repeat(32);
const APP_ID = '2021000000000001';
const SELLER = '2088000000000001';

const db = vi.hoisted(() => ({
  payments: {} as Record<string, any>,
  created: [] as any[],
  unlocks: [] as any[],
  trainingPasses: [] as any[],
  fitness: [] as any[],
  snapshots: [] as any[],
  open: [] as any[],
  failGrant: false,
  wxOrder: { tradeState: 'SUCCESS', transactionId: 'wx-tx', amountFen: 26900, appid: 'x', mchid: 'y' } as any,
  wxPlaced: [] as any[],
  wxPublicKey: '',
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
  findDuplicatePaid: async () => null,
  grantUnlock: async (input: any) => { db.unlocks.push(input); },
  createPayment: async (input: any) => { db.created.push(input); return 99; },
  getUserDataByUserId: async () => null,
  getUserDataByDevice: async () => null,
  saveUserData: async () => {},
  parseUserDataRow: () => null,
}));
vi.mock('../src/db/fitness', () => ({
  listFitnessPasses: async (userId: number) => db.fitness.filter(p => p.userId === userId),
  listFitnessPassesByMember: async (memberId: string) => db.fitness.filter(p => p.memberId === memberId),
  grantFitnessPass: async (input: any) => {
    if (db.failGrant) throw new Error('db down');
    if (db.fitness.some(p => p.paymentId === input.paymentId)) return false;
    const mine = db.fitness.filter(p => p.userId === input.userId);
    db.fitness.push({ userId: input.userId, paymentId: input.paymentId, memberId: 'fm_' + 'a'.repeat(32), ...nextFitnessRange(mine, input.today, input.months) });
    return true;
  },
  createFitnessTicket: async () => {},
  redeemFitnessTicket: async () => null,
}));
vi.mock('../src/db/trainingPasses', () => ({
  listTrainingPasses: async () => [],
  insertTrainingPass: async (userId: number, p: any) => { db.trainingPasses.push({ userId, ...p }); return true; },
  hasScaleT2Findings: async () => false,
}));
vi.mock('../src/db/revenueSplit', () => ({
  loadSplitRates: async () => ({ default: { platformBp: null, companyBp: null }, company: new Map(), referrer: new Map() }),
  loadSplitAttribution: async () => ({ companyId: 3, referrerId: null }),
  saveSplitSnapshot: async (paymentId: number, snapshot: any) => { db.snapshots.push({ paymentId, snapshot }); },
}));
vi.mock('../src/wechatPay', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/wechatPay')>()),
  loadConfig: () => ({ config: { appid: 'x', mchid: 'y', verifyMode: 'public_key', platformKeyId: 'PUB_KEY_ID_1', platformPublicKey: db.wxPublicKey, apiV3Key: 'k'.repeat(32) }, missing: [] }),
  queryOrderByOutTradeNo: async () => db.wxOrder,
  placeOrder: async (...args: any[]) => { db.wxPlaced.push(args.find(a => a?.description)); return { h5Url: 'https://wx.example/h5' }; },
  closeOrder: async () => {},
}));

let gateway: http.Server;
let trade: Record<string, unknown>;
let client: TestClient;

beforeAll(async () => {
  db.wxPublicKey = wx.publicKey;
  gateway = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const q = new URLSearchParams(body);
      const node = JSON.stringify({ out_trade_no: JSON.parse(q.get('biz_content')!).out_trade_no, ...trade });
      const sign = crypto.createSign('RSA-SHA256').update(node, 'utf8').sign(ali.privateKey, 'base64');
      res.end(`{"${q.get('method')!.replace(/\./g, '_')}_response":${node},"sign":"${sign}"}`);
    });
  });
  await new Promise<void>(r => gateway.listen(0, '127.0.0.1', r));
  Object.assign(process.env, {
    // 免費期間開著：體適能照樣要買
    PAYWALL_FREE: '1',
    REVENUE_SPLIT: '1',
    TRAINING_PLAN: '1', TRAINING_PUSH_V3: '1', TRAINING_PLAN_PRICES_FEN: '1:2990,3:7990,6:13990',
    FITNESS_H5_URL: 'https://fit.example/app',
    FITNESS_PARTNER_SECRET: 's'.repeat(40),
    FITNESS_PRICES_FEN: '1:9900,3:26900',
    ALIPAY: '1', ALIPAY_APP_ID: APP_ID, ALIPAY_SELLER_ID: SELLER,
    ALIPAY_PRIVATE_KEY: der(app.privateKey, 'pkcs8'), ALIPAY_PUBLIC_KEY: der(ali.publicKey, 'spki'),
    ALIPAY_NOTIFY_URL: 'https://sxkscreen.com/api/pay/alipay/notify',
    ALIPAY_GATEWAY: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/gateway.do`,
  });
  client = await startTestApp(await loadApp());
}, 90_000);
afterAll(async () => {
  await client?.close();
  gateway?.close();
});

const NO = generateOutTradeNo();
const NO2 = generateOutTradeNo();
const ALI_NO = generateOutTradeNo();
const PLAN_NO = generateOutTradeNo();
beforeEach(() => {
  const order = (id: number, over = {}) => ({ id, user_id: 1, status: 'pending', scope: 'fitness', dimension_id: null, months: 3, amount_fen: 26900, ...over });
  db.payments = {
    [NO]: order(41),
    [NO2]: order(42),
    [ALI_NO]: order(43, { channel: 'alipay' }),
    [PLAN_NO]: order(44, { scope: 'plan', amount_fen: 26900 }),
  };
  Object.assign(db, { created: [], unlocks: [], trainingPasses: [], fitness: [], snapshots: [], open: [], wxPlaced: [], failGrant: false });
  db.wxOrder = { tradeState: 'SUCCESS', transactionId: 'wx-tx', amountFen: 26900, appid: 'x', mchid: 'y' };
  trade = { code: '40004', sub_code: 'ACQ.TRADE_NOT_EXIST' };
});

const create = (body: Record<string, unknown>, headers: Record<string, string> = bearer(1) as any) =>
  client.postJson('/api/payment/create', { scope: 'fitness', months: 3, ...body }, headers);
const status = (no: string) => client.get(`/api/payment/status?outTradeNo=${no}`, bearer(1));

/** 微信的回調：照官方格式加密 resource、簽 header。 */
async function wechatNotify(outTradeNo: string, total = 26900): Promise<number> {
  const nonce = 'n'.repeat(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(V3KEY), Buffer.from(nonce));
  cipher.setAAD(Buffer.from('transaction'));
  const plain = JSON.stringify({ out_trade_no: outTradeNo, trade_state: 'SUCCESS', transaction_id: 'wx-cb', appid: 'x', mchid: 'y', amount: { total } });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
  const body = JSON.stringify({ event_type: 'TRANSACTION.SUCCESS', resource: { ciphertext, nonce, associated_data: 'transaction' } });
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = crypto.createSign('RSA-SHA256').update(`${ts}\nabc\n${body}\n`).sign(wx.privateKey, 'base64');
  const resp = await client.request('/api/pay/wechat/notify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'wechatpay-timestamp': ts, 'wechatpay-nonce': 'abc', 'wechatpay-signature': signature, 'wechatpay-serial': 'PUB_KEY_ID_1' },
    body,
  });
  return resp.status;
}

async function alipayNotify(over: Record<string, string> = {}): Promise<string> {
  const n: Record<string, string> = { app_id: APP_ID, seller_id: SELLER, out_trade_no: ALI_NO, trade_no: '2026122222001', total_amount: '269.00', trade_status: 'TRADE_SUCCESS', charset: 'utf-8', body: '', ...over };
  const content = Object.keys(n).sort().map(k => `${k}=${n[k]}`).join('&');
  const sign = crypto.createSign('RSA-SHA256').update(content, 'utf8').sign(ali.privateKey, 'base64');
  const resp = await client.request('/api/pay/alipay/notify', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: new URLSearchParams({ ...n, sign, sign_type: 'RSA2' }).toString(),
  });
  return resp.text();
}

const spanDays = (p: any) => (Date.parse(p.endsOn) - Date.parse(p.startsOn)) / 86_400_000 + 1;

describe('下單', () => {
  it('金額照伺服器設定，前端送的不算；PAYWALL_FREE 開著照樣要付', async () => {
    const resp = await create({ amountFen: 1 });
    expect(resp.status).toBe(200);
    expect(await resp.json()).toMatchObject({ scope: 'fitness', months: 3, amountFen: 26900, h5Url: 'https://wx.example/h5' });
    expect(db.created[0]).toEqual(expect.objectContaining({ userId: 1, scope: 'fitness', months: 3, amountFen: 26900, dimensionId: null }));
    expect(db.created[0]).not.toHaveProperty('channel');
    expect(db.wxPlaced[0]).toMatchObject({ amountFen: 26900, description: '线上体适能训练 3 个月' });
  });

  it('清分快照照寫，用的是這一筆的付款編號', async () => {
    await create({});
    expect(db.snapshots).toHaveLength(1);
    expect(db.snapshots[0].paymentId).toBe(99);
    expect(db.snapshots[0].snapshot).not.toBeNull();
  });

  it('支付寶：回付款網址，訂單記支付寶', async () => {
    const resp = await create({ channel: 'alipay' }, { ...bearer(1), 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140' } as any);
    const body = await resp.json();
    expect(body).toMatchObject({ tradeType: 'alipay', scope: 'fitness', amountFen: 26900 });
    expect(JSON.parse(new URL(body.payUrl).searchParams.get('biz_content')!)).toMatchObject({ total_amount: '269.00' });
    expect(db.created[0]).toMatchObject({ channel: 'alipay', scope: 'fitness', months: 3 });
  });

  it.each([
    ['月數不是方案', { months: 2 }, 400],
    ['月數送字串', { months: '3' }, 400],
    ['沒帶月數', { months: undefined }, 400],
    ['沒有定價的月數', { months: 6 }, 409],
  ])('%s：不開單', async (_name, body, code) => {
    expect((await create(body)).status).toBe(code);
    expect(db.created).toEqual([]);
  });

  it('沒登入、帳號已經不在：401，不開單', async () => {
    expect((await create({}, {})).status).toBe(401);
    expect((await create({}, bearer(5) as any)).status).toBe(401);
    expect(db.created).toEqual([]);
  });
});

describe('結算', () => {
  it('微信回調重送三次：只發一段（3 個月＝90 天），不碰深度評估與居家訓練', async () => {
    for (let i = 0; i < 3; i += 1) expect(await wechatNotify(NO)).toBe(204);
    await vi.waitFor(() => expect(db.fitness).toHaveLength(1));
    await status(NO);
    expect(db.fitness).toHaveLength(1);
    expect(db.fitness[0].paymentId).toBe(41);
    expect(spanDays(db.fitness[0])).toBe(90);
    expect(db.unlocks).toEqual([]);
    expect(db.trainingPasses).toEqual([]);
  });

  it('家長回到頁面查單：結算並回 scope', async () => {
    const body = await (await status(NO)).json();
    expect(body).toMatchObject({ status: 'success', scope: 'fitness' });
    expect(db.fitness).toHaveLength(1);
  });

  it('支付寶通知重送：只發一段；全額退款只改訂單狀態，會員由人處理（同居家訓練）', async () => {
    expect(await alipayNotify()).toBe('success');
    expect(await alipayNotify()).toBe('success');
    expect(db.fitness).toHaveLength(1);
    expect(await alipayNotify({ trade_status: 'TRADE_CLOSED', refund_fee: '269.00' })).toBe('success');
    expect(db.payments[ALI_NO].status).toBe('refunded');
    expect(db.fitness).toHaveLength(1);
  });

  it('漏了回調的舊單：再下單時查到其實付了，補發會員、不開新單', async () => {
    db.open = [{ outTradeNo: NO, channel: 'wechat' }];
    expect(await (await create({})).json()).toEqual({ alreadyUnlocked: true });
    expect(db.fitness).toHaveLength(1);
    expect(db.created).toEqual([]);
  });

  it('對帳補結的那一輪不分買的是什麼：付了的交給 settle', async () => {
    const settled: string[] = [];
    await reconcilePendingOnce({
      listPending: async () => [{ outTradeNo: NO }],
      query: async () => db.wxOrder,
      settle: async no => { settled.push(no); await status(no); return 'granted'; },
      log: () => {},
    });
    expect(settled).toEqual([NO]);
    expect(db.fitness).toHaveLength(1);
  });

  it('金額不符：回調與查單都不發、訂單留在 pending', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.wxOrder = { ...db.wxOrder, amountFen: 1 };
    expect(await wechatNotify(NO, 1)).toBe(204);
    expect(await (await status(NO)).json()).toMatchObject({ status: 'pending', review: true });
    // 支付寶那邊回 success 只是叫它別再重送；訂單不動、通知人處理
    await alipayNotify({ total_amount: '0.01' });
    expect(db.payments[ALI_NO].status).toBe('pending');
    expect(db.fitness).toEqual([]);
    expect(db.payments[NO].status).toBe('pending');
    err.mockRestore();
  });

  it('續買接在迄日後面，不重疊、不中斷', async () => {
    await status(NO);
    await status(NO2);
    const [a, b] = db.fitness;
    expect((Date.parse(b.startsOn) - Date.parse(a.endsOn)) / 86_400_000).toBe(1);
    expect(spanDays(b)).toBe(90);
  });

  it('付了但會員發不出去：不吞錯，記一行 ALERT 讓人補', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.failGrant = true;
    await status(NO);
    expect(err.mock.calls.some(c => String(c[0]).includes('ALERT') && String(c[0]).includes(NO))).toBe(true);
    err.mockRestore();
  });
});

describe('既有的 scope 不變', () => {
  it('plan 還是發居家訓練使用權，不發體適能', async () => {
    await status(PLAN_NO);
    expect(db.trainingPasses).toHaveLength(1);
    expect(db.trainingPasses[0]).toMatchObject({ months: 3, uniqueKey: 'payment:44' });
    expect(db.fitness).toEqual([]);
  });

  it('認不得的 scope 照舊 400', async () => {
    expect((await create({ scope: 'gym' })).status).toBe(400);
  });
});
