/**
 * 管理中心的所有路由。
 *
 * ⚠️ **這個檔案不得匯入 `src/db/mysql`。** `test/adminScope.structure.test.ts`
 * 會擋住。取資料只有一條路：`./adminStore`，而那裡的每一句家長查詢都帶公司條件。
 * 少了這條規則，一支路由自己下一句 `SELECT * FROM users` 就能繞過整套隔離，
 * 而純函式測試會照樣全綠。
 *
 * 每一支讀寫家長資料的路由都經過 `withScope`，公司條件由**工作階段**產生，
 * 不由請求參數產生 —— 後者只是一個換數字的遊戲。
 */
import express from 'express';
import bcrypt from 'bcryptjs';
import * as store from './adminStore';
import {
  isAllUnits,
  resolveCompanyCondition,
  type AdminCenterShape,
  type AdminIdentity,
  type CompanyCondition,
  type CompanySelection,
  type ListScope,
} from './companyScope';
import { buildIdentity, signAdminToken, verifyAdminToken } from './adminAuth';
import {
  ACTIVITY_ID_PATTERN,
  planActivityImport,
  readActivityPatch,
  type ActivityImportReport,
} from '../utils/activityAdmin';
import { SLUG_PATTERN } from '../utils/companySlug';
import { isAllowedAssetUrl, assetUrlError } from '../utils/assetUrl';
import { generateHandoffCode, maskPhone } from '../handoff/core';
import { entryCodeOf, entryPathOf, type ProxySmsInfo, type ProxySmsStatus } from '../serviceRelations/proxySms';
import { INVITE_BATCH_MAX, inviteStatus, type InviteStatus } from '../handoff/invite';
import { referrerMayCall } from './referrerAccess';
import { canReassign, type ProxyParty, type ReassignActor, type ServiceRelation } from '../serviceRelations/rules';
import { withServiceBasis } from '../serviceRelations/scope';
import { isUnitKind, isValidReferrerCode, unitsEnabled } from './units';
import { formatCode, generateCode, MAX_BATCH } from '../redeem/codes';
import {
  DEFAULT_COUPON_DISCOUNT,
  MAX_COUPON_AMOUNT_FEN,
  MAX_COUPON_BATCH,
  MAX_COUPON_NOTE,
  readCouponDiscount,
  readCouponExpiry,
  type CouponDiscount,
} from '../t2/coupon';
import { redeemLedgerFileName, redeemLedgerWorkbook } from './redeemXlsx';
import { splitLedgerFileName, splitLedgerWorkbook } from './splitXlsx';
import { ledgerByParty, ledgerRows, ledgerTotals, SPLIT_ORDERS_MAX, SPLIT_TOO_MANY } from '../revenueSplit/ledger';
import { DEFAULT_COMPANY_BP, DEFAULT_PLATFORM_BP, bpFromPercent } from '../revenueSplit/split';
import type { PlanPrices } from '../t2/trainingPlanPrices';
import { ratesFromRecords, redeemCommission, type RedeemCommission } from '../revenueSplit/redeemCommission';
import { registerProfitSharingRoutes, type ProfitSharingAdminDeps } from '../profitSharing/adminRoutes';
import { isPassMonths } from '../t2/trainingPass';
import { proxyFindings, readProxyInput } from '../t2/proxySnapshot';
import { calculateAgeMonth } from '../utils/dateUtils';
import { calendarDateOf } from '../t2/weeks';
import { looksLike, MAX_POSTER_BYTES, mediaUrlOf, readSeconds, saveActivityMedia, saveUpload, stepImageStem, type MediaKind, type UploadSpec } from './activityMedia';
import { loadLegalDocs, saveLegalDoc } from '../db/legalDocs';
import { readLegalMarkdown } from '../legal/markdown';
import { isLegalDocKey } from '../legal/shape';
import { HOME_MEDIA_SLOTS_A, IMAGE_ONLY_SLOTS, isHomeMediaSlot, isSafeMediaLink, MAX_HOME_IMAGE_BYTES, MAX_HOME_VIDEO_BYTES, type HomeMediaKind, type HomeMediaSlot } from '../homeMedia/shape';
import path from 'path';
import { removeHomeMediaFiles } from '../homeMedia/files';
import crypto from 'crypto';
import { listWecomQrs, removeWecomQr, saveWecomQr, type WecomQrKey } from '../wecomQr/store';
import { buildSummaryTable, channelOf, readSummaryOptions, readSummaryPage, summaryPageOf, type SummarySource } from './parentSummary';
import { developmentIndex } from '../developmentIndex/developmentIndex';
import type { DevelopmentIndexOf } from './parentSummary';
import { summaryFileName, summaryWorkbook } from './summaryXlsx';
import {
  buildTrainingDetail,
  buildTrainingOverview,
  readTrainingOptions,
  trainingBadgeOf,
  trainingPageOf,
  trainingRowOf,
} from './trainingStatus';
import { trainingFileName, trainingWorkbook } from './trainingXlsx';
import { registerAdhdAdminRoutes } from '../adhd/adminRoutes';
import { buildOverview } from './overview';
import { SEARCH_MAX, SEARCH_PARENTS_MAX, matchUnits, readSearchQuery } from './search';

const BCRYPT_ROUNDS = 10;

// 進站識別碼的格式規則收在 `src/utils/companySlug.ts`，與前端共用同一份。

type AuthedRequest = express.Request & { admin?: AdminIdentity };

function bearer(req: express.Request): string | null {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

function identityView(identity: AdminIdentity) {
  if (identity.role === 'company_member') {
    const base = { role: identity.role, email: identity.email, companyId: identity.companyId, selection: null };
    // 個人治療師單位的帳號（#117）同時是推薦人：畫面據此多畫「我的兑换码」「代填」。一般單位管理者不帶這一欄。
    return identity.referrerId === undefined ? base : { ...base, referrer: true as const };
  }
  // 推薦人（#93）：沒有公司、沒有選擇；畫面只畫他那幾個分頁。
  if (identity.role === 'referrer') return { role: identity.role, email: identity.email, companyId: null, selection: null };
  return { role: identity.role, email: identity.email, companyId: null, selection: identity.selection };
}

/** 改派的人：取自工作階段。公司成員就是單位管理者（ADR-0020 第 5 點）。 */
function reassignActorOf(identity: AdminIdentity): ReassignActor {
  if (identity.role === 'global_admin') return { role: 'global_admin' };
  if (identity.role === 'company_member') return { role: 'unit_manager', companyId: identity.companyId };
  return { role: 'referrer', referrerId: identity.referrerId, companyId: null };
}

/** `{to: {companyId, referrerId | null} | null}`；形狀不對回 undefined。 */
function readRelationTarget(body: unknown): ServiceRelation | null | undefined {
  if (!body || typeof body !== 'object' || !('to' in body)) return undefined;
  const to = (body as { to: unknown }).to;
  if (to === null) return null;
  if (!to || typeof to !== 'object') return undefined;
  const { companyId, referrerId } = to as { companyId?: unknown; referrerId?: unknown };
  if (!Number.isInteger(companyId) || (companyId as number) <= 0) return undefined;
  if (referrerId !== null && (!Number.isInteger(referrerId) || (referrerId as number) <= 0)) return undefined;
  return { companyId: companyId as number, referrerId: referrerId as number | null };
}

/** 開後台帳號（推薦人、個人治療師）共用的三個欄位檢查：信箱、密碼（≥8）、11 位手機號。 */
function readAccountFields(
  body: Record<string, unknown>,
  emailHint = ''
): { email: string; password: string; phone: string } | { error: string } {
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) return { error: `请填写有效的信箱${emailHint}。` };
  if (password.length < 8) return { error: '密码至少 8 个字元。' };
  if (!/^1\d{10}$/.test(phone)) return { error: '请填写 11 位手机号。' };
  return { email, password, phone };
}

function issueToken(identity: AdminIdentity): string {
  if (identity.role === 'referrer') {
    // 推薦人是誰由資料庫決定（每次請求都回查 `referrers`），token 裡不帶推薦人編號。
    return signAdminToken({ aid: identity.adminUserId, email: identity.email, role: 'referrer', companyId: null, sel: null });
  }
  return signAdminToken(
    identity.role === 'company_member'
      ? {
          aid: identity.adminUserId,
          email: identity.email,
          role: 'company_member',
          companyId: identity.companyId,
          sel: null,
        }
      : {
          aid: identity.adminUserId,
          email: identity.email,
          role: 'global_admin',
          companyId: null,
          sel: identity.selection,
        }
  );
}

/**
 * 後台碰不到、但必須跟著後台一起變的東西。
 *
 * `server.ts` 在記憶體裡留著一份家長資料的熱備份（`offlineUserData`），而
 * `adminStore` 只碰得到資料庫。刪掉一位家長之後那份備份必須跟著消失，否則孩子的
 * 健康資料會留在跑著的進程裡，直到下一次重啟 —— 而 ADR-0006 與家長端條款承諾的
 * 是「全部關聯資料」都刪掉。
 *
 * 做成回呼而不是讓 routes 去 import server：那會是一個循環相依（server 匯入 routes）。
 */
export interface AdminRouterHooks {
  /** 一位家長被刪除之後呼叫。丟例外不會讓那次刪除失敗 —— 資料庫那邊已經提交了。 */
  onParentDeleted?: (parentId: number) => void;
  /**
   * B→A 交接的邀請簡訊（ADR-0009）。只有專案 B、而且交接開啟（`HANDOFF_SECRET`）時才有；
   * 沒有就是關閉（發送那一支回 404）。簡訊通道與交接連結在 `server.ts` 組好傳進來。
   */
  handoffInvite?: {
    consentVersion: string;
    /** 邀請範本設好沒（範本還在審核時，按鈕不該按得下去）。 */
    channel: () => { ready: boolean; missing: string[] };
    /** 送一則邀請；**永不丟例外**（`src/sms.ts` 的 `sendHandoffInvite`）。 */
    send: (phone: string, code: string) => Promise<{ ok: boolean; detail: string }>;
  };
  /**
   * 示範片與封面要寫進的目錄（`server.ts` 的 `MEDIA_DIR`，已掛在 `/media`）。只有專案 A 傳；
   * 沒有就是關閉 —— 上傳那兩支不註冊（B 沒有活動與片子）。
   */
  activityMediaDir?: string;
  /**
   * 首頁素材（開屏與輪播，客戶 10/22，#87）要寫進的目錄（同一個 `MEDIA_DIR`，檔案在 `home/` 底下）。
   * 只有專案 A、開關 `HOME_MEDIA` 開著才傳；沒有就是關閉 —— 那幾支不註冊（404）。
   */
  homeMediaDir?: string;
  /**
   * 這個產品開哪幾個槽位（`src/homeMedia/shape.ts`）：A 是原本四個＋登入頁的圖，篩查系統（`B_HOME_MEDIA`）是
   * T1 卡、登入頁的圖、廣告（ADR-0024）。沒給＝A 的那一組。不在裡面的槽位傳不進來、列表也不回。
   */
  homeMediaSlots?: ReadonlyArray<HomeMediaSlot>;
  /**
   * 企業微信客服二維碼（使用者 2026-11-10，`src/wecomQr/store.ts`）要寫進的目錄（同一個 `MEDIA_DIR`，檔案在 `wecom/`）。
   * 只有專案 A 傳（`/media` 只在 A 掛）；沒有就那幾支不註冊（404），後台「合作公司」分頁就不畫那一塊。
   */
  wecomQrDir?: string;
  /**
   * 代填之後寄給家長的登入簡訊（使用者 2026-11-24，`src/serviceRelations/proxySms.ts`）：只有專案 A、`PROXY_SMS` 開著才傳；
   * 沒有就不寄、回應不帶 `sms`、重發那一支不註冊。`send` **永不丟例外**。
   */
  proxySms?: {
    ready: () => boolean;
    reserve: (userId: number, adminUserId: number) => Promise<number | null>;
    send: (phone: string, entryCode: string) => Promise<{ ok: boolean; detail: string }>;
    finish: (id: number, ok: boolean, detail: string) => Promise<void>;
  };
  /** 兌換碼（#110）：只有專案 A、`TRAINING_PLAN` 開著才傳 `true`；沒有就那幾支不註冊。 */
  redeemCodes?: boolean;
  /** 後台可編輯的條款（11/03 第 14 頁）：只有專案 A、`LEGAL_DOCS` 開著才傳 `true`；沒有就那兩支不註冊（404）。 */
  legalDocs?: boolean;
  /** T2 優惠券（客戶 11/03，`T2_COUPON`）：只在專案 A、開關開著才註冊那幾支。 */
  coupons?: boolean;
  /**
   * 清分（客戶 11/03，`REVENUE_SPLIT`，ADR-0016）：只在專案 A、開關開著才傳；`feeBp` 是伺服器的微信手續費設定。
   * `serviceRelations`（#122）：清分改看服務關係——單位層多一個篩查渠道比例可設、兌換碼對帳多列兩方金額
   * （`planPrices` 是訓練計劃的價錢，當兌換碼的面額）。沒傳＝關，與 #122 之前一樣。
   */
  /** `alipayFeeBp` 有給＝接了支付寶（`payments.channel` 已經建好）：對帳多讀付款方式。 */
  revenueSplit?: { feeBp: number; alipayFeeBp?: number; serviceRelations?: boolean; planPrices?: PlanPrices | null };
  /** 微信分账（`PROFIT_SHARING`，ADR-0017）：只在專案 A、開關開著才傳；資料層與微信 API 由伺服器注入。 */
  profitSharing?: Omit<ProfitSharingAdminDeps, 'partyExists'>;
  /**
   * 家長詳情帶不帶最新的 T2 報告快照（#67）。只有專案 A 傳 `true`；B 沒有 T2，
   * 詳情裡就沒有 `t2Report` 這一欄，資料層也一次都不問。
   */
  t2Reports?: boolean;
  /**
   * 匯總表的發育指數用哪一支算（開關 `DEV_INDEX_BASIS`，`src/developmentIndex/basis.ts`）。
   * 沒傳就是同齡估算（#68 的預設）。
   */
  developmentIndexOf?: DevelopmentIndexOf;
  /**
   * 「训练情况」（使用者 2026-12-22，docs/specs/admin-training-status.md）：只有專案 A、`TRAINING_PLAN` 開著才傳；
   * 沒有就那三支不註冊、`/me` 的 shape 不帶 `trainingStatus`、家長列表不多那一欄。
   * `freeAccess`（`PAYWALL_FREE`）：免費期間登入的家長都能練，沒有使用權不算已到期。
   */
  trainingStatus?: { freeAccess: boolean };
  /** 成人 ADHD（`APP_MODE=adhd`）：受評者評估的列表、單筆、導出（`src/adhd/adminRoutes.ts`）。其他模式不傳＝不註冊。 */
  adhd?: boolean;
}

export interface HandoffInviteReport {
  sent: number[];
  skipped: Array<{ userId: number; reason: Exclude<InviteStatus, 'eligible'> | 'not_found' }>;
  failed: Array<{ userId: number; detail: string }>;
}

/**
 * @param shape 這個部署有沒有合作公司這回事。**沒有預設值**：忘了傳就是型別
 *   錯誤，而不是安靜地退回多公司行為 —— 那在專案 A 上的樣子是一個空列表。
 */
export function createAdminRouter(shape: AdminCenterShape, hooks: AdminRouterHooks = {}): express.Router {
  const indexOf: DevelopmentIndexOf = hooks.developmentIndexOf ?? developmentIndex;
  const router = express.Router();

  /**
   * 只有多合作公司才存在的路由（issue #19）。
   *
   * 專案 A 把它們註冊在一個**永遠不會被掛載**的 Router 上，於是那些路徑真的
   * 不存在，請求落到 `/api` 的 404 兜底 —— 與 `server.ts` 對 tier-2/3 端點的
   * 手法相同（見那裡的 `tier2Only`）。
   *
   * 這比「註冊處理函式再從裡面回 403」強兩件事：沒有處理函式就沒有東西可繞過；
   * 而 403 等於承認「這條路徑存在，只是你不能用」，404 什麼都沒承認。對
   * 「專案 A 上根本建不出合作公司」這句話來說，前者是可以被證明的，後者不是。
   */
  const multiCompanyOnly = shape.multiCompany ? router : express.Router();
  /**
   * 合作單位（#117，ADR-0020）：A 開了合作公司（`A_COMPANIES`）時，公司改叫合作單位、分機構與個人治療師，
   * 新建的推薦人一定要屬於某個單位、有代號。B 一個字都不變；A 沒開合作公司時也照舊（沒有單位可選）。
   */
  const unitsOn = unitsEnabled(shape);
  /** 單位停用（使用者 2026-11-23）：單位管理者與旗下推薦人登不進來、既有工作階段下一個請求就失效。B 不看。 */
  const unitStopped = (account: { companyActive?: boolean }) => unitsOn && account.companyActive === false;

  // ── 資料庫閘門 ──
  // 後台刻意沒有記憶體模式。家長端的記憶體降級是為了讓展示站跑得起來；
  // 一個「用假資料也能登入」的管理後台則毫無意義，而且會讓「有沒有資料」與
  // 「有沒有權限」兩件事在畫面上長得一模一樣。
  router.use((req, res, next) => {
    if (!store.isAvailable()) {
      res.status(503).json({
        error: '管理中心需要数据库。当前部署未配置 MYSQL_*，后台不可用。',
        code: 'ADMIN_UNAVAILABLE',
      });
      return;
    }
    // 沒有 SESSION_SECRET 就簽不出工作階段（見 adminAuth.ts）。在這裡明說，
    // 而不是讓 signAdminToken 在登入路由裡拋出一個「登入失败，请稍后再试」——
    // 那句話會讓維運人員一直去查密碼，而問題根本不在密碼。
    if (!process.env.SESSION_SECRET) {
      res.status(503).json({
        error: '管理中心需要 SESSION_SECRET。当前部署未配置，后台不可用。',
        code: 'ADMIN_UNAVAILABLE',
      });
      return;
    }
    next();
  });

  // ── 登入 ──
  router.post('/login', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: '请填写帐号与密码。' });
        return;
      }

      const account = await store.findAdminUserByEmail(email);
      // 帳號不存在、密碼錯誤、帳號已停用，回的是同一句話。
      // 分開講等於免費送出一份「這個信箱是不是後台帳號」的查詢服務。
      const ok = account ? await bcrypt.compare(password, account.passwordHash) : false;
      // 所屬單位停用了（使用者 2026-11-23，只在專案 A 開了合作單位時）：同一句話，不另外說是單位停了。
      if (!account || !ok || !account.active || unitStopped(account)) {
        res.status(401).json({ error: '帐号或密码错误，或该帐号已停用。' });
        return;
      }

      const identity = buildIdentity(
        { typ: 'admin', aid: account.id, email: account.email, role: account.role, companyId: account.companyId, sel: null, exp: 0 },
        account
      );
      if (!identity) {
        res.status(401).json({ error: '帐号设定不完整，请联系系统管理员。' });
        return;
      }

      res.json({ token: issueToken(identity), identity: identityView(identity) });
    } catch (err: any) {
      console.error('[Admin] Login failed:', err.message);
      res.status(500).json({ error: '登入失败，请稍后再试。' });
    }
  });

  // ── 以下全部需要有效且仍啟用的後台帳號 ──
  router.use(async (req: AuthedRequest, res, next) => {
    try {
      const payload = verifyAdminToken(bearer(req));
      if (!payload) {
        res.status(401).json({ error: '请先登入管理中心。', code: 'ADMIN_UNAUTHENTICATED' });
        return;
      }
      // 角色與啟用狀態一律以資料庫為準。停用一個帳號要立刻生效，
      // 不是等 token 過期 —— 「對方有人離職」是這個功能存在的理由。
      const account = await store.findAdminUserById(payload.aid);
      const identity = account && !unitStopped(account) ? buildIdentity(payload, account) : null;
      if (!identity) {
        res.status(401).json({ error: '登入状态已失效，请重新登入。', code: 'ADMIN_UNAUTHENTICATED' });
        return;
      }
      req.admin = identity;
      // 推薦人（#93）只打得到白名單上的那幾支（`src/admin/referrerAccess.ts`）。
      if (identity.role === 'referrer' && !referrerMayCall(req.method, req.path)) {
        res.status(403).json({ error: '推荐人帐号没有这个功能。', code: 'FORBIDDEN' });
        return;
      }
      next();
    } catch (err: any) {
      console.error('[Admin] Session check failed:', err.message);
      res.status(500).json({ error: '登入状态检查失败。' });
    }
  });

  router.get('/me', async (req: AuthedRequest, res) => {
    const identity = req.admin!;
    // 全域管理員需要公司清單才切換得了；公司成員不該知道還有別家公司存在。
    const companies = identity.role === 'global_admin' ? await store.listCompanies() : [];
    // `shape`（#89）：A 的合作公司由伺服器開關 `A_COMPANIES` 決定，後台畫面要在執行期知道（建置期的
    // `PRODUCT.adminCenter` 只知道是 A 還是 B）。
    res.json({ identity: identityView(identity), companies, shape: hooks.trainingStatus ? { ...shape, trainingStatus: true } : shape });
  });

  /**
   * 全域管理員切換視野。**每一次都留下紀錄。**
   *
   * 公司成員呼叫得到但改不了任何事 —— 他的視野由帳號決定，不由請求決定。
   *
   * 專案 A 沒有這條路徑：那裡只有一個視野（未歸屬），切換是一個沒有內容的
   * 動作，而它每被呼叫一次就在切換紀錄裡留下一筆沒有意義的資料。
   */
  multiCompanyOnly.post('/select-company', async (req: AuthedRequest, res) => {
    const identity = req.admin!;
    if (identity.role !== 'global_admin') {
      res.status(403).json({ error: '只有全域管理员能切换公司。', code: 'FORBIDDEN' });
      return;
    }

    const raw = req.body?.selection;
    let selection: CompanySelection | null = null;
    // 「全部」（ADR-0025）：成人篩查的受評者列表沒有做遮碼與查看紀錄，不開放。
    if (raw === 'unassigned' || (raw === 'all' && !hooks.adhd)) {
      selection = { kind: raw };
    } else if (raw && typeof raw === 'object' && Number.isInteger(raw.companyId)) {
      const company = await store.findCompanyById(Number(raw.companyId));
      if (!company) {
        res.status(404).json({ error: '找不到该合作公司。' });
        return;
      }
      selection = { kind: 'company', companyId: company.id };
    } else if (raw !== null) {
      res.status(400).json({ error: '请指定要切换到的合作公司，或选择「未归属」。' });
      return;
    }

    if (selection) {
      await store.recordCompanySwitch(
        identity.adminUserId,
        selection.kind === 'company' ? selection.companyId : null,
        selection.kind,
        req.ip ?? null
      );
    }

    const next: AdminIdentity = { ...identity, selection };
    res.json({ token: issueToken(next), identity: identityView(next) });
  });

  /**
   * 公司條件的唯一取得處。
   *
   * 取不到條件（全域管理員尚未選定公司）就直接回應並回 `null` —— 呼叫端拿到
   * `null` 時**必須立刻 return**，不可自行決定要不要繼續。
   */
  function withScope(req: AuthedRequest, res: express.Response): CompanyCondition | null {
    // 服務關係開關開著（#119）：條件加上 byService，誰看得到哪位家長改看服務關係。
    const result = withServiceBasis(resolveCompanyCondition(req.admin!, shape), shape);
    if (!result.ok) {
      res.status(409).json({
        error: '请先选定一家合作公司，才能查看资料。',
        code: 'NO_COMPANY_SELECTED',
      });
      return null;
    }
    return result.condition;
  }

  /**
   * 列名單的範圍（ADR-0025）：全域管理員選了「全部單位」就是全部，其他照 `withScope`。**只給列名單的端點用**，
   * 而且「全部」時送出去的手機要遮（`masked`）。哪幾支能用寫死在 `test/adminScope.structure.test.ts`。
   */
  function withListScope(req: AuthedRequest, res: express.Response): ListScope | null {
    if (isAllUnits(req.admin!, shape)) return { kind: 'all', ...(shape.serviceRelations ? { byService: true as const } : {}) };
    return withScope(req, res);
  }

  /** 「全部單位」的名單：手機遮碼，舊帳號的電子郵件不送。 */
  function masked<T extends { phone: string | null }>(scope: ListScope, row: T): T {
    if (scope.kind !== 'all') return row;
    return { ...row, phone: row.phone === null ? null : maskPhone(row.phone), ...('email' in row ? { email: null } : {}) };
  }

  /**
   * 單一位家長（`/parents/:id…`）的範圍與編號。從「全部單位」打開時，先收窄到這位家長自己的單位（ADR-0025），
   * 之後讀、改派、刪除都是平常那個公司條件。編號不對、沒有這個人、不在視野裡：同一個 404。
   */
  async function withParentScope(req: AuthedRequest, res: express.Response): Promise<{ condition: CompanyCondition; id: number } | null> {
    const id = Number(req.params.id);
    const notFound = () => {
      res.status(404).json({ error: '找不到该家长。' });
      return null;
    };
    if (!isAllUnits(req.admin!, shape)) {
      const condition = withScope(req, res);
      if (!condition) return null;
      return Number.isInteger(id) ? { condition, id } : notFound();
    }
    if (!Number.isInteger(id)) return notFound();
    const condition = await store.findParentUnit(id, shape.serviceRelations === true);
    return condition ? { condition, id } : notFound();
  }

  /** 從「全部單位」打開一位：先記一筆，**記不下來就丟例外、不給資料**（ADR-0025）。 */
  async function noteParentView(req: AuthedRequest, at: { condition: CompanyCondition; id: number }, part: 'detail' | 'training') {
    if (!isAllUnits(req.admin!, shape)) return;
    await store.recordParentView({ adminUserId: req.admin!.adminUserId, userId: at.id, condition: at.condition, part, requestIp: req.ip ?? null });
  }

  if (hooks.adhd) registerAdhdAdminRoutes(router, withScope, requireGlobal);

  // ── 家長列表 ──
  router.get('/parents', async (req: AuthedRequest, res) => {
    const condition = withListScope(req, res);
    if (!condition) return;
    try {
      const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest';
      const booked =
        req.query.booked === 'booked' ? 'booked' : req.query.booked === 'not_booked' ? 'not_booked' : 'all';
      // 服務關係（#119）：開著才看「還沒標注」的篩選、才多一欄篩查渠道（與匯總表同一個 channelOf，改派不變）。
      const unassignedOnly = shape.serviceRelations && req.query.assigned === 'unassigned';
      const listed = (await store.listParents(condition, { sort, booked, ...(unassignedOnly ? { unassignedOnly: true } : {}) })).map(p => masked(condition, p));
      const parents = hooks.trainingStatus ? await withTrainingBadges(condition, listed, hooks.trainingStatus.freeAccess) : listed;
      res.json({
        parents: shape.serviceRelations
          ? parents.map(p => ({
              ...p,
              screeningChannel: channelOf(
                {
                  companyName: p.screeningCompanyName ?? null,
                  handoffImports: p.handoffSource ? [{ id: 0, at: p.handoffSource.at, companyName: p.handoffSource.companyName }] : [],
                } as SummarySource,
                shape
              ),
            }))
          : parents,
      });
    } catch (err: any) {
      console.error('[Admin] listParents failed:', err.message);
      res.status(500).json({ error: '读取家长列表失败。' });
    }
  });

  // ── 家長彙總（#69）──
  // 所有後台帳號都看得到（使用者 2026-10-18）：**不加 `requireGlobal`**，範圍一律走 `withScope`，
  // 公司成員只拿得到自家。與家長列表同一組篩選（`sort`、`booked`）。
  router.get('/parent-summary', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      const options = readSummaryOptions(req.query);
      const table = summaryPageOf(
        buildSummaryTable(await store.listSummarySources(condition), shape, options, indexOf),
        readSummaryPage(req.query)
      );
      // 畫面上的彙總一樣是整批電話：看過也記一筆（與導出同一張表、kind 不同）。記不下來不擋畫面 —— 導出那一支才是不給檔。
      await store
        .recordExport({
          adminUserId: req.admin!.adminUserId,
          condition,
          kind: 'parent_summary_view',
          // 記的是這一頁實際送出去的行數（看到幾支電話），頁碼一起進 filters。
          rowCount: table.rows.length,
          filters: JSON.stringify({ ...options, page: table.page }),
          requestIp: req.ip ?? null,
        })
        .catch((err: any) => console.error('[Admin] parent summary view log failed:', err.message));
      res.json(table);
    } catch (err: any) {
      console.error('[Admin] parent summary failed:', err.message);
      res.status(500).json({ error: '读取家长汇总失败。' });
    }
  });

  /**
   * 導出彙總成 `.xlsx`。POST 而不是 GET：每一次導出都要在 `admin_exports` 留一筆（誰、何時、範圍、笔数），
   * 是一個有副作用的動作。**記不下來就不給檔** —— 少一筆紀錄的導出等於沒有人知道資料出去過。
   */
  router.post('/parent-summary/export', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      const options = readSummaryOptions(req.body);
      const table = buildSummaryTable(await store.listSummarySources(condition), shape, options, indexOf);
      const file = await summaryWorkbook(table);
      await store.recordExport({
        adminUserId: req.admin!.adminUserId,
        condition,
        kind: 'parent_summary',
        rowCount: table.rows.length,
        filters: JSON.stringify(options),
        requestIp: req.ip ?? null,
      });
      const name = summaryFileName(new Date());
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="parent-summary-${name.replace(/\D/g, '')}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(file);
    } catch (err: any) {
      console.error('[Admin] parent summary export failed:', err.message);
      res.status(500).json({ error: '导出失败，请稍后再试。' });
    }
  });

  // ── 训练情况（使用者 2026-12-22）──
  // 只讀。範圍一律 `withScope`，三種帳號都看得到（推薦人在白名單上），導出除外。
  const trainingOnly = hooks.trainingStatus ? router : express.Router();
  const freeAccess = hooks.trainingStatus?.freeAccess === true;
  const shanghaiToday = () => calendarDateOf(new Date());

  /**
   * 家長列表每一列多帶訓練狀態：同一次聚合拼上去，不是一位家長查一次。
   * 訓練那幾張表讀不到時列表照給、不帶這一欄（畫面寫「读不到」）——不能因為多一個標籤，整份家長列表打不開。
   */
  async function withTrainingBadges<T extends { id: number }>(condition: ListScope, parents: T[], free: boolean) {
    try {
      const today = shanghaiToday();
      const badges = new Map(
        (await store.listTrainingSources(condition, today)).map(s => [s.userId, trainingBadgeOf(trainingRowOf(s, today, free))] as const)
      );
      return parents.map(p => ({ ...p, training: badges.get(p.id) ?? null }));
    } catch (err: any) {
      console.error('[Admin] training badges failed:', err.message);
      return parents;
    }
  }

  trainingOnly.get('/training-status', async (req: AuthedRequest, res) => {
    const condition = withListScope(req, res);
    if (!condition) return;
    try {
      const today = shanghaiToday();
      const options = readTrainingOptions(req.query);
      const overview = buildTrainingOverview(await store.listTrainingSources(condition, today), today, options, freeAccess);
      const listed = trainingPageOf(overview, readSummaryPage(req.query));
      // 搜尋比的是完整手機，遮碼在最後。
      const page = { ...listed, rows: listed.rows.map(r => masked(condition, r)) };
      // 這一頁也是整批電話，看過記一筆（同家長彙總）；記不下來不擋畫面。推薦人不記：`admin_exports.scope_kind`
      // 沒有推薦人這一種，他看得到的只有自己服務的家長。搜尋的字不記（可能是電話），只記有沒有搜。
      if (condition.kind !== 'referrer') {
        await store
          .recordExport({
            adminUserId: req.admin!.adminUserId,
            condition,
            kind: 'training_status_view',
            rowCount: page.rows.length,
            filters: JSON.stringify({ filter: options.filter, sort: options.sort, searched: options.q !== '', page: page.page }),
            requestIp: req.ip ?? null,
          })
          .catch((err: any) => console.error('[Admin] training status view log failed:', err.message));
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(page);
    } catch (err: any) {
      console.error('[Admin] training status failed:', err.message);
      res.status(500).json({ error: '读取训练情况失败。' });
    }
  });

  /** 照現在的篩選導出（不分頁）。**記不下來就不給檔**，同家長彙總。推薦人不在白名單上（403）。 */
  trainingOnly.post('/training-status/export', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      const today = shanghaiToday();
      const options = readTrainingOptions(req.body);
      const overview = buildTrainingOverview(await store.listTrainingSources(condition, today), today, options, freeAccess);
      const file = await trainingWorkbook(overview, shape.serviceRelations === true);
      await store.recordExport({
        adminUserId: req.admin!.adminUserId,
        condition,
        kind: 'training_status',
        rowCount: overview.rows.length,
        filters: JSON.stringify({ filter: options.filter, sort: options.sort, searched: options.q !== '' }),
        requestIp: req.ip ?? null,
      });
      const name = trainingFileName(today);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="training-status-${today.replace(/-/g, '')}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(file);
    } catch (err: any) {
      console.error('[Admin] training status export failed:', err.message);
      res.status(500).json({ error: '导出失败，请稍后再试。' });
    }
  });

  trainingOnly.get('/parents/:id/training', async (req: AuthedRequest, res) => {
    try {
      const at = await withParentScope(req, res);
      if (!at) return;
      const today = shanghaiToday();
      const source = await store.getTrainingDetailSource(at.condition, at.id, today);
      if (!source) {
        res.status(404).json({ error: '找不到该家长。' });
        return;
      }
      await noteParentView(req, at, 'training');
      res.json({ training: buildTrainingDetail(source, today, freeAccess) });
    } catch (err: any) {
      console.error('[Admin] parent training failed:', err.message);
      res.status(500).json({ error: '读取训练情况失败。' });
    }
  });

  // ── 总览與全站搜尋（新版後台第二批，2026-12-25）──
  // 成人篩查的後台是另一份列表，不註冊。
  const familyOnly = hooks.adhd ? express.Router() : router;

  /** 今天要處理的事（`overview.ts`）。只有姓名與一句現況，沒有手機。 */
  familyOnly.get('/overview', async (req: AuthedRequest, res) => {
    const condition = withListScope(req, res);
    if (!condition) return;
    try {
      const today = shanghaiToday();
      const training = !hooks.trainingStatus
        ? null
        : store.listTrainingSources(condition, today).then(
            sources => sources.map(s => trainingRowOf(s, today, freeAccess)),
            (err: any) => {
              console.error('[Admin] overview training failed:', err.message);
              return 'failed' as const;
            }
          );
      const [parents, rows] = await Promise.all([store.listParents(condition, { sort: 'newest', booked: 'all' }), training]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ overview: buildOverview({ parents, training: rows, canAssign: shape.serviceRelations === true && req.admin!.role !== 'referrer', today }) });
    } catch (err: any) {
      console.error('[Admin] overview failed:', err.message);
      res.status(500).json({ error: '读取总览失败。' });
    }
  });

  /**
   * 全站搜尋：孩子姓名、手機（至少 4 碼），全域管理員另外找得到單位。範圍是現在的視野。
   * POST：手機號不進網址，也就不進伺服器的存取紀錄。結果的手機一律遮碼，完整的要打開那一位。
   */
  familyOnly.post('/search', async (req: AuthedRequest, res) => {
    const condition = withListScope(req, res);
    if (!condition) return;
    const query = readSearchQuery(req.body?.q);
    if (!query) {
      res.status(400).json({ error: `请输入 1–${SEARCH_MAX} 个字。` });
      return;
    }
    try {
      const global = shape.multiCompany && req.admin!.role === 'global_admin';
      const [hits, companies] = await Promise.all([
        store.searchParents(condition, query, SEARCH_PARENTS_MAX + 1),
        global ? store.listCompanies() : [],
      ]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        parents: hits.slice(0, SEARCH_PARENTS_MAX).map(h => ({ ...h, phone: h.phone === null ? null : maskPhone(h.phone) })),
        more: hits.length > SEARCH_PARENTS_MAX,
        units: matchUnits(companies, query.text),
      });
    } catch (err: any) {
      console.error('[Admin] search failed:', err.message);
      res.status(500).json({ error: '搜索失败，请稍后再试。' });
    }
  });

  // ── 單筆家長詳情 ──
  router.get('/parents/:id', async (req: AuthedRequest, res) => {
    try {
      const at = await withParentScope(req, res);
      if (!at) return;
      const { condition, id } = at;
      const detail = await store.getParentDetail(condition, id);
      // 不存在與不屬於這個視野回的是**同一個 404**：分開回應等於送出一台
      // 「這個 id 存在嗎」的查詢機，別家公司的家長規模就這樣漏出去。
      if (!detail) {
        res.status(404).json({ error: '找不到该家长。' });
        return;
      }
      await noteParentView(req, at, 'detail');
      // 列印頁呼叫的是同一支端點，所以詳情與列印拿到的是同一份快照。
      if (hooks.t2Reports) detail.t2Report = await store.latestT2Findings(condition, id);
      // 訓練狀態（同列表那一格）：新版後台的詳情可以直接用網址打開，不能只靠列表那一列帶。
      const [parent] = hooks.trainingStatus ? await withTrainingBadges(condition, [detail], hooks.trainingStatus.freeAccess) : [detail];
      res.json({ parent });
    } catch (err: any) {
      console.error('[Admin] getParentDetail failed:', err.message);
      res.status(500).json({ error: '读取家长资料失败。' });
    }
  });

  // ── 服務關係：標注與改派（#119，ADR-0020；服務關係開關開著才註冊，關著是 404）──
  const serviceRelationsOnly = shape.serviceRelations ? router : express.Router();

  /**
   * 標注／改派一位家長的服務關係。body：`{to: {companyId, referrerId | null} | null}`（null＝拿掉，回森心康直屬）。
   * 看不到這位家長一律 404（與詳情同一句）；權限照 `canReassign`（單位管理者只在本單位內、推薦人不行，403）；
   * 單位要存在且啟用、推薦人要啟用且隸屬那個單位（400）。紀錄的原因是「後台改派」。
   */
  serviceRelationsOnly.put('/parents/:id/service', async (req: AuthedRequest, res) => {
    try {
      const at = await withParentScope(req, res);
      if (!at) return;
      const { condition, id } = at;
      const to = readRelationTarget(req.body);
      if (to === undefined) {
        res.status(400).json({ error: '请指定要改派到的合作单位与推荐人。', code: 'INVALID_TARGET' });
        return;
      }
      const found = await store.getServiceRelation(condition, id);
      if (!found) {
        res.status(404).json({ error: '找不到该家长。' });
        return;
      }
      if (!canReassign(reassignActorOf(req.admin!), found.relation, to)) {
        res.status(403).json({ error: '没有权限这样改派。', code: 'REASSIGN_FORBIDDEN' });
        return;
      }
      if (to !== null) {
        const unit = await store.findCompanyById(to.companyId);
        if (!unit || !unit.active) {
          res.status(400).json({ error: '找不到该合作单位，或已停用。', code: 'UNIT_NOT_FOUND' });
          return;
        }
        if (to.referrerId !== null) {
          const referrer = await store.findReferrer(to.referrerId);
          if (!referrer || !referrer.active || referrer.companyId !== to.companyId) {
            res.status(400).json({ error: '该推荐人不属于这个合作单位，或已停用。', code: 'REFERRER_NOT_IN_UNIT' });
            return;
          }
        }
      }
      const result = await store.reassignServiceRelation(condition, {
        userId: id,
        from: found.relation,
        to,
        adminUserId: req.admin!.adminUserId,
      });
      if (!result.ok) {
        if (result.reason === 'not_found') res.status(404).json({ error: '找不到该家长。' });
        else res.status(409).json({ error: '服务关系刚被改过，请重新整理后再试。', code: 'STALE' });
        return;
      }
      res.json({ changed: result.changed, relation: result.relation });
    } catch (err: any) {
      console.error('[Admin] reassign failed:', err.message);
      res.status(500).json({ error: '改派失败，请稍后再试。' });
    }
  });

  /**
   * 改派時能選的單位與推薦人（只列啟用中的）：全域管理員全部；單位管理者只有本單位（推薦人不能改派，白名單擋 403）。
   * 改派紀錄裡的編號也用這一份對名字。
   */
  serviceRelationsOnly.get('/service-targets', async (req: AuthedRequest, res) => {
    const identity = req.admin!;
    const ownUnit = identity.role === 'company_member' ? identity.companyId : null;
    if (identity.role !== 'global_admin' && ownUnit === null) {
      res.status(403).json({ error: '没有权限改派。', code: 'FORBIDDEN' });
      return;
    }
    try {
      const [companies, referrers] = await Promise.all([store.listCompanies(), store.listReferrers()]);
      const inScope = (companyId: number | null) => companyId !== null && (ownUnit === null || companyId === ownUnit);
      const units = companies.filter(c => c.active && inScope(c.id));
      const unitIds = new Set(units.map(u => u.id));
      res.json({
        units: units.map(c => ({ id: c.id, name: c.name, kind: c.kind })),
        referrers: referrers
          .filter(r => r.active && r.companyId !== null && unitIds.has(r.companyId))
          .map(r => ({ id: r.id, name: r.name, companyId: r.companyId })),
      });
    } catch (err: any) {
      console.error('[Admin] service targets failed:', err.message);
      res.status(500).json({ error: '读取单位与推荐人失败。' });
    }
  });

  /** 一位家長的改派紀錄（新的在前）。看得到這位家長才讀得到，否則 404。 */
  serviceRelationsOnly.get('/parents/:id/service-changes', async (req: AuthedRequest, res) => {
    try {
      const at = await withParentScope(req, res);
      if (!at) return;
      const changes = await store.listServiceRelationChanges(at.condition, at.id);
      if (!changes) {
        res.status(404).json({ error: '找不到该家长。' });
        return;
      }
      res.json({ changes });
    } catch (err: any) {
      console.error('[Admin] service changes failed:', err.message);
      res.status(500).json({ error: '读取改派纪录失败。' });
    }
  });

  /**
   * 刪除一位家長（ADR-0006）。**硬刪，不留紀錄。**
   *
   * 【兩種後台成員都刪得到】
   * 範圍就是各自的視野 —— 公司成員只刪得到自己公司的家長，全域管理員刪當下切到
   * 的視野裡的家長。這是刻意的偏離：`deploy/schema.sql` 的註解寫著孩子的健康資料
   * 掌管方是森心康，照那句話「只有全域管理員能刪」本來是預設答案。改成公司成員
   * 也能刪，是為了讓家長向合作公司提出刪除申請時，流程不必轉一手到森心康。
   * 不是漏了角色檢查。
   *
   * 【跨公司回 404，不是 403】
   * 與詳情路由一致 —— 403 等於承認那個 id 存在。
   *
   * 【有付款紀錄的擋下來】
   * 409 + `HAS_PAYMENTS`。付款是對帳憑證。已知缺口：付過錢的家長提出刪除申請目前
   * 沒有路可走，而條款承諾的是刪除。ADR-0006 記下了這件事，本次不做匿名化。
   */
  router.delete('/parents/:id', async (req: AuthedRequest, res) => {
    try {
      const at = await withParentScope(req, res);
      if (!at) return;
      const { condition, id } = at;
      const result = await store.deleteParent(condition, id);
      if (result === 'not_found') {
        res.status(404).json({ error: '找不到该家长。' });
        return;
      }
      if (result === 'has_payments') {
        res.status(409).json({
          error: '这位家长有付款纪录，无法删除。付款纪录是对帐凭证，退款与客诉都要用到。',
          code: 'HAS_PAYMENTS',
        });
        return;
      }
      // 資料庫以外還有一份記憶體熱備份要清（見 `AdminRouterHooks`）。
      // 包在 try 裡：那一步失敗不該讓一次已經提交的刪除回報成 500，
      // 但也不該無聲無息 —— 沒清掉就是孩子的資料還留在這個進程裡。
      try {
        hooks.onParentDeleted?.(id);
      } catch (hookErr: any) {
        console.error('[Admin] onParentDeleted hook failed:', hookErr?.message);
      }
      // 伺服器日誌照既有慣例留一行。**這不是刪除紀錄** —— ADR-0006 決定不建那張表，
      // 日誌會被輪替掉，兩年後問「你們當時刪了嗎」，系統答不出來。
      console.log(`[Admin] deleted parent ${id} by ${req.admin?.email ?? 'unknown'}`);
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Admin] deleteParent failed:', err.message);
      res.status(500).json({ error: '删除失败。' });
    }
  });

  /*
   * 匯出單筆家長資料的 `GET /parents/:id/export` 在 2026-09-11 移除（ADR-0007）。
   *
   * 它回的是伺服器拼字串出的純 HTML —— 一張九維度表格加 AI 文字，一張圖都沒有。
   * 後台改成顯示家長看到的那份報告之後，要讓這條路「長得一樣」等於用字串再實作
   * 一次整份報告（雷達圖、儀表、軌跡圖），而且之後每次改報告都要改兩處。
   *
   * 現在的列印走 `/admin/parents/:id/print`：同一個 SPA 的另一條路徑，呼叫的是
   * 上面那支 `GET /parents/:id`。issue #8 的理由（不讓匯出成為繞過公司範圍的第二條
   * 取資料路徑）因此原封不動成立 —— 新分頁只是再呼叫一次同一支端點。
   *
   * `renderParentExportHtml` 本身留著，家長掃碼帶走的那一頁（`/r/:token`）還在用它。
   */

  // ── 專家名單 ──
  router.get('/specialists', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      res.json({ specialists: await store.listSpecialists(condition, true) });
    } catch (err: any) {
      console.error('[Admin] listSpecialists failed:', err.message);
      res.status(500).json({ error: '读取专家名单失败。' });
    }
  });

  function readSpecialistInput(body: any): store.SpecialistInput | null {
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 64) return null;
    const slots = Array.isArray(body?.slots)
      ? body.slots.filter((s: unknown): s is string => typeof s === 'string' && !!s.trim()).slice(0, 20)
      : [];
    const str = (v: unknown, max: number) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
    return {
      name,
      title: str(body?.title, 128),
      specialty: str(body?.specialty, 2000),
      experience: str(body?.experience, 2000),
      avatarUrl: str(body?.avatarUrl, 512),
      slots,
      active: body?.active !== false,
    };
  }

  router.post('/specialists', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    const input = readSpecialistInput(req.body);
    if (!input) {
      res.status(400).json({ error: '请填写专家姓名。' });
      return;
    }
    try {
      const created = await store.createSpecialist(condition, input);
      if (!created) {
        res.status(400).json({ error: '「未归属」不是一家公司，无法新增专家。' });
        return;
      }
      res.json({ specialist: created });
    } catch (err: any) {
      console.error('[Admin] createSpecialist failed:', err.message);
      res.status(500).json({ error: '新增专家失败。' });
    }
  });

  router.put('/specialists/:id', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    const id = Number(req.params.id);
    const input = readSpecialistInput(req.body);
    if (!Number.isInteger(id) || !input) {
      res.status(400).json({ error: '请填写专家姓名。' });
      return;
    }
    try {
      const affected = await store.updateSpecialist(condition, id, input);
      // 改到別家公司的專家與改到不存在的專家，回的是同一個 404。
      if (affected === 0) {
        res.status(404).json({ error: '找不到该专家。' });
        return;
      }
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Admin] updateSpecialist failed:', err.message);
      res.status(500).json({ error: '更新专家失败。' });
    }
  });

  // ── 本公司設定（企業微信通知位置） ──
  //
  // 專案 A 不掛載：未歸屬不是一家公司，沒有通知位置可以設定。留著的話那個分頁
  // 讀出 null、存下去回 400，是一個看起來壞掉但其實是設計的畫面。
  multiCompanyOnly.get('/company', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    try {
      res.json({ company: await store.getScopedCompany(condition) });
    } catch (err: any) {
      console.error('[Admin] getScopedCompany failed:', err.message);
      res.status(500).json({ error: '读取公司设定失败。' });
    }
  });

  multiCompanyOnly.put('/company', async (req: AuthedRequest, res) => {
    const condition = withScope(req, res);
    if (!condition) return;
    // `companies.wecom_webhook_url` 與 `logo_url` 都是 VARCHAR(512)。
    const MAX_URL = 512;

    /** 讀一個「可以留空」的網址欄位。回 `undefined` 代表這次請求沒帶它。 */
    function readOptionalUrl(key: string): string | null | undefined {
      if (!(key in (req.body ?? {}))) return undefined;
      const raw = req.body[key];
      if (raw === null) return null;
      if (typeof raw !== 'string') return undefined;
      const trimmed = raw.trim();
      return trimmed ? trimmed : null;
    }

    const patch: store.CompanySettingsPatch = {};

    const webhook = readOptionalUrl('wecomWebhookUrl');
    if (webhook !== undefined) {
      // webhook 是**呼叫**出去的網址，不是貼在頁面上的資源 —— 站內路徑對它沒有意義。
      if (webhook && !/^https:\/\//.test(webhook)) {
        res.status(400).json({ error: '企业微信 webhook 必须是 https:// 开头的网址。' });
        return;
      }
      if (webhook && webhook.length > MAX_URL) {
        res.status(400).json({ error: `企业微信 webhook 太长了（上限 ${MAX_URL} 个字元）。` });
        return;
      }
      patch.wecomWebhookUrl = webhook;
    }

    const logo = readOptionalUrl('logoUrl');
    if (logo !== undefined) {
      // LOGO 是貼到家長頁面上的圖，走與干預素材同一份規則（站內路徑要放行，
      // 因為這個 repo 沒有檔案上傳能力）。
      if (logo && !isAllowedAssetUrl(logo)) {
        res.status(400).json({ error: assetUrlError('LOGO 网址') });
        return;
      }
      if (logo && logo.length > MAX_URL) {
        res.status(400).json({ error: `LOGO 网址太长了（上限 ${MAX_URL} 个字元）。` });
        return;
      }
      patch.logoUrl = logo;
    }

    // 一個欄位都沒帶。這不是「未歸屬」，錯誤訊息不能講成那樣。
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: '没有要更新的设定。' });
      return;
    }

    try {
      const affected = await store.updateScopedCompanySettings(condition, patch);
      if (affected === 0) {
        res.status(400).json({ error: '「未归属」不是一家公司，没有设定可以更改。' });
        return;
      }
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Admin] updateCompanySettings failed:', err.message);
      res.status(500).json({ error: '更新公司设定失败。' });
    }
  });

  // ══════════════════════════════════════════════════════
  // 以下只有全域管理員 —— 合作公司無法自行增刪帳號
  // ══════════════════════════════════════════════════════
  function requireGlobal(req: AuthedRequest, res: express.Response): boolean {
    if (req.admin!.role !== 'global_admin') {
      res.status(403).json({ error: '只有全域管理员能执行此操作。', code: 'FORBIDDEN' });
      return false;
    }
    return true;
  }

  // 合作公司名冊。專案 A 不掛載 —— 「專案 A 上根本建不出合作公司」這句話
  // 要能被證明，靠的是這條路徑不存在，不是靠沒有人去按那個按鈕。
  multiCompanyOnly.get('/companies', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    res.json({ companies: await store.listCompanies() });
  });

  multiCompanyOnly.post('/companies', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim().toLowerCase() : '';
    if (!name || name.length > 128) {
      res.status(400).json({ error: '请填写公司名称。' });
      return;
    }
    if (!SLUG_PATTERN.test(slug)) {
      res.status(400).json({ error: '进站识别码只能用小写英数与连字号，长度 2–64。' });
      return;
    }
    if (unitsOn) {
      await createUnit(req, res, name, slug);
      return;
    }
    try {
      const company = await store.createCompany(name, slug);
      res.json({ company });
    } catch (err: any) {
      // slug 是 UNIQUE：兩家公司共用一個識別碼等於把家長送給错的公司。
      if (err?.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ error: '这个进站识别码已经被使用。' });
        return;
      }
      console.error('[Admin] createCompany failed:', err.message);
      res.status(500).json({ error: '建立合作公司失败。' });
    }
  });

  // ── 停用／啟用單位、刪單位、刪帳號與推薦人（使用者 2026-11-23，ADR-0020 第 11 點）──
  //
  // 只在專案 A 開了合作單位時註冊（B 與 A 沒開合作單位時這幾支是 404，一行不動）；只有全域管理員；推薦人不在白名單上。
  // 刪單位先停用；有訂單記到它就不刪（409，附預覽）。擋下的條件與字在 `src/admin/unitDeletion.ts`，做法在 adminStore。
  if (unitsOn) {
    const idOf = (raw: unknown) => (/^\d{1,9}$/.test(String(raw)) ? Number(raw) : NaN);

    router.post('/companies/:id/active', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idOf(req.params.id);
      if (typeof req.body?.active !== 'boolean') { res.status(400).json({ error: 'active 要是 true 或 false。' }); return; }
      try {
        const affected = Number.isInteger(id) ? await store.setCompanyActive(id, req.body.active) : 0;
        if (affected === 0) { res.status(404).json({ error: '找不到这个合作单位。' }); return; }
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] setCompanyActive failed:', err.message);
        res.status(500).json({ error: '更新合作单位失败。' });
      }
    });

    router.get('/companies/:id/delete-preview', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idOf(req.params.id);
      try {
        const preview = Number.isInteger(id) ? await store.companyDeletePreview(id) : null;
        if (!preview) { res.status(404).json({ error: '找不到这个合作单位。' }); return; }
        res.json({ preview });
      } catch (err: any) {
        console.error('[Admin] companyDeletePreview failed:', err.message);
        res.status(500).json({ error: '读取删除预览失败。' });
      }
    });

    router.delete('/companies/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idOf(req.params.id);
      try {
        const result = Number.isInteger(id) ? await store.deleteCompany(id, req.admin!.adminUserId) : ({ ok: false, reason: 'not_found' } as const);
        if (!result.ok && result.reason === 'not_found') { res.status(404).json({ error: '找不到这个合作单位。' }); return; }
        if (!result.ok) {
          res.status(409).json({ error: result.preview.blockers.map(b => b.message).join(' '), code: 'DELETE_BLOCKED', preview: result.preview });
          return;
        }
        res.json({ ok: true, preview: result.preview });
      } catch (err: any) {
        console.error('[Admin] deleteCompany failed:', err.message);
        res.status(500).json({ error: '删除合作单位失败，什么都没有改。' });
      }
    });

    const accountDeleted = (res: express.Response, result: store.DeleteAccountResult, notFound: string) => {
      if (result.ok) { res.json({ ok: true }); return; }
      if (result.reason === 'not_found') { res.status(404).json({ error: notFound }); return; }
      res.status(409).json({ error: result.blockers.map(b => b.message).join(' '), code: 'DELETE_BLOCKED', blockers: result.blockers });
    };

    router.delete('/admin-users/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idOf(req.params.id);
      try {
        if (!Number.isInteger(id)) { res.status(404).json({ error: '找不到该后台帐号。' }); return; }
        accountDeleted(res, await store.deleteAdminUser(id, req.admin!.adminUserId), '找不到该后台帐号。');
      } catch (err: any) {
        console.error('[Admin] deleteAdminUser failed:', err.message);
        res.status(500).json({ error: '删除后台帐号失败。' });
      }
    });

    router.delete('/referrers/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idOf(req.params.id);
      try {
        if (!Number.isInteger(id)) { res.status(404).json({ error: '找不到该推荐人。' }); return; }
        accountDeleted(res, await store.deleteReferrer(id), '找不到该推荐人。');
      } catch (err: any) {
        console.error('[Admin] deleteReferrer failed:', err.message);
        res.status(500).json({ error: '删除推荐人失败。' });
      }
    });
  }

  /**
   * A 的合作單位（#117）：類型必選。個人治療師一次建好單位、帳號（單位管理者）與推薦人那一列；帳號的信箱、密碼、
   * 手機號與開推薦人同一套檢查，推薦人的名稱就是單位名稱。
   */
  async function createUnit(req: AuthedRequest, res: express.Response, name: string, slug: string) {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isUnitKind(body.kind)) {
      res.status(400).json({ error: '请选择单位类型（机构或个人治疗师）。' });
      return;
    }
    const duplicate = (err: any): boolean => {
      if (err?.code !== 'ER_DUP_ENTRY') return false;
      res.status(409).json({ error: err.dupKey === 'email' ? '这个信箱已经有后台帐号。' : '这个进站识别码已经被使用。' });
      return true;
    };
    if (body.kind === 'institution') {
      try {
        res.json({ company: await store.createCompany(name, slug, 'institution') });
      } catch (err: any) {
        if (duplicate(err)) return;
        console.error('[Admin] createCompany failed:', err.message);
        res.status(500).json({ error: '建立合作单位失败。' });
      }
      return;
    }
    const account = readAccountFields(body);
    if ('error' in account) {
      res.status(400).json({ error: account.error });
      return;
    }
    if (name.length > 50) {
      res.status(400).json({ error: '个人治疗师的名称请在 50 字以内（也是推荐人的名称）。' });
      return;
    }
    try {
      const created = await store.createTherapistUnit({
        name,
        slug,
        email: account.email,
        passwordHash: await bcrypt.hash(account.password, BCRYPT_ROUNDS),
        phone: account.phone,
      });
      res.json(created);
    } catch (err: any) {
      if (duplicate(err)) return;
      console.error('[Admin] createTherapistUnit failed:', err.message);
      res.status(500).json({ error: '建立个人治疗师单位失败。' });
    }
  }

  router.get('/admin-users', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    res.json({ adminUsers: await store.listAdminUsers() });
  });

  router.post('/admin-users', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role === 'global_admin' ? 'global_admin' : 'company_member';
    const companyIdRaw = req.body?.companyId;

    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) {
      res.status(400).json({ error: '请填写有效的信箱。' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: '密码至少 8 个字元。' });
      return;
    }

    let companyId: number | null = null;
    if (role === 'company_member') {
      if (!Number.isInteger(companyIdRaw)) {
        res.status(400).json({ error: '公司成员必须指定所属合作公司。' });
        return;
      }
      const company = await store.findCompanyById(Number(companyIdRaw));
      if (!company) {
        res.status(404).json({ error: '找不到该合作公司。' });
        return;
      }
      companyId = company.id;
    }

    try {
      const created = await store.createAdminUser(
        email,
        await bcrypt.hash(password, BCRYPT_ROUNDS),
        role,
        companyId
      );
      res.json({ adminUser: created });
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ error: '这个信箱已经有后台帐号。' });
        return;
      }
      console.error('[Admin] createAdminUser failed:', err.message);
      res.status(500).json({ error: '开设后台帐号失败。' });
    }
  });

  // ── 推薦人（客戶 10/22，#93）──
  // 只有全域管理員建、看、停用。推薦人帳號是後台帳號（角色 `referrer`）加一列 `referrers`，同一個交易建。
  router.get('/referrers', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      res.json({ referrers: await store.listReferrers() });
    } catch (err: any) {
      console.error('[Admin] listReferrers failed:', err.message);
      res.status(500).json({ error: '读取推荐人失败。' });
    }
  });

  router.post('/referrers', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    // A 有合作單位時（#117）不再分渠道商／治療師：沒給就是治療師（欄位留著，ADR-0020）。
    const kind =
      body.kind === 'therapist'
        ? 'therapist'
        : body.kind === 'channel'
          ? 'channel'
          : unitsOn && body.kind === undefined
            ? 'therapist'
            : null;
    const account = readAccountFields(body, '（推荐人用它登入后台）');
    if ('error' in account) {
      res.status(400).json({ error: account.error });
      return;
    }
    const { email, password, phone } = account;
    if (!name || name.length > 50) {
      res.status(400).json({ error: '请填写推荐人名称（50 字以内）。' });
      return;
    }
    if (!kind) {
      res.status(400).json({ error: '请选择渠道商或治疗师。' });
      return;
    }
    // 合作單位（#117）：新建的推薦人一定要屬於某個機構，並有一個單位內唯一的代號（個人連結 `?c=<單位>&t=<代號>`）。
    // 舊的沒單位的推薦人照舊能登入，等遷移票處理。
    let code: string | null = null;
    if (unitsOn) {
      if (body.companyId === undefined || body.companyId === null) {
        res.status(400).json({ error: '请选择推荐人属于哪个合作单位。' });
        return;
      }
      if (!isValidReferrerCode(body.code)) {
        res.status(400).json({ error: '推荐人代号只能用小写英数与连字号，长度 2–64。' });
        return;
      }
      code = body.code;
    }
    let companyId: number | null = null;
    if (body.companyId !== undefined && body.companyId !== null) {
      if (!Number.isInteger(body.companyId)) {
        res.status(400).json({ error: '合作公司不对。' });
        return;
      }
      const company = await store.findCompanyById(Number(body.companyId));
      if (!company) {
        res.status(404).json({ error: '找不到该合作公司。' });
        return;
      }
      // 個人治療師單位恰好一位推薦人（建單位時就建好了），不能再加。
      if (unitsOn && company.kind === 'therapist') {
        res.status(400).json({ error: '个人治疗师单位只有一位推荐人，请选择机构。' });
        return;
      }
      companyId = company.id;
    }
    try {
      const referrer = await store.createReferrer({
        email,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
        name,
        phone,
        kind,
        companyId,
        ...(code ? { code } : {}),
      });
      res.json({ referrer });
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY' && err.dupKey === 'code') {
        res.status(409).json({ error: '这个推荐人代号在这个单位里已经有人用了。' });
        return;
      }
      if (err?.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ error: '这个信箱已经有后台帐号。' });
        return;
      }
      console.error('[Admin] createReferrer failed:', err.message);
      res.status(500).json({ error: '开设推荐人失败。' });
    }
  });

  router.post('/referrers/:id/active', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(404).json({ error: '找不到该推荐人。' });
      return;
    }
    try {
      const affected = await store.setReferrerActive(id, req.body?.active === true);
      if (affected === 0) {
        res.status(404).json({ error: '找不到该推荐人。' });
        return;
      }
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[Admin] setReferrerActive failed:', err.message);
      res.status(500).json({ error: '更新推荐人失败。' });
    }
  });

  // ── T2 優惠券（客戶 11/03，`src/t2/coupon.ts`；只在 A、`T2_COUPON` 開著才註冊）──
  // 全域管理員批量產、改折法與到期日、看使用狀況、匯出未用的、作廢。與上面的兌換碼（VIP 兌換）是兩條線、兩個分頁。
  // ── 清分（客戶 11/03〈清分〉，ADR-0016；只在 A、`REVENUE_SPLIT` 開著才註冊）──
  // 全域管理員看與改比例（預設＋每家公司、每位推薦人的覆寫）、看一段日期每筆訂單各方金額、匯出對帳。不留修改紀錄（規格）。
  if (hooks.revenueSplit) {
    const feeBp = hooks.revenueSplit.feeBp;
    const alipayFeeBp = hooks.revenueSplit.alipayFeeBp;
    const splitOrders = (from: string, to: string) =>
      alipayFeeBp === undefined ? store.listSplitOrders(from, to) : store.listSplitOrders(from, to, { channels: true });
    const screening = hooks.revenueSplit.serviceRelations === true;
    const DATE = /^\d{4}-\d{2}-\d{2}$/;
    const readRange = (q: any): { from: string; to: string } | null => {
      const from = typeof q?.from === 'string' ? q.from : '';
      const to = typeof q?.to === 'string' ? q.to : '';
      if (!DATE.test(from) || !DATE.test(to) || from > to) return null;
      if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return null;
      // 一次最多一年：對帳是一個月一個月看的，太長的一段會把整張表讀進記憶體。
      if (Date.parse(to) - Date.parse(from) > 366 * 86400_000) return null;
      return { from, to };
    };

    const tooMany = (res: any, err: any): boolean => {
      if (err?.code !== SPLIT_TOO_MANY) return false;
      res.status(413).json({ error: `这段日期的订单超过 ${SPLIT_ORDERS_MAX} 笔，请把日期缩短再看。`, code: SPLIT_TOO_MANY });
      return true;
    };

    router.get('/revenue-split', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        const [rates, companies, referrers] = await Promise.all([
          screening ? store.listSplitRates({ screening: true }) : store.listSplitRates(),
          store.listCompanies(),
          store.listReferrers(),
        ]);
        res.json({
          feeBp,
          ...(alipayFeeBp !== undefined ? { alipayFeeBp } : {}),
          ...(screening ? { screening: true } : {}),
          // 微信分账（ADR-0017）開了沒：關著時畫面不去打 `/profit-sharing`（那幾支沒註冊，只會在主控台留一筆 404）。
          profitSharing: Boolean(hooks.profitSharing),
          fallback: { platformBp: DEFAULT_PLATFORM_BP, companyBp: DEFAULT_COMPANY_BP },
          rates,
          companies: companies.map(c => ({ id: c.id, name: c.name, active: c.active })),
          referrers: referrers.map(r => ({ id: r.id, name: r.name, kind: r.kind, companyId: r.companyId, companyName: r.companyName, active: r.active })),
        });
      } catch (err: any) {
        console.error('[Admin] revenue split settings failed:', err.message);
        res.status(500).json({ error: '读取清分设定失败。' });
      }
    });

    router.put('/revenue-split/rates', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const body = req.body ?? {};
      const scope = body.scope;
      if (scope !== 'default' && scope !== 'company' && scope !== 'referrer') return void res.status(400).json({ error: '设定对象不正确。' });
      const refId = scope === 'default' ? 0 : body.refId;
      if (scope !== 'default' && !(Number.isInteger(refId) && refId > 0)) return void res.status(400).json({ error: '设定对象不正确。' });
      const platformBp = bpFromPercent(body.platformPercent ?? null);
      const companyBp = bpFromPercent(body.companyPercent ?? null);
      if (platformBp === undefined || companyBp === undefined) {
        return void res.status(400).json({ error: '比例要是 0 到 100 之间的数字（最多两位小数），留空＝沿用上一层。' });
      }
      // 篩查渠道比例（#122）：只在服務關係開著、只能在單位那一層設（預設與推薦人沒有這一欄）。
      let screeningBp: number | null | undefined;
      if (screening) {
        screeningBp = bpFromPercent(body.screeningPercent ?? null);
        if (screeningBp === undefined) {
          return void res.status(400).json({ error: '比例要是 0 到 100 之间的数字（最多两位小数），留空＝沿用上一层。' });
        }
        if (scope !== 'company' && screeningBp !== null) {
          return void res.status(400).json({ error: '筛查渠道比例只能在合作单位那一层设定。' });
        }
      }
      try {
        if (scope === 'company') {
          if (!(await store.findCompanyById(refId))) return void res.status(404).json({ error: '找不到这家合作公司。' });
        } else if (scope === 'referrer') {
          if (!(await store.findReferrer(refId))) return void res.status(404).json({ error: '找不到这位推荐人。' });
        }
        await store.setSplitRate(screening ? { scope, refId, platformBp, companyBp, screeningBp } : { scope, refId, platformBp, companyBp });
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] setSplitRate failed:', err.message);
        res.status(500).json({ error: '保存清分比例失败。' });
      }
    });

    router.get('/revenue-split/orders', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const range = readRange(req.query);
      if (!range) return void res.status(400).json({ error: '日期不正确（YYYY-MM-DD，起日不晚于迄日，一次最多一年）。' });
      try {
        const rows = ledgerRows(await splitOrders(range.from, range.to));
        res.json({ ...range, rows, totals: ledgerTotals(rows), byParty: ledgerByParty(rows) });
      } catch (err: any) {
        if (tooMany(res, err)) return;
        console.error('[Admin] listSplitOrders failed:', err.message);
        res.status(500).json({ error: '读取订单失败。' });
      }
    });

    // 匯出：同兌換碼對帳，每次在 `admin_exports` 記一筆（範圍 all），**記不下就 500、不給檔**。
    router.post('/revenue-split/export', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const range = readRange(req.body);
      if (!range) return void res.status(400).json({ error: '日期不正确（YYYY-MM-DD，起日不晚于迄日，一次最多一年）。' });
      try {
        const rows = ledgerRows(await splitOrders(range.from, range.to));
        const file = await splitLedgerWorkbook(rows, { screening });
        await store.recordExport({
          adminUserId: req.admin!.adminUserId,
          condition: { kind: 'all' },
          kind: 'revenue_split',
          rowCount: rows.length,
          filters: JSON.stringify(range),
          requestIp: req.ip ?? null,
        });
        const name = splitLedgerFileName(range.from, range.to);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="revenue-split.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
        res.setHeader('Cache-Control', 'no-store');
        res.send(file);
      } catch (err: any) {
        if (tooMany(res, err)) return;
        console.error('[Admin] revenue split export failed:', err.message);
        res.status(500).json({ error: '导出失败，请稍后再试。' });
      }
    });
  }

  if (hooks.profitSharing) {
    registerProfitSharingRoutes(router, requireGlobal, {
      ...hooks.profitSharing,
      partyExists: async (kind, refId) => Boolean(kind === 'company' ? await store.findCompanyById(refId) : await store.findReferrer(refId)),
    });
  }

  if (hooks.coupons) {
    const idParam = (req: AuthedRequest): number | null => (/^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : null);
    const readNote = (raw: unknown): string | null | undefined => {
      if (raw === undefined) return undefined;
      if (raw === null) return null;
      if (typeof raw !== 'string') return undefined;
      const t = raw.trim();
      return t.length > MAX_COUPON_NOTE ? undefined : t || null;
    };

    router.get('/coupons', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        res.json({ batches: await store.listCouponBatches() });
      } catch (err: any) {
        console.error('[Admin] listCouponBatches failed:', err.message);
        res.status(500).json({ error: '读取优惠券失败。' });
      }
    });

    router.post('/coupons', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const body = req.body ?? {};
      const discount = body.discountKind === undefined && body.discountValue === undefined
        ? DEFAULT_COUPON_DISCOUNT
        : readCouponDiscount(body.discountKind, body.discountValue);
      if (!discount) return void res.status(400).json({ error: `折扣不正确：打折填 1–99（50＝五折），减额填 1 分到 ¥${MAX_COUPON_AMOUNT_FEN / 100}。` });
      const quantity = body.quantity;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_COUPON_BATCH) {
        return void res.status(400).json({ error: `一次产 1 到 ${MAX_COUPON_BATCH} 张。` });
      }
      const expiresOn = readCouponExpiry(body.expiresOn);
      if (expiresOn === undefined) return void res.status(400).json({ error: '到期日不正确（YYYY-MM-DD）。' });
      const note = readNote(body.note);
      if (note === undefined && body.note !== undefined) return void res.status(400).json({ error: `备注最多 ${MAX_COUPON_NOTE} 个字。` });
      // 2026-11-25 起每一批都要綁一位推薦人（使用者 2026-11-23：優惠券的歸屬綁推薦人，規則同兌換碼）。
      const referrerId = body.referrerId;
      if (!Number.isInteger(referrerId) || referrerId < 1) return void res.status(400).json({ error: '请选择这批优惠券发给哪位推荐人。' });
      try {
        const referrer = await store.findReferrer(referrerId);
        if (!referrer || !referrer.active) return void res.status(404).json({ error: '找不到该推荐人，或已停用。' });
        const batchId = await store.createCouponBatch({
          referrerId: referrer.id,
          note: note ?? null,
          discount,
          quantity,
          expiresOn,
          createdBy: req.admin!.adminUserId,
          generate: () => generateCode(max => crypto.randomInt(max)),
        });
        res.json({ batchId, codes: await store.listCouponCodes(batchId) });
      } catch (err: any) {
        console.error('[Admin] createCouponBatch failed:', err.message);
        res.status(500).json({ error: '产生优惠券失败。' });
      }
    });

    router.patch('/coupons/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到这一批优惠券。' });
      const body = req.body ?? {};
      const patch: { discount?: CouponDiscount; expiresOn?: string | null; note?: string | null } = {};
      if (body.discountKind !== undefined || body.discountValue !== undefined) {
        const discount = readCouponDiscount(body.discountKind, body.discountValue);
        if (!discount) return void res.status(400).json({ error: '折扣不正确：打折填 1–99（50＝五折），减额填分。' });
        patch.discount = discount;
      }
      if (body.expiresOn !== undefined) {
        const expiresOn = readCouponExpiry(body.expiresOn);
        if (expiresOn === undefined) return void res.status(400).json({ error: '到期日不正确（YYYY-MM-DD）。' });
        patch.expiresOn = expiresOn;
      }
      if (body.note !== undefined) {
        const note = readNote(body.note);
        if (note === undefined) return void res.status(400).json({ error: `备注最多 ${MAX_COUPON_NOTE} 个字。` });
        patch.note = note;
      }
      if (Object.keys(patch).length === 0) return void res.status(400).json({ error: '没有要改的。' });
      try {
        const affected = await store.updateCouponBatch(id, patch);
        if (affected === 0) return void res.status(404).json({ error: '找不到这一批优惠券。' });
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] updateCouponBatch failed:', err.message);
        res.status(500).json({ error: '更新优惠券失败。' });
      }
    });

    router.get('/coupons/:id/codes', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到这一批优惠券。' });
      try {
        res.json({ codes: await store.listCouponCodes(id) });
      } catch (err: any) {
        console.error('[Admin] listCouponCodes failed:', err.message);
        res.status(500).json({ error: '读取优惠券失败。' });
      }
    });

    router.get('/coupons/:id/codes.csv', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到这一批优惠券。' });
      try {
        const codes = await store.listCouponCodes(id);
        const lines = ['优惠码', ...codes.filter(c => c.status === 'unused').map(c => formatCode(c.code))];
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`未用优惠码-第${id}批.csv`)}`);
        res.setHeader('Cache-Control', 'no-store');
        res.send('﻿' + lines.join('\r\n') + '\r\n');
      } catch (err: any) {
        console.error('[Admin] export coupons failed:', err.message);
        res.status(500).json({ error: '导出优惠券失败。' });
      }
    });

    router.post('/coupon-codes/:id/void', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = idParam(req);
      try {
        const affected = id === null ? 0 : await store.voidCouponCode(id);
        if (affected === 0) return void res.status(409).json({ error: '这张优惠券不存在、已经用过，或已经作废。' });
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] voidCouponCode failed:', err.message);
        res.status(500).json({ error: '作废优惠券失败。' });
      }
    });

    // 推薦人與單位管理者看自己的優惠券（只讀：看、複製、匯出未用的；2026-11-25）。身分取自工作階段，不收參數。
    // 推薦人（含個人治療師單位的帳號）看自己的；只是單位管理者的看本單位推薦人的。全域管理員用上面那幾支。
    const myCouponScope = (req: AuthedRequest, res: express.Response): { referrerId: number } | { companyId: number } | null => {
      const identity = req.admin!;
      if (identity.role === 'referrer') return { referrerId: identity.referrerId };
      if (identity.role === 'company_member') {
        return identity.referrerId !== undefined ? { referrerId: identity.referrerId } : { companyId: identity.companyId };
      }
      res.status(403).json({ error: '全域管理员请在「兑换码与优惠券」看全部优惠券。', code: 'FORBIDDEN' });
      return null;
    };

    router.get('/my/coupons', async (req: AuthedRequest, res) => {
      const scope = myCouponScope(req, res);
      if (scope === null) return;
      try {
        const [batches, codes] = await Promise.all([store.listCouponBatches(scope), store.listCouponCodesFor(scope)]);
        res.json({ batches, codes });
      } catch (err: any) {
        console.error('[Admin] list my coupons failed:', err.message);
        res.status(500).json({ error: '读取优惠券失败。' });
      }
    });

    router.get('/my/coupons.csv', async (req: AuthedRequest, res) => {
      const scope = myCouponScope(req, res);
      if (scope === null) return;
      try {
        const codes = await store.listCouponCodesFor(scope);
        const lines = ['优惠码', ...codes.filter(c => c.status === 'unused').map(c => formatCode(c.code))];
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('未用优惠码.csv')}`);
        res.setHeader('Cache-Control', 'no-store');
        res.send('﻿' + lines.join('\r\n') + '\r\n');
      } catch (err: any) {
        console.error('[Admin] export my coupons failed:', err.message);
        res.status(500).json({ error: '导出优惠券失败。' });
      }
    });
  }

  // ── 兌換碼（客戶 10/22，#110；只在 A、`TRAINING_PLAN` 開著才註冊）──
  // 全域管理員替推薦人產碼、看、匯出、作廢；推薦人只看與匯出自己的（推薦人編號取自工作階段）。
  if (hooks.redeemCodes) {
    const sendCodesCsv = (res: express.Response, codes: store.RedeemCodeRecord[], name: string) => {
      const lines = ['兑换码,方案月数', ...codes.filter(c => c.status === 'unused').map(c => `${formatCode(c.code)},${c.months}`)];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.setHeader('Cache-Control', 'no-store');
      res.send('﻿' + lines.join('\r\n') + '\r\n');
    };
    const referrerIdParam = (req: AuthedRequest): number | null =>
      /^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : null;

    router.get('/referrers/:id/codes', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = referrerIdParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到该推荐人。' });
      try {
        res.json({ codes: await store.listRedeemCodes(id) });
      } catch (err: any) {
        console.error('[Admin] listRedeemCodes failed:', err.message);
        res.status(500).json({ error: '读取兑换码失败。' });
      }
    });

    router.get('/referrers/:id/codes.csv', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = referrerIdParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到该推荐人。' });
      try {
        sendCodesCsv(res, await store.listRedeemCodes(id), `未用兑换码-推荐人${id}.csv`);
      } catch (err: any) {
        console.error('[Admin] export codes failed:', err.message);
        res.status(500).json({ error: '导出兑换码失败。' });
      }
    });

    router.post('/referrers/:id/codes', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = referrerIdParam(req);
      const months = req.body?.months;
      const quantity = req.body?.quantity;
      if (!isPassMonths(months)) return void res.status(400).json({ error: '方案只有 1、3、6、12 个月。' });
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_BATCH) {
        return void res.status(400).json({ error: `一次产 1 到 ${MAX_BATCH} 组。` });
      }
      try {
        const referrer = id === null ? null : await store.findReferrer(id);
        if (!referrer) return void res.status(404).json({ error: '找不到该推荐人。' });
        const codes = await store.createRedeemBatch({
          referrerId: referrer.id,
          months,
          quantity,
          createdBy: req.admin!.adminUserId,
          generate: () => generateCode(max => crypto.randomInt(max)),
        });
        res.json({ codes });
      } catch (err: any) {
        console.error('[Admin] createRedeemBatch failed:', err.message);
        res.status(500).json({ error: '产生兑换码失败。' });
      }
    });

    // 對帳匯出（#113）：只有全域管理員；每次都在 `admin_exports` 記一筆（範圍 all），**記不下就 500、不給檔**。
    router.post('/redeem-codes/export', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        const rows = await store.listRedeemLedger({ unitCodes: shape.serviceRelations === true });
        // 清分改看服務關係（#122，ADR-0020 第 7 點）：多列單位與推薦人兩方的佣金（面額與分法見 redeemCommission 的暫採）。
        const split = hooks.revenueSplit;
        let commissions: Array<RedeemCommission | null> | undefined;
        if (split?.serviceRelations) {
          const rates = ratesFromRecords(await store.listSplitRates());
          commissions = rows.map(r => redeemCommission(r, split.planPrices ?? null, rates));
        }
        const file = await redeemLedgerWorkbook(rows, commissions);
        await store.recordExport({
          adminUserId: req.admin!.adminUserId,
          condition: { kind: 'all' },
          kind: 'redeem_codes',
          rowCount: rows.length,
          filters: '{}',
          requestIp: req.ip ?? null,
        });
        const name = redeemLedgerFileName(new Date());
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="redeem-codes.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
        res.setHeader('Cache-Control', 'no-store');
        res.send(file);
      } catch (err: any) {
        console.error('[Admin] redeem ledger export failed:', err.message);
        res.status(500).json({ error: '导出失败，请稍后再试。' });
      }
    });

    router.post('/redeem-codes/:id/void', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = /^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : NaN;
      try {
        const affected = Number.isInteger(id) ? await store.voidRedeemCode(id) : 0;
        if (affected === 0) return void res.status(409).json({ error: '这组码不存在、已经用过，或已经作废。' });
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] voidRedeemCode failed:', err.message);
        res.status(500).json({ error: '作废兑换码失败。' });
      }
    });

    // ── 單位層的碼（#124，ADR-0020 第 7 點；服務關係開關開著才註冊）──
    // 全域管理員替單位產碼、看任一單位的；單位管理者只看與匯出本單位的（單位取自工作階段）。推薦人一律 403（白名單）。
    const serviceRelationsCodes = shape.serviceRelations ? router : express.Router();
    const unitParam = (req: AuthedRequest): number | null => (/^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : null);

    serviceRelationsCodes.get('/units/:id/codes', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = unitParam(req);
      if (id === null) return void res.status(404).json({ error: '找不到该合作单位。' });
      try {
        res.json({ codes: await store.listUnitRedeemCodes(id) });
      } catch (err: any) {
        console.error('[Admin] listUnitRedeemCodes failed:', err.message);
        res.status(500).json({ error: '读取兑换码失败。' });
      }
    });

    serviceRelationsCodes.post('/units/:id/codes', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = unitParam(req);
      const months = req.body?.months;
      const quantity = req.body?.quantity;
      if (!isPassMonths(months)) return void res.status(400).json({ error: '方案只有 1、3、6、12 个月。' });
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_BATCH) {
        return void res.status(400).json({ error: `一次产 1 到 ${MAX_BATCH} 组。` });
      }
      try {
        const unit = id === null ? null : await store.findCompanyById(id);
        if (!unit || !unit.active) return void res.status(404).json({ error: '找不到该合作单位，或已停用。' });
        const codes = await store.createRedeemBatch({
          companyId: unit.id,
          months,
          quantity,
          createdBy: req.admin!.adminUserId,
          generate: () => generateCode(max => crypto.randomInt(max)),
        });
        res.json({ codes });
      } catch (err: any) {
        console.error('[Admin] create unit batch failed:', err.message);
        res.status(500).json({ error: '产生兑换码失败。' });
      }
    });

    const myUnitId = (req: AuthedRequest, res: express.Response): number | null => {
      const identity = req.admin!;
      if (identity.role === 'company_member') return identity.companyId;
      res.status(403).json({ error: '只有单位管理者帐号有「本单位兑换码」。', code: 'FORBIDDEN' });
      return null;
    };

    serviceRelationsCodes.get('/unit/codes', async (req: AuthedRequest, res) => {
      const id = myUnitId(req, res);
      if (id === null) return;
      try {
        res.json({ codes: await store.listUnitRedeemCodes(id) });
      } catch (err: any) {
        console.error('[Admin] list unit codes failed:', err.message);
        res.status(500).json({ error: '读取兑换码失败。' });
      }
    });

    serviceRelationsCodes.get('/unit/codes.csv', async (req: AuthedRequest, res) => {
      const id = myUnitId(req, res);
      if (id === null) return;
      try {
        sendCodesCsv(res, await store.listUnitRedeemCodes(id), '本单位未用兑换码.csv');
      } catch (err: any) {
        console.error('[Admin] export unit codes failed:', err.message);
        res.status(500).json({ error: '导出兑换码失败。' });
      }
    });

    const myReferrerId = (req: AuthedRequest, res: express.Response): number | null => {
      const identity = req.admin!;
      if (identity.role === 'referrer') return identity.referrerId;
      // 個人治療師單位的帳號（#117）：單位管理者，同時是推薦人。
      if (identity.role === 'company_member' && identity.referrerId !== undefined) return identity.referrerId;
      res.status(403).json({ error: '只有推荐人帐号有「我的兑换码」。', code: 'FORBIDDEN' });
      return null;
    };

    router.get('/referrer/codes', async (req: AuthedRequest, res) => {
      const id = myReferrerId(req, res);
      if (id === null) return;
      try {
        res.json({ codes: await store.listRedeemCodes(id) });
      } catch (err: any) {
        console.error('[Admin] list my codes failed:', err.message);
        res.status(500).json({ error: '读取兑换码失败。' });
      }
    });

    // ── 代填（#112）：只有推薦人；推薦人編號與合作公司取自工作階段與資料庫，不收請求參數 ──
    const myReferrer = async (req: AuthedRequest, res: express.Response) => {
      const id = myReferrerId(req, res);
      if (id === null) return null;
      const referrer = await store.findReferrer(id);
      if (!referrer || !referrer.active) {
        res.status(403).json({ error: '推荐人帐号已停用。', code: 'FORBIDDEN' });
        return null;
      }
      return referrer;
    };

    /**
     * 服務關係開關開著（#124）：代填的人是推薦人（含個人治療師帳號）或單位管理者，單位取自資料庫；
     * 推薦人還沒有單位（遷移前）不能代填。關著不走這裡（照舊只有推薦人，`myReferrer`）。
     */
    const myProxyParty = async (req: AuthedRequest, res: express.Response): Promise<ProxyParty | null> => {
      const identity = req.admin!;
      if (identity.role === 'company_member' && identity.referrerId === undefined) {
        const unit = await store.findCompanyById(identity.companyId);
        if (!unit || !unit.active) {
          res.status(403).json({ error: '合作单位已停用。', code: 'FORBIDDEN' });
          return null;
        }
        return { kind: 'unit', companyId: unit.id };
      }
      const referrer = await myReferrer(req, res);
      if (!referrer) return null;
      if (referrer.companyId === null) {
        res.status(403).json({ error: '推荐人还没有所属单位，暂时不能代填。', code: 'FORBIDDEN' });
        return null;
      }
      return { kind: 'referrer', referrerId: referrer.id, companyId: referrer.companyId };
    };
    const OTHER_SERVED = { error: '这位家长由其他老师或单位服务', code: 'OTHER_REFERRER' };
    // 使用者 2026-11-23：要有兌換碼才能代填（第一次代填一位家長扣一組同月數的未用碼），沒有就擋下，不再自動產碼。
    const noFreeCode = (months: number) => ({
      error: `你手上没有 ${months} 个月的未用兑换码，请先向森心康申请兑换码再代填。`,
      code: 'NO_FREE_CODE',
    });

    // 代填簡訊（使用者 2026-11-24，`PROXY_SMS`）：先佔一列紀錄再送。任何錯都收成 failed。
    const smsInfo = (party: ProxyParty, status: ProxySmsStatus): ProxySmsInfo => ({ status, entryPath: entryPathOf(entryCodeOf(party)) });
    const deliverProxySms = async (party: ProxyParty, userId: number, phone: string, adminUserId: number): Promise<ProxySmsInfo> => {
      const sms = hooks.proxySms!;
      try {
        if (!sms.ready()) return smsInfo(party, 'not_ready');
        const id = await sms.reserve(userId, adminUserId);
        if (id === null) return smsInfo(party, 'cooldown');
        const result = await sms.send(phone, entryCodeOf(party));
        await sms.finish(id, result.ok, result.detail).catch(err => console.error('[Admin] proxy sms log failed:', err.message));
        return smsInfo(party, result.ok ? 'sent' : 'failed');
      } catch (err: any) {
        console.error('[Admin] proxy sms failed:', err.message);
        return smsInfo(party, 'failed');
      }
    };

    if (hooks.proxySms && shape.serviceRelations) {
      // 重發：只能寄給自己名下、被代填過的家長。
      router.post('/referrer/proxy/sms', async (req: AuthedRequest, res) => {
        try {
          const party = await myProxyParty(req, res);
          if (!party) return;
          const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
          if (!/^1\d{10}$/.test(phone)) return void res.status(400).json({ error: '请填写 11 位手机号。' });
          const userId = await store.proxySmsTarget(party, phone);
          if (userId === null) return void res.status(404).json({ error: '找不到由你代填过的这位家长。' });
          res.json({ sms: await deliverProxySms(party, userId, phone, req.admin!.adminUserId) });
        } catch (err: any) {
          console.error('[Admin] proxy sms resend failed:', err.message);
          res.status(500).json({ error: '发送失败，请再试一次。' });
        }
      });
    }

    router.post('/referrer/proxy/lookup', async (req: AuthedRequest, res) => {
      try {
        if (shape.serviceRelations) {
          const party = await myProxyParty(req, res);
          if (!party) return;
          const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
          if (!/^1\d{10}$/.test(phone)) return void res.status(400).json({ error: '请填写 11 位手机号。' });
          const found = await store.proxyLookupServed(party, phone);
          if (found.status === 'other') return void res.status(409).json(OTHER_SERVED);
          const canSend = found.status === 'mine' && hooks.proxySms && (await store.proxySmsTarget(party, phone)) !== null;
          return void res.json({ ...found, ...(canSend ? { sms: smsInfo(party, 'not_sent') } : {}) });
        }
        const referrer = await myReferrer(req, res);
        if (!referrer) return;
        const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
        if (!/^1\d{10}$/.test(phone)) return void res.status(400).json({ error: '请填写 11 位手机号。' });
        const found = await store.proxyLookup(referrer, phone);
        if (found.status === 'other') return void res.status(409).json({ error: '这位家长已由其他推荐人服务', code: 'OTHER_REFERRER' });
        res.json(found);
      } catch (err: any) {
        console.error('[Admin] proxy lookup failed:', err.message);
        res.status(500).json({ error: '查询家长失败。' });
      }
    });

    router.post('/referrer/proxy', async (req: AuthedRequest, res) => {
      try {
        const party = shape.serviceRelations ? await myProxyParty(req, res) : null;
        if (shape.serviceRelations && !party) return;
        const referrer = party ? null : await myReferrer(req, res);
        if (!party && !referrer) return;
        const now = new Date();
        const input = readProxyInput(req.body, now);
        if ('error' in input) return void res.status(400).json({ error: input.error });
        const ageMonth = calculateAgeMonth(input.child.birthDate, now)!;
        const findings = proxyFindings({ colors: input.colors, tags: input.tags, ageMonth, sex: input.child.gender, now });
        if (party) {
          const served = await store.proxyFillServed(party, req.admin!.adminUserId, {
            phone: input.phone,
            child: { ...input.child, ageMonth },
            findings: findings as unknown as { rulesVersion: string; toolkitVersion: string } & Record<string, unknown>,
            months: input.months,
            today: calendarDateOf(now),
            generateCode: () => generateCode(max => crypto.randomInt(max)),
          });
          if (!served.ok) return void res.status(409).json(served.reason === 'no_code' ? noFreeCode(input.months) : OTHER_SERVED);
          // 代填已經寫好：簡訊怎樣都不讓它變成失敗。再代填（沒扣碼）不自動寄。
          const sms = !hooks.proxySms
            ? null
            : served.consumedCodeId !== null
              ? await deliverProxySms(party, served.userId, input.phone, req.admin!.adminUserId)
              : smsInfo(party, 'not_sent');
          return void res.json({ ok: true, consumedCode: served.consumedCodeId !== null, ...(sms ? { sms } : {}) });
        }
        if (!referrer) return;
        const result = await store.proxyFill(
          { id: referrer.id, companyId: referrer.companyId, adminUserId: referrer.adminUserId },
          {
            phone: input.phone,
            child: { ...input.child, ageMonth },
            findings: findings as unknown as { rulesVersion: string; toolkitVersion: string } & Record<string, unknown>,
            months: input.months,
            today: calendarDateOf(now),
            generateCode: () => generateCode(max => crypto.randomInt(max)),
          }
        );
        if (!result.ok) return void res.status(409).json(result.reason === 'no_code' ? noFreeCode(input.months) : { error: '这位家长已由其他推荐人服务', code: 'OTHER_REFERRER' });
        res.json({ ok: true, consumedCode: result.consumedCodeId !== null });
      } catch (err: any) {
        console.error('[Admin] proxy fill failed:', err.message);
        res.status(500).json({ error: '代填失败，请再试一次。' });
      }
    });

    router.get('/referrer/codes.csv', async (req: AuthedRequest, res) => {
      const id = myReferrerId(req, res);
      if (id === null) return;
      try {
        sendCodesCsv(res, await store.listRedeemCodes(id), '我的未用兑换码.csv');
      } catch (err: any) {
        console.error('[Admin] export my codes failed:', err.message);
        res.status(500).json({ error: '导出兑换码失败。' });
      }
    });
  }

  router.post('/admin-users/:id/active', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const id = Number(req.params.id);
    const active = req.body?.active === true;
    if (!Number.isInteger(id)) {
      res.status(404).json({ error: '找不到该后台帐号。' });
      return;
    }
    // 停用自己會把自己鎖在門外，而且沒有第二個人能救 —— 直接擋下。
    if (id === req.admin!.adminUserId && !active) {
      res.status(400).json({ error: '不能停用自己的帐号。' });
      return;
    }
    const affected = await store.setAdminUserActive(id, active);
    if (affected === 0) {
      res.status(404).json({ error: '找不到该后台帐号。' });
      return;
    }
    res.json({ ok: true });
  });

  // ── B→A 交接的邀請簡訊（ADR-0009；使用者 2026-09-28：後台一次發送）──
  //
  // 只有專案 B（`multiCompanyOnly`）、只有全域管理員（ADR：合作公司帳號看不到），而且只發給**當下視野**裡的家長 ——
  // 查詢與寫入都經過公司條件，換一個 id 也發不到視野外。誰能收到照 `inviteStatus` 再判一次（畫面上的勾選不算數）：
  // 有手機號、做過 T1、還沒到過 A、7 天內沒收過。連結不過期（見 `src/handoff/core.ts`）。
  multiCompanyOnly.get('/handoff-invites/config', (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    if (!hooks.handoffInvite) {
      res.json({ enabled: false });
      return;
    }
    res.json({ enabled: true, ...hooks.handoffInvite.channel() });
  });

  multiCompanyOnly.post('/handoff-invites', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const invite = hooks.handoffInvite;
    if (!invite) {
      res.status(404).json({ error: '交接功能没有开启（HANDOFF_SECRET），不能发邀请。', code: 'HANDOFF_DISABLED' });
      return;
    }
    const condition = withScope(req, res);
    if (!condition) return;
    const raw = req.body?.userIds;
    if (
      !Array.isArray(raw) || raw.length === 0 || raw.length > INVITE_BATCH_MAX ||
      !raw.every(id => Number.isSafeInteger(id) && id > 0)
    ) {
      res.status(400).json({ error: `userIds 要是 1–${INVITE_BATCH_MAX} 个家长 id。` });
      return;
    }
    const channel = invite.channel();
    if (!channel.ready) {
      res.status(503).json({
        error: `邀请简讯还不能发：缺少 ${channel.missing.join('、')}（范本要先在阿里云审核通过）。`,
        code: 'INVITE_CHANNEL_NOT_READY',
      });
      return;
    }
    const ids = [...new Set(raw as number[])];
    const report: HandoffInviteReport = { sent: [], skipped: [], failed: [] };
    try {
      const targets = new Map((await store.listInviteTargets(condition, ids)).map(t => [t.id, t]));
      const now = new Date();
      for (const userId of ids) {
        const target = targets.get(userId);
        // 視野外與不存在回同一個原因 —— 同詳情路由，不當「這個 id 存在嗎」的查詢機。
        if (!target) {
          report.skipped.push({ userId, reason: 'not_found' });
          continue;
        }
        const status = inviteStatus(target, now);
        if (status !== 'eligible') {
          report.skipped.push({ userId, reason: status });
          continue;
        }
        const { code, hash } = generateHandoffCode();
        const codeId = await store.createInviteCode(condition, { userId, codeHash: hash, consentVersion: invite.consentVersion });
        if (codeId === null) {
          report.skipped.push({ userId, reason: 'not_found' });
          continue;
        }
        const delivery = await invite.send(target.phone!, code);
        await store.recordInvite(condition, {
          userId,
          codeId,
          adminUserId: req.admin!.adminUserId,
          status: delivery.ok ? 'sent' : 'failed',
          detail: delivery.ok ? null : delivery.detail,
        });
        if (delivery.ok) report.sent.push(userId);
        else report.failed.push({ userId, detail: delivery.detail });
      }
    } catch (err: any) {
      // 已經送出去的那幾則照樣回報：回 500 會讓人以為一則都沒送而整批重送。
      console.error('[Admin] handoff invites failed:', err.message);
      res.status(500).json({ error: '发送中途失败，下面是已经处理的部分；请重新整理列表再看一次。', ...report });
      return;
    }
    console.log(
      `[Admin] handoff invites by ${req.admin?.email ?? 'unknown'}: sent ${report.sent.length}, ` +
        `skipped ${report.skipped.length}, failed ${report.failed.length}`,
    );
    res.json(report);
  });

  /**
   * 跨公司彙總：只回統計數字，不回任何個別家長。
   *
   * 專案 A 不掛載：一家公司都沒有，「跨公司」沒有東西可跨。
   */
  multiCompanyOnly.get('/summary', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      res.json({ summary: await store.summaryByCompany() });
    } catch (err: any) {
      console.error('[Admin] summary failed:', err.message);
      res.status(500).json({ error: '读取汇总失败。' });
    }
  });

  // ── 活動庫標記頁（#62，規格 v2 §7.4）──
  //
  // 活動不是家長資料，因此這兩支**不經過 `withScope`** —— 沒有一位家長的資料會從
  // 這裡出去，硬套一個公司條件只會讓人以為活動分公司。但它們仍然限定全域管理員：
  // 活動是森心康的干預內容，合作公司不維護它，而專案 B 根本沒有深度評估。少了
  // `requireGlobal`，一家合作公司就能改掉所有孩子每週拿到的訓練。
  //
  // 只有列表與局部更新，**沒有新增、沒有刪除**：300 支由種子寫入，之後新增走遷移；
  // 不再用的活動只停用（ADR-0005）。PATCH 而不是 PUT 的理由見 `readActivityPatch`。

  router.get('/activities', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      res.json({ activities: await store.listActivities() });
    } catch (err: any) {
      console.error('[Admin] listActivities failed:', err.message);
      // 讀取失敗與「一支都沒有」必須分得開：沒跑遷移會被看成「活動庫是空的」。
      res.status(500).json({ error: '读取活动库失败。' });
    }
  });

  router.patch('/activities/:id', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    const id = String(req.params.id);
    // 編號的格式沿用種子：'A017'（VARCHAR(8)）。格式不對就是找不到，不必問資料庫。
    if (!ACTIVITY_ID_PATTERN.test(id)) {
      res.status(404).json({ error: '找不到该活动。' });
      return;
    }
    const parsed = readActivityPatch(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    try {
      const activity = await store.updateActivity(id, parsed.patch);
      if (!activity) {
        res.status(404).json({ error: '找不到该活动。' });
        return;
      }
      // 回整支更新後的活動：畫面直接換掉列表裡那一列，四個進度數字跟著變，不必重抓 300 支。
      res.json({ activity });
    } catch (err: any) {
      console.error('[Admin] updateActivity failed:', err.message);
      res.status(500).json({ error: '更新活动失败。' });
    }
  });

  // ── 上傳示範片與封面（使用者 2026-10-08；`src/admin/activityMedia.ts`）──
  //
  // 權限與 PATCH 相同（全域管理員）。只更新已有的活動：先確認編號在活動庫裡，才收檔案 ——
  // 檔名由編號決定，認不得的編號一個位元組都不寫。寫完把網址（帶版本）與片長寫進活動庫，回整支活動。
  // 只在專案 A 註冊（`activityMediaDir`）。
  const mediaDir = hooks.activityMediaDir;
  const uploadActivityMedia = (kind: MediaKind) => async (req: AuthedRequest, res: express.Response) => {
    if (!requireGlobal(req, res)) {
      req.resume();
      return;
    }
    const id = String(req.params.id);
    const seconds = kind === 'video' ? readSeconds(req.query.seconds) : null;
    if (seconds === undefined) {
      req.resume();
      res.status(400).json({ error: '片长不对（要 1–3600 秒的整数）。' });
      return;
    }
    try {
      if (!ACTIVITY_ID_PATTERN.test(id) || !(await store.listActivities()).some(a => a.id === id)) {
        req.resume();
        res.status(404).json({ error: '找不到该活动。' });
        return;
      }
      const saved = await saveActivityMedia(req, req.headers['content-type'], mediaDir!, id, kind);
      if (!saved.ok) {
        res.status(saved.status).json({ error: saved.error });
        return;
      }
      const url = mediaUrlOf(id, kind, Date.now());
      const activity = await store.updateActivity(
        id,
        kind === 'video' ? { videoUrl: url, videoSeconds: seconds } : { posterUrl: url },
      );
      if (!activity) {
        res.status(404).json({ error: '找不到该活动。' });
        return;
      }
      res.json({ activity });
    } catch (err: any) {
      console.error(`[Admin] upload ${kind} ${id} failed:`, err.message);
      res.status(500).json({ error: kind === 'video' ? '上传示范片失败，请再试一次。' : '上传封面失败，请再试一次。' });
    }
  };
  // 分解步驟的配圖（使用者 2026-10-21）：`PUT /activities/:id/steps/:n/image`，n 從 1 起、要在這支活動的步驟數之內。
  // 存成 `<編號>-s<n>.jpg`，網址寫回那一步的 `imageUrl`，其他步驟一個字都不動。
  const uploadStepImage = async (req: AuthedRequest, res: express.Response) => {
    if (!requireGlobal(req, res)) {
      req.resume();
      return;
    }
    const id = String(req.params.id);
    const n = /^\d{1,2}$/.test(String(req.params.n)) ? Number(req.params.n) : NaN;
    try {
      const activity = ACTIVITY_ID_PATTERN.test(id) ? (await store.listActivities()).find(a => a.id === id) : undefined;
      if (!activity) {
        req.resume();
        res.status(404).json({ error: '找不到该活动。' });
        return;
      }
      if (!(n >= 1 && n <= activity.steps.length)) {
        req.resume();
        res.status(400).json({ error: `这支活动只有 ${activity.steps.length} 步。` });
        return;
      }
      const stem = stepImageStem(id, n);
      const saved = await saveActivityMedia(req, req.headers['content-type'], mediaDir!, stem, 'step');
      if (!saved.ok) {
        res.status(saved.status).json({ error: saved.error });
        return;
      }
      const url = mediaUrlOf(stem, 'step', Date.now());
      const steps = activity.steps.map((s, i) => (i === n - 1 ? { ...s, imageUrl: url } : s));
      const updated = await store.updateActivity(id, { steps });
      if (!updated) {
        res.status(404).json({ error: '找不到该活动。' });
        return;
      }
      res.json({ activity: updated });
    } catch (err: any) {
      console.error(`[Admin] upload step image ${id}#${n} failed:`, err.message);
      res.status(500).json({ error: '上传步骤图失败，请再试一次。' });
    }
  };
  if (mediaDir) {
    router.put('/activities/:id/video', uploadActivityMedia('video'));
    router.put('/activities/:id/poster', uploadActivityMedia('poster'));
    router.put('/activities/:id/steps/:n/image', uploadStepImage);
  }

  // ── 企業微信客服二維碼（使用者 2026-11-10；`src/wecomQr/store.ts`）──
  //
  // 全域管理員才碰得到，畫在「合作公司」分頁：一張預設＋每家公司各一張（選填）。上傳＝請求本體就是圖（同首頁素材），
  // 檔名由伺服器決定；DELETE 拿掉，回到上一層。
  const wecomDir = hooks.wecomQrDir;
  if (wecomDir) {
    const keyOf = async (raw: string): Promise<WecomQrKey | null> => {
      if (raw === 'default') return 'default';
      if (!/^\d{1,9}$/.test(raw)) return null;
      const company = await store.findCompanyById(Number(raw));
      return company && company.active ? { companyId: company.id } : null;
    };
    /** 清單只留啟用中公司的；停用或已不存在的公司，檔案順手清掉（`listWecomQrs` 的 `keepCompanyIds`）。 */
    const listActiveWecomQrs = async () =>
      listWecomQrs(wecomDir, new Set((await store.listCompanies()).filter(c => c.active).map(c => c.id)));
    router.get('/wecom-qr', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        res.json(await listActiveWecomQrs());
      } catch (err: any) {
        console.error('[Admin] list wecom qr failed:', err.message);
        res.status(500).json({ error: '读取二维码失败。' });
      }
    });
    router.put('/wecom-qr/:key', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) { req.resume(); return; }
      try {
        const key = await keyOf(String(req.params.key));
        if (!key) {
          req.resume();
          res.status(404).json({ error: '找不到这家公司。' });
          return;
        }
        const saved = await saveWecomQr(req, req.headers['content-type'], wecomDir, key);
        if (!saved.ok) {
          res.status(saved.status).json({ error: saved.error });
          return;
        }
        res.json(await listActiveWecomQrs());
      } catch (err: any) {
        console.error('[Admin] upload wecom qr failed:', err.message);
        res.status(500).json({ error: '上传二维码失败，请再试一次。' });
      }
    });
    router.delete('/wecom-qr/:key', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        const key = await keyOf(String(req.params.key));
        if (!key) {
          res.status(404).json({ error: '找不到这家公司。' });
          return;
        }
        await removeWecomQr(wecomDir, key);
        res.json(await listActiveWecomQrs());
      } catch (err: any) {
        console.error('[Admin] remove wecom qr failed:', err.message);
        res.status(500).json({ error: '移除二维码失败。' });
      }
    });
  }

  // ── 首頁素材（客戶 10/22，#87／#88；`src/homeMedia/shape.ts`）──
  //
  // 全域管理員才碰得到（全站一套，不屬於任何一家合作公司）。新增＝上傳一個檔（請求本體就是檔案，同示範片），
  // 檔名由伺服器決定；連結、排序、啟用走 PATCH；短片的封面另一支（後台瀏覽器抽一格）。
  // 刪除（使用者 2026-11-23）：刪那一列，盡力刪檔與封面（`src/homeMedia/files.ts`，只動 `home/` 裡面的檔）。
  const homeDir = hooks.homeMediaDir;
  if (homeDir) {
    const homeFolder = path.join(homeDir, 'home');
    const isJpg = (h: Buffer) => h.length >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
    const isPng = (h: Buffer) => h.length >= 4 && h[0] === 0x89 && h.subarray(1, 4).toString('latin1') === 'PNG';
    const homeSpec = (kind: HomeMediaKind): UploadSpec => kind === 'video'
      ? { types: { 'video/mp4': 'mp4' }, max: MAX_HOME_VIDEO_BYTES, looksRight: h => looksLike('video', h), what: '短片', wrongType: '短片只收 mp4 档。', wrongContent: '这个档案不是 mp4 影片。' }
      : { types: { 'image/jpeg': 'jpg', 'image/png': 'png' }, max: MAX_HOME_IMAGE_BYTES, looksRight: (h, ext) => (ext === 'png' ? isPng(h) : isJpg(h)), what: '图片', wrongType: '图片只收 jpg 或 png。', wrongContent: '这个档案不是 jpg／png 图。' };
    const homeUrl = (file: string) => `/media/home/${file}?v=${Date.now()}`;
    const homeSlots = hooks.homeMediaSlots ?? HOME_MEDIA_SLOTS_A;
    // 檔名的開頭：廣告不叫 `ad-…`（瀏覽器的廣告攔截外掛照網址擋，圖會載不出來）。
    const fileStem = (slot: HomeMediaSlot) => (slot === 'ad' ? 'promo' : slot);

    router.get('/home-media', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        // `slots`：後台照它畫區塊（A 與篩查系統開的槽位不一樣）。
        res.json({ items: (await store.listHomeMedia()).filter(i => homeSlots.includes(i.slot)), slots: homeSlots });
      } catch (err: any) {
        console.error('[Admin] listHomeMedia failed:', err.message);
        res.status(500).json({ error: '读取首页素材失败。' });
      }
    });

    // `POST /home-media?slot=banner|splash|card_t1|card_training|card_plan|card_report|card_t2|login|ad&kind=image|video`，本體是檔案。
    // 廣告（`ad`，ADR-0024）可以帶 `company=<合作公司 id>`：那一家自己的廣告；不帶＝預設廣告。
    router.post('/home-media', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) { req.resume(); return; }
      const slot = req.query.slot;
      const kind = req.query.kind;
      if (!isHomeMediaSlot(slot) || (kind !== 'image' && kind !== 'video')) {
        req.resume();
        res.status(400).json({ error: '要指定位置（开屏／轮播／首页卡片）与种类（图片／短片）。' });
        return;
      }
      if (!homeSlots.includes(slot)) {
        req.resume();
        res.status(400).json({ error: '这个系统没有这个位置。' });
        return;
      }
      // 首頁卡片（11/03 第 7 頁）、登入頁的圖與廣告（12/21）只收圖片。
      if (IMAGE_ONLY_SLOTS.includes(slot) && kind !== 'image') {
        req.resume();
        res.status(400).json({ error: slot === 'login' || slot === 'ad' ? '这个位置只收图片（jpg／png）。' : '卡片的图只收图片（jpg／png）。' });
        return;
      }
      // 給哪一家合作公司（只有廣告）：由全域管理員指定「這張廣告給誰看」，不是視野 —— 這張表沒有家長資料。
      const rawCompany = req.query.company;
      if (rawCompany !== undefined && slot !== 'ad') {
        req.resume();
        res.status(400).json({ error: '只有广告可以指定合作公司。' });
        return;
      }
      let adCompanyId: number | null = null;
      if (rawCompany !== undefined) {
        const wanted = typeof rawCompany === 'string' && /^\d{1,9}$/.test(rawCompany) ? Number(rawCompany) : NaN;
        let known = false;
        try {
          known = Number.isInteger(wanted) && (await store.listCompanies()).some(c => c.id === wanted);
        } catch (err: any) {
          req.resume();
          console.error('[Admin] upload home media: listCompanies failed:', err.message);
          res.status(500).json({ error: '上传素材失败，请再试一次。' });
          return;
        }
        if (!known) {
          req.resume();
          res.status(400).json({ error: '找不到这一家合作公司。' });
          return;
        }
        adCompanyId = wanted;
      }
      try {
        const stem = `${fileStem(slot)}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        const saved = await saveUpload(req, req.headers['content-type'], homeFolder, stem, homeSpec(kind));
        if (!saved.ok) {
          res.status(saved.status).json({ error: saved.error });
          return;
        }
        const item = await store.createHomeMedia({ slot, kind, url: homeUrl(`${stem}.${saved.ext}`), link: null, ...(adCompanyId !== null ? { companyId: adCompanyId } : {}) });
        res.json({ item });
      } catch (err: any) {
        console.error('[Admin] upload home media failed:', err.message);
        res.status(500).json({ error: '上传素材失败，请再试一次。' });
      }
    });

    // 短片的封面（jpg，同示範片封面的規則）。
    router.put('/home-media/:id/poster', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) { req.resume(); return; }
      const id = /^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : NaN;
      try {
        const item = Number.isInteger(id) ? await store.findHomeMedia(id) : null;
        if (!item || item.kind !== 'video') {
          req.resume();
          res.status(404).json({ error: '找不到这一支短片。' });
          return;
        }
        const stem = `poster-${id}-${crypto.randomBytes(4).toString('hex')}`;
        const saved = await saveUpload(req, req.headers['content-type'], homeFolder, stem, {
          types: { 'image/jpeg': 'jpg' }, max: MAX_POSTER_BYTES, looksRight: isJpg, what: '封面', wrongType: '封面只收 jpg 图。', wrongContent: '这个档案不是 jpg 图。',
        });
        if (!saved.ok) {
          res.status(saved.status).json({ error: saved.error });
          return;
        }
        res.json({ item: await store.updateHomeMedia(id, { posterUrl: homeUrl(`${stem}.${saved.ext}`) }) });
      } catch (err: any) {
        console.error('[Admin] upload home media poster failed:', err.message);
        res.status(500).json({ error: '上传封面失败，请再试一次。' });
      }
    });

    router.delete('/home-media/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = /^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : NaN;
      try {
        const item = Number.isInteger(id) ? await store.findHomeMedia(id) : null;
        if (!item || !(await store.deleteHomeMedia(id))) { res.status(404).json({ error: '找不到这一张素材。' }); return; }
        const failed = await removeHomeMediaFiles(homeFolder, [item.url, item.posterUrl]);
        if (failed.length > 0) console.warn(`[Admin] home media ${id} deleted but files left behind: ${failed.join('; ')}`);
        res.json({ ok: true });
      } catch (err: any) {
        console.error('[Admin] deleteHomeMedia failed:', err.message);
        res.status(500).json({ error: '删除素材失败。' });
      }
    });

    // 連結、排序、啟用（帶了才改）。連結只收站內路徑或 https（`isSafeMediaLink`），`null` 清掉。
    router.patch('/home-media/:id', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const id = /^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : NaN;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const patch: { link?: string | null; sortOrder?: number; active?: boolean } = {};
      if ('link' in body) {
        if (body.link === null || body.link === '') patch.link = null;
        else if (isSafeMediaLink(body.link)) patch.link = body.link;
        else { res.status(400).json({ error: '连结只能填站内路径（/ 开头）或 https:// 网址。' }); return; }
      }
      if ('sortOrder' in body) {
        if (!Number.isInteger(body.sortOrder) || Math.abs(body.sortOrder as number) > 100000) { res.status(400).json({ error: '排序要是整数。' }); return; }
        patch.sortOrder = body.sortOrder as number;
      }
      if ('active' in body) {
        if (typeof body.active !== 'boolean') { res.status(400).json({ error: 'active 要是 true 或 false。' }); return; }
        patch.active = body.active;
      }
      try {
        const item = Number.isInteger(id) ? await store.updateHomeMedia(id, patch) : null;
        if (!item) { res.status(404).json({ error: '找不到这一张素材。' }); return; }
        res.json({ item });
      } catch (err: any) {
        console.error('[Admin] updateHomeMedia failed:', err.message);
        res.status(500).json({ error: '更新素材失败。' });
      }
    });
  }

  // ── 條款（客戶 11/03 第 14 頁，`LEGAL_DOCS`；`src/legal/`、`src/db/legalDocs.ts`）──
  //
  // 全站一套，只有全域管理員。存檔＝整份換掉；「最后更新日期」由資料庫填當下。沒有刪除、沒有歷史：
  // 改了不要求家長重新勾同意（使用者 2026-11-06）。還沒存過的那一份回 null，後台編輯器從內建條款起頭。
  if (hooks.legalDocs) {
    router.get('/legal', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      try {
        res.json(await loadLegalDocs());
      } catch (err: any) {
        console.error('[Admin] loadLegalDocs failed:', err.message);
        res.status(500).json({ error: '读取条款失败。' });
      }
    });

    router.put('/legal/:doc', async (req: AuthedRequest, res) => {
      if (!requireGlobal(req, res)) return;
      const key = req.params.doc;
      if (!isLegalDocKey(key)) {
        res.status(404).json({ error: '没有这一份条款。' });
        return;
      }
      const read = readLegalMarkdown((req.body ?? {}).markdown);
      if (!read.ok) {
        res.status(400).json({ error: read.error });
        return;
      }
      const identity = req.admin!;
      try {
        const doc = await saveLegalDoc(key, read.markdown, 'adminUserId' in identity ? identity.adminUserId : null);
        if (!doc) {
          res.status(503).json({ error: '没有资料库，条款存不进去。' });
          return;
        }
        res.json({ doc });
      } catch (err: any) {
        console.error('[Admin] saveLegalDoc failed:', err.message);
        res.status(500).json({ error: '条款存档失败，请再试一次。' });
      }
    });
  }

  // ── 批量匯入（v2.1 S25，客戶 9/21 工作單 #14）──
  //
  // 權限與 PATCH 相同。逐列獨立：壞的那一列整列不入庫，其他列照寫（工作單「非法值整行报错不入库」）。
  // 每列的檢查在 `planActivityImport`；寫入逐列呼叫 `updateActivity`（帶了才改）——一列一句 UPDATE，
  // 一列就是一個交易。仍然**不新增、不刪除**：活動庫裡沒有的編號整列退回。
  router.post('/activities/import', async (req: AuthedRequest, res) => {
    if (!requireGlobal(req, res)) return;
    let existing: Set<string>;
    try {
      existing = new Set((await store.listActivities()).map(a => a.id));
    } catch (err: any) {
      console.error('[Admin] import: listActivities failed:', err.message);
      res.status(500).json({ error: '读取活动库失败，一列都没有汇入。' });
      return;
    }
    const plan = planActivityImport(req.body, existing);
    if (!plan.ok) {
      res.status(400).json({ error: plan.error });
      return;
    }
    if (plan.dryRun) {
      const report: ActivityImportReport = { imported: plan.ready.length, failed: plan.failed, warnings: plan.warnings };
      res.json(report);
      return;
    }
    // 一列寫不進去不整份 500：前面的列已經寫了，500 會讓人以為一列都沒進去而整份重送。
    // 記進 failed，回應照樣說清楚哪幾列進去了。
    const failed = [...plan.failed];
    let imported = 0;
    for (const { row, id, patch } of plan.ready) {
      try {
        if (await store.updateActivity(id, patch)) imported++;
        else failed.push({ row, id, error: `活动库里没有「${id}」。汇入只更新已有的活动，不新增。` });
      } catch (err: any) {
        console.error(`[Admin] import: updateActivity ${id} failed:`, err.message);
        failed.push({ row, id, error: '写入失败，这一列没有汇入；请稍后重新汇入这一列。' });
      }
    }
    failed.sort((a, b) => a.row - b.row);
    const report: ActivityImportReport = { imported, failed, warnings: plan.warnings };
    res.json(report);
  });

  return router;
}
