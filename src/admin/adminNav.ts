/**
 * 管理中心側邊欄的規則 —— 純函式，不碰 React、不碰 DOM。
 *
 * **誰看得到哪些分頁不在這裡**，那是 `adminView.ts` 的 `visibleTabs`。這裡只拿它的結果來排：
 * 哪幾個收成一組、哪一組該展開、分頁怎麼寫進網址。排錯的代價是「找不到」，不是「看到不該看的」，
 * 但找不到的樣子也很安靜，所以同樣要有測試（`test/adminNav.test.ts`）。
 */
import type { AdminCenterShape } from './companyScope';
import type { AdminTab, AdminTabId } from './adminView';
import { unitsEnabled } from './units';

export type AdminNavGroupId = 'people' | 'orgs' | 'content' | 'money';

/**
 * 每個分頁屬於哪一組。用 `Record<AdminTabId, …>` 而不是「每組一個清單」：新增分頁沒寫進來就編譯不過，
 * 也不可能同時屬於兩組。**鍵的順序就是組內的先後**（常用的在前）。
 */
export const NAV_GROUP_OF: Record<AdminTabId, AdminNavGroupId> = {
  parents: 'people',
  training: 'people',
  proxy: 'people',
  summary: 'people',

  companies: 'orgs',
  company: 'orgs',
  adminUsers: 'orgs',
  specialists: 'orgs',

  videos: 'content',
  activities: 'content',
  homeMedia: 'content',
  mallProducts: 'content',
  legal: 'content',

  referrers: 'money',
  myCodes: 'money',
  unitCodes: 'money',
  revenueSplit: 'money',
  t1Paywall: 'money',
};

/** 群組由上到下的順序。 */
const GROUP_ORDER: readonly AdminNavGroupId[] = ['people', 'orgs', 'content', 'money'];
const TAB_ORDER = Object.keys(NAV_GROUP_OF) as AdminTabId[];

/** 分頁不超過這個數就不分組：一眼看得完的清單，多一層標題只是多按一下。 */
export const FLAT_NAV_MAX = 5;

export type AdminNavNode =
  | { kind: 'item'; tab: AdminTab }
  | { kind: 'group'; id: AdminNavGroupId; label: string; tabs: AdminTab[] };

function groupLabel(id: AdminNavGroupId, shape: AdminCenterShape): string {
  switch (id) {
    case 'people':
      return shape.adhd ? '受评者' : '家长';
    case 'orgs':
      // 沒有合作單位的 A 這一組只剩專家與帳號，寫「单位」會讓人找一個不存在的東西。
      return !shape.multiCompany ? '专家与帐号' : unitsEnabled(shape) ? '单位与帐号' : '公司与帐号';
    case 'content':
      return '内容素材';
    case 'money':
      return '优惠与清分';
  }
}

/**
 * 側邊欄要畫的東西。分頁少就照原本的順序直接列；多才分組，組裡只有一項的直接畫那一項。
 * 傳進來的每一個分頁都恰好出現一次。
 */
export function navNodes(tabs: AdminTab[], shape: AdminCenterShape): AdminNavNode[] {
  if (tabs.length <= FLAT_NAV_MAX) return tabs.map(tab => ({ kind: 'item', tab }));
  return GROUP_ORDER.flatMap((id): AdminNavNode[] => {
    const inGroup = tabs
      .filter(t => NAV_GROUP_OF[t.id] === id)
      .sort((a, b) => TAB_ORDER.indexOf(a.id) - TAB_ORDER.indexOf(b.id));
    if (inGroup.length === 0) return [];
    if (inGroup.length === 1) return [{ kind: 'item', tab: inGroup[0] }];
    return [{ kind: 'group', id, label: groupLabel(id, shape), tabs: inGroup }];
  });
}

// ══════════════════════════════════════════════
// 展開與折疊
// ══════════════════════════════════════════════

/** 使用者自己按過的那幾組；沒按過的不在裡面。 */
export type NavGroupPrefs = Partial<Record<AdminNavGroupId, boolean>>;

/** 沒按過時只展開「家长」：每天都在用的是這一組，其餘偶爾才進去，收起來整個選單一眼看得完。 */
const OPEN_BY_DEFAULT: readonly AdminNavGroupId[] = ['people'];

/** 目前所在的那一組一定展開 —— 收起來的話，選單上看不出自己在哪一頁。 */
export function isGroupOpen(group: AdminNavGroupId, activeTab: AdminTabId, prefs: NavGroupPrefs): boolean {
  return NAV_GROUP_OF[activeTab] === group || (prefs[group] ?? OPEN_BY_DEFAULT.includes(group));
}

/** localStorage 讀回來的字串 → 設定。讀不懂的一律當作沒設過。 */
export function parseNavPrefs(raw: string | null): NavGroupPrefs {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return {};
    const prefs: NavGroupPrefs = {};
    for (const id of GROUP_ORDER) {
      const open = (value as Record<string, unknown>)[id];
      if (typeof open === 'boolean') prefs[id] = open;
    }
    return prefs;
  } catch {
    return {};
  }
}

// ══════════════════════════════════════════════
// 分頁寫在網址上（`/admin?tab=training`）
// ══════════════════════════════════════════════

/** 網址上寫的分頁，原樣讀出來（可能是任何字）；認不認得由 `resolveTab` 決定。 */
export function tabFromSearch(search: string): string | null {
  return new URLSearchParams(search).get('tab');
}

/** 看得到的才算數；認不得、沒有權限、沒寫，都回第一頁。 */
export function resolveTab(requested: string | null, tabs: AdminTab[]): AdminTabId {
  return (tabs.find(t => t.id === requested) ?? tabs[0])?.id ?? 'parents';
}

/** 換到某一頁的網址；`null` ＝ 拿掉。只動 `tab`，其他參數照留。 */
export function tabHref(location: { pathname: string; search: string }, tab: AdminTabId | null): string {
  const params = new URLSearchParams(location.search);
  if (tab === null) params.delete('tab');
  else params.set('tab', tab);
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ''}`;
}
