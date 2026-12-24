import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { BOTTOM_NAV_MAX, SECTION_OF, adminSections } from '../src/admin/v2/sections';
import { parentRouteHref, readParentRoute, withoutParent } from '../src/admin/v2/parentRoute';
import { dayLabel, filterParents, flagSummary, flaggedNames } from '../src/admin/v2/parentList';
import { DeleteParentModal } from '../src/admin/panels/ParentsPanel';
import { visibleTabs, type AdminTabId } from '../src/admin/adminView';
import type { AdminIdentityView, AdminParentDetail, AdminParentListItem } from '../src/admin/adminApi';
import type { AdminCenterShape } from '../src/admin/companyScope';
import { assertValidAdminV2 } from '../vite.config';

/** 新版後台第一批（`VITE_ADMIN_V2`，docs/specs/admin-redesign-2026-12-25.md）。 */

const base = { email: 'x@example.com', companyId: null, selection: null } as const;
const GLOBAL: AdminIdentityView = { ...base, role: 'global_admin' };
const MEMBER: AdminIdentityView = { ...base, role: 'company_member', companyId: 1 };
const SOLO: AdminIdentityView = { ...MEMBER, referrer: true };
const REFERRER: AdminIdentityView = { ...base, role: 'referrer' };
const A: AdminCenterShape = { multiCompany: true, projectA: true, serviceRelations: true, trainingStatus: true, mall: true };
const B: AdminCenterShape = { multiCompany: true, siteMedia: true };
const ADULT: AdminCenterShape = { multiCompany: true, adhd: true };
const labels = (who: AdminIdentityView, shape: AdminCenterShape, unitsMerged = false) =>
  adminSections(visibleTabs(who, shape, { unitsMerged }), shape).map(s => s.label);

describe('主選單', () => {
  it('每一種系統、每一種帳號：看得到的分頁恰好出現一次', () => {
    for (const shape of [A, { multiCompany: false } as AdminCenterShape, B, ADULT]) {
      for (const who of [GLOBAL, MEMBER, SOLO, REFERRER]) {
        for (const unitsMerged of [false, true]) {
          const tabs = visibleTabs(who, shape, { unitsMerged });
          const shown = adminSections(tabs, shape).flatMap(s => s.tabs.map(t => t.id));
          expect([...shown].sort()).toEqual(tabs.map(t => t.id).sort());
          expect(new Set(shown).size).toBe(shown.length);
        }
      }
    }
  });

  it('森心康、合作單位、推薦人各看到哪幾個入口', () => {
    expect(labels(GLOBAL, A, true)).toEqual(['家长', '训练跟进', '合作单位', '收入', '内容', '设置']);
    expect(labels(MEMBER, A, true)).toEqual(['家长', '训练跟进', '兑换码']);
    expect(labels(REFERRER, A, true)).toEqual(['家长', '训练跟进', '兑换码']);
    expect(labels(GLOBAL, B)).toEqual(['家长', '合作公司', '内容', '设置']);
    expect(labels(MEMBER, B)).toEqual(['家长', '我的机构']);
    expect(labels(GLOBAL, ADULT)).toEqual(['受评者', '合作公司', '设置']);
  });

  it('每天要用的家长、训练跟进排在手機底部放得下的那幾個', () => {
    const first = adminSections(visibleTabs(GLOBAL, A), A).slice(0, BOTTOM_NAV_MAX).map(s => s.id);
    expect(first).toContain(SECTION_OF.parents);
    expect(first).toContain(SECTION_OF['training' as AdminTabId]);
  });
});

describe('詳情寫在網址上', () => {
  const at = (search: string) => ({ pathname: '/admin', search });

  it('讀寫一致；編號不對、認不得的那一塊都當沒寫', () => {
    expect(readParentRoute('?tab=parents&parent=12&part=t1')).toEqual({ parentId: 12, part: 't1' });
    expect(readParentRoute('?parent=12&part=phone')).toEqual({ parentId: 12, part: null });
    for (const bad of ['', '?parent=', '?parent=0', '?parent=-1', '?parent=1.5', '?parent=abc', '?part=t1']) {
      expect(readParentRoute(bad)).toEqual({ parentId: null, part: null });
    }
    expect(parentRouteHref(at('?tab=training'), { parentId: 12, part: 'training' })).toBe('/admin?tab=training&parent=12&part=training');
    expect(parentRouteHref(at('?tab=training&parent=12&part=training'), { parentId: 12, part: null })).toBe('/admin?tab=training&parent=12');
  });

  it('換分頁時拿掉上一位的編號，其他參數照留', () => {
    expect(withoutParent(at('?tab=parents&x=1&parent=12&part=t1'))).toEqual({ pathname: '/admin', search: 'tab=parents&x=1' });
  });
});

const flag = (dimensionName: string, status: string) => ({ dimensionId: dimensionName, dimensionName, status, score: 1, maxScore: 8 });
const parent = (over: Partial<AdminParentListItem>): AdminParentListItem => ({
  id: 1, email: null, phone: '13900001224', companyId: null, childName: '小安', childAgeMonth: 30, childGender: 'girl', flaggedDimensions: [],
  screeningTotal: { score: 60, maxScore: 72 }, screenedAt: null, registeredAt: null, hasBooking: false, lastInvitedAt: null, handoffUsedAt: null, handoffSource: null, ...over,
});

describe('家長列表的篩選與摘要', () => {
  const red = parent({ id: 1, flaggedDimensions: [flag('语言沟通', 'borderline'), flag('动作发展', 'delay')] });
  const clear = parent({ id: 2, childName: 'Leo', phone: '13800009999' });
  const none = parent({ id: 3, childName: null, phone: null, screeningTotal: null });
  const ids = (q: string, result: Parameters<typeof filterParents>[1]['result'] = 'all') => filterParents([red, clear, none], { q, result }).map(p => p.id);

  it('沒做過篩查與各方面正常分得開', () => {
    expect([red, clear, none].map(flagSummary)).toEqual(['需关注 1、需留意 1', '各方面正常', null]);
    expect(flaggedNames(red)).toEqual(['动作发展', '语言沟通']);
    expect([ids('', 'delay'), ids('', 'borderline'), ids('', 'clear'), ids('', 'none')]).toEqual([[1], [1], [2], [3]]);
  });

  it('搜尋：名字不分大小寫；手機要 4 碼以上，空格與橫線不管', () => {
    expect(ids(' leo ')).toEqual([2]);
    expect(ids('1224')).toEqual([1]);
    expect(ids('139 0000')).toEqual([1]);
    expect(ids('139')).toEqual([]);
    expect(ids('')).toEqual([1, 2, 3]);
  });

  it('日期照同一個時區的日曆日算', () => {
    const now = '2026-12-25 00:10:00';
    expect(['2026-12-25 00:01:00', '2026-12-24 23:59:00', '2026-12-20 08:00:00', '2025-12-20 08:00:00', '—'].map(d => dayLabel(d, now)))
      .toEqual(['今天', '昨天', '12/20', '2025/12/20', '—']);
  });
});

describe('刪除：按一次確認（使用者 2026-12-25）', () => {
  const detail = { ...parent({}), bookings: [], reportHistory: [], scores: [] } as unknown as AdminParentDetail;
  const html = (typedConfirm?: boolean) => renderToStaticMarkup(createElement(DeleteParentModal, { parent: detail, typedConfirm, onCancel: () => {}, onDeleted: () => {}, onError: () => {} }));
  const confirmButton = (markup: string) => markup.match(/<button[^>]*>永久删除<\/button>/)![0];

  it('新版不用打字，仍列出會刪掉什麼、焦點先在「取消」；舊版照舊要打字', () => {
    expect(html(false)).not.toContain('<input');
    expect(confirmButton(html(false))).not.toMatch(/ disabled=/);
    expect(html(false)).toContain('孩子档案与九维筛查结果');
    expect(html(false)).toMatch(/<button[^>]*autofocus[^>]*>取消/i);
    expect(html()).toContain('<input');
    expect(confirmButton(html())).toMatch(/ disabled=/);
  });
});

describe('VITE_ADMIN_V2', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const load = async (env: Record<string, string>) => {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    return (await import('../src/productConfig')).PRODUCT.features.adminV2;
  };

  it('預設關，三個系統都要明講 1 才開；認不得的值建置就停', async () => {
    for (const mode of ['full', 't1only', 'adhd']) {
      expect(await load({ VITE_APP_MODE: mode })).toBe(false);
      expect(await load({ VITE_APP_MODE: mode, VITE_ADMIN_V2: '1' })).toBe(true);
    }
    for (const ok of [undefined, '', '0', '1']) expect(() => assertValidAdminV2(ok)).not.toThrow();
    expect(() => assertValidAdminV2('true')).toThrow(/VITE_ADMIN_V2/);
    expect(readFileSync('vite.config.ts', 'utf8')).toMatch(/\n  assertValidAdminV2\(\);/);
  });
});
