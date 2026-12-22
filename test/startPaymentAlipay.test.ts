import { afterEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ body: null as any, reply: {} as any, status: 200 }));
vi.mock('../src/utils/api', () => ({
  authFetch: async (_url: string, init: any) => {
    sent.body = JSON.parse(init.body);
    return new Response(JSON.stringify(sent.reply), { status: sent.status, headers: { 'content-type': 'application/json' } });
  },
}));
import { startPayment } from '../src/utils/wechatPayClient';

afterEach(() => vi.unstubAllGlobals());
const setup = (ua: string) => {
  const loc = { href: '', origin: 'https://sxkscreen.com', pathname: '/' };
  vi.stubGlobal('location', loc);
  vi.stubGlobal('navigator', { userAgent: ua });
  return loc;
};

describe('startPayment：付款方式', () => {
  it('選支付寶：帶 channel、記下單號再跳去付款網址', async () => {
    const loc = setup('Safari');
    Object.assign(sent, { status: 200, reply: { tradeType: 'alipay', payUrl: 'https://openapi.alipay.com/gateway.do?x=1', outTradeNo: 'SXK1' } });
    const left: string[] = [];
    expect(await startPayment({ scope: 't2' }, no => left.push(no), 'alipay')).toEqual({ kind: 'redirecting' });
    expect(sent.body).toEqual({ scope: 't2', channel: 'alipay' });
    expect(left).toEqual(['SXK1']);
    expect(loc.href).toBe('https://openapi.alipay.com/gateway.do?x=1');
  });
  it('不選就是微信，送出的內容跟以前一樣', async () => {
    const loc = setup('Safari');
    sent.reply = { wechatReady: true, h5Url: 'https://wx.example/h5?a=1', outTradeNo: 'SXK1' };
    await startPayment({ scope: 't2' });
    expect(sent.body).toEqual({ scope: 't2' });
    expect(loc.href).toContain('https://wx.example/h5?a=1&redirect_url=');
  });
  it('支付寶開單失敗：不叫人去用微信打開', async () => {
    setup('Safari');
    Object.assign(sent, { status: 500, reply: { error: '创建订单失败，请稍后重试。' } });
    await expect(startPayment({ scope: 't2' }, undefined, 'alipay')).rejects.toThrow(/^创建订单失败，请稍后重试。$/);
  });
});
