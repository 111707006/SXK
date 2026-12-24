/**
 * 兒少 ADHD（成人篩查平台的第三個模組，使用者 2026-12-13）：客戶的單頁 HTML《森心康家长评估系统》，原檔放在 `CHILD/`，
 * 一個位元組都不改。原檔要接它自己的後台（機構邀請、回收）；我們沒有那個後台，所以打開它自帶的
 * 「家长离线版」（`window.OFFLINE_FAMILY===true`），登入、存檔、只讀檢視由 `childBridge.js` 接到我們的伺服器
 * （同成人那兩頁：存進 `adhd_assessments`，`module = 'child'`，後台一起看）。
 *
 * 站上那一份跟原檔的差別：離線版開關的 `false` 換成 `true`；`<head>` 後面多一行 bridge；
 * `CHILD_TEXT_PATCHES` 那幾句字（使用者 2026-12-13：「離線版」「保存在當前瀏覽器」在我們站上不對，品牌字不出現在 arscreen）。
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
  { name: '各量表的判定（bridge 存分數摘要用）', text: 'window.Nodes = ' },
  { name: '舊版題庫（只讀檢視檢查舊資料用）', text: 'window.LEGACY_FORMS=' },
];

/** 原檔裡的開關，與換上去的值。 */
export const CHILD_OFFLINE_OFF = 'window.OFFLINE_FAMILY=false;';
export const CHILD_OFFLINE_ON = 'window.OFFLINE_FAMILY=true;';

/**
 * 換字（每一句在原檔要恰好出現一次，否則丟錯）。只換頁面外框與離線版的說明；
 * 量表題目、計分、出處（含《森心康…量表》這類量表名）一個字不動。
 */
export const CHILD_TEXT_PATCHES: readonly (readonly [from: string, to: string])[] = [
  // 模組的名字（客戶 2026-12-21 改名）：跟外殼的 `ADULT_PAGES.child.title` 同一句。
  ['<title>森心康 · 儿童注意力与学习评估</title>', '<title>儿少ADHD注意力与执行功能筛查</title>'],
  ['aria-label="森心康评估首页"', 'aria-label="评估首页"'],
  // 頁首（客戶 2026-12-21）：字標寫模組的名字，左邊那一塊綠色葉子圖示拿掉。字變長了，窄螢幕的排法在 `childBridge.js`。
  [
    '<span class="mark" aria-hidden="true"><i></i><b></b></span><span>森心康</span></button>',
    '<span>儿少ADHD注意力与执行功能筛查</span></button>',
  ],
  ['<b>森心康</b><span>儿童注意力与学习评估</span>', '<b>儿少ADHD注意力与执行功能筛查</b>'],
  // 首頁大標（客戶 2026-12-21 寫的字，沒有「ADHD」）。機構版的那兩個大標（`landing()`、家長入口）離線版走不到，不動。
  [
    ":'森心康 · 家长评估室')+'</div><h1>儿童注意力<br>与学习评估</h1>",
    ":'森心康 · 家长评估室')+'</div><h1>儿少注意力<br>与执行功能筛查</h1>",
  ],
  // 整體報告的標題跟著模組的名字（報告的內容、計分一個字不動）。
  ['<h1>儿童注意力与学习评估报告</h1>', '<h1>儿少ADHD注意力与执行功能筛查报告</h1>'],
  ["'森心康 · 家长离线版'", "'家长填写'"],
  ['<div class="eyebrow">森心康 · 家庭观察</div>', '<div class="eyebrow">家庭观察</div>'],
  ["'森心康_家庭评估_'", "'家庭评估_'"],
  [
    '在这台设备上填写量表并查看图示报告。进度保存在当前浏览器，完成后可打印报告或导出记录。',
    '填写量表并查看图示报告，可以分次完成。每完成一份量表，结果会保存到您的账号，之后可以再次查看。',
  ],
  [
    '请把 HTML 保存到设备，用浏览器打开。在同一位置用同一浏览器打开文件，可从“我的记录”继续。若要换设备，在记录中导出备份，再到另一台设备的“我的记录”导入。',
    '点击选项后，填写进度会保存在当前浏览器，用同一设备和浏览器可从“我的记录”继续。每完成一份量表，结果会保存到您的账号；换设备登录后，可在首页“我的结果”查看报告。',
  ],
  [
    "['保存或分享报告','打开整体报告，选择“打印 / 保存 PDF”即可留存结果。要向他人提供报告，可自行发送保存的 PDF。转发这个空白 HTML 文件，接收者可以在自己的设备上开始填写。']",
    "['再次查看报告','完成的结果保存在您的账号里。登录后，可在首页“我的结果”打开报告。']",
  ],
  // 整體報告最後的「打印 / 保存 PDF」拿掉（客戶 2026-12-24：ADHD、情緒兩邊都不要這顆）。
  ["btn('打印 / 保存 PDF','print')+(isParent()&&done.length", '(isParent()&&done.length'],
  [
    '本次记录保存在这个浏览器。共享设备上的其他使用者也可能看到，请按需导出备份、清除记录。',
    '填写进度保存在这个浏览器；每完成一份量表，结果会保存到您的账号。使用共享设备时，填完请回首页退出登录。',
  ],
  [
    '在这台设备上继续填写、查看报告或导入家庭交回的记录。',
    '继续填写或查看这台设备上的评估记录。已完成的结果也保存在您的账号里。',
  ],
];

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
  let text = sw.join(CHILD_OFFLINE_ON);
  for (const [from, to] of CHILD_TEXT_PATCHES) {
    const parts = text.split(from);
    if (parts.length !== 2) throw new Error(`兒少頁面要換的字不是恰好一個：${from.slice(0, 20)}…。客戶換版了？`);
    text = parts.join(to);
  }
  const head = text.split('<head>');
  if (head.length !== 2) throw new Error('兒少頁面的 <head> 不是恰好一個，不知道 bridge 插在哪裡。');
  return `${head[0]}<head>${childBridgeTag(bridgeVersion)}${head[1]}`;
}
