import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { nextStepLine } from '../src/admin/nextStepView';
import { NEXT_STEPS_VERSION, type NextStepReason, type NextStepResult } from '../src/t2/nextSteps';

/** 後台家長詳情那一行：結果、原因標籤（客戶文件的用語）、沒做完的方面；舊快照不畫。 */

const RESULTS: NextStepResult[] = ['consult', 'training', 'complete', 'fitness', 'general'];
const REASONS: NextStepReason[] = ['professional_notice', 'core_many', 'outside_refer', 'data_missing', 'core_single', 'outside_watch', 'no_refer'];

describe('nextStepLine', () => {
  it('寫出結果、每個原因與沒做完的方面', () => {
    expect(nextStepLine({ nextSteps: { version: NEXT_STEPS_VERSION, result: 'training', reasons: ['core_many', 'data_missing'], missing: ['LANG'] } })).toEqual({
      result: '线上家庭个性化训练',
      reasons: ['多项明显', '资料待补'],
      missing: ['语言沟通'],
    });
  });

  it('每一種結果與原因都有字、互不相同', () => {
    const results = RESULTS.map(result => nextStepLine({ nextSteps: { version: 'x', result, reasons: [], missing: [] } })!.result);
    expect(new Set(results).size).toBe(RESULTS.length);
    expect(nextStepLine({ nextSteps: { version: 'x', result: 'general', reasons: REASONS, missing: [] } })!.reasons).toEqual([
      '专业提醒', '多项明显', '五项外有问题', '资料待补', '单一重点', '五项外有少量支持', '无明显问题',
    ]);
  });

  it('舊快照沒有這一欄：不畫', () => {
    expect(nextStepLine({ version: 4 })).toBeNull();
  });

  it('家長詳情的深度評估報告接了這一行', () => {
    const panel = fs.readFileSync(path.join(__dirname, '..', 'src/admin/panels/ParentsPanel.tsx'), 'utf8');
    expect(panel).toContain('<NextStepRow findings={parent.t2Report.findings} />');
  });
});
