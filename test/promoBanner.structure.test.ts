import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { promoLinkProps } from '../src/components/PromoBanner';

/**
 * 廣告橫幅放在哪裡、不放在哪裡（客戶 12/21，ADR-0024）。
 *
 * 只給「家長登入後的評估面板」與「家長自己的報告頁」。掃碼頁（`/r/:token`，拿到連結的人都看得到）、
 * 後台的只讀報告、列印都不放 —— 那幾個地方畫的是同一個 `ReportBody`，所以廣告走插槽（`adSlot`），不寫在 `ReportBody` 裡面。
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

describe('廣告橫幅只在家長的評估面板與報告頁', () => {
  it('匯入它的只有 App.tsx 與 AnalysisReport.tsx', () => {
    const importers = walk(path.join(ROOT, 'src'))
      .filter(f => /from ['"][./]+(components\/)?PromoBanner['"]/.test(fs.readFileSync(f, 'utf8')))
      .map(f => path.relative(ROOT, f).replace(/\\/g, '/'))
      .sort();
    expect(importers).toEqual(['src/App.tsx', 'src/components/AnalysisReport.tsx']);
  });

  it('掃碼頁、後台的只讀報告、列印：不匯入、不給 adSlot、不問廣告端點', () => {
    for (const rel of [
      'src/components/ScanReportPage.tsx',
      'src/admin/panels/ParentsPanel.tsx',
      'src/admin/panels/ParentReportPrint.tsx',
    ]) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/PromoBanner|adSlot|\/api\/home\/promos/);
    }
  });

  it('ReportBody 自己不畫廣告：只有一個插槽，沒給就什麼都沒有', () => {
    const body = read('src/components/ReportBody.tsx');
    expect(body).not.toMatch(/PromoBanner|\/api\/home\/promos/);
    expect(body).toContain('adSlot?: React.ReactNode;');
    expect(body.match(/\{adSlot\}/g)).toHaveLength(1);
    // 客戶 12/21 標的位置：關聯圖下面、「接下来怎么做」上面（原本在二維碼卡下面）
    expect(body.indexOf('<AbilityLinksMap')).toBeLessThan(body.indexOf('{adSlot}'));
    expect(body.indexOf('{adSlot}')).toBeLessThan(body.indexOf("tr('接下来怎么做'"));
    expect(body.indexOf('{adSlot}')).toBeLessThan(body.indexOf('{takeawaySlot}'));
  });

  it('兩個地方都只在篩查系統、登入後才給', () => {
    expect(read('src/components/AnalysisReport.tsx')).toContain(`adSlot={PRODUCT.mode === 't1only' && loggedIn ? <PromoBanner place="report" /> : undefined}`);
    expect(read('src/App.tsx').match(/<AnalysisReport\s+loggedIn=\{Boolean\(userIdentity\)\}/g)).toHaveLength(2);
    expect(read('src/App.tsx')).toContain(`{PRODUCT.mode === 't1only' && userIdentity && <PromoBanner place="home" />}`);
  });
});

describe('廣告橫幅本身', () => {
  const src = read('src/components/PromoBanner.tsx');

  it('只在篩查系統問；問的是 /api/home/promos', () => {
    expect(src).toContain(`if (PRODUCT.mode !== 't1only') return;`);
    expect(src).toContain('/api/home/promos');
  });

  it('列印不印、角落標小小的「AD」（客戶 2026-12-21）', () => {
    expect(src).toMatch(/<aside[^>]*print:hidden/);
    expect(src).toMatch(/<span className="absolute left-1 top-1 [^"]*text-xs[^"]*">AD<\/span>/);
    expect(src).not.toContain(`tr('广告', 'Ad')`);
  });

  it('外面的網址另開分頁、帶 noopener noreferrer；站內路徑原地換頁；沒有連結就不是連結', () => {
    expect(promoLinkProps('https://example.com/x')).toEqual({ href: 'https://example.com/x', target: '_blank', rel: 'noopener noreferrer' });
    expect(promoLinkProps('/')).toEqual({ href: '/' });
    expect(promoLinkProps(null)).toBeNull();
  });

  it('id、class 不寫擋廣告外掛會擋的字樣', () => {
    // 只看 id 與 class 的字（aria-label 的「Advertisement」是給讀屏軟體的，不是選擇器）。
    const names = [...src.matchAll(/\b(?:id|className)=(?:"([^"]*)"|\{`([^`]*)`\})/g), ...src.matchAll(/const frame = '([^']*)'/g)].map(m => m[1] ?? m[2]);
    expect(names.length).toBeGreaterThan(3);
    for (const name of names) expect(name, name).not.toMatch(/(^|[\s-])(ad|ads|advert\w*|banner)([\s-]|$)/i);
  });

  it('不寫品牌名（進 B 的建置）', () => {
    expect(src).not.toContain('森心康');
  });
});
