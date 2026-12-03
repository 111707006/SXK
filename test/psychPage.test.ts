import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

/**
 * 客戶原檔的頁尾與知情同意書寫「不会自动保存或上传」，結果其實會存到伺服器；bridge 換成我們的字（2026-12-02，§9.1）。
 * 在 vm 裡跑真的 bridge，頁尾與 consentHtml 用客戶原檔裡的原句。
 */
describe('bridge 換掉「不会自动保存或上传」', () => {
  const bridge = readFileSync(join(ROOT, page.bridgeFile), 'utf8');
  const footerText = /<footer>([^<]*)<\/footer>/.exec(original)![1];
  const privacy = /\['资料与隐私','([^']*)'\]/.exec(original)![1];

  function run(search: string) {
    const footer = { textContent: footerText };
    const win: Record<string, unknown> = {
      location: { search, pathname: '/psych/', replace() {} },
      localStorage: { getItem: () => 'token' },
      document: {
        documentElement: { style: {} },
        querySelectorAll: (sel: string) => (sel === 'footer' ? [footer] : []),
        createElement: () => ({ style: {}, setAttribute() {} }),
        head: { appendChild() {} },
        body: { appendChild() {} },
      },
      URLSearchParams,
      fetch: () => new Promise(() => {}),
      consentHtml: () => '<li><b>资料与隐私</b><p>' + privacy + '</p></li>',
      finish() {},
      resetState() {},
      load() {},
    };
    win.window = win;
    runInNewContext(bridge, win);
    return { footer: footer.textContent, consent: (win.consentHtml as () => string)() };
  }

  it('原句真的在客戶原檔裡（測試沒有對著空字串跑）', () => {
    expect(footerText).toContain('资料不会自动保存或上传');
    expect(privacy).toContain('本页面不会自动保存或上传资料');
  });

  for (const [mode, search] of [['作答', ''], ['受評者只讀', '?view=1'], ['後台只讀', '?admin-view=1']]) {
    it(`${mode}：頁尾與同意書不再說「不会自动保存或上传」，改說存到帳號`, () => {
      const { footer, consent } = run(search);
      expect(footer).not.toContain('不会自动保存');
      expect(footer).toContain('结果会保存到您登录的账号');
      expect(footer).toContain('本量表仅为筛查所用');
      expect(consent).not.toContain('不会自动保存');
      expect(consent).toContain('保存到您登录的账号');
      expect(consent).toContain('法律法规另有规定');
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
