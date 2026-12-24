/**
 * 公司條件的唯一產生處。
 *
 * 專案 B 以**一個資料庫**服務多家合作公司，代價是漏一個 `WHERE` 就跨公司外洩。
 * 這與 2026-07-31 修掉的付費閘門授權繞過是完全相同的失敗形狀 —— 檢查的東西
 * 與實際回應的東西不是同一個 —— 只是炸開的範圍從一筆 ¥19.9 變成別家公司的
 * 孩子的健康資料。
 *
 * 因此公司條件**不由各個查詢自行拼裝**，而是由這裡從檢視者的身分產生：
 *
 *   身分（來自工作階段） → resolveCompanyCondition() → CompanyCondition
 *                                                       ↓
 *                              companyWhereSql() / matchesCompanyCondition()
 *
 * 三個型別上的刻意選擇，每一個都擋掉一種寫得出來的錯：
 *
 * 1. `CompanyCondition` **沒有「全部公司」這個值**。「全部單位」（ADR-0025）是另一個型別 `ListScope`，
 *    只有列名單的那幾支吃得下；寫入、匯出、彙總吃的仍是 `CompanyCondition`，傳錯編譯不過。
 * 2. `resolveCompanyCondition` 回傳的是 `ok: true | false` 的判別聯集，不是
 *    `CompanyCondition | null`。忘了處理 `false` 會是型別錯誤，而不是一個
 *    悄悄變成 undefined 的條件。
 * 3. `companyWhereSql` **永遠**回傳非空的 SQL 片段。沒有任何輸入能讓它產出空字串。
 */

import { matchesServiceCondition, serviceWhereSql } from '../serviceRelations/scope';
import type { ServiceRelation } from '../serviceRelations/rules';

/** 後台成員的兩種角色。合作公司無法自行增刪帳號，由森心康代為處理。 */
export type AdminRole = 'global_admin' | 'company_member' | 'referrer';

/**
 * 全域管理員當下選定的視野。
 *
 * `unassigned` 是一個**明確的選擇**，不是「沒選」：沒帶識別碼進站的家長要有人
 * 看得到，否則他們等於憑空消失。
 */
export type CompanySelection =
  | { kind: 'company'; companyId: number }
  | { kind: 'unassigned' }
  /** 一次看全部單位的名單（ADR-0025）。只有列名單的端點認得；其他端點當作還沒選定。 */
  | { kind: 'all' };

/**
 * 檢視者的身分。**只能來自工作階段**，不可由請求參數拼出來 ——
 * 若 `companyId` 讀自 query string，整套隔離就只是一個換數字的遊戲。
 */
export type AdminIdentity =
  | {
      role: 'company_member';
      adminUserId: number;
      email: string;
      companyId: number;
      /**
       * 個人治療師單位的那個帳號（#117，ADR-0020）：單位管理者，同時是這個單位唯一的推薦人（`referrers.admin_user_id`
       * 指著這個帳號、而且啟用中）。看家長照樣是全單位（公司條件不變）；多的只是推薦人自己的兌換碼與代填。
       */
      referrerId?: number;
    }
  | {
      role: 'global_admin';
      adminUserId: number;
      email: string;
      /** `null` = 尚未選定任何公司，此時取不到任何個別家長資料。 */
      selection: CompanySelection | null;
    }
  | {
      /**
       * 推薦人（渠道商、治療師；客戶 10/22，#93）：只看得到**綁在自己名下**的家長（`referrer_bindings`），
       * 不看公司。帳號由全域管理員開。
       */
      role: 'referrer';
      adminUserId: number;
      email: string;
      referrerId: number;
    };

/**
 * 資料查詢的公司條件。
 *
 * 刻意只有兩個值，沒有第三個代表「不過濾」的值。
 */
export type CompanyCondition =
  | { kind: 'company'; companyId: number; byService?: true }
  | { kind: 'unassigned'; byService?: true }
  /** 推薦人（#93）：綁在他名下的家長。不是「不過濾」——一樣是一個收窄的條件。 */
  | { kind: 'referrer'; referrerId: number; byService?: true };
// `byService`（#119，ADR-0020）：服務關係開關開著時由 `withServiceBasis`（src/serviceRelations/scope.ts）加上，
// SQL 與記憶體版也在那一檔。

/**
 * 列名單用的範圍（ADR-0025）：公司條件，或全域管理員的「全部單位」。只有讀名單的查詢吃得下，
 * `test/adminScope.structure.test.ts` 點名是哪幾支；手機由路由層遮碼。
 */
export type ListScope = CompanyCondition | { kind: 'all'; byService?: true };

export type ScopeDenialReason = 'NO_COMPANY_SELECTED';

export type ScopeResult =
  | { ok: true; condition: CompanyCondition }
  | { ok: false; reason: ScopeDenialReason };

/**
 * 管理中心的形狀 —— 這個產品**有沒有**合作公司這回事。
 *
 * 專案 B 交付給多家合作公司，視野由選擇決定；專案 A 是森心康自己的產品，
 * 一家合作公司都沒有，它的家長全部沒有歸屬。
 *
 * 型別住在這裡而不是產品設定檔，是因為伺服器端也要用它，而產品設定檔讀的是
 * `import.meta.env`（只在瀏覽器建置裡存在）。值的來源仍然只有一處：
 * 瀏覽器端是 `PRODUCT.adminCenter`，伺服器端是 `server.ts` 依 `APP_MODE` 給的
 * 同一組事實 —— 與 `BRAND_NAME`、`tier2Only` 的作法相同。
 */
export interface AdminCenterShape {
  /**
   * 這個產品模式是不是多合作公司。
   *
   * `false` 時全域管理員的視野**固定在未歸屬**，沒有「請先選定公司」這個狀態。
   */
  multiCompany: boolean;
  /**
   * 這是不是專案 A（森心康自己的產品：活動庫的示範片、首頁素材那幾個分頁、「筛查渠道」的森心康寫法）。
   * 2026-10-23 起 A 也可以有合作公司（`A_COMPANIES`，客戶 10/22，#89），「有沒有合作公司」與「是不是 A」
   * 不再是同一件事。沒給＝照舊由 `multiCompany` 推（單一機構就是 A）。
   */
  projectA?: boolean;
  /**
   * 成人 ADHD（`VITE_APP_MODE=adhd`，2026-11-24）：多合作公司照 B，但分頁只有受評者列表、本機構設定、
   * 合作公司、後台帳號（`visibleTabs`）。建置期的值（`PRODUCT.adminCenter`），不從伺服器讀。
   */
  adhd?: boolean;
  /** 服務關係開關（`SERVICE_RELATIONS`，#118／#119）開著：條件加上 `byService`（`withServiceBasis`）。沒給＝關。 */
  serviceRelations?: boolean;
  /**
   * 篩查系統（專案 B）開了素材與廣告（`B_HOME_MEDIA`，ADR-0024）：全域管理員多「首页素材」分頁。
   * 伺服器給的（`/api/admin/me`）；沒給＝關。專案 A 不看這一欄（A 的那個分頁一直在）。
   */
  siteMedia?: boolean;
  /**
   * 「训练情况」（使用者 2026-12-22）：只有專案 A、`TRAINING_PLAN` 開著。伺服器給的（`/api/admin/me`，看路由註冊了沒，
   * `createAdminRouter` 的 `trainingStatus`）；沒給＝關：分頁、家長列表那一欄、詳情那一區都不出現。
   */
  trainingStatus?: boolean;
}

/** 是不是專案 A（見 `AdminCenterShape.projectA`）。 */
export function isProjectA(shape: AdminCenterShape): boolean {
  return shape.projectA ?? !shape.multiCompany;
}

/**
 * 從身分產生公司條件。**後台的每一次家長資料查詢都必須經過這裡。**
 *
 * 多合作公司時，全域管理員未選定公司回 `ok: false` 而不是「看得到全部」：若
 * 「看得到所有公司」是預設狀態，誤看永遠不會被發現。看別家的資料必須是一個
 * 明確的動作。
 *
 * 單一機構（專案 A）時，全域管理員的條件**固定**為未歸屬 —— 那不是一個放寬，
 * 是同一句話的另一種說法：專案 A 的家長全部未歸屬，所以「未歸屬」就是「全部」，
 * 而這一點可以被證明（公司管理路由根本沒掛載，建不出任何一家公司）。
 *
 * `shape` 沒有預設值是刻意的：多一個呼叫端就多一次「忘了傳」的機會，而忘了傳
 * 的那一支路由會安靜地回到多公司的行為 —— 在專案 A 上就是一個空列表。
 */
export function resolveCompanyCondition(
  identity: AdminIdentity,
  shape: AdminCenterShape
): ScopeResult {
  // 公司成員先判斷，兩種模式都一樣：他的視野由帳號決定。專案 A 不該有公司成員
  // （建不出公司就開不出公司成員帳號），但資料庫裡萬一留著一個，把他放大到
  // 「未歸屬」會讓他看到森心康直屬的家長。
  if (identity.role === 'company_member') {
    return { ok: true, condition: { kind: 'company', companyId: identity.companyId } };
  }
  // 推薦人的視野由帳號決定（綁在他名下的家長），兩種模式都一樣。
  if (identity.role === 'referrer') {
    return { ok: true, condition: { kind: 'referrer', referrerId: identity.referrerId } };
  }

  if (!shape.multiCompany) {
    // 連 token 裡殘留的 `selection` 也不採用 —— 見上方「固定」二字。
    return { ok: true, condition: { kind: 'unassigned' } };
  }

  // 「全部」不是一個公司條件（ADR-0025）：這裡一律當作還沒選定，要列名單的端點走 `isAllUnits`。
  if (identity.selection === null || identity.selection.kind === 'all') {
    return { ok: false, reason: 'NO_COMPANY_SELECTED' };
  }

  return { ok: true, condition: identity.selection };
}

/** 現在的視野是不是「全部單位」（ADR-0025）。只有多合作公司的全域管理員有這個視野。 */
export function isAllUnits(identity: AdminIdentity, shape: AdminCenterShape): boolean {
  return shape.multiCompany && identity.role === 'global_admin' && identity.selection?.kind === 'all';
}

/** `ListScope` 的 SQL。「全部」寫成恆真，其他照公司條件。**只給列名單的查詢用。** */
export function listWhereSql(scope: ListScope): { sql: string; params: Array<string | number> } {
  return scope.kind === 'all' ? { sql: '1 = 1', params: [] } : companyWhereSql(scope);
}

/**
 * 把條件翻成 SQL 片段。
 *
 * 回傳的 `sql` **永遠非空**，呼叫端直接 `WHERE ${sql}` 即可，不需要（也不該）
 * 判斷「有沒有條件」—— 那個判斷正是漏掉條件的入口。
 */
export function companyWhereSql(
  condition: CompanyCondition,
  column = 'u.company_id'
): { sql: string; params: Array<string | number> } {
  const byService = serviceWhereSql(condition, column);
  if (byService) return byService;
  switch (condition.kind) {
    case 'company':
      return { sql: `${column} = ?`, params: [condition.companyId] };
    case 'unassigned':
      // 未歸屬用 `IS NULL` 而非 `= NULL`。後者在 SQL 裡永遠不成立，
      // 會安靜地回傳零筆，看起來像「這家公司沒有家長」。
      return { sql: `${column} IS NULL`, params: [] };
    case 'referrer':
      // 推薦人看的是**家長**（綁定掛在家長身上）。只有以 `users u` 為主的查詢接得上；
      // 別的表（例如專家名單 `s.company_id`）一律一筆都不給 —— 推薦人沒有那些東西。
      if (column !== 'u.company_id') return { sql: '1 = 0', params: [] };
      return {
        sql: 'EXISTS (SELECT 1 FROM referrer_bindings rb WHERE rb.user_id = u.id AND rb.referrer_id = ?)',
        params: [condition.referrerId],
      };
  }
}

/**
 * 同一個條件的記憶體版本。
 *
 * 存在的理由不是方便，是**兩條路必須由同一個 `CompanyCondition` 決定**：
 * 測試裡的資料層替身用這個函式過濾，正式查詢用 `companyWhereSql`，
 * 兩者共用上游的 `resolveCompanyCondition`。
 */
export function matchesCompanyCondition(
  condition: CompanyCondition,
  row: { companyId: number | null; referrerId?: number | null; service?: ServiceRelation | null }
): boolean {
  if (condition.byService) return matchesServiceCondition(condition, row.service ?? null);
  switch (condition.kind) {
    case 'company':
      return row.companyId === condition.companyId;
    case 'unassigned':
      return row.companyId === null;
    case 'referrer':
      return row.referrerId === condition.referrerId;
  }
}

/** `listWhereSql` 的記憶體版（測試的資料層替身用）。 */
export function matchesListScope(scope: ListScope, row: Parameters<typeof matchesCompanyCondition>[1]): boolean {
  return scope.kind === 'all' || matchesCompanyCondition(scope, row);
}

/** 給日誌與畫面用的簡短說法。不參與任何授權判斷。 */
export function describeCondition(condition: CompanyCondition): string {
  return condition.kind === 'company'
    ? `company#${condition.companyId}`
    : condition.kind === 'referrer'
      ? `referrer#${condition.referrerId}`
      : 'unassigned';
}
