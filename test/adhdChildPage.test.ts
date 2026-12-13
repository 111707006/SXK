import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHILD_BRIDGE_FILE,
  CHILD_OFFLINE_OFF,
  CHILD_OFFLINE_ON,
  CHILD_PAGE_FILE,
  CHILD_PAGE_PROBES,
  childBridgeTag,
  patchChildPage,
} from '../src/adhd/childPage';
import { ADULT_MODULES, ADULT_PAGES, patchPage } from '../src/adhd/page';
import { CLIENT_CASE_ID, checkModulePayload } from '../src/adhd/payload';
import { CHILD_PAYLOAD_FORMAT, checkChildPayload } from '../src/adhd/childPayload';
import { CHILD_EXPORT_HEADER, childExportCellsOf } from '../src/adhd/adminRows';

const root = join(__dirname, '..');
const original = readFileSync(join(root, CHILD_PAGE_FILE), 'utf8');
const bridge = readFileSync(join(root, CHILD_BRIDGE_FILE), 'utf8');
const V = 'abcdef012345';

describe('兒少 ADHD 頁面（src/adhd/childPage.ts）', () => {
  it('是成人篩查平台的第三個模組', () => {
    expect(ADULT_MODULES).toEqual(['adhd', 'psych', 'child']);
    expect(ADULT_PAGES.child.path).toBe('/child/');
  });

  it('客戶原檔有 bridge 依賴的東西', () => {
    for (const p of CHILD_PAGE_PROBES) expect(original.includes(p.text), p.name).toBe(true);
  });

  it('站上那一份只差兩處：離線版開關換成 true、<head> 後多一行 bridge', () => {
    const patched = patchPage(ADULT_PAGES.child, original, V);
    expect(patched).toBe(patchChildPage(original, V));
    expect(patched).not.toContain(CHILD_OFFLINE_OFF);
    expect(patched.replace(childBridgeTag(V), '').replace(CHILD_OFFLINE_ON, CHILD_OFFLINE_OFF)).toBe(original);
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
    // 純 ES5 寫法，跟客戶頁面同一個執行環境：不 import、不用箭頭函式。
    expect(bridge).not.toMatch(/^\s*import\s|=>/m);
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

  it('成人的檢查不收兒少的備份（模組送錯）', () => {
    expect(checkModulePayload('adhd', payload).ok).toBe(false);
    expect(checkModulePayload('psych', payload).ok).toBe(false);
  });

  it('導出的欄位與表頭對得上', () => {
    const cells = childExportCellsOf(payload);
    expect(cells).toHaveLength(CHILD_EXPORT_HEADER.length - 4);
    expect(cells).toEqual(['2017-03-01', '男', '小学三年级', '母亲', '注意力与学习', 1, 'snap']);
    expect(childExportCellsOf(null)).toEqual(['', '', '', '', '', 0, '']);
  });
});
