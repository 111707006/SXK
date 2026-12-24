import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { loadMall, mallSnapshot, reportProducts, resetMallForTest } from '../src/mall/useMall';
import { resetReportLayoutForTest } from '../src/utils/reportLayout';
import { MallView, productOfState } from '../src/mall/MallPage';
import ProductDetail from '../src/mall/ProductDetail';
import { MALL_COPY } from '../src/mall/copy';
import type { PublicProduct } from '../src/mall/shape';
import { ProductRows } from '../src/components/training/ActivityProducts';
import { RelatedProducts } from '../src/components/ReportRealBlocks';
import { bandScores } from './helpers/t1Scores';

const stripComments = (src: string) =>
  src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

/** 家長端的商城商品（`MALL_V2`）：開關關著不多問、讀不到就整塊不出現、商城頁與詳情、T1 報告底下、App 的分流。 */

const item = (id: number, over: Partial<PublicProduct> = {}): PublicProduct => ({
  id, name: `商品${id}`, summary: '', details: '', specs: [], imageUrl: `/media/mall/${id}.jpg`, priceFen: 1990, originalPriceFen: null, link: null, dimensions: [], ...over,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 依網址回的假 fetch，記下問過哪些。 */
function fakeFetch(answers: Record<string, () => Response | Promise<Response>>) {
  const asked: string[] = [];
  const impl = (async (url: string) => {
    asked.push(String(url));
    const answer = answers[String(url)];
    if (!answer) throw new Error(`unexpected ${url}`);
    return answer();
  }) as unknown as typeof fetch;
  return { impl, asked };
}
const CONFIG = '/api/report-config';
const LIST = '/api/mall/products';

beforeEach(() => {
  resetMallForTest();
  resetReportLayoutForTest();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('讀商品', () => {
  it('開關關著（或專案 B）：只有原本那一個請求，不讀商品', async () => {
    const { impl, asked } = fakeFetch({ [CONFIG]: () => json({ noWeeklyPlan: true, bilingual: false }) });
    await loadMall(impl);
    await loadMall(impl);
    expect(asked).toEqual([CONFIG]);
    expect(mallSnapshot()).toEqual({ on: false, products: [], ready: true });
  });

  it('開著：讀一次，之後共用', async () => {
    const { impl, asked } = fakeFetch({ [CONFIG]: () => json({ mallV2: true }), [LIST]: () => json({ items: [item(1)] }) });
    await Promise.all([loadMall(impl), loadMall(impl)]);
    await loadMall(impl);
    expect(asked).toEqual([CONFIG, LIST]);
    expect(mallSnapshot()).toMatchObject({ on: true, ready: true, products: [{ id: 1 }] });
  });

  it('讀不到：當成沒有商品，原來那個商城也不出現；下次再試', async () => {
    let fail = true;
    const { impl, asked } = fakeFetch({ [CONFIG]: () => json({ mallV2: true }), [LIST]: () => (fail ? json({}, 500) : json({ items: [item(1)] })) });
    await loadMall(impl);
    expect(mallSnapshot()).toEqual({ on: true, products: [], ready: true });
    fail = false;
    await loadMall(impl);
    expect(mallSnapshot().products).toHaveLength(1);
    expect(asked.filter(u => u === LIST)).toHaveLength(2);
  });

  it('T1 報告用哪一份：關著＝照舊、開著＝這份、還沒問完＝先不畫', () => {
    expect(reportProducts({ on: false, products: [], ready: true })).toBeNull();
    expect(reportProducts({ on: true, products: [item(1)], ready: true })).toHaveLength(1);
    expect(reportProducts({ on: false, products: [], ready: false })).toEqual([]);
  });
});

describe('商城頁', () => {
  const noop = () => {};
  const view = (products: PublicProduct[], ready = true, selected?: PublicProduct) =>
    renderToStaticMarkup(createElement(MallView, { products, ready, selected, onOpen: noop, onBack: noop }));

  it('清單：名稱、價格、原價；手機單欄、電腦兩欄以上', () => {
    const html = view([item(1, { name: '加厚软垫', summary: '厚 2 厘米', originalPriceFen: 2990 }), item(2, { priceFen: null })]);
    for (const text of ['加厚软垫', '厚 2 厘米', '¥19.9', '<s', '¥29.9', '价格待定']) expect(html).toContain(text);
    expect(html).toMatch(/grid-cols-1[^"]*sm:grid-cols-2[^"]*lg:grid-cols-3/);
  });
  it('還在讀、沒有商品各說各的', () => {
    expect(view([], false)).toContain(MALL_COPY.loading);
    expect(view([])).toContain(MALL_COPY.empty);
  });
  it('選了一件：詳情與「返回商城」，不畫清單', () => {
    const html = view([item(1), item(2)], true, item(1));
    expect(html).toContain('data-testid="product-detail"');
    expect(html).toContain(MALL_COPY.back);
    expect(html).not.toContain('商品2');
  });
  it('歷史那一格記著哪一件；別人的 state 讀成清單', () => {
    expect(productOfState({ sxkView: 'mall', sxkMallProduct: 3 })).toBe(3);
    for (const s of [null, undefined, 'x', { sxkView: 'mall' }, { sxkMallProduct: '3' }]) expect(productOfState(s)).toBeNull();
  });
});

describe('商品詳情', () => {
  const detail = (p: PublicProduct) => renderToStaticMarkup(createElement(ProductDetail, { product: p }));

  it('外部連結另開、noopener；站內原地換頁；沒有連結不能按', () => {
    const outside = detail(item(1, { link: 'https://shop.example.com/1' }));
    expect(outside).toMatch(/<a href="https:\/\/shop\.example\.com\/1" target="_blank" rel="noopener noreferrer"/);
    expect(outside).toContain(MALL_COPY.buyOutside);
    expect(detail(item(1, { link: '/training' }))).not.toContain('target=');
    const none = detail(item(1));
    expect(none).toMatch(/<button[^>]*disabled=""[^>]*>暂未开放购买<\/button>/);
    expect(none).not.toContain('<a ');
  });
  it('說明照換行、規格一行一項、方面寫中文；沒填的那幾段不出現', () => {
    const full = detail(item(1, { details: '第一行\n第二行', specs: ['重 1 公斤'], dimensions: ['MOT'] }));
    expect(full).toContain('whitespace-pre-line');
    for (const text of ['重 1 公斤', '动作发展', MALL_COPY.details, MALL_COPY.specs]) expect(full).toContain(text);
    const bare = detail(item(1));
    for (const text of [MALL_COPY.details, MALL_COPY.specs, MALL_COPY.dimensions]) expect(bare).not.toContain(text);
  });
});

describe('居家訓練那一塊', () => {
  it('有商品才出現，標題、名稱、價格', () => {
    const html = renderToStaticMarkup(createElement(ProductRows, { products: [item(1, { name: '加厚软垫' })], onOpen: () => {} }));
    for (const text of ['可能还需要的装备', '加厚软垫', '¥19.9']) expect(html).toContain(text);
    expect(renderToStaticMarkup(createElement(ProductRows, { products: [], onOpen: () => {} }))).toBe('');
  });
});

describe('T1 報告「相关产品」', () => {
  /** 只有動作需要支持。 */
  const scores = bandScores(42, d => (d === 'gross_motor' ? 0 : 2));
  const related = (products?: PublicProduct[]) => renderToStaticMarkup(createElement(RelatedProducts, { scores, products }));

  it('給了商城商品就用這一份：照方面挑、九碼換成 T1 的方面；沒定價說「价格待定」', () => {
    const html = related([item(1, { name: '加厚软垫', dimensions: ['MOT'], priceFen: null }), item(2, { dimensions: ['SOC'] })]);
    expect(html).toContain('加厚软垫');
    expect(html).toContain('价格待定');
    expect(html).not.toContain('商品2');
    expect(html).not.toContain('页面上方');
  });
  it('沒有啟用中的商品：整塊不出現（原來的示範清單也不出現）', () => {
    expect(related([])).toBe('');
    expect(related()).not.toBe('');
  });
});

describe('接線', () => {
  const read = (rel: string) => stripComments(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
  const app = read('src/App.tsx');

  it('App：開著（或還沒問完）走新的商城頁，原來那個付款是假的到不了；假訂單與舊入口也收起來', () => {
    const v2 = app.indexOf("currentView === 'mall' && (mall.on || !mall.ready) ? (");
    const old = app.indexOf("currentView === 'mall' && PRODUCT.features.mall ? (");
    expect(v2).toBeGreaterThan(0);
    expect(old).toBeGreaterThan(v2);
    expect(app).toContain('...(PRODUCT.features.mall && !mall.on || mall.products.length > 0');
    expect(app.match(/!mall\.on && mallOrdersSection/g)).toHaveLength(2);
    expect(app).toContain('onGoToMall={PRODUCT.features.mall && !mall.on ? ');
  });

  it('四個畫報告的地方都接了；列印等商品問完', () => {
    for (const rel of ['src/components/AnalysisReport.tsx', 'src/components/ScanReportPage.tsx', 'src/admin/panels/ParentsPanel.tsx', 'src/admin/panels/ParentReportPrint.tsx']) {
      expect(read(rel), rel).toContain('mallProducts={reportProducts(mall)}');
    }
    expect(read('src/admin/panels/ParentReportPrint.tsx')).toContain('layout.ready && mall.ready');
  });

  it('新的商城不碰原來的假結帳', () => {
    for (const rel of ['src/mall/MallPage.tsx', 'src/mall/ProductDetail.tsx', 'src/mall/useMall.ts', 'src/components/training/ActivityProducts.tsx', 'src/components/training/ProductScreen.tsx']) {
      expect(read(rel), rel).not.toMatch(/WearablesMall|PRODUCTS_DATA|\/api\/payment/);
    }
  });

  it('訓練頁：「要准备」與打卡成功都有那一塊，詳情頁先讀好', () => {
    expect(read('src/components/training/DetailSheets.tsx')).toContain('<ActivityProducts id={id} />');
    expect(read('src/components/training/CheckinScreen.tsx')).toContain('<ActivityProducts id={id} />');
    expect(read('src/components/training/DetailScreen.tsx')).toContain('useActivityProducts(id);');
  });
});
