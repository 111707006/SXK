/**
 * 報告結尾「接下来可以做什么」給家長看的字（規則在 `nextSteps.ts`）。只寫事實與選項名稱，不寫促銷的話。
 */

import { SITE_DIMENSION_NAME } from './dimensionMap';
import type { NextStepResult, NextSteps } from './nextSteps';
import type { DimensionBand, DimensionCode } from './types';
import { STATUS_WORDING } from '../utils/statusWording';

export type NextStepOption = 'training' | 'consult' | 'fitness';

export const NEXT_STEPS_TITLE = '接下来可以做什么';

/** 三個選項一直都在，順序固定。 */
export const NEXT_STEP_OPTIONS: ReadonlyArray<{ id: NextStepOption; name: string }> = [
  { id: 'training', name: '线上家庭个性化训练' },
  { id: 'consult', name: '1 对 1 专家咨询' },
  { id: 'fitness', name: '线上体适能训练' },
];

/** ⚠️ 等客戶給的三段介紹文字，填在這裡就會出現在選項名稱下面；空字串不畫。不要自己寫。 */
export const NEXT_STEP_BLURB: Readonly<Record<NextStepOption, string>> = {
  training: '',
  consult: '',
  fitness: '',
};

export const NEXT_STEP_RECOMMENDED = '推荐';
export const NEXT_STEP_SOON = '即将开放';
export const NEXT_STEP_TO_FORMS = '继续做问卷';

const NOTICE_FACT = '报告最上方有几句话，建议先和专业人员聊一聊。';
const NO_REFER_FACT = `这次做了问卷的方面里，没有「${STATUS_WORDING.delay.label}」的。`;
const REDO_FACT = '做完后重新生成报告，这里会跟着更新。';

const names = (dims: ReadonlyArray<DimensionCode>) => dims.map(d => SITE_DIMENSION_NAME[d]).join('、');

/** 大框裡的幾句事實：提醒、需要較多支持的方面、還沒做的方面（後者不管結果是哪一個都列）。 */
export function nextStepFacts(next: NextSteps, dimensions: ReadonlyArray<{ dimensionId: DimensionCode; band: DimensionBand }>): string[] {
  const refer = dimensions.filter(d => d.band === 'refer').map(d => d.dimensionId);
  const out: string[] = [];
  if (next.result === 'consult') out.push(NOTICE_FACT);
  if (refer.length > 0) out.push(`这次有 ${refer.length} 个方面${STATUS_WORDING.delay.label}：${names(refer)}。`);
  if (next.result === 'general') out.push(NO_REFER_FACT);
  if (next.missing.length > 0) {
    out.push(`还有 ${next.missing.length} 个方面的问卷没有做完：${names(next.missing)}。${next.result === 'complete' ? REDO_FACT : ''}`);
  }
  return out;
}

/** 標「推荐」的是哪一個；資料沒齊、沒有明顯問題時都不標，體適能還沒開放時也不標。 */
export function recommendedOption(result: NextStepResult, fitnessOpen: boolean): NextStepOption | null {
  if (result === 'training' || result === 'consult') return result;
  return result === 'fitness' && fitnessOpen ? 'fitness' : null;
}
