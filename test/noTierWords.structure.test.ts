import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

/**
 * 客戶 2026-12-21：兩個系統的畫面統一不寫「T1／T2」。家長端 50496f4 改過一輪，後台漏了優惠券、素材、對帳那幾處
 * （2026-12-22 補）。這裡看語法樹裡的字串與 JSX 文字，註解與識別碼不算。
 */
const ROOT = path.resolve(__dirname, '..');

/**
 * 不看的檔：T3 舊面板那幾支家長走不到；`AnalysisReport` 與 `productConfig` 只剩 1022 開關關著的舊字（正式站都開著），
 * `productConfig` 另有查產物用的隱藏標記「T1 版」。
 */
const SKIP = new Set([
  'src/components/AssessmentPanel.tsx',
  'src/components/MotionVideoAssessment.tsx',
  'src/components/SpecializedReportView.tsx',
  'src/components/AnalysisReport.tsx',
]);
const TIER = /(?<![A-Za-z0-9_])T[12](?![A-Za-z0-9_])/;
const DIRS = ['src/admin', 'src/components', 'src/home', 'src/i18n', 'src/revenueSplit', 'src/serviceRelations', 'src/legal'];
const FILES = ['src/App.tsx', 'src/wording1022.ts'];

const walk = (rel: string): string[] =>
  fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }).flatMap(e => {
    const next = `${rel}/${e.name}`;
    return e.isDirectory() ? walk(next) : /\.tsx?$/.test(e.name) ? [next] : [];
  });

function tierTexts(rel: string): string[] {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  if (!TIER.test(text)) return []; // 整檔都沒有就不必解析語法樹（全部解析要好幾秒）
  const src = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (TIER.test(node.text) && /[\u4e00-\u9fff]/.test(node.text)) {
        hits.push(`${rel}:${src.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.text.trim().slice(0, 60)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return hits;
}

describe('畫面上不寫 T1／T2', () => {
  it('家長端與後台的字串、JSX 文字都沒有', () => {
    const files = [...DIRS.flatMap(walk), ...FILES].filter(f => !SKIP.has(f));
    expect(files.length).toBeGreaterThan(80);
    expect(files.flatMap(tierTexts)).toEqual([]);
  }, 30_000);
});
