/**
 * 成人篩查：客戶頁面換成我們的主色（客戶 2026-12-02：「照搬，把裡面的配色改成我們的主色」）。
 *
 * 客戶頁面是青綠色系（#1F4A3D、#3C7A66……），我們的外殼是 B 的品牌色（forest #3D4B3B、moss #8BA888，
 * 色相約 113°、飽和度 12–16%）。頁面裡有兩百多個色碼，散在 CSS 與畫圖的 JS 字串裡，逐一對照不實際，
 * 所以用一條規則：
 *
 * - **只換品牌那一族**：色相 125°–170° 而且飽和度 ≤ 42% 的顏色。
 * - 色相轉到 113°、飽和度乘 0.45，**亮度不動** —— 字與底的對比跟客戶原本一樣。
 * - 分級用的顏色不在範圍內，原樣留著：紅（#D32F2F）、橘（#EF8A00）、鮮綠（#2E9E5B，飽和度 55%）、
 *   金（#C8A24B）、藍、紫。
 *
 * 認得三種寫法：`#RRGGBB`、`#RRGGBBAA`、`rgb(a)(r,g,b[,a])`。三位數的 `#fff` 這類不是品牌色，不碰。
 * 純函式；換頁面時建置與伺服器照同一條規則換（`page.ts`）。
 */

const TARGET_HUE = 113;
const SAT_FACTOR = 0.45;
const HUE_MIN = 125;
const HUE_MAX = 170;
const SAT_MAX = 0.42;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const t = (x: number) => {
    let v = x;
    if (v < 0) v += 1;
    if (v > 1) v -= 1;
    if (v < 1 / 6) return p + (q - p) * 6 * v;
    if (v < 1 / 2) return q;
    if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6;
    return p;
  };
  const hh = h / 360;
  return [t(hh + 1 / 3), t(hh), t(hh - 1 / 3)];
}

/** 一個顏色（0–255）→ 換過的顏色；不在品牌那一族就回 `null`。 */
export function brandShift(rgb: readonly [number, number, number]): [number, number, number] | null {
  const [h, s, l] = rgbToHsl(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  if (s === 0 || h < HUE_MIN || h > HUE_MAX || s > SAT_MAX) return null;
  return hslToRgb(TARGET_HUE, s * SAT_FACTOR, l).map(v => Math.round(v * 255)) as [number, number, number];
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();

const HEX = /#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-fA-F])/g;
const RGB = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,[^)]*)?\)/g;

/** 整份頁面的文字：品牌那一族的色碼換掉，其他字元一個都不動。 */
export function recolorPage(html: string): string {
  return html
    .replace(HEX, (all, rgb: string, alpha: string | undefined) => {
      const shifted = brandShift([0, 2, 4].map(i => parseInt(rgb.slice(i, i + 2), 16)) as [number, number, number]);
      return shifted ? `#${shifted.map(hex2).join('')}${alpha ?? ''}` : all;
    })
    .replace(RGB, (all, r: string, g: string, b: string, rest: string | undefined) => {
      const parts = [r, g, b].map(Number) as [number, number, number];
      if (parts.some(v => v > 255)) return all;
      const shifted = brandShift(parts);
      if (!shifted) return all;
      return rest ? `rgba(${shifted.join(',')}${rest})` : `rgb(${shifted.join(',')})`;
    });
}
