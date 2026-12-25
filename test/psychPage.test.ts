import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADULT_PAGES, AGE_SUBDOMAINS, PSYCH_TEXT_PATCHES, ageModuleForHost, bridgeTag, documentTitleForHost, moduleForHost, patchPage } from '../src/adhd/page';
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
  it('站上那一份＝換過字（PSYCH_TEXT_PATCHES）、換過色的原檔在 </body> 前多一段它自己的 bridgeTag，其他位元組不動', () => {
    const { html, bridgeVersion } = buildPageFiles(ROOT, page);
    let text = original;
    for (const [from, to] of PSYCH_TEXT_PATCHES) {
      expect(text.split(from), from).toHaveLength(2);
      text = text.replace(from, to);
    }
    const recolored = recolorPage(text);
    const at = recolored.indexOf('</body>');
    expect(html).toBe(recolored.slice(0, at) + bridgeTag(bridgeVersion, '/psych/bridge.js') + recolored.slice(at));
  });

  it('個案編號不給受評者看（客戶 2026-12-21 第二輪）：頁首那一格與報告右上角藏起來，列印也藏；節點與編號本身都還在', () => {
    const { html } = buildPageFiles(ROOT, page);
    expect(html).toContain('html:not(.sxk-staff) .codebox,html:not(.sxk-staff) .rcode{display:none!important}');
    // 藏的那一條在頁面自己的 <style> 裡（一開頁就藏，不等 bridge），而且蓋得過列印那條 .rcode{display:block}。
    expect(html.indexOf('html:not(.sxk-staff) .codebox')).toBeLessThan(html.indexOf('</style>'));
    expect(html).toContain('.rcode{text-align:right;display:block}');
    // 頁面照樣產生、寫進 #code、存進檔案：只藏不拿掉。
    expect(html).toContain('<b id="code"></b>');
    expect(html).toContain("$('code').textContent=c.code;");
    expect(html).toContain('c.code=newCode()');
    expect(html).toContain("<div class=\"rcode\"><b>'+esc(c.code)+'</b></div>");
  });

  it('分數條沒填滿的那一段是白的（客戶 2026-12-21 第二輪）；「需要关注」那一列的底色照舊', () => {
    expect(original).toContain('.sbar{height:11px;background:#e6eae2;border-radius:6px;overflow:hidden}');
    const { html } = buildPageFiles(ROOT, page);
    expect(html).toContain('.sbar{height:11px;background:#fff;border-radius:6px;overflow:hidden}');
    expect(html).toContain('.srow.on{background:#f4eadd}');
  });

  it('提到兒少那一版都寫「儿少版」（客戶 2026-12-21 第二輪）', () => {
    const { html } = buildPageFiles(ROOT, page);
    expect(html).not.toContain('儿童青少年版');
    expect(html).toContain('18 岁及以上，请改用儿少版');
    expect(html).toContain('<title>情绪行为综合筛查量表（成人版）</title>');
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
    ['adhd-child.arscreen.cn', 'child'],
    ['ADHD-adult.arscreen.cn', 'adhd'],
    ['psy-child.arscreen.cn', 'psych_child'],
    ['psy-adult.arscreen.cn', 'psych'],
    ['adhd-teen.arscreen.cn', null],
  ])('%s → %s', (host, module) => {
    expect(moduleForHost(host)).toBe(module);
  });

  it('只有儿少、成人各自的網址算「已經指定」；四個模組各一個（2026-12-25）', () => {
    for (const host of ['adhd.arscreen.cn', 'psy.arscreen.cn', 'arscreen.cn', 'localhost']) expect(ageModuleForHost(host)).toBeNull();
    expect(ageModuleForHost('adhd-adult.arscreen.cn')).toBe('adhd');
    expect(Object.values(AGE_SUBDOMAINS).map(e => e.module).sort()).toEqual(Object.keys(ADULT_PAGES).sort());
  });

  it('分享卡與分頁標題寫那一份的全名；adhd.、總入口照建置寫的', () => {
    expect(documentTitleForHost('adhd-child.arscreen.cn')).toBe('儿少ADHD注意力与执行功能筛查');
    expect(documentTitleForHost('adhd-adult.arscreen.cn')).toBe('成人ADHD注意力与执行功能筛查');
    expect(documentTitleForHost('psy-child.arscreen.cn')).toBe('情绪行为综合筛查（儿少版）');
    expect(documentTitleForHost('psy-adult.arscreen.cn')).toBe('情绪行为综合筛查');
    expect(documentTitleForHost('adhd.arscreen.cn')).toBeNull();
    expect(documentTitleForHost('arscreen.cn')).toBeNull();
  });
});

/**
 * 客戶原檔的頁尾寫「不会自动保存或上传」，結果其實會存到伺服器；bridge 換成我們的字（2026-12-02，§9.1）。
 * 知情同意書整份換成客戶 2026-12-05 的成人版；「读取已保存的档案」「保存档案」藏起來（§9.1 第 3、4 項）。
 * 在 vm 裡跑真的 bridge，頁尾用客戶原檔裡的原句。
 */
describe('bridge：頁尾、知情同意書、拿掉讀檔與保存檔案', () => {
  const bridge = readFileSync(join(ROOT, page.bridgeFile), 'utf8');
  const footerText = /<footer>([^<]*)<\/footer>/.exec(original)![1];
  const oldConfirm = '开始新的填写会清空本页内容。需要保留请先「保存档案」。继续？';

  function run(search: string) {
    const footer = { textContent: footerText };
    const styles: string[] = [];
    const asked: string[] = [];
    const root: { style: object; className: string } = { style: {}, className: '' };
    const win: Record<string, unknown> = {
      location: { search, pathname: '/psych/', replace() {} },
      localStorage: { getItem: () => 'token' },
      document: {
        documentElement: root,
        querySelectorAll: (sel: string) => (sel === 'footer' ? [footer] : []),
        createElement: () => ({ style: {}, setAttribute() {} }),
        head: { appendChild: (el: { textContent?: string }) => styles.push(el.textContent ?? '') },
        body: { appendChild() {} },
      },
      URLSearchParams,
      fetch: () => new Promise(() => {}),
      consentHtml: () => '客戶原檔的同意書',
      confirm: (m: string) => { asked.push(m); return true; },
      finish() {},
      resetState() {},
      load() {},
    };
    win.window = win;
    runInNewContext(bridge, win);
    (win.confirm as (m: string) => boolean)(oldConfirm);
    return { footer: footer.textContent, consent: (win.consentHtml as () => string)(), css: styles.join('\n'), asked, rootClass: root.className };
  }

  it('原句真的在客戶原檔裡（測試沒有對著空字串跑）', () => {
    expect(footerText).toContain('资料不会自动保存或上传');
    expect(original).toContain(`confirm('${oldConfirm}')`);
  });

  it('個案編號：只有後台只讀在 <html> 加 sxk-staff（看得到編號），作答與受評者只讀都不加', () => {
    expect(run('').rootClass).not.toContain('sxk-staff');
    expect(run('?view=1').rootClass).not.toContain('sxk-staff');
    expect(run('?admin-view=1').rootClass.split(' ')).toContain('sxk-staff');
  });

  for (const [mode, search] of [['作答', ''], ['受評者只讀', '?view=1'], ['後台只讀', '?admin-view=1']]) {
    it(`${mode}：頁尾改說存到帳號、不再提另存的档案`, () => {
      const { footer } = run(search);
      expect(footer).not.toContain('不会自动保存');
      expect(footer).not.toContain('档案');
      expect(footer).toContain('结果会保存到您登录的账号');
      expect(footer).toContain('本量表仅为筛查所用');
    });

    it(`${mode}：知情同意書是客戶 12/05 的成人版，兩顆鈕照原檔的動作`, () => {
      const { consent } = run(search);
      expect(consent).not.toContain('客戶原檔的同意書');
      expect(consent).toContain('<h3>心理自评知情同意书（成人版）</h3>');
      const heads = [...consent.matchAll(/<li><b>([^<]*)<\/b>/g)].map(m => m[1]);
      expect(heads).toEqual(['一、测评目的', '二、测评内容与耗时', '三、自愿参与', '四、可能带来的不适',
        '五、个人信息与隐私保护', '六、结果使用与责任边界', '七、紧急危机提示', '八、其他说明']);
      expect(consent).toContain('数据留存：测评数据保存于您的账号下；');
      expect(consent).toContain('请立刻拨打 110、120，或直接前往就近医院急诊；也可以拨打全国统一心理援助热线 12356。');
      expect(consent).toContain('data-action="consentYes"');
      expect(consent).toContain('data-action="consentClose"');
    });

    it(`${mode}：「读取已保存的档案」「保存档案」藏起來，「开始新的填写」不再叫人先保存档案`, () => {
      const { css, asked } = run(search);
      expect(css).toContain('[data-action="load"]');
      expect(css).toContain('[data-action="save"]');
      expect(css).toContain('#s-info .minor');
      expect(asked).toEqual(['开始新的填写会清空本页内容，继续？']);
    });
  }
});

/**
 * 交卷時登入已失效（code review 2026-12-03）：這份頁面沒有本機草稿，轉去登入不能把 35 題丟掉。
 * bridge 先把這一份放進 sessionStorage，登入回來（同一個帳號）載回報告、照原本的 clientCaseId 再存。
 */
describe('交卷時登入失效：答案不丟', () => {
  const bridge = readFileSync(join(ROOT, page.bridgeFile), 'utf8');
  const tokenOf = (uid: number) => Buffer.from(JSON.stringify({ uid })).toString('base64url') + '.sig';
  const answers = { schema: 'SXK-PSY-12', name: '测试', screen: {} };

  function boot(opts: { token: string; status: number; session?: Record<string, string> }) {
    const session: Record<string, string> = { ...(opts.session ?? {}) };
    const calls = { replace: [] as string[], fetch: [] as any[], loaded: [] as string[] };
    const win: Record<string, unknown> = {
      location: { search: '', pathname: '/psych/', replace: (u: string) => calls.replace.push(u) },
      localStorage: { getItem: () => opts.token },
      sessionStorage: {
        getItem: (k: string) => session[k] ?? null,
        setItem: (k: string, v: string) => { session[k] = v; },
        removeItem: (k: string) => { delete session[k]; },
      },
      document: {
        documentElement: { style: {} },
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
        head: { appendChild() {} },
        body: { appendChild() {} },
      },
      URLSearchParams,
      atob,
      setTimeout: () => 0,
      fetch: (_url: string, init: any) => {
        calls.fetch.push(JSON.parse(init.body));
        return Promise.resolve({ status: opts.status, ok: opts.status === 200 });
      },
      consentHtml: () => '',
      view: 'form',
      c: answers,
      dirty: true,
      finish() { win.view = 'report'; },
      resetState() {},
      load(text: string) { calls.loaded.push(text); win.view = 'report'; },
    };
    win.window = win;
    runInNewContext(bridge, win);
    return { win, session, calls };
  }
  const flush = () => new Promise(r => setTimeout(r, 0));

  it('401：先暫存（記是誰的）、再轉去登入', async () => {
    const { win, session, calls } = boot({ token: tokenOf(9), status: 401 });
    (win.finish as () => void)();
    await flush();
    const stashed = JSON.parse(session.sxk_psych_pending);
    expect(stashed.owner).toBe('9');
    expect(stashed.caseId).toBe(calls.fetch[0].clientCaseId);
    expect(stashed.payload).toMatchObject({ name: '测试', opened: true });
    expect(calls.replace).toHaveLength(1);
    expect(win.dirty).toBe(false);
  });

  it('同一個帳號登入回來：載回報告、照原本的 clientCaseId 再存，暫存清掉', async () => {
    const pending = JSON.stringify({ owner: '9', caseId: 'case-keep-1', payload: { ...answers, opened: true } });
    const { session, calls } = boot({ token: tokenOf(9), status: 200, session: { sxk_psych_pending: pending } });
    await flush();
    expect(calls.loaded).toHaveLength(1);
    expect(JSON.parse(calls.loaded[0]).name).toBe('测试');
    expect(calls.fetch).toHaveLength(1);
    expect(calls.fetch[0].clientCaseId).toBe('case-keep-1');
    expect(session.sxk_psych_pending).toBeUndefined();
  });

  it('登入回來的是另一個帳號：不還、不存，暫存清掉', async () => {
    const pending = JSON.stringify({ owner: '9', caseId: 'case-keep-1', payload: { ...answers, opened: true } });
    const { session, calls } = boot({ token: tokenOf(10), status: 200, session: { sxk_psych_pending: pending } });
    await flush();
    expect(calls.loaded).toHaveLength(0);
    expect(calls.fetch).toHaveLength(0);
    expect(session.sxk_psych_pending).toBeUndefined();
  });
});
