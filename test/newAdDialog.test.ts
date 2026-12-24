import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import NewAdDialog, { adSummary, createAd } from '../src/admin/panels/NewAdDialog';
import { adGroups } from '../src/admin/panels/HomeMediaPanel';
import type { AdminCompany } from '../src/admin/adminApi';
import type { HomeMediaItem } from '../src/homeMedia/shape';

/** 「新增广告」視窗（客戶 12/24）：給誰看要自己選過；圖上去了、網址沒存到要說得出來。 */

const COMPANIES = [{ id: 7, name: '甲中心', active: true }, { id: 8, name: '乙诊所', active: false }] as unknown as AdminCompany[];
const file = new Blob(['x'], { type: 'image/jpeg' }) as File;
const ad = (id: number, companyId: number | null, active = true): HomeMediaItem => ({
  id, slot: 'ad', kind: 'image', url: `/media/home/promo-${id}.jpg`, posterUrl: null, link: null, sortOrder: id, active, createdAt: null, companyId,
});

describe('摘要與能不能按完成', () => {
  it('少一樣就不能完成，說還差什麼', () => {
    expect(adSummary({ audience: '', file: null, link: '' }, COMPANIES)).toEqual({ ready: false, text: '还差：选给谁看、上传图片' });
    expect(adSummary({ audience: '', file, link: '' }, COMPANIES)).toEqual({ ready: false, text: '还差：选给谁看' });
    expect(adSummary({ audience: '7', file: null, link: '' }, COMPANIES)).toEqual({ ready: false, text: '还差：上传图片' });
    expect(adSummary({ audience: '7', file, link: 'http://x.com' }, COMPANIES).ready).toBe(false);
  });

  it('齊了寫清楚給誰看；網址可以不填', () => {
    expect(adSummary({ audience: '7', file, link: '' }, COMPANIES)).toEqual({ ready: true, text: '这张广告会给「甲中心」的家长看。' });
    expect(adSummary({ audience: 'default', file, link: 'https://a.com' }, COMPANIES).text).toContain('没有自己广告的公司');
  });
});

describe('完成時送出去的', () => {
  const api = () => ({
    uploadHomeMedia: vi.fn(async () => ({ item: ad(3, 7) })),
    updateHomeMedia: vi.fn(async (_id: number, patch: { link?: string | null }) => ({ item: { ...ad(3, 7), link: patch.link ?? null } })),
  });

  it('選公司帶公司編號、選预设不帶；沒填網址只傳圖', async () => {
    const a = api();
    await createAd(a, { audience: '7', file, link: '' });
    await createAd(a, { audience: 'default', file, link: '' });
    expect(a.uploadHomeMedia.mock.calls).toEqual([['ad', 'image', file, 7], ['ad', 'image', file, undefined]]);
    expect(a.updateHomeMedia).not.toHaveBeenCalled();
  });

  it('有網址：先傳圖再存網址', async () => {
    const a = api();
    expect(await createAd(a, { audience: '7', file, link: 'https://a.com' })).toMatchObject({ item: { id: 3, link: 'https://a.com' }, linkError: null });
    expect(a.updateHomeMedia).toHaveBeenCalledWith(3, { link: 'https://a.com' });
  });

  it('網址沒存到：那張照樣帶回去，附原因；圖沒傳上去才是失敗', async () => {
    const a = api();
    a.updateHomeMedia.mockRejectedValue(new Error('存不进去'));
    expect(await createAd(a, { audience: '7', file, link: 'https://a.com' })).toMatchObject({ item: { id: 3, link: null }, linkError: '存不进去' });
    a.uploadHomeMedia.mockRejectedValue(new Error('太大'));
    await expect(createAd(a, { audience: '7', file, link: '' })).rejects.toThrow('太大');
  });
});

describe('視窗一打開', () => {
  it('給誰看停在「请选择」、停用的公司不列、完成按不下去', () => {
    const html = renderToStaticMarkup(createElement(NewAdDialog, { companies: COMPANIES, onClose: () => {}, onCreated: () => {}, onError: () => {} }));
    expect(html).toMatch(/<option value="" disabled="" selected="">请选择<\/option>/);
    expect(html).toContain('预设（没有自己广告的公司）');
    expect(html).toContain('甲中心');
    expect(html).not.toContain('乙诊所');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>完成<\/button>/);
  });
});

describe('清單依「给谁看」分組', () => {
  it('预设在前、公司照名單、不在名單上的最後；全停用的公司說明現在看预设', () => {
    const groups = adGroups([ad(1, 9), ad(2, 8, false), ad(3, null), ad(4, 7), ad(5, 7)], COMPANIES);
    expect(groups.map(g => [g.name, g.items.map(i => i.id)])).toEqual([
      ['预设', [3]], ['甲中心', [4, 5]], ['乙诊所', [2]], ['合作公司 #9（已不在名单上）', [1]],
    ]);
    expect(groups[2].note).toContain('现在看预设');
    expect(groups[1].note).toBe('');
  });
});
