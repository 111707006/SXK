import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { draftOf, previewActivities, readDraft, reorder, searchActivities, type ProductDraft } from '../src/admin/mallProductDraft';
import ProductDialog, { ActivityPreview, ClaimNotice } from '../src/admin/panels/ProductDialog';
import { ProductList, placementText } from '../src/admin/panels/MallProductsPanel';
import { starterProducts } from '../src/mall/starter';
import { productsForActivity, type MallProduct } from '../src/mall/shape';
import { NO_ACTIVITY_CONTENT } from '../src/t2/activitySeed';
import type { Activity } from '../src/t2/types';

/** 後台「商城商品」：還差什麼說得出來、預覽與家長端一致、療效說法點名、清單空的時候有帶入那一顆。 */

const product = (id: number, over: Partial<MallProduct> = {}): MallProduct => ({
  id, name: `商品${id}`, summary: '', details: '', specs: [], imageUrl: `/media/mall/${id}.jpg`, priceFen: null, originalPriceFen: null, link: null,
  activityIds: [], dimensions: [], keywords: [], sortOrder: id, active: true, ...over,
});
const act = (id: string, over: Partial<Activity> = {}): Activity => ({
  id, title: `活动${id}`, moduleNo: 1, targetMonth: null, ageMonths: { min: 6, max: 36 }, dimensions: [], targets: [], avoidIf: [], durationMin: 0,
  equipment: [], steps: [], videoUrl: null, active: true, ...NO_ACTIVITY_CONTENT, ...over,
});
const draft = (over: Partial<ProductDraft> = {}): ProductDraft => ({ ...draftOf(null), name: '软垫', ...over });
const noop = () => {};

describe('草稿', () => {
  it('缺名稱、圖片說出來；錢與連結不對說是哪裡', () => {
    expect(readDraft(draftOf(null), false)).toEqual({ ok: false, missing: true, text: '还差：填名称、上传图片' });
    expect(readDraft(draft(), false)).toMatchObject({ text: '还差：上传图片' });
    expect(readDraft(draft({ price: '19.999' }), true)).toMatchObject({ ok: false, missing: false, text: expect.stringMatching(/^价格要大于 0/) });
    expect(readDraft(draft({ price: '20', originalPrice: '10' }), true)).toMatchObject({ ok: false, text: expect.stringContaining('原价要比价格高') });
    expect(readDraft(draft({ link: 'http://a.com' }), true)).toMatchObject({ ok: false });
  });

  it('打的字 → 送出去的內容 → 再打開是同一份', () => {
    const d = draft({ summary: '厚 2 厘米', details: '第一行\n第二行', specs: '重 1 公斤\n\n长 60 厘米', price: '19.9', originalPrice: '29.90', link: 'https://a.com', activityIds: ['A001'], dimensions: ['MOT'], keywords: '软垫，平衡木' });
    const read = readDraft(d, true);
    if (!read.ok) throw new Error(read.text);
    expect(read.body).toEqual({
      name: '软垫', summary: '厚 2 厘米', details: '第一行\n第二行', specs: ['重 1 公斤', '长 60 厘米'], priceFen: 1990, originalPriceFen: 2990, link: 'https://a.com',
      activityIds: ['A001'], dimensions: ['MOT'], keywords: ['软垫', '平衡木'],
    });
    const again = readDraft(draftOf(product(1, read.body)), true);
    expect(again).toEqual(read);
  });
});

describe('会出现在哪几支活动', () => {
  const activities = [
    act('A001', { need: '软垫' }), act('A002', { dimensions: ['MOT'] }), act('A003', { dimensions: ['MOT'], active: false }), act('A004'), act('A005', { dimensions: ['COG'] }),
  ];
  it('啟用中的活動、說得出為什麼；與家長端的配對一致', () => {
    const preview = previewActivities({ activityIds: ['A004'], dimensions: ['MOT'], keywords: '软垫' }, null, [], activities);
    expect(preview.shown.map(a => [a.id, a.reason])).toEqual([['A001', 'keyword'], ['A002', 'dimension'], ['A004', 'activity']]);
    const saved = product(9, { activityIds: ['A004'], dimensions: ['MOT'], keywords: ['软垫'] });
    expect(activities.filter(a => a.active && productsForActivity([saved], a).length > 0).map(a => a.id)).toEqual(preview.shown.map(a => a.id));
  });
  it('那支活動已經有三件排在前面：不算出現，另外說有幾支', () => {
    const others = [1, 2, 3].map(i => product(i, { dimensions: ['MOT'] }));
    const rules = { activityIds: [], dimensions: ['MOT' as const], keywords: '' };
    expect(previewActivities(rules, null, others, activities)).toEqual({ shown: [], crowdedOut: 1 });
    // 停用的不佔位；自己原本那一筆不跟自己搶
    expect(previewActivities(rules, null, others.map(o => ({ ...o, active: false })), activities).shown).toHaveLength(1);
    expect(previewActivities(rules, others[0], others, activities).shown.map(a => a.id)).toEqual(['A002']);
  });
  it('很多支時先收起來', () => {
    const shown = Array.from({ length: 10 }, (_, i) => ({ id: `A${100 + i}`, title: `活动${i}`, reason: 'dimension' as const }));
    const html = renderToStaticMarkup(createElement(ActivityPreview, { preview: { shown, crowdedOut: 2 } }));
    expect(html).toContain('启用后会出现在 10 支活动里');
    expect(html.match(/<li/g)).toHaveLength(6);
    expect(html).toContain('看全部 10 支');
    expect(html).toContain('另外有 2 支');
    expect(renderToStaticMarkup(createElement(ActivityPreview, { preview: { shown: [], crowdedOut: 0 } }))).toContain('只在商城页');
  });
  it('選活動：名稱或編號都找得到，選過的不再列', () => {
    expect(searchActivities(activities, '活动a00', []).map(a => a.id)).toHaveLength(5);
    expect(searchActivities(activities, 'a002', []).map(a => a.id)).toEqual(['A002']);
    expect(searchActivities(activities, 'a002', ['A002'])).toEqual([]);
    expect(searchActivities(activities, ' ', [])).toEqual([]);
  });
});

describe('排序', () => {
  it('換位置後重新編號，已經對的不送；同號也換得動', () => {
    const list = [product(1), product(2), product(3)];
    expect(reorder(list, 0, 1)).toEqual([{ id: 2, sortOrder: 1 }, { id: 1, sortOrder: 2 }]);
    expect(reorder([product(1, { sortOrder: 5 }), product(2, { sortOrder: 5 })], 1, -1)).toEqual([{ id: 2, sortOrder: 1 }, { id: 1, sortOrder: 2 }]);
  });
});

describe('畫面', () => {
  const list = (initial: MallProduct[]) => renderToStaticMarkup(createElement(ProductList, { initial, activities: [], onError: noop, onReload: noop }));

  it('清單空的：有「带入原来商城的 4 件商品」；有商品就沒有那一顆', () => {
    expect(list([])).toContain('带入原来商城的 4 件商品');
    expect(list([product(1)])).not.toContain('带入原来商城的 4 件商品');
  });

  it('帶進來的四件：都停用、每一件都提醒需要改寫，價格照原來的', () => {
    const html = list(starterProducts().map((s, i) => product(i + 1, { ...s.product })));
    expect(html.match(/已停用/g)).toHaveLength(4);
    expect(html.match(/需要改写：/g)).toHaveLength(4);
    expect(html).toContain('¥3980');
    expect(html).toContain('家长端现在看不到商城');
  });

  it('平常的商品不提醒；在哪裡推薦用中文名稱', () => {
    expect(renderToStaticMarkup(createElement(ClaimNotice, { texts: ['加厚软垫，适合在家里爬和翻身。'] }))).toBe('');
    expect(placementText(product(1, { dimensions: ['MOT'], keywords: ['软垫'], activityIds: ['A001'] }))).toBe('指定 1 支活动；关键词：软垫；方面：动作发展');
    expect(placementText(product(1))).toBe('只在商城页');
  });

  it('視窗：新增時說還差什麼、不能存；編輯帶出原本的字，指定的活動寫名稱', () => {
    const dialog = (p: MallProduct | null) => renderToStaticMarkup(createElement(ProductDialog, {
      product: p, products: p ? [p] : [], activities: [act('A001', { title: '我们来爬行' })], onClose: noop, onSaved: noop, onError: noop,
    }));
    const blank = dialog(null);
    expect(blank).toContain('还差：填名称、上传图片');
    expect(blank).toMatch(/<button[^>]*disabled=""[^>]*>存档<\/button>/);
    const edit = dialog(product(1, { name: '软垫', priceFen: 1990, activityIds: ['A001'] }));
    expect(edit).toContain('value="软垫"');
    expect(edit).toContain('value="19.9"');
    expect(edit).toContain('我们来爬行');
    expect(edit).toContain('存了家长端马上换成新的。');
  });
});
