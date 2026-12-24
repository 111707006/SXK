import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  STARTER_IMAGES, dimensionCodesOfSite, matchReason, priceLabel, productFromRow, productsForActivity, publicProduct, purchaseOf, readPublicProducts, siteDimensionIds,
  type MallProduct, type MatchActivity,
} from '../src/mall/shape';
import { claimWords, originalPriceProblem, productMissing, readProductPatch, splitKeywords, yuanToFen } from '../src/mall/adminInput';
import { starterProducts } from '../src/mall/starter';
import { DIMENSIONS_DATA, PRODUCTS_DATA } from '../src/data';
import { DIMENSION_CODES } from '../src/t2/types';

/** 商城商品（2026-12-25，`MALL_V2`）：哪幾件出現在哪一支活動、方面的兩套代碼、價格不能有小數誤差、後台輸入擋得住什麼。 */

const product = (id: number, over: Partial<MallProduct> = {}): MallProduct => ({
  id, name: `商品${id}`, summary: '', details: '', specs: [], imageUrl: `/media/mall/p-${id}.jpg?v=1`, priceFen: null, originalPriceFen: null, link: null,
  activityIds: [], dimensions: [], keywords: [], sortOrder: id, active: true, ...over,
});
const act = (over: Partial<MatchActivity> = {}): MatchActivity => ({ id: 'A001', need: '软 垫子、小球', equipment: [], dimensions: ['MOT'], ...over });
const ids = (list: MallProduct[]) => list.map(p => p.id);

describe('配對', () => {
  it('指定活動優先，其次關鍵詞，再其次方面；同一種照排序、再照編號', () => {
    const items = [
      product(1, { dimensions: ['MOT'] }),
      product(2, { keywords: ['垫子'] }),
      product(3, { activityIds: ['A001'], sortOrder: 99 }),
      product(4, { keywords: ['球'], sortOrder: 0 }),
    ];
    expect(ids(productsForActivity(items, act()))).toEqual([3, 4, 2]);
    expect(ids(productsForActivity([product(8, { keywords: ['球'], sortOrder: 1 }), product(7, { keywords: ['球'], sortOrder: 1 })], act()))).toEqual([7, 8]);
  });

  it('最多 3 件；停用的不算、也不佔位', () => {
    const items = [product(1, { activityIds: ['A001'], active: false }), ...[2, 3, 4, 5].map(i => product(i, { dimensions: ['MOT'] }))];
    expect(ids(productsForActivity(items, act()))).toEqual([2, 3, 4]);
  });

  it('關鍵詞去空白、不分大小寫，need 與 equipment 都看，逐欄比', () => {
    expect(matchReason(product(1, { keywords: ['软垫 子'] }), act())).toBe('keyword');
    expect(matchReason(product(1, { keywords: ['bosu　球'] }), act({ need: '', equipment: ['BOSU 球'] }))).toBe('keyword');
    expect(matchReason(product(1, { keywords: ['垫子'] }), act({ need: '软垫', equipment: ['子弹'], dimensions: [] }))).toBeNull();
    // 空白的關鍵詞不能變成「每一支都對得到」
    expect(matchReason(product(1, { keywords: ['', '  '] }), act())).toBeNull();
  });

  it('什麼都沒設、對不到 → 沒有', () => {
    expect(productsForActivity([product(1), product(2, { activityIds: ['A002'], dimensions: ['LANG'], keywords: ['积木'] })], act())).toEqual([]);
  });
});

describe('方面的兩套代碼（T1 報告的 dimensionId ↔ 九碼）', () => {
  it('九個一對一，換過去再換回來是同一個', () => {
    expect(siteDimensionIds(DIMENSION_CODES).sort()).toEqual(DIMENSIONS_DATA.map(d => d.id).sort());
    for (const c of DIMENSION_CODES) expect(dimensionCodesOfSite(siteDimensionIds([c]))).toEqual([c]);
  });
  it('幾個容易認錯的', () => {
    expect(siteDimensionIds(['ATT', 'EMO', 'SOC', 'MOT', 'ADL'])).toEqual(['attention', 'emotion_behavior', 'social_emotional', 'gross_motor', 'self_care']);
    expect(dimensionCodesOfSite(['sensory', 'attention'])).toEqual(['ATT']);
  });
});

describe('帶入原來商城的商品', () => {
  const starters = starterProducts();
  it('四件、全部停用、名稱價格圖片方面照原來的；長文一個字都不帶', () => {
    expect(starters.map(s => s.key)).toEqual(PRODUCTS_DATA.map(p => p.id));
    for (const [i, { product: p }] of starters.entries()) {
      const old = PRODUCTS_DATA[i];
      expect(p).toMatchObject({ name: old.name, summary: old.desc, priceFen: old.price * 100, imageUrl: old.image, active: false, details: '', specs: [], link: null });
      expect(siteDimensionIds(p.dimensions).sort()).toEqual([...old.dimensionsTargeted].sort());
      expect(JSON.stringify(p)).not.toContain(old.details.slice(0, 10));
      // 走得過後台自己的檢查，存得進去
      expect(readProductPatch({ ...p }).ok).toBe(true);
    }
  });
  it('圖都在 public/，後台收得下', () => {
    for (const { product: p } of starters) {
      expect(STARTER_IMAGES).toContain(p.imageUrl);
      expect(fs.existsSync(path.resolve(__dirname, '../public', `.${p.imageUrl}`))).toBe(true);
    }
  });
  it('四句簡介都有要改寫的字，後台會點名；平常的說明不會', () => {
    for (const { product: p } of starters) expect(claimWords(p.summary), p.name).not.toEqual([]);
    expect(claimWords('透过专利40赫兹灯源帮助孩子调整多动、情绪及专注力状态。')).toEqual(['调整', '帮助', '专利', '多动']);
    expect(claimWords('加厚防滑的软垫，适合在家里爬、滚、翻身。')).toEqual([]);
  });
});

describe('價格', () => {
  it('元 → 分 → 元，照字面回來', () => {
    for (const [yuan, fen, shown] of [['19.9', 1990, '19.9'], ['0.29', 29, '0.29'], ['1.15', 115, '1.15'], ['8.20', 820, '8.2'], ['100', 10000, '100'], ['999999.99', 99999999, '999999.99']] as const) {
      expect(yuanToFen(yuan), yuan).toBe(fen);
      expect(priceLabel(fen)).toBe(`¥${shown}`);
    }
  });
  it('空白＝价格待定；0、負數、三位小數、不是數字都不收', () => {
    expect(yuanToFen(' ')).toBeNull();
    expect(priceLabel(null)).toBe('价格待定');
    for (const bad of ['0', '0.00', '-1', '1.234', '1,000', 'abc', '1e3', '1000000', '.5']) expect(yuanToFen(bad), bad).toBeUndefined();
  });
});

describe('原價與購買', () => {
  it('原價要比價格高、價格要先填', () => {
    expect(originalPriceProblem({ priceFen: 1000, originalPriceFen: 2000 })).toBeNull();
    expect(originalPriceProblem({ priceFen: null, originalPriceFen: null })).toBeNull();
    for (const bad of [{ priceFen: 1000, originalPriceFen: 1000 }, { priceFen: 1000, originalPriceFen: 1 }, { priceFen: null, originalPriceFen: 1000 }]) expect(originalPriceProblem(bad)).not.toBeNull();
  });
  it('有連結才買得到', () => {
    expect(purchaseOf(product(1, { link: 'https://a.com' }))).toEqual({ kind: 'link', href: 'https://a.com' });
    expect(purchaseOf(product(1))).toEqual({ kind: 'none' });
  });
});

describe('後台輸入', () => {
  const ok = (body: unknown) => {
    const r = readProductPatch(body);
    if (!r.ok) throw new Error(r.error);
    return r.patch;
  };
  it('帶了才有；去重、去空白、方面照固定順序', () => {
    expect(ok({})).toEqual({});
    expect(ok({ name: ' 垫子 ', activityIds: ['A001', 'A001'], dimensions: ['MOT', 'COG'], keywords: ['垫子', '垫 子', ' '], link: '', priceFen: null, junk: 1 })).toEqual({
      name: '垫子', activityIds: ['A001'], dimensions: ['COG', 'MOT'], keywords: ['垫子'], link: null, priceFen: null,
    });
  });
  it('擋下的', () => {
    for (const bad of [
      null, [], { name: '' }, { name: '长'.repeat(41) }, { imageUrl: '/media/home/x.jpg' }, { imageUrl: 'https://a.com/x.jpg' },
      { link: 'http://a.com' }, { link: 'javascript:alert(1)' }, { link: '//evil.com' }, { priceFen: 19.9 }, { priceFen: 0 }, { priceFen: '1990' },
      { summary: '长'.repeat(81) }, { details: '长'.repeat(2001) }, { details: 1 }, { specs: 'x' }, { specs: ['长'.repeat(101)] }, { specs: Array(21).fill('x') }, { originalPriceFen: 1.5 }, { imageUrl: '/other.jpg' },
      { dimensions: ['XXX'] }, { keywords: 'x' }, { keywords: ['长'.repeat(21)] }, { activityIds: ['a1'] }, { activityIds: [1] }, { sortOrder: 1.5 }, { active: 1 },
    ]) expect(readProductPatch(bad).ok, JSON.stringify(bad)).toBe(false);
    expect(readProductPatch({ activityIds: ['A001', '爬行'] })).toEqual({ ok: false, error: '活动库里没有「爬行」。' });
  });
  it('說明留換行、規格去空行', () => {
    expect(ok({ details: ' 第一行\r\n第二行 ', specs: ['重 1 公斤 ', ' ', '长 60 厘米'] })).toEqual({ details: '第一行\n第二行', specs: ['重 1 公斤', '长 60 厘米'] });
  });
  it('還缺什麼：名稱、圖片', () => {
    expect(productMissing({ name: ' ' })).toEqual(['填名称', '上传图片']);
    expect(productMissing({ name: '垫子', imageUrl: '/media/mall/a.jpg' })).toEqual([]);
  });
  it('關鍵詞用頓號、逗號、分號、換行分開都可以', () => {
    expect(splitKeywords('垫子、平衡木，球;积木\n 垫 子 、')).toEqual(['垫子', '平衡木', '球', '积木']);
  });
});

describe('讀回來', () => {
  const row = {
    id: 3, name: '垫子', summary: '软', details: null, specs: '["重 1 公斤"]', image_url: '/media/mall/a.jpg?v=1', price_fen: 1990, original_price_fen: 2990, link: 'https://a.com',
    activity_ids: '["A001"]', dimensions: ['MOT', 'XXX'], keywords: '{bad', sort_order: 2, active: 1,
  };
  const full = product(3, { name: '垫子', summary: '软', specs: ['重 1 公斤'], imageUrl: '/media/mall/a.jpg?v=1', priceFen: 1990, originalPriceFen: 2990, link: 'https://a.com', activityIds: ['A001'], dimensions: ['MOT'], sortOrder: 2 });
  it('JSON 是陣列或字串都讀得到，壞的當空的；認不得的方面丟掉；沒有圖的列不要', () => {
    expect(productFromRow(row)).toEqual(full);
    expect(productFromRow({ ...row, link: 'javascript:1' })!.link).toBeNull();
    expect(productFromRow({ ...row, original_price_fen: 100 })!.originalPriceFen).toBeNull();
    expect(productFromRow({ ...row, image_url: '' })).toBeNull();
    expect(productFromRow({ ...row, image_url: 'https://evil.com/x.jpg' })).toBeNull();
  });
  it('家長端：不帶指定活動、關鍵詞、排序；讀回來一樣', () => {
    const pub = publicProduct(full);
    expect(Object.keys(pub).sort()).toEqual(['details', 'dimensions', 'id', 'imageUrl', 'link', 'name', 'originalPriceFen', 'priceFen', 'specs', 'summary']);
    expect(readPublicProducts(JSON.parse(JSON.stringify({ items: [pub] })))).toEqual([pub]);
  });
  it('家長端：形狀不對的丟掉、不安全的連結當成沒有', () => {
    const pub = publicProduct(full);
    expect(readPublicProducts({ items: [{ ...pub, imageUrl: 'https://evil.com/x.jpg' }, null, 1, { ...pub, link: 'javascript:1', priceFen: 1.5 }] })).toEqual([{ ...pub, link: null, priceFen: null, originalPriceFen: null }]);
    for (const bad of [null, 'x', {}, { items: 'x' }]) expect(readPublicProducts(bad)).toEqual([]);
  });
});

describe('遷移', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
  const block = (sql: string) => {
    const start = sql.indexOf('CREATE TABLE IF NOT EXISTS `mall_products`');
    expect(start).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf(';', sql.indexOf('ENGINE=InnoDB', start)));
  };
  const migration = read('deploy/migrations/2026-12-25-mall-products.sql');
  it('與 schema 一字不差、有驗證、只加不刪、不放任何商品', () => {
    expect(block(migration)).toBe(block(read('deploy/schema.sql')));
    expect(migration).toMatch(/SELECT COUNT\(\*\) AS mall_products_table_ok/);
    expect(migration).not.toMatch(/\b(DROP|DELETE|INSERT|ALTER) (TABLE|FROM|INTO)\b/);
  });
});
