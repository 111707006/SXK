import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADHD_PAGE_FILE, PAGE_PROBES, bridgeTag, patchAdhdPage } from '../src/adhd/page';
import { buildAssessFiles } from '../src/adhd/pageFiles';
import { brandShift, recolorPage } from '../src/adhd/recolor';

const ROOT = join(__dirname, '..');
const original = readFileSync(join(ROOT, ADHD_PAGE_FILE), 'utf8');

describe('成人 ADHD 頁面：客戶原檔＋一行 bridge', () => {
  it('站上那一份＝換過色的原檔在 </body> 前多一段 bridgeTag，其他位元組不動', () => {
    const { html, bridgeVersion } = buildAssessFiles(ROOT);
    const recolored = recolorPage(original);
    const at = recolored.indexOf('</body>');
    expect(html).toBe(recolored.slice(0, at) + bridgeTag(bridgeVersion) + recolored.slice(at));
  });

  it('bridge 依賴的全域變數都在客戶原檔裡', () => {
    for (const p of PAGE_PROBES) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('少一個探針就丟錯（客戶換版不會靜靜壞掉）', () => {
    const broken = original.replace('casePayload=function(){', 'casePayloadX=function(){');
    expect(() => patchAdhdPage(broken, 'abcdef012345')).toThrow(/casePayload/);
  });

  it('</body> 不是恰好一個就丟錯', () => {
    expect(() => patchAdhdPage(original.replace('</body>', ''), 'abcdef012345')).toThrow(/body/);
    expect(() => patchAdhdPage(original + '</body>', 'abcdef012345')).toThrow(/body/);
  });

  it('bridge 版本只收十六進位', () => {
    expect(() => bridgeTag('"><script>')).toThrow();
  });
});

/** 色碼都抹掉之後的頁面：換色前後要一字不差。 */
const COLOR_TOKEN = /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?(?![0-9a-fA-F])|rgba?\([^)]*\)/g;
const hexOf = (rgb: number[]) => rgb.map(n => n.toString(16).padStart(2, '0').toUpperCase()).join('');

describe('成人篩查頁面換成我們的主色（客戶 2026-12-02）', () => {
  const recolored = recolorPage(original);

  it('只動色碼，其他字元一個都不動；色碼個數也不變', () => {
    expect(recolored.replace(COLOR_TOKEN, '#')).toBe(original.replace(COLOR_TOKEN, '#'));
    expect(recolored.match(COLOR_TOKEN)!.length).toBe(original.match(COLOR_TOKEN)!.length);
  });

  it('客戶的青綠主色換成我們的墨綠一族（色相 113°），亮度不變', () => {
    expect(original).toContain('#1F4A3D');
    expect(recolored).not.toContain('#1F4A3D');
    expect(recolored).not.toContain('#3C7A66');
    expect(hexOf(brandShift([0x1f, 0x4a, 0x3d])!)).toBe('2D3E2B');
  });

  it('分級用的顏色原樣留著（紅、橘、鮮綠、金、藍、紫）', () => {
    for (const c of ['#d32f2f', '#ef8a00', '#2e9e5b', '#C8A24B', '#D9793E', '#B84A3A', '#3C6E9E', '#8A6BA8', '#7FA86B']) {
      expect(original, c).toContain(c);
      expect(recolored, c).toContain(c);
    }
  });

  it('八位數（帶透明度）與 rgba() 也換，透明度原樣', () => {
    expect(recolorPage('a{color:#1F4A3D80;b:rgba(31,74,61,.16)}')).toBe('a{color:#2D3E2B80;b:rgba(45,62,43,.16)}');
    expect(recolorPage('#fff #FFFFFF rgb(300,1,1)')).toBe('#fff #FFFFFF rgb(300,1,1)');
  });
});
