import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FitnessEntry } from '../src/fitness/entry';

/**
 * 報告結尾「接下来可以做什么」的畫面與字（規則在 `t2NextSteps.test.ts`）：三個選項都在、只標一個「推荐」、
 * 體適能沒開放時不能按也不標、只讀不出、舊快照不出。
 */

let fitness: FitnessEntry = { state: 'soon' };
vi.mock('../src/fitness/entry', () => ({ useFitnessEntry: () => fitness }));

const { T2ReportSnapshot } = await import('../src/components/T2Report');
const { buildFindingsV3 } = await import('../src/t2/findingsV3');
const { templateProseV3 } = await import('../src/t2/report');
const { NEXT_STEP_BLURB, NEXT_STEP_OPTIONS, NEXT_STEPS_TITLE, nextStepFacts, recommendedOption } = await import('../src/t2/nextStepsCopy');
const { DIMENSION_CODES } = await import('../src/t2/types');
type Entry = import('../src/components/T2Report').T2ReportEntry;
type Actions = import('../src/components/T2Report').T2ReportActions;
type NextSteps = import('../src/t2/nextSteps').NextSteps;
type DimensionBand = import('../src/t2/types').DimensionBand;
type DimensionCode = import('../src/t2/types').DimensionCode;

const ACTIONS: Actions = {
  regenerate: createElement('button', { type: 'button' }, 'MARK-REGENERATE'),
  errorLine: null,
  serviceButtons: null,
  onOpenTraining: () => {},
  onBookConsult: () => {},
  onOpenForms: () => {},
};

function entry(result: NextSteps['result'] | null, bands: Partial<Record<DimensionCode, DimensionBand>> = {}, missing: DimensionCode[] = []): Entry {
  const base = buildFindingsV3({
    t1: Object.fromEntries(DIMENSION_CODES.map(d => [d, 0])) as any,
    recommended: [], records: [], fallbackAgeMonth: 96, now: new Date('2026-12-25T02:00:00Z'),
  });
  const findings = {
    ...base,
    dimensions: base.dimensions.map(d => ({ ...d, band: bands[d.dimensionId] ?? d.band })),
    ...(result ? { nextSteps: { version: 'x', result, reasons: [], missing } } : {}),
  };
  return { id: 1, createdAt: '2026-12-25T02:00:00Z', findings, prose: templateProseV3({ findings: base }), isAiGenerated: false, aiEngine: null };
}

const render = (e: Entry, actions?: Actions) => renderToStaticMarkup(createElement(T2ReportSnapshot, { entry: e, actions }));
const box = (html: string) => html.match(/<section id="t2v3-next-steps"[\s\S]*?<\/section>/)?.[0] ?? '';
const button = (html: string, id: string) => box(html).match(new RegExp(`<button[^>]*id="t2v3-next-${id}"[\\s\\S]*?</button>`))?.[0] ?? '';

beforeEach(() => { fitness = { state: 'soon' }; });

describe('大框', () => {
  it('体适能藏起來時：只剩兩個選項，不寫「待上线」，推荐体适能的結果也不標', () => {
    fitness = { state: 'hidden' };
    const html = box(render(entry('fitness'), ACTIONS));
    expect(html).not.toMatch(/体适能|待上线|推荐/);
    expect(html).toContain('t2v3-next-training');
    expect(html).toContain('t2v3-next-consult');
  });

  it('排在報告最後、「重新生成」之前；三個選項都是按鈕', () => {
    const html = render(entry('training', { ATT: 'refer', LANG: 'refer' }), ACTIONS);
    expect(html.indexOf('t2v3-next-steps')).toBeGreaterThan(html.indexOf('id="t2v3-review"'));
    expect(html.indexOf('t2v3-next-steps')).toBeLessThan(html.indexOf('MARK-REGENERATE'));
    for (const { id, name } of NEXT_STEP_OPTIONS) expect(button(html, id)).toContain(name);
    expect(box(html)).toContain('这次有 2 个方面需要较多支持：语言沟通、注意力与执行。');
  });

  it.each([['training', 'training'], ['consult', 'consult']] as const)('%s：只有那一個標「推荐」', (result, id) => {
    const html = render(entry(result), ACTIONS);
    expect(box(html).match(/推荐/g)).toHaveLength(1);
    expect(button(html, id)).toContain('推荐');
  });

  it('体适能还没開放：寫「待上线」、不能按、不標推荐', () => {
    const html = render(entry('fitness', { ATT: 'refer' }), ACTIONS);
    expect(button(html, 'fitness')).toMatch(/disabled=""/);
    expect(button(html, 'fitness')).toContain('待上线');
    expect(box(html)).not.toContain('推荐');
    expect(box(html)).toContain('这次有 1 个方面需要较多支持：注意力与执行。');
  });

  it('体适能開放了：標推荐、可以按', () => {
    fitness = { state: 'open', open: () => {} };
    const html = render(entry('fitness', { ATT: 'refer' }), ACTIONS);
    expect(button(html, 'fitness')).toContain('推荐');
    expect(button(html, 'fitness')).not.toMatch(/disabled=""|待上线/);
  });

  it('先補齊：寫還有哪幾個方面、有回問卷的按鈕，不標推荐；其他結果沒有那顆', () => {
    const html = render(entry('complete', { ATT: 'refer', LANG: 'partial' }, ['LANG']), ACTIONS);
    expect(box(html)).toContain('还有 1 个方面的问卷没有做完：语言沟通。做完后重新生成报告，这里会跟着更新。');
    expect(button(html, 'forms')).toContain('继续做问卷');
    expect(box(html)).not.toContain('推荐');
    expect(button(render(entry('training', {}, ['LANG']), ACTIONS), 'forms')).toBe('');
  });

  it('沒有明顯問題：三個選項都在、都不標推荐', () => {
    const html = render(entry('general'), ACTIONS);
    expect(box(html)).not.toContain('推荐');
    expect(button(html, 'training')).not.toMatch(/disabled=""/);
  });

  it('舊快照沒有這一欄、或只讀（後台、列印）：整塊不出', () => {
    expect(render(entry(null), ACTIONS)).not.toContain(NEXT_STEPS_TITLE);
    expect(render(entry('training'))).not.toContain(NEXT_STEPS_TITLE);
  });
});

describe('字', () => {
  it('客戶還沒給介紹文字：常數是空的，畫面上沒有空的那一行', () => {
    // 客戶給了字、填進去之後，把這一條換成檢查那三句
    expect(Object.values(NEXT_STEP_BLURB)).toEqual(['', '', '']);
  });

  it('不出現「治疗」「Dplayer」「视频活动」', () => {
    const all = (['consult', 'training', 'complete', 'fitness', 'general'] as const).map(r => box(render(entry(r, { ATT: 'refer' }, ['LANG']), ACTIONS))).join('');
    expect(all).not.toMatch(/治疗|Dplayer|视频活动/i);
  });

  it('有兩項明顯、另一項沒做：沒做的照樣寫出來', () => {
    const facts = nextStepFacts({ version: 'x', result: 'training', reasons: [], missing: ['LANG'] }, [{ dimensionId: 'ATT', band: 'refer' }, { dimensionId: 'MOT', band: 'refer' }]);
    expect(facts).toEqual(['这次有 2 个方面需要较多支持：注意力与执行、动作发展。', '还有 1 个方面的问卷没有做完：语言沟通。']);
  });

  it('資料沒齊、沒有明顯問題：不標任何一個，體適能開放了也一樣', () => {
    expect(recommendedOption('complete', true)).toBeNull();
    expect(recommendedOption('general', true)).toBeNull();
  });
});
