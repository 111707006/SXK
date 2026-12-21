import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';
import { bearer } from './helpers/session';

/**
 * 篩查系統（專案 B）的素材與廣告（客戶 12/21，ADR-0024，開關 `B_HOME_MEDIA`）：後台換評估面板 T1 卡的圖、
 * 登入頁的圖，替每家合作公司上廣告橫幅；家長端讀 `/api/home/media` 與 `/api/home/promos`。
 *
 * 要抓的錯：合作公司的帳號傳得進素材或看得到別家的廣告、B 收了 A 才有的槽位、廣告收了短片、
 * 甲公司的家長看到乙公司的廣告、公司停用了還看到它的廣告、沒有自己廣告的公司什麼都沒看到（該退預設）、
 * 廣告混進了公開的 `/api/home/media`、連結收了 `javascript:`。
 * ⚠️ 必須在載入 `server.ts` 之前設定模式。
 */
process.env.APP_MODE = 't1only';
process.env.B_HOME_MEDIA = '1';
process.env.SESSION_SECRET ||= 'test-session-secret-for-home-media-b-on';

const world = vi.hoisted(() => ({
  companies: [
    { id: 7, name: '甲医院', slug: 'jia', active: true },
    { id: 8, name: '乙机构', slug: 'yi', active: true },
    { id: 9, name: '丙机构（停用）', slug: 'bing', active: false },
  ],
  /** users.company_id */
  accounts: new Map<number, number | null>([[101, 7], [102, 8], [103, null], [104, 9]]),
  rows: [] as Record<string, unknown>[],
}));

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const { homeMediaFromRow } = await import('../src/homeMedia/shape');
  const hash = (pw: string) => bcrypt.hashSync(pw, 4);
  const admins = [
    { id: 30, email: 'god@sxk.com', role: 'global_admin' as const, companyId: null, active: true, createdAt: null, passwordHash: hash('pw-god-123') },
    { id: 10, email: 'a@jia.com', role: 'company_member' as const, companyId: 7, active: true, createdAt: null, passwordHash: hash('pw-jia-123') },
  ];
  const item = (r: Record<string, unknown>) => homeMediaFromRow(r)!;
  return {
    isAvailable: () => true,
    async findAdminUserByEmail(email: string) {
      return admins.find(a => a.email === email) ?? null;
    },
    async findAdminUserById(id: number) {
      return admins.find(a => a.id === id) ?? null;
    },
    async listCompanies() {
      return world.companies.map(c => ({ ...c, logoUrl: null, wecomWebhookUrl: null, createdAt: null }));
    },
    async findCompanyById(id: number) {
      return world.companies.find(c => c.id === id) ?? null;
    },
    async listHomeMedia() {
      return world.rows.map(item);
    },
    async findHomeMedia(id: number) {
      const r = world.rows.find(x => x.id === id);
      return r ? item(r) : null;
    },
    async createHomeMedia(input: { slot: string; kind: string; url: string; link: string | null; companyId?: number | null }) {
      const sort = Math.max(0, ...world.rows.filter(r => r.slot === input.slot).map(r => Number(r.sort_order))) + 1;
      const row = { id: world.rows.length + 1, slot: input.slot, kind: input.kind, url: input.url, poster_url: null, link: input.link, company_id: input.companyId ?? null, sort_order: sort, active: 1, created_at: null };
      world.rows.push(row);
      return item(row);
    },
    async deleteHomeMedia(id: number) {
      const before = world.rows.length;
      world.rows = world.rows.filter(x => x.id !== id);
      return world.rows.length < before;
    },
    async updateHomeMedia(id: number, patch: { link?: string | null; sortOrder?: number; active?: boolean }) {
      const r = world.rows.find(x => x.id === id);
      if (!r) return null;
      if (patch.link !== undefined) r.link = patch.link;
      if (patch.sortOrder !== undefined) r.sort_order = patch.sortOrder;
      if (patch.active !== undefined) r.active = patch.active ? 1 : 0;
      return item(r);
    },
  };
});

vi.mock('../src/db/homeMedia', async () => {
  const { adsForCompany, homeMediaFromRow, publicHomeMedia } = await import('../src/homeMedia/shape');
  const items = () => world.rows.map(r => homeMediaFromRow(r)!);
  return {
    async loadPublicHomeMedia() {
      return publicHomeMedia(items());
    },
    async loadAdsForCompany(companyId: number | null) {
      return adsForCompany(items(), companyId);
    },
  };
});

vi.mock('../src/db/mysql', async importOriginal => {
  const real = (await importOriginal()) as Record<string, unknown>;
  const activeId = (id: number | null | undefined) => (world.companies.find(c => c.id === id && c.active)?.id ?? null);
  return {
    ...real,
    isConfigured: () => true,
    async findActiveCompanyIdByUserId(userId: number) {
      return activeId(world.accounts.get(userId));
    },
    async findActiveCompanyIdBySlug(slug: string) {
      return activeId(world.companies.find(c => c.slug === slug)?.id);
    },
  };
});

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sxk-home-media-b-'));
process.env.MEDIA_DIR = TMP;

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 7)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 2)]);

let client: TestClient;
const h = (token: string) => ({ Authorization: `Bearer ${token}` });
const homeFiles = () => (fs.existsSync(path.join(TMP, 'home')) ? fs.readdirSync(path.join(TMP, 'home')) : []);

async function login(email: string, password: string): Promise<string> {
  const resp = await client.postJson('/api/admin/login', { email, password });
  expect(resp.status).toBe(200);
  return (await resp.json()).token;
}
const god = () => login('god@sxk.com', 'pw-god-123');

function upload(query: string, body: Buffer, type: string, token?: string) {
  return client.request(`/api/admin/home-media?${query}`, { method: 'POST', headers: { 'Content-Type': type, ...(token ? h(token) : {}) }, body });
}
function patch(id: number, body: unknown, token: string) {
  return client.request(`/api/admin/home-media/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...h(token) }, body: JSON.stringify(body) });
}
/** 上傳一張廣告，回它的 id。`company` 不給＝預設廣告。 */
async function ad(token: string, company?: number): Promise<number> {
  const resp = await upload(`slot=ad&kind=image${company === undefined ? '' : `&company=${company}`}`, JPG, 'image/jpeg', token);
  expect(resp.status).toBe(200);
  return (await resp.json()).item.id;
}
const promos = async (query = '', headers: Record<string, string> = {}) =>
  ((await (await client.get(`/api/home/promos${query}`, headers)).json()).items as Array<{ id: number; url: string; link: string | null }>);
const ids = (items: Array<{ id: number }>) => items.map(i => i.id);

beforeAll(async () => {
  client = await startTestApp(await loadApp());
});

beforeEach(() => {
  world.rows = [];
  world.companies[0].active = true;
  fs.rmSync(path.join(TMP, 'home'), { recursive: true, force: true });
});

afterAll(async () => {
  await client.close();
  fs.rmSync(TMP, { recursive: true, force: true });
});

describe('誰碰得到', () => {
  // 使用者 2026-12-21：合作公司可以自己上傳廣告 —— 公司成員只碰得到自己那一家的廣告，其他位置、別家的都碰不到。
  it('未登入 401；合作公司的帳號只看得到、傳得進、改得了、刪得掉自己那一家的廣告', async () => {
    expect((await upload('slot=ad&kind=image', JPG, 'image/jpeg')).status).toBe(401);
    const token = await god();
    const others = await ad(token, 8);
    const fallback = await ad(token);
    const loginArt = (await (await upload('slot=login&kind=image', JPG, 'image/jpeg', token)).json()).item.id as number;
    const member = await login('a@jia.com', 'pw-jia-123');

    // 傳：一定記在自己那一家
    const mine = await ad(member);
    expect(world.rows.find(r => r.id === mine)!.company_id).toBe(7);
    const list = await (await client.get('/api/admin/home-media', h(member))).json();
    expect(list.slots).toEqual(['ad']);
    expect(list.ownCompanyId).toBe(7);
    expect(list.items.map((i: { id: number }) => i.id)).toEqual([mine]);

    // 改、刪自己的
    expect((await patch(mine, { link: 'https://example.com/jia' }, member)).status).toBe(200);
    expect(world.rows.find(r => r.id === mine)!.link).toBe('https://example.com/jia');

    // 碰不到的：別的位置、指定公司（連自己的 id 也不收）、別家的、預設的、登入頁的圖
    const before = homeFiles();
    const rows = JSON.stringify(world.rows);
    expect((await upload('slot=login&kind=image', JPG, 'image/jpeg', member)).status).toBe(403);
    expect((await upload('slot=card_t1&kind=image', JPG, 'image/jpeg', member)).status).toBe(403);
    expect((await upload('slot=ad&kind=image&company=8', JPG, 'image/jpeg', member)).status).toBe(400);
    expect((await upload('slot=ad&kind=image&company=7', JPG, 'image/jpeg', member)).status).toBe(400);
    for (const id of [others, fallback, loginArt]) {
      expect((await patch(id, { link: 'https://example.com' }, member)).status).toBe(404);
      expect((await client.request(`/api/admin/home-media/${id}`, { method: 'DELETE', headers: h(member) })).status).toBe(404);
    }
    expect(homeFiles()).toEqual(before);
    expect(JSON.stringify(world.rows)).toBe(rows);

    expect((await client.request(`/api/admin/home-media/${mine}`, { method: 'DELETE', headers: h(member) })).status).toBe(200);
    expect(world.rows.map(r => r.id).sort()).toEqual([others, fallback, loginArt].sort());
  });

  it('後台登入後的形狀帶 siteMedia（畫面據此多「首页素材」分頁）', async () => {
    const me = await (await client.get('/api/admin/me', h(await god()))).json();
    expect(me.shape.siteMedia).toBe(true);
  });
});

describe('篩查系統開哪幾個槽位', () => {
  it('列表帶 slots：T1 卡、登入頁的圖、廣告', async () => {
    const body = await (await client.get('/api/admin/home-media', h(await god()))).json();
    expect(body.slots).toEqual(['card_t1', 'login', 'ad']);
    expect(body.items).toEqual([]);
  });

  it.each(['splash', 'banner', 'card_training'])('A 才有的 %s 傳不進來（400，不寫檔）', async slot => {
    const resp = await upload(`slot=${slot}&kind=image`, JPG, 'image/jpeg', await god());
    expect(resp.status).toBe(400);
    expect(homeFiles()).toEqual([]);
    expect(world.rows).toEqual([]);
  });

  it.each(['card_t1', 'login', 'ad'])('%s 收 jpg 與 png', async slot => {
    const token = await god();
    expect((await upload(`slot=${slot}&kind=image`, JPG, 'image/jpeg', token)).status).toBe(200);
    expect((await upload(`slot=${slot}&kind=image`, PNG, 'image/png', token)).status).toBe(200);
    expect(homeFiles()).toHaveLength(2);
  });

  it.each(['card_t1', 'login', 'ad'])('%s 不收短片（400），說是圖片卻不是圖片的檔 415，都不寫檔', async slot => {
    const token = await god();
    expect((await upload(`slot=${slot}&kind=video`, MP4, 'video/mp4', token)).status).toBe(400);
    expect((await upload(`slot=${slot}&kind=image`, MP4, 'image/jpeg', token)).status).toBe(415);
    expect((await upload(`slot=${slot}&kind=image`, JPG, 'image/gif', token)).status).toBe(415);
    expect(homeFiles()).toEqual([]);
    expect(world.rows).toEqual([]);
  });

  it('太大的圖 413，不寫檔', async () => {
    const big = Buffer.concat([JPG, Buffer.alloc(2 * 1024 * 1024, 1)]);
    expect((await upload('slot=ad&kind=image', big, 'image/jpeg', await god())).status).toBe(413);
    expect(homeFiles()).toEqual([]);
  });

  it('廣告的檔名與網址不帶 ad 字樣（廣告攔截外掛照網址擋）', async () => {
    const resp = await upload('slot=ad&kind=image', JPG, 'image/jpeg', await god());
    const { item } = await resp.json();
    expect(item.url).toMatch(/^\/media\/home\/promo-\d+-[0-9a-f]{8}\.jpg\?v=\d+$/);
    expect(item.url).not.toMatch(/\bads?\b|[-_/]ad[-_.]/i);
  });
});

describe('廣告給哪一家', () => {
  it('不帶 company＝預設廣告（companyId 是 null）；帶了記那一家', async () => {
    const token = await god();
    const a = await (await upload('slot=ad&kind=image', JPG, 'image/jpeg', token)).json();
    const b = await (await upload('slot=ad&kind=image&company=7', JPG, 'image/jpeg', token)).json();
    expect(a.item.companyId).toBeNull();
    expect(b.item.companyId).toBe(7);
  });

  it.each(['99', '0', 'abc', '7;8', '-7', ''])('不存在或形狀不對的公司 %j → 400，不寫檔', async company => {
    const resp = await upload(`slot=ad&kind=image&company=${encodeURIComponent(company)}`, JPG, 'image/jpeg', await god());
    expect(resp.status).toBe(400);
    expect(homeFiles()).toEqual([]);
    expect(world.rows).toEqual([]);
  });

  it('其他槽位不能指定公司（400）', async () => {
    const token = await god();
    expect((await upload('slot=login&kind=image&company=7', JPG, 'image/jpeg', token)).status).toBe(400);
    expect((await upload('slot=card_t1&kind=image&company=7', JPG, 'image/jpeg', token)).status).toBe(400);
    expect(homeFiles()).toEqual([]);
  });

  it('連結只收站內路徑或 https', async () => {
    const token = await god();
    const id = await ad(token, 7);
    for (const bad of ['javascript:alert(1)', 'http://example.com', '//evil.com', 'example.com']) {
      expect((await patch(id, { link: bad }, token)).status).toBe(400);
    }
    expect((await patch(id, { link: 'https://example.com/promo?x=1' }, token)).status).toBe(200);
    expect(world.rows[0].link).toBe('https://example.com/promo?x=1');
  });
});

describe('家長看到哪幾張廣告', () => {
  it('公司有自己的就只看自己的；沒有的退預設；別家的永遠看不到', async () => {
    const token = await god();
    const def = await ad(token);
    const jia1 = await ad(token, 7);
    const jia2 = await ad(token, 7);
    // 沒登入、看進站代號
    expect(ids(await promos('?c=jia'))).toEqual([jia1, jia2]);
    expect(ids(await promos('?c=yi'))).toEqual([def]);
    expect(ids(await promos())).toEqual([def]);
    expect(ids(await promos('?c=no-such-company'))).toEqual([def]);
    // 登入了、看帳號的歸屬
    expect(ids(await promos('', bearer(101)))).toEqual([jia1, jia2]);
    expect(ids(await promos('', bearer(102)))).toEqual([def]);
    expect(ids(await promos('', bearer(103)))).toEqual([def]);
  });

  it('登入了就看帳號，不看網址上的進站代號', async () => {
    const token = await god();
    const def = await ad(token);
    const jia = await ad(token, 7);
    const yi = await ad(token, 8);
    expect(ids(await promos('?c=yi', bearer(101)))).toEqual([jia]);
    expect(ids(await promos('?c=jia', bearer(102)))).toEqual([yi]);
    // 沒有歸屬的帳號帶著別家的代號：預設廣告
    expect(ids(await promos('?c=jia', bearer(103)))).toEqual([def]);
  });

  it('公司停用：它的家長與它的進站連結都看預設廣告', async () => {
    const token = await god();
    const def = await ad(token);
    await ad(token, 9);
    expect(ids(await promos('?c=bing'))).toEqual([def]);
    expect(ids(await promos('', bearer(104)))).toEqual([def]);
    // 原本啟用的公司後來停用
    const jia = await ad(token, 7);
    expect(ids(await promos('?c=jia'))).toEqual([jia]);
    world.companies[0].active = false;
    expect(ids(await promos('?c=jia'))).toEqual([def]);
    expect(ids(await promos('', bearer(101)))).toEqual([def]);
  });

  it('停用的廣告不出現；自己的全部停用就退預設；都沒有是空的', async () => {
    const token = await god();
    expect(await promos('?c=jia')).toEqual([]);
    const jia = await ad(token, 7);
    expect((await patch(jia, { active: false }, token)).status).toBe(200);
    expect(await promos('?c=jia')).toEqual([]);
    const def = await ad(token);
    expect(ids(await promos('?c=jia'))).toEqual([def]);
    expect((await patch(def, { active: false }, token)).status).toBe(200);
    expect(await promos('?c=jia')).toEqual([]);
    expect(await promos()).toEqual([]);
  });

  it('依排序輪播；回的只有 id、圖、連結，不帶是哪一家的', async () => {
    const token = await god();
    const first = await ad(token, 7);
    const second = await ad(token, 7);
    await patch(first, { sortOrder: 5, link: 'https://example.com/a' }, token);
    const items = await promos('?c=jia');
    expect(ids(items)).toEqual([second, first]);
    expect(Object.keys(items[1]).sort()).toEqual(['id', 'link', 'url']);
    expect(items[1].link).toBe('https://example.com/a');
    expect(JSON.stringify(items)).not.toMatch(/company/i);
  });

  it('過期或亂寫的通行證當成沒登入（看進站代號），不報錯', async () => {
    const token = await god();
    const def = await ad(token);
    const jia = await ad(token, 7);
    expect(ids(await promos('?c=jia', { Authorization: 'Bearer not-a-token' }))).toEqual([jia]);
    expect(ids(await promos('', { Authorization: 'Bearer not-a-token' }))).toEqual([def]);
  });

  it('不快取（同一個網址不同家長拿到的不一樣）', async () => {
    const resp = await client.get('/api/home/promos');
    expect(resp.status).toBe(200);
    expect(resp.headers.get('cache-control')).toBe('no-store');
  });
});

describe('T1 卡與登入頁的圖（公開端點）', () => {
  it('都沒設：與 A 沒設時同一個形狀，沒有 login 這個鍵', async () => {
    const resp = await client.get('/api/home/media');
    expect(resp.status).toBe(200);
    expect(await resp.json()).toStrictEqual({ splash: null, banners: [], cards: { t1: null, training: null, plan: null } });
  });

  it('設了：cards.t1 與 login 各取啟用中排序最前的一張；廣告不在這一份裡', async () => {
    const token = await god();
    const card = (await (await upload('slot=card_t1&kind=image', JPG, 'image/jpeg', token)).json()).item;
    const login1 = (await (await upload('slot=login&kind=image', PNG, 'image/png', token)).json()).item;
    const login2 = (await (await upload('slot=login&kind=image', JPG, 'image/jpeg', token)).json()).item;
    await ad(token);
    await ad(token, 7);
    let body = await (await client.get('/api/home/media')).json();
    expect(body.cards.t1.id).toBe(card.id);
    expect(body.login.id).toBe(login1.id);
    expect(body.banners).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('promo-');
    expect(JSON.stringify(body)).not.toMatch(/"slot":"ad"/);
    // 第一張停用 → 換第二張；全部停用 → 沒有這個鍵（登入頁用內建的圖）
    await patch(login1.id, { active: false }, token);
    body = await (await client.get('/api/home/media')).json();
    expect(body.login.id).toBe(login2.id);
    await patch(login2.id, { active: false }, token);
    body = await (await client.get('/api/home/media')).json();
    expect('login' in body).toBe(false);
  });

  it('圖檔讀得到（B 只多掛 /media/home），不存在的 404、不落到 SPA', async () => {
    const { item } = await (await upload('slot=login&kind=image', PNG, 'image/png', await god())).json();
    const img = await client.get(item.url);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await client.get('/media/home/nope.jpg')).status).toBe(404);
    // B 沒有活動與示範片：其餘 /media 照舊不掛
    expect((await client.get('/media/activities/A001.mp4')).status).not.toBe(200);
  });

  it('刪掉素材，檔也一起刪', async () => {
    const token = await god();
    const id = await ad(token, 7);
    expect(homeFiles()).toHaveLength(1);
    expect((await client.request(`/api/admin/home-media/${id}`, { method: 'DELETE', headers: h(token) })).status).toBe(200);
    expect(homeFiles()).toEqual([]);
    expect(await promos('?c=jia')).toEqual([]);
  });
});

describe('掃碼報告頁拿不到廣告', () => {
  it('掃碼頁的資料端點不帶廣告（開不開 REPORT_SCAN_SPA 都一樣：不是 404 就是沒有 promo）', async () => {
    await ad(await god());
    const resp = await client.get('/api/r/' + 'a'.repeat(43));
    const text = await resp.text();
    expect(text).not.toContain('promo-');
    expect(text).not.toContain('/media/home/');
  });
});
