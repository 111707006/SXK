import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';
import { adhdRouteVerdict } from '../src/adhd/routeGate';

/** ⚠️ 必須在載入 `server.ts` 之前設定。 */
process.env.APP_MODE = 'adhd';

/**
 * 成人 ADHD（`APP_MODE=adhd`）：白名單以外的路徑在這個程序裡不存在（404），A、B 的端點一支都拿不到；
 * `/assess/` 回客戶頁面＋bridge 那一行。設計 `docs/specs/adhd-product-design.md` 第 2.1、3 節。
 */
describe('APP_MODE=adhd 的路由', () => {
  let client: TestClient;
  beforeAll(async () => {
    client = await startTestApp(await loadApp());
  });
  afterAll(async () => {
    await client?.close();
  });

  it.each([
    '/api/report',
    '/api/db/load',
    '/api/report-config',
    '/api/report-link',
    '/api/specialists',
    '/api/expert-booking',
    '/api/t2/plan',
    '/api/unlocks',
    '/api/payment/status',
    '/api/handoff/config',
    '/api/home/config',
    '/api/legal',
    '/api/r/abc',
  ])('GET %s 是 404', async path => {
    const res = await client.get(path);
    expect(res.status).toBe(404);
  });

  it('GET /api/wecom-qr 開著（「添加医助」二維碼，2026-12-13）：只回一個圖片網址或 null', async () => {
    const res = await client.get('/api/wecom-qr');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['url']);
    expect(body.url === null || String(body.url).startsWith('/media/wecom/')).toBe(true);
  });

  it.each(['/api/report', '/api/db/save', '/api/expert-booking', '/api/handoff/start', '/internal/handoff/redeem', '/partner/fitness/redeem'])(
    'POST %s 是 404',
    async path => {
      const res = await client.postJson(path, {});
      expect(res.status).toBe(404);
    },
  );

  it('掃碼報告 /r/:token 是 404', async () => {
    expect((await client.get('/r/abcdef')).status).toBe(404);
  });

  it('登入、資料庫狀態、合作單位 LOGO 放行（不是白名單擋的 404）', async () => {
    expect((await client.get('/api/db/status')).status).toBe(200);
    // 沒帶手機號 → 端點自己回 400，代表有走到端點
    expect((await client.postJson('/api/auth/sms/request', {})).status).toBe(400);
    expect((await client.get('/api/company-brand')).status).not.toBe(404);
  });

  it('/child/ 回兒少頁（離線版開關是 true、<head> 後有 bridge），/child 轉到 /child/', async () => {
    const res = await client.get('/child/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('window.OFFLINE_FAMILY=true;');
    expect(html).not.toContain('window.OFFLINE_FAMILY=false;');
    expect(html).toMatch(/<head><script src="\/child\/bridge\.js\?v=[0-9a-f]{12}"><\/script>/);
    const js = await client.get('/child/bridge.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toMatch(/javascript/);
    const bare = await client.request('/child', { redirect: 'manual' });
    expect(bare.status).toBe(302);
    expect(bare.headers.get('location')).toBe('/child/');
  });

  it('/assess/ 回客戶頁面，</body> 前多一行 bridge', async () => {
    const res = await client.get('/assess/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('<h1>成人ADHD注意力与执行功能筛查</h1>');
    expect(html).not.toContain('成人 ADHD 筛查版');
    expect(html).toMatch(/<script src="\/assess\/bridge\.js\?v=[0-9a-f]{12}"><\/script>\n<\/body>/);
  });

  it('/assess 轉到 /assess/ 並保留查詢字串', async () => {
    const res = await client.request('/assess?view=3', { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/assess/?view=3');
  });

  it('/psych/ 回成人心理頁面，</body> 前多一行它自己的 bridge', async () => {
    const res = await client.get('/psych/');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('情绪行为综合筛查量表');
    expect(html).toMatch(/<script src="\/psych\/bridge\.js\?v=[0-9a-f]{12}"><\/script>\n<\/body>/);
    const js = await client.get('/psych/bridge.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toMatch(/javascript/);
    expect(await js.text()).toContain("var MODULE = CHILD ? 'psych_child' : 'psych'");
  });

  it('/psych-child/ 回兒少版，品牌字與「本机离线版」換掉，</body> 前多一行它自己的 bridge', async () => {
    const res = await client.get('/psych-child/');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<title>情绪行为综合筛查量表（儿少版）</title>');
    expect(html).not.toContain('儿童青少年版');
    expect(html).not.toContain('森核康');
    expect(html).not.toContain('离线版');
    expect(html).not.toContain('本页面不会自动保存或上传资料');
    expect(html).toMatch(/<script src="\/psych-child\/bridge\.js\?v=[0-9a-f]{12}"><\/script>\n<\/body>/);
    const js = await client.get('/psych-child/bridge.js');
    expect(js.status).toBe(200);
    expect(await js.text()).toContain("location.pathname.indexOf('/psych-child/') === 0");
  });

  it('/assess/bridge.js 是 JS', async () => {
    const res = await client.get('/assess/bridge.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/javascript/);
  });
});

describe('adhdRouteVerdict', () => {
  it.each([
    ['/api/auth/sms/verify', 'pass'],
    ['/api/adhd/assessments', 'pass'],
    ['/api/admin/me', 'pass'],
    ['/api/admin', 'pass'],
    ['/api/wecom-qr', 'pass'],
    ['/api/wecom-qr/x', 'not_found'],
    ['/api/administrator', 'not_found'],
    ['/api/adhd', 'not_found'],
    ['/api/report', 'not_found'],
    ['/api', 'not_found'],
    ['/r/x', 'not_found'],
    ['/internal/handoff/redeem', 'not_found'],
    ['/partner/fitness/redeem', 'not_found'],
    ['/partner', 'not_found'],
    ['/', 'pass'],
    ['/admin', 'pass'],
    ['/assess/', 'pass'],
  ])('%s → %s', (path, verdict) => {
    expect(adhdRouteVerdict(path)).toBe(verdict);
  });
});
