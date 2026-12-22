import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadApp, startTestApp, type TestClient } from './helpers/httpApp';

/**
 * 微信 H5 付款頁看 Referer 認網域，空的就拒絕（「商家参数格式有误」）。收款的只有專案 A：
 * 跨站送網域、不送路徑；B 照舊什麼都不送。
 */
async function clientFor(mode: string): Promise<TestClient> {
  process.env.APP_MODE = mode;
  vi.resetModules();
  return startTestApp(await loadApp());
}

const original = process.env.APP_MODE;
afterAll(() => {
  if (original === undefined) delete process.env.APP_MODE;
  else process.env.APP_MODE = original;
});

describe.each([
  ['full', 'strict-origin-when-cross-origin'],
  ['t1only', 'no-referrer'],
])('APP_MODE=%s', (mode, policy) => {
  let client: TestClient;
  beforeAll(async () => { client = await clientFor(mode); }, 60_000);
  afterAll(async () => { await client?.close(); });

  it(`Referrer-Policy 是 ${policy}`, async () => {
    const resp = await client.get('/api/db/status');
    expect(resp.headers.get('referrer-policy')).toBe(policy);
  });
});

/** 後台能填任意 https 網址的圖（QQ 相冊等防盜鏈圖床）：A 現在會送來源，圖要自己標不送，不然變破圖。 */
describe('可以是外站網址的圖自己標 no-referrer', () => {
  it.each([
    ['src/components/BrandMark.tsx', 'logoUrl'],
    ['src/components/CompanyBadge.tsx', 'badge.logoUrl'],
    ['src/admin/panels/CompanySettingsPanel.tsx', 'logo.trim()'],
    ['src/admin/panels/ActivitiesPanel.tsx', 'step.imageUrl.trim()'],
    ['src/components/training/ui.tsx', 'src'],
    ['src/components/training/DetailScreen.tsx', 'a.posterUrl'],
    ['src/components/training/LedoEntry.tsx', 'posterUrl'],
  ])('%s（%s）', (file, src) => {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const tags = [...text.matchAll(/<img\b[\s\S]*?\/>/g)].map(m => m[0]).filter(t => t.includes('src={') && t.includes(src));
    expect(tags.length).toBeGreaterThan(0);
    for (const t of tags) expect(t).toContain('referrerPolicy="no-referrer"');
  });
});
