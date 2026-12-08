import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { adultEntryLinks } from '../src/adhd/page';

describe('成人篩查平台的進站連結（每個模組一條，2026-12-03）', () => {
  it('後台開在 adhd 或 psy 子網域，都給兩條子網域連結', () => {
    for (const origin of ['https://adhd.sxkscreen.com', 'https://psy.sxkscreen.com']) {
      expect(adultEntryLinks(origin, 'sxk')).toEqual([
        { label: '成人 ADHD 筛查', url: 'https://adhd.sxkscreen.com/?c=sxk', code: 'sxk-adhd' },
        { label: '情绪行为综合筛查', url: 'https://psy.sxkscreen.com/?c=sxk', code: 'sxk-psy' },
      ]);
    }
  });

  it('沒有子網域的網域在前面加', () => {
    expect(adultEntryLinks('https://www.arscreen.cn', 'a').map(l => l.url)).toEqual([
      'https://adhd.arscreen.cn/?c=a',
      'https://psy.arscreen.cn/?c=a',
    ]);
    expect(adultEntryLinks('https://arscreen.cn', 'a').map(l => l.url)).toEqual([
      'https://adhd.arscreen.cn/?c=a',
      'https://psy.arscreen.cn/?c=a',
    ]);
  });

  it('本機與 IP 沒有子網域可換，回總入口一條（埠照留）', () => {
    expect(adultEntryLinks('http://localhost:8080', 'demo-unit')).toEqual([
      { label: '成人筛查平台', url: 'http://localhost:8080/?c=demo-unit', code: 'demo-unit' },
    ]);
    expect(adultEntryLinks('http://127.0.0.1:5002', 'x')).toHaveLength(1);
  });

  it('合作公司分頁在成人平台走這一支', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/admin/panels/CompaniesPanel.tsx'), 'utf8');
    expect(src).toMatch(/PRODUCT\.mode === 'adhd' \?[\s\S]*adultEntryLinks\(origin, c\.slug\)/);
  });
});
