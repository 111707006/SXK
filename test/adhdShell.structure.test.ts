import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adhdRouteVerdict } from '../src/adhd/routeGate';
import { isPrivateDistPath, spaFallbackVerdict } from '../src/security/staticGuard';

/**
 * 成人篩查平台外殼（`src/adhd/AdhdShell.tsx`）的結構檢查：不渲染，只看原始碼裡的字與 class
 *（外殼一載入就讀 `window`／`localStorage`，在 node 裡跑不起來；畫面另外用建置出來的頁面看過）。
 * 客戶 2026-12-21 那一輪標註的修改都在這裡留一條。
 */
const ROOT = join(__dirname, '..');
const shell = readFileSync(join(ROOT, 'src/adhd/AdhdShell.tsx'), 'utf8');

describe('外殼頁首（客戶 2026-12-21）', () => {
  it('回到「儿少／成人」選擇頁的鈕叫「回首页」（adhd.、psy. 共用同一顆）', () => {
    expect(shell).not.toContain('切换儿少');
    expect(shell).toMatch(/onClick=\{\(\) => pick\(null\)\}[^>]*>\s*回首页\s*<\/button>/);
    expect(shell.split('回首页').length - 1).toBe(1);
  });
});

describe('「添加医助」那一塊（客戶 2026-12-21：綠底白字）', () => {
  const start = shell.indexOf('function AssistantQr()');
  const block = shell.slice(start, shell.indexOf('</section>', start));

  it('整塊是主色綠底、白字', () => {
    expect(block).toMatch(/<section id="assistant-qr" className="[^"]*\bbg-brand-forest\b[^"]*\btext-white\b/);
    expect(block).toMatch(/<h2 className="[^"]*\btext-white\b[^"]*">\{ASSISTANT_QR_TITLE\}<\/h2>/);
    expect(block).not.toMatch(/text-brand-(?:forest|charcoal)/);
  });

  it('二維碼留在白色圓角底上（綠底上直接放會掃不到）', () => {
    expect(block).toMatch(/<img src=\{src\} alt="医助二维码" className="[^"]*\bbg-white\b[^"]*\bp-2/);
    expect(block).toMatch(/<img[^>]*\brounded-2xl\b/);
  });
});

describe('兒少 ADHD 模組的名字（客戶 2026-12-21）', () => {
  it('外殼頁首、登入卡、那一張卡、選擇頁「儿少」卡的副標都取 ADULT_PAGES 的 title，不另外寫死', async () => {
    const { ADULT_PAGES } = await import('../src/adhd/page');
    expect(ADULT_PAGES.child.title).toBe('儿少ADHD注意力与执行功能筛查');
    expect(shell).not.toContain('儿童注意力与学习评估');
    expect(shell).toContain('{ADULT_PAGES.child.title}');
    expect(shell).toContain('{copy.child ?? ADULT_PAGES[childModule].title}');
    expect(shell).toContain('const title = hostModule ? ADULT_PAGES[shown[0]].title : PLATFORM_TITLE;');
  });
});

describe('選擇頁兩張卡的副標（客戶 2026-12-21 第二輪）', () => {
  const copy = shell.slice(shell.indexOf('const AGE_HOME_COPY'), shell.indexOf("type AgeGroup = 'adult' | 'child';"));

  it('adhd.：成人卡寫「成人ADHD注意力与执行功能筛查」（取成人 ADHD 模組的 title，不另外寫死）', async () => {
    const { ADULT_PAGES } = await import('../src/adhd/page');
    expect(ADULT_PAGES.adhd.title).toBe('成人ADHD注意力与执行功能筛查');
    expect(copy).toContain('adhd: { title: AGE_HOME_TITLE, adult: ADULT_PAGES.adhd.title },');
    expect(shell).not.toContain("'成人注意力与执行功能筛查'");
  });

  it('psy.：兩張卡都只寫「情绪行为综合筛查」，不括號寫哪一版', () => {
    expect(copy).toContain("psych: { title: '情绪行为综合筛查', adult: '情绪行为综合筛查', child: '情绪行为综合筛查' },");
    expect(shell).not.toContain('（成人版）');
    expect(shell).not.toContain('儿童青少年版');
  });
});

describe('選擇頁兩張卡的圖（客戶 2026-12-21：白底、字在左、圖在右、白漸層到圖）', () => {
  const card = shell.slice(shell.indexOf('export const AGE_ART'), shell.indexOf('function AgeHome('));
  const home = shell.slice(shell.indexOf('function AgeHome('), shell.indexOf('export default function AdhdShell'));

  it('兩張圖是 public/age/ 底下的靜態檔，adhd.、psy. 共用（不看子網域）', () => {
    expect(card).toContain("{ child: '/age/child.jpg', adult: '/age/adult.jpg' }");
    expect(card).not.toMatch(/host|hostModule/);
    expect(home).toContain('<AgeCard group="child"');
    expect(home).toContain('<AgeCard group="adult"');
  });

  it('兒少那一張在 repo 裡，是 JPEG（取自客戶兒少頁內嵌的插圖）', () => {
    const file = join(ROOT, 'public/age/child.jpg');
    expect(existsSync(file)).toBe(true);
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
    // 內嵌的那一張原封不動取出來的：客戶頁面裡的 base64 解開就是這個檔。
    const page = readFileSync(join(ROOT, 'CHILD/森心康家长评估系统_20261213.html'), 'utf8');
    const m = /--assessment-illustration:url\('data:image\/jpeg;base64,([A-Za-z0-9+/=]+)'\)/.exec(page);
    expect(m).not.toBeNull();
    expect(Buffer.from(m![1], 'base64').equals(bytes)).toBe(true);
  });

  it('白底卡片；圖載不出來（成人那一張還沒補、404）就拿掉，剩原本的白卡', () => {
    expect(card).toMatch(/className="[^"]*\bbg-white\b/);
    expect(card).toContain("onError={() => setArt('missing')}");
    expect(card).toContain("{art !== 'missing' && (");
    // 載好才顯示：不閃破圖的圖示。
    expect(card).toContain("onLoad={() => setArt('ready')}");
    expect(card).toMatch(/art === 'ready' \? 'opacity-100' : 'opacity-0'/);
    // 白 → 透明的漸層蓋在圖上（字那一邊是白的）。
    expect(card).toMatch(/bg-gradient-to-r from-white\b[^"]*\bto-transparent\b/);
    // 純裝飾：讀屏不唸。
    expect(card).toContain('alt=""');
    expect(card).toContain('aria-hidden="true"');
  });

  it('adhd 這個程序放行 /age/*.jpg；檔案不在是 404，不是回首頁那一頁 HTML（<img> 的 onError 才會觸發）', () => {
    for (const p of ['/age/child.jpg', '/age/adult.jpg']) {
      expect(adhdRouteVerdict(p), p).toBe('pass');
      expect(isPrivateDistPath(p), p).toBe(false);
      expect(spaFallbackVerdict(p), p).toBe('not_found');
    }
  });
});
