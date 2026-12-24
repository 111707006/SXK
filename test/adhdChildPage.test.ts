import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHILD_BRIDGE_FILE,
  CHILD_OFFLINE_OFF,
  CHILD_OFFLINE_ON,
  CHILD_PAGE_FILE,
  CHILD_PAGE_PROBES,
  CHILD_TEXT_PATCHES,
  childBridgeTag,
  patchChildPage,
} from '../src/adhd/childPage';
import { ADULT_MODULES, ADULT_PAGES, patchPage } from '../src/adhd/page';
import { CLIENT_CASE_ID, checkModulePayload } from '../src/adhd/payload';
import { CHILD_PAYLOAD_FORMAT, CHILD_TIERS, checkChildPayload } from '../src/adhd/childPayload';
import { CHILD_EXPORT_HEADER, childExportCellsOf } from '../src/adhd/adminRows';

const root = join(__dirname, '..');
const original = readFileSync(join(root, CHILD_PAGE_FILE), 'utf8');
const bridge = readFileSync(join(root, CHILD_BRIDGE_FILE), 'utf8');
const V = 'abcdef012345';

describe('兒少 ADHD 頁面（src/adhd/childPage.ts）', () => {
  it('是成人篩查平台的第三個模組', () => {
    expect(ADULT_MODULES).toEqual(['adhd', 'psych', 'child', 'psych_child']);
    expect(ADULT_PAGES.child.path).toBe('/child/');
  });

  it('客戶原檔有 bridge 依賴的東西', () => {
    for (const p of CHILD_PAGE_PROBES) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('站上那一份只差：離線版開關換成 true、<head> 後多一行 bridge、CHILD_TEXT_PATCHES 那幾句字', () => {
    const patched = patchPage(ADULT_PAGES.child, original, V);
    expect(patched).toBe(patchChildPage(original, V));
    expect(patched).not.toContain(CHILD_OFFLINE_OFF);
    let back = patched.replace(childBridgeTag(V), '').replace(CHILD_OFFLINE_ON, CHILD_OFFLINE_OFF);
    for (const [from, to] of CHILD_TEXT_PATCHES) {
      expect(back.split(to), to).toHaveLength(2);
      back = back.replace(to, from);
    }
    expect(back).toBe(original);
    // 頁面外框不再出現品牌字與「離線版」；剩下的都是量表出處／量表名與機構功能（離線版走不到）。
    expect(patched).not.toMatch(/家长离线版|<title>森心康|<span>森心康<\/span>|<b>森心康<\/b>/);
    // 網頁標題＝模組的名字（客戶 2026-12-21 改名），跟外殼同一句。
    expect(patched).toContain(`<title>${ADULT_PAGES.child.title}</title>`);
    expect(ADULT_PAGES.child.title).toBe('儿少ADHD注意力与执行功能筛查');
    // 頁首（客戶 2026-12-21）：字標寫模組的名字、葉子圖示不在；頁尾、整體報告的標題同一個名字。
    expect(patched).toContain(`aria-label="评估首页"><span>${ADULT_PAGES.child.title}</span></button>`);
    expect(patched).not.toContain('<span class="mark"');
    expect(patched).not.toContain('<span>儿少评估</span>');
    expect(patched).toContain(`<footer class="wrap footer"><b>${ADULT_PAGES.child.title}</b><button`);
    expect(patched).toContain(`<h1>${ADULT_PAGES.child.title}报告</h1>`);
    // 首頁大標沒有「ADHD」（客戶寫的字）；說明那一段不再提打印報告。
    expect(patched).toContain("(portable?'家长填写':'森心康 · 家长评估室')+'</div><h1>儿少注意力<br>与执行功能筛查</h1><p>'+(portable?'填写量表并查看图示报告，可以分次完成。每完成一份量表，结果会保存到您的账号，之后可以再次查看。':");
    expect(patched).not.toContain('或打印报告');
    // 「打印 / 保存 PDF」這顆鈕與說明都不在（客戶 2026-12-24）。
    expect(patched).not.toMatch(/打印|PDF/);
    // 舊名只剩離線版走不到的兩處（機構版的 landing() 與家長入口），量表題目、計分、報告內容照原檔。
    expect(patched.split('儿童注意力').length - 1).toBe(2);
    expect(patched).toContain("<div class=\"eyebrow\">森心康 · 家长评估室</div><h1>儿童注意力<br>与学习评估</h1><p>家长请打开机构发给您的专属邀请链接。");
    expect(patched).toContain(" · 家长入口</div><h1>儿童注意力与学习评估</h1>");
    expect(original).toContain("const isParent=()=>!portable&&");
    expect(original).toContain("hasChannel=()=>!portable&&");
    // bridge 要在頁面所有 script 之前（頁面一載入就讀本機紀錄）。
    expect(patched.indexOf(childBridgeTag(V))).toBeLessThan(patched.indexOf('<script>'));
    expect(patched.indexOf(CHILD_OFFLINE_ON)).toBeLessThan(patched.indexOf('window.OFFLINE_FAMILY===true'));
  });

  it('客戶換版少了東西就丟錯', () => {
    expect(() => patchChildPage(original.replace('window.OFFLINE_FAMILY===true', 'false'), V)).toThrow(/離線版判斷/);
    expect(() => patchChildPage(original.replace(CHILD_OFFLINE_OFF, ''), V)).toThrow(/不是恰好一個/);
    expect(() => patchChildPage(original, 'x')).toThrow(/版本格式/);
  });

  it('頁面不載入外站的程式、樣式或圖', () => {
    expect(original).not.toMatch(/<(?:script|link|img|iframe)[^>]+(?:src|href)="https?:/);
  });

  it('bridge 用的鍵、格式與客戶頁面、伺服器的一致', () => {
    expect(bridge).toContain(`'${CHILD_PAYLOAD_FORMAT}'`);
    expect(original).toContain(`backupTag = '${CHILD_PAYLOAD_FORMAT}'`);
    expect(bridge).toContain("VAULT_PREFIX = 'sxk.family.records.v1.'");
    expect(bridge).toContain(`CASE_ID = ${CLIENT_CASE_ID}`);
    expect(bridge).toContain("module: 'child'");
    // 關注程度的字兩邊要一樣（列表的結論、標紅、導出都靠它）。
    for (const t of CHILD_TIERS) expect(bridge).toContain(`'${t.title}'`);
    // 只讀檢視：存下的那一份要先過客戶頁面自己的 Vault.normalize 才畫（它是別的帳號送上來的），不直接塞進本機紀錄。
    expect(bridge).toContain('window.Vault.normalize(payload.session, forms, false)');
    expect(bridge).not.toMatch(/XMLHttpRequest|mem\[VAULT_PREFIX/);
    // 草稿階段不每一題都上傳：比的是「會進報告的那一部分」。
    expect(bridge).toContain('if (sent[session.id] === key) return;');
    // 純 ES5 寫法，跟客戶頁面同一個執行環境：不 import、不用箭頭函式。
    expect(bridge).not.toMatch(/^\s*import\s|=>/m);
  });

  it('頁首在窄螢幕不把字擠成一兩個字一行（客戶 2026-12-21，微信裡約 390px）', () => {
    // 原檔的頁首是「字標｜導覽」一列；字標換成模組全名之後放不下。
    expect(original).toContain('.headerIn{height:76px;display:flex;align-items:center;justify-content:space-between}');
    const css = bridge.slice(bridge.indexOf('頁首的排法'), bridge.indexOf('/** 角落一行字。 */'));
    // 字標不換行、放不下就省略號；導覽每一項不換行。
    expect(css).toContain("'header.mast .headerIn .brand>span{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'");
    expect(css).toContain("'header.mast .headerIn nav button,header.mast .headerIn nav a{flex:none;white-space:nowrap}'");
    // 900px 以下：字標自己一列，導覽在下一列、放不下左右捲。
    const narrow = css.slice(css.indexOf('@media(max-width:900px){'));
    expect(narrow).toContain('flex-direction:column');
    expect(narrow).toMatch(/header\.mast \.headerIn nav\{[^}]*overflow-x:auto/);
    // 這一段比客戶頁面的 <style> 早進 <head>：每一條都要比原檔的同名規則重（多一層 header.mast），不然會被蓋掉。
    for (const rule of css.match(/'[^'@}][^']*\{/g) ?? []) expect(rule, rule).toMatch(/^'header\.mast \.headerIn/);
    // 在兩種模式（作答、只讀）分流之前就加，不用等 DOMContentLoaded（不閃一下舊排法）；不是新的內嵌 script（CSP）。
    expect(bridge.indexOf('頁首的排法')).toBeLessThan(bridge.indexOf('if (viewId || adminViewId) {'));
    // 「返回首页」的間距與字級交給同一段 CSS（行內樣式在窄螢幕縮不了）。
    expect(bridge).toContain("a.className = 'sxk-home';");
    expect(bridge).not.toContain('margin-left:8px;padding:6px 12px');
  });
});

describe('兒少 ADHD 的存檔檢查（src/adhd/childPayload.ts）', () => {
  const session = {
    id: '3f0c1c1e-8a55-4c1e-9d0a-0d0e5a8f1b22',
    name: '小明',
    role: '母亲',
    dob: '2017-03-01',
    date: '2026-12-13',
    grade: 3,
    sex: 'male',
    focus: 'both',
    records: {
      snap: { answers: { '1': 2 }, status: 'done', page: 0, note: '' },
      conners: { answers: {}, status: 'draft', page: 0, note: '' },
    },
  };
  const payload = { format: CHILD_PAYLOAD_FORMAT, version: 1, session };

  it('收客戶頁面的備份，列表寫完成了幾份', () => {
    expect(checkModulePayload('child', payload)).toEqual({
      ok: true,
      summary: { subjectName: '小明', conclusionStatus: 'done', conclusionTitle: '已完成 1 份量表' },
    });
    expect(CLIENT_CASE_ID.test(session.id)).toBe(true);
  });

  it.each([
    ['不是物件', null],
    ['format 不對', { ...payload, format: 'x' }],
    ['version 不對', { ...payload, version: 2 }],
    ['沒有稱呼', { ...payload, session: { ...session, name: ' ' } }],
    ['日期不對', { ...payload, session: { ...session, dob: '2017/3/1' } }],
    ['量表記錄不對', { ...payload, session: { ...session, records: { snap: { status: 'done' } } } }],
    ['一份都沒完成', { ...payload, session: { ...session, records: { conners: session.records.conners } } }],
    ['太大', { ...payload, session: { ...session, concern: 'x'.repeat(1024 * 1024) } }],
  ])('%s → 不收', (_name, bad) => {
    expect(checkChildPayload(bad).ok).toBe(false);
  });

  it('帶 bridge 算的分數摘要：列表寫最高的關注程度，導出有分數', () => {
    const summary = {
      forms: [
        {
          id: 'snap',
          title: 'SNAP-IV 家长评量表',
          nodes: [
            { label: '注意力不足', value: '均分 2.00 / 3', level: '重点关注' },
            { label: '过动与冲动', value: '均分 1.00 / 3', level: '常规关注' },
          ],
        },
      ],
    };
    const check = checkChildPayload({ ...payload, summary });
    expect(check).toEqual({
      ok: true,
      summary: { subjectName: '小明', conclusionStatus: 'priority', conclusionTitle: '重点关注 · 已完成 1 份量表' },
    });
    expect(childExportCellsOf({ ...payload, summary }).slice(5)).toEqual([
      1, '重点关注', 1, 0, 0, 'SNAP-IV 家长评量表：注意力不足 均分 2.00 / 3（重点关注）；过动与冲动 均分 1.00 / 3（常规关注）',
    ]);
    expect(checkChildPayload({ ...payload, summary: { forms: [{ id: 'snap' }] } }).ok).toBe(false);
  });

  it('成人的檢查不收兒少的備份（模組送錯）', () => {
    expect(checkModulePayload('adhd', payload).ok).toBe(false);
    expect(checkModulePayload('psych', payload).ok).toBe(false);
  });

  it('導出的欄位與表頭對得上', () => {
    const cells = childExportCellsOf(payload);
    expect(cells).toHaveLength(CHILD_EXPORT_HEADER.length - 4);
    expect(cells).toEqual(['2017-03-01', '男', '小学三年级', '母亲', '注意力与学习', 1, '', null, null, null, '']);
    expect(childExportCellsOf(null)).toEqual(['', '', '', '', '', 0, '', null, null, null, '']);
  });
});
