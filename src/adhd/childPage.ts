/**
 * 兒少 ADHD（成人篩查平台的第三個模組，使用者 2026-12-13）：客戶的單頁 HTML《森心康家长评估系统》，原檔放在 `CHILD/`，
 * 一個位元組都不改。原檔要接它自己的後台（機構邀請、回收）；我們沒有那個後台，所以打開它自帶的
 * 「家长离线版」（`window.OFFLINE_FAMILY===true`），登入、存檔、只讀檢視由 `childBridge.js` 接到我們的伺服器
 * （同成人那兩頁：存進 `adhd_assessments`，`module = 'child'`，後台一起看）。
 *
 * 站上那一份跟原檔差兩處：離線版開關的 `false` 換成 `true`；`<head>` 後面多一行 bridge。
 * bridge 放在 `<head>`（不是 `</body>` 前）：頁面的程式一跑就讀本機紀錄，只讀檢視要趕在那之前把本機儲存換掉。
 * 純函式，不碰檔案系統。
 */

export const CHILD_PAGE_FILE = 'CHILD/森心康家长评估系统_20261213.html';
export const CHILD_PAGE_VERSION = '20261213';
export const CHILD_PATH = '/child/';
export const CHILD_BRIDGE_PATH = '/child/bridge.js';
export const CHILD_BRIDGE_FILE = 'src/adhd/childBridge.js';

/** 頁面原始碼裡要有的字（不執行頁面）：bridge 用到的東西。少了就是客戶換版了，建置與伺服器啟動都停。 */
export const CHILD_PAGE_PROBES: readonly { name: string; text: string }[] = [
  { name: '離線版判斷', text: 'const portable=window.OFFLINE_FAMILY===true;' },
  { name: '內嵌題庫', text: 'window.FORMS' },
  { name: 'Vault（本機紀錄）', text: 'return {id,load,save,download,read,normalize,takeWarnings' },
  { name: '本機紀錄的鍵', text: "prefix = 'sxk.family.records.v1.'" },
  { name: '備份的格式標記', text: "backupTag = 'sxk-family-assessment'" },
  { name: 'state（一開頁就讀本機紀錄）', text: "let state=Vault.load(),screen='home'" },
  { name: 'go（換頁）', text: 'function go(to){' },
  { name: '整體報告', text: 'function report(s){' },
];

/** 原檔裡的開關，與換上去的值。 */
export const CHILD_OFFLINE_OFF = 'window.OFFLINE_FAMILY=false;';
export const CHILD_OFFLINE_ON = 'window.OFFLINE_FAMILY=true;';

export function childBridgeTag(bridgeVersion: string): string {
  if (!/^[0-9a-f]{8,64}$/.test(bridgeVersion)) throw new Error(`bridge 版本格式不對：${bridgeVersion}`);
  return `<script src="${CHILD_BRIDGE_PATH}?v=${bridgeVersion}"></script>`;
}

/** 原檔 → 站上那一份。探針少一個、開關或 `<head>` 不是恰好一個都丟錯。 */
export function patchChildPage(original: string, bridgeVersion: string): string {
  const missing = CHILD_PAGE_PROBES.filter(p => !original.includes(p.text)).map(p => p.name);
  if (missing.length) throw new Error(`兒少頁面少了：${missing.join('、')}。客戶換版了？先看 ${CHILD_BRIDGE_FILE}。`);
  const sw = original.split(CHILD_OFFLINE_OFF);
  if (sw.length !== 2) throw new Error(`兒少頁面的離線版開關（${CHILD_OFFLINE_OFF}）不是恰好一個。客戶換版了？`);
  const head = sw.join(CHILD_OFFLINE_ON).split('<head>');
  if (head.length !== 2) throw new Error('兒少頁面的 <head> 不是恰好一個，不知道 bridge 插在哪裡。');
  return `${head[0]}<head>${childBridgeTag(bridgeVersion)}${head[1]}`;
}
