import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { SITE_CHAR_EXCLUDED, SITE_CHAR_SOURCES, siteCodePoints, sourceStrings } from '../scripts/font/siteChars';
import { buildSiteFont, fontCodePoints, parseUnicodeRange, SITE_FONT_FILE, SITE_FONT_LICENSE, siteFontCss, woff2Table } from '../scripts/font/siteFont';

/**
 * 成人篩查「站上的字先載」小字檔（`scripts/font/siteFont.ts`）。
 *
 * 少一個字不會壞畫面 —— 那個字照舊由原本的 101 片補 —— 但會為了它多抓一整片（約 50 KB），這一份就白做了，
 * 而且畫面上看不出來。所以文案一改就在這裡停下來。
 */

const ROOT = path.resolve(__dirname, '..');
const PKG_DIR = path.dirname(createRequire(import.meta.url).resolve('@fontsource-variable/noto-sans-sc/package.json'));
const packageCss = fs.readFileSync(path.join(PKG_DIR, 'index.css'), 'utf8');
const font = fs.readFileSync(path.join(ROOT, SITE_FONT_FILE));
const inFont = fontCodePoints(font);

/** CSS 裡後寫的 `@font-face` 先用：每個碼位最後由哪一個檔出。 */
function owners(css: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const [, url, range] of css.matchAll(/src: url\(([^)]+)\)[^}]*?unicode-range: ([^;]+);/g)) {
    for (const cp of parseUnicodeRange(range)) map.set(cp, url);
  }
  return map;
}

describe('小字檔收齊站上的字', () => {
  it('登入、首頁、結果列表的每一個字都在（少了就跑 npx tsx scripts/font-site-subset.ts）', () => {
    const has = new Set(inFont);
    const slices = owners(packageCss);
    // 套件的 CSS 認領、那一片字檔裡其實沒有的字（例：✕），做不進來，照舊用系統字。
    const inPackage = (cp: number) => slices.has(cp) && fontCodePoints(fs.readFileSync(path.join(PKG_DIR, slices.get(cp)!))).includes(cp);
    const missing = siteCodePoints(ROOT).filter(cp => !has.has(cp) && inPackage(cp));
    expect(missing.map(cp => String.fromCodePoint(cp)).join('')).toBe('');
  });

  // 外殼多用了一個元件而沒歸類，它的字就不會被上面那一條看到。
  it('外殼載入的每一檔都歸類過（收，或寫明不收）', () => {
    const known = new Set([...SITE_CHAR_SOURCES, ...SITE_CHAR_EXCLUDED]);
    const unknown = SITE_CHAR_SOURCES.flatMap(rel =>
      [...fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/from '(\.[^']+)'/g)]
        .map(m => path.posix.join(path.posix.dirname(rel), m[1].replace(/\.tsx?$/, '')))
        .filter(base => !known.has(`${base}.ts`) && !known.has(`${base}.tsx`)),
    );
    expect(unknown).toEqual([]);
  });

  it('註解裡的字不算', () => {
    expect(sourceStrings('x.tsx', "// 註\nconst a = '字'; /* 解 */ const b = <p>{`前${a}後`}內文</p>;")).toBe('字前後內文');
  });
});

describe('小字檔本身', () => {
  it('字重照舊可變 100–900', () => {
    const fvar = woff2Table(font, 'fvar')!;
    const axis = fvar.readUInt16BE(4);
    expect(fvar.toString('latin1', axis, axis + 4)).toBe('wght');
    expect([fvar.readInt32BE(axis + 4) / 65536, fvar.readInt32BE(axis + 12) / 65536]).toEqual([100, 900]);
  });

  // 瀏覽器靠 `halt` 把行尾的全形標點收成半格；少了它，斷行會跟原本的 101 片不一樣。
  it('全形標點的 halt 有帶過來', () => {
    expect(woff2Table(font, 'GPOS')!.includes('halt')).toBe(true);
  });

  // 預載的檔會跟主程式搶頻寬，長大了要有人看過。
  it('不超過 120 KB', () => {
    expect(font.length).toBeLessThan(120_000);
  });

  it('OFL 授權條款跟著字檔走', () => {
    expect(fs.readFileSync(path.join(ROOT, SITE_FONT_LICENSE), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(Object.keys(buildSiteFont(ROOT, packageCss).files)).toContain('OFL.txt');
  });
});

describe('接好的 CSS', () => {
  const css = siteFontCss(packageCss, inFont, './site.woff2');
  const before = owners(packageCss);
  const after = owners(css);

  // 名字、機構名什麼字都可能有：原本畫得出來的字，一個都不能少。
  it('原本畫得出來的字都還在；小字檔有的由小字檔出，其餘由原本那一片出', () => {
    const has = new Set(inFont);
    const wrong = [...before].filter(([cp, url]) => after.get(cp) !== (has.has(cp) ? './site.woff2' : url));
    expect(wrong).toEqual([]);
    for (const ch of '璟喆芃') expect(after.get(ch.codePointAt(0)!)).toMatch(/^\.\/files\/.+\.woff2$/);
  });

  it('同一個字不會有兩個檔認領（瀏覽器才不會兩邊都抓）', () => {
    const all = [...css.matchAll(/unicode-range: ([^;]+);/g)].flatMap(m => parseUnicodeRange(m[1]));
    const extra = all.length - new Set(all).size;
    const already = [...packageCss.matchAll(/unicode-range: ([^;]+);/g)].flatMap(m => parseUnicodeRange(m[1]));
    expect(extra).toBeLessThanOrEqual(already.length - new Set(already).size);
  });
});
