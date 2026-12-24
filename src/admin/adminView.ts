/**
 * 管理中心畫面的**決策**層 —— 純函式，不碰 React、不碰 DOM、不碰網路。
 *
 * 存在的理由與 `companyScope.ts` 相同：後台最危險的東西不是像素，是判斷。
 * 「這個人看得到哪些分頁」「一個空列表代表什麼」若寫在元件內部的 JSX 條件裡，
 * 專案沒有 jsdom 就沒有任何一條測試驗得到它們，而它們錯掉的樣子恰好都很正常：
 *
 * - 全域管理員沒選公司就進到列表 → 後端回 409，畫面顯示一個空列表 →
 *   看起來就是「這家公司沒有家長」。一個完全看不出來的謊。
 * - 公司成員的選單裡出現「跨公司彙總」→ 點下去被 403 擋住，資料沒有外洩，
 *   但「還有別家公司」這件事已經說出去了。
 *
 * 因此判斷全部住在這裡，`AdminApp.tsx` 只負責把結果畫出來。
 */
import type { AdminCompany, AdminErrorCode, AdminIdentityView } from './adminApi';
import { isProjectA, type AdminCenterShape } from './companyScope';
import { unitsEnabled } from './units';

// 形狀的型別與伺服器端共用同一份定義（`companyScope.ts`）。那一檔沒有任何 import（純函式），
// 帶進來的只有 `isProjectA` —— 這個模組仍然不匯入任何會碰資料庫的程式碼。
export type { AdminCenterShape };

/** 「未歸屬」在選單、視野識別碼與畫面文字上的三個固定寫法，只此一處。 */
const UNASSIGNED_VALUE = 'unassigned';
const UNASSIGNED_LABEL = '未归属的家长';
/** A 的未歸屬就是森心康直屬（CONTEXT.md「未歸屬」）；A 有合作公司（#89）之後選單上這樣寫。 */
const DIRECT_LABEL = '森心康直属家长';
/** 成人篩查（`shape.adhd`）沒有家長：做評估的是受評者本人。 */
const ADULT_UNASSIGNED_LABEL = '未归属的受评者';
/** 視野選單裡「沒有歸屬」那一項叫什麼；說明文字也用它，兩邊才不會一個叫直屬、一個叫未歸屬（2026-11-10 清單第 33 條）。 */
export const unassignedLabel = (shape: AdminCenterShape) =>
  shape.adhd ? ADULT_UNASSIGNED_LABEL : isProjectA(shape) ? DIRECT_LABEL : UNASSIGNED_LABEL;

// ══════════════════════════════════════════════
// 畫面分流
// ══════════════════════════════════════════════

export type AdminScreen =
  | { kind: 'unavailable' }
  | { kind: 'login' }
  | { kind: 'needs_company' }
  | { kind: 'ready' };

/** 「全部單位」（ADR-0025）在選單與畫面上叫什麼。 */
const ALL_VALUE = 'all';
export const unitNoun = (shape: AdminCenterShape): '单位' | '公司' => (unitsEnabled(shape) ? '单位' : '公司');
export const allUnitsLabel = (shape: AdminCenterShape) => `全部${unitNoun(shape)}`;
export const isAllUnitsView = (identity: AdminIdentityView) => identity.role === 'global_admin' && identity.selection?.kind === 'all';

/**
 * 決定整個後台當下該顯示哪一個畫面。
 *
 * 順序是刻意的：**不可用優先於未登入**。資料庫沒設定時後端整組回 503，
 * 此時把人送到登入畫面只會讓他一直重打密碼去修一個跟密碼無關的問題。
 */
export function resolveScreen(input: {
  identity: AdminIdentityView | null;
  unavailable: boolean;
  shape: AdminCenterShape;
}): AdminScreen {
  if (input.unavailable) return { kind: 'unavailable' };
  if (!input.identity) return { kind: 'login' };

  // 公司成員的 `selection` 永遠是 null —— 他的視野由帳號決定，不由選擇決定。
  // 只看 `selection === null` 會把整家合作公司鎖在「請先選定公司」外面。
  //
  // 單一機構（專案 A）也永遠不進這個畫面：那裡沒有合作公司可選，後端的公司
  // 條件固定在未歸屬。少了這個判斷，森心康每次登入都會撞上一個「請先選定要
  // 查看的合作公司」，而下拉裡一家公司都沒有。
  if (
    input.shape.multiCompany &&
    input.identity.role === 'global_admin' &&
    input.identity.selection === null
  ) {
    return { kind: 'needs_company' };
  }

  return { kind: 'ready' };
}

/**
 * 目前視野的識別碼，給 React 當 key 用。
 *
 * 切換公司時分頁**必須整個重新掛載**。若沿用同一個 key，React 會保留既有的
 * state，上一家公司的家長列表就留在畫面上直到新請求回來 —— 在這個系統裡那
 * 不是一次閃爍，是把別家公司的孩子顯示給不該看的人。
 *
 * `unassigned` 刻意不寫成 `company:null` 之類的形式，避免與任何一家公司撞號。
 */
export function scopeKey(identity: AdminIdentityView, shape: AdminCenterShape): string {
  if (identity.role === 'company_member') return `company:${identity.companyId}`;
  if (identity.role === 'referrer') return 'referrer';
  // 單一機構的視野固定在未歸屬，與後端 `resolveCompanyCondition` 同一句話。
  // 照著 token 裡殘留的 `selection` 走的話，畫面上的 key 會說一家公司，
  // 而後端撈的是未歸屬 —— 兩邊講不同的事，錯的時候看起來完全正常。
  if (!shape.multiCompany) return UNASSIGNED_VALUE;
  if (identity.selection === null) return 'none';
  if (identity.selection.kind !== 'company') return identity.selection.kind;
  return `company:${identity.selection.companyId}`;
}

// ══════════════════════════════════════════════
// 分頁
// ══════════════════════════════════════════════

export type AdminTabId =
  | 'overview'
  | 'parents'
  | 'training'
  | 'specialists'
  | 'company'
  | 'companies'
  | 'adminUsers'
  | 'summary'
  | 'activities'
  | 'videos'
  | 'homeMedia'
  | 'legal'
  | 'referrers'
  | 'revenueSplit'
  | 'myCodes'
  | 'proxy'
  | 'unitCodes';

export interface AdminTab {
  id: AdminTabId;
  label: string;
}

/** 看得到家長資料的分頁。**每一個都要先有公司條件**，見 `tabNeedsCompany`。 */
const SCOPED_TABS: AdminTab[] = [
  // 总览（2026-12-25）：只有新版後台有（`visibleTabs` 的 `overview`）。
  { id: 'overview', label: '总览' },
  { id: 'parents', label: '家长列表' },
  // 训练情况（使用者 2026-12-22，docs/specs/admin-training-status.md）：只在 A、`TRAINING_PLAN` 開著（`shape.trainingStatus`）。
  { id: 'training', label: '训练情况' },
  { id: 'specialists', label: '专家名单' },
  { id: 'company', label: '本机构设定' },
];

/** 只有森心康看得到的分頁。合作公司連選單上都不該出現這幾個字。 */
const GLOBAL_TABS: AdminTab[] = [
  { id: 'companies', label: '合作公司' },
  { id: 'adminUsers', label: '后台帐号' },
  { id: 'summary', label: '跨公司汇总' },
  // 活動庫（#62，ADR-0005）是森心康的干預內容，合作公司不維護它（專案 B 也沒有深度評估）。
  { id: 'activities', label: '活动库' },
  // 示範片上傳與標籤（2026-10-08）：給非技術人員的那一頁，存的是同一組欄位。
  { id: 'videos', label: '示范片与标签' },
  // 首頁素材（客戶 10/22，#87）：開屏與首頁輪播，全站一套。
  { id: 'homeMedia', label: '首页素材' },
  // 條款（客戶 11/03 第 14 頁）：服務及免責條款、隱私保護條款，全站一套。
  { id: 'legal', label: '条款' },
  // 推薦人（客戶 10/22，#93）：渠道商、治療師的帳號；兌換碼（#110）也在這一頁產。
  // T2 優惠券（客戶 11/03）2026-11-10 使用者：與兌換碼合成一個分頁，畫在推薦人底下（`coupons` 不再單獨列出）。
  { id: 'referrers', label: '兑换码与优惠券' },
  // 清分（客戶 11/03，ADR-0016）：比例設定與每筆訂單各方金額、對帳匯出。
  { id: 'revenueSplit', label: '清分' },
];

/**
 * 推薦人（#93）看到的分頁：只有這幾個（伺服器那邊是白名單，`src/admin/referrerAccess.ts`）。
 * 「我的兑换码」「代填」由 #110、#112 接上；分頁先列出來，端點不在時畫面說一句。
 */
const REFERRER_TABS: AdminTab[] = [
  { id: 'overview', label: '总览' },
  { id: 'parents', label: '我的家长' },
  { id: 'training', label: '训练情况' },
  { id: 'myCodes', label: '我的兑换码与优惠券' },
  { id: 'proxy', label: '代填' },
];

/** 只有專案 A（單一機構）才有的分頁：上傳示範片的端點只在 A 註冊（`activityMediaDir`）。 */
const SINGLE_COMPANY_ONLY_TABS: readonly AdminTabId[] = ['videos', 'homeMedia', 'legal', 'referrers', 'revenueSplit'];

/**
 * 只有多合作公司才有意義的分頁 —— 專案 A 上這三個永遠是空的。
 *
 * 對應的後端路由在專案 A **根本沒有掛載**（見 `routes.ts` 的 `multiCompanyOnly`），
 * 所以留著分頁不只是多三個空白畫面，是三個按下去會拿到 404 的按鈕。
 *
 * 「合作公司」與「跨公司彙總」不必解釋。「本機構設定」是同一件事的另一面：
 * 它設定的是那家合作公司的企業微信通知位置，而未歸屬不是一家公司，沒有位置
 * 可以設定 —— 後端本來就回「「未归属」不是一家公司」。
 */
const MULTI_COMPANY_ONLY_TABS: readonly AdminTabId[] = ['company', 'companies', 'summary'];

/** 成人 ADHD 的分頁（設計第 2.3 節）：家長列表換成受評者列表，其餘只留合作單位那一套。 */
const ADHD_TABS: readonly AdminTabId[] = ['parents', 'company', 'companies', 'adminUsers'];

/** 專案 A 的合作單位帳號（含個人治療師單位）先不顯示的分頁（使用者 2026-11-27）。 */
const MEMBER_HIDDEN_TABS_A: readonly AdminTabId[] = ['specialists', 'company'];

/**
 * 「后台帐号」併進「合作单位」（建置期開關 `VITE_ADMIN_UNITS_MERGED`）：開關開著、專案 A、而且開了合作單位，三個都成立才算。
 * 其他情況（B、A 沒開合作單位、開關關著）兩個分頁照舊分開。
 */
export function unitsMergedView(flag: boolean, shape: AdminCenterShape): boolean {
  return flag && unitsEnabled(shape);
}

export function visibleTabs(
  identity: AdminIdentityView,
  shape: AdminCenterShape,
  /** `unitsMerged`：建置期開關 `VITE_ADMIN_UNITS_MERGED` 的值（`PRODUCT.features.adminUnitsMerged`）；`overview`：新版後台才有的「总览」。不給＝關。 */
  options: { unitsMerged?: boolean; overview?: boolean } = {}
): AdminTab[] {
  if (options.overview !== true) return tabsOf(identity, shape, options).filter(t => t.id !== 'overview');
  return tabsOf(identity, shape, options);
}

function tabsOf(identity: AdminIdentityView, shape: AdminCenterShape, options: { unitsMerged?: boolean }): AdminTab[] {
  if (shape.adhd) {
    return tabsOf(identity, { ...shape, adhd: false }, options)
      .filter(t => ADHD_TABS.includes(t.id))
      .map(t => (t.id === 'parents' ? { ...t, label: '受评者列表' } : t));
  }
  const hasTraining = isProjectA(shape) && shape.trainingStatus === true;
  if (identity.role === 'referrer') return REFERRER_TABS.filter(t => t.id !== 'training' || hasTraining);
  const all = identity.role === 'global_admin' ? [...SCOPED_TABS, ...GLOBAL_TABS] : SCOPED_TABS;
  const merged = unitsMergedView(options.unitsMerged === true, shape);
  // 2026-10-23（#89）：A 也可以有合作公司 —— 「A 才有的分頁」看是不是 A，「多公司才有的分頁」看有沒有合作公司。
  const tabs = all
    // 2026-12-21（ADR-0024）：篩查系統開了 `B_HOME_MEDIA`（伺服器在 shape 帶 `siteMedia`）時也有素材那一頁，改叫「图片与广告」。
    .filter(t => isProjectA(shape) || !SINGLE_COMPANY_ONLY_TABS.includes(t.id) || (t.id === 'homeMedia' && shape.siteMedia === true))
    .map(t => (t.id === 'homeMedia' && !isProjectA(shape) ? { ...t, label: '图片与广告' } : t))
    .filter(t => shape.multiCompany || !MULTI_COMPANY_ONLY_TABS.includes(t.id))
    .filter(t => t.id !== 'training' || hasTraining)
    // 合併之後帳號在「合作单位」那一頁裡管。
    .filter(t => !(merged && t.id === 'adminUsers'))
    // ADR-0020（#117）：A 的「合作公司」改叫「合作单位」；B 一個字都不變。
    .map(t => (t.id === 'companies' && isProjectA(shape) ? { ...t, label: '合作单位' } : t))
    .map(t => (t.id === 'summary' && isProjectA(shape) ? { ...t, label: '跨单位汇总' } : t))
    // 2026-11-27 使用者：A 的合作單位與康復師帳號先不給「专家名单」「本机构设定」（怕亂改）。
    // 只拿掉畫面上的分頁，伺服器端點照舊；全域管理員照舊看得到；B 不變。
    .filter(t => !(identity.role === 'company_member' && isProjectA(shape) && MEMBER_HIDDEN_TABS_A.includes(t.id)));
  // 個人治療師單位的那個帳號（#117）：單位管理者，同時是推薦人 —— 多推薦人自己的兩頁（家長列表已經是全單位）。
  if (identity.role === 'company_member' && identity.referrer === true) return [...tabs, ...REFERRER_TABS.filter(t => t.id === 'myCodes' || t.id === 'proxy')];
  // 服務關係開關開著（#124）：單位管理者也能代填、用本單位的碼。
  if (identity.role === 'company_member' && shape.serviceRelations) {
    return [...tabs, { id: 'unitCodes', label: '本单位兑换码与优惠券' }, ...REFERRER_TABS.filter(t => t.id === 'proxy')];
  }
  return tabs;
}

/**
 * 頁首要不要顯示公司切換下拉。
 *
 * 單一機構沒有第二個視野可切；擺一個只有「未归属的家长」一項的下拉，等於
 * 請人做一個沒有選擇的選擇，而每按一次都會在切換紀錄裡留下一筆。
 */
export function showCompanySwitcher(
  identity: AdminIdentityView,
  shape: AdminCenterShape
): boolean {
  return shape.multiCompany && identity.role === 'global_admin';
}

/**
 * 這個分頁要不要先選定一家合作公司。
 *
 * 需要的恰好是那三個看家長資料的分頁 —— 與後端 `withScope` 涵蓋的範圍相同。
 * 全域的分頁（合作公司名冊、後台帳號、跨公司彙總、活動庫）**不需要**：它們
 * 一位家長的資料都不回，後端也不要求選定。
 *
 * 分錯的方向很安靜：把全域分頁也擋在「請先選定公司」後面，維護活動的人得先
 * 隨便選一家合作公司才進得去自己的活動庫，畫面上看起來只是多按一下 ——
 * 而那一下同時會在切換紀錄裡留下一筆他其實沒有要看的公司。
 */
export function tabNeedsCompany(tab: AdminTabId): boolean {
  return SCOPED_TABS.some(t => t.id === tab);
}

/** 「全部單位」時還是要先選一個單位的分頁：設定的就是某一個單位自己的東西（ADR-0025）。 */
export function tabNeedsOneUnit(tab: AdminTabId): boolean {
  return tab === 'specialists' || tab === 'company';
}

// ══════════════════════════════════════════════
// 公司切換
// ══════════════════════════════════════════════

export interface SwitcherOption {
  value: string;
  label: string;
}

/**
 * 切換選單的選項。
 *
 * **「未歸屬」永遠在**，即使一家公司都還沒建立。沒帶識別碼進站的家長只有全域
 * 管理員看得到；少了這個選項，他們就從整個後台消失，而「消失」與「不存在」
 * 在畫面上分不出來。
 *
 * 「全部單位」（ADR-0025）只有新版後台給（`all`）：舊畫面的列表寫不出每一位是哪個單位的。
 */
export function switcherOptions(companies: AdminCompany[], shape?: AdminCenterShape, options: { all?: boolean } = {}): SwitcherOption[] {
  return [
    ...(options.all && shape ? [{ value: ALL_VALUE, label: allUnitsLabel(shape) }] : []),
    ...companies.map(c => ({ value: `company:${c.id}`, label: c.name })),
    { value: UNASSIGNED_VALUE, label: shape ? unassignedLabel(shape) : UNASSIGNED_LABEL },
  ];
}

/** 選單值 → `POST /select-company` 收得下的形狀。認不得就回 `null`，不猜。 */
export function parseSwitcherValue(value: string): { companyId: number } | 'unassigned' | 'all' | null {
  if (value === UNASSIGNED_VALUE) return 'unassigned';
  if (value === ALL_VALUE) return 'all';
  if (!value.startsWith('company:')) return null;
  const raw = value.slice('company:'.length);
  // 只收正整數。`Number('')` 是 0 而 0 是整數 —— 少了這個檢查，一個空的
  // `company:` 會變成「公司 #0」送出去，看起來像一個真的選擇。
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  return { companyId: Number(raw) };
}

/** 目前視野的說法。任何情況下都要有話可說 —— 空字串會讓人以為畫面壞了。 */
export function selectionLabel(
  identity: AdminIdentityView,
  companies: AdminCompany[],
  shape: AdminCenterShape
): string {
  const nameOf = (id: number) => companies.find(c => c.id === id)?.name;

  if (identity.role === 'referrer') return '我名下的家长';
  if (identity.role === 'company_member') {
    // 公司成員的 `/me` 不含公司清單（他不該知道還有別家公司），
    // 因此這裡查不到名字是正常狀況，不是錯誤。
    return (identity.companyId !== null ? nameOf(identity.companyId) : undefined) ?? '本机构';
  }

  // 單一機構的視野固定在未歸屬。說「尚未选定」是假的 —— 沒有東西待選，
  // 而那句話會讓人去找一個不存在的下拉。
  if (!shape.multiCompany) return UNASSIGNED_LABEL;

  if (identity.selection === null) return '尚未选定';
  if (identity.selection.kind === 'all') return allUnitsLabel(shape);
  if (identity.selection.kind === 'unassigned') return unassignedLabel(shape);
  return nameOf(identity.selection.companyId) ?? `公司 #${identity.selection.companyId}`;
}

// ══════════════════════════════════════════════
// 專家的可預約時段
// ══════════════════════════════════════════════

/** 後端 `readSpecialistInput` 收的上限。前端一起截斷，兩邊才會說同一件事。 */
const MAX_SLOTS = 20;

/**
 * 一行一個時段。
 *
 * 截斷的上限與後端相同：若前端不截，使用者按下儲存後畫面上還有第 21 行，
 * 而資料庫裡沒有 —— 一個要等到家長預約不到才會被發現的落差。
 */
export function parseSlots(text: string): string[] {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .slice(0, MAX_SLOTS);
}

export function formatSlots(slots: string[]): string {
  return slots.join('\n');
}

// ══════════════════════════════════════════════
// 錯誤分流
// ══════════════════════════════════════════════

/** 錯誤發生後畫面該做什麼。分錯的代價是把人送去修一個不存在的問題。 */
export type AdminErrorAction = 'relogin' | 'select_company' | 'unavailable' | 'none';

export interface AdminErrorView {
  message: string;
  action: AdminErrorAction;
}

export function describeApiError(err: {
  code: AdminErrorCode;
  status: number;
  message: string;
}): AdminErrorView {
  switch (err.code) {
    case 'ADMIN_UNAVAILABLE':
      return { message: err.message || '管理中心需要数据库，当前部署未配置。', action: 'unavailable' };
    case 'ADMIN_UNAUTHENTICATED':
      return { message: err.message || '登入状态已失效，请重新登入。', action: 'relogin' };
    case 'NO_COMPANY_SELECTED':
      return { message: err.message || '请先选定一家合作公司。', action: 'select_company' };
    default:
      // 後端沒回訊息（反向代理擋掉、網路中斷）時仍要有話可說。
      return { message: err.message || `操作失败（HTTP ${err.status}）`, action: 'none' };
  }
}

// ══════════════════════════════════════════════
// 共用標籤
// ══════════════════════════════════════════════
//
// 匯出頁（`exportView.ts`，伺服器端）與詳情畫面（`AdminApp.tsx`，瀏覽器端）
// 都用這裡的說法。issue #8 的驗收條件是「內容與詳情畫面一致」，而兩邊各寫
// 一份 statusLabel 的話，只要有人改了其中一邊，同一位孩子就會有兩種判定說法。

export function statusLabel(status: string): string {
  return status === 'delay' ? '需关注' : status === 'borderline' ? '需留意' : '正常';
}

/** 一格分數的最小形狀：清單的被標記維度與詳情的完整成績都吃這個。 */
export interface ScoreLike {
  tierId?: string;
  score: number;
  maxScore: number;
}

export interface ScreeningTotal {
  score: number;
  maxScore: number;
}

/**
 * 篩查總分（2026-09-27：紅黃燈之外加上分數，營運挑人發簡訊時分得出輕重）。
 *
 * 只加 **T1** 那幾格：`completed_scores` 裡可能還躺著深度評估改版前存的 T2／T3 成績，
 * 題目與滿分都不同，混進來的總分就不能拿來比。一格 T1 都沒有 → null（還沒做篩查）。
 * 滿分照存下來的 `maxScore` 加，不寫死 72（九個維度 × 4 題 × 2 分）：哪天某一段的題數
 * 改了，舊資料照樣算得對。讀不成數字的格子跳過，不讓一筆壞資料把總分變成 NaN。
 */
export function screeningTotal(scores: ReadonlyArray<ScoreLike>): ScreeningTotal | null {
  const t1 = scores.filter(
    s => s.tierId === 'T1' && Number.isFinite(Number(s.score)) && Number.isFinite(Number(s.maxScore))
  );
  if (t1.length === 0) return null;
  return {
    score: t1.reduce((sum, s) => sum + Number(s.score), 0),
    maxScore: t1.reduce((sum, s) => sum + Number(s.maxScore), 0),
  };
}

/**
 * 「总分低的在前」的比較函式。比的是**得分率**不是原始分：滿分不同的兩筆（舊資料少一個維度）
 * 照原始分排會把少考一格的人排到前面。沒做篩查的排最後；同分維持原本的順序（最近篩查在前）。
 */
export function byScreeningTotalAsc(
  a: { screeningTotal: ScreeningTotal | null },
  b: { screeningTotal: ScreeningTotal | null }
): number {
  const ratio = (t: ScreeningTotal | null) => (t && t.maxScore > 0 ? t.score / t.maxScore : Infinity);
  const ra = ratio(a.screeningTotal);
  const rb = ratio(b.screeningTotal);
  return ra === rb ? 0 : ra < rb ? -1 : 1;
}

/** `58 / 72`；沒做篩查是 null，由畫面決定怎麼寫。 */
export function formatScore(s: { score: number; maxScore: number }): string {
  return `${s.score} / ${s.maxScore}`;
}

export function genderLabel(gender: string | null): string {
  return gender === 'boy' ? '男' : gender === 'girl' ? '女' : '未填';
}

/**
 * 後端一律回 ISO 字串（UTC）。
 *
 * **必須轉成中國時間再顯示。** 直接切字串（`iso.slice(0, 19)`）省事，但那顯示的是
 * UTC：一位家長在 17:12 做完的篩查，後台會寫成 09:12。後台的用途就是「照著時間
 * 決定先打給誰」，差八小時足以把今天下午的個案排到昨天。
 *
 * 時區寫死 `Asia/Shanghai` 而不是用瀏覽器的本地時區：這個模組同時被伺服器端的
 * 匯出頁（`exportView.ts`）使用，而伺服器多半跑在 UTC。寫死才能讓螢幕上與交給
 * 專家的那張紙上是同一個時間 —— 使用者全在同一個時區，這裡不需要可變性。
 */
const DISPLAY_TIME_ZONE = 'Asia/Shanghai';

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const at = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '';
  // hour12: false 在部分執行環境會把午夜給成 "24"，這裡收斂回 "00"。
  const hour = at('hour') === '24' ? '00' : at('hour');
  return `${at('year')}-${at('month')}-${at('day')} ${hour}:${at('minute')}:${at('second')}`;
}

/**
 * 最近一次篩查是不是**比報告新**。是的話回傳那次篩查的時間，否則回 `null`。
 *
 * 【為什麼需要它】（ADR-0007 / CONTEXT.md「報告」）
 * 報告是快照，篩查結果是現況。家長重做了篩查卻沒有再按一次「生成」時，兩者就
 * 不一樣了 —— 後台的列表照現況亮燈，詳情照快照。少了這個提示，客服會對著一份
 * 舊報告講電話，而家長手裡是新的燈號，兩邊都不知道對方在看什麼。
 *
 * ⚠️ **比較的是成績自己的 `completedAt`，不是家長列表上的 `screenedAt`。**
 * 後者是 `user_data.updated_at`，家長端每一次存檔都會動它 —— 包含「生成報告」
 * 本身那一次存檔。拿它去比，每一位生成過報告的家長都會被標成分岔。
 *
 * 讀不出時間的成績（本欄位之前的舊資料）一律當作「沒有證據說它比較新」，
 * 不猜。寧可漏報一次分岔，也不要在每一位舊家長的詳情頂端掛一條假警告。
 */
export function screeningNewerThanReport(
  scores: ReadonlyArray<{ completedAt?: string }>,
  reportCreatedAt: string | null | undefined
): string | null {
  if (!reportCreatedAt) return null;
  const reportAt = new Date(reportCreatedAt).getTime();
  if (Number.isNaN(reportAt)) return null;

  let newest: { iso: string; at: number } | null = null;
  for (const score of scores) {
    if (!score.completedAt) continue;
    const at = new Date(score.completedAt).getTime();
    if (Number.isNaN(at)) continue;
    if (!newest || at > newest.at) newest = { iso: score.completedAt, at };
  }

  return newest && newest.at > reportAt ? newest.iso : null;
}

/**
 * 列印用的路徑：`/admin/parents/:id/print`（ADR-0007）。
 *
 * 後台的「打印报告」在新分頁開這一條路徑，那一頁只畫報告本體並叫出列印對話框。
 * 資料走的是**同一支 `/api/admin/parents/:id`** —— 匯出當初被做成伺服器端的理由
 * （issue #8：不讓它成為繞過公司範圍的第二條取資料路徑）沒有改變，新分頁只是
 * 再呼叫一次同一支端點。
 *
 * 認錯路徑的樣子很安靜：使用者拿到的是後台登入畫面，而不是任何一種錯誤訊息。
 * 因此這裡比對得嚴格 —— id 必須是正整數，前綴必須剛好是 `/admin`。
 */
export function parentPrintIdFromPath(pathname: string): number | null {
  const match = /^\/admin\/parents\/(\d+)\/print\/?$/.exec(pathname);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// ══════════════════════════════════════════════
// 刪除家長（ADR-0006）
// ══════════════════════════════════════════════

/**
 * 確認框要求打哪一段字。
 *
 * 刪除是硬刪、不留紀錄、外鍵連帶刪掉孩子檔案與報告 —— 按錯一次沒有回頭路。
 * 因此確認框不是「確定嗎？」，而是要求照著畫面上那位家長的資料打一段字：
 * 打錯就是打錯的那一位，而不是列表上剛好被點到的那一位。
 */
export type DeletionChallenge = {
  kind: 'phone' | 'email' | 'word';
  /** 使用者必須打出來的字。 */
  expected: string;
  /** 輸入框上方那一句提示。 */
  prompt: string;
  /**
   * 畫面上那位家長的識別資料，**遮掉答案的那一段**。`null` = 沒有東西可以顯示。
   *
   * 確認框蓋住了抽屜裡的「聯絡方式」，也就是手機號唯一出現的地方 —— 沒有這一行，
   * 後台成員得先取消、看一眼、再打開一次。而這道題的用意正是「確認你在刪的是
   * 畫面上這一位」，要確認就得有東西可以比對。
   *
   * 遮的是**答案那一段**，不是隨手遮：手機遮末四碼、信箱遮使用者名稱的後半。
   * 把答案印在題目旁邊，這道題就只剩打字的手續，不再是一次確認。
   */
  identity: string | null;
};

function trimmed(value: string | null | undefined): string {
  return (value ?? '').trim();
}

/** 這位家長的確認題。手機優先 —— 現在註冊一律用手機，信箱是舊帳號才有。 */
export function deletionChallenge(parent: {
  phone: string | null;
  email: string | null;
}): DeletionChallenge {
  const phone = trimmed(parent.phone);
  if (phone) {
    // 不足四碼就整串當答案。取後四碼會在這裡回一個空字串，而空字串等於
    // 「什麼都不打就通過」—— 正是這道題要擋的事。
    const short = phone.length < 4;
    return {
      kind: 'phone',
      expected: short ? phone : phone.slice(-4),
      prompt: '请输入这位家长注册手机的末四码',
      // 整串太短時前面沒有東西可以露，露了就等於給答案。
      identity: short ? null : `${phone.slice(0, -4)}****`,
    };
  }

  const email = trimmed(parent.email);
  if (email) {
    return {
      kind: 'email',
      expected: email,
      prompt: '这个帐号没有手机，请输入它的信箱',
      identity: maskEmail(email),
    };
  }

  return {
    kind: 'word',
    expected: '删除',
    prompt: '这个帐号没有手机也没有信箱，请输入「删除」二字',
    identity: null,
  };
}

/** `abc@x.com` → `a***@x.com`。認得出是哪一個帳號，但打不出完整答案。 */
function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

/** 使用者打的字對不對。前後空白一律不算數 —— 複製貼上常常多一個空格。 */
export function matchesChallenge(challenge: DeletionChallenge, input: string): boolean {
  const typed = input.trim();
  if (!typed) return false;
  // 信箱不分大小寫，郵件位址本來就不分；手機與「删除」要一模一樣。
  return challenge.kind === 'email'
    ? typed.toLowerCase() === challenge.expected.toLowerCase()
    : typed === challenge.expected;
}

/**
 * 這筆預約還在進行中嗎。
 *
 * 刪掉家長就刪掉他的預約，而客服可能正排著時間要打給他 —— 確認框必須把這幾筆
 * 標出來，否則那通電話會變成打給一個系統裡已經不存在的人。
 *
 * 認不得的狀態一律當作「不是進行中」：這串字來自資料庫，遷移之前的舊列讀出來
 * 可能是任何東西，而憑空多一句警告會讓真的該注意的那幾筆被淹掉。
 */
const IN_PROGRESS_BOOKING_STATUSES = ['new', 'contacted', 'scheduled'];

export function isBookingInProgress(status: string): boolean {
  return IN_PROGRESS_BOOKING_STATUSES.includes(status);
}
