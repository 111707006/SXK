import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TabPanel, Tabs, nextTab } from '../src/admin/ui';
import { ParentDetailModal, ParentReports, type ParentDetailTab } from '../src/admin/panels/ParentsPanel';
import type { AdminParentDetail } from '../src/admin/adminApi';

/** 家長詳情分頁（客戶 12/24）：个人资料／训练情况／历史报告，點了才出那一塊；沒有訓練或深度評估的系統不擺那一頁。 */

const noop = () => {};
const modal = (extra: { showTraining?: boolean; initialTab?: ParentDetailTab } = {}) =>
  renderToStaticMarkup(createElement(ParentDetailModal, { id: 1, onClose: noop, onError: noop, onDeleted: noop, ...extra }));
const tabLabels = (html: string) => [...html.matchAll(/<button[^>]*role="tab"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]*)<\/button>/g)].map(m => m[1]);
const selected = (html: string) => [...html.matchAll(/<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]*)<\/button>/g)].map(m => m[1]);

describe('家長詳情的分頁', () => {
  it('預設停在个人资料；從「训练情况」點進來停在训练情况', () => {
    expect(tabLabels(modal({ showTraining: true }))).toEqual(['个人资料', '训练情况', '历史报告']);
    expect(selected(modal({ showTraining: true }))).toEqual(['个人资料']);
    expect(selected(modal({ showTraining: true, initialTab: 'training' }))).toEqual(['训练情况']);
  });

  it('训练情况那一頁點過才讀資料', () => {
    expect(modal({ showTraining: true })).not.toContain('读取训练情况');
    expect(modal({ showTraining: true, initialTab: 'training' })).toContain('读取训练情况');
  });

  it('沒有訓練（篩查系統、成人篩查）：沒有那一頁，要求停在那裡就退回个人资料', () => {
    const html = modal({ initialTab: 'training' });
    expect(tabLabels(html)).toEqual(['个人资料', '历史报告']);
    expect(selected(html)).toEqual(['个人资料']);
  });
});

describe('历史报告', () => {
  const parent = {
    id: 1, childName: '小明', childAgeMonth: 40, assessedAgeMonth: 40, assessedBandName: '3–4 岁', scores: [], screeningTotal: null,
    reportHistory: [], bookings: [], t2Report: null,
  } as unknown as AdminParentDetail;

  it('先出九维筛查结果，報告點了才畫；沒做過深度評估就沒有那一顆', () => {
    const html = renderToStaticMarkup(createElement(ParentReports, { parent }));
    expect(tabLabels(html)).toEqual(['九维筛查结果', '综合发展评估报告']);
    expect(selected(html)).toEqual(['九维筛查结果']);
    expect(html).toContain('尚未完成筛查');
    expect(html).not.toContain('尚未产生 AI 发展报告');
  });

  it('有深度評估報告：多一顆，沒點之前不畫內容', () => {
    const html = renderToStaticMarkup(createElement(ParentReports, { parent: { ...parent, t2Report: { createdAt: '2026-12-01T00:00:00.000Z' } } as unknown as AdminParentDetail }));
    expect(tabLabels(html)).toEqual(['九维筛查结果', '综合发展评估报告', '深度评估报告']);
    expect(html).not.toContain('家长看到的深度评估报告');
  });
});

describe('分頁零件', () => {
  it('左右鍵頭尾相接，Home／End 到兩端，別的鍵不管', () => {
    const ids = ['a', 'b', 'c'] as const;
    expect(nextTab(ids, 'a', 'ArrowRight')).toBe('b');
    expect(nextTab(ids, 'c', 'ArrowRight')).toBe('a');
    expect(nextTab(ids, 'a', 'ArrowLeft')).toBe('c');
    expect(nextTab(ids, 'b', 'Home')).toBe('a');
    expect(nextTab(ids, 'b', 'End')).toBe('c');
    expect(nextTab(ids, 'b', 'Enter')).toBeNull();
  });

  it('只有選到的那一顆進得了 Tab 順序；按鈕與內容用 id 互相對上', () => {
    const html = renderToStaticMarkup(createElement(Tabs<'a' | 'b'>, { idBase: 'x', label: '測', value: 'b', onChange: noop, tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }));
    expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
    expect(html).toContain('aria-controls="x-panel-b"');
    const panel = renderToStaticMarkup(createElement(TabPanel, { idBase: 'x', id: 'a', active: false, children: '還沒點過' }));
    expect(panel).toContain('id="x-panel-a"');
    expect(panel).toContain('hidden');
    expect(panel).not.toContain('還沒點過');
  });
});
