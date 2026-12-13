import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHILD_OFFLINE_OFF, CHILD_OFFLINE_ON, CHILD_PAGE_FILE, CHILD_PAGE_PROBES, patchChildPage } from '../src/adhd/childPage';

const original = readFileSync(join(__dirname, '..', CHILD_PAGE_FILE), 'utf8');

describe('兒少 DEMO 頁面（src/adhd/childPage.ts）', () => {
  it('客戶原檔有離線版開關與內嵌題庫', () => {
    for (const p of CHILD_PAGE_PROBES) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('只把離線版開關換成 true，其他位元組不動', () => {
    const patched = patchChildPage(original);
    expect(patched).not.toContain(CHILD_OFFLINE_OFF);
    expect(patched.replace(CHILD_OFFLINE_ON, CHILD_OFFLINE_OFF)).toBe(original);
    // 開關要在頁面讀它之前。
    expect(patched.indexOf(CHILD_OFFLINE_ON)).toBeLessThan(patched.indexOf('window.OFFLINE_FAMILY===true'));
  });

  it('客戶換版少了開關就丟錯，不靜靜掛一個要後台的版本', () => {
    expect(() => patchChildPage(original.replace('window.OFFLINE_FAMILY===true', 'false'))).toThrow(/離線版判斷/);
    expect(() => patchChildPage(original.replace(CHILD_OFFLINE_OFF, ''))).toThrow(/不是恰好一個/);
  });

  it('頁面不載入外站的程式、樣式或圖', () => {
    expect(original).not.toMatch(/<(?:script|link|img|iframe)[^>]+(?:src|href)="https?:/);
  });
});
