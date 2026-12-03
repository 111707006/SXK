import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bandScores } from './helpers/t1Scores';

/**
 * 交卷即生成報告（issue #79，ADR-0014）。1022 開著時：T1 交卷直接交給上層（結論頁走不到）、上層當下存成績、
 * 報告頁一進來就生成新的一份；生成前只有「正在生成」，沒有摘要、生成器卡與「9 维度评估结果明细」。
 * 關著時三畫面流程照舊。
 */

const AGE = 30;
const scores = bandScores(AGE, () => 1);

async function renderReport(ui1022: '0' | '1') {
  vi.resetModules();
  vi.stubEnv('VITE_UI_1022', ui1022);
  const { default: AnalysisReport } = await import('../src/components/AnalysisReport');
  return renderToStaticMarkup(createElement(AnalysisReport, {
    child: { name: '森森', ageMonth: AGE, gender: 'boy' } as never,
    completedScores: scores,
    onBack: () => {},
    onSaveReportToHistory: () => {},
    generateOnOpen: true,
  }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('報告頁生成前', () => {
  it('1022 開著：只有「正在生成」', async () => {
    const html = await renderReport('1');
    expect(html).toContain('id="report-generating"');
    expect(html).toContain('正在生成报告');
    expect(html).not.toContain('9 维度评估结果明细');
    expect(html).not.toContain('先看这几项');
    expect(html).not.toContain('ai-report-trigger-btn');
    expect(html).not.toContain('一键生成');
    expect(html).not.toContain('报告生成器');
  });

  it('關著：生成器卡與明細照舊', async () => {
    const html = await renderReport('0');
    expect(html).not.toContain('id="report-generating"');
    expect(html).toContain('ai-report-trigger-btn');
    expect(html).toContain('9 维度评估结果明细');
  });
});

describe('結論頁在 1022 走不到', () => {
  const src = readFileSync('src/components/T1Screening.tsx', 'utf8');

  it('交卷：開著先到补充资料、那一步才交給上層（#83），不設 isCompleted', () => {
    const submit = src.slice(src.indexOf('const handleSubmitT1'), src.indexOf('const handleActivateDeepAssessment'));
    expect(submit).toMatch(/if \(PRODUCT\.features\.ui1022\) \{\s*setAtSupplement\(true\);[\s\S]*?return;\s*\}\s*const scores = scoreAnswers\(\);\s*setCalculatedScores\(scores\);\s*setIsCompleted\(true\);/);
    // 專案 B（沒有 T2）在 1022 不走补充资料：直接交給上層（結論頁在 1022 也走不到，2026-11-19）
    expect(submit).toMatch(/if \(PRODUCT\.features\.ui1022 && !PRODUCT\.features\.tier2And3\) \{\s*clearT1Draft\(\);\s*onSaveT1Results\(scoreAnswers\(\)\);\s*return;\s*\}/);
    expect(submit).toContain('onSaveT1Results(scoreAnswers(), applySupplement(child, supplement));');
    expect(submit).not.toMatch(/handleSubmitWithSupplement[\s\S]*setIsCompleted/);
  });

  it('結論頁那一段本身也擋著開關', () => {
    expect(src).toContain('if (isCompleted && !PRODUCT.features.ui1022) {');
  });

  it('最後一題的按鈕是「下一步」，补充资料那一步是「生成报告」', () => {
    // 專案 B 沒有补充资料那一步，最後一題直接生成報告（2026-11-19）
    expect(src).toContain("PRODUCT.features.tier2And3 ? '下一步' : '生成报告'");
    // 雙語：英文時另一組字（中文那一半不變）
    expect(src).toContain("PRODUCT.features.tier2And3 ? 'Next' : 'Generate report'");
    expect(readFileSync('src/components/T1SupplementStep.tsx', 'utf8')).toContain("{tr(WORDING_1022.buttons.generateReport, 'Generate report')}");
  });
});

describe('上層：交卷當下就存、生成新的一份', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const start = app.indexOf('onSaveT1Results={(t1Scores, childWithSupplement) => {');
  const onSave = app.slice(start, app.indexOf('</div>', start));

  it('開著：存到雲端、到報告頁就生成、不接舊報告', () => {
    expect(onSave).toMatch(/if \(PRODUCT\.features\.ui1022\) \{[\s\S]*syncToCloud\(savedChild, finalScores, orders, reportHistory\);[\s\S]*setT1ReportGenerate\(true\); setFreshT1Report\(true\);/);
    expect(app).toContain('resumeFrom={freshT1Report ? null : liveReportResume}');
  });

  it('關著：照舊不自己生成', () => {
    expect(onSave).toMatch(/\} else \{[\s\S]*setT1ReportGenerate\(false\); setFreshT1Report\(false\);/);
  });

  it('其他進報告頁的路都清掉「新的一份」', () => {
    const sets = app.match(/setT1ReportGenerate\((true|false)\);(?! setFreshT1Report)/g);
    expect(sets).toBeNull();
  });
});
