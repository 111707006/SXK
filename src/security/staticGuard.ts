/**
 * `dist/` 這個目錄同時放了**前端的檔**與**伺服器自己的那一包**（`server.cjs`、`server.cjs.map`，見 package.json 的 build）。
 * `express.static(dist)` 不分這兩種：2026-12-08 實測三個站都能不登入下載 `/server.cjs`（2.4 MB）與
 * `/server.cjs.map`（5.4 MB，等於整份後端原始碼）。這裡是擋那一類檔的規則，以及 SPA 兜底該不該回首頁。
 *
 * 純函式，`server.ts` 的 `startServer()` 用；測試在 `test/staticGuard.test.ts`。
 */

/** 路徑的最後一段（不含查詢字串；`req.path` 本來就不含）。 */
function lastSegment(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

/**
 * `dist/` 裡**不該被瀏覽器拿到**的東西：
 * - 伺服器那一包與它的 sourcemap（`server.cjs`、`server.cjs.map`，連同日後可能的 `server.*`）；
 * - 任何 `.map`（前端現在不產 sourcemap；哪天誤開了也不外流）；
 * - 點開頭的檔或目錄（`.env`、`.git/…`），只放行 ACME 與微信等驗證用的 `/.well-known/`。
 */
export function isPrivateDistPath(path: string): boolean {
  const lower = path.toLowerCase();
  const segments = lower.split('/').filter(Boolean);
  if (segments.some((s, i) => s.startsWith('.') && !(i === 0 && s === '.well-known'))) return true;
  const last = lastSegment(lower);
  if (last.endsWith('.map')) return true;
  return segments.length === 1 && /^server\.[a-z0-9.]+$/.test(last);
}

/**
 * 靜態檔沒找到、落到 SPA 兜底時：這個路徑像不像「一頁」。
 *
 * 像一頁（最後一段沒有副檔名：`/`、`/admin`、`/handoff`、`/r/<token>`）→ 回 `index.html`，由前端路由接手。
 * 像一個檔（`/robots.txt`、`/favicon.ico`、`/foo.js`）→ 404。以前一律回首頁＋200：掃描器與監控看到的是
 * 「這個檔存在」，瀏覽器把一頁 HTML 當 JS／圖片載入也不報錯，只是壞得很安靜。
 */
export function spaFallbackVerdict(path: string): 'spa' | 'not_found' {
  const last = lastSegment(path);
  // 結尾是斜線（目錄）或沒有點 → 一頁
  if (last === '' || !last.includes('.')) return 'spa';
  return 'not_found';
}
