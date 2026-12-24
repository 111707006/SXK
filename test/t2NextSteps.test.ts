import { describe, it, expect } from 'vitest';
import { buildFindingsV3 } from '../src/t2/findingsV3';
import { judgeDimensionsV3 } from '../src/t2/judgeV3';
import type { Grade03 } from '../src/t2/kitv3/score';
import type { ToolResultV3 } from '../src/t2/kitv3/submit';
import { CORE_DIMENSIONS, NEXT_STEPS_VERSION, nextStepsOf, resolveNextSteps, type NextStepResult } from '../src/t2/nextSteps';
import { DIMENSION_CODES } from '../src/t2/types';
import type { DimensionBand, DimensionCode, T1Flag } from '../src/t2/types';

/**
 * 「接下来可以做什么」的規則（docs/specs/client-changes-2026-12-25-four-items.md 第 2 節）。
 * 前六條是客戶文件的六個案例，編號照文件。
 */

type Bands = Partial<Record<DimensionCode, DimensionBand>>;
type Notices = { flags?: string[]; kinds?: string[] };

function input(bands: Bands, { flags = [], kinds = [] }: Notices = {}) {
  return {
    dimensions: DIMENSION_CODES.map(d => ({ dimensionId: d, band: bands[d] ?? ('clear' as const), grade03: null, drivenBy: null, tools: [], t1Flag: 0 as T1Flag })),
    notices: flags.map(flag => ({ toolId: 'X', flag })),
    t1Notices: kinds.map(kind => ({ kind, text: 'x', book: false })),
  };
}

const CASE_1: Bands = { ATT: 'refer', MOT: 'watch', SEN: 'watch', LEARN: 'watch', COG: 'watch' };

describe('客戶文件的六個案例', () => {
  it('1. 注意力 refer、另四項 watch、五項外全 clear → 体适能（单一重点）', () => {
    expect(nextStepsOf(input(CASE_1))).toEqual({ version: NEXT_STEPS_VERSION, result: 'fitness', reasons: ['core_single'], missing: [] });
  });

  it('2. 再把動作改成 refer → 训练（多项明显）', () => {
    expect(nextStepsOf(input({ ...CASE_1, MOT: 'refer' }))).toMatchObject({ result: 'training', reasons: ['core_many'] });
  });

  it('3. 案例 1 語言改 watch → 仍是体适能，原因另記（暫採放寬）；改 refer → 训练（五项外有问题）', () => {
    expect(nextStepsOf(input({ ...CASE_1, LANG: 'watch' }))).toMatchObject({ result: 'fitness', reasons: ['core_single', 'outside_watch'] });
    expect(nextStepsOf(input({ ...CASE_1, LANG: 'refer' }))).toMatchObject({ result: 'training', reasons: ['outside_refer'] });
  });

  it.each(['partial', 'not_assessed'] as const)('4. 案例 1 語言問卷沒做完（%s）→ 先補齊（资料待补）', band => {
    expect(nextStepsOf(input({ ...CASE_1, LANG: band }))).toMatchObject({ result: 'complete', reasons: ['data_missing'], missing: ['LANG'] });
  });

  it('5. 案例 1 加上能力倒退 → 咨询（专业提醒）', () => {
    expect(nextStepsOf(input(CASE_1, { flags: ['regression'] }))).toMatchObject({ result: 'consult', reasons: ['professional_notice'] });
  });

  it('6. 已有兩項 refer、另一項沒做 → 仍是训练，沒做的照樣列出', () => {
    expect(nextStepsOf(input({ ATT: 'refer', MOT: 'refer', LANG: 'partial' }))).toMatchObject({
      result: 'training',
      reasons: ['core_many', 'data_missing'],
      missing: ['LANG'],
    });
  });
});

describe('其他情形', () => {
  it('沒有 refer → general，watch 不推產品', () => {
    expect(nextStepsOf(input({}))).toMatchObject({ result: 'general', reasons: ['no_refer'] });
    expect(nextStepsOf(input({ ATT: 'watch', MOT: 'watch' }))).toMatchObject({ result: 'general', reasons: ['no_refer'] });
  });

  it('全部沒做 → 先補齊，九個都列', () => {
    const all = Object.fromEntries(DIMENSION_CODES.map(d => [d, 'not_assessed'])) as Bands;
    expect(nextStepsOf(input(all))).toMatchObject({ result: 'complete', missing: [...DIMENSION_CODES] });
  });

  it('不篩、沒有問卷的方面不算缺', () => {
    expect(nextStepsOf(input({ ...CASE_1, LEARN: 'not_screened', LANG: 'no_tool' }))).toMatchObject({ result: 'fitness', missing: [] });
  });

  it('3 歲以下學習能力 T1 就算標紅也不算缺（判定那一層就是不篩）', () => {
    const t1 = Object.fromEntries(DIMENSION_CODES.map(d => [d, d === 'LEARN' ? 2 : 0])) as Record<DimensionCode, T1Flag>;
    const dimensions = judgeDimensionsV3({ ageMonth: 30, t1, recommended: ['SXK-LDP'], results: [] });
    expect(nextStepsOf({ dimensions, notices: [] })).toMatchObject({ result: 'general', missing: [] });
  });

  it('同一方面兩份問卷都判 refer 只算一項', () => {
    const f = built([['SXK-AB', { ATT: 3 }], ['SXK-ATT', { ATT: 3 }]]);
    expect(f.dimensions.find(d => d.dimensionId === 'ATT')!.tools).toHaveLength(2);
    expect(f.nextSteps).toMatchObject({ result: 'fitness', reasons: ['core_single'] });
  });

  it.each([
    [{ flags: ['refer'] }, 'consult'],
    [{ flags: ['priority'] }, 'consult'],
    [{ flags: ['impact_high'] }, 'consult'],
    [{ kinds: ['SAFETY'] }, 'consult'],
    [{ kinds: ['MEDICAL'] }, 'consult'],
    [{ kinds: ['SOC_SIGNAL'] }, 'consult'],
    // T1 抽動那一題只留報告上方的提醒，不改結果（2026-12-25）
    [{ kinds: ['TIC'] }, 'fitness'],
    // 題目不夠、先確認聽力檢查結果：不是面談的提醒
    [{ flags: ['insufficient'] }, 'fitness'],
    [{ flags: ['too_many_na'] }, 'fitness'],
    [{ kinds: ['PREREQ'] }, 'fitness'],
  ] as Array<[Notices, NextStepResult]>)('提醒 %j → %s', (notices, result) => {
    expect(nextStepsOf(input(CASE_1, notices)).result).toBe(result);
  });

  it('2026-10-08 之前的快照沒有 t1Notices：照樣算', () => {
    const { t1Notices: _drop, ...old } = input(CASE_1);
    expect(nextStepsOf(old).result).toBe('fitness');
  });
});

describe('窮舉', () => {
  // 規則只分四類（refer／watch／沒做／其他），4^9 × 有無提醒全跑一遍，對照用白話另寫一次的規則
  const KINDS: DimensionBand[] = ['clear', 'watch', 'refer', 'partial'];

  it('每一種組合都剛好一個結果、至少一個原因；「先補齊」時補上真的可能改變結果', () => {
    const bad: string[] = [];
    const seen = new Set<string>();
    for (let n = 0; n < 4 ** 9; n++) {
      const bands: Bands = {};
      for (let i = 0, x = n; i < 9; i++, x = Math.floor(x / 4)) bands[DIMENSION_CODES[i]] = KINDS[x % 4];
      const has = (b: DimensionBand, core: boolean) => DIMENSION_CODES.filter(d => bands[d] === b && CORE_DIMENSIONS.includes(d) === core).length;
      for (const notice of [false, true]) {
        const got = nextStepsOf(input(bands, notice ? { flags: ['regression'] } : {}));
        seen.add(got.result);
        const missing = has('partial', true) + has('partial', false);
        let want: NextStepResult = 'general';
        if (has('refer', true) === 1) want = 'fitness';
        if (missing > 0) want = 'complete';
        if (has('refer', true) > 1 || has('refer', false) > 0) want = 'training';
        if (notice) want = 'consult';
        if (got.result !== want || got.reasons.length === 0 || got.missing.length !== missing) bad.push(`${JSON.stringify(bands)} → ${JSON.stringify(got)}`);
        if (got.result === 'complete') {
          const fill = (b: DimensionBand) => nextStepsOf(input(Object.fromEntries(Object.entries(bands).map(([d, v]) => [d, v === 'partial' ? b : v])))).result;
          if (fill('clear') === fill('refer')) bad.push(`補上不會改變：${JSON.stringify(bands)}`);
        }
      }
      if (bad.length > 5) break;
    }
    expect(bad).toEqual([]);
    expect([...seen].sort()).toEqual(['complete', 'consult', 'fitness', 'general', 'training']);
  }, 60_000);

  it('七種 band 兩兩混著出現（每一對方面都試過）也不丟例外', () => {
    const all: DimensionBand[] = ['clear', 'watch', 'refer', 'partial', 'not_assessed', 'no_tool', 'not_screened'];
    const results = new Set<string>();
    for (const a of DIMENSION_CODES) for (const b of DIMENSION_CODES) for (const x of all) for (const y of all) for (const rest of all) {
      const bands = { ...Object.fromEntries(DIMENSION_CODES.map(d => [d, rest])), [a]: x, [b]: y } as Bands;
      results.add(nextStepsOf(input(bands)).result);
    }
    expect([...results].every(r => ['complete', 'fitness', 'general', 'training'].includes(r))).toBe(true);
  });
});

function built(tools: Array<[string, Partial<Record<DimensionCode, Grade03>>]>, nextSteps = true) {
  const now = new Date('2026-12-25T08:00:00Z');
  const createdAt = '2026-12-24T08:00:00Z';
  return buildFindingsV3({
    t1: Object.fromEntries(DIMENSION_CODES.map(d => [d, 0])) as Record<DimensionCode, T1Flag>,
    recommended: tools.map(([id]) => id),
    records: tools.map(([toolId, grade03]) => ({
      createdAt,
      result: {
        toolkitVersion: 'kit-20260923', toolId, assessedAgeMonth: 96, rater: 'mother', context: { ageM: 96 }, answers: {},
        score: { code: toolId, form: 'x', facets: [], total: { value: null, band: null, bandName: null }, grade03, missing: [] },
        computedAt: createdAt,
      } as ToolResultV3,
    })),
    fallbackAgeMonth: 96,
    now,
    ...(nextSteps ? { nextSteps: true } : {}),
  });
}

describe('快照的可選欄位與開關', () => {
  it('沒開：連欄位都沒有，其餘逐欄相同', () => {
    const off = built([['SXK-AB', { ATT: 3 }]], false);
    const { nextSteps, ...rest } = built([['SXK-AB', { ATT: 3 }]]);
    expect('nextSteps' in off).toBe(false);
    expect(rest).toEqual(off);
    expect(nextSteps).toEqual(nextStepsOf(off));
  });

  it('A：要同時開 T2_RECOMMEND_V3；B 設了不生效、也不擋啟動', () => {
    expect(resolveNextSteps(false, { projectA: true, recommendV3: false })).toBe(false);
    expect(resolveNextSteps(true, { projectA: true, recommendV3: true })).toBe(true);
    expect(() => resolveNextSteps(true, { projectA: true, recommendV3: false })).toThrow(/T2_NEXT_STEPS=1 需要同時設 T2_RECOMMEND_V3=1/);
    expect(resolveNextSteps(true, { projectA: false, recommendV3: false })).toBe(false);
  });
});
