import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADHD_PAGE_FILE, PAGE_PROBES, bridgeTag, patchAdhdPage } from '../src/adhd/page';
import { buildAssessFiles } from '../src/adhd/pageFiles';

const ROOT = join(__dirname, '..');
const original = readFileSync(join(ROOT, ADHD_PAGE_FILE), 'utf8');

describe('成人 ADHD 頁面：客戶原檔＋一行 bridge', () => {
  it('站上那一份＝原檔在 </body> 前多一段 bridgeTag，其他位元組不動', () => {
    const { html, bridgeVersion } = buildAssessFiles(ROOT);
    const at = original.indexOf('</body>');
    expect(html).toBe(original.slice(0, at) + bridgeTag(bridgeVersion) + original.slice(at));
    expect(html.length - original.length).toBe(bridgeTag(bridgeVersion).length);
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

  it('沒答齐／年齡待確認時，那張卡仍留「继续填写／核对年龄」的按鈕', () => {
    expect(original).toContain("(result.status === 'incomplete' || result.status === 'adult-unknown' ? '<section class=\"sr-followup\"");
  });

  it('作答與計分沒動：題目原文（含 ASRS「有问题去记得」）、casePayload 照舊', () => {
    expect(original).toContain('你会多常有问题去记得约会或是必须要做的事？');
    const payloadAt = (s: string) => s.slice(s.indexOf('casePayload=function(){'), s.indexOf('saveCase=function(){'));
    expect(payloadAt(original)).toBe(payloadAt(before));
  });
});
