/**
 * 讀客戶原檔與 bridge、組出站上那兩個檔（只給建置與伺服器用，會碰檔案系統）。
 * 規則在 `page.ts`。每個模組（`ADULT_PAGES`）各一組。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADULT_PAGES, type AdultPage, patchPage } from './page';
import { CHILD_DIST_DIR, CHILD_PAGE_FILE, patchChildPage } from './childPage';

/** 兒少 DEMO（`childPage.ts`）：開發與測試從 `CHILD/` 原檔現組。 */
export function buildChildPage(rootDir: string): string {
  return patchChildPage(readFileSync(join(rootDir, CHILD_PAGE_FILE), 'utf8'));
}

/** 正式站：讀建置時寫好的 `dist/child/index.html`。 */
export function readBuiltChildPage(distDir: string): string {
  return readFileSync(join(distDir, CHILD_DIST_DIR, 'index.html'), 'utf8');
}

export interface AssessFiles {
  /** 套過換色與 bridge 那一行的頁面。 */
  html: string;
  /** bridge.js 原文。 */
  bridge: string;
  /** bridge 內容的雜湊前 12 碼，放在 script 網址上換快取。 */
  bridgeVersion: string;
}

export function buildPageFiles(rootDir: string, page: AdultPage): AssessFiles {
  const original = readFileSync(join(rootDir, page.file), 'utf8');
  const bridge = readFileSync(join(rootDir, page.bridgeFile), 'utf8');
  const bridgeVersion = createHash('sha256').update(bridge).digest('hex').slice(0, 12);
  return { html: patchPage(page, original, bridgeVersion), bridge, bridgeVersion };
}

export function buildAssessFiles(rootDir: string): AssessFiles {
  return buildPageFiles(rootDir, ADULT_PAGES.adhd);
}

/** 正式站：讀建置時寫好的 `dist/<distDir>/`（`vite.config.ts` 的 `adhdAssess()`）。 */
export function readBuiltPageFiles(distDir: string, page: AdultPage): Omit<AssessFiles, 'bridgeVersion'> {
  return {
    html: readFileSync(join(distDir, page.distDir, 'index.html'), 'utf8'),
    bridge: readFileSync(join(distDir, page.distDir, 'bridge.js'), 'utf8'),
  };
}
