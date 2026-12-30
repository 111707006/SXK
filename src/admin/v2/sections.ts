/**
 * 新版後台（`VITE_ADMIN_V2`，docs/specs/admin-redesign-2026-12-25.md）的主選單 —— 純函式。
 *
 * 誰看得到哪些分頁照舊由 `adminView.ts` 的 `visibleTabs` 決定，這裡只把它們收成幾個入口：
 * 選單上按的是入口，入口裡有兩頁以上時，頁面上方再出一排分頁。網址仍是 `?tab=…`，舊連結照樣能開。
 */
import type { AdminCenterShape } from '../companyScope';
import type { AdminTab, AdminTabId } from '../adminView';
import { unitsEnabled } from '../units';

export type SectionId = 'people' | 'training' | 'orgs' | 'money' | 'content' | 'settings';

/** 用 `Record` 列完：新增分頁沒寫進來就編譯不過。**鍵的順序就是入口裡分頁的先後。** */
export const SECTION_OF: Record<AdminTabId, SectionId> = {
  parents: 'people',
  proxy: 'people',

  training: 'training',

  companies: 'orgs',
  company: 'orgs',
  specialists: 'orgs',
  summary: 'orgs',

  referrers: 'money',
  myCodes: 'money',
  unitCodes: 'money',
  revenueSplit: 'money',
  t1Paywall: 'money',

  videos: 'content',
  activities: 'content',
  homeMedia: 'content',
  mallProducts: 'content',

  adminUsers: 'settings',
  legal: 'settings',
};

const SECTION_ORDER: readonly SectionId[] = ['people', 'training', 'orgs', 'money', 'content', 'settings'];
const TAB_ORDER = Object.keys(SECTION_OF) as AdminTabId[];

/** 手機底部放得下幾個入口；其餘與帳號收在「更多」。 */
export const BOTTOM_NAV_MAX = 4;

export interface AdminSection {
  id: SectionId;
  label: string;
  tabs: AdminTab[];
}

function labelOf(id: SectionId, tabs: AdminTab[], shape: AdminCenterShape): string {
  const has = (tab: AdminTabId) => tabs.some(t => t.id === tab);
  switch (id) {
    case 'people':
      return shape.adhd ? '受评者' : '家长';
    case 'training':
      return '训练跟进';
    case 'orgs':
      if (has('companies')) return unitsEnabled(shape) ? '合作单位' : '合作公司';
      return has('company') ? '我的机构' : '专家';
    case 'money':
      if (has('t1Paywall')) return '评估收费';
      return has('revenueSplit') ? '收入' : '兑换码';
    case 'content':
      return '内容';
    case 'settings':
      return '设置';
  }
}

/** 主選單由上到下。傳進來的每一個分頁都恰好出現一次，沒有分頁的入口不出現。 */
export function adminSections(tabs: AdminTab[], shape: AdminCenterShape): AdminSection[] {
  return SECTION_ORDER.flatMap(id => {
    const own = tabs.filter(t => SECTION_OF[t.id] === id).sort((a, b) => TAB_ORDER.indexOf(a.id) - TAB_ORDER.indexOf(b.id));
    return own.length === 0 ? [] : [{ id, label: labelOf(id, own, shape), tabs: own }];
  });
}
