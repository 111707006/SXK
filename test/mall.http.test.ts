import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/**
 * 商城商品的端點（2026-12-25，開關 `MALL_V2`）。
 *
 * 要抓的錯：合作公司改得到商品、壞檔寫進媒體目錄、指定了不存在的活動、帶入重按變兩份、帶入的商品直接上架、
 * 換圖或刪除把別的檔刪掉、停用的商品家長看得到、對應規則漏給家長端、沒登入拿得到配對。
 */

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const db = {
    rows: [] as any[],
    next: 1,
    keys: new Set<string>(),
    fail: false,
    admins: [
      { id: 30, email: 'god@sxk.com', role: 'global_admin' as const, companyId: null, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-god-123', 4) },
      { id: 10, email: 'a@jia.com', role: 'company_member' as const, companyId: 1, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-jia-123', 4) },
    ],
  };
  const create = (p: any) => {
    const row = { ...p, id: db.next, sortOrder: db.next };
    db.next += 1;
    db.rows.push(row);
    return row;
  };
  return {
    __db: db,
    isAvailable: () => true,
    findAdminUserByEmail: async (email: string) => db.admins.find(a => a.email === email) ?? null,
    findAdminUserById: async (id: number) => db.admins.find(a => a.id === id) ?? null,
    listCompanies: async () => [],
    listActivities: async () => [{ id: 'A001' }, { id: 'A002' }],
    listMallProducts: async () => db.rows,
    findMallProduct: async (id: number) => db.rows.find(r => r.id === id) ?? null,
    createMallProduct: async (p: any) => create(p),
    updateMallProduct: async (id: number, patch: any) => {
      const i = db.rows.findIndex(r => r.id === id);
      if (i < 0) return null;
      db.rows[i] = { ...db.rows[i], ...patch };
      return db.rows[i];
    },
    deleteMallProduct: async (id: number) => {
      const n = db.rows.length;
      db.rows = db.rows.filter(r => r.id !== id);
      return db.rows.length < n;
    },
    importStarterProducts: async (items: any[]) => {
      let added = 0;
      for (const s of items) if (!db.keys.has(s.key)) { db.keys.add(s.key); create(s.product); added += 1; }
      return added;
    },
  };
});

vi.mock('../src/db/mallProducts', async () => {
  const store = (await import('../src/admin/adminStore')) as any;
  return {
    listActiveMallProducts: async () => {
      if (store.__db.fail) throw new Error('connect ETIMEDOUT');
      return store.__db.rows.filter((r: any) => r.active);
    },
  };
});

vi.mock('../src/db/mysql', () => ({
  isConfigured: () => true,
  findUserById: async (id: number) => (id === 1 ? { id: 1, phone: '13800000001' } : null),
  hasT2Unlock: async () => true,
  hasTrainingUnlock: async () => true,
  listUnlockedDimensions: async () => [],
  getUserDataByUserId: async () => null,
  getUserDataByDevice: async () => null,
  parseUserDataRow: () => null,
  saveUserData: async () => {},
  getPool: () => null,
}));

vi.mock('../src/db/t2Activities', () => ({
  listActivityLibrary: async () => [
    { id: 'A001', need: '软垫子', equipment: [], dimensions: ['MOT'], active: true },
    { id: 'A002', need: '', equipment: ['积木'], dimensions: ['COG'], active: false },
  ],
}));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sxk-mall-'));
process.env.MEDIA_DIR = TMP;
process.env.MALL_V2 = '1';
process.env.SESSION_SECRET ||= 'test-session-secret-for-mall';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const h = (token: string) => ({ Authorization: `Bearer ${token}` });
const files = () => (fs.existsSync(path.join(TMP, 'mall')) ? fs.readdirSync(path.join(TMP, 'mall')) : []);

let client: TestClient;
let db: any;
let god = '';
let company = '';

async function login(email: string, password: string): Promise<string> {
  const resp = await client.postJson('/api/admin/login', { email, password });
  expect(resp.status).toBe(200);
  return (await resp.json()).token;
}
const send = (method: string, url: string, body?: unknown, token = god) =>
  client.request(`/api/admin${url}`, { method, headers: { 'Content-Type': 'application/json', ...h(token) }, body: body === undefined ? undefined : JSON.stringify(body) });
const upload = (body: Buffer, type: string, token = god) =>
  client.request('/api/admin/mall-products/image', { method: 'POST', headers: { 'Content-Type': type, ...h(token) }, body });
async function newImage(): Promise<string> {
  const resp = await upload(JPG, 'image/jpeg');
  expect(resp.status).toBe(200);
  return (await resp.json()).imageUrl;
}

beforeAll(async () => {
  client = await startTestApp(await loadApp());
  db = ((await import('../src/admin/adminStore')) as any).__db;
  god = await login('god@sxk.com', 'pw-god-123');
  company = await login('a@jia.com', 'pw-jia-123');
});
beforeEach(() => {
  db.rows = [];
  db.next = 1;
  db.keys.clear();
  db.fail = false;
  fs.rmSync(path.join(TMP, 'mall'), { recursive: true, force: true });
});
afterAll(async () => {
  await client.close();
  fs.rmSync(TMP, { recursive: true, force: true });
});

describe('後台：誰碰得到', () => {
  it('合作公司六支全部 403、沒登入 401，一個檔都不寫', async () => {
    db.rows = [{ id: 1, name: 'x', imageUrl: '/media/mall/x.jpg', active: false }];
    for (const [method, url, body] of [
      ['GET', '/mall-products'], ['POST', '/mall-products', {}], ['POST', '/mall-products/starter', {}], ['PATCH', '/mall-products/1', { active: true }], ['DELETE', '/mall-products/1'],
    ] as const) expect((await send(method, url, body, company)).status, `${method} ${url}`).toBe(403);
    expect((await upload(JPG, 'image/jpeg', company)).status).toBe(403);
    expect((await client.get('/api/admin/mall-products')).status).toBe(401);
    expect(files()).toEqual([]);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].active).toBe(false);
  });

  it('/me 的 shape 帶 mall，後台才畫得出分頁', async () => {
    expect((await (await client.get('/api/admin/me', h(god))).json()).shape.mall).toBe(true);
  });
});

describe('後台：圖片', () => {
  it('存進 mall/、檔名由伺服器定', async () => {
    const url = await newImage();
    expect(url).toMatch(/^\/media\/mall\/product-\d+-[0-9a-f]{8}\.jpg\?v=\d+$/);
    expect(files()).toEqual([url.slice('/media/mall/'.length).split('?')[0]]);
    expect((await client.get(url)).status).toBe(200);
  });
  it('格式不對、內容不是圖、太大都不寫檔', async () => {
    expect((await upload(JPG, 'image/gif')).status).toBe(415);
    expect((await upload(Buffer.from('<svg onload=alert(1)>'), 'image/png')).status).toBe(415);
    expect((await upload(Buffer.concat([JPG, Buffer.alloc(2 * 1024 * 1024)]), 'image/jpeg')).status).toBe(413);
    expect(files()).toEqual([]);
  });
});

describe('後台：新增、修改、刪除', () => {
  it('只有名稱與圖就能存，先停用；缺的說出來', async () => {
    const imageUrl = await newImage();
    const { product } = await (await send('POST', '/mall-products', { name: '软垫', imageUrl })).json();
    expect(product).toMatchObject({ name: '软垫', active: false, priceFen: null, link: null, specs: [] });
    const bad = await send('POST', '/mall-products', { summary: 'x' });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe('还差：填名称、上传图片。');
  });

  it('指定的活動要在活動庫裡，缺的點名；連結、價格、原價不對也擋', async () => {
    const imageUrl = await newImage();
    const post = async (over: object) => send('POST', '/mall-products', { name: '软垫', imageUrl, ...over });
    const missing = await post({ activityIds: ['A001', 'A999', 'A888'] });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe('活动库里没有 A999、A888。');
    for (const over of [{ link: 'http://a.com' }, { link: 'javascript:alert(1)' }, { priceFen: 19.9 }, { priceFen: 1000, originalPriceFen: 900 }, { originalPriceFen: 900 }]) {
      expect((await post(over)).status, JSON.stringify(over)).toBe(400);
    }
    expect(db.rows).toEqual([]);
    expect((await post({ activityIds: ['A001'], priceFen: 1990, originalPriceFen: 2990 })).status).toBe(200);
  });

  it('改一欄不動別的；降價後原價比不上就擋；換圖把舊檔刪掉', async () => {
    const first = await newImage();
    const { product } = await (await send('POST', '/mall-products', { name: '软垫', imageUrl: first, priceFen: 1000, originalPriceFen: 2000 })).json();
    expect((await (await send('PATCH', `/mall-products/${product.id}`, { active: true })).json()).product).toMatchObject({ name: '软垫', active: true, priceFen: 1000 });
    expect((await send('PATCH', `/mall-products/${product.id}`, { priceFen: 3000 })).status).toBe(400);
    const second = await newImage();
    expect(files()).toHaveLength(2);
    expect((await send('PATCH', `/mall-products/${product.id}`, { imageUrl: second })).status).toBe(200);
    expect(files()).toEqual([second.slice('/media/mall/'.length).split('?')[0]]);
    expect((await send('PATCH', '/mall-products/999', { active: true })).status).toBe(404);
  });

  it('刪除：那一列與它的圖；內建圖的那幾件不碰任何檔', async () => {
    const imageUrl = await newImage();
    const { product } = await (await send('POST', '/mall-products', { name: '软垫', imageUrl })).json();
    expect((await send('DELETE', `/mall-products/${product.id}`)).status).toBe(200);
    expect(files()).toEqual([]);
    expect((await send('DELETE', `/mall-products/${product.id}`)).status).toBe(404);
    const { products } = await (await send('POST', '/mall-products/starter', {})).json();
    expect((await send('DELETE', `/mall-products/${products[0].id}`)).status).toBe(200);
  });

  it('帶入原來商城的 4 件：全部停用，重按不會多', async () => {
    const one = await (await send('POST', '/mall-products/starter', {})).json();
    expect(one.added).toBe(4);
    expect(one.products.every((p: any) => p.active === false && p.details === '' && p.specs.length === 0)).toBe(true);
    const two = await (await send('POST', '/mall-products/starter', {})).json();
    expect(two.added).toBe(0);
    expect(two.products).toHaveLength(4);
    // 還沒啟用，家長看不到
    expect((await (await client.get('/api/mall/products')).json()).items).toEqual([]);
  });
});

describe('家長端', () => {
  const row = (id: number, over: object = {}) => ({
    id, name: `商品${id}`, summary: '', details: '', specs: [], imageUrl: `/media/mall/${id}.jpg`, priceFen: 1990, originalPriceFen: null, link: null,
    activityIds: [], dimensions: [], keywords: [], sortOrder: id, active: true, ...over,
  });

  it('前端由 report-config 知道開著', async () => {
    expect(await (await client.get('/api/report-config')).json()).toEqual({ noWeeklyPlan: false, bilingual: false, mallV2: true });
  });

  it('清單公開、只有啟用中的、不帶指定活動與關鍵詞', async () => {
    db.rows = [row(1, { activityIds: ['A001'], keywords: ['垫'], dimensions: ['MOT'] }), row(2, { active: false })];
    const { items } = await (await client.get('/api/mall/products')).json();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 1, priceFen: 1990, dimensions: ['MOT'] });
    for (const key of ['activityIds', 'keywords', 'sortOrder', 'active']) expect(items[0]).not.toHaveProperty(key);
  });

  it('一支活動：要登入；照指定 → 關鍵詞 → 方面，最多 3 件；停用的活動沒有', async () => {
    db.rows = [row(1, { dimensions: ['MOT'] }), row(2, { keywords: ['垫子'] }), row(3, { activityIds: ['A001'] }), row(4, { dimensions: ['MOT'] }), row(5, { dimensions: ['COG'] })];
    expect((await client.get('/api/t2/activities/A001/products')).status).toBe(401);
    expect(await (await client.get('/api/t2/activities/A001/products', bearer(1))).json()).toEqual({ productIds: [3, 2, 1] });
    expect(await (await client.get('/api/t2/activities/A002/products', bearer(1))).json()).toEqual({ productIds: [] });
  });

  it('讀不出來是 500，不是假裝沒有商品', async () => {
    db.fail = true;
    expect((await client.get('/api/mall/products')).status).toBe(500);
    expect((await client.get('/api/t2/activities/A001/products', bearer(1))).status).toBe(500);
  });
});
