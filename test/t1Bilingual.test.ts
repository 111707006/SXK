import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { T1_AGE_BANDS, getT1AgeBand } from '../src/t1Data';
import { DIMENSIONS_DATA } from '../src/data';
import {
  DIMENSION_NAME_EN, DIMENSION_SHORT_EN, T1_BAND_NAME_EN, T1_QUESTION_TEXT_EN, localizeQuestion,
} from '../src/i18n/t1En';
import { STATUS_WORDING_EN, formatAgeIn, listEn } from '../src/i18n/common';
import { effectiveLang } from '../src/i18n/lang';
import { ABILITY_LINKS, ABILITY_LINK_WHY_EN, ABILITY_MAP_COPY_EN, linkKey, linkSentences, abilityLinksFor } from '../src/t1report/abilityLinks';
import {
  EN_BANNED_PATTERNS, asModelOutputEn, findT1ReportViolationsEn, generateT1ReportEn, sentencesOfEn,
  templateT1ReportEn, validateT1ReportEn, NOTE_OPENING_EN,
} from '../src/t1report/en';
import { reportLangOf } from '../src/t1report/shape';
import { renderableReportOf } from '../src/utils/reportHistory';
import { flaggedDimensions } from '../src/t1report/answers';
import { baselineCases } from './helpers/t1ReportBaseline';

/**
 * T1 中英雙語（`T1_BILINGUAL`，規格 docs/specs/t1-bilingual.md）。
 * 英文題目對得上中文題目、英文模板每一案都過英文驗證器、驗證器擋得住壞輸出、快照帶 `lang` 讀回來不掉。
 */

const allQuestions = T1_AGE_BANDS.flatMap(b => b.questions);

describe('英文題目與名稱', () => {
  it('180 題每一題都有英文，沒有多的', () => {
    expect(allQuestions).toHaveLength(180);
    for (const q of allQuestions) expect(T1_QUESTION_TEXT_EN[q.id], q.id).toBeTruthy();
    expect(Object.keys(T1_QUESTION_TEXT_EN).sort()).toEqual(allQuestions.map(q => q.id).sort());
  });

  it('英文題目沒有中文字', () => {
    for (const [id, text] of Object.entries(T1_QUESTION_TEXT_EN)) expect(/[一-鿿]/.test(text), id).toBe(false);
  });

  it('九個方面、五個年齡段都有英文名與短名', () => {
    for (const d of DIMENSIONS_DATA) {
      expect(DIMENSION_NAME_EN[d.id], d.id).toBeTruthy();
      expect(DIMENSION_SHORT_EN[d.id], d.id).toBeTruthy();
      // 雷達圖與關聯圖的軸名放不下長字（見 ReportBody 的雷達圖說明）
      expect(DIMENSION_SHORT_EN[d.id].length, d.id).toBeLessThanOrEqual(10);
    }
    for (const b of T1_AGE_BANDS) expect(T1_BAND_NAME_EN[b.id], b.id).toBeTruthy();
  });

  it('換語言只換字，計分欄位不動', () => {
    const q = getT1AgeBand(30).questions[0];
    const en = localizeQuestion(q, 'en');
    expect(en.id).toBe(q.id);
    expect(en.dimensionId).toBe(q.dimensionId);
    expect(en.options.map(o => o.score)).toEqual(q.options.map(o => o.score));
    expect(en.text).not.toBe(q.text);
    expect(localizeQuestion(q, 'zh')).toBe(q);
  });
});

describe('語言開關', () => {
  it('開關關著一律中文，就算手機上存過 en', () => {
    expect(effectiveLang(false, 'en')).toBe('zh');
    expect(effectiveLang(true, 'en')).toBe('en');
    expect(effectiveLang(true, 'zh')).toBe('zh');
  });

  it('年齡與清單的英文寫法', () => {
    expect(formatAgeIn('en', 27)).toBe('2 yr 3 mo');
    expect(formatAgeIn('en', 24)).toBe('2 yr');
    expect(formatAgeIn('en', 5)).toBe('5 mo');
    expect(listEn(['A'])).toBe('A');
    expect(listEn(['A', 'B', 'C'])).toBe('A, B, and C');
    expect(listEn(['A', 'B'])).toBe('A and B');
    expect(listEn(['Emotions and behavior', 'Self-care and adaptation'])).toBe('Emotions and behavior as well as Self-care and adaptation');
  });
});

describe('英文的固定字沒有禁字', () => {
  const fixed = [
    ...Object.values(STATUS_WORDING_EN).flatMap(w => [w.label, w.tag, w.describe]),
    ...Object.values(DIMENSION_NAME_EN),
    ...Object.values(ABILITY_LINK_WHY_EN),
    ABILITY_MAP_COPY_EN.title, ABILITY_MAP_COPY_EN.subtitle, ABILITY_MAP_COPY_EN.hint,
  ];
  it.each(fixed)('%s', text => {
    expect(EN_BANNED_PATTERNS.filter(p => p.test(text)).map(String)).toEqual([]);
  });

  it('十二條關聯都有英文句，點開的說明是英文', () => {
    for (const l of ABILITY_LINKS) expect(ABILITY_LINK_WHY_EN[linkKey(l)], linkKey(l)).toBeTruthy();
    const views = abilityLinksFor(() => 'delay');
    for (const v of views) {
      const lines = linkSentences(v, 'en');
      expect(lines).toHaveLength(2);
      for (const t of lines) expect(/[一-鿿]/.test(t), t).toBe(false);
    }
  });
});

describe('英文模板（年齡段 × 作答 × 有沒有逐題作答）', () => {
  it.each(baselineCases().map(c => [c.key, c.input] as const))('%s', (_key, input) => {
    for (const nextStep of ['t2', 'expert'] as const) {
      const r = templateT1ReportEn(input, { nextStep });
      expect(r.lang).toBe('en');
      const checked = validateT1ReportEn(asModelOutputEn(r), input, { nextStep });
      expect(checked.ok, checked.ok ? '' : checked.errors.join('\n')).toBe(true);
      expect(sentencesOfEn(r.summary)).toHaveLength(3);
      expect(r.perDimension.map(n => n.dimensionId)).toEqual(flaggedDimensions(input.answers).map(d => d.dimensionId));
      for (const n of r.perDimension) expect(n.note.startsWith(NOTE_OPENING_EN), n.note).toBe(true);
      const all = [r.summary, r.prognosisPrediction, ...r.rehabSuggestions, ...r.homeGuidance, ...r.perDimension.map(n => n.note)].join('\n');
      // 孩子的名字（森森）是家長填的，照原樣；其他地方沒有中文字
      expect(/[一-鿿]/.test(all.split(input.child.name ?? '').join(''))).toBe(false);
      if (nextStep === 'expert') expect(all).not.toMatch(/\bT2\b|in-depth assessment/i);
    }
  });
});

describe('英文驗證器擋得住', () => {
  const input = baselineCases().find(x => x.key.endsWith('/mixed/items'))!.input;
  const good = () => asModelOutputEn(templateT1ReportEn(input)) as any;
  const errorsOf = (v: unknown) => {
    const r = validateT1ReportEn(v, input);
    return r.ok ? [] : r.errors;
  };

  it('好的那份過', () => expect(errorsOf(good())).toEqual([]));

  it('中文字', () => {
    const v = good();
    v.summary = v.summary.replace('.', '。');
    expect(errorsOf(v).join('\n')).toMatch(/Chinese|sentences/);
  });

  it('禁字（diagnosis、delay、autism）', () => {
    for (const word of ['a possible diagnosis', 'a developmental delay', 'signs of autism']) {
      const v = good();
      v.homeGuidance = [...v.homeGuidance.slice(0, -1), `Watch for ${word} at home and keep notes every day.`];
      expect(errorsOf(v).length, word).toBeGreaterThan(0);
    }
  });

  it('預測沒有接免責句', () => {
    const v = good();
    v.nextSteps = `${v.nextSteps} Most children catch up within 8 weeks.`;
    expect(errorsOf(v).length).toBeGreaterThan(0);
  });

  it('少了一個被標記的方面、多了一個沒被標記的方面', () => {
    const v = good();
    v.perDimension = v.perDimension.slice(1);
    expect(errorsOf(v).join('\n')).toMatch(/missing/);
  });

  it('說明沒有用固定的開頭', () => {
    const v = good();
    v.perDimension[0].note = v.perDimension[0].note.replace(NOTE_OPENING_EN, 'We saw:');
    expect(errorsOf(v).join('\n')).toMatch(/must start with/);
  });

  it('結論不是三句', () => {
    const v = good();
    v.summary = `${v.summary} Keep going.`;
    expect(errorsOf(v).join('\n')).toMatch(/three sentences/);
  });

  it('多的欄位', () => {
    expect(errorsOf({ ...good(), extra: 'x' }).join('\n')).toMatch(/unknown fields/);
  });

  it('模型寫回來的彎引號換成直的（思源黑体的彎引號是全形寬）', () => {
    const v = good();
    v.summary = v.summary.replace(/'/g, '’');
    v.homeGuidance = v.homeGuidance.map((t: string) => `${t} Try “one more”.`.replace(/'/g, '’'));
    const r = validateT1ReportEn(v, input);
    expect(r.ok).toBe(true);
    if (r.ok) expect(JSON.stringify(r.report)).not.toMatch(/[‘’“”]/);
  });

  it('禁字掃描不算題目原文', () => {
    const q = 'Does your child show a delay in walking?';
    expect(findT1ReportViolationsEn(`For “${q}”, the answer was “Not yet”.`, [q])).toEqual([]);
  });
});

describe('英文不用彎引號（思源黑体的 ’ “ ” 是全形寬，「Child’ s」會空一格）', () => {
  it('題目、模板、關聯圖的英文都是直引號', () => {
    for (const [id, text] of Object.entries(T1_QUESTION_TEXT_EN)) expect(text, id).not.toMatch(/[‘’“”]/);
    for (const c of baselineCases()) expect(JSON.stringify(templateT1ReportEn(c.input)), c.key).not.toMatch(/[‘’“”]/);
    expect(JSON.stringify({ ABILITY_LINK_WHY_EN, ABILITY_MAP_COPY_EN })).not.toMatch(/[‘’“”]/);
  });

  it('畫面上 tr() 的英文那一半是直引號', () => {
    const files = [
      'src/App.tsx', 'src/components/AuthScreen.tsx', 'src/components/ChildProfileForm.tsx', 'src/components/T1Screening.tsx',
      'src/components/T1SupplementStep.tsx', 'src/components/OutOfRangeCard.tsx', 'src/components/AgeBandDriftNotice.tsx',
      'src/components/PrintButton.tsx', 'src/components/WecomQr.tsx', 'src/components/ReportRealBlocks.tsx',
      'src/components/AnalysisReport.tsx', 'src/components/ledo/LedoDashboard.tsx', 'src/components/ledo/LedoReportLibrary.tsx',
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
      // 英文字中間的 ’ 一定是英文（中文不會這樣用）
      expect(src.match(/[A-Za-z]’[A-Za-z]/g), f).toBeNull();
    }
  });
});

describe('頁首的系統名有英文（使用者 2026-12-04：EN 時頁首、帳號、登出一起換）', () => {
  it('三個產品都有 headerTitleEn（A、B、成人 ADHD）；B 不帶品牌名', () => {
    // Windows 簽出是 CRLF：先換成 LF 再比（不然本機一定紅）。
    const src = fs.readFileSync(path.resolve(__dirname, '../src/productConfig.ts'), 'utf8').replace(/\r\n/g, '\n');
    const values = [...src.matchAll(/\n\s*headerTitleEn: (.+),\n/g)].map(m => m[1]);
    expect(values).toHaveLength(3);
    expect(values[1]).toBe("'Child Development Assessment System'");
    expect(values[1]).not.toMatch(/SenXinKang|森心康/);
    expect(values[2]).not.toMatch(/SenXinKang|森心康/);
  });

  it('頁首的帳號與登出走 tr()', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    expect(app).toContain("tr('当前账户', 'Account')");
    expect(app).toContain("tr('退出登录', 'Log out')");
    expect(app).toContain('tr(PRODUCT.brand.headerTitle, PRODUCT.brand.headerTitleEn)');
  });
});

describe('生成：模型過驗證、不過退模板、全掛退模板', () => {
  const input = baselineCases().find(x => x.key.endsWith('/mixed/items'))!.input;
  it('三種出口', async () => {
    const ok = await generateT1ReportEn(input, async () => ({ report: asModelOutputEn(templateT1ReportEn(input)), aiEngine: 'qwen-x' }));
    expect(ok).toMatchObject({ isAiGenerated: true, aiEngine: 'qwen-x' });
    const bad = await generateT1ReportEn(input, async () => ({ report: { summary: '中文' }, aiEngine: 'doubao-y' }));
    expect(bad).toMatchObject({ isAiGenerated: false, aiEngine: 'template:doubao-y' });
    expect(bad.report.lang).toBe('en');
    const down = await generateT1ReportEn(input, async () => { throw new Error('down'); });
    expect(down).toMatchObject({ isAiGenerated: false, aiEngine: 'template:all_engines_failed' });
  });
});

describe('快照的語言', () => {
  const input = baselineCases().find(x => x.key.endsWith('/mixed/items'))!.input;
  it('英文報告收乾淨之後 lang 還在；中文報告沒有這一欄', () => {
    const en = templateT1ReportEn(input);
    expect(reportLangOf(en)).toBe('en');
    const record = { id: 'r1', createdAt: '2026-12-03T00:00:00Z', childName: 'X', scores: [], aiReport: en };
    const clean = renderableReportOf(record)!;
    expect(clean.aiReport.lang).toBe('en');
    expect(reportLangOf(clean.aiReport)).toBe('en');
    expect(reportLangOf({ ...en, lang: 'fr' })).toBe('zh');
    expect(reportLangOf({ summary: '中文' })).toBe('zh');
  });
});

describe('T1_BILINGUAL 的值', () => {
  afterEach(() => {
    process.env.T1_REPORT_REAL = '';
    process.env.T1_BILINGUAL = '';
    vi.resetModules();
  });

  it('認不得的值讓 server.ts 載入失敗', async () => {
    process.env.T1_REPORT_REAL = '1';
    process.env.T1_BILINGUAL = 'yes';
    await expect(import('../server')).rejects.toThrow(/T1_BILINGUAL/);
  }, 60_000);

  it('沒開 T1_REPORT_REAL：載入失敗', async () => {
    process.env.T1_BILINGUAL = '1';
    await expect(import('../server')).rejects.toThrow(/T1_BILINGUAL requires T1_REPORT_REAL/);
  }, 60_000);
});
