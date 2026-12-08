/**
 * Content-Security-Policy（2026-11-10 稽核）。家長端的通行證放在 localStorage，一段 XSS 就拿得走，
 * CSP 是那一層的保險。**分三步開**，避免一次把正式站弄壞：
 *
 * - `CSP_MODE` 不設／`off`：不送（照舊）。
 * - `report`：送 `Content-Security-Policy-Report-Only`，瀏覽器只回報、不擋；違規寫進日誌（`/api/csp-report`）。
 * - `enforce`：送 `Content-Security-Policy`，真的擋。看過一段時間 report 的日誌、確定沒有正常功能被擋才開。
 *
 * 來源照現況列（不放寬到 `*`）：
 * - 程式、字型、樣式表都是自己站上的（Vite 打包、字檔自己放；`index.html` 沒有 inline script）。
 * - `style-src 'unsafe-inline'`：React 的 `style={{…}}` 與伺服器畫的 HTML（掃碼報告舊版、後台匯出）用 inline 樣式。
 *   樣式注入能做的事比腳本小得多；腳本仍然只收自己站上的。
 * - 圖片：合作公司 LOGO、首頁素材的連結可以是任何 https 網址（`isAllowedAssetUrl`），QR 碼是 data URI，
 *   後台抽封面用 blob。
 * - 影音：`/media` 是自己站上的；後台上傳前在瀏覽器裡預覽用 blob；首頁短片連結可以是 https。
 */
import { createHash } from 'node:crypto';

export type CspMode = 'off' | 'report' | 'enforce';

export function readCspMode(raw: string | undefined): CspMode {
  const v = (raw ?? '').trim();
  if (v === '' || v === 'off' || v === '0') return 'off';
  if (v === 'report' || v === 'enforce') return v;
  throw new Error(`CSP_MODE="${raw}" is not recognised: use off, report or enforce`);
}

export const CSP_REPORT_PATH = '/api/csp-report';

export function cspDirectives(): Record<string, string[]> {
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', 'https:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
    'report-uri': [CSP_REPORT_PATH],
  };
}

/**
 * 一頁 HTML 裡每一段**內嵌** `<script>`（沒有 `src` 的）的 `'sha256-…'`，給 `script-src` 用。
 *
 * 成人篩查的作答頁是客戶的單頁 HTML（`ADHD/`、`PSY/`），程式整段寫在 `<script>` 裡，`script-src 'self'` 會把它擋掉；
 * 放 `'unsafe-inline'` 又等於沒有 CSP。改成只放行「檔案裡本來就有的那幾段」：內容一個位元組不同雜湊就不同，
 * 之後被注入的 script 不在名單上、跑不起來。頁面沒有 `onclick=` 這類內嵌事件、也不用 `eval`（`test/cspPages.test.ts` 釘住）。
 */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    // 瀏覽器先把換行正規化（CRLF、單獨的 CR → LF）才算雜湊；檔案是 CRLF 時照原文算會對不上、整段被擋
    // （2026-12-08 本機實測：`PSY/` 那一頁在 Windows 簽出是 CRLF）。
    const text = m[2].replace(/\r\n?/g, '\n');
    hashes.push(`'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`);
  }
  return hashes;
}

/**
 * 客戶單頁（`/assess/`、`/psych/`）自己的一份政策：同一組來源，`script-src` 多放行頁面裡那幾段內嵌 script 的雜湊；
 * 圖片只收自己站上的與 data／blob（頁面沒有外站圖；少一條把資料帶出去的路）。後台用 iframe 開這一頁看報告，
 * 這一頁讀得到後台通行證，所以它比外殼更需要這一層。
 */
export function clientPageCspDirectives(html: string): Record<string, string[]> {
  return {
    ...cspDirectives(),
    'script-src': ["'self'", ...inlineScriptHashes(html)],
    'img-src': ["'self'", 'data:', 'blob:'],
    'media-src': ["'self'"],
  };
}

/** 指令表 → 標頭的值。 */
export function cspHeaderValue(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}

/** 標頭的名字：`report` 只回報、`enforce` 真的擋。 */
export function cspHeaderName(mode: Exclude<CspMode, 'off'>): string {
  return mode === 'report' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
}

/** 一筆違規回報 → 日誌一行（只留指令、被擋的來源與頁面路徑；掃碼 token 與查詢字串不進日誌）。 */
export function summariseCspReport(body: unknown): string | null {
  const r = typeof body === 'object' && body !== null ? ((body as Record<string, unknown>)['csp-report'] ?? body) : null;
  if (typeof r !== 'object' || r === null) return null;
  const x = r as Record<string, unknown>;
  const directive = String(x['effective-directive'] ?? x['violated-directive'] ?? x.effectiveDirective ?? '').slice(0, 60);
  const blocked = String(x['blocked-uri'] ?? x.blockedURL ?? '').slice(0, 160);
  // 掃碼報告的 token 在路徑裡（`/r/<token>`），網址片段（`#code=`）瀏覽器不會送，查詢字串一律去掉
  const page = String(x['document-uri'] ?? x.documentURL ?? '').split(/[?#]/)[0].replace(/\/r\/[^/]+/, '/r/…').slice(0, 120);
  if (!directive) return null;
  return `${directive} blocked=${blocked || '(inline)'} page=${page}`;
}
