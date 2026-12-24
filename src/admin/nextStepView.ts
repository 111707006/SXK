/**
 * 後台家長詳情的深度評估報告上面那一行：下一步的結果與原因標籤（規則在 `src/t2/nextSteps.ts`，字是後台用語，不進家長端）。
 */

import { SITE_DIMENSION_NAME } from '../t2/dimensionMap';
import type { NextStepReason, NextStepResult, NextSteps } from '../t2/nextSteps';

const RESULT_LABEL: Readonly<Record<NextStepResult, string>> = {
  consult: '1 对 1 专家咨询',
  training: '线上家庭个性化训练',
  complete: '先补齐问卷',
  fitness: '线上体适能训练',
  general: '不推荐产品',
};

const REASON_LABEL: Readonly<Record<NextStepReason, string>> = {
  professional_notice: '专业提醒',
  core_many: '多项明显',
  outside_refer: '五项外有问题',
  data_missing: '资料待补',
  core_single: '单一重点',
  outside_watch: '五项外有少量支持',
  no_refer: '无明显问题',
};

export interface NextStepLine {
  result: string;
  reasons: string[];
  /** 沒做或沒做完的方面；都做了是空陣列。 */
  missing: string[];
}

/** 快照沒有這一欄（舊報告、只有 T1、代填）回 `null`，那一行不畫。 */
export function nextStepLine(findings: object): NextStepLine | null {
  const next = (findings as { nextSteps?: NextSteps }).nextSteps;
  if (!next) return null;
  return {
    result: RESULT_LABEL[next.result],
    reasons: next.reasons.map(r => REASON_LABEL[r]),
    missing: next.missing.map(d => SITE_DIMENSION_NAME[d]),
  };
}
