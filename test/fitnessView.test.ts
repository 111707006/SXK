import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FitnessPlansView, type FitnessPlansViewProps } from '../src/fitness/FitnessPlans';
import type { FitnessStatus } from '../src/fitness/client';
import { capturePayReturn, rememberPayReturn } from '../src/utils/payReturn';

/** 線上體適能的方案畫面與入口（`useFitnessEntry`）。 */
const STATUS: FitnessStatus = { active: false, endsOn: null, daysLeft: null, plans: [{ months: 1, priceFen: 9900 }, { months: 9, priceFen: 80050 }], payAvailable: true, alipay: false };
const render = (status: Partial<FitnessStatus>, over: Partial<FitnessPlansViewProps> = {}) =>
  renderToStaticMarkup(createElement(FitnessPlansView, {
    phase: 'ready', status: { ...STATUS, ...status }, message: null, method: 'wechat',
    onMethod: () => {}, onBuy: () => {}, onEnter: () => {}, onRetry: () => {}, onClose: () => {}, ...over,
  }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>.*?<\/button>/g)].map(m => m[0]).filter(b => !b.includes('aria-label="关闭"'));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('方案畫面', () => {
  it('沒買：每個方案的月數、價錢，按得下去', () => {
    const html = render({});
    expect(html).toContain('线上体适能训练');
    expect(html).toContain('¥99');
    expect(html).toContain('¥800.5');
    expect(buttons(html)).toHaveLength(2);
    for (const b of buttons(html)) { expect(b).toContain('开通'); expect(b).not.toContain('disabled=""'); }
    expect(html).not.toContain('进入训练');
  });
  it('沒設價格：「价格待定」，按不下去', () => {
    const html = render({ plans: [], payAvailable: false });
    expect(html).toContain('价格待定');
    expect(buttons(html)).toHaveLength(1);
    expect(buttons(html)[0]).toContain('disabled=""');
    expect(html).not.toContain('¥');
  });
  it('有價格但收款還沒開：看得到價錢，按不下去', () => {
    const list = buttons(render({ payAvailable: false }));
    for (const b of list) { expect(b).toContain('disabled=""'); expect(b).toContain('暂未开放'); }
  });
  it('已經開通：迄日＋進入，續費在下面；到期：說哪天到期', () => {
    const on = render({ active: true, endsOn: '2027-03-24', daysLeft: 90 });
    expect(on).toContain('已开通，有效期至 2027 年 3 月 24 日');
    expect(on).toContain('进入训练');
    expect(on).toContain('续费');
    expect(render({ active: true, endsOn: '2027-01-02', daysLeft: 3 })).toContain('续费的时间接在后面');
    const off = render({ endsOn: '2026-12-01' });
    expect(off).toContain('已于 2026 年 12 月 1 日 到期');
    expect(off).not.toContain('进入训练');
  });
  it('開了支付寶才有付款方式；處理中每一顆都按不下去', () => {
    expect(render({})).not.toContain('pay-method');
    expect(render({ alipay: true })).toContain('支付宝');
    const busy = render({ active: true, endsOn: '2027-01-02', daysLeft: 3 }, { phase: 'busy' });
    for (const b of buttons(busy)) expect(b).toContain('disabled=""');
  });
  it('是一個視窗，有名字、可以關；讀不到可以再試', () => {
    const html = render({}, { phase: 'failed', status: null, message: '网络连接异常，请稍后再试。' });
    expect(html).toMatch(/role="dialog" aria-modal="true" aria-labelledby="fitness-plans-title"/);
    expect(html).toContain('aria-label="关闭"');
    expect(html).toContain('再试一次');
  });
});

describe('入口', () => {
  const ask = async (mode: string, body: unknown, ok = true) => {
    vi.resetModules();
    vi.stubEnv('VITE_APP_MODE', mode);
    const fetchMock = vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body }));
    vi.stubGlobal('fetch', fetchMock);
    const client = await import('../src/fitness/client');
    await client.checkFitnessEnabled();
    return { client, fetchMock };
  };
  it('伺服器說開了才開；整個分頁問一次', async () => {
    const { client, fetchMock } = await ask('full', { enabled: true, plans: [] });
    expect(client.fitnessEnabled()).toBe(true);
    await client.checkFitnessEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('關著、問不到、專案 B：維持「即将开放」；問不到的下次再問，B 根本不問', async () => {
    expect((await ask('full', { enabled: false })).client.fitnessEnabled()).toBe(false);
    const failed = await ask('full', null, false);
    expect(failed.client.fitnessEnabled()).toBe(false);
    await failed.client.checkFitnessEnabled();
    expect(failed.fetchMock).toHaveBeenCalledTimes(2);
    expect((await ask('t1only', { enabled: true })).fetchMock).not.toHaveBeenCalled();
  });
  it('第一次畫出來一律是 soon（還沒問到之前不會閃一顆能按的）', async () => {
    const { useFitnessEntry } = await import('../src/fitness/entry');
    const Probe = () => createElement('i', null, useFitnessEntry().state);
    expect(renderToStaticMarkup(createElement(Probe))).toBe('<i>soon</i>');
  });
});

describe('去付款再回來', () => {
  let saved: Map<string, string>;
  beforeEach(() => { saved = new Map(); });
  const store = () => ({ getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); }, removeItem: (k: string) => { saved.delete(k); } }) as unknown as Storage;
  it('微信 H5 回來的網址沒有單號：靠出發前記的那一筆', () => {
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    rememberPayReturn('SXK20261225220000ABCDEFGH', store());
    expect(capturePayReturn({ search: '', pathname: '/', hash: '' } as Location, store())).toBe('SXK20261225220000ABCDEFGH');
  });
});
