import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
  const block = shell.slice(shell.indexOf('function AssistantQr()'), shell.indexOf('function AgeHome('));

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
