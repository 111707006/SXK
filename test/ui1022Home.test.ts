import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 首頁與登入入口改版（issue #84，`VITE_UI_1022`）：T1 大卡在前、下面三格（客戶 2026-12-24）、新標題與副標；沒有線下服務點；
 * 大圖「今天也陪孩子训练一下」、按鈕「居家训练」；頁首一顆「登录／注册」。
 */

async function renderHome(ui1022: '0' | '1') {
  vi.resetModules();
  vi.stubEnv('VITE_UI_1022', ui1022);
  const { default: LedoHomePage } = await import('../src/home/LedoHomePage');
  return renderToStaticMarkup(createElement(LedoHomePage, { onOpen: () => {} }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('1022 開著', () => {
  // 客戶 2026-11-13：訓練寬卡（¥199、选方案）下架、首頁的 T2 卡拿掉，訓練卡移到 T2 的位置，不標價。
  it('T1 在前、訓練在後，沒有 T2 卡、沒有價錢與「选方案」，標題與副標是新字', async () => {
    const html = await renderHome('1');
    const t1 = html.indexOf('id="home-card-t1"');
    const training = html.indexOf('id="home-card-training"');
    expect(t1).toBeGreaterThan(-1);
    expect(training).toBeGreaterThan(t1);
    expect(html).not.toContain('id="home-card-t2"');
    expect(html).not.toContain('深度评估');
    expect(html).toContain('儿少综合发展评估');
    expect(html).toContain('读懂成长信号，定制适合孩子的成长支持方案');
    expect(html).toContain('线上家庭个性化训练');
    expect(html).toContain('跟着练！科学助力孩子能力提升');
    expect(html).not.toContain('id="home-training-price"');
    expect(html).not.toContain('¥');
    expect(html).not.toContain('选方案');
  });

  it('T2 報告那張訓練寬卡的價錢照伺服器的實收價；原價比較高才畫刪除線', async () => {
    vi.stubEnv('VITE_UI_1022', '1');
    const { TrainingCardPrice } = await import('../src/home/TrainingPromoCard');
    const sale = renderToStaticMarkup(createElement(TrainingCardPrice, { priceFen: 1990 }));
    expect(sale).toContain('¥19.9');
    expect(sale).toMatch(/line-through[^"]*">原价 ¥199</);
    const full = renderToStaticMarkup(createElement(TrainingCardPrice, { priceFen: 19900 }));
    expect(full).toContain('¥199');
    expect(full).not.toContain('原价');
    expect(renderToStaticMarkup(createElement(TrainingCardPrice, { priceFen: null }))).toBe('');
  });

  it('沒有線下服務點；第一排 T1 大卡佔滿一排、第二排三格，插畫一頁不重複', async () => {
    const html = await renderHome('1');
    expect(html).not.toContain('home-card-offline');
    expect(html).not.toContain('线下服务点');
    expect(html).toMatch(/<button type="button" id="home-card-t1" class="w-full [^"]*border-\[1\.5px\] border-ledo-line[^"]*">/);
    const order = ['home-card-t1', 'home-more-cards', 'home-card-psych', 'home-card-training', 'home-card-fitness'].map(id => html.indexOf(`id="${id}"`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    const arts = [...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
    expect(arts).toHaveLength(4);
    expect(new Set(arts).size).toBe(4);
    // 插畫（使用者 2026-10-27），不是照片
    expect(html).toContain('/ledo/t1-a.jpg');
    expect(html).toContain('/ledo/training.jpg');
    expect(html).not.toContain('/ledo/t1-c.jpg');
    expect(html).not.toContain('/home/home-t1.jpg');
  });

  it('心理情绪：兩個真的連結、開新分頁、不帶參數，並說明要另外登录', async () => {
    const html = await renderHome('1');
    for (const [label, url] of [['注意力与执行功能', 'https://adhd.arscreen.cn/'], ['情绪行为', 'https://psy.arscreen.cn/']]) {
      const a = html.match(new RegExp(`<a [^>]*href="${url}"[^>]*>${label}`))?.[0];
      expect(a, label).toBeTruthy();
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
    }
    expect(html).toContain('在新页面打开，需要另外登录');
  });

  it('体适能：沒有網址是說明卡「即将开放」（不是按鈕也不是連結）；有網址就是連結', async () => {
    const html = await renderHome('1');
    expect(html).toMatch(/<div id="home-card-fitness"/);
    expect(html.slice(html.indexOf('id="home-card-fitness"'))).toContain('即将开放');
    const { FitnessCard } = await import('../src/home/LedoHomePage');
    const on = renderToStaticMarkup(createElement(FitnessCard, { desk: true, url: 'https://example.com/' }));
    expect(on).toMatch(/^<a id="home-card-fitness" href="https:\/\/example\.com\/" target="_blank" rel="noopener noreferrer"/);
    expect(on).not.toContain('即将开放');
  });

  it('大圖標題與按鈕', async () => {
    const html = await renderHome('1');
    expect(html).toContain('今天也陪孩子训练一下');
    expect(html).toContain('居家训练');
    expect(html).not.toContain('去线上干预');
  });
});

describe('關著照舊', () => {
  it('三張卡、線下服務點在、舊標題', async () => {
    const html = await renderHome('0');
    expect(html).toContain('home-card-offline');
    expect(html).toContain('今天也陪孩子玩一下');
    expect(html.indexOf('id="home-card-training"')).toBeLessThan(html.indexOf('id="home-card-t1"'));
    expect(html).not.toContain('home-card-psych');
    expect(html).not.toContain('home-card-fitness');
  });
});

describe('頁首登入', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  it('1022 一顆「登录／注册」，關著照舊兩顆', () => {
    // 已經在登入頁上就不畫（2026-11-10 清單第 21 條）
    expect(app).toMatch(/PRODUCT\.features\.ui1022 \? \(homeLoginOpen \? null : \(\s*<button[^>]*\s*type="button"\s*id="header-login-btn"[\s\S]*?\{WORDING_1022\.home\.login\}/);
    expect(app).toContain('id="header-register-btn"');
  });

  it('從頁首登入完回首頁（沒有待去的卡片）', async () => {
    const { viewAfterLogin } = await import('../src/home/homeNav');
    expect(viewAfterLogin(null, true)).toBe('home');
    expect(viewAfterLogin('training', true)).toBe('training');
  });
});
