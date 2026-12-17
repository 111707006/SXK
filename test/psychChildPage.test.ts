import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADULT_PAGES, CHILD_MODULE_OF, PSYCH_CHILD_TEXT_PATCHES, documentTitleForHost, patchPage } from '../src/adhd/page';
import { buildPageFiles } from '../src/adhd/pageFiles';
import { checkModulePayload } from '../src/adhd/payload';
import { PSYCH_AREAS, checkPsychChildPayload, checkPsychPayload, psychChildResult } from '../src/adhd/psychPayload';
import { PSYCH_CHILD_EXPORT_HEADER, psychExportCellsOf } from '../src/adhd/adminRows';

const ROOT = join(__dirname, '..');
const page = ADULT_PAGES.psych_child;
const original = readFileSync(join(ROOT, page.file), 'utf8');

/**
 * 情緒行為綜合篩查量表·兒童青少年版（2026-12-17）：跟成人版同一套程式、同一支 bridge；站上那一份換掉品牌字與離線版的說法，
 * 列表的結論照兒童版頁面自己的規則算。
 */
describe('兒童青少年版頁面', () => {
  it('從情緒子網域的「儿少」進', () => {
    expect(CHILD_MODULE_OF.psych).toBe('psych_child');
  });

  it('psy. 的網頁標題寫情緒（分享卡不寫 ADHD）；adhd. 與總入口照建置寫的', () => {
    expect(documentTitleForHost('psy.arscreen.cn')).toBe('情绪行为综合筛查');
    expect(documentTitleForHost('adhd.arscreen.cn')).toBeNull();
    expect(documentTitleForHost('arscreen.cn')).toBeNull();
  });

  it('站上那一份：品牌字、「本机离线版」、「不会自动保存或上传」都換掉，</body> 前多一行它自己的 bridge', () => {
    const { html } = buildPageFiles(ROOT, page);
    expect(html).not.toContain('森核康');
    expect(html).not.toContain('class="seal"');
    expect(html).not.toContain('离线版');
    expect(html).not.toContain('本页面不会自动保存或上传资料');
    expect(html).toContain('完成作答后，结果会保存到您登录的账号');
    expect(html).toMatch(/<script src="\/psych-child\/bridge\.js\?v=[0-9a-f]{12}"><\/script>\n<\/body>/);
  });

  it('要換的字每一句在原檔恰好一次；客戶換版少了一句就丟錯', () => {
    for (const [from] of PSYCH_CHILD_TEXT_PATCHES) expect(original.split(from).length, from).toBe(2);
    const [first] = PSYCH_CHILD_TEXT_PATCHES[0];
    expect(() => patchPage(page, original.replace(first, ''), 'abcdef012345')).toThrow(/要換的字/);
  });

  it('bridge 依賴的全域都在原檔裡', () => {
    for (const p of page.probes) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('七個方面與成人版同一組', () => {
    const areas = original.match(/const areas=\{([^}]*)\}/)![1];
    expect(areas).toBe(PSYCH_AREAS.map(a => `${a.key}:'${a.name}'`).join(','));
  });

  it('頁面的結論規則還是這裡抄的那一套（客戶換版要對一次）', () => {
    expect(original).toContain('const score=known>=4?Math.round(sum*5/known):null,high=scored.some(n=>n>=3);');
    expect(original).toContain('return d.score>=6||d.high}');
    expect(original).toContain(
      'const tier=!focus.length?0:focus.length>=3||focus.some(k=>domainData(c.screen[k]).score>=11)?2:1;',
    );
    expect(original).toContain("return ['目前各方面暂未达到重点关注程度'");
    expect(original).toContain("tier===2?'建议尽快寻求专业协助':'建议咨询专业人员进一步评估'");
  });
});

const screen = (fill: (key: string) => (number | null)[]) =>
  Object.fromEntries(PSYCH_AREAS.map(({ key }) => [key, { a: fill(key), impact: 0, wish: false, example: '' }]));

const payload = (over: Record<string, unknown> = {}) => ({
  schema: 'SXK-PSY-12',
  version: 2,
  kind: 'child',
  opened: true,
  name: '小明',
  age: 10,
  group: 'primary',
  role: '家属',
  filler: '妈妈',
  screen: screen(() => [0, 0, 0, 0, 0]),
  ...over,
});

describe('兒童青少年版：列表的結論', () => {
  it('全部「无」→ 暂未达到重点关注', () => {
    expect(psychChildResult(screen(() => [0, 0, 0, 0, 0])).tier).toBe(0);
  });

  it('一題 ≥3、分數不到 6 → 建议咨询', () => {
    expect(psychChildResult(screen(k => (k === 'sleep' ? [3, 0, 0, 0, 0] : [0, 0, 0, 0, 0]))).tier).toBe(1);
  });

  it('一個方面 6–10 分 → 建议咨询；≥11 分 → 建议尽快', () => {
    expect(psychChildResult(screen(k => (k === 'fear' ? [2, 2, 2, 0, 0] : [0, 0, 0, 0, 0]))).tier).toBe(1);
    expect(psychChildResult(screen(k => (k === 'fear' ? [3, 2, 2, 2, 2] : [0, 0, 0, 0, 0]))).tier).toBe(2);
  });

  it('三個方面需要關注 → 建议尽快', () => {
    const hit = new Set(['sleep', 'fear', 'anxiety']);
    expect(psychChildResult(screen(k => (hit.has(k) ? [3, 0, 0, 0, 0] : [0, 0, 0, 0, 0]))).tier).toBe(2);
  });

  it('兩題「不清楚」那一方面沒有分，但有一題 ≥3 照樣算需要關注', () => {
    expect(psychChildResult(screen(k => (k === 'sleep' ? [5, 5, 3, 0, 0] : [0, 0, 0, 0, 0]))).tier).toBe(1);
  });
});

describe('兒童青少年版：存檔前的形狀檢查', () => {
  it('收兒童版、回頁面那一句當結論；成人版的檢查不收它', () => {
    expect(checkModulePayload('psych_child', payload())).toEqual({
      ok: true,
      summary: { subjectName: '小明', conclusionStatus: 'routine', conclusionTitle: '目前各方面暂未达到重点关注程度' },
    });
    expect(checkPsychPayload(payload()).ok).toBe(false);
    expect(checkPsychChildPayload({ ...payload(), kind: 'adult', age: 30 }).ok).toBe(false);
  });

  it('年齡要在 6–18', () => {
    expect(checkPsychChildPayload(payload({ age: 5 })).ok).toBe(false);
    expect(checkPsychChildPayload(payload({ age: 19 })).ok).toBe(false);
    expect(checkPsychChildPayload(payload({ age: 18 })).ok).toBe(true);
  });

  it('沒有姓名、作答有空格都不收', () => {
    expect(checkPsychChildPayload(payload({ name: ' ' })).ok).toBe(false);
    expect(checkPsychChildPayload(payload({ screen: screen(() => [0, 0, null, 0, 0]) })).ok).toBe(false);
  });
});

describe('兒童青少年版：導出', () => {
  it('「就读学段」寫中文、結論照兒童版', () => {
    const p = payload({ group: 'middle', role: '本人', screen: screen(k => (k === 'fear' ? [3, 2, 2, 2, 2] : [0, 0, 0, 0, 0])) });
    const cells = psychExportCellsOf(p, true);
    expect(PSYCH_CHILD_EXPORT_HEADER.slice(4, 9)).toEqual(['年龄', '就读学段', '填写人', '结果', '总分（/140）']);
    expect(cells.slice(0, 4)).toEqual([10, '初中', '本人', '建议尽快寻求专业协助']);
  });
});

describe('bridge：兒童青少年版', () => {
  const bridge = readFileSync(join(ROOT, page.bridgeFile), 'utf8');

  function run(pathname: string) {
    const posted: string[] = [];
    const win: Record<string, unknown> = {
      location: { search: '', pathname, replace() {} },
      localStorage: { getItem: () => 'token' },
      sessionStorage: { getItem: () => null, removeItem() {}, setItem() {} },
      document: {
        documentElement: { style: {} },
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, setAttribute() {} }),
        head: { appendChild() {} },
        body: { appendChild() {} },
      },
      URLSearchParams,
      fetch: (_url: string, init: { body: string }) => {
        posted.push(init.body);
        return new Promise(() => {});
      },
      consentHtml: () => '頁面自己的同意書',
      confirm: () => true,
      finish() {},
      resetState() {},
      load() {},
    };
    win.window = win;
    runInNewContext(`${bridge}\n;var view='report',c={schema:'SXK-PSY-12'},dirty=true;`, win);
    runInNewContext('finish()', win);
    return { consent: (win.consentHtml as () => string)(), posted };
  }

  it('兒童版：同意書用頁面自己的，存檔帶 psych_child', () => {
    const r = run('/psych-child/');
    expect(r.consent).toBe('頁面自己的同意書');
    expect(JSON.parse(r.posted[0]).module).toBe('psych_child');
  });

  it('成人版照舊：同意書換成客戶的成人版，存檔帶 psych', () => {
    const r = run('/psych/');
    expect(r.consent).toContain('心理自评知情同意书（成人版）');
    expect(JSON.parse(r.posted[0]).module).toBe('psych');
  });
});
