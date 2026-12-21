import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startTestApp, loadApp, type TestClient } from './helpers/httpApp';

/**
 * 篩查系統（專案 B）沒開 `B_HOME_MEDIA`（ADR-0024）：跟這個開關出現之前一模一樣 —— 公開的兩支、圖檔目錄、
 * 後台那幾支都是 404，後台的形狀不帶 `siteMedia`。`HOME_MEDIA`（A 的開關）在 B 設了照舊不生效。
 * ⚠️ 必須在載入 `server.ts` 之前設定模式。
 */
process.env.APP_MODE = 't1only';
process.env.HOME_MEDIA = '1';
delete process.env.B_HOME_MEDIA;
process.env.SESSION_SECRET ||= 'test-session-secret-for-home-media-b-off';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sxk-home-media-b-off-'));
process.env.MEDIA_DIR = TMP;
fs.mkdirSync(path.join(TMP, 'home'), { recursive: true });
fs.writeFileSync(path.join(TMP, 'home', 'login-1-aaaaaaaa.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));

vi.mock('../src/admin/adminStore', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  const god = { id: 30, email: 'god@sxk.com', role: 'global_admin' as const, companyId: null, active: true, createdAt: null, passwordHash: bcrypt.hashSync('pw-god-123', 4) };
  return {
    isAvailable: () => true,
    async findAdminUserByEmail(email: string) {
      return email === god.email ? god : null;
    },
    async findAdminUserById(id: number) {
      return id === god.id ? god : null;
    },
    async listCompanies() {
      return [];
    },
  };
});

let client: TestClient;
let token: string;

beforeAll(async () => {
  client = await startTestApp(await loadApp());
  const resp = await client.postJson('/api/admin/login', { email: 'god@sxk.com', password: 'pw-god-123' });
  expect(resp.status).toBe(200);
  token = (await resp.json()).token;
});

afterAll(async () => {
  await client.close();
  fs.rmSync(TMP, { recursive: true, force: true });
});

describe('B_HOME_MEDIA 關著的篩查系統', () => {
  it.each(['/api/home/media', '/api/home/promos', '/api/home/promos?c=jia'])('公開端點 %s 是 404', async url => {
    expect((await client.get(url)).status).toBe(404);
  });

  it('圖檔目錄沒掛：檔在主機上也讀不到', async () => {
    const resp = await client.get('/media/home/login-1-aaaaaaaa.jpg');
    expect(resp.status).not.toBe(200);
    expect(resp.headers.get('content-type') ?? '').not.toContain('image/');
  });

  it('後台的首頁素材 404（讀、傳都是），一個檔都不寫', async () => {
    const h = { Authorization: `Bearer ${token}` };
    expect((await client.get('/api/admin/home-media', h)).status).toBe(404);
    const up = await client.request('/api/admin/home-media?slot=ad&kind=image', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', ...h }, body: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) });
    expect(up.status).toBe(404);
    expect(fs.readdirSync(path.join(TMP, 'home'))).toEqual(['login-1-aaaaaaaa.jpg']);
  });

  it('後台的形狀不帶 siteMedia（畫面不多那個分頁）', async () => {
    const me = await (await client.get('/api/admin/me', { Authorization: `Bearer ${token}` })).json();
    expect(me.shape.siteMedia).toBeUndefined();
  });
});
