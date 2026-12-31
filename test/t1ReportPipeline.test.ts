import { afterEach, describe, expect, it, vi } from 'vitest';
import { T1_AGE_BANDS } from '../src/t1Data';
import { asModelOutput, generateT1Report, t1ReportInputOf, templateT1Report, validateT1Report, type T1ReportOptions } from '../src/t1report/report';
import { asModelOutputEn, generateT1ReportEn, templateT1ReportEn } from '../src/t1report/en';
import { buildT1ReportPrompt } from '../src/t1report/prompt';
import { flaggedDimensions } from '../src/t1report/answers';
import { STRAGGLER_MS, mergeParts, planParts } from '../src/t1report/pipeline';

/**
 * 只換掉沒過的那幾段（`T1_REPORT_SALVAGE`）、拆成幾段同時叫（`T1_REPORT_SPLIT`），使用者 2026-12-31。
 * 兩個都關著＝以前的行為（其他 t1Report* 測試盯著）。
 */

const band = T1_AGE_BANDS.find(b => b.minAge <= 54 && b.maxAge >= 54)!;
const dims = [...new Set(band.questions.map(q => q.dimensionId))];

/** 前 `red` 個方面全部還不能、接著 `yellow` 個有時做得到、其餘都做到。 */
function inputOf(red: number, yellow = 0) {
  const scores = dims.map((dimensionId, i) => {
    const answer = i < red ? 0 : i < red + yellow ? 1 : 2;
    const questions = band.questions.filter(q => q.dimensionId === dimensionId);
    return {
      dimensionId, dimensionName: questions[0].dimensionName, tierId: 'T1', assessedAgeMonth: 54,
      score: answer * questions.length, maxScore: questions.length * 2,
      status: answer === 0 ? 'delay' : answer === 1 ? 'borderline' : 'normal', items: questions.map(() => answer),
    };
  });
  return t1ReportInputOf({ name: '小树', ageMonth: 54, gender: 'boy' }, scores);
}
const W: T1ReportOptions = { writing: '1022' };
const good = (input: ReturnType<typeof inputOf>) => {
  const out = asModelOutput(templateT1Report(input, W)) as any;
  return { ...out, homeGuidance: out.homeGuidance.map((s: string) => s.replace('。', '，一家人一起来。')) };
};
const engineOf = (value: unknown) => async () => ({ report: value, aiEngine: 'qwen' });

it('測試用的孩子：紅幾個、黃幾個照給的', () => {
  expect(flaggedDimensions(inputOf(3, 2).answers).map(d => d.status)).toEqual(['delay', 'delay', 'delay', 'borderline', 'borderline']);
});

describe('只換掉沒過的那幾段', () => {
  const input = inputOf(3, 2);
  const template = templateT1Report(input, W);

  it('關著：錯一個詞還是整份退模板', async () => {
    const bad = good(input);
    bad.perDimension[1] = { ...bad.perDimension[1], note: '这次看到的是：孩子遇到困难时会停下来。可以这样练：每天陪孩子玩 10 分钟。' };
    const out = await generateT1Report(input, engineOf(bad), W);
    expect(out).toMatchObject({ isAiGenerated: false, aiEngine: 'template:qwen', replaced: [] });
    expect(out.report).toEqual(template);
  });

  it('說明用了禁字：只換那一段，其他留模型寫的', async () => {
    const bad = good(input);
    bad.perDimension[1] = { ...bad.perDimension[1], note: '这次看到的是：孩子遇到困难时会停下来。可以这样练：每天陪孩子玩 10 分钟。' };
    const out = await generateT1Report(input, engineOf(bad), { ...W, salvage: true });
    expect(out.isAiGenerated).toBe(true);
    expect(out.aiEngine).toBe('repaired:qwen');
    expect(out.replaced).toEqual([`perDimension ${bad.perDimension[1].dimensionId}`]);
    expect(out.report.perDimension[1]).toEqual(template.perDimension[1]);
    expect(out.report.homeGuidance).toEqual(bad.homeGuidance);
    expect(out.errors.join()).toContain('困难');
  });

  it('結論沒點名紅燈（正式站最常見）：只換結論；漏寫一個方面：補那一段；多一個欄位：丟掉', async () => {
    const bad = good(input);
    bad.summary = '小树这次筛查，各个方面都还需要多陪孩子练一练。这几个方面建议优先安排专业咨询。下一步建议做「深度评估」，看得更细。';
    bad.perDimension.splice(0, 1);
    bad.criticalMetrics = { a: 88 };
    const out = await generateT1Report(input, engineOf(bad), { ...W, salvage: true });
    expect(out.replaced).toEqual(['summary', `perDimension ${template.perDimension[0].dimensionId}`]);
    expect(out.report.summary).toBe(template.summary);
    expect(out.report.perDimension).toHaveLength(5);
    expect(out.report).not.toHaveProperty('criticalMetrics');
  });

  it.each([
    '小树各方面发展稳定，可作为日后对照的基线记录。九个方面都需要少量支持，建议进一步了解。下一步建议做「深度评估」，看得更细。',
    '小树这次筛查，各个方面都还需要多练一练。九个方面都需要少量支持，建议优先安排专业咨询。下一步建议做「深度评估」，看得更细。',
  ])('全黃的孩子，結論自己打架（%s）：補的時候換掉那一段；兩個開關都關著時照以前', async summary => {
    const child = inputOf(0, 9);
    const value = { ...good(child), summary };
    expect((await generateT1Report(child, engineOf(value), { ...W, salvage: true })).replaced).toEqual(['summary']);
    expect((await generateT1Report(child, engineOf(value), W)).report.summary).toBe(summary);
  });

  it('清單裡一條用了禁字：丟那一條、用模板補到三條', async () => {
    const bad = good(input);
    bad.homeGuidance = ['睡前一起读一本绘本，说说今天开心的事。', '孩子不愿意时要立即停下来，换一个玩法。', '出门时请孩子自己穿鞋，大人在旁边等一等。'];
    const out = await generateT1Report(input, engineOf(bad), { ...W, salvage: true });
    expect(out.replaced).toEqual(['homeGuidance[1]']);
    expect(out.report.homeGuidance).toHaveLength(3);
    expect(out.report.homeGuidance.slice(0, 2)).toEqual([bad.homeGuidance[0], bad.homeGuidance[2]]);
  });

  it.each([null, 'x', [], {}, { summary: 1, perDimension: 'x', rehabSuggestions: [1], homeGuidance: null }])('一段都不能用（%j）：整份模板，不說是 AI 寫的', async value => {
    const out = await generateT1Report(input, engineOf(value), { ...W, salvage: true });
    expect(out).toMatchObject({ isAiGenerated: false, aiEngine: 'template:qwen', replaced: [] });
    expect(out.report).toEqual(template);
  });

  it('補過的報告一定過同一支驗證器（各種紅黃 × 每一段輪流壞掉）', async () => {
    for (const [r, y] of [[9, 0], [0, 9], [1, 0], [3, 3], [0, 0]]) {
      const child = inputOf(r, y);
      for (const field of ['summary', 'nextSteps', 'rehabSuggestions', 'homeGuidance', 'perDimension']) {
        const out = await generateT1Report(child, engineOf({ ...good(child), [field]: '坏掉' }), { ...W, salvage: true });
        expect(out.isAiGenerated, `${r}/${y} ${field}`).toBe(true);
        expect(validateT1Report(asModelOutput(out.report), child, W)).toMatchObject({ ok: true });
      }
    }
  });
});

describe('拆成幾段同時叫', () => {
  it('結論一段、清單一段、說明每三個一段；全綠只有前兩段', () => {
    expect(planParts(['a', 'b', 'c', 'd', 'e'])).toEqual(['summary', 'lists', ['a', 'b', 'c'], ['d', 'e']]);
    expect(planParts([])).toEqual(['summary', 'lists']);
  });

  it('合起來：每一段只收它該寫的，多寫的不收', () => {
    expect(mergeParts([
      { part: 'summary', value: { summary: 's', homeGuidance: ['不要'], perDimension: [{ dimensionId: 'a', note: '不要' }] } },
      { part: 'lists', value: { summary: '不要', homeGuidance: ['h'], criticalMetrics: 1 } },
      { part: ['a'], value: { summary: '不要', perDimension: [{ dimensionId: 'a', note: 'A' }, { dimensionId: 'z', note: 'Z' }] } },
      { part: ['b'], value: null },
    ])).toEqual({ summary: 's', homeGuidance: ['h'], perDimension: [{ dimensionId: 'a', note: 'A' }] });
  });

  /** 照提示裡要的那一部分回答的假模型。 */
  const fake = (input: ReturnType<typeof inputOf>, fail: (user: string) => boolean = () => false) => vi.fn(async (system: string, user: string) => {
    if (fail(user)) throw new Error('逾時');
    const all = good(input);
    if (user.includes('perDimension 就写这几个')) return { report: { perDimension: all.perDimension.filter((d: any) => user.includes(`dimensionId: ${d.dimensionId}`)) }, aiEngine: 'qwen' };
    const { summary, nextSteps, rehabSuggestions, homeGuidance } = all;
    return { report: system.includes('- summary：') ? { summary, nextSteps } : { rehabSuggestions, homeGuidance }, aiEngine: 'qwen' };
  });

  it('五個方面叫四次，合起來與整份一樣', async () => {
    const input = inputOf(3, 2);
    const engine = fake(input);
    const out = await generateT1Report(input, engine, { ...W, split: true });
    expect(engine).toHaveBeenCalledTimes(4);
    expect(out).toMatchObject({ isAiGenerated: true, aiEngine: 'qwen', replaced: [] });
    expect(out.report.perDimension.map(d => d.dimensionId)).toEqual(flaggedDimensions(input.answers).map(d => d.dimensionId));
  });

  it('全綠只叫兩次（沒有說明要寫）', async () => {
    const engine = fake(inputOf(0));
    const out = await generateT1Report(inputOf(0), engine, { ...W, split: true });
    expect(engine).toHaveBeenCalledTimes(2);
    expect(out.isAiGenerated).toBe(true);
  });

  it('一段叫不到：有 salvage 就只補那一段，沒有就整份模板；全部叫不到是 all_engines_failed', async () => {
    const input = inputOf(3, 2);
    const last = (u: string) => u.includes('perDimension 就写这几个') && !u.includes(`dimensionId: ${flaggedDimensions(input.answers)[0].dimensionId}`);
    const fixed = await generateT1Report(input, fake(input, last), { ...W, split: true, salvage: true });
    expect(fixed.replaced).toHaveLength(2);
    expect(fixed.isAiGenerated).toBe(true);
    expect((await generateT1Report(input, fake(input, last), { ...W, split: true })).isAiGenerated).toBe(false);
    expect((await generateT1Report(input, fake(input, () => true), { ...W, split: true, salvage: true })).aiEngine).toBe('template:all_engines_failed');
  });

  it('一段一直沒回來：第一段回來後再等一會兒就用模板補那一段，不拖住整份', async () => {
    vi.useFakeTimers();
    try {
      const input = inputOf(3, 2);
      const answer = fake(input);
      const stuck = (system: string, user: string) => (system.includes('- summary：') ? new Promise<never>(() => {}) : answer(system, user));
      const pending = generateT1Report(input, stuck, { ...W, split: true, salvage: true });
      await vi.advanceTimersByTimeAsync(STRAGGLER_MS - 1);
      let done = false;
      void pending.then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect((await pending).replaced).toEqual(['summary', 'nextSteps']);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('提示：結論那段列出每一個紅燈的名字；清單那段不寫結論、不逐個方面講；說明那段只給自己的方面', () => {
    const input = inputOf(9);
    const overall = buildT1ReportPrompt(input, W, 'summary');
    for (const d of input.answers.dimensions) expect(overall.user.split('\n').find(l => l.startsWith('「需要较多支持」的方面'))).toContain(d.dimensionName);
    for (const field of ['perDimension', 'rehabSuggestions', 'homeGuidance']) expect(overall.system).not.toContain(`- ${field}：`);
    const lists = buildT1ReportPrompt(input, W, 'lists');
    for (const field of ['perDimension', 'summary', 'nextSteps']) expect(lists.system).not.toContain(`- ${field}：`);
    expect(lists.system).toContain('不点名任何方面');
    for (const part of [lists, buildT1ReportPrompt(input, W, [input.answers.dimensions[0].dimensionId])]) {
      expect(part.system).not.toContain('只能用在「需要较多支持」的方面');
    }
    const allYellow = buildT1ReportPrompt(inputOf(0, 9), W, 'summary').user;
    expect(allYellow).toContain('不是全部稳定');
    expect(allYellow).toContain('整份都不要提专业咨询');
    expect(buildT1ReportPrompt(inputOf(0), W, 'summary').user).toContain('这次全部稳定');
    const [first, second] = input.answers.dimensions;
    const notes = buildT1ReportPrompt(input, W, [first.dimensionId]);
    expect(notes.system).toContain('- perDimension：');
    expect(notes.system).not.toContain('- summary：');
    expect(notes.user).toContain(`dimensionId: ${first.dimensionId}`);
    expect(notes.user).not.toContain(`dimensionId: ${second.dimensionId}`);
  });
});

it('英文報告走同一套：壞一段只補一段', async () => {
  const input = inputOf(2, 1);
  const bad = asModelOutputEn(templateT1ReportEn(input)) as any;
  bad.nextSteps = 'Severe delay.';
  const out = await generateT1ReportEn(input, engineOf(bad), { salvage: true });
  expect(out).toMatchObject({ isAiGenerated: true, replaced: ['nextSteps'], aiEngine: 'repaired:qwen' });
  expect(out.report.lang).toBe('en');
});

describe('開關', () => {
  afterEach(() => {
    process.env.T1_REPORT_SALVAGE = '';
    process.env.T1_REPORT_SPLIT = '';
    vi.resetModules();
  });
  it('沒開 T1_REPORT_REAL 就開這兩個：起不來', async () => {
    process.env.T1_REPORT_REAL = '';
    process.env.T1_REPORT_SPLIT = '1';
    await expect(import('../server')).rejects.toThrow(/require T1_REPORT_REAL/);
  }, 60_000);
});
