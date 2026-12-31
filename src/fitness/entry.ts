/**
 * 線上體適能的入口（docs/specs/client-changes-2026-12-25-four-items.md 第 4 節）。首頁那一格與深度評估報告結尾共用。
 *
 * `soon`＝還沒開放（畫「待上线」、不能按）；`open`＝按下去執行 `open()`（沒買的看方案，買了的進對方的網頁）。
 * `hidden`＝不提体适能：深度評估報告結尾整格不畫；首頁那一格是一張寫著「体适能 待上线」的海報（使用者 2026-12-31：不做按鈕狀）。
 *
 * ⚠️ 2026-12-30 使用者：微信 H5 支付審核期間先藏起來（審核規則不收還在開發中的網站，「待上线」會被當成沒做完）。
 * **審核通過後改回 `{ state: 'soon' }`**（或直接 revert 這個 commit）。
 */
export type FitnessEntry = { state: 'hidden' } | { state: 'soon' } | { state: 'open'; open: () => void };

export function useFitnessEntry(): FitnessEntry {
  return { state: 'hidden' };
}
