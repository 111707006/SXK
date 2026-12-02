import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADULT_PAGES, bridgeTag, moduleForHost, patchPage } from '../src/adhd/page';
import { buildPageFiles } from '../src/adhd/pageFiles';
import { recolorPage } from '../src/adhd/recolor';
import { PSYCH_AREAS, checkPsychPayload, psychResult } from '../src/adhd/psychPayload';

const ROOT = join(__dirname, '..');
const page = ADULT_PAGES.psych;
const original = readFileSync(join(ROOT, page.file), 'utf8');
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/psychPayload.json'), 'utf8'));

/**
 * 成人心理（情緒行為綜合篩查量表·成人版，2026-12-02）：客戶原檔換色＋一行 bridge；列表的結論照頁面的規則算。
 */
describe('成人心理頁面：客戶原檔換色＋一行 bridge', () => {
  it('站上那一份＝換過色的原檔在 </body> 前多一段它自己的 bridgeTag', () => {
    const { html, bridgeVersion } = buildPageFiles(ROOT, page);
    const recolored = recolorPage(original);
    const at = recolored.indexOf('</body>');
    expect(html).toBe(recolored.slice(0, at) + bridgeTag(bridgeVersion, '/psych/bridge.js') + recolored.slice(at));
  });

  it('bridge 依賴的全域都在客戶原檔裡；少一個就丟錯', () => {
    for (const p of page.probes) expect(original.includes(p.text), p.name).toBe(true);
    expect(() => patchPage(page, original.replace('function finish(){', 'function finishX(){'), 'abcdef012345')).toThrow(/finish/);
  });

  it('頁面上的七個方面與這裡的順序、名字一致（客戶換版要對一次）', () => {
    const areas = original.match(/const areas=\{([^}]*)\}/)![1];
    expect(areas).toBe(PSYCH_AREAS.map(a => `${a.key}:'${a.name}'`).join(','));
  });

  it('頁面的計分與關注規則還是這裡抄的那一套（客戶換版要對一次）', () => {
    expect(original).toContain('const attention=d=>Math.max(d.score>=16?3:d.score>=11?2:d.score>=6?1:0,d.high?1:0);');
    expect(original).toContain('const score=known>=4?Math.round(sum*5/known):null,high=scored.some(n=>n>=3);');
    expect(original).toContain('const tier=Math.max(...levels,focus.length>=3?2:0);');
  });
});

const screen = (fill: (key: string) => (number | null)[]) =>
  Object.fromEntries(PSYCH_AREAS.map(({ key }) => [key, { a: fill(key), impact: 0, wish: false, example: '' }]));

describe('成人心理：列表的整體關注程度', () => {
  it('瀏覽器實際填出來的那一份：每方面 10 分、七方面都適度 → 進一步關注', () => {
    const r = psychResult(fixture.screen);
    expect(r.domains.map(d => d.score)).toEqual([10, 10, 10, 10, 10, 10, 10]);
    expect(r.total).toBe(70);
    expect(r.tier).toBe(2);
    expect(checkPsychPayload(fixture)).toMatchObject({ ok: true, summary: { conclusionTitle: '进一步关注' } });
  });

  it('全部「无」→ 常規關注', () => {
    expect(psychResult(screen(() => [0, 0, 0, 0, 0])).tier).toBe(0);
  });

  it('有一題 ≥3 就至少適度（分數不高也一樣）', () => {
    expect(psychResult(screen(k => (k === 'sleep' ? [3, 0, 0, 0, 0] : [0, 0, 0, 0, 0]))).tier).toBe(1);
  });

  it('三個方面需要留意 → 至少進一步關注', () => {
    const hit = new Set(['sleep', 'fear', 'anxiety']);
    expect(psychResult(screen(k => (hit.has(k) ? [2, 1, 1, 1, 1] : [0, 0, 0, 0, 0]))).tier).toBe(2);
  });

  it('一個方面 ≥16 分 → 重點關注', () => {
    expect(psychResult(screen(k => (k === 'depression' ? [4, 4, 3, 3, 3] : [0, 0, 0, 0, 0]))).tier).toBe(3);
  });

  it('「不清楚」不計分：一題不清楚照比例折算，兩題不清楚那一方面沒有分、也就沒有總分', () => {
    const one = psychResult(screen(k => (k === 'sleep' ? [2, 2, 2, 2, 5] : [0, 0, 0, 0, 0])));
    expect(one.domains.find(d => d.key === 'sleep')!.score).toBe(10);
    const two = psychResult(screen(k => (k === 'sleep' ? [2, 2, 2, 5, 5] : [0, 0, 0, 0, 0])));
    expect(two.domains.find(d => d.key === 'sleep')!.score).toBeNull();
    expect(two.total).toBeNull();
  });
});

describe('子網域 → 只顯示哪一個模組（2026-12-02）', () => {
  it.each([
    ['adhd.sxkscreen.com', 'adhd'],
    ['psy.sxkscreen.com', 'psych'],
    ['adhd.arscreen.cn', 'adhd'],
    ['PSY.arscreen.cn', 'psych'],
    ['arscreen.cn', null],
    ['www.arscreen.cn', null],
    ['localhost', null],
    ['127.0.0.1', null],
    ['psychology.example.com', null],
    ['constructor.example.com', null],
  ])('%s → %s', (host, module) => {
    expect(moduleForHost(host)).toBe(module);
  });
});
