import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADHD_PAGE_FILE, ADHD_TEXT_PATCHES, ADULT_PAGES, PAGE_PROBES, bridgeTag, patchAdhdPage } from '../src/adhd/page';
import { buildAssessFiles } from '../src/adhd/pageFiles';
import { brandShift, recolorPage } from '../src/adhd/recolor';

const ROOT = join(__dirname, '..');
const original = readFileSync(join(ROOT, ADHD_PAGE_FILE), 'utf8');

describe('成人 ADHD 頁面：客戶原檔＋一行 bridge', () => {
  it('站上那一份＝換過字（ADHD_TEXT_PATCHES）、換過色的原檔在 </body> 前多一段 bridgeTag，其他位元組不動', () => {
    const { html, bridgeVersion } = buildAssessFiles(ROOT);
    let text = original;
    for (const [from, to] of ADHD_TEXT_PATCHES) {
      expect(text.split(from), from).toHaveLength(2);
      text = text.replace(from, to);
    }
    const recolored = recolorPage(text);
    const at = recolored.indexOf('</body>');
    expect(html).toBe(recolored.slice(0, at) + bridgeTag(bridgeVersion) + recolored.slice(at));
  });

  it('bridge 依賴的全域變數都在客戶原檔裡', () => {
    for (const p of PAGE_PROBES) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('少一個探針就丟錯（客戶換版不會靜靜壞掉）', () => {
    const broken = original.replace('casePayload=function(){', 'casePayloadX=function(){');
    expect(() => patchAdhdPage(broken, 'abcdef012345')).toThrow(/casePayload/);
  });

  it('</body> 不是恰好一個就丟錯', () => {
    expect(() => patchAdhdPage(original.replace('</body>', ''), 'abcdef012345')).toThrow(/body/);
    expect(() => patchAdhdPage(original + '</body>', 'abcdef012345')).toThrow(/body/);
  });

  it('bridge 版本只收十六進位', () => {
    expect(() => bridgeTag('"><script>')).toThrow();
  });

  it('頁首與網頁標題寫全名「成人ADHD注意力与执行功能筛查」（客戶 2026-12-21 第二輪），與外殼同一句；副標照舊', () => {
    expect(original).toContain('<title>成人 ADHD 筛查版</title>');
    expect(original).toContain('<h1>成人 ADHD 筛查版</h1>');
    const { html } = buildAssessFiles(ROOT);
    const name = ADULT_PAGES.adhd.title;
    expect(name).toBe('成人ADHD注意力与执行功能筛查');
    expect(html).toContain(`<title>${name}</title>`);
    expect(html).toContain(`<h1>${name}</h1>\n      <div class="sub">依序填写四页，查看筛查结果</div>`);
    expect(html).not.toContain('成人 ADHD 筛查版');
    // 沒動的：存檔裡的 generator、匯出檔名（資料，不是畫面上的名字）。
    expect(html).toContain("generator:'成人ADHD筛查版_自动保存'");
    expect(() => patchAdhdPage(original.replace('<h1>成人 ADHD 筛查版</h1>', '<h1>x</h1>'), 'abcdef012345')).toThrow(/不是恰好一個/);
  });

  it('六題逐項卡的「需要关注」不帶底色（客戶 2026-12-21）：原檔的 .warn 通用規則會給它淡黃底，站上那一份蓋回透明', () => {
    // 原因還在原檔裡：狀態那一行的 class 帶 warn，而 .warn 是說明框的通用規則（有底色）。
    expect(original).toContain(".warn{background:#FDF6EC;border-left-color:var(--gold)}");
    expect(original).toContain("var tone = !answered ? 'missing' : !eligible ? 'neutral' : hit ? 'hit' : near ? 'warn' : 'clear';");
    expect(original).not.toMatch(/(?:^|[},])\.(?:hit|clear)\{[^}]*background/m);
    const { html } = buildAssessFiles(ROOT);
    expect(html).toContain('.sr-answer-status.warn{color:#c26a00;font-weight:700;background:transparent}');
    // 蓋的那一條排在通用規則後面、選擇器也比它重。
    expect(html.indexOf('.sr-answer-status.warn{')).toBeGreaterThan(html.indexOf('.warn{background:'));
    expect(() => patchAdhdPage(original.replace('.sr-answer-status.warn{', '.sr-answer-status.warnx{'), 'abcdef012345')).toThrow(/不是恰好一個/);
  });
});

describe('客戶 12/02 簡報的改字（20261202 版）', () => {
  const before = readFileSync(join(ROOT, 'ADHD/成人ADHD筛查版_20261111.html'), 'utf8');

  it('等級只剩「明显困扰／需要关注／正常范围」，報告裡不再有「有问题／没问题」', () => {
    expect(original).not.toMatch(/'有问题'|'没问题'|>有问题<|>没问题<|哪方面有问题/);
    expect(original).toContain("{r:'明显困扰',o:'需要关注',g:'正常范围'}");
    expect(original).toContain('<i class="lv-r"></i>明显困扰</span>');
    expect(original).toContain('<i class="lv-g"></i>正常范围</span>');
  });

  it('「注意相关」都改成「注意力相关」', () => {
    expect(original).not.toContain('注意相关');
    expect(original.split('注意力相关').length - 1).toBe(before.split('注意相关').length - 1);
  });

  it('報告頭沒有機構名那一行；拿掉的幾段都不在', () => {
    expect(original).not.toContain("html(c.institution ? c.institution + ' · ' : '') + '成人 ADHD 筛查版</p>");
    expect(original).not.toContain('<p class="sr-result-brief">');
    expect(original).not.toContain("details('查看完整说明与资料来源'");
    expect(original).not.toContain("(canDiscuss ? bringList(s, c) : '')");
    expect(original).not.toContain('<p class="sr-followup-why">');
    expect(original).not.toContain("'<p>' + html(cp.text) + ' 分数越高");
  });

  it('功能評量：「分数越高……」移到標題下那一行（取代「已完成 N 项」），摺起來的說明不再重複', () => {
    expect(original).toContain("(cp.complete ? '' : compact + '；') + '分数越高，代表表现越好／满意度越高；单次结果不代表改善。</p>'");
    expect(original.split('分数越高，代表表现越好').length - 1).toBe(1);
  });

  it('報告頁 2026-12-06（使用者）：拿掉「查看图像结果与下一步。」與 NYU 連結；六題標題放大加深；改善曲线下留白', () => {
    expect(original).not.toContain('查看图像结果与下一步');
    expect(original).not.toContain('官方来源与使用条件');
    expect(original).not.toContain('sr-copyright">ASRS v1.1 六题'); // 2026-12-08 使用者：整條取消
    expect(original).toContain('@media screen{.sr-answer-row .sr-item-name{font-size:17px;font-weight:600;color:var(--ink)}}');
    expect(original).toContain('.tc-comparison+.sr-conclusion{margin-top:20px}');
  });

  it('ADHD 與成人心理的頁首都有「返回首页」（後台只讀不放、列印不印）', () => {
    for (const f of ['src/adhd/bridge.js', 'src/adhd/psychBridge.js']) {
      const b = readFileSync(join(ROOT, f), 'utf8');
      expect(b, f).toContain("a.textContent = '返回首页';");
      expect(b, f).toContain("a.href = '/';");
      expect(b, f).toContain('@media print{.sxk-home{display:none!important}}');
      expect(b, f).toMatch(/adminViewId \|\| typeof document\.querySelector/);
    }
  });

  it('沒答齐／年齡待確認時，那張卡仍留「继续填写／核对年龄」的按鈕', () => {
    expect(original).toContain("(result.status === 'incomplete' || result.status === 'adult-unknown' ? '<section class=\"sr-followup\"");
  });

  it('作答與計分沒動：題目原文（含 ASRS「有问题去记得」）、casePayload 照舊', () => {
    expect(original).toContain('你有问题去记得约会或是必须要做的事的频率是？');
    // 使用者 2026-12-29：24 題的「多常」都改成「频率」（六題＋18 題）；其他字不動。
    expect(original).not.toContain('多常');
    expect(original.match(/的频率是？/g)).toHaveLength(24);
    const payloadAt = (s: string) => s.slice(s.indexOf('casePayload=function(){'), s.indexOf('saveCase=function(){'));
    expect(payloadAt(original)).toBe(payloadAt(before));
  });
});

/** 色碼都抹掉之後的頁面：換色前後要一字不差。 */
const COLOR_TOKEN = /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?(?![0-9a-fA-F])|rgba?\([^)]*\)/g;
const hexOf = (rgb: number[]) => rgb.map(n => n.toString(16).padStart(2, '0').toUpperCase()).join('');

describe('成人篩查頁面換成我們的主色（客戶 2026-12-02）', () => {
  const recolored = recolorPage(original);

  it('只動色碼，其他字元一個都不動；色碼個數也不變', () => {
    expect(recolored.replace(COLOR_TOKEN, '#')).toBe(original.replace(COLOR_TOKEN, '#'));
    expect(recolored.match(COLOR_TOKEN)!.length).toBe(original.match(COLOR_TOKEN)!.length);
  });

  it('客戶的青綠主色換成我們的墨綠一族（色相 113°），亮度不變', () => {
    expect(original).toContain('#1F4A3D');
    expect(recolored).not.toContain('#1F4A3D');
    expect(recolored).not.toContain('#3C7A66');
    expect(hexOf(brandShift([0x1f, 0x4a, 0x3d])!)).toBe('2D3E2B');
  });

  it('分級用的顏色原樣留著（紅、橘、鮮綠、金、藍、紫）', () => {
    for (const c of ['#d32f2f', '#ef8a00', '#2e9e5b', '#C8A24B', '#D9793E', '#B84A3A', '#3C6E9E', '#8A6BA8', '#7FA86B']) {
      expect(original, c).toContain(c);
      expect(recolored, c).toContain(c);
    }
  });

  it('八位數（帶透明度）與 rgba() 也換，透明度原樣', () => {
    expect(recolorPage('a{color:#1F4A3D80;b:rgba(31,74,61,.16)}')).toBe('a{color:#2D3E2B80;b:rgba(45,62,43,.16)}');
    expect(recolorPage('#fff #FFFFFF rgb(300,1,1)')).toBe('#fff #FFFFFF rgb(300,1,1)');
  });
});

/**
 * 客戶頁面說個案「只存在你的设备」「仅保存在当前浏览器与设备」，報告其實會存到伺服器；bridge 看 DOM 換字（2026-12-02）。
 * 在 vm 裡跑真的 bridge（後台只讀、沒通行證：最早返回的那條路），把客戶原句當文字節點餵給它的 MutationObserver。
 */
describe('bridge 換掉「只存在你的设备」', () => {
  const bridge = readFileSync(join(ROOT, 'src/adhd/bridge.js'), 'utf8');
  const report = '个案档只存在你的设备；带去后续评估系统时导入即可。';
  const autosave = '仅保存在当前浏览器与设备，请勿在共用设备上留存个人资料。';

  type Text = { nodeType: 3; nodeValue: string };
  const text = (v: string): Text => ({ nodeType: 3, nodeValue: v });

  function boot(bodyText: Text) {
    let observer: ((list: unknown[]) => void) | null = null;
    const win: Record<string, unknown> = {
      location: { search: '?admin-view=1', pathname: '/assess/', replace() {} },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      document: {
        documentElement: { style: {} },
        body: { nodeType: 1, childNodes: [{ nodeType: 1, childNodes: [bodyText] }] },
        addEventListener() {},
      },
      URLSearchParams,
      MutationObserver: class {
        constructor(cb: (list: unknown[]) => void) { observer = cb; }
        observe() {}
      },
    };
    win.window = win;
    runInNewContext(bridge, win);
    return (list: unknown[]) => observer!(list);
  }

  it('原句真的在客戶原檔裡（測試沒有對著空字串跑）', () => {
    expect(original).toContain(report);
    expect(original).toContain(autosave);
  });

  it('載入時已在頁面上的、之後加進來的、改字的，都換掉；其他字不動', () => {
    const initial = text('前面' + autosave);
    const fire = boot(initial);
    expect(initial.nodeValue).toBe('前面填写中的草稿仅保存在当前浏览器与设备，完成后结果会保存到您登录的账号；请勿在共用设备上留存个人资料。');

    const note = text(report);
    fire([{ type: 'childList', addedNodes: [{ nodeType: 1, childNodes: [{ nodeType: 1, childNodes: [note] }] }] }]);
    expect(note.nodeValue).toBe('完成作答后结果会保存到您登录的账号；另存的个案档只存在你的设备，带去后续评估系统时导入即可。');

    const changed = text(autosave);
    fire([{ type: 'characterData', target: changed, addedNodes: [] }]);
    expect(changed.nodeValue).not.toContain('仅保存在当前浏览器与设备，请勿');

    const other = text('已保存：张三_量表评定.json');
    fire([{ type: 'childList', addedNodes: [other] }]);
    expect(other.nodeValue).toBe('已保存：张三_量表评定.json');
  });

  it('加進來的一整段沒有「设备」就不逐節點走（客戶頁面每次作答都整段重畫）', () => {
    const fire = boot(text(''));
    const big = {
      nodeType: 1,
      textContent: '第 3 题 · 经常',
      get childNodes(): never { throw new Error('不該走進來'); },
    };
    expect(() => fire([{ type: 'childList', addedNodes: [big] }])).not.toThrow();
  });
});
