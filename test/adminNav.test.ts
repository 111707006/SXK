import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  FLAT_NAV_MAX,
  NAV_GROUP_OF,
  isGroupOpen,
  navNodes,
  parseNavPrefs,
  resolveTab,
  tabFromSearch,
  tabHref,
  type AdminNavNode,
} from '../src/admin/adminNav';
import { visibleTabs, type AdminTab, type AdminTabId } from '../src/admin/adminView';
import type { AdminIdentityView } from '../src/admin/adminApi';
import type { AdminCenterShape } from '../src/admin/companyScope';

/**
 * 側邊欄的分組與網址（使用者 2026-12-22）。
 *
 * 漏列一個分頁的樣子很安靜：權限還在、端點還在，只是選單上沒有那一項，管理員會以為功能被拿掉了。
 * 所以把每一種系統 × 每一種帳號都排一次，跟 `visibleTabs` 逐一對。
 */

const base = { email: 'x@example.com', companyId: null, selection: null } as const;
const IDENTITIES: Record<string, AdminIdentityView> = {
  全域管理員: { ...base, role: 'global_admin' },
  單位管理者: { ...base, role: 'company_member', companyId: 1 },
  個人治療師單位: { ...base, role: 'company_member', companyId: 1, referrer: true },
  推薦人: { ...base, role: 'referrer' },
};
const A_FULL: AdminCenterShape = { multiCompany: true, projectA: true, serviceRelations: true, trainingStatus: true };
const SHAPES: Record<string, AdminCenterShape> = {
  A: A_FULL,
  'A 開了商城商品': { ...A_FULL, mall: true },
  'A 沒開服務關係': { multiCompany: true, projectA: true },
  'A 沒開合作單位': { multiCompany: false },
  'A 沒開合作單位、有训练情况': { multiCompany: false, trainingStatus: true },
  B: { multiCompany: true },
  'B 開了素材': { multiCompany: true, siteMedia: true },
  'B 開了 T1 收費': { multiCompany: true, t1Paywall: true },
  成人篩查: { multiCompany: true, adhd: true },
};
const COMBOS = Object.entries(SHAPES).flatMap(([system, shape]) =>
  Object.entries(IDENTITIES).flatMap(([who, identity]) =>
    [false, true].map(unitsMerged => ({
      name: `${system}／${who}${unitsMerged ? '／帳號併進合作单位' : ''}`,
      shape,
      tabs: visibleTabs(identity, shape, { unitsMerged }),
    }))
  )
);

const tabsOf = (nodes: AdminNavNode[]): AdminTab[] => nodes.flatMap(n => (n.kind === 'item' ? [n.tab] : n.tabs));
const outline = (nodes: AdminNavNode[]) =>
  nodes.map(n => (n.kind === 'item' ? n.tab.label : { [n.label]: n.tabs.map(t => t.label) }));

describe('側邊欄：沒有漏列', () => {
  it.each(COMBOS)('$name：看得到的每一個分頁恰好出現一次，名稱照 visibleTabs', ({ tabs, shape }) => {
    const shown = tabsOf(navNodes(tabs, shape));
    expect(shown).toHaveLength(tabs.length);
    expect(new Set(shown)).toEqual(new Set(tabs));
  });

  it('分組表裡每一個分頁都真的有人看得到，沒有留著拿掉的分頁', () => {
    const seen = new Set(COMBOS.flatMap(c => c.tabs.map(t => t.id)));
    expect(new Set(Object.keys(NAV_GROUP_OF))).toEqual(seen);
  });

  it.each(COMBOS)('$name：群組至少兩項；第一項就是第一頁', ({ tabs, shape }) => {
    const nodes = navNodes(tabs, shape);
    for (const n of nodes) if (n.kind === 'group') expect(n.tabs.length, n.label).toBeGreaterThan(1);
    expect(tabsOf(nodes)[0].id).toBe(resolveTab(null, tabs));
  });
});

describe('側邊欄：分組結果', () => {
  const global = IDENTITIES.全域管理員;

  it('A 全域管理員', () => {
    expect(outline(navNodes(visibleTabs(global, A_FULL), A_FULL))).toEqual([
      { 家长: ['家长列表', '训练情况', '跨单位汇总'] },
      { 单位与帐号: ['合作单位', '本机构设定', '后台帐号', '专家名单'] },
      { 内容素材: ['示范片与标签', '活动库', '首页素材', '条款'] },
      { 优惠与清分: ['兑换码与优惠券', '清分'] },
    ]);
  });

  it('A 開了 MALL_V2：內容素材多「商城商品」，只有全域管理員、只有 A', () => {
    const shape = SHAPES['A 開了商城商品'];
    expect(outline(navNodes(visibleTabs(global, shape), shape))[2]).toEqual({ 内容素材: ['示范片与标签', '活动库', '首页素材', '商城商品', '条款'] });
    for (const who of ['單位管理者', '個人治療師單位', '推薦人']) expect(visibleTabs(IDENTITIES[who], shape).map(t => t.id)).not.toContain('mallProducts');
    expect(visibleTabs(global, { multiCompany: true, mall: true }).map(t => t.id)).not.toContain('mallProducts');
  });

  it('B 全域管理員：字用「公司」；沒開素材時內容只剩活动库一項，直接列出、不多一層', () => {
    const shape = SHAPES.B;
    expect(outline(navNodes(visibleTabs(global, shape), shape))).toEqual([
      { 家长: ['家长列表', '跨公司汇总'] },
      { 公司与帐号: ['合作公司', '本机构设定', '后台帐号', '专家名单'] },
      '活动库',
    ]);
    const on = SHAPES['B 開了素材'];
    expect(outline(navNodes(visibleTabs(global, on), on))[2]).toEqual({ 内容素材: ['活动库', '图片与广告'] });
  });

  it(`不超過 ${FLAT_NAV_MAX} 項的帳號不分組，順序照 visibleTabs`, () => {
    for (const { name, tabs, shape } of COMBOS.filter(c => c.tabs.length <= FLAT_NAV_MAX)) {
      expect(navNodes(tabs, shape), name).toEqual(tabs.map(tab => ({ kind: 'item', tab })));
    }
    // 推薦人與單位帳號在每一種系統都落在這裡。
    for (const [system, shape] of Object.entries(SHAPES)) {
      for (const who of ['推薦人', '單位管理者', '個人治療師單位']) {
        expect(visibleTabs(IDENTITIES[who], shape).length, `${system}／${who}`).toBeLessThanOrEqual(FLAT_NAV_MAX);
      }
    }
  });
});

describe('展開與折疊', () => {
  it('沒按過：只有家长與目前所在的那一組展開', () => {
    expect(isGroupOpen('people', 'legal', {})).toBe(true);
    expect(isGroupOpen('content', 'legal', {})).toBe(true);
    expect(isGroupOpen('orgs', 'legal', {})).toBe(false);
    expect(isGroupOpen('money', 'legal', {})).toBe(false);
  });

  it('按過的照使用者的；目前所在的那一組就算設成收起也展開', () => {
    const prefs = { people: false, money: true };
    expect(isGroupOpen('people', 'legal', prefs)).toBe(false);
    expect(isGroupOpen('money', 'legal', prefs)).toBe(true);
    expect(isGroupOpen('people', 'parents', prefs)).toBe(true);
  });

  it('存的東西讀不懂就當沒設過', () => {
    for (const raw of [null, '', '{', 'null', '3', '"x"', '[]']) expect(parseNavPrefs(raw), String(raw)).toEqual({});
    expect(parseNavPrefs('{"people":false,"money":"yes","gone":true}')).toEqual({ people: false });
  });
});

describe('分頁寫在網址上', () => {
  const tabs = visibleTabs(IDENTITIES.推薦人, A_FULL);

  it('看得到的照網址；沒寫、認不得、沒有權限的退回第一頁', () => {
    expect(resolveTab(tabFromSearch('?tab=proxy'), tabs)).toBe('proxy');
    for (const search of ['', '?tab=', '?tab=nope', '?tab=revenueSplit', '?tab=__proto__']) {
      expect(resolveTab(tabFromSearch(search), tabs), search).toBe('parents');
    }
    expect(resolveTab('proxy', [])).toBe('parents');
  });

  it('只動 tab，路徑與其他參數照留', () => {
    expect(tabHref({ pathname: '/admin', search: '' }, 'training')).toBe('/admin?tab=training');
    expect(tabHref({ pathname: '/admin', search: '?x=1&tab=legal' }, 'training')).toBe('/admin?x=1&tab=training');
    expect(tabHref({ pathname: '/admin', search: '?tab=legal' }, null)).toBe('/admin');
  });

  it('每一個分頁的網址讀回來都是自己', () => {
    for (const id of Object.keys(NAV_GROUP_OF) as AdminTabId[]) {
      const href = tabHref({ pathname: '/admin', search: '' }, id);
      expect(tabFromSearch(href.slice(href.indexOf('?')))).toBe(id);
    }
  });
});

describe('導覽只在登入後的管理中心', () => {
  const app = readFileSync('src/admin/AdminApp.tsx', 'utf8');

  it('列印頁先分出去；登入、載入中、不可用三個畫面的 Shell 不帶導覽', () => {
    expect(app.indexOf('<ParentReportPrint')).toBeLessThan(app.indexOf('function AdminCenter()'));
    expect(app.match(/<Shell>/g)).toHaveLength(3);
    expect(app.match(/<Shell\s+nav=/g)).toHaveLength(1);
    expect(readFileSync('src/admin/panels/ParentReportPrint.tsx', 'utf8')).not.toMatch(/AdminSidebar|adminNav/);
  });
});
