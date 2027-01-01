/**
 * 成人篩查的「站上的字先載」小字檔：把它的 `@font-face` 接在思源黑体原本 101 片前面那一份 CSS 之後。
 * `vite.config.ts` 的 `brandFont()` 在 `VITE_APP_MODE=adhd` 時用；測試也用。
 *
 * 字檔由 `scripts/font-site-subset.ts` 從套件那 101 片做出來（同一套字形、可變字重 100–900），收哪些字看
 * `siteChars.ts`。**收了哪些字以字檔自己的 cmap 為準**，不另記一份清單：CSS 的 unicode-range 直接從它讀。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { BRAND_FONT_VERSION } from '../../src/brandFont';

export const SITE_FONT_FILE = `src/fonts/noto-sans-sc-${BRAND_FONT_VERSION}-adhd.woff2`;
export const SITE_FONT_LICENSE = 'src/fonts/OFL.txt';

const KNOWN_TAGS =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.match(
    /.{4}(?: |$)/g,
  )!.map(t => t.slice(0, 4));

/** woff2 裡的一張表（只拿沒有轉換過的表：cmap、fvar 都是）。 */
export function woff2Table(buf: Buffer, want: string): Buffer | null {
  if (buf.toString('latin1', 0, 4) !== 'wOF2') throw new Error('不是 woff2');
  const numTables = buf.readUInt16BE(12);
  const compressed = buf.readUInt32BE(20);
  let p = 48;
  const base128 = () => {
    let v = 0;
    for (;;) {
      const b = buf[p++];
      v = v * 128 + (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
  };
  let offset = 0;
  let hit: [number, number] | null = null;
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++];
    let tag = KNOWN_TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 0x3f) {
      tag = buf.toString('latin1', p, p + 4);
      p += 4;
    }
    const original = base128();
    const version = flags >> 6;
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    const length = transformed ? base128() : original;
    if (tag === want) hit = [offset, length];
    offset += length;
  }
  return hit && brotliDecompressSync(buf.subarray(p, p + compressed)).subarray(hit[0], hit[0] + hit[1]);
}

/** 字檔收了哪些碼位（讀 cmap：format 12 全收，format 4 只到 U+FFFF；套件的片多半只有後者）。 */
export function fontCodePoints(buf: Buffer): number[] {
  const cmap = woff2Table(buf, 'cmap');
  if (!cmap) throw new Error('字檔沒有 cmap');
  const out = new Set<number>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(at);
    if (format === 12) {
      for (let g = 0; g < cmap.readUInt32BE(at + 12); g++) {
        const last = cmap.readUInt32BE(at + 20 + g * 12);
        for (let cp = cmap.readUInt32BE(at + 16 + g * 12); cp <= last; cp++) out.add(cp);
      }
    } else if (format === 4) {
      const segX2 = cmap.readUInt16BE(at + 6);
      for (let s = 0; s < segX2; s += 2) {
        const last = cmap.readUInt16BE(at + 14 + s);
        const first = cmap.readUInt16BE(at + 16 + segX2 + s);
        const delta = cmap.readUInt16BE(at + 16 + segX2 * 2 + s);
        const offsetAt = at + 16 + segX2 * 3 + s;
        const offset = cmap.readUInt16BE(offsetAt);
        for (let cp = first; cp <= last && cp < 0xffff; cp++) {
          const glyph = offset ? cmap.readUInt16BE(offsetAt + offset + (cp - first) * 2) : cp + delta;
          if (glyph & 0xffff) out.add(cp);
        }
      }
    }
  }
  if (!out.size) throw new Error('字檔的 cmap 讀不出碼位');
  return [...out].sort((a, b) => a - b);
}

/** `U+4e00-4e03,U+4e07` → 碼位。 */
export function parseUnicodeRange(range: string): number[] {
  return range.split(',').flatMap(part => {
    const [first, last = first] = part.trim().slice(2).split('-').map(h => parseInt(h, 16));
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
}

export function formatUnicodeRange(sorted: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i];
    while (sorted[i + 1] === sorted[i] + 1) i++;
    parts.push(`U+${first.toString(16)}${sorted[i] > first ? `-${sorted[i].toString(16)}` : ''}`);
  }
  return parts.join(',');
}

/**
 * 原本那 101 片扣掉小字檔收了的字，最後接小字檔。同一個字只有一個 `@font-face` 認領，瀏覽器不會兩邊都抓；
 * 小字檔沒有的字（名字、後台、條款）照舊落到原本的片。
 */
export function siteFontCss(packageCss: string, sitePoints: readonly number[], siteFontUrl: string): string {
  const site = new Set(sitePoints);
  const rest = packageCss.replace(/\/\*[^*]*\*\/\s*@font-face \{[^}]*\}\s*/g, face => {
    const range = face.match(/unicode-range: ([^;]+);/);
    if (!range) throw new Error('套件的 CSS 有一片沒有 unicode-range');
    const kept = parseUnicodeRange(range[1]).filter(cp => !site.has(cp));
    return kept.length ? face.replace(range[1], formatUnicodeRange(kept)) : '';
  });
  return (
    `${rest}@font-face {\n  font-family: 'Noto Sans SC Variable';\n  font-style: normal;\n  font-display: swap;\n` +
    `  font-weight: 100 900;\n  src: url(${siteFontUrl}) format('woff2-variations');\n  unicode-range: ${formatUnicodeRange(sitePoints)};\n}\n`
  );
}

/** 建置要多寫的檔。檔名帶內容雜湊：字型目錄快取一年，加了字就換檔名。 */
export function buildSiteFont(root: string, packageCss: string) {
  const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex').slice(0, 10);
  const font = readFileSync(path.join(root, SITE_FONT_FILE));
  const fontName = `site-${hash(font)}.woff2`;
  const css = siteFontCss(packageCss, fontCodePoints(font), `./${fontName}`);
  const cssName = `site-${hash(css)}.css`;
  return { fontName, cssName, files: { [fontName]: font, [cssName]: css, 'OFL.txt': readFileSync(path.join(root, SITE_FONT_LICENSE)) } };
}
