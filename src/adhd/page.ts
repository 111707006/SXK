/**
 * 成人 ADHD（`APP_MODE=adhd`）的作答與報告頁：客戶的單頁 HTML，換成我們的主色（`recolor.ts`，客戶 2026-12-02），
 * 再在 `</body>` 前插一行 script。
 *
 * 設計：`docs/specs/adhd-product-design.md` 第 3 節（2026-11-23）。客戶原檔放在 `ADHD/`，一個位元組都不改；
 * 我們加的東西全部在 `src/adhd/bridge.js`（登入、存檔、只讀檢視），這裡只負責把那一行插進去。
 *
 * 客戶換版：把新檔放進 `ADHD/`、改 `ADHD_PAGE_FILE`／`ADHD_PAGE_VERSION`。探針（`PAGE_PROBES`）是 bridge
 * 用到的全域變數；新版少了哪一個，`patchAdhdPage` 直接丟錯（建置與伺服器啟動都會停），不會靜靜壞掉。
 *
 * 純函式，不碰檔案系統：建置（`vite.config.ts`）與伺服器（`server.ts`，開發模式）各自讀檔再叫它。
 */

import { recolorPage } from './recolor';
import {
  CHILD_BRIDGE_FILE,
  CHILD_BRIDGE_PATH,
  CHILD_PAGE_FILE,
  CHILD_PAGE_PROBES,
  CHILD_PAGE_VERSION,
  CHILD_PATH,
  patchChildPage,
} from './childPage';

/**
 * 客戶頁面的版本。每一筆存檔都記這個值。
 *
 * 20261202：客戶 12/02 簡報《成人ADHD 修改》要的八處改字（報告頭的機構名、等級改「明显困扰／需要关注／正常范围」、
 * 「注意力相关」、拿掉重複的說明句、「下一步：安排深入评估」卡與「查看完整说明与资料来源」），**由我們照簡報改在
 * `ADHD/成人ADHD筛查版_20261202.html`**，原檔 20261111 留著對照。作答、計分、`casePayload()` 的形狀一行沒動。
 * 2026-12-29（使用者）：六題與 18 題題目裡的「多常」都改成「……的频率是？」，題意、選項、計分不變。
 */
export const ADHD_PAGE_VERSION = '20261202';

/** 站上用的那一份，相對於 repo 根目錄。 */
export const ADHD_PAGE_FILE = 'ADHD/成人ADHD筛查版_20261202.html';

/** bridge 的原始檔，相對於 repo 根目錄。 */
export const ADHD_BRIDGE_FILE = 'src/adhd/bridge.js';

/** 頁面在站上的位置。 */
export const ASSESS_PATH = '/assess/';
export const BRIDGE_PATH = '/assess/bridge.js';

/**
 * bridge 依賴的客戶頁面全域變數。每一條都是頁面原始碼裡的一段字（不執行頁面）。
 * 改這裡之前先看 bridge.js 用到了什麼。
 */
export const PAGE_PROBES: readonly { name: string; text: string }[] = [
  { name: 'APP（全域狀態，APP.d.s2 是報告結果）', text: 'var APP={' },
  { name: 'go（換頁）', text: 'function go(k){' },
  { name: 'casePayload（整份個案 JSON）', text: 'casePayload=function(){' },
  { name: 'loadCase（載入個案 JSON）', text: 'loadCase=function(raw){' },
  { name: 'resetCase（開新個案）', text: 'resetCase=function(){' },
  { name: '個案 JSON 的 system 標記', text: "system:'SXK-ADHD-SCREEN'" },
  { name: '報告頁區塊', text: 'id="st_s2"' },
  // bridge 換掉的兩句「只存在你的设备」（2026-12-02）：客戶換版改了這兩句，要重看新的字還對不對。
  { name: '報告「个案档只存在你的设备」', text: '个案档只存在你的设备；带去后续评估系统时导入即可。' },
  { name: '自動保存「仅保存在当前浏览器与设备」', text: '仅保存在当前浏览器与设备，请勿在共用设备上留存个人资料。' },
];

/**
 * 成人篩查平台的模組（使用者 2026-12-02：成人 ADHD 擴充成成人篩查平台，成人心理是第二個模組）。
 * 每個模組是一份客戶頁面＋自己的 bridge，掛在自己的路徑；存檔進同一張 `adhd_assessments`，以 `module` 欄分。
 */
export const ADULT_MODULES = ['adhd', 'psych', 'child', 'psych_child'] as const;
export type AdultModule = (typeof ADULT_MODULES)[number];

export interface AdultPage {
  module: AdultModule;
  /** 給人看的短名（後台的列表、篩選、導出，歷次結果那一行）。 */
  label: string;
  /** 受評者端的全名：外殼頁首、登入卡、那一張卡的標題（使用者 2026-12-13：成人 ADHD 要寫全）。 */
  title: string;
  /** 客戶原檔，相對於 repo 根目錄。 */
  file: string;
  /** 客戶頁面的版本，每一筆存檔都記這個值。 */
  version: string;
  bridgeFile: string;
  path: string;
  bridgePath: string;
  /** 建置時寫到 `dist/<distDir>/`。 */
  distDir: string;
  probes: readonly { name: string; text: string }[];
  /** 這一頁自己的組法（兒少：不換色、bridge 放在 `<head>`，`childPage.ts`）。不給＝換色＋`</body>` 前插 bridge。 */
  patch?: (original: string, bridgeVersion: string) => string;
  /** 換色之前先換的字（每一句在原檔要恰好出現一次，否則丟錯）。只給沒有 `patch` 的頁面用。 */
  textPatches?: readonly (readonly [from: string, to: string])[];
}

/**
 * 情緒行為綜合篩查量表·兒童青少年版（使用者 2026-12-17）：跟成人版同一套程式、題本不同，bridge 同一支（`psychBridge.js`）。
 * 探針同成人版，只差題本標記與報告最後「保存档案」鈕的寫法。
 */
const PSYCH_CHILD_PROBES: readonly { name: string; text: string }[] = [
  { name: 'c（目前的個案）', text: 'let c,birthParts' },
  { name: 'finish（交卷、切到報告）', text: 'function finish(){' },
  { name: 'load（載入個案 JSON）', text: 'function load(text){' },
  { name: 'resetState（開新個案）', text: 'function resetState(){' },
  { name: 'renderAll', text: 'function renderAll(' },
  { name: '個案 JSON 的 schema 標記', text: "schema:'SXK-PSY-12'" },
  { name: '兒童青少年版題本', text: '"kind":"child"' },
  { name: '報告區塊', text: 'id="s-report"' },
  { name: '頁尾「资料不会自动保存或上传」', text: '资料不会自动保存或上传；档案含个人与健康相关资料，请妥善保管。' },
  // 知情同意書 2026-12-21 起與成人版同一份（bridge 換掉 consentHtml）。
  { name: 'consentHtml（知情同意書）', text: 'function consentHtml(){' },
  { name: '打開同意書的對話框', text: "$('dlg').innerHTML=consentHtml()" },
  { name: '同意書的兩顆鈕', text: "if(a==='consentYes')" },
  { name: '「读取已保存的档案」', text: "<div class=\"minor\">'+btn('load','读取已保存的档案','textlink')+'</div>" },
  { name: '報告最後的「保存档案」', text: "btn('save','保存档案')" },
  { name: '「开始新的填写」的確認（bridge 換掉「先保存档案」那一句）', text: "confirm('开始新的填写会清空本页内容。需要保留请先「保存档案」。继续？')" },
];

/**
 * 情緒行為篩查兩版（成人、兒少）站上都要換的字（客戶 2026-12-21 第二輪）。兩份原檔是同一套程式，這幾句一字不差、各恰好一次。
 *
 * 1. **個案編號不給受評者看**：頁首那一格（`.codebox`）與報告右上角（`.rcode`）藏起來。編號照樣產生、照樣存
 *    （頁面的 `profileReady` 要 `c.code`、`drawTop` 要寫 `#code`，節點不能拿掉），所以只加一條 CSS；寫在頁面自己的
 *    `<style>` 裡，一開頁就是藏的（不等 bridge 載完才藏）、列印也藏（`!important` 蓋過原檔列印那條 `.rcode{display:block}`）。
 *    後台只讀（`?admin-view=`）照舊看得到：`psychBridge.js` 在 `<html>` 加 `sxk-staff`。
 * 2. **分數條沒填滿的那一段是白的**（原檔淡灰 #e6eae2）；「需要关注」那一列的底色照舊。
 * 3. 兒少那一版叫「儿少版」（原檔「儿童青少年版」）：`VER`（報告標題、同意書標題用它）、成人頁年齡不符時「请改用……」那一句。
 */
const PSYCH_SHARED_TEXT_PATCHES: readonly (readonly [from: string, to: string])[] = [
  [
    '.codebox{flex:none;text-align:right;',
    'html:not(.sxk-staff) .codebox,html:not(.sxk-staff) .rcode{display:none!important}.codebox{flex:none;text-align:right;',
  ],
  ['.sbar{height:11px;background:#e6eae2;', '.sbar{height:11px;background:#fff;'],
  ["const VER=adult?'成人版':'儿童青少年版';", "const VER=adult?'成人版':'儿少版';"],
  ['请改用儿童青少年版', '请改用儿少版'],
];

/** 成人版站上要換的字：只有兩版共用的那幾句。 */
export const PSYCH_TEXT_PATCHES: readonly (readonly [from: string, to: string])[] = PSYCH_SHARED_TEXT_PATCHES;

/**
 * 兒少版的各方面分級照成人版（客戶 2026-12-21 第二輪：「儿少结果同步成人版：部分关注…等」）。原檔每一列右邊的標籤寫的是
 * 作答用語（无／少部分／部分／大部分／一直，`d.level`）；成人版寫關注程度（常规关注／适度关注／进一步关注／重点关注：
 * 0–5、6–10、11–15、16–20 分，任一題達「大部分」以上至少適度關注）。這裡把成人原檔的 `ATTENTION`／`attention`／四色
 * `LEVEL_FILL`／`.lv` 的顏色原樣搬過來（測試拿成人原檔逐句比對），標籤與分數條改用它；欄寬照成人版（四個字比三個字寬）。
 *
 * **只改顯示**：計分（`domainData`）、哪幾列有底色與「需要关注的方面」列哪幾個（`state()` 的 `focus`：≥6 分或有一題
 * 「大部分」以上——恰好就是 `attention(d)>0`）、整體結論分幾級（`tier`）與建議、存檔的內容都沒動；
 * 總結裡的「重点关注」改成成人版的說法（最後三條），後台列表與導出的那一句跟著改（`psychPayload.ts`）。
 */
export const PSYCH_CHILD_GRADE_PATCHES: readonly (readonly [from: string, to: string])[] = [
  [
    "const LEVEL_FILL=['#a9c3a0','#e3cf9f','#c9a572','#a57c52','#6f4a30'];",
    "const ATTENTION=['常规关注','适度关注','进一步关注','重点关注'];" +
      'const attention=d=>Math.max(d.score>=16?3:d.score>=11?2:d.score>=6?1:0,d.high?1:0);' +
      "const LEVEL_FILL=['#a9c3a0','#d9bd8a','#a57c52','#6f4a30'];",
  ],
  ["const lv=i=>'<span class=\"lv h'+i+'\">'+LEVELS[i]+'</span>';", "const lv=i=>'<span class=\"lv h'+i+'\">'+ATTENTION[i]+'</span>';"],
  [
    "background:'+LEVEL_FILL[d.level]+'\"></i></div><b>'+d.score+'<small>/20</small></b>'+lv(d.level)+'</div>'",
    "background:'+LEVEL_FILL[attention(d)]+'\"></i></div><b>'+d.score+'<small>/20</small></b>'+lv(attention(d))+'</div>'",
  ],
  ["'</b>'+lv(d.level)+'</header>", "'</b>'+lv(attention(d))+'</header>"],
  [
    '.lv.h2{background:#dcc095;color:#3d2607}.lv.h3{background:#98704b;color:#fff}.lv.h4{background:#65412a;color:#fff}',
    '.lv.h2{background:#8a6140;color:#fff}.lv.h3{background:#5c3a24;color:#fff}',
  ],
  ['grid-template-columns:166px minmax(36px,1fr) 48px 58px;', 'grid-template-columns:166px minmax(36px,1fr) 48px 82px;'],
  ['.srow{grid-template-columns:minmax(0,1fr) 48px 58px}', '.srow{grid-template-columns:minmax(0,1fr) 48px 82px}'],
  ['.srow{grid-template-columns:140px minmax(36px,1fr) 42px 50px;', '.srow{grid-template-columns:140px minmax(36px,1fr) 42px 70px;'],
  // 總結的用字（使用者 2026-12-21 選「只改用字」）：每列有了真正的「重点关注」（16 分以上）之後，原檔總結把 6 分以上一律叫
  // 「重点关注」就對不上了，改成成人版的說法。分幾級、建議做什麼不動；`psychPayload.ts` 的 PSYCH_CHILD_TIERS 跟著改同一句。
  [
    "return ['目前各方面暂未达到重点关注程度','本次筛查没有需要重点关注的方面。",
    "return ['目前各方面暂时只需常规关注','本次筛查各方面暂时只需常规关注。",
  ],
  ["'方面需要重点关注，建议'", "'方面需要留意，建议'"],
  ['<h3>需要重点关注的方面</h3>', '<h3>需要关注的方面</h3>'],
];

/**
 * 兒少版站上要換的字：原檔寫了機構名「森核康」與「本机离线版」，同意書說「不会自动保存或上传」，
 * 在我們站上都不對（同兒少 ADHD，品牌字不出現在 arscreen）。量表題目、計分、報告內容一個字不動；
 * 頁尾後半那一句由 bridge 換（兩版共用 `psychBridge.js` 的 OLD_FOOTER）。
 * 客戶 2026-12-21 第二輪：這一版一律叫「儿少版」（網頁標題、頁首、頁尾；報告與同意書的標題見上面的 `VER`）。
 * 同意書 2026-12-21 起由 bridge 整份換成與成人版同一份；下面「资料与隐私」那一條留著，bridge 沒載到時頁面自己那一份也不說錯話。
 */
export const PSYCH_CHILD_TEXT_PATCHES: readonly (readonly [from: string, to: string])[] = [
  ...PSYCH_SHARED_TEXT_PATCHES,
  ...PSYCH_CHILD_GRADE_PATCHES,
  ['<title>森核康 · 情绪行为综合筛查量表（儿童青少年版）</title>', '<title>情绪行为综合筛查量表（儿少版）</title>'],
  [
    '<span class="seal">森</span><div class="who"><b>情绪行为综合筛查量表</b><span>森核康 · 儿童青少年版</span>',
    '<div class="who"><b>情绪行为综合筛查量表</b><span>儿少版</span>',
  ],
  ['<header class="rhead"><div><span>森核康</span><h1>', '<header class="rhead"><div><h1>'],
  // 報告最後的「打印报告／另存 PDF」拿掉（客戶 2026-12-24）；成人版原檔本來就沒有這一顆。
  ["btn('print','打印报告／另存 PDF','primary')+btn('save','保存档案')", "btn('save','保存档案')"],
  ['<footer>森核康 · 情绪行为综合筛查量表（儿童青少年版）（本机离线版）。', '<footer>情绪行为综合筛查量表（儿少版）。'],
  [
    "['资料与隐私','本页面不会自动保存或上传资料。只有按下「保存档案」时才会在本机生成文件，内容包含姓名、出生日期和健康相关信息，请妥善保管，只交给您同意的专业人员。法律法规另有规定，或涉及生命安全的紧急情况除外。']",
    "['资料与隐私','完成作答后，结果会保存到您登录的账号，内容包含姓名、出生日期和健康相关信息，登录后可以再次查看；平台仅限经授权的工作人员在必要范围内查看。法律法规另有规定，或涉及生命安全的紧急情况除外。']",
  ],
];

/**
 * 成人 ADHD 站上要換的字。客戶 2026-12-21：六題逐項卡上橘色的「需要关注」後面有一條淡黃底、紅色的「明显困扰」沒有。
 * 原因在原檔自己的 CSS：那一行的 class 是 `sr-answer-status warn`，撞到說明框用的通用規則
 * `.warn{background:#FDF6EC;border-left-color:var(--gold)}`（`hit`／`clear` 沒有同名的通用規則）。這裡把底色蓋回透明。
 */
export const ADHD_TEXT_PATCHES: readonly (readonly [from: string, to: string])[] = [
  // 客戶 2026-12-21 第二輪：頁首與網頁標題改成全名（＝外殼用的 `ADULT_PAGES.adhd.title`，測試比對）；副標「依序填写四页…」照舊。
  ['<title>成人 ADHD 筛查版</title>', '<title>成人ADHD注意力与执行功能筛查</title>'],
  ['<h1>成人 ADHD 筛查版</h1>', '<h1>成人ADHD注意力与执行功能筛查</h1>'],
  ['.sr-answer-status.warn{color:#c26a00;font-weight:700}', '.sr-answer-status.warn{color:#c26a00;font-weight:700;background:transparent}'],
  // 「打印这份报告」不給按（客戶 2026-12-24）。只藏不刪：頁面自己的程式一開頁就對 #btnPrint2 掛事件，節點不在會整頁停住。
  ['type="button" id="btnPrint2">', 'type="button" id="btnPrint2" style="display:none">'],
];

export const ADULT_PAGES: Record<AdultModule, AdultPage> = {
  adhd: {
    module: 'adhd',
    label: '成人 ADHD 筛查',
    title: '成人ADHD注意力与执行功能筛查',
    file: ADHD_PAGE_FILE,
    version: ADHD_PAGE_VERSION,
    bridgeFile: ADHD_BRIDGE_FILE,
    path: ASSESS_PATH,
    bridgePath: BRIDGE_PATH,
    distDir: 'assess',
    probes: PAGE_PROBES,
    textPatches: ADHD_TEXT_PATCHES,
  },
  // 情緒行為綜合篩查量表（成人版），客戶 2026-12-02 給的第 4 版。
  psych: {
    module: 'psych',
    label: '情绪行为综合筛查',
    title: '情绪行为综合筛查',
    file: 'PSY/情绪行为综合筛查量表_成人版_4.html',
    version: 'SXK-PSY-12-v2-4',
    bridgeFile: 'src/adhd/psychBridge.js',
    path: '/psych/',
    bridgePath: '/psych/bridge.js',
    distDir: 'psych',
    probes: [
      { name: 'c（目前的個案）', text: 'let c,birthParts' },
      { name: 'finish（交卷、切到報告）', text: 'function finish(){' },
      { name: 'load（載入個案 JSON）', text: 'function load(text){' },
      { name: 'resetState（開新個案）', text: 'function resetState(){' },
      { name: 'renderAll', text: 'function renderAll(' },
      { name: '個案 JSON 的 schema 標記', text: "schema:'SXK-PSY-12'" },
      { name: '成人版題本', text: '"kind":"adult"' },
      { name: '報告區塊', text: 'id="s-report"' },
      // bridge 換掉的頁尾「不会自动保存或上传」（2026-12-02，§9.1）：客戶換版改了這句，要重看新的字還對不對。
      { name: '頁尾「资料不会自动保存或上传」', text: '资料不会自动保存或上传；档案含个人与健康相关资料，请妥善保管。' },
      // 知情同意書整份換成客戶 2026-12-05 的成人版（§9.1 第 4 項）：bridge 換掉 consentHtml，對話框與兩顆鈕照原檔的接法。
      { name: 'consentHtml（知情同意書）', text: 'function consentHtml(){' },
      { name: '打開同意書的對話框', text: "$('dlg').innerHTML=consentHtml()" },
      { name: '同意書的兩顆鈕', text: "if(a==='consentYes')" },
      // 藏起來的兩顆鈕（2026-12-05）：CSS 認 data-action，客戶換了動作名就藏不住。
      { name: '「读取已保存的档案」', text: "<div class=\"minor\">'+btn('load','读取已保存的档案','textlink')+'</div>" },
      { name: '報告最後的「保存档案」', text: "btn('save','保存档案','primary')" },
      { name: '「开始新的填写」的確認（bridge 換掉「先保存档案」那一句）', text: "confirm('开始新的填写会清空本页内容。需要保留请先「保存档案」。继续？')" },
    ],
    textPatches: PSYCH_TEXT_PATCHES,
  },
  // 兒少 ADHD（使用者 2026-12-13）：沒有自己的子網域，從 `adhd.` 的「儿少／成人」選擇頁進（`AdhdShell.tsx`）。
  child: {
    module: 'child',
    label: '儿少 ADHD 筛查',
    // 客戶 2026-12-21 改名（原「儿童注意力与学习评估」）；兒少頁的 <title> 是同一句（`CHILD_TEXT_PATCHES`，測試比對）。
    title: '儿少ADHD注意力与执行功能筛查',
    file: CHILD_PAGE_FILE,
    version: CHILD_PAGE_VERSION,
    bridgeFile: CHILD_BRIDGE_FILE,
    path: CHILD_PATH,
    bridgePath: CHILD_BRIDGE_PATH,
    distDir: 'child',
    probes: CHILD_PAGE_PROBES,
    patch: patchChildPage,
  },
  // 情緒行為綜合篩查量表（兒童青少年版，6–18 歲），客戶 2026-12-17。沒有自己的子網域，從 `psy.` 的「儿少／成人」選擇頁進。
  psych_child: {
    module: 'psych_child',
    label: '儿少情绪行为筛查',
    // 客戶 2026-12-21 第二輪：「儿童青少年版」一律叫「儿少版」。
    title: '情绪行为综合筛查（儿少版）',
    file: 'PSY/情绪行为综合筛查量表_儿童青少年版_20261217.html',
    version: 'SXK-PSY-12-v2-child-20261217',
    bridgeFile: 'src/adhd/psychBridge.js',
    path: '/psych-child/',
    bridgePath: '/psych-child/bridge.js',
    distDir: 'psych-child',
    probes: PSYCH_CHILD_PROBES,
    textPatches: PSYCH_CHILD_TEXT_PATCHES,
  },
};

/** 子網域的「儿少」那一版（`VITE_ADHD_AGE_HOME` 開著時，子網域先選儿少／成人）。 */
export const CHILD_MODULE_OF: Partial<Record<AdultModule, AdultModule>> = { adhd: 'child', psych: 'psych_child' };

/** 兒少的模組（開關關著時，哪裡都不列）。 */
export const CHILD_MODULES: readonly AdultModule[] = ['child', 'psych_child'];


/**
 * 子網域 → 這個入口只顯示哪一個模組（使用者 2026-12-02：「子網域你決定」）。看網址的第一段：
 * - `adhd.` 開頭 → 成人 ADHD（`adhd.sxkscreen.com`、之後的 `adhd.arscreen.cn`）
 * - `psy.` 開頭 → 成人心理（`psy.sxkscreen.com`、之後的 `psy.arscreen.cn`）
 * - `adhd-child.` 等四個 → 儿少或成人那一份（`AGE_SUBDOMAINS`）
 * - 其他（`arscreen.cn`、本機）→ `null`：成人篩查平台總入口，全部模組都列。
 * 只決定外殼先給哪一張卡；帳號、資料、後台在每個網址都一樣。
 */
export const MODULE_SUBDOMAINS: Record<string, AdultModule> = { adhd: 'adhd', psy: 'psych' };

/**
 * 儿少、成人各自的網址（使用者 2026-12-25：「儿少跟成人可以做分网址吗」）。網址已經決定是哪一份，所以不出「儿少／成人」
 * 選擇頁，也沒有回選擇頁的「回首页」。`adhd.`／`psy.` 照舊先選。帳號、資料、後台同一套。順序就是後台列連結的順序。
 */
export const AGE_SUBDOMAINS: Record<string, { module: AdultModule; label: string }> = {
  'adhd-child': { module: 'child', label: '儿少 ADHD 筛查' },
  'adhd-adult': { module: 'adhd', label: '成人 ADHD 筛查' },
  'psy-child': { module: 'psych_child', label: '儿少情绪行为筛查' },
  'psy-adult': { module: 'psych', label: '成人情绪行为筛查' },
};

function firstLabel(hostname: string): string {
  return hostname.toLowerCase().split('.')[0];
}

/** 這個網址已經指定了儿少或成人（`adhd-child.` 那四個）→ 那一個模組；其他 `null`。 */
export function ageModuleForHost(hostname: string): AdultModule | null {
  const first = firstLabel(hostname);
  return Object.hasOwn(AGE_SUBDOMAINS, first) ? AGE_SUBDOMAINS[first].module : null;
}

export interface AdultEntryLink {
  /** 給人看的名字（後台「进站连结」那一格）。 */
  label: string;
  url: string;
  /** 下載二維碼的檔名用（只有英數與連字號）。 */
  code: string;
}

/**
 * 合作公司的進站連結，每個模組一條（使用者 2026-12-03：「没有得选 ADHD 还是情绪，产生的链接都是 ADHD 的」）。
 * 後台開在哪個網址都一樣：`adhd.sxkscreen.com`／`psy.sxkscreen.com` 都換成兩條子網域連結；
 * `arscreen.cn` 這種沒有子網域的在前面加。本機與 IP 沒有子網域可換，回總入口一條。
 * `ageHosts`（建置期開關 `VITE_SCREENING_AGE_HOSTS`）開著就改給儿少、成人各自的四條；四個網址的解析與證書好了才開。
 */
export function adultEntryLinks(origin: string, slug: string, ageHosts = false): AdultEntryLink[] {
  const u = new URL(origin);
  const host = u.hostname.toLowerCase();
  const port = u.port ? `:${u.port}` : '';
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || host.endsWith('.localhost')) {
    return [{ label: '成人筛查平台', url: `${u.protocol}//${u.host}/?c=${slug}`, code: slug }];
  }
  const [first, ...rest] = host.split('.');
  // 後台開在 www.arscreen.cn 也一樣：www 不算網域的一段（2026-12-08，換到 arscreen.cn）。
  const base = moduleForHost(host) || first === 'www' ? rest.join('.') : host;
  const entries = ageHosts
    ? Object.entries(AGE_SUBDOMAINS).map(([sub, e]) => ({ sub, label: e.label }))
    : Object.entries(MODULE_SUBDOMAINS).map(([sub, module]) => ({ sub, label: ADULT_PAGES[module].label }));
  return entries.map(({ sub, label }) => ({
    label,
    url: `${u.protocol}//${sub}.${base}${port}/?c=${slug}`,
    code: `${slug}-${sub}`,
  }));
}

/**
 * 子網域的網頁標題（2026-12-17）：建置只寫得出一個靜態 `<title>`（ADHD 的），`psy.` 的分享卡與開頁那一下會顯示成 ADHD。
 * 伺服器回 index.html 時照這個換掉；`null`＝照建置寫的（`adhd.`、總入口）。儿少、成人各自的網址寫那一份的全名。
 */
export function documentTitleForHost(hostname: string): string | null {
  const fixed = ageModuleForHost(hostname);
  if (fixed) return ADULT_PAGES[fixed].title;
  return moduleForHost(hostname) === 'psych' ? ADULT_PAGES.psych.title : null;
}

export function moduleForHost(hostname: string): AdultModule | null {
  const first = firstLabel(hostname);
  return ageModuleForHost(hostname) ?? (Object.hasOwn(MODULE_SUBDOMAINS, first) ? MODULE_SUBDOMAINS[first] : null);
}

/** 插進去的那一段（前後各一個換行，原檔其他位元組不動）。 */
export function bridgeTag(bridgeVersion: string, bridgePath: string = BRIDGE_PATH): string {
  if (!/^[0-9a-f]{8,64}$/.test(bridgeVersion)) throw new Error(`bridge 版本格式不對：${bridgeVersion}`);
  return (
    `<!-- SXK：登入與存檔（bridge）；客戶原檔除了換色其餘不改 -->\n` +
    `<script src="${bridgePath}?v=${bridgeVersion}"></script>\n`
  );
}

/** 原檔 → 站上那一份（換色＋bridge 那一行）。探針少一個、`</body>` 不是恰好一個都丟錯。 */
export function patchPage(page: AdultPage, original: string, bridgeVersion: string): string {
  if (page.patch) return page.patch(original, bridgeVersion);
  const missing = page.probes.filter(p => !original.includes(p.text)).map(p => p.name);
  if (missing.length) {
    throw new Error(`客戶${page.label}頁面少了 bridge 依賴的東西：${missing.join('、')}。客戶換版了？先看 ${page.bridgeFile}。`);
  }
  let text = original;
  for (const [from, to] of page.textPatches ?? []) {
    const parts = text.split(from);
    if (parts.length !== 2) throw new Error(`客戶${page.label}頁面要換的字不是恰好一個：${from.slice(0, 24)}…。客戶換版了？`);
    text = parts.join(to);
  }
  const html = recolorPage(text);
  const at = html.indexOf('</body>');
  if (at < 0 || html.indexOf('</body>', at + 1) >= 0) {
    throw new Error(`客戶${page.label}頁面的 </body> 不是恰好一個，不知道插在哪裡。`);
  }
  return html.slice(0, at) + bridgeTag(bridgeVersion, page.bridgePath) + html.slice(at);
}

export function patchAdhdPage(original: string, bridgeVersion: string): string {
  return patchPage(ADULT_PAGES.adhd, original, bridgeVersion);
}
