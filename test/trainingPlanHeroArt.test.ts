import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicHomeMedia } from '../src/homeMedia/shape';
import type { WeeklyPlanResponse } from '../src/components/training/trainingData';
import type { TrainingData } from '../src/components/training/useTrainingData';
import type { Activity } from '../src/t2/types';
import { t2FindingsFixture } from './helpers/t2Fixtures';

/**
 * 線上家庭訓練頁入口那張計劃大卡的圖（客戶 2026-12-21：「我想修改家庭训练计划的照片，但是这里没办法同时修改」）。
 * 首頁素材裡自己的一格 `card_plan`（公開端點的 `cards.plan`；與首頁「线上家庭个性化训练」卡的 `card_training` 分開，各換各的）：
 * 後台有啟用中的就畫那一張，沒有（沒設、`HOME_MEDIA` 關著、讀失敗＝`cards.plan` 是 null，或還沒讀到＝整份是 null）、或那張圖載不下來，都是內建插畫。
 * 圖真的載失敗那一刻（`onError`）要在瀏覽器裡看；這裡釘選圖的規則與第一次畫出來的樣子。
 */

const BUILT_IN = '/ledo/training.jpg';
const CUSTOM = '/media/home/card_plan-1766300000000-ab12cd34.jpg?v=1766300000000';
const HOME_CARD = '/media/home/card_training-1766200000000-0f0f0f0f.jpg?v=1766200000000';

const item = (slot: 'card_plan' | 'card_training', url: string) => ({ id: 9, slot, kind: 'image' as const, url, posterUrl: null, link: null, sortOrder: 0, active: true, createdAt: null });
/** `plan`：計劃大卡那一張；`homeCard`：首頁訓練卡那一張（另一格）。 */
const mediaWith = (plan: string | null, homeCard: string | null = null): PublicHomeMedia => ({
  splash: null,
  banners: [],
  cards: { t1: null, training: homeCard === null ? null : item('card_training', homeCard), plan: plan === null ? null : item('card_plan', plan), report: null, t2: null },
});

const activity = {
  id: 'A001', title: '我们来爬行', moduleNo: 1, targetMonth: 24, ageMonths: { lo: 12, hi: 36 }, ageLabel: '1–3 岁', people: '亲子',
  dimensions: ['MOT'], targets: [], avoidIf: [], durationMin: 0, equipment: [], need: '', trains: '练爬行', steps: [], easier: '', harder: '',
  tip: '', deeper: '', guide: null, videoUrl: null, posterUrl: null, videoSeconds: null, active: true,
} as unknown as Activity;

const plan = (activities: number): WeeklyPlanResponse => ({
  weekStart: '2026-09-21',
  weekEnd: '2026-09-27',
  createdAt: '2026-09-21T02:00:00.000Z',
  findingsId: 7,
  ageMonth: 18,
  ageKey: '12-36',
  reportAgeMonth: 18,
  activities: Array.from({ length: activities }, () => ({
    activity, dimension: 'MOT' as const, reason: { band: 'watch' as const, window: { lo: 12, hi: 30 }, matchedTags: [], belowWindow: false },
  })),
  preparing: [],
  alternates: {},
});

/** 兩種入口（1022 與舊 Ledo 版）都畫同一張大卡；素材由 `useHomeMedia` 給（這裡換成固定值，不打網路）。 */
async function renderEntry(ui1022: '0' | '1', media: PublicHomeMedia | null, activities = 1): Promise<string> {
  vi.resetModules();
  vi.stubEnv('VITE_UI_1022', ui1022);
  vi.doMock('../src/home/homeMediaClient', async importOriginal => ({
    ...(await importOriginal<typeof import('../src/home/homeMediaClient')>()),
    useHomeMedia: () => media,
  }));
  const { default: LedoEntry } = await import('../src/components/training/LedoEntry');
  const { TrainingProvider } = await import('../src/components/training/TrainingContext');
  const noop = () => {};
  const data: TrainingData = {
    status: 'ready', plan: plan(activities), checkins: [], today: '2026-09-23', practice: null, prefs: null, prefsStatus: 'idle',
    loadPrefs: noop, savePrefs: async () => {}, refresh: async () => {}, reloadCheckins: async () => {},
  };
  const value = {
    data,
    nav: { openPage: noop, openSheet: noop, replacePage: noop, back: noop, popTo: noop, returnToPage: noop },
    findings: t2FindingsFixture({ MOT: { band: 'watch' } }),
    childName: '小宝',
    onBookService: noop,
  };
  return renderToStaticMarkup(createElement(TrainingProvider, { value }, createElement(LedoEntry)));
}

/** 大卡那一格的 HTML（`#training-plan-art` 的開頭標籤到裡面那張圖）。 */
function artOf(html: string): string {
  const from = html.indexOf('id="training-plan-art"');
  expect(from).toBeGreaterThan(-1);
  return html.slice(from, html.indexOf('>', html.indexOf('<img', from)) + 1);
}

afterEach(() => {
  vi.doUnmock('../src/home/homeMediaClient');
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('選哪一張（planHeroArt）', () => {
  it('還沒讀到、沒設那一張：內建插畫；有啟用中的 card_plan：那一張', async () => {
    const { planHeroArt } = await import('../src/components/training/PlanHeroArt');
    expect(planHeroArt(null)).toBe(BUILT_IN);
    expect(planHeroArt(mediaWith(null))).toBe(BUILT_IN);
    expect(planHeroArt(mediaWith(CUSTOM))).toBe(CUSTOM);
  });

  it('那一張載失敗過：退回內建插畫；後台換了另一張就再試新的', async () => {
    const { planHeroArt } = await import('../src/components/training/PlanHeroArt');
    expect(planHeroArt(mediaWith(CUSTOM), CUSTOM)).toBe(BUILT_IN);
    expect(planHeroArt(mediaWith('/media/home/card_plan-2.jpg?v=2'), CUSTOM)).toBe('/media/home/card_plan-2.jpg?v=2');
  });

  it('只換了首頁訓練卡：計劃大卡跟著那一張（客戶 12/21）；計劃大卡自己有就用自己的；只換計劃大卡，首頁訓練卡照舊', async () => {
    const { planHeroArt } = await import('../src/components/training/PlanHeroArt');
    const { homeCardImage } = await import('../src/home/homeMediaClient');
    expect(planHeroArt(mediaWith(null, HOME_CARD))).toBe(HOME_CARD);
    expect(planHeroArt(mediaWith(null, HOME_CARD), HOME_CARD)).toBe(BUILT_IN);
    expect(homeCardImage(mediaWith(null, HOME_CARD), 'training', BUILT_IN)).toBe(HOME_CARD);
    expect(planHeroArt(mediaWith(CUSTOM, HOME_CARD))).toBe(CUSTOM);
    expect(homeCardImage(mediaWith(CUSTOM), 'training', BUILT_IN)).toBe(BUILT_IN);
  });
});

describe.each(['1', '0'] as const)('入口的大卡（VITE_UI_1022=%s）', ui1022 => {
  it('沒有素材：內建插畫，框是 16:9', async () => {
    for (const media of [null, mediaWith(null)]) {
      const art = artOf(await renderEntry(ui1022, media));
      expect(art).toContain(`src="${BUILT_IN}"`);
      expect(art).toContain('aspect-video');
    }
  });

  it('計劃大卡沒設、首頁訓練卡有：跟著首頁訓練卡那一張（客戶 12/21）', async () => {
    const art = artOf(await renderEntry(ui1022, mediaWith(null, HOME_CARD)));
    expect(art).toContain(`src="${HOME_CARD}"`);
    expect(art).toContain('aspect-video');
  });

  it('後台有啟用中的 card_plan：畫那一張，同一個框裁切置中、alt 留空；不畫內建的、也不是首頁訓練卡那一張', async () => {
    const html = await renderEntry(ui1022, mediaWith(CUSTOM, HOME_CARD));
    const art = artOf(html);
    expect(art).toContain(`src="${CUSTOM}"`);
    expect(art).toContain('aspect-video');
    expect(art).toContain('object-cover');
    expect(art).toContain('alt=""');
    expect(html).not.toContain(BUILT_IN);
    expect(html).not.toContain(HOME_CARD);
    // 換的只有圖：底下那一條照舊
    expect(html).toContain('查看小宝的活动计划');
    expect(html).toContain('点击查看');
  });

  it('這一週沒有活動：大卡整張不出（照舊）', async () => {
    expect(await renderEntry(ui1022, mediaWith(CUSTOM), 0)).not.toContain('training-plan-art');
  });
});

describe('結構', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  it('入口不再直接寫內建插畫：兩種入口都走 PlanHeroArt', () => {
    const entry = strip(readFileSync('src/components/training/LedoEntry.tsx', 'utf8'));
    expect(entry).not.toContain('LEDO_ART');
    expect(entry.split('<PlanHeroArt />').length - 1).toBe(2);
  });

  it('素材走首頁同一個讀取（整頁只問一次），這一檔自己不打網路；B 沒有首頁就不問', () => {
    const art = strip(readFileSync('src/components/training/PlanHeroArt.tsx', 'utf8'));
    expect(art).toContain('useHomeMedia()');
    expect(art).not.toContain('fetch(');
    const client = strip(readFileSync('src/home/homeMediaClient.ts', 'utf8'));
    expect(client.split("fetch('/api/home/media')").length - 1).toBe(1);
    expect(client).toContain('if (!asksHomeMedia()) return Promise.resolve(EMPTY_HOME_MEDIA);');
  });
});
