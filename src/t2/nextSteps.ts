/**
 * 深度評估報告結尾「接下来可以做什么」的規則（docs/specs/client-changes-2026-12-25-four-items.md 第 2 節，開關 `T2_NEXT_STEPS`）。
 *
 * 純函式：吃快照的九個方面與提醒，吐一個結果＋原因＋沒做的方面。不叫模型、不讀報告文字。
 * 生成報告時算一次、存進快照（`T2FindingsV3.nextSteps`），之後照存的讀 —— 規則改了，舊報告不跟著變。
 *
 * 依序判斷，先中先贏：提醒 → 多項明顯／五項外有問題 → 資料待補 → 單一重點 → 無明顯問題。
 * 「治療師確認需個別調整」現在沒有欄位，先跳過（暫採）。
 */

import type { T2FindingsV3 } from './findingsV3';
import type { DimensionCode } from './types';

/** 改了規則就換一個，存在每一份快照上。 */
export const NEXT_STEPS_VERSION = 'next-steps-2026-12-25' as const;

/** 五項內：體適能與訓練練得到的五個方面；其餘四個（LANG、SOC、EMO、ADL）是五項外。 */
export const CORE_DIMENSIONS: ReadonlyArray<DimensionCode> = ['MOT', 'SEN', 'LEARN', 'COG', 'ATT'];

export type NextStepResult = 'consult' | 'training' | 'complete' | 'fitness' | 'general';

export type NextStepReason =
  /** 专业提醒 */
  | 'professional_notice'
  /** 多项明显：五項內 refer 兩項以上 */
  | 'core_many'
  /** 五项外有问题：五項外任一 refer */
  | 'outside_refer'
  /** 资料待补 */
  | 'data_missing'
  /** 单一重点 */
  | 'core_single'
  /** 五项外有少量支持：只記，不改結果（暫採放寬） */
  | 'outside_watch'
  /** 无明显问题 */
  | 'no_refer';

export interface NextSteps {
  version: string;
  result: NextStepResult;
  /** 成立的原因，決定結果的那一個在最前面。 */
  reasons: NextStepReason[];
  /** 被 T1 標記但沒做或沒做完的方面，順序同快照。不管結果是哪一個都列。 */
  missing: DimensionCode[];
}

/**
 * 算「需要優先面談」的問卷旗標：報告最上方那一句叫家長找專業人員的（`NOTICE_SENTENCE_V3`）。
 * `insufficient`／`too_many_na` 是題目不夠、先不下結論，不是提醒。
 */
export const CONSULT_FLAGS: ReadonlyArray<string> = ['refer', 'priority', 'regression', 'impact_high'];

/**
 * 同上，T1 帶來的提示。`PREREQ`（先確認聽力檢查結果）是請家長去看一份既有的結果，不是面談，不算。
 * `TIC`（T1 抽動那一題）也不算：客戶寫的是「能力倒退、安全疑慮等」，而它只是一題初篩 —— 2026-12-25 拿正式站
 * 14 份報告試算，算進去有 12 份都變成諮詢（9 份是它）。報告最上方那一句照舊；抽動量表自己勾到要緊的項目
 * （旗標 `refer`／`priority`）仍然算。
 */
export const CONSULT_NOTICE_KINDS: ReadonlyArray<string> = ['SAFETY', 'MEDICAL', 'SOC_SIGNAL'];

export function nextStepsOf(findings: Pick<T2FindingsV3, 'dimensions' | 'notices' | 't1Notices'>): NextSteps {
  const pick = (bands: ReadonlyArray<string>, core: boolean) =>
    findings.dimensions.filter(d => bands.includes(d.band) && CORE_DIMENSIONS.includes(d.dimensionId) === core);

  const notice =
    findings.notices.some(n => CONSULT_FLAGS.includes(n.flag)) ||
    (findings.t1Notices ?? []).some(n => CONSULT_NOTICE_KINDS.includes(n.kind));
  const coreRefer = pick(['refer'], true).length;
  const outsideRefer = pick(['refer'], false).length;
  const outsideWatch = pick(['watch'], false).length;
  // `partial`／`not_assessed` ＝ 推了問卷、T1 紅／黃、沒有判定。這個年齡不篩、沒有問卷的（`not_screened`、`no_tool`）
  // 家長補不了，不算缺（暫採）；T1 綠又沒做的在快照裡是 `clear`，也不算。
  const missing = findings.dimensions.filter(d => d.band === 'partial' || d.band === 'not_assessed').map(d => d.dimensionId);

  // 「補上可能改變結果」不必另外判：走到第三條時五項內最多一項 refer、五項外沒有，任何一個沒做的方面
  // 補出 refer 都會換結果（0→1 单一重点、1→2 多项明显、五項外→训练）。測試窮舉過。
  const result: NextStepResult = notice
    ? 'consult'
    : coreRefer >= 2 || outsideRefer >= 1
      ? 'training'
      : missing.length > 0
        ? 'complete'
        : coreRefer === 1
          ? 'fitness'
          : 'general';

  const reasons: NextStepReason[] = [];
  if (notice) reasons.push('professional_notice');
  if (coreRefer >= 2) reasons.push('core_many');
  if (outsideRefer >= 1) reasons.push('outside_refer');
  if (missing.length > 0) reasons.push('data_missing');
  // 這兩個是結論不是事實：還有別的問題、或資料沒齊時不寫（「单一重点」配上「五项外有问题」會自相矛盾）
  if (result === 'fitness') reasons.push('core_single');
  if (result === 'general') reasons.push('no_refer');
  if (outsideWatch >= 1) reasons.push('outside_watch');

  return { version: NEXT_STEPS_VERSION, result, reasons, missing };
}

/**
 * 開關（server.ts 啟動時呼叫）：只在專案 A；B 設了不生效、印一行。開了它沒開 `T2_RECOMMEND_V3` 就起不來 ——
 * 這一欄只存在完整版的快照裡，悄悄不出比起不來難查。
 */
export function resolveNextSteps(requested: boolean, on: { projectA: boolean; recommendV3: boolean }): boolean {
  if (!requested) return false;
  if (!on.projectA) {
    console.log('[SenXinKang Server] T2_NEXT_STEPS is set but ignored: only project A has T2 reports.');
    return false;
  }
  if (!on.recommendV3) {
    throw new Error('T2_NEXT_STEPS=1 需要同時設 T2_RECOMMEND_V3=1（「接下来可以做什么」只存在完整版的報告快照裡）');
  }
  console.log('[SenXinKang Server] T2_NEXT_STEPS=1: new T2 reports store a next-step result and end with the three options.');
  return true;
}
