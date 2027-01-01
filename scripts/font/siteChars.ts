/**
 * 成人篩查外殼（登入、首頁、我的結果）畫面上固定會出現的字 —— `src/fonts/` 那一份小字檔要收的字。
 *
 * 只收「每個人一開頁就看到」的幾個畫面。條款本文（點開才看得到，多 290 個字、64 KB）、後台、受評者打的名字不收：
 * 照舊由思源黑体原本的 101 片補上（`siteFontCss` 的 unicode-range）。客戶的作答頁用手機的系統字，不吃這一份。
 *
 * 伺服器與前端都不載這一檔（建置、產檔腳本、測試用）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { ADULT_PAGES } from '../../src/adhd/page';

/** 字串整份收進來的檔（註解不算）。 */
export const SITE_CHAR_SOURCES = [
  'src/adhd/AdhdShell.tsx',
  'src/components/AuthScreen.tsx',
  'src/adhd/SsoConsent.tsx',
  'src/sso/ssoClient.ts',
  'src/components/LazyBoundary.tsx',
  'src/adhd/psychPayload.ts',
  'src/adhd/childPayload.ts',
];

/** 上面那幾檔載入、但刻意不收的（沒有畫面上的字，或點開才看得到）。新元件沒歸類，測試會停下來。 */
export const SITE_CHAR_EXCLUDED = [
  'src/adhd/page.ts', // 標題與名稱由 `ADULT_PAGES` 收，其餘是改客戶頁面用的字串
  'src/sso/link.ts',
  'src/components/LegalTerms.tsx', // 條款本文：點開才看得到
  'src/components/BeianFooter.tsx', // 備案號在下面的 BEIAN
  'src/components/BrandMark.tsx', // 成人篩查的標記不寫字
  'src/components/ledo/ui.tsx',
  'src/productConfig.ts',
  'src/utils/attribution.ts',
  'src/serviceRelations/promptStore.ts',
  'src/i18n/lang.ts',
  'src/i18n/serverErrors.ts',
  'src/utils/authConfig.ts',
  'src/utils/emailAddress.ts',
  'src/home/homeMediaClient.ts',
  'src/sso/ssoClient.ts',
  'src/adhd/childPage.ts',
  'src/adhd/recolor.ts',
];

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join('');
const PUNCTUATION = '·©–—…“”‘’、。《》「」（），：；！？％～';
/** 備案號是建置期變數（`VITE_ICP_BEIAN`、`VITE_POLICE_BEIAN`），站上的是這幾個。 */
const BEIAN = '沪ICP备号公网安';

/** 一個原始碼檔裡的字串、樣板字串與 JSX 文字；註解不算。 */
export function sourceStrings(file: string, source: string): string {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let out = '';
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) out += node.text;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** 「我的结果」列出的結論標題：ADHD 的寫在客戶頁面的 `conclusion()` 裡。客戶換版找不到就停下來。 */
export function adhdConclusionTitles(html: string): string[] {
  const start = html.indexOf('function conclusion(');
  const titles = start < 0 ? [] : [...html.slice(start, start + 5000).matchAll(/\btitle:'([^']+)'/g)].map(m => m[1]);
  if (titles.length < 5) throw new Error('客戶 ADHD 頁面的 conclusion() 找不到結論標題。客戶換版了？先看 scripts/font/siteChars.ts。');
  return titles;
}

/** 字檔要收的碼位（由小到大、不重複）。 */
export function siteCodePoints(root: string): number[] {
  const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');
  const text = [
    ASCII,
    PUNCTUATION,
    BEIAN,
    ...Object.values(ADULT_PAGES).map(p => p.title + p.label),
    ...adhdConclusionTitles(read(ADULT_PAGES.adhd.file)),
    ...SITE_CHAR_SOURCES.map(rel => sourceStrings(rel, read(rel))),
  ].join('');
  return [...new Set([...text].map(ch => ch.codePointAt(0)!))].filter(cp => cp >= 0x20).sort((a, b) => a - b);
}
