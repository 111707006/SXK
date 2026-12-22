import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sdk from './fixtures/alipaySdkSamples.json';
import {
  alipayProductFor, alipayTime, buildPayUrl, closeTrade, fenToYuan, loadAlipayConfig, parsePublicKey, queryTrade,
  rawJsonNode, signContent, verifyNotify, yuanToFen, type AlipayConfig,
} from '../src/alipay';

/** 支付寶的簽名、付款網址、驗通知、查單。`alipaySdkSamples.json` 由官方套件 alipay-sdk 4 產生（拋棄式金鑰，只留公鑰）。 */
const app = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ali = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const der = (k: crypto.KeyObject, type: 'pkcs8' | 'pkcs1' | 'spki') => (k.export({ format: 'der', type } as any) as Buffer).toString('base64');
const ENV = {
  ALIPAY_APP_ID: '2021000000000001',
  ALIPAY_SELLER_ID: '2088000000000001',
  ALIPAY_PRIVATE_KEY: der(app.privateKey, 'pkcs8'),
  ALIPAY_PUBLIC_KEY: der(ali.publicKey, 'spki'),
  ALIPAY_NOTIFY_URL: 'https://sxkscreen.com/api/pay/alipay/notify',
} as NodeJS.ProcessEnv;
const config = loadAlipayConfig(ENV).config!;

describe('設定', () => {
  it('齊了就有；pkcs1、PEM 格式的私鑰都收', () => {
    expect(loadAlipayConfig(ENV).missing).toEqual([]);
    for (const key of [der(app.privateKey, 'pkcs1'), app.privateKey.export({ format: 'pem', type: 'pkcs8' }) as string]) {
      expect(loadAlipayConfig({ ...ENV, ALIPAY_PRIVATE_KEY: key }).config).not.toBeNull();
    }
  });
  it('什麼都沒設：列出缺哪幾項', () => {
    const { config: none, missing } = loadAlipayConfig({});
    expect(none).toBeNull();
    expect(missing).toHaveLength(5);
  });
  it('把應用公鑰當成支付寶公鑰：擋下（不然錢收了、通知全驗不過）', () => {
    const { config: bad, missing } = loadAlipayConfig({ ...ENV, ALIPAY_PUBLIC_KEY: der(app.publicKey, 'spki') });
    expect(bad).toBeNull();
    expect(missing.join()).toContain('填成了應用公鑰');
  });
  it('通知網址不是 https、網關不是官方的：擋下', () => {
    expect(loadAlipayConfig({ ...ENV, ALIPAY_NOTIFY_URL: 'http://a.test/x' }).config).toBeNull();
    expect(loadAlipayConfig({ ...ENV, ALIPAY_GATEWAY: 'https://evil.test/gateway.do' }).config).toBeNull();
  });
});

describe('金額與時間', () => {
  it('分與元互換是整數運算', () => {
    expect([1, 10, 1990, 39900].map(fenToYuan)).toEqual(['0.01', '0.10', '19.90', '399.00']);
    for (const fen of [1, 29, 57, 1990, 2990, 114990]) expect(yuanToFen(fenToYuan(fen))).toBe(fen);
    expect(yuanToFen('19.9')).toBe(1990);
    for (const bad of ['', '1.234', '-1', '1e3', ' 1', 19.9, null, undefined]) expect(yuanToFen(bad)).toBeNull();
    for (const bad of [0, -1, 1.5]) expect(() => fenToYuan(bad)).toThrow();
  });
  it('時間是北京時間', () => {
    expect(alipayTime(new Date('2026-12-22T16:30:05Z'))).toBe('2026-12-23 00:30:05');
  });
});

describe('簽名', () => {
  it('與官方套件簽的內容一致：它的簽名對得上我們組的待簽字串', () => {
    const { sign, ...params } = sdk.payParams as Record<string, string>;
    const key = parsePublicKey(sdk.publicKey)!;
    expect(crypto.createVerify('RSA-SHA256').update(signContent(params), 'utf8').verify(key, sign, 'base64')).toBe(true);
  });

  it('付款網址：手機與電腦各自的接口、金額是元、15 分鐘內有效、簽名驗得過', () => {
    const now = new Date('2026-12-22T14:00:00Z');
    const order = { outTradeNo: 'SXK20261222220000ABCDEFGH', amountFen: 1990, subject: '森心康 深度评估解锁', returnUrl: 'https://sxkscreen.com/?pay_order=x', quitUrl: 'https://sxkscreen.com/' };
    for (const [product, method, code] of [['wap', 'alipay.trade.wap.pay', 'QUICK_WAP_WAY'], ['page', 'alipay.trade.page.pay', 'FAST_INSTANT_TRADE_PAY']] as const) {
      const url = new URL(buildPayUrl(config, { ...order, product }, now));
      expect(url.origin).toBe('https://openapi.alipay.com');
      const { sign, ...params } = Object.fromEntries(url.searchParams);
      expect(params).toMatchObject({ method, app_id: ENV.ALIPAY_APP_ID, sign_type: 'RSA2', notify_url: ENV.ALIPAY_NOTIFY_URL, return_url: order.returnUrl });
      expect(JSON.parse(params.biz_content)).toMatchObject({ out_trade_no: order.outTradeNo, total_amount: '19.90', product_code: code, time_expire: '2026-12-22 22:15:00' });
      expect(crypto.createVerify('RSA-SHA256').update(signContent(params), 'utf8').verify(app.publicKey, sign, 'base64')).toBe(true);
    }
  });

  it('依瀏覽器挑產品', () => {
    expect(alipayProductFor('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari')).toBe('wap');
    expect(alipayProductFor('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140')).toBe('page');
  });
});

describe('異步通知', () => {
  const samples = { alipayPublicKey: parsePublicKey(sdk.publicKey)! };
  it('官方套件認的收（含空值參數）；改一個字、換鑰匙、少簽名、參數重複的都不收', () => {
    expect(verifyNotify(samples, sdk.notify)).toBe(true);
    expect(verifyNotify(samples, { ...sdk.notify, total_amount: '0.01' })).toBe(false);
    expect(verifyNotify(samples, { ...sdk.notify, extra: 'x' })).toBe(false);
    expect(verifyNotify(samples, { ...sdk.notify, trade_status: ['TRADE_SUCCESS', 'x'] })).toBe(false);
    expect(verifyNotify(samples, { ...sdk.notify, sign: '' })).toBe(false);
    expect(verifyNotify(samples, { ...sdk.notify, sign_type: 'RSA' })).toBe(false);
    expect(verifyNotify(config, sdk.notify)).toBe(false);
  });
});

describe('查單與關單（假閘道）', () => {
  let server: http.Server;
  let conf: AlipayConfig;
  let reply: { node: Record<string, unknown>; key?: crypto.KeyObject; raw?: string };
  let asked: URLSearchParams;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        asked = new URLSearchParams(body);
        const name = `${asked.get('method')!.replace(/\./g, '_')}_response`;
        const text = JSON.stringify(reply.node);
        const sign = crypto.createSign('RSA-SHA256').update(text, 'utf8').sign(reply.key ?? ali.privateKey, 'base64');
        res.end(reply.raw ?? `{"${name}":${text},"sign":"${sign}"}`);
      });
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    conf = { ...config, gateway: `http://127.0.0.1:${(server.address() as AddressInfo).port}/gateway.do` };
  });
  afterAll(() => { server.close(); });

  it('付了：回交易號與金額（分）；請求自己的簽名驗得過', async () => {
    reply = { node: { code: '10000', msg: 'Success', out_trade_no: 'SXK000001', trade_no: '20261222', total_amount: '19.90', trade_status: 'TRADE_SUCCESS', note: '含 } 與 "引號" 的字' } };
    expect(await queryTrade(conf, 'SXK000001')).toEqual({ state: 'TRADE_SUCCESS', tradeNo: '20261222', amountFen: 1990 });
    const { sign, ...params } = Object.fromEntries(asked);
    expect(crypto.createVerify('RSA-SHA256').update(signContent(params), 'utf8').verify(app.publicKey, sign, 'base64')).toBe(true);
  });
  it('還沒確認過的單：NOT_EXIST，不丟錯', async () => {
    reply = { node: { code: '40004', msg: 'Business Failed', sub_code: 'ACQ.TRADE_NOT_EXIST', sub_msg: '交易不存在' } };
    expect((await queryTrade(conf, 'SXK000001')).state).toBe('NOT_EXIST');
    await expect(closeTrade(conf, 'SXK000001')).resolves.toBeUndefined();
  });
  it('回應簽名不對、回的是別張單、系統錯誤：都丟錯，不當成付了', async () => {
    const paid = { code: '10000', out_trade_no: 'SXK000001', total_amount: '19.90', trade_status: 'TRADE_SUCCESS' };
    reply = { node: paid, key: app.privateKey };
    await expect(queryTrade(conf, 'SXK000001')).rejects.toThrow('signature invalid');
    reply = { node: { ...paid, out_trade_no: 'SXK000002' } };
    await expect(queryTrade(conf, 'SXK000001')).rejects.toThrow('another order');
    reply = { node: { code: '20000', sub_code: 'aop.unknow-error' } };
    await expect(queryTrade(conf, 'SXK000001')).rejects.toThrow('20000');
    reply = { node: {}, raw: '{"error_response":{"code":"40002","sub_code":"isv.invalid-app-id"}}' };
    await expect(queryTrade(conf, 'SXK000001')).rejects.toThrow('isv.invalid-app-id');
  });
  it('切原文：字串裡的大括號與跳脫不會切錯', () => {
    expect(rawJsonNode('{"sign":"x","a_response":{"s":"}\\"{","n":{"m":1}}}', 'a_response')).toBe('{"s":"}\\"{","n":{"m":1}}');
    expect(rawJsonNode('{}', 'a_response')).toBeNull();
  });
});
