/**
 * 線上體適能的入口（docs/specs/client-changes-2026-12-25-four-items.md 第 4 節）。首頁那一格與深度評估報告結尾共用。
 *
 * `soon`＝還沒開放（畫「即将开放」、不能按）；`open`＝按下去執行 `open()`（沒買的看方案，買了的進對方的網頁）。
 */
export type FitnessEntry = { state: 'soon' } | { state: 'open'; open: () => void };

export function useFitnessEntry(): FitnessEntry {
  return { state: 'soon' };
}
