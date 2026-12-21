import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADULT_PAGES,
  CHILD_MODULE_OF,
  PSYCH_CHILD_GRADE_PATCHES,
  PSYCH_CHILD_TEXT_PATCHES,
  PSYCH_TEXT_PATCHES,
  documentTitleForHost,
  patchPage,
} from '../src/adhd/page';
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

  it('這一版叫「儿少版」（客戶 2026-12-21 第二輪）：外殼的名字、網頁標題、頁首、頁尾、報告與同意書標題用的 VER', () => {
    expect(page.title).toBe('情绪行为综合筛查（儿少版）');
    const { html } = buildPageFiles(ROOT, page);
    expect(html).not.toContain('儿童青少年版');
    expect(html).toContain('<title>情绪行为综合筛查量表（儿少版）</title>');
    expect(html).toContain('<div class="who"><b>情绪行为综合筛查量表</b><span>儿少版</span></div>');
    expect(html).toContain('<footer>情绪行为综合筛查量表（儿少版）。');
    expect(html).toContain("const VER=adult?'成人版':'儿少版';");
    expect(html).toContain("<h1>'+TITLE+'（'+VER+'）</h1>");
    // 專科的名字不是版本名，照原檔。
    expect(html).toContain('儿童青少年心理科、发育行为儿科医生或心理专业人员');
  });

  it('個案編號不給受評者看（客戶 2026-12-21 第二輪）：與成人版同一條 CSS，節點與編號本身都還在', () => {
    const { html } = buildPageFiles(ROOT, page);
    expect(html).toContain('html:not(.sxk-staff) .codebox,html:not(.sxk-staff) .rcode{display:none!important}');
    expect(html.indexOf('html:not(.sxk-staff) .codebox')).toBeLessThan(html.indexOf('</style>'));
    expect(html).toContain('<div class="codebox"><span>个案编号</span><b id="code"></b></div>');
    expect(html).toContain("$('code').textContent=c.code;");
    expect(html).toContain("<div class=\"rcode\"><span>个案编号</span><b>'+esc(c.code)+'</b></div>");
    expect(html).toContain('&&c.code.trim().length>0}');
  });

  it('分數條沒填滿的那一段是白的（客戶 2026-12-21 第二輪）', () => {
    const { html } = buildPageFiles(ROOT, page);
    expect(html).toContain('.sbar{height:11px;background:#fff;border-radius:6px;overflow:hidden}');
    expect(html).toContain('.srow.on{background:#f4eadd}');
  });

  it('成人版要換的那幾句，兒少版一句不少', () => {
    for (const patch of PSYCH_TEXT_PATCHES) expect(PSYCH_CHILD_TEXT_PATCHES).toContainEqual(patch);
  });
});

/**
 * 客戶 2026-12-21 第二輪：「儿少结果同步成人版：部分关注…等」。每一列右邊的標籤從作答用語（部分／大部分）改成成人版的
 * 關注程度；分法、用詞、顏色都拿成人原檔逐句比對（成人版換了，這裡會紅）。只改顯示：計分與整體結論不動。
 */
describe('兒少版：各方面的分級照成人版', () => {
  const adult = readFileSync(join(ROOT, ADULT_PAGES.psych.file), 'utf8');
  const { html } = buildPageFiles(ROOT, page);
  const adultHtml = buildPageFiles(ROOT, ADULT_PAGES.psych).html;
  const line = (text: string, start: string) => {
    const at = text.indexOf(start);
    expect(at, start).toBeGreaterThan(-1);
    return text.slice(at, text.indexOf(';', at) + 1);
  };

  it('原檔寫的是作答用語（五級），成人原檔寫的是關注程度（四級）', () => {
    expect(original).toContain("const lv=i=>'<span class=\"lv h'+i+'\">'+LEVELS[i]+'</span>';");
    expect(adult).toContain("const lv=i=>'<span class=\"lv h'+i+'\">'+ATTENTION[i]+'</span>';");
    for (const [from] of PSYCH_CHILD_GRADE_PATCHES) expect(original.split(from).length, from).toBe(2);
  });

  it('用詞、門檻、分數條的顏色、標籤的顏色：站上兩版逐句相同', () => {
    for (const start of ['const ATTENTION=', 'const attention=d=>', 'const LEVEL_FILL=', 'const lv=i=>']) {
      expect(line(html, start), start).toBe(line(adultHtml, start));
    }
    expect(line(html, 'const ATTENTION=')).toBe("const ATTENTION=['常规关注','适度关注','进一步关注','重点关注'];");
    expect(line(html, 'const attention=d=>')).toBe(
      'const attention=d=>Math.max(d.score>=16?3:d.score>=11?2:d.score>=6?1:0,d.high?1:0);',
    );
    const lvCss = (text: string) => text.slice(text.indexOf('.lv.h0{'), text.indexOf('\n', text.indexOf('.lv.h0{'))).trim();
    expect(lvCss(html)).toBe(lvCss(adultHtml));
    expect(html).not.toContain('.lv.h4');
  });

  it('每一列與「需要重点关注的方面」的標籤都用關注程度；頁面裡不再有 d.level 的標籤', () => {
    expect(html).toContain("background:'+LEVEL_FILL[attention(d)]+'");
    expect(html).toContain("</b>'+lv(attention(d))+'</div>'");
    expect(html).toContain("'</b>'+lv(attention(d))+'</header>");
    expect(html).not.toContain('lv(d.level)');
    expect(html).not.toContain('LEVEL_FILL[d.level]');
  });

  it('欄寬照成人版（四個字的標籤）：桌面、手機、列印三處', () => {
    for (const css of [
      'grid-template-columns:166px minmax(36px,1fr) 48px 82px;',
      '.srow{grid-template-columns:minmax(0,1fr) 48px 82px}',
      '.srow{grid-template-columns:140px minmax(36px,1fr) 42px 70px;',
    ]) {
      expect(html, css).toContain(css);
      expect(adultHtml, css).toContain(css);
    }
  });

  it('總結的用字照成人版（使用者 12/21）：不再把 6 分以上叫「重点关注」；分幾級與建議不動', () => {
    expect(html).not.toContain('需要重点关注');
    expect(html).not.toContain('目前各方面暂未达到重点关注程度');
    expect(html).toContain("return ['目前各方面暂时只需常规关注','本次筛查各方面暂时只需常规关注。");
    expect(html).toContain("'方面需要留意，建议'");
    expect(html).toContain('<h3>需要关注的方面</h3>');
    expect(html).toContain("tier===2?'建议尽快寻求专业协助':'建议咨询专业人员进一步评估'");
  });

  it('只改顯示：計分、哪幾列有底色、整體結論分幾級、作答的五個選項都照原檔', () => {
    for (const kept of [
      'const score=known>=4?Math.round(sum*5/known):null,high=scored.some(n=>n>=3);',
      'const focus=keys.filter(k=>{const d=domainData(c.screen[k]);return d.score>=6||d.high});',
      'const tier=!focus.length?0:focus.length>=3||focus.some(k=>domainData(c.screen[k]).score>=11)?2:1;',
      "'<div class=\"srow'+(s.focus.includes(k)?' on':'')+'\">",
      "const UNSURE=5,LEVELS=['无','少部分','部分','大部分','一直'];",
    ]) {
      expect(original, kept).toContain(kept);
      expect(html, kept).toContain(kept);
    }
  });

  it('有底色的列＝標籤不是「常规关注」的列（focus 的條件就是 attention>0），窮舉分數與「有一題大部分以上」', () => {
    const attention = (d: { score: number | null; high: boolean }) =>
      Math.max(d.score! >= 16 ? 3 : d.score! >= 11 ? 2 : d.score! >= 6 ? 1 : 0, d.high ? 1 : 0);
    for (const score of [null, ...Array.from({ length: 21 }, (_, i) => i)]) {
      for (const high of [false, true]) {
        const focus = score! >= 6 || high;
        expect(attention({ score, high }) > 0, `${score} ${high}`).toBe(focus);
      }
    }
  });
});

describe('兒少版頁面：bridge 的探針、頁面自己的規則', () => {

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
      summary: { subjectName: '小明', conclusionStatus: 'routine', conclusionTitle: '目前各方面暂时只需常规关注' },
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

  it('兒少版：同意書與成人版同一份（客戶 2026-12-21 第二輪），差在標題、誰來填、監護人知情同意那一句；存檔帶 psych_child', () => {
    const r = run('/psych-child/');
    const adult = run('/psych/');
    expect(r.consent).not.toContain('頁面自己的同意書');
    expect(r.consent).toContain('<h3>心理自评知情同意书（儿少版）</h3>');
    expect(r.consent).not.toContain('成人版');
    const ADULT_WHO = '原则上由本人独立阅读、自主填写；仅在本人客观上无法自主作答时，才可由家属协助填写。共 35 题，预计耗时 5–10 分钟，请依照您真实情况作答。';
    const CHILD_WHO = '由本人或家属填写：小学阶段的题目是从家长角度写的，建议由家属填写；初中、高中阶段的题目是以孩子口吻写的，家属协助时请按孩子本人的回答填写。共 35 题，预计耗时 5–10 分钟，请依照真实情况作答。';
    const GUARDIAN = '未满 18 岁者须经监护人知情同意，同时尊重孩子本人的意愿。';
    expect(adult.consent).toContain(ADULT_WHO);
    expect(adult.consent).not.toContain(GUARDIAN);
    expect(r.consent).not.toContain('独立阅读');
    expect(r.consent).toBe(
      adult.consent
        .replace('心理自评知情同意书（成人版）', '心理自评知情同意书（儿少版）')
        .replace(ADULT_WHO, CHILD_WHO)
        .replace('参与完全自愿。您可以', `参与完全自愿。${GUARDIAN}您可以`),
    );
    expect(r.consent).toContain('data-action="consentYes"');
    expect(r.consent).toContain('data-action="consentClose"');
    expect(JSON.parse(r.posted[0]).module).toBe('psych_child');
  });

  it('兒少版基本資料那一格的勾選句照原檔：「监护人与本人已阅读并同意」', () => {
    expect(buildPageFiles(ROOT, page).html).toContain("(adult?'我已阅读并同意':'监护人与本人已阅读并同意')");
  });

  it('成人版照舊：同意書換成客戶的成人版，存檔帶 psych', () => {
    const r = run('/psych/');
    expect(r.consent).toContain('心理自评知情同意书（成人版）');
    expect(JSON.parse(r.posted[0]).module).toBe('psych');
  });
});
