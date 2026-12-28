import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ScaleDetailCard from '../src/components/ScaleDetailCard';
import { T2ReportSnapshot, type T2ReportEntry } from '../src/components/T2Report';
import type { ScaleDetailEntry, T2FindingsV3 } from '../src/t2/findingsV3';
import { buildFindingsV3 } from '../src/t2/findingsV3';
import { KITV3_BANKS } from '../src/t2/kitv3';
import { askedItems, scoreKitV3 } from '../src/t2/kitv3/score';
import { templateProseV3 } from '../src/t2/report';
import { scaleDetailOf } from '../src/t2/scaleDetail';
import { SCHOOL_AGE_NO_TOOL_SENTENCE } from '../src/t2/report/sentences';
import { clientWording } from '../src/t2/scaleDetailCopy';
import { DIMENSION_CODES, type DimensionCode, type T1Flag } from '../src/t2/types';

/** 客戶 2026-12-28 對「深度评估」的標註：改字、紅色標示、多份問卷用按鈕切換、入口少繞一圈。 */

function scaleEntry(code: string): ScaleDetailEntry {
  const bank = KITV3_BANKS[code];
  const context = { ageM: 72, inSchool: true };
  const answers: Record<string, number | null> = {};
  askedItems(bank, context).forEach(({ section, item }, i) => {
    const sec = bank.forms.flatMap(f => f.sections).find(s => s.key === section)!;
    const vals = bank.options[sec.options].map(o => o.value).filter((v): v is number => typeof v === 'number');
    answers[item.key] = vals[i % vals.length];
  });
  return { toolId: code, detail: scaleDetailOf({ bank, answers, score: scoreKitV3(bank, answers, context), context })! };
}

function report(scaleDetails: ScaleDetailEntry[], proseOver: { overview?: string } = {}): string {
  const findings: T2FindingsV3 = {
    ...buildFindingsV3({
      t1: Object.fromEntries(DIMENSION_CODES.map(d => [d, 2])) as Record<DimensionCode, T1Flag>,
      t1Notices: [], recommended: [], records: [], fallbackAgeMonth: 72, now: new Date('2026-12-28T02:00:00Z'),
    }),
    scaleDetails,
  };
  const entry: T2ReportEntry = {
    id: 1, createdAt: '2026-12-28T02:00:00.000Z', findings, prose: { ...templateProseV3({ findings }), ...proseOver }, isAiGenerated: false, aiEngine: 'template:x',
  };
  return renderToStaticMarkup(createElement(T2ReportSnapshot, { entry, childName: '小明' }));
}

describe('改字（以前存下的報告也換）', () => {
  it('完整的发展评估 → 专家1V1；其餘不動', () => {
    expect(clientWording('多数适龄项目尚未达成，建议近期安排完整的发展评估，并同时确认视力与听力检查结果。'))
      .toBe('多数适龄项目尚未达成，建议近期安排专家1V1进行发展评估，并同时确认视力与听力检查结果。');
    expect(clientWording('建议安排专业评估。')).toBe('建议安排专业评估。');
  });

  it('超出家长自填工具的适用范围 → 超出适用范围', () => {
    expect(clientWording('因孩子年龄已超出家长自填工具的适用范围，本次未获得结果。')).toBe('因孩子年龄已超出适用范围，本次未获得结果。');
    expect(clientWording('年龄超出了家长自填问卷的适用范围')).toBe('年龄超出了适用范围');
    expect(clientWording('年龄超出家长自填工具适用范围')).toBe('年龄超出适用范围');
  });

  it('其他地方的「家长自填工具」→「适龄问卷」；九宮格下面的固定句也換了', () => {
    expect(clientWording('动作发展因年龄暂无家长自填工具，但筛查有标记，建议预约专家当面了解。'))
      .toBe('动作发展因年龄暂无适龄问卷，但筛查有标记，建议预约专家当面了解。');
    expect(clientWording('目前没有适合的家长自填量表')).toBe('目前没有适龄问卷');
    expect(SCHOOL_AGE_NO_TOOL_SENTENCE).toBe('6 岁以上的认知、语言、动作目前没有适龄问卷，建议到院做专业评估');
  });

  it('總覽與各方面的字也過這一層（以前的報告打開就換）', () => {
    const html = report([], { overview: '动作发展因年龄暂无家长自填工具。' });
    expect(html).toContain('动作发展因年龄暂无适龄问卷。');
    expect(html).not.toContain('家长自填');
  });

  it('量表详解的卡用換過的字', () => {
    const e = scaleEntry('SXK-ADL');
    const html = renderToStaticMarkup(createElement(ScaleDetailCard, { entry: { ...e, detail: { ...e.detail, overall: '建议近期安排完整的发展评估。' } } }));
    expect(html).toContain('建议近期安排专家1V1进行发展评估。');
  });
});

describe('量表详解：一份一顆按鈕', () => {
  const two = report([scaleEntry('SXK-ADL'), scaleEntry('SXK-ASB')]);

  it('兩份：兩顆按鈕、先出第一份，第二份只在列印時出', () => {
    expect(two.match(/id="t2v3-scale-tab-/g)).toHaveLength(2);
    expect(two.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(two).toMatch(/<div class=""><article[^>]*data-scale="SXK-ADL"/);
    expect(two).toMatch(/<div class="hidden print:block"><article[^>]*data-scale="SXK-ASB"/);
  });

  it('按鈕不印；只有一份時不出按鈕', () => {
    expect(two).toMatch(/class="[^"]*print:hidden[^"]*"[^>]*id="t2v3-scale-tabs"/);
    expect(report([scaleEntry('SXK-ADL')])).not.toContain('t2v3-scale-tabs');
  });

  it('最後一種作答（还不会／常出现）用紅色', () => {
    expect(two).toContain('bg-red-500');
  });
});

describe('入口', () => {
  const app = readFileSync('src/App.tsx', 'utf8');

  it('已解鎖而且有需要支持的方面：直接到問卷清單；人已經在深度評估裡就不再出「下一步」', () => {
    expect(app).toMatch(/const openDeepAssessment = \(\) => \{\s*if \(t2Access === 'open' && completedScores\.some\(s => s\.tierId === 'T1' && s\.status !== 'normal'\)\) \{\s*setSelectedDimensionId\(null\);\s*setCurrentView\('t2_assessment'\);/);
    expect(app).toContain("!['paywall', 't2_assessment', 't2_report'].includes(currentView)");
  });
});
