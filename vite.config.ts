import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {BRAND_FONT_CSS_HREF, BRAND_FONT_DIR, BRAND_FONT_VERSION} from './src/brandFont';
import {buildSiteFont} from './scripts/font/siteFont';
import {WORDING_1022} from './src/wording1022';

/**
 * 在建置開始前就擋下無法辨識的 VITE_APP_MODE。
 *
 * `src/productConfig.ts` 的 `resolveMode()` 也會擋，但那是在瀏覽器裡執行的 ——
 * 打錯字的建置會照常成功，直到使用者開啟頁面才變成空白畫面。
 * 交付給合作公司的產物必須在建置階段就發現錯誤，所以這裡再擋一次。
 */
function assertValidAppMode() {
  const raw = process.env.VITE_APP_MODE;
  if (raw === undefined || raw === '' || raw === 'full' || raw === 't1only' || raw === 'adhd') return;
  throw new Error(
    `VITE_APP_MODE 的值無法辨識: ${JSON.stringify(raw)}。\n` +
    `只接受 'full'（專案 A，含深度評估與付費）、't1only'（專案 B，止於聯繫專家）或 'adhd'（成人 ADHD）。\n` +
    `未設定時視為 'full'。`
  );
}

/**
 * Ledo 版的建置期開關（`VITE_UI_LEDO`，見 `src/productConfig.ts` 的 `features.ledo`）。
 * 不設＝照產品的預設（A 開、B 關）；只收 `1`／`0`，打錯字的建置起不來 —— 不然會靜靜建出另一個版面。
 */
function assertValidUiLedo() {
  const raw = process.env.VITE_UI_LEDO;
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_UI_LEDO 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（Ledo 版）或 '0'（舊版）；不設＝A 開、B 關。`);
}

/**
 * 客戶 10/22 修改的建置期開關（`VITE_UI_1022`，見 `src/productConfig.ts` 的 `features.ui1022`）。
 * 不設＝關；只收 `1`／`0`，打錯字的建置起不來。B 的建置不讀它，但打錯字一樣擋 —— 同一份部署腳本兩邊共用。
 */
function assertValidUi1022() {
  const raw = process.env.VITE_UI_1022;
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_UI_1022 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（10/22 版）或 '0'（現行）；不設＝關。只在專案 A 有效。`);
}

/**
 * 商城的建置期開關（`VITE_MALL_OPEN`，issue #85）：1022 開著時商城預設藏，設 `1` 才出現。只收 `1`／`0`。
 */
function assertValidMallOpen() {
  const raw = process.env.VITE_MALL_OPEN;
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_MALL_OPEN 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（商城開）或 '0'（關）；不設＝關（只在 VITE_UI_1022 開著時有作用）。`);
}

/**
 * 電腦版側欄工作台的建置期開關（`VITE_DESKTOP_LAYOUT`，見 `src/productConfig.ts` 的 `features.desktopLayout`）。
 * 只收 `1`／`0`；不設＝關。B 的建置不讀它，但打錯字一樣擋。
 */
function assertValidDesktopLayout() {
  const raw = process.env.VITE_DESKTOP_LAYOUT;
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_DESKTOP_LAYOUT 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（電腦版側欄）或 '0'（現行）；不設＝關。A、B 都適用。`);
}

/**
 * 後台「后台帐号」併進「合作单位」的建置期開關（`VITE_ADMIN_UNITS_MERGED`，見 `src/productConfig.ts` 的
 * `features.adminUnitsMerged`）。只收 `1`／`0`；不設＝關。B 的建置不讀它，但打錯字一樣擋。
 */
export function assertValidAdminUnitsMerged(raw: string | undefined = process.env.VITE_ADMIN_UNITS_MERGED) {
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_ADMIN_UNITS_MERGED 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（后台帐号併進合作单位）或 '0'（現行）；不設＝關。只在專案 A 開了合作單位時有作用。`);
}

/** 新版後台的建置期開關（`VITE_ADMIN_V2`，見 `src/productConfig.ts` 的 `features.adminV2`）。只收 `1`／`0`；不設＝關。 */
export function assertValidAdminV2(raw: string | undefined = process.env.VITE_ADMIN_V2) {
  if (raw === undefined || raw === '' || raw === '1' || raw === '0') return;
  throw new Error(`VITE_ADMIN_V2 的值無法辨識: ${JSON.stringify(raw)}。只接受 '1'（新版後台）或 '0'（現行）；不設＝關。`);
}

/**
 * 1022 開著時（A、B 都是，B 2026-11-19 起），靜態頁寫新的 title、description，body 第一段放一行視覺隱藏、讀屏可讀的歡迎句。
 * 專案 A 沒有微信公眾號 JS-SDK，微信的分享卡標題取網頁標題、說明取頁面第一段文字（規格「分享卡」，暫採）——
 * 執行期才設的 `document.title` 微信不一定等得到，所以寫進靜態檔。關著時 `index.html` 原封不動。
 */
export function shareCardHtml1022(html: string, name: string = WORDING_1022.platformName): string {
  const hidden = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${name}</title>\n    <meta name="description" content="欢迎体验${name}" />`)
    .replace('<body>', `<body>\n    <p style="${hidden}">欢迎体验${name}</p>`);
}

/**
 * 程式還沒跑起來之前先畫的一格（使用者 2026-12-22：首頁約 4 秒才看到字）：平台名稱＋「载入中…」。React 掛上去就整塊換掉。
 * 每個路徑（首頁、掃碼報告、後台）共用同一份靜態頁，所以不寫首頁的內容；字用系統字型，不等思源黑体。
 */
export function firstPaintHtml(html: string, name: string = WORDING_1022.platformName): string {
  const box = 'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#24332C;font-family:system-ui,sans-serif';
  return html.replace(
    '<div id="root"></div>',
    `<div id="root"><div style="${box}"><div style="font-size:20px;font-weight:700">${name}</div><div style="font-size:14px">载入中…</div></div></div>`,
  );
}

/** 專案 B 的系統名（同 `src/productConfig.ts` 的 t1only brand；這裡讀不到 `import.meta.env`，另寫一份，測試比對兩邊一致）。 */
export const B_SYSTEM_NAME = '儿少综合发展评估系统';

function shareCard1022(): Plugin {
  // A、B 都寫；B 寫自己的系統名（2026-11-19 使用者：B 的名字改回「儿少综合发展评估系统」，其他維持）。成人 ADHD 不寫。
  const on = process.env.VITE_UI_1022 === '1' && process.env.VITE_APP_MODE !== 'adhd';
  const name = process.env.VITE_APP_MODE === 't1only' ? B_SYSTEM_NAME : WORDING_1022.platformName;
  return {
    name: 'sxk-share-card-1022',
    transformIndexHtml: html => {
      if (!on) return html;
      const out = shareCardHtml1022(html, name);
      // 先畫的那一格只給專案 A（B 的靜態頁不變）。
      return process.env.VITE_APP_MODE === 't1only' ? out : firstPaintHtml(out, name);
    },
  };
}

/**
 * 思源黑体放到固定路徑 `/fonts/noto-sans-sc-<版本>/`（理由見 `src/brandFont.ts`）。
 *
 * - 建置：把套件的 `index.css` 與 `files/*.woff2` 原封不動複製進 `dist/`（CSS 裡是 `./files/…`
 *   相對路徑，目錄結構照搬就對得上）。
 * - 開發：同一個路徑直接從套件目錄供應 —— `/r/:token` 那一頁在開發時也看得到字。
 * - 首頁：`<head>` 注入那一行 `<link>`。不寫死在 `index.html`：寫死的話 Vite 會去打包它、
 *   找不到檔案；而版本號也只該寫在一個地方。
 *
 * - 成人篩查（`VITE_APP_MODE=adhd`）：登入與首頁固定會出現的字另做成一個小字檔、`<head>` 先預載，其餘的字照舊由
 *   那 101 片補（`scripts/font/siteFont.ts`）。首頁改連 `site-<雜湊>.css`；原本的 `index.css` 照樣放著
 *   （伺服器自己吐的頁與後台導出連的是它）。
 *
 * 套件版本與 `BRAND_FONT_VERSION` 不一致就停下來：路徑沒跟著換，伺服器那一年的快取會讓
 * 家長拿到舊字檔配新 CSS。
 */
function brandFont(): Plugin {
  const require = createRequire(import.meta.url);
  const pkgJson = require.resolve('@fontsource-variable/noto-sans-sc/package.json');
  const pkgDir = path.dirname(pkgJson);
  const installed = JSON.parse(fs.readFileSync(pkgJson, 'utf8')).version;
  if (installed !== BRAND_FONT_VERSION) {
    throw new Error(
      `@fontsource-variable/noto-sans-sc 裝的是 ${installed}，src/brandFont.ts 寫的是 ${BRAND_FONT_VERSION}。\n` +
      `升級字型套件時要一起改 BRAND_FONT_VERSION（字檔路徑帶版本號，伺服器才能放心叫瀏覽器快取一年）。`
    );
  }
  const assets = [
    'index.css',
    ...fs.readdirSync(path.join(pkgDir, 'files'))
      .filter(name => name.endsWith('.woff2'))
      .map(name => `files/${name}`),
  ];
  const known = new Set(assets);
  const site =
    process.env.VITE_APP_MODE === 'adhd'
      ? buildSiteFont(__dirname, fs.readFileSync(path.join(pkgDir, 'index.css'), 'utf8'))
      : null;
  const siteFiles: Record<string, string | Buffer> = site?.files ?? {};

  return {
    name: 'sxk-brand-font',
    configureServer(server) {
      server.middlewares.use(`/${BRAND_FONT_DIR}`, (req, res, next) => {
        const rel = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!known.has(rel) && !Object.hasOwn(siteFiles, rel)) return next();
        res.setHeader('Content-Type', rel.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2');
        if (Object.hasOwn(siteFiles, rel)) return res.end(siteFiles[rel]);
        fs.createReadStream(path.join(pkgDir, rel)).pipe(res);
      });
    },
    generateBundle() {
      for (const rel of assets) {
        this.emitFile({
          type: 'asset',
          fileName: `${BRAND_FONT_DIR}/${rel}`,
          source: fs.readFileSync(path.join(pkgDir, rel)),
        });
      }
      for (const [rel, source] of Object.entries(siteFiles)) {
        this.emitFile({ type: 'asset', fileName: `${BRAND_FONT_DIR}/${rel}`, source });
      }
    },
    transformIndexHtml() {
      if (!site) return [{ tag: 'link', attrs: { rel: 'stylesheet', href: BRAND_FONT_CSS_HREF }, injectTo: 'head' }];
      // 預載：不等程式跑起來、畫面出來才發現要抓字。`crossorigin` 不能省，省了會抓兩次。
      return [
        {
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: `/${BRAND_FONT_DIR}/${site.fontName}` },
          injectTo: 'head-prepend',
        },
        { tag: 'link', attrs: { rel: 'stylesheet', href: `/${BRAND_FONT_DIR}/${site.cssName}` }, injectTo: 'head' },
      ];
    },
  };
}

/**
 * 成人 ADHD（`VITE_APP_MODE=adhd`，`docs/specs/adhd-product-design.md`）：
 * - 建置時把客戶頁面（插好 bridge 那一行）與 bridge.js 寫到 `dist/assess/`，伺服器在 `/assess/` 回它們；
 * - 首頁標題換成 ADHD 的系統名（同 `src/productConfig.ts` 的 adhd brand）。
 * 其他模式這個外掛什麼都不做。開發時 `/assess/` 由伺服器現組（`server.ts`）。
 */
export const ADHD_DOCUMENT_TITLE = '成人 ADHD 筛查';
/** `VITE_ADHD_AGE_HOME=1`（先選儿少／成人）時的靜態標題，同 `AdhdShell.tsx` 的 `AGE_HOME_TITLE`：分享卡不寫「成人」。 */
export const ADHD_AGE_HOME_DOCUMENT_TITLE = 'ADHD注意力与执行功能筛查';

function adhdAssess(): Plugin {
  const on = process.env.VITE_APP_MODE === 'adhd';
  return {
    name: 'sxk-adhd-assess',
    transformIndexHtml: html =>
      on
        ? html.replace(
            /<title>[^<]*<\/title>/,
            `<title>${process.env.VITE_ADHD_AGE_HOME === '1' ? ADHD_AGE_HOME_DOCUMENT_TITLE : ADHD_DOCUMENT_TITLE}</title>`,
          )
        : html,
    async generateBundle() {
      if (!on) return;
      const { buildPageFiles } = await import('./src/adhd/pageFiles');
      const { ADULT_PAGES } = await import('./src/adhd/page');
      // 每個模組一份（成人 ADHD 在 assess/、成人心理在 psych/、兒少 ADHD 在 child/）。
      for (const page of Object.values(ADULT_PAGES)) {
        const files = buildPageFiles(__dirname, page);
        this.emitFile({ type: 'asset', fileName: `${page.distDir}/index.html`, source: files.html });
        this.emitFile({ type: 'asset', fileName: `${page.distDir}/bridge.js`, source: files.bridge });
      }
    },
  };
}

export default defineConfig(() => {
  assertValidAppMode();
  assertValidUiLedo();
  assertValidUi1022();
  assertValidMallOpen();
  assertValidDesktopLayout();
  assertValidAdminUnitsMerged();
  assertValidAdminV2();

  return {
    plugins: [react(), tailwindcss(), brandFont(), shareCard1022(), adhdAssess()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
