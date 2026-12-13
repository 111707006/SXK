/**
 * 兒少 ADHD 的 DEMO（使用者 2026-12-13：「可以先上」）：客戶的單頁 HTML《森心康家长评估系统》，原檔放在 `CHILD/`，
 * 一個位元組都不改。原檔要接它自己的後台（機構邀請、回收）；我們沒有那個後台，所以打開它自帶的
 * 「家长离线版」（`window.OFFLINE_FAMILY===true`）：在這台裝置上填、看報告、列印或匯出，**不登入、不存到伺服器**。
 *
 * 原檔自己寫著 `window.OFFLINE_FAMILY=false;`：建置時只把這一個 `false` 換成 `true`，寫到 `dist/child/`；伺服器在 `/child/` 回。
 * 純函式，不碰檔案系統。之後要接登入與存檔，再比照 `bridge.js` 加。
 */

export const CHILD_PAGE_FILE = 'CHILD/森心康家长评估系统_20261213.html';
export const CHILD_PATH = '/child/';
export const CHILD_DIST_DIR = 'child';
/** 入口那張卡上的名字。 */
export const CHILD_PAGE_LABEL = '儿童注意力与学习评估';

/** 頁面原始碼裡要有的字（不執行頁面）。少了就是客戶換版了，建置與伺服器啟動都停。 */
export const CHILD_PAGE_PROBES: readonly { name: string; text: string }[] = [
  { name: '離線版判斷', text: 'const portable=window.OFFLINE_FAMILY===true;' },
  { name: '內嵌題庫', text: 'window.FORMS' },
];

/** 原檔裡的開關，與換上去的值。 */
export const CHILD_OFFLINE_OFF = 'window.OFFLINE_FAMILY=false;';
export const CHILD_OFFLINE_ON = 'window.OFFLINE_FAMILY=true;';

/** 原檔 → 站上那一份（只換開關那一個值，其他位元組不動）。 */
export function patchChildPage(original: string): string {
  const missing = CHILD_PAGE_PROBES.filter(p => !original.includes(p.text)).map(p => p.name);
  if (missing.length) throw new Error(`兒少頁面少了：${missing.join('、')}。客戶換版了？先看 src/adhd/childPage.ts。`);
  const parts = original.split(CHILD_OFFLINE_OFF);
  if (parts.length !== 2) throw new Error(`兒少頁面的離線版開關（${CHILD_OFFLINE_OFF}）不是恰好一個。客戶換版了？`);
  return parts.join(CHILD_OFFLINE_ON);
}
