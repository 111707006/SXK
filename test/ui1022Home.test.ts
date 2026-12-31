import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 首頁與登入入口改版（issue #84，`VITE_UI_1022`）：T1 在前、有底框、新標題與副標；沒有線下服務點；
 * 大圖「今天也陪孩子训练一下」、按鈕「居家训练」；頁首一顆「登录／注册」。
 */

/** `fitness`：体适能那一格（`src/fitness/entry.ts`）。預設測「待上线」那一種；`null`＝用程式現在的值。 */
async function renderHome(ui1022: '0' | '1', props: Record<string, unknown> = {}, fitness: 'soon' | null = 'soon') {
  vi.resetModules();
  if (fitness) vi.doMock('../src/fitness/entry', () => ({ useFitnessEntry: () => ({ state: fitness }) }));
  else vi.doUnmock('../src/fitness/entry');
  vi.stubEnv('VITE_UI_1022', ui1022);
  const { default: LedoHomePage } = await import('../src/home/LedoHomePage');
  return renderToStaticMarkup(createElement(LedoHomePage, { onOpen: () => {}, ...props }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('1022 開著', () => {
  // 客戶 2026-11-13：訓練寬卡（¥199、选方案）下架、首頁的 T2 卡拿掉，訓練卡移到 T2 的位置，不標價。
  it('T1 大卡在前、訓練在後，沒有 T2 卡、沒有價錢與「选方案」，標題與副標是新字', async () => {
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

  // 使用者 2026-12-27：T1 佔滿一排，下面訓練與体适能兩格；標題放大、兩顆按鈕。
  it('T1 佔滿一排，下面訓練、体适能並排、有底框；沒有線下服務點', async () => {
    const html = await renderHome('1');
    expect(html).not.toContain('home-card-offline');
    expect(html).not.toContain('线下服务点');
    expect(html).toMatch(/<button type="button" id="home-card-t1" class="[^"]*w-full[^"]*border-\[1\.5px\] border-ledo-line[^"]*">/);
    expect(html).toMatch(/<div class="grid grid-cols-2 gap-3"><button type="button" id="home-card-training"/);
    expect(html.match(/aspect-\[4\/3\]/g)).toHaveLength(2);
    // 插畫（使用者 2026-10-27），不是照片
    expect(html).toContain('/ledo/t1-a.jpg');
    expect(html).toContain('/ledo/training.jpg');
    expect(html).not.toContain('/ledo/t1-c.jpg');
    expect(html).not.toContain('/home/home-t1.jpg');
  });

  // 使用者 2026-12-30：首頁分三塊底色外框（輪播、評估、訓練）。
  it.each([false, true])('輪播、評估、訓練各一塊，底色不同，內容在自己那一塊裡（電腦版 %s）', async wide => {
    const scores = [{ tierId: 'T1', status: 'normal', completedAt: '2026-12-22T00:00:00Z', dimensionName: '认知' }];
    const html = await renderHome('1', { wide, scores, childName: '小安' });
    const blocks = html.split('<section id="home-block-').slice(1);
    expect(blocks.map(b => b.slice(0, b.indexOf('"')))).toEqual(['hero', 'assess', 'training']);
    expect(new Set(blocks.map(b => /class="(bg-ledo-[a-z-]+)/.exec(b)![1])).size).toBe(3);
    expect(blocks[0]).toContain('home-banner-video');
    expect(blocks[1]).toContain('id="home-overview"');
    expect(blocks[1]).toContain('id="home-card-t1"');
    expect(blocks[1]).not.toContain('home-card-training');
    expect(blocks[2]).toContain('id="home-card-training"');
    expect(blocks[2]).toContain('id="home-card-fitness"');
  });

  // 使用者 2026-12-30：微信 H5 審核期間首頁不出現「待上线」。審核通過、把 entry.ts 改回 soon 時這一條一起拿掉。
  // 使用者 2026-12-31：那一格是海報，不做成按鈕。
  it('審核期間：体适能那一格是一張海報，不寫「待上线」、不能按', async () => {
    const html = await renderHome('1', {}, null);
    expect(html).not.toContain('home-card-fitness');
    expect(html).toContain('<div id="home-fitness-poster"');
    const photo = html.slice(html.indexOf('<div id="home-fitness-poster"'));
    expect(photo).toContain('体适能');
    expect(html).not.toContain('待上线');
    expect(photo).toContain('/ledo/fitness.jpg');
    expect(photo).not.toContain('<button');
    expect(html.indexOf('id="home-fitness-poster"')).toBeGreaterThan(html.indexOf('id="home-card-training"'));
  });

  it('兩顆按鈕「开始评估」「开始训练」；体适能寫「待上线」、不是按鈕', async () => {
    const html = await renderHome('1');
    const at = (x: string) => html.indexOf(x);
    expect(at('开始评估')).toBeGreaterThan(at('id="home-card-t1"'));
    expect(at('开始评估')).toBeLessThan(at('id="home-card-training"'));
    expect(at('开始训练')).toBeGreaterThan(at('id="home-card-training"'));
    expect(at('id="home-card-fitness"')).toBeGreaterThan(at('开始训练'));
    expect(html).toMatch(/<div id="home-card-fitness"/);
    expect(html.slice(at('id="home-card-fitness"'))).toContain('待上线');
    expect(html.slice(at('id="home-card-fitness"'))).toContain('/ledo/fitness.jpg');
    expect(html.slice(at('id="home-card-fitness"'))).not.toContain('<button');
  });

  // 使用者 2026-12-28：做完的家長，按鈕跟評估面板一樣寫「重新评估」。
  it('已經做完評估：按鈕寫「重新评估」，不再寫「开始评估」', async () => {
    const scores = [{ dimensionId: 'motor', dimensionName: '动作发展', tierId: 'T1', score: 0, maxScore: 8, status: 'normal', completedAt: '2026-12-28T03:00:00.000Z', summary: '' }];
    const html = await renderHome('1', { scores });
    expect(html).toContain('重新评估</span>');
    expect(html).not.toContain('开始评估');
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
