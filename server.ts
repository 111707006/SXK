import { createRedeemLimiter } from './src/redeem/rateLimit';
import { formatCode, generateCode, normalizeCode } from './src/redeem/codes';
import { grantTestPassForUser, redeemCodeForUser } from './src/db/redeemCodes';
import { claimCouponForUser, claimTestCouponForUser, couponOfUser, type StoredCoupon } from './src/db/coupons';
import { assertDistinctTestCodes, resolveTestCode, TEST_COUPON_BATCH_NOTE, TEST_COUPON_DISCOUNT, TEST_VIP_MONTHS } from './src/redeem/testCodes';
import { loadSplitAttribution, loadSplitRates, saveSplitSnapshot } from './src/db/revenueSplit';
import * as profitSharingDb from './src/db/profitSharing';
import * as t1PayDb from './src/db/t1Pay';
import { createT1PayRouter, passT1Gate, type T1PayDeps } from './src/t1pay/routes';
import { createPayLinkRouter } from './src/t1pay/payLinkRoutes';
import { createUserQueue, openPayToken, PAY_LINK_API, payerCookie, payPagePath, sealPayToken } from './src/t1pay/payLink';
import { readT1PriceFen } from './src/t1pay/rules';
import { isH5NotOpened } from './src/payments/h5NotOpened';
import { readProfitSharingConfig, shouldFlagOrder } from './src/profitSharing/plan';
import { createProfitSharingApi, type EncryptKey } from './src/profitSharing/wechatApi';
import { runProfitSharingOnce, type RunResult } from './src/profitSharing/run';
import { resolveFeeBp, resolveSplit, type SplitSnapshot } from './src/revenueSplit/split';
import { applyCouponDiscount, couponDiscountLabel, COUPON_ALREADY_CLAIMED, COUPON_INVALID, COUPON_RATE_LIMITED, type ParentCoupon } from './src/t2/coupon';
import { isPassMonths, PASS_MONTHS } from './src/t2/trainingPass';
import { resolvePlanPrices } from './src/t2/trainingPlanPrices';
import { PLAN_BLURBS } from './src/t2/trainingPlanCopy';
import { t1OnlyFindings } from './src/t2/t1OnlySnapshot';
import { listTrainingPasses, insertTrainingPass, hasScaleT2Findings } from './src/db/trainingPasses';
import { grantTrainingPass, trainingPassState, type TrainingPassDeps, type TrainingPassState } from './src/t2/trainingPassService';
import { NON_SCALE_TOOLKITS, PROXY_TOOLKIT, T1_ONLY_TOOLKIT } from './src/t2/snapshotKinds';
import { loadAdsForCompany, loadPublicHomeMedia } from './src/db/homeMedia';
import { EMPTY_HOME_MEDIA, HOME_MEDIA_SLOTS_A, HOME_MEDIA_SLOTS_B } from './src/homeMedia/shape';
import { findWecomQr } from './src/wecomQr/store';
import { mergeStaleSave, revisionOf } from './src/utils/syncMerge';
import { loadLegalDocs } from './src/db/legalDocs';
import { EMPTY_LEGAL_DOCS } from './src/legal/shape';
import express from 'express';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
// tcb import removed - replaced with MySQL
import * as mysqlDb from './src/db/mysql';
import { isAllowedAssetUrl } from './src/utils/assetUrl';
import { createAdminRouter } from './src/admin/routes';
import { resolveServiceRelationsSwitch } from './src/serviceRelations/switch';
import { decideAttach, relationAfterConsent, resolveLinkSource, type RelationSource } from './src/serviceRelations/rules';
import {
  displayNameOf,
  readLinkSource,
  readSwitchSource,
  type ServiceSwitchPrompt,
  type SwitchSource,
} from './src/serviceRelations/switchSource';
import { developmentIndexFor, resolveDevIndexBasis } from './src/developmentIndex/basis';
import { notifyExpertBooking } from './src/notify';
import { inviteChannelStatus, proxySmsChannelReady, sendHandoffInvite, sendProxySms, sendVerificationCode } from './src/sms';
import { finishProxySms, reserveProxySms } from './src/db/proxySms';
import { parseEntryCode, resolveProxySms } from './src/serviceRelations/proxySms';
import { referrerEntryUrl } from './src/admin/units';
import { findCompanyById, findReferrer } from './src/admin/adminStore';
import { generateOutTradeNo, isValidOutTradeNo } from './src/utils/outTradeNo';
import {
  generateReportLinkToken,
  isValidReportLinkToken,
  reportLinkPath,
  resolveReportLinkBase,
} from './src/utils/reportLink';
import { renderParentExportHtml } from './src/admin/exportView';
import { renderableReportOf } from './src/utils/reportHistory';
import { readServiceType } from './src/utils/serviceTypes';
import { isValidCompanySlug } from './src/utils/companySlug';
import { headerUnitLookup } from './src/serviceRelations/headerUnit';
import { ageBandOf, latestAssessedAgeMonth } from './src/utils/ageBandDrift';
import { calculateAgeMonth } from './src/utils/dateUtils';
import { planT2 } from './src/t2/routing';
import { entranceState, t1FlagsFromScores } from './src/t2/entrance';
import { promoFromV2, promoFromV3 } from './src/t2/entrancePromo';
import { t2PriceFor } from './src/t2/pricing';
import { scoreTool } from './src/t2/scoring';
import { buildT2Findings, latestCompleteResults } from './src/t2/findings';
import { readToolSubmission, refusalToHttp, toolBands } from './src/t2/toolResults';
import { ageKeyOf, matchWeeklyActivities } from './src/t2/activityMatch';
import type { WeeklyActivities } from './src/t2/activityMatch';
import { calendarDateOf, isCalendarDate, weekEndOf, weekStartOf } from './src/t2/weeks';
import { planPosition } from './src/t2/trainingPlan';
import { createT2LibraryRouter } from './src/t2/libraryRoutes';
import { createMallRouter } from './src/mall/routes';
import { listActiveMallProducts } from './src/db/mallProducts';
import { buildSmartGoals } from './src/t2/goals';
import { createPracticeRouter } from './src/t2/practiceRoutes';
import { ICS_LINK_PARAM, createIcsLinkToken, readIcsLinkToken } from './src/t2/icsLink';
import { generateProse, generateProseV3 } from './src/t2/report';
import type { T2ReportInput } from './src/t2/report';
import * as t2Store from './src/db/t2ToolResults';
import * as t2StoreV3 from './src/db/t2ToolResultsV3';
import * as t2FindingsStore from './src/db/t2Findings';
import * as t2WeeklyStore from './src/db/t2WeeklyPlans';
import * as t2PeriodStore from './src/db/t2TrainingPeriods';
import type { TrainingPeriodRecord } from './src/db/t2TrainingPeriods';
import { listCheckins as listT2Checkins } from './src/db/t2Checkins';
import { assertPushChildTagsSwitch, assertPushManualAgeSwitch, assertPushTagsSwitch, planPeriod } from './src/t2/trainingPush';
import { childTagsOf } from './src/t2/childTagsV3';
import { periodForWeek, periodPosition, periodSheetOf, reportActivitiesOf, t1ScoresOf, weeklyActivitiesOf } from './src/t2/trainingPeriodService';
import type { PeriodContext, PeriodDeps } from './src/t2/trainingPeriodService';
import { listActivityLibrary } from './src/db/t2Activities';
import type { ChildSnapshot, ToolResultRecord } from './src/db/t2ToolResults';
import type { ToolResultRecordV3 } from './src/db/t2ToolResultsV3';
import { readV3Submission, scoreToolV3, type ToolResultV3, type V3ChildContext } from './src/t2/kitv3/submit';
import { TOOLKIT_VERSION_V3 } from './src/t2/kitv3/types';
import { assertV3Switches, buildFindingsV3, isFindingsV3, recentResultsV3 } from './src/t2/findingsV3';
import { scaleDetailEntriesOf } from './src/t2/scaleDetailEntries';
import { resolveNextSteps } from './src/t2/nextSteps';
import { REPORT_NOTICE_KINDS, parentPlanV3, runRecommendation } from './src/t2/recommend/parentPlan';
import { correctedAgeMonth } from './src/t2/recommend/input';
import { RECOMMEND_CONFIG } from './src/t2/recommend/config';
import type { FindingsRecord } from './src/db/t2Findings';
import type { WeeklyPlanRecord } from './src/db/t2WeeklyPlans';
import { DIMENSION_CODES } from './src/t2/types';
import type { Activity, DimensionCode, T2Findings } from './src/t2/types';
import qrcode from 'qrcode-generator';
import * as wechatPay from './src/wechatPay';
import { PlatformCertStore } from './src/wechatPlatformCerts';
import { buildAuthorizeUrl, callbackOrigin, exchangeCodeForOpenid, loadOauthConfig, readOauthState, safeReturnPath, signOauthState } from './src/wechatOauth';
import { findOpenid, saveOpenid } from './src/db/wechatOpenids';
import { DIMENSIONS_DATA } from './src/data';
import type { UnlockScope } from './src/types';
import { PARENT_WORDING_CLAUSE } from './src/utils/parentWording';
import { assertT1ReportSwitches, generateT1Report, t1ReportInputOf } from './src/t1report/report';
import { generateT1ReportEn } from './src/t1report/en';
import { generateLegacyFallbackReport } from './src/t1report/legacy';
import { BRAND_FONT_DIR, BRAND_FONT_LINK_TAG, BRAND_FONT_STACK } from './src/brandFont';
import { createMediaProxy, resolveMediaUpstream } from './src/mediaProxy';
import { resolveDemoLoginCode } from './src/demoLogin';
import { isReviewPhone, resolveReviewLogin } from './src/reviewLogin';
import { pickPhoneAccount } from './src/phoneIdentity';
import { buildVerificationMail, sendVerificationMail } from './src/mail';
import { maskEmail, normalizeEmail } from './src/utils/emailAddress';
import { handoffInviteUrl, resolveHandoffSourceConfig, resolveHandoffTargetConfig } from './src/handoff/core';
import { SINGLE_FORM_PER_DIMENSION, singleFormPlan } from './src/t2/interimPlan';
import { isTrainingPath, resolveTrainingPriceFen } from './src/t2/trainingGate';
import { createHandoffSourceRouter, createHandoffTargetRouter, type ParentData as HandoffParentData } from './src/handoff/routes';
import { createHandoffCode, recordHandoffImport, redeemHandoffCode } from './src/db/handoffs';
import { resolveSsoSourceConfig, resolveSsoTargetConfig } from './src/sso/core';
import { createSsoSourceRouter, createSsoTargetRouter } from './src/sso/routes';
import { createSsoCode, redeemSsoCode } from './src/db/ssoCodes';
import { resolveFitnessConfig, resolveFitnessPrices } from './src/fitness/core';
import { createFitnessPartnerRouter, createFitnessRouter, type FitnessDeps } from './src/fitness/routes';
import { createFitnessPayment, grantPaidFitness } from './src/fitness/order';
import * as fitnessDb from './src/db/fitness';
import axios from 'axios';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import {
  CSP_REPORT_PATH,
  clientPageCspDirectives,
  cspDirectives,
  cspHeaderName,
  cspHeaderValue,
  readCspMode,
  summariseCspReport,
} from './src/security/csp';
import { isPrivateDistPath, spaFallbackVerdict } from './src/security/staticGuard';
import { checkPaidOrder, type PaidOrderFacts } from './src/payments/paidOrderCheck';
import { readReconcileMinutes, reconcilePendingOnce, type RemoteOrder } from './src/payments/reconcile';
import { OPEN_ORDER_MINUTES, resolveOpenOrders, type PayChannelName } from './src/payments/openOrders';
import * as alipay from './src/alipay';
import { Alerter, readAlertWebhook, wecomSender } from './src/alerts';
import helmet from 'helmet';
import { LLMClient, Config } from 'coze-coding-dev-sdk';
import { adhdRouteVerdict } from './src/adhd/routeGate';
import { buildPageFiles, readBuiltPageFiles } from './src/adhd/pageFiles';
import { readFileSync } from 'node:fs';
import { ADULT_PAGES, documentTitleForHost, moduleForHost } from './src/adhd/page';
import { createAdhdRouter } from './src/adhd/routes';
import * as adhdAssessments from './src/db/adhdAssessments';

dotenv.config();

const app = express();
const PORT = Number(process.env.DEPLOY_RUN_PORT || process.env.PORT) || 5000;

/**
 * 綁在哪個位址（2026-11-10 稽核）：不設＝`0.0.0.0`（照舊，Render 等平台要這個）。正式站 A、B 都在 nginx 後面，
 * 設 `127.0.0.1` 就只收本機（nginx 與 A→B 的交接都走 127.0.0.1），外面直接打 5000／5001 連不到 ——
 * 不必只靠雲端安全組那一層。只收這四個值，打錯字就起不來（安靜地退回 0.0.0.0 等於沒設）。
 */
const LISTEN_HOST = (() => {
  const raw = process.env.LISTEN_HOST?.trim();
  if (!raw) return '0.0.0.0';
  if (!['0.0.0.0', '127.0.0.1', '::', '::1'].includes(raw)) {
    throw new Error(`LISTEN_HOST="${raw}" 不认得：只收 0.0.0.0、127.0.0.1、::、::1`);
  }
  return raw;
})();

// ── Product mode (backend counterpart of src/productConfig.ts) ──
// Both must be set on a deployment; they control different halves:
//   VITE_APP_MODE  — build time, decides what the bundle renders
//   APP_MODE       — run time, decides which routes this process registers
//
// Deliberately fail-closed, mirroring resolveMode() in productConfig.ts: an
// unrecognised value kills the process instead of quietly falling back to
// 'full'. A typo that fell back would leave the tier-2/3 endpoints serving on
// the box handed to the partner company, with nothing to signal it.
//
// 'adhd' (2026-11-23, docs/specs/adhd-product-design.md) is a third product: adult ADHD screening on
// arscreen.cn. Login, partner companies and the admin centre behave as in project B; the assessment and
// report are the client's own HTML page at /assess/ (src/adhd/). Everything else is closed by the
// allow-list in src/adhd/routeGate.ts.
type AppMode = 'full' | 't1only' | 'adhd';

function resolveAppMode(raw: string | undefined): AppMode {
  if (raw === undefined || raw === '') return 'full';
  if (raw === 'full' || raw === 't1only' || raw === 'adhd') return raw;
  throw new Error(
    `APP_MODE is not recognised: ${JSON.stringify(raw)}. Only 'full' (project A), 't1only' (project B) or 'adhd' (adult ADHD) are accepted.`
  );
}

const APP_MODE = resolveAppMode(process.env.APP_MODE);

// Adult ADHD: only the allow-listed paths exist (src/adhd/routeGate.ts). Registered before every other
// route so nothing below can answer first.
if (APP_MODE === 'adhd') {
  app.use((req, res, next) => {
    if (adhdRouteVerdict(req.path) === 'pass') return next();
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
    res.status(404).end();
  });
}

/**
 * ICP 備案號 —— 給**伺服器自己吐出的那幾頁 HTML** 用的（家長掃碼帶走的報告頁、
 * 連結失效頁）。前端頁面走的是另一條路（`VITE_ICP_BEIAN`，建置期常數，
 * 見 `src/components/BeianFooter.tsx`）。
 *
 * 【為什麼是兩個變數，不是一個】
 * 這個專案**在本機建置、把產物 scp 上伺服器**（見 `deploy/README.md` 第五節）。
 * `VITE_ICP_BEIAN` 在本機 `pnpm run build` 那一刻就被寫死進前端產物，而這裡
 * 讀的是伺服器 `.env` 在**執行期**的值 —— 兩者物理上在不同機器上，共用不了。
 *
 * 所以上線時兩處都要設，值一樣：
 *   本機建置：VITE_ICP_BEIAN="沪ICP备2026009790号-3" pnpm run build
 *   伺服器 .env：ICP_BEIAN="沪ICP备2026009790号-3"
 *
 * 未設定時那幾頁不渲染備案號（與 BeianFooter 同一個約定：寧可沒有，不掛假的）。
 */
const ICP_BEIAN = process.env.ICP_BEIAN?.trim() || undefined;

// ── Demo switch: paywall on screen, no gate behind it ──
//
// For live demos of project A. The parent-facing paywall still renders (it is
// part of what gets demonstrated), but the tier-2/3 endpoints stop checking for
// an unlock and /api/unlocks reports `available: false`, which is the signal the
// frontend already uses for a skippable demo paywall (see src/utils/access.ts).
//
// This exists as its own flag rather than "just unset MYSQL_*" because the
// database also holds accounts, expert bookings and admin data — dropping it to
// open the paywall would take those down as collateral.
//
// ⚠️ While this is on, anyone who reaches the deployment gets the paid reports
// for free. It is fail-closed by default and by typo: unset, empty or '0'/'false'
// means enforced, and an unrecognised value refuses to boot rather than leaving
// the operator guessing which way it landed.
function resolvePaywallSwitch(name: string, raw: string | undefined): boolean {
  if (raw === undefined || raw === '' || raw === '0' || raw === 'false') return false;
  if (raw === '1' || raw === 'true') return true;
  throw new Error(
    `${name} is not recognised: ${JSON.stringify(raw)}. Only '1'/'true' (paywall NOT enforced) or '0'/'false' (enforced) are accepted.`
  );
}

const PAYWALL_DEMO_OPEN = resolvePaywallSwitch('PAYWALL_DEMO_OPEN', process.env.PAYWALL_DEMO_OPEN);

// ── Free period: no paywall at all（使用者 2026-10-06：微信支付還沒開通，先設成免費）──
//
// 後端閘門與展示開關一樣放行；差別在畫面。展示開關讓付費牆照樣出現、附一顆寫著「展示用」的略過鍵 ——
// 對真的家長那是一句假話。這一個讓 `/api/unlocks` 對登入的家長回 `t2: true`，前端當成已經解鎖
// （`getT2Access` → `open`），付費牆根本不畫，前端一行都不用改。
//
// 同樣 fail-closed：沒設、空字串、'0'/'false' 是收費，認不得的值起不來。微信支付接上之後拿掉這一行。
const PAYWALL_FREE = resolvePaywallSwitch('PAYWALL_FREE', process.env.PAYWALL_FREE);

// 示範片模式（使用者 2026-10-06：「正式站先 17 支即可」）：每週活動只從有示範片的活動裡挑，不看模組群與月齡
// （`src/t2/activityMatch.ts` 的 `MatchOptions.sampleOnly`）。同一套 fail-closed 解析；客戶的片子補齊後拿掉。
const TRAINING_SAMPLE_ONLY = resolvePaywallSwitch('TRAINING_SAMPLE_ONLY', process.env.TRAINING_SAMPLE_ONLY);

// 線上干預 v3 推送規則（客戶 2026-10-06《推送规则说明书》，規格 docs/specs/t2-v3-training-push-2026-10-06.md）：
// 開著時每週活動改由「一期 12 週 × 3 支」排（`src/t2/trainingPeriodService.ts`，讀寫 t2_training_periods）；
// 關著時照舊每週配 4 支（`matchWeeklyActivities`）。同一套 fail-closed 解析。要退回舊規則就設 0。
const TRAINING_PUSH_V3 = resolvePaywallSwitch('TRAINING_PUSH_V3', process.env.TRAINING_PUSH_V3);

// T2 v3 量表推薦與完整版題庫（客戶 2026-10-06《T2 量表推荐规则规格书》＋ 9/23 完整版工具包，規格
// docs/specs/t2-v3-scale-recommendation-2026-10-06.md、t2-v3-toolkit-full-edition.md）：開著時交卷收完整版
// （body 帶 `toolkitVersion: 'kit-20260923'`，`src/t2/kitv3/submit.ts`），`GET ?kit=v3` 讀完整版的作答。
// 關著時一行不動：完整版的工具代碼舊路徑不認得（400 TOOL_UNKNOWN）。同一套 fail-closed 解析。
const T2_RECOMMEND_V3 = resolvePaywallSwitch('T2_RECOMMEND_V3', process.env.T2_RECOMMEND_V3);
// 量表详解（使用者 2026-10-15，規格 docs/specs/t2-v3-scale-detail-report.md）：開著時生成完整版報告順便存每支量表的详解
//（`scaleDetails`），報告頁看快照有沒有這一欄決定畫不畫。關著＝新報告沒有這一段；舊報告照存的樣子。同一套 fail-closed 解析。
const T2_SCALE_DETAIL = resolvePaywallSwitch('T2_SCALE_DETAIL', process.env.T2_SCALE_DETAIL);
// 完整版的報告快照只有維度判定、沒有舊配對要的標籤：每週活動只能走 v3 推送規則。開一個沒開另一個 → 起不來。
// 量表详解只在完整版快照裡：開了詳解沒開完整版 → 起不來。
assertV3Switches(T2_RECOMMEND_V3, TRAINING_PUSH_V3, T2_SCALE_DETAIL);
// 報告結尾「接下来可以做什么」（規格 docs/specs/client-changes-2026-12-25-four-items.md 第 2 節）：開著時生成報告順便存結果
//（`nextSteps`），報告頁看快照有沒有這一欄。**只在專案 A**（B 設了不生效）、要同時開 `T2_RECOMMEND_V3`（否則起不來）。
const T2_NEXT_STEPS = resolveNextSteps(resolvePaywallSwitch('T2_NEXT_STEPS', process.env.T2_NEXT_STEPS), {
  projectA: APP_MODE === 'full', recommendV3: T2_RECOMMEND_V3,
});
// 推送看標籤（客戶 11/03 簡報第 26 頁，ADR-0015）：開著時新開的一期只推有示範片的活動，貼過標籤的看 `targets` 歸哪個維度、
// 月齡看 `targetMonth`；還沒貼的照舊看模組群＋手冊適齡（`src/t2/trainingPush.ts` 的 `candidatesFor`）。開著時
// `TRAINING_SAMPLE_ONLY` 對 v3 推送不再有作用。已經開了的一期照它存的規則走完。要同時開 `TRAINING_PUSH_V3`，否則起不來。
const TRAINING_PUSH_TAGS = resolvePaywallSwitch('TRAINING_PUSH_TAGS', process.env.TRAINING_PUSH_TAGS);
assertPushTagsSwitch(TRAINING_PUSH_TAGS, TRAINING_PUSH_V3);
if (TRAINING_PUSH_TAGS && TRAINING_SAMPLE_ONLY) {
  console.log('[T2] TRAINING_PUSH_TAGS=1：TRAINING_SAMPLE_ONLY 對 v3 推送不生效（標籤模式本來就只推有示範片的），可以拿掉。');
}
// 孩子的細項（ADR-0018，使用者 2026-11-19）：開著時新開的一期先從報告快照算出孩子的細項（完整版看作答、代填看治療師勾的，
// `src/t2/childTagsV3.ts`），同一個方面裡活動標籤對得上的先推，每週活動的理由句寫對上的那一個。已經開了的一期照它存的規則走完。
// 要同時開 `TRAINING_PUSH_TAGS`，否則起不來。
const TRAINING_PUSH_CHILD_TAGS = resolvePaywallSwitch('TRAINING_PUSH_CHILD_TAGS', process.env.TRAINING_PUSH_CHILD_TAGS);
assertPushChildTagsSwitch(TRAINING_PUSH_CHILD_TAGS, TRAINING_PUSH_TAGS);
// 推送用手冊適齡區間對月齡窗（ADR-0019，使用者 2026-11-21）：貼過標籤的片也看手冊寫的適齡（例如「3–8 岁」），不再只看
// `targetMonth` 那一個點；`targetMonth` 只在同一窗口內排先後。已經開了的一期照它存的規則走完。要同時開 `TRAINING_PUSH_TAGS`。
const TRAINING_PUSH_MANUAL_AGE = resolvePaywallSwitch('TRAINING_PUSH_MANUAL_AGE', process.env.TRAINING_PUSH_MANUAL_AGE);
assertPushManualAgeSwitch(TRAINING_PUSH_MANUAL_AGE, TRAINING_PUSH_TAGS);

// T1 報告改用真實資料（使用者 2026-10-08）：開著時 `/api/report` 改走 `src/t1report/`——給模型逐題作答、
// 回來先過驗證器、不過退模板；模板也照這個孩子的作答組；不再產四個儀表數字（`criticalMetrics`）。
// 報告快照帶 `version: 't1-real-1'`，畫面看快照換版（`src/t1report/shape.ts`），前端不必知道開關。
// A、B 都適用（2026-11-19 使用者把新版報告開給 B；B 的結論第三句指約專家、不提 T2，`nextStep: 'expert'`）。同一套 fail-closed 解析。
const T1_REPORT_REAL_REQUESTED = resolvePaywallSwitch('T1_REPORT_REAL', process.env.T1_REPORT_REAL);
const T1_REPORT_REAL = T1_REPORT_REAL_REQUESTED;

// T1 報告客戶 10/22 的新寫法（#81，規格 docs/specs/client-changes-2026-10-22-1-ui.md「伺服器那一半的開關」）：開著時
// 新版報告的模板與提示改寫首席專家結論（三句、不寫題數）與「接下来可以多练的」每段（「这次看到的是：」開頭接練法、
// 沒有統計句），驗證器擋統計句、不過退模板。快照形狀不變，畫面不必知道。關著＝一字不差（`test/t1Report1022.test.ts` 的基準）。
// 要同時開 `T1_REPORT_REAL`（否則起不來）；A、B 都適用（2026-11-19 起）。同一套 fail-closed 解析。
const T1_REPORT_1022_REQUESTED = resolvePaywallSwitch('T1_REPORT_1022', process.env.T1_REPORT_1022);
assertT1ReportSwitches(T1_REPORT_REAL_REQUESTED, T1_REPORT_1022_REQUESTED);
const T1_REPORT_1022 = T1_REPORT_REAL && T1_REPORT_1022_REQUESTED;
// 使用者 2026-12-31（`src/t1report/pipeline.ts`）：驗證沒過只換掉那幾段（SALVAGE）、拆成幾段同時叫模型（SPLIT）。各自一個開關。
const T1_REPORT_SALVAGE = resolvePaywallSwitch('T1_REPORT_SALVAGE', process.env.T1_REPORT_SALVAGE);
const T1_REPORT_SPLIT = resolvePaywallSwitch('T1_REPORT_SPLIT', process.env.T1_REPORT_SPLIT);
if ((T1_REPORT_SALVAGE || T1_REPORT_SPLIT) && !T1_REPORT_REAL) {
  throw new Error('T1_REPORT_SALVAGE / T1_REPORT_SPLIT require T1_REPORT_REAL=1: they only apply to the new T1 report (src/t1report/).');
}

// 掃碼頁改走 SPA（客戶 10/17 第 1 項，規格 docs/specs/client-changes-2026-10-17.md §2）：開著時 `/r/:token` 交給 SPA，
// 前端打 `GET /api/r/:token` 拿那一筆報告快照、畫與 App 同一個 `ReportBody`。關著＝那支端點不註冊、`/r/:token`
// 照舊回伺服器拼的 HTML，一字不差。A、B 都適用。同一套 fail-closed 解析。
const REPORT_SCAN_SPA = resolvePaywallSwitch('REPORT_SCAN_SPA', process.env.REPORT_SCAN_SPA);

// T2 填表人 v2（客戶 10/17 第 5 項，#70，規格 docs/specs/client-changes-2026-10-17.md §6）：開著時交卷（兩條路）不收新的「老师」、
// 「其他」可帶選填說明 `raterNote`（存 `t2_tool_results.rater_note`，規則在 `src/t2/raterV2.ts`）；`GET /api/t2/plan` 帶
// `raterV2: true` 讓作答畫面換選項；生成的報告快照帶 `raterV2: true`，作答回顧每支那一行寫填表人。關著＝一行不動。
// 只有專案 A 有 T2。同一套 fail-closed 解析。
const T2_RATER_V2 = resolvePaywallSwitch('T2_RATER_V2', process.env.T2_RATER_V2);

// T1 報告拿掉週計劃圖、T2 付費區移到原位置（客戶 10/17 第 6 項，規格 §7、D19、D20，#71）：開著時 `ReportBody`
// 不畫 `WeeklyRehabPlanner`（新舊快照都不畫，AI 建議照存），T2 付費區（B 是交接卡）移到二維碼卡下面、專家預約上面。
// 畫面要知道 —— 舊快照沒有東西可看 —— 所以由 `GET /api/report-config` 帶到前端。A、B 都適用。同一套 fail-closed 解析。
const T1_NO_WEEKLY_PLAN = resolvePaywallSwitch('T1_NO_WEEKLY_PLAN', process.env.T1_NO_WEEKLY_PLAN);

// T1 中英雙語（客戶 2026-12-03，規格 docs/specs/t1-bilingual.md，A、B 都適用）：開著時家長端畫語言切換鈕
// （`GET /api/report-config` 帶 `bilingual`），`POST /api/report` 收 `lang: 'en'` 產英文報告（`src/t1report/en/`）。
// 關著＝畫面沒有切換鈕、`lang` 一律當中文。同一套 fail-closed 解析。
const T1_BILINGUAL = resolvePaywallSwitch('T1_BILINGUAL', process.env.T1_BILINGUAL);
// 英文報告只有新版（`src/t1report/en.ts`）：開了雙語沒開新版報告，英文家長會拿到中文的舊版 → 起不來。
if (T1_BILINGUAL && !T1_REPORT_REAL) {
  throw new Error('T1_BILINGUAL requires T1_REPORT_REAL=1: the English report only exists in the new T1 report (src/t1report/en.ts).');
}

// 後台匯總的發育指數用哪一種算法（使用者 2026-10-18：「兩個都做，用開關來調整」）：`peer`（預設）＝同齡估算（#68）、
// `attainment`＝達成率（客戶 SXK-ASQ3 HTML 的 85／70／55 參考帶，`src/developmentIndex/attainment.ts`）。A、B 都適用；
// 兩種都只出那五個值，欄位不變。認不得的值起不來。
const DEV_INDEX_BASIS = resolveDevIndexBasis(process.env.DEV_INDEX_BASIS);

// 新版首頁（客戶 10/17 第 4 項，issue #72，規格 docs/specs/client-changes-2026-10-17.md §5）：開著時 A 的家長端
// 登入前後都先停在首頁（banner＋三張卡），導覽列最前面多「首页」。前端讀 `GET /api/home/config` 知道開了沒；
// 關著＝畫面一行不動。**只在專案 A**：那支端點掛在 `tier2Only`，B 設了也是 404。同一套 fail-closed 解析。
const HOME_V2_REQUESTED = resolvePaywallSwitch('HOME_V2', process.env.HOME_V2);

// 首頁素材（客戶 10/22，issue #87／#88，規格 docs/specs/client-changes-2026-10-22-2-media.md）：開著時後台「首页素材」
// 上傳開屏與輪播（`home_media` 表、檔案在 `MEDIA_DIR/home/`），家長端讀公開端點 `GET /api/home/media`。關著＝後台那幾支
// 不註冊、公開端點回空、首頁照舊是固定示範片。**只在專案 A**（B 設了不生效，啟動印一行）。同一套 fail-closed 解析。
// ⚠️ 要先跑 `deploy/migrations/2026-10-23-home-media.sql`。
const HOME_MEDIA_REQUESTED = resolvePaywallSwitch('HOME_MEDIA', process.env.HOME_MEDIA);
const HOME_MEDIA = HOME_MEDIA_REQUESTED && APP_MODE === 'full';

// 篩查系統（專案 B）的素材與廣告（客戶 12/21，ADR-0024）：開著時 B 的後台多「首页素材」（全域管理員）——
// 評估面板 T1 卡的圖、登入頁的圖、廣告橫幅（每家合作公司可以有自己的）；用的是同一套 `home_media` 與 `MEDIA_DIR/home/`。
// 家長端讀 `GET /api/home/media`（卡與登入頁的圖）與 `GET /api/home/promos`（廣告）。關著＝那幾支在 B 照舊是 404。
// **另開一個開關而不是讓 `HOME_MEDIA` 在 B 生效**：`HOME_MEDIA` 在 B「設了不生效」是寫明、有測試的承諾，B 的環境檔裡
// 可能早就抄著它；部署新版程式碼不該讓任何一個站的行為自己變。**只在專案 B**（A、成人篩查設了不生效，啟動印一行）。
// ⚠️ 要先跑 `deploy/migrations/2026-12-21-home-media-login-ad.sql`。
const B_HOME_MEDIA_REQUESTED = resolvePaywallSwitch('B_HOME_MEDIA', process.env.B_HOME_MEDIA);
const B_HOME_MEDIA = B_HOME_MEDIA_REQUESTED && APP_MODE === 't1only';

// T1 篩查站收費（使用者 2026-12-30，規格 docs/specs/t1-paywall-2026-12-30.md，`src/t1pay/`）：總開關。開著之後還要在後台
// 「T1 收费」一家一家打開才會收。關著＝沒有付款路由、`/api/report` 照舊。**只在專案 B**（A、成人篩查設了不生效，啟動印一行）。
// ⚠️ 要先跑 `deploy/migrations/2026-12-30-t1-paywall.sql`。
const T1_PAYWALL_REQUESTED = resolvePaywallSwitch('T1_PAYWALL', process.env.T1_PAYWALL);
const T1_PAYWALL = T1_PAYWALL_REQUESTED && APP_MODE === 't1only';
const T1_PRICE_FEN = readT1PriceFen(process.env.T1_PRICE_FEN);
// T1 付款連結（使用者 2026-12-31，同一份規格第 11 節，`src/t1pay/payLink.ts`）：微信外的收費頁給二維碼／可以複製的連結，
// 在微信裡打開直接付，不必再登入。關著＝那幾支端點不註冊、收費頁照舊。只在專案 B、要同時開 `T1_PAYWALL`。不用遷移。
const T1_PAY_LINK_REQUESTED = resolvePaywallSwitch('T1_PAY_LINK', process.env.T1_PAY_LINK);
if (T1_PAY_LINK_REQUESTED && APP_MODE === 't1only' && !T1_PAYWALL) {
  throw new Error('T1_PAY_LINK=1 needs T1_PAYWALL=1: a payment link has nothing to charge for without the paywall.');
}
const T1_PAY_LINK = T1_PAY_LINK_REQUESTED && T1_PAYWALL;

// 後台可編輯的條款（客戶 11/03 第 14 頁，規格 docs/specs/client-changes-2026-11-03.md）：開著時後台「条款」分頁（全域管理員）
// 編輯服務及免責條款、隱私保護條款（Markdown，`legal_documents` 表），家長端條款彈窗讀公開端點 `GET /api/legal`；
// 沒存過的那一份照舊畫內建條款。關著＝後台那兩支不註冊、公開端點回兩份都沒存過。**只在專案 A**（B 設了不生效，啟動印一行）。
// ⚠️ 要先跑 `deploy/migrations/2026-11-07-legal-documents.sql`。
const LEGAL_DOCS_REQUESTED = resolvePaywallSwitch('LEGAL_DOCS', process.env.LEGAL_DOCS);
const LEGAL_DOCS = LEGAL_DOCS_REQUESTED && APP_MODE === 'full';
// 商城商品（2026-12-25，規格 docs/specs/client-changes-2026-12-25-four-items.md 第 3 節，`src/mall/`）：開著時後台「商城商品」管一份，
// 商城頁、居家訓練、T1 報告「相关产品」都用它，原來那個付款是假的商城走不到。前端由 `GET /api/report-config` 的 `mallV2` 知道。
// **只在專案 A**（設了不生效，啟動印一行）；關著那幾支不註冊、`mallV2` 不帶。⚠️ 要先跑 `2026-12-25-mall-products.sql`。
const MALL_V2_REQUESTED = resolvePaywallSwitch('MALL_V2', process.env.MALL_V2);
const MALL_V2 = MALL_V2_REQUESTED && APP_MODE === 'full';

// A 的合作公司（客戶 10/22，issue #89／#90，規格 docs/specs/client-changes-2026-10-22-2-media.md）：開著時專案 B 的公司機制
// 在 A 也註冊 —— 進站代號（`?c=`）在建帳號那一刻定歸屬、後台公司分頁與視野切換、公司成員只看自家、公司 Logo 端點。
// 關著＝A 照舊沒有合作公司（登入時的進站代號被忽略，家長全部未歸屬＝森心康直屬）。B→A 交接照舊建未歸屬帳號。
// **只在專案 A**（B 本來就有，設了不生效，啟動印一行）。同一套 fail-closed 解析。
const A_COMPANIES_REQUESTED = resolvePaywallSwitch('A_COMPANIES', process.env.A_COMPANIES);
const A_COMPANIES = A_COMPANIES_REQUESTED && APP_MODE === 'full';
// 身分開關（#115，ADR-0020 第 1 點，止血）：開著時家長登入以**手機號**找帳號 —— 這支手機已經有帳號就登入那個，
// 不管連結帶的是哪個單位；沒有才照連結（`?c=`）建，建立時寫下的歸屬就是篩查渠道。同一支手機已有好幾個帳號
// （重複尚未合併）時登入有報告／訂單的那一個（`src/phoneIdentity.ts`）。B→A 交接照同一條規則。
// 關著＝一行不動（ADR-0002：歸屬＋手機號）。**只在專案 A**（B 設了不生效，啟動印一行）。同一套 fail-closed 解析。不用遷移。
const A_PHONE_IDENTITY_REQUESTED = resolvePaywallSwitch('A_PHONE_IDENTITY', process.env.A_PHONE_IDENTITY);
const A_PHONE_IDENTITY = A_PHONE_IDENTITY_REQUESTED && APP_MODE === 'full';
// 邮箱验证码登入与帐号绑定（使用者 2026-12-17，ADR-0023）：開著時多一條「邮箱收驗證碼 → 登入」（`/api/auth/email/*`）與
// 已登入家長綁定另一種方式（`/api/account/*`）；前端讀 `GET /api/auth/config` 知道開了沒。A、B 都適用；成人 ADHD 不開
// （設了也不註冊，那個程序的白名單也擋）。關著＝那幾支 404、登入畫面一行不動。同一套 fail-closed 解析。
// ⚠️ 要先跑 `deploy/migrations/2026-12-17-email-login.sql`；郵件通道見 `src/mail.ts`（`EMAIL_PROVIDER`）。
const EMAIL_LOGIN = resolvePaywallSwitch('EMAIL_LOGIN', process.env.EMAIL_LOGIN) && APP_MODE !== 'adhd';
// 服務關係（#118 起，ADR-0020）：開著時家長「現在由哪個單位、哪位推薦人服務」另外記在 `service_relations`、可以改派；
// 後台範圍、連結掛上、頁首徽章與客服二維碼（#121）等改看它（`src/serviceRelations/`）。關著＝一行不動。**只在專案 A**、要同時開 `A_PHONE_IDENTITY`
// 與 `A_COMPANIES`（否則起不來）；B 設了不生效（啟動印一行）。⚠️ 要先跑 `2026-11-23-service-relations.sql`。
const SERVICE_RELATIONS_SWITCH = resolveServiceRelationsSwitch(process.env.SERVICE_RELATIONS, {
  projectA: APP_MODE === 'full',
  aCompanies: A_COMPANIES,
  identityByPhone: A_PHONE_IDENTITY,
});
const SERVICE_RELATIONS = SERVICE_RELATIONS_SWITCH.enabled;

// 訓練計劃與居家訓練使用權（客戶 10/22，issue #91 起，規格 docs/specs/client-changes-2026-10-22-3-plan.md，ADR-0013）：
// 開著時線上干預那幾支（每週活動、整期計劃、片庫、單支活動、打卡、提醒）只看「有沒有一段還沒到期的使用權」
// （`training_passes`，`src/t2/trainingPass.ts`），取代 ADR-0012 的「先 T2、再線上干預收費站」；有效的使用權也等於
// T2 已解鎖（訓練計劃包含 T2）；`/api/unlocks` 多回 `trainingPass`；有 T2 報告的家長第一次查附送一個月。
// 關著＝一行不動。**只在專案 A**、要同時開 `TRAINING_PUSH_V3`（否則起不來）；B 設了不生效（啟動印一行）。
// ⚠️ 要先跑 `deploy/migrations/2026-10-23-training-passes.sql`。
const TRAINING_PLAN_REQUESTED = resolvePaywallSwitch('TRAINING_PLAN', process.env.TRAINING_PLAN);
if (TRAINING_PLAN_REQUESTED && APP_MODE === 'full' && !TRAINING_PUSH_V3) {
  throw new Error('TRAINING_PLAN=1 需要同時設 TRAINING_PUSH_V3=1（使用權的長度對齊 v3 推送規則的一期 12 週）');
}
const TRAINING_PLAN = TRAINING_PLAN_REQUESTED && APP_MODE === 'full';

// 代填之後寄登入簡訊給家長（使用者 2026-11-24，`src/serviceRelations/proxySms.ts`）：預設關；要先跑 2026-11-26-proxy-sms.sql。
const PROXY_SMS = resolveProxySms(resolvePaywallSwitch('PROXY_SMS', process.env.PROXY_SMS), {
  projectA: APP_MODE === 'full', serviceRelations: SERVICE_RELATIONS, trainingPlan: TRAINING_PLAN,
});
// T1 → T2 優惠券（客戶 11/03 簡報第 21、29 頁，規格 docs/specs/client-changes-2026-11-03.md〈優惠券〉，`src/t2/coupon.ts`）：
// 開著時後台「优惠券」分頁（全域管理員）批量產碼、改折法、看使用狀況，家長在 T2 卡價錢下兌一張（`/api/coupon`），
// 之後 T2 的訂單照折後價開（`/api/payment/create`）。每位家長只能用一張、不綁渠道。關著＝那幾支不註冊（404）、價錢照舊。
// **只在專案 A**（B 沒有 T2，設了不生效，啟動印一行）。同一套 fail-closed 解析。⚠️ 要先跑 `2026-11-07-t2-coupons.sql`。
const T2_COUPON_REQUESTED = resolvePaywallSwitch('T2_COUPON', process.env.T2_COUPON);
const T2_COUPON = T2_COUPON_REQUESTED && APP_MODE === 'full';
// 清分（客戶 11/03〈清分〉，ADR-0016，`src/revenueSplit/split.ts`）：開著時每一筆訂單開單那一刻記下對方（合作公司／推薦人）與比例
// （`payments.split_snapshot`），後台「清分」分頁（全域管理員）改比例、看每筆各方金額、匯出對帳。還不打微信分賬的介面（商戶號沒開通）。
// 關著＝那幾支不註冊（404）、訂單不記快照。**只在專案 A**（B 設了不生效，啟動印一行）。⚠️ 要先跑 `2026-11-07-revenue-split.sql`。
const REVENUE_SPLIT_REQUESTED = resolvePaywallSwitch('REVENUE_SPLIT', process.env.REVENUE_SPLIT);
const REVENUE_SPLIT = REVENUE_SPLIT_REQUESTED && APP_MODE === 'full';
// 測試用的可重複使用碼（使用者 2026-11-10，`src/redeem/testCodes.ts`）：沒設＝沒有；形狀不對起不來。傳出去等於免費。
const TEST_VIP_CODE = resolveTestCode('TEST_VIP_CODE', process.env.TEST_VIP_CODE);
const TEST_COUPON_CODE = resolveTestCode('TEST_COUPON_CODE', process.env.TEST_COUPON_CODE);
assertDistinctTestCodes(TEST_VIP_CODE, TEST_COUPON_CODE);
// 清分改看服務關係、加上篩查渠道（#122，ADR-0020 第 3、8 點）：開著時新訂單的對方看 `service_relations`、
// 篩查渠道（`users.company_id`）與服務單位不同且設了篩查渠道比例時從對方那一份先切；後台清分頁可設篩查渠道比例、
// 兌換碼對帳多列單位與推薦人兩方金額。服務關係開關與清分都開著才生效；⚠️ 要先跑 `2026-11-24-split-screening.sql`。
// 關著＝與 #122 之前一行不差。
const SPLIT_BY_SERVICE_RELATIONS = SERVICE_RELATIONS && REVENUE_SPLIT;
// 微信支付手續費（萬分比，暫採 60＝0.6%）：清分分的是扣掉手續費之後的金額；開單時記在快照上。認不得起不來。
const WECHAT_FEE_BP = resolveFeeBp(process.env.WECHAT_FEE_BP);
// 支付寶的手續費（同上；手機、電腦網站支付公開費率都是 0.6%）。
const ALIPAY_FEE_BP = resolveFeeBp(process.env.ALIPAY_FEE_BP, 'ALIPAY_FEE_BP');

/**
 * 清分：這一筆訂單的對方與比例（ADR-0016）。**開單之前**讀好 —— 讀不到就丟錯、不留一列沒記比例的待付款單；
 * 關著回 null。
 */
async function resolvePaymentSplit(userId: number, feeBp: number = WECHAT_FEE_BP): Promise<SplitSnapshot | null> {
  if (!REVENUE_SPLIT) return null;
  const serviceRelations = SPLIT_BY_SERVICE_RELATIONS;
  const [rates, who] = await Promise.all([
    loadSplitRates({ screening: serviceRelations }),
    loadSplitAttribution(userId, { serviceRelations }),
  ]);
  return resolveSplit(rates, who, feeBp);
}

/** 開單之後把讀好的快照寫上那一筆。寫不進去就丟錯 —— 不往微信下單（ADR-0016）。 */
async function recordPaymentSplit(paymentId: number | null, split: SplitSnapshot | null): Promise<void> {
  if (!split || paymentId === null) return;
  await saveSplitSnapshot(paymentId, split);
}

// ── 微信分账（ADR-0017，`src/profitSharing/`）──
// `PROFIT_SHARING=1`：對方登記了分账接收方的訂單，開單時帶分账標記（款項先冻结）；付款成功、過了退款期
// （`PROFIT_SHARING_DELAY_DAYS`，預設 7 天）由後台按鈕或定時器（`PROFIT_SHARING_AUTO_MINUTES`，預設關）向微信請求分账，
// 一筆只分一次、剩下的同時解凍。超過最高分账比例（`PROFIT_SHARING_MAX_BP`，預設 3000＝30%，要等於商戶平台設的）
// 或對方沒登記接收方的部分記成「線下結」。**只在專案 A**，而且要同時開 `REVENUE_SPLIT`（金額照清分快照算），否則起不來。
// ⚠️ 要先跑 `2026-11-17-profit-sharing.sql`，商戶平台也要先開通分账。
const PROFIT_SHARING_REQUESTED = resolvePaywallSwitch('PROFIT_SHARING', process.env.PROFIT_SHARING);
if (PROFIT_SHARING_REQUESTED && APP_MODE === 'full' && !REVENUE_SPLIT) {
  throw new Error('PROFIT_SHARING=1 needs REVENUE_SPLIT=1: the amounts to share come from the split snapshot of each order.');
}
const PROFIT_SHARING = PROFIT_SHARING_REQUESTED && APP_MODE === 'full';
const PROFIT_SHARING_CONFIG = readProfitSharingConfig(process.env);

/**
 * 這一筆要不要帶分账標記：對方有登記好的接收方、而且分得出錢才帶（不然白白冻结 30 天）。
 * **開單之前**讀好 —— 讀不到就丟錯、不開單（同清分快照）。
 */
async function resolveProfitSharingFlag(amountFen: number, split: SplitSnapshot | null): Promise<boolean> {
  if (!PROFIT_SHARING || !split || split.party.kind === 'none') return false;
  return shouldFlagOrder(amountFen, split, await profitSharingDb.loadReceiverMap(), PROFIT_SHARING_CONFIG.maxBp);
}

/** 開單之後記一列「這一筆帶了分账標記」。寫不進去就丟錯 —— 不往微信下單（否則款項冻结了卻沒有人去分或解凍）。 */
async function recordProfitSharingFlag(paymentId: number | null, flagged: boolean): Promise<void> {
  if (!flagged || paymentId === null) return;
  await profitSharingDb.flagPayment(paymentId);
}
// 訓練計劃的價錢（#111，`src/t2/trainingPlanPrices.ts`）：`1:…,3:…,6:…`（分），三個都要；認不得起不來。沒設＝價格待定、只能兌換。
const TRAINING_PLAN_PRICES = resolvePlanPrices(process.env.TRAINING_PLAN_PRICES_FEN);

// 線上體適能會員（`src/fitness/`，**只在專案 A**）：`FITNESS_H5_URL`＋`FITNESS_PARTNER_SECRET` 都設才開，設一半起不來；
// `FITNESS_PRICES_FEN` 沒設＝價格待定、不能買。要先跑 `2026-12-25-fitness.sql`。
const FITNESS_CONFIG = APP_MODE === 'full' ? resolveFitnessConfig(process.env) : null;
const FITNESS_PRICES = APP_MODE === 'full' ? resolveFitnessPrices(process.env.FITNESS_PRICES_FEN) : null;

/** 後端閘門放行的兩個開關。哪一個開著都一樣不查權益；畫面上的差別只在 `/api/unlocks`。 */
const PAYWALL_OFF = PAYWALL_DEMO_OPEN || PAYWALL_FREE;

// The tier-2/3 AI endpoints exist only in project A. Project B registers them
// on a Router that is never mounted, so the paths genuinely do not exist and
// requests fall through to 404. That is stronger than registering a handler
// and rejecting inside it: there is no handler left to bypass, and a 404
// doesn't confirm the endpoint exists the way a 403 would.
const tier2Only = APP_MODE === 'full' ? app : express.Router();

// Same trick for the paid routes. Kept separate from tier2Only even though both
// currently resolve identically: "has deep assessment" and "charges for it" are
// two different product facts, and a pilot build with free T2/T3 would need them
// to diverge. One concept, one gate — same rule as productConfig's feature flags.
const paidOnly = APP_MODE === 'full' ? app : express.Router();
// 微信付款共用的幾支（授權、回調、查單）：B 開了 T1 收費時也有。開單各走各的（B 的在 `src/t1pay/routes.ts`）。
const wechatPayOnly = APP_MODE === 'full' || T1_PAYWALL ? app : express.Router();

// ── Admin centre shape (backend counterpart of PRODUCT.adminCenter) ──
// Project B is delivered to several partner companies; project A has none, so
// every one of its parents is unassigned — which is exactly what "森心康直屬"
// means. The admin router uses this to decide two things: whether the company
// condition is fixed to `unassigned`, and whether the company-management routes
// are registered at all.
//
// It lives here rather than being read from src/productConfig.ts because that
// module reads `import.meta.env`, which only exists in the browser build.
const COMPANIES_ENABLED = APP_MODE === 't1only' || APP_MODE === 'adhd' || A_COMPANIES;
const ADMIN_MULTI_COMPANY = COMPANIES_ENABLED;

// Per-company branding is a project-B-only idea, so the endpoint that serves it
// only exists there — same never-mounted-Router trick as tier2Only above.
//
// Project A has no partner companies at all, so asking would be a request every
// visitor pays for and that can only ever come back empty. Worse, it would come
// back 404 and paint a red line in every parent's console, which reads as broken.
const multiCompanyOnly = APP_MODE === 't1only' ? app : express.Router();

// 合作公司的家長端那一半（公司 Logo）：B 一直有，A 在 `A_COMPANIES` 開著時也有（#89／#90）。
// 與上面那個分開：`multiCompanyOnly` 還掛著 B→A 交接的發出端，那一支永遠只在 B。
const companiesOnly = COMPANIES_ENABLED ? app : express.Router();

// ── Branding (backend counterpart of PRODUCT.brand) ──
// Project B ships to a partner company and must not say "森心康" anywhere the
// parent can see. The AI prompts are the easy ones to miss: they are not on any
// screen, but the model is told to write in the brand's voice, so the generated
// report says it for us.
const BRAND_NAME = APP_MODE === 'full' ? '“森心康”' : '本系统';

// Project B has no mall, so telling the model to weave the wearables into its
// advice would advertise hardware the parent cannot buy — from a product that
// isn't even ours to advertise on.
const WEARABLES_PROMPT_CLAUSE = APP_MODE === 'full'
  ? '建议中可提倡将森心康智能穿戴硬件（脑电反馈带、精细OT手套、步态腰带等）编织到日常游戏中辅疗增效。'
  : '请聚焦于家庭日常可执行的互动与游戏，不要推荐任何需要购买的硬件或产品。';

// 用字規範那一段（`PARENT_WORDING_CLAUSE`）住在 src/utils/parentWording.ts，與禁字清單同一處；
// T1 報告的新版提示（src/t1report/prompt.ts）也要用它。

/**
 * ¥19.9, in 分 — WeChat Pay's amount.total is an integer in 分. T3 (per dimension) charges this; T2 is tiered by how
 * many items the plan has (`src/t2/pricing.ts`, 2026-10-13) and this is only the `/api/unlocks` fallback for it.
 */
const UNLOCK_PRICE_FEN = Number(process.env.UNLOCK_PRICE_FEN) || 1990;

// WeChat Pay credentials. Absent until the merchant id and ICP filing exist, so
// every payment path must behave sanely without them — see /api/payment/create,
// which reports `wechatReady: false` rather than pretending.
const wechatPayStatus = wechatPay.loadConfig();
/**
 * 平台證書模式（使用者 2026-11-10，`src/wechatPlatformCerts.ts`）：回調依 `Wechatpay-Serial` 找平台證書驗簽，
 * 證書向微信下載、存在記憶體、12 小時更新。公鑰模式（設了 `WECHATPAY_PUBLIC_KEY(_PATH)`＋`_ID`）不用它。
 */
const platformCerts = wechatPayStatus.config?.verifyMode === 'platform_cert' ? new PlatformCertStore(wechatPayStatus.config) : null;

/**
 * H5 or JSAPI. They are mutually exclusive environments, not a hierarchy:
 * JSAPI only works inside WeChat's browser (needs an openid from the OAuth
 * flow), H5 only works outside it. Covering both means shipping both.
 *
 * Default is H5. JSAPI (2026-11-08) shares the signing, callback, query and
 * idempotency code; the client asks for it per order (`channel: 'jsapi'`) when it
 * runs inside WeChat, and the openid comes from the 服務號 web authorization
 * (`WECHAT_OAUTH` below). `PAY_TRADE_TYPE=jsapi` forces JSAPI for every order.
 */
const PAY_TRADE_TYPE = (process.env.PAY_TRADE_TYPE || 'h5') as wechatPay.TradeType;

/**
 * JSAPI（在微信裡付款，2026-11-08）：服務號網頁授權拿家長的 openid（`src/wechatOauth.ts`）。
 * 設了 `WECHATPAY_APPID`＋`WECHAT_MP_APPSECRET`＋`PUBLIC_BASE_URL` 才開；只在專案 A。
 * 開了以後，前端在微信裡下單帶 `channel: 'jsapi'`，微信外照舊走 H5。
 */
const WECHAT_OAUTH = APP_MODE === 'full' || T1_PAYWALL ? loadOauthConfig() : null;

/**
 * 支付寶（2026-12-22，`src/alipay.ts`；**只在專案 A**）。兩層：
 * - `alipayConfig`：密鑰設齊了沒。設齊就收通知、查單、對帳 —— 開關關掉之後才到的付款也要結得了。
 * - `ALIPAY_ON`：`ALIPAY=1` 而且設齊，才讓家長選支付寶、開支付寶的單。開關開著但沒設齊＝照舊只有微信，啟動印缺哪幾項。
 * ⚠️ 設密鑰之前要先跑 `2026-12-22-payments-channel.sql`。
 */
const ALIPAY_REQUESTED = resolvePaywallSwitch('ALIPAY', process.env.ALIPAY);
const alipayStatus = APP_MODE === 'full' ? alipay.loadAlipayConfig() : { config: null, missing: [] };
const alipayConfig = alipayStatus.config;
const ALIPAY_ON = ALIPAY_REQUESTED && alipayConfig !== null;

/** 去問那一家這張單付了沒。支付寶的狀態換成與微信同一個說法（付成功＝`SUCCESS`），結算那一層只看一種。 */
async function queryRemoteOrder(outTradeNo: string, channel: PayChannelName): Promise<RemoteOrder> {
  if (channel === 'wechat') {
    if (!wechatPayStatus.config) throw new Error('WeChat Pay is not configured');
    return wechatPay.queryOrderByOutTradeNo(wechatPayStatus.config, outTradeNo);
  }
  if (!alipayConfig) throw new Error('Alipay is not configured');
  const trade = await alipay.queryTrade(alipayConfig, outTradeNo);
  return {
    tradeState: alipay.isPaidState(trade.state) ? 'SUCCESS' : trade.state,
    transactionId: trade.tradeNo,
    amountFen: trade.amountFen,
    // 查單的回應不帶收款方：請求是用我們的 APPID 簽的、回應驗過支付寶的簽名，查到的就是我們名下的單
    appid: alipayConfig.appId,
    mchid: alipayConfig.sellerId,
  };
}

const settleRemote = (outTradeNo: string, remote: RemoteOrder, channel: PayChannelName) =>
  settlePayment(outTradeNo, remote.transactionId, { channel, appid: remote.appid, mchid: remote.mchid, totalFen: remote.amountFen });

/** 開新單之前先處理同一樣東西的舊單（`src/payments/openOrders.ts`）。只在開了支付寶時做；回 true＝舊單付了、已經結算。 */
async function resolveEarlierOrders(what: { userId: number; scope: string; dimensionId: string | null; months: number | null }): Promise<boolean> {
  if (!ALIPAY_ON) return false;
  const open = await mysqlDb.listOpenPayments(what, OPEN_ORDER_MINUTES);
  return resolveOpenOrders(open, {
    query: queryRemoteOrder,
    settle: settleRemote,
    close: (no, channel) => (channel === 'alipay' ? alipay.closeTrade(alipayConfig!, no) : wechatPay.closeOrder(wechatPayStatus.config!, no)),
    log: line => console.warn(line),
  });
}

/** 付完要回到的網址：回家長現在這個網域（www 與不帶 www 的登入狀態是分開存的）；認不得就用 `PUBLIC_BASE_URL`。 */
function siteOriginOf(req: express.Request): string {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  try {
    if (origin && new URL(origin).host === req.headers.host) return new URL(origin).origin;
  } catch { /* 用下面的 */ }
  return (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.headers.host ?? ''}`).replace(/\/+$/, '');
}

/**
 * 這一張單用哪一種付：JSAPI 要先有 openid —— 在**開單之前**決定，沒有 openid 就不留一列沒人付得了的訂單。
 */
type PayChannel = { kind: 'h5' } | { kind: 'jsapi'; openid: string } | { kind: 'need_openid' } | { kind: 'jsapi_off' } | { kind: 'wechat_only' }
  | { kind: 'alipay' } | { kind: 'alipay_off' } | { kind: 'browser_only' };
async function resolvePayChannel(req: express.Request, userId: number): Promise<PayChannel> {
  if (req.body?.channel === 'alipay') {
    if (!ALIPAY_ON) return { kind: 'alipay_off' };
    // 微信擋掉支付寶的網頁：在微信裡開了單也付不了，直接說要換瀏覽器
    return /MicroMessenger/i.test(String(req.headers['user-agent'] ?? '')) ? { kind: 'browser_only' } : { kind: 'alipay' };
  }
  const wantJsapi = PAY_TRADE_TYPE === 'jsapi' || req.body?.channel === 'jsapi';
  if (!wantJsapi) return { kind: 'h5' };
  // `PAY_TRADE_TYPE=jsapi` 強制 JSAPI：微信外的瀏覽器付不了，也走不了服務號授權 —— 直接說要用微信打開，不叫前端去授權頁
  const ua = String(req.headers['user-agent'] ?? '');
  if (req.body?.channel !== 'jsapi' && !/MicroMessenger/i.test(ua)) return { kind: 'wechat_only' };
  if (!WECHAT_OAUTH) return { kind: 'jsapi_off' };
  const openid = await findOpenid(userId, WECHAT_OAUTH.appid);
  return openid ? { kind: 'jsapi', openid } : { kind: 'need_openid' };
}

/** 沒辦法用這種方式開單時回什麼（回了就 true，呼叫端直接 return）。 */
function refusePayChannel(res: express.Response, channel: PayChannel): boolean {
  if (channel.kind === 'alipay_off') {
    res.status(409).json({ error: '支付宝付款暂未开放，请用微信支付。', code: 'ALIPAY_UNAVAILABLE' });
    return true;
  }
  if (channel.kind === 'browser_only') {
    res.status(409).json({ error: '微信里打不开支付宝，请用微信支付，或在浏览器打开本页再选支付宝。', code: 'BROWSER_ONLY' });
    return true;
  }
  if (channel.kind === 'need_openid') {
    res.status(409).json({ error: '需要先完成微信授权才能付款。', code: 'OPENID_REQUIRED' });
    return true;
  }
  if (channel.kind === 'wechat_only') {
    res.status(409).json({ error: '请用微信打开本页再付款。', code: 'WECHAT_ONLY' });
    return true;
  }
  if (channel.kind === 'jsapi_off') {
    res.status(503).json({ error: '微信内付款暂未开放，请稍后再试。', code: 'JSAPI_UNAVAILABLE' });
    return true;
  }
  return false;
}

/** 依付款方式下單，回給前端的那一段（H5 的跳轉連結，或 JSAPI 調起支付的參數）。 */
async function placeChannelOrder(
  req: express.Request,
  channel: PayChannel,
  order: { description: string; outTradeNo: string; amountFen: number; profitSharing?: boolean },
): Promise<{ tradeType: 'h5'; h5Url?: string } | { tradeType: 'jsapi'; jsapi: wechatPay.JsapiPayParams } | { tradeType: 'alipay'; payUrl: string }> {
  if (channel.kind === 'alipay') {
    const origin = siteOriginOf(req);
    return {
      tradeType: 'alipay',
      payUrl: alipay.buildPayUrl(alipayConfig!, {
        product: alipay.alipayProductFor(String(req.headers['user-agent'] ?? '')),
        outTradeNo: order.outTradeNo,
        amountFen: order.amountFen,
        subject: order.description,
        // 回來不代表付了：前端拿這個單號問伺服器查單（iOS 可能回到另一個瀏覽器，不能只靠 sessionStorage）
        returnUrl: `${origin}/?pay_order=${encodeURIComponent(order.outTradeNo)}`,
        quitUrl: `${origin}/`,
      }),
    };
  }
  const config = wechatPayStatus.config!;
  if (channel.kind === 'jsapi') {
    const placed = await wechatPay.placeOrder(config, 'jsapi', { ...order, payerClientIp: '', openid: channel.openid });
    if (!placed.prepayId) throw new Error('WeChat Pay jsapi order returned no prepay_id');
    return { tradeType: 'jsapi', jsapi: wechatPay.buildJsapiPayParams(config, placed.prepayId) };
  }
  // H5 requires the payer's real IP. Behind nginx this is the X-Forwarded-For
  // hop we already trust (app.set('trust proxy', 1)).
  const payerClientIp = (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const placed = await wechatPay.placeOrder(config, 'h5', { ...order, payerClientIp });
  return { tradeType: 'h5', h5Url: placed.h5Url };
}

// Security headers (X-Content-Type-Options, frameguard, HSTS, etc.).
// TLS is terminated by nginx (see deploy/nginx.conf).
// CSP 照 `CSP_MODE`（src/security/csp.ts）：不設＝不送（照舊）；`report` 只回報不擋；`enforce` 才擋。
const CSP_MODE = readCspMode(process.env.CSP_MODE);

// 出事通知（`ALERT_WEBHOOK_URL`，src/alerts.ts）：沒設＝不送。標籤寫是哪一站，群裡同時收 A、B 時分得出來。
const ALERT_WEBHOOK = readAlertWebhook(process.env.ALERT_WEBHOOK_URL);
const alerter = new Alerter(
  ALERT_WEBHOOK ? wecomSender(ALERT_WEBHOOK) : null,
  `${APP_MODE === 'full' ? 'A' : APP_MODE === 'adhd' ? 'ADHD' : 'B'} ${(process.env.PUBLIC_BASE_URL || '').replace(/^https?:\/\//, '') || 'server'}`,
);
if (alerter.enabled) {
  app.use((req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 500) alerter.recordServerError(req.method, req.originalUrl, res.statusCode);
    });
    next();
  });
}
// Referrer-Policy（2026-12-22）：微信 H5 付款頁看 Referer 認申請過的網域，空的就報「商家参数格式有误」，付不了。
// helmet 預設是 no-referrer，所以收款的那個產品（只有 A）改成跨站只送網域、不送路徑（報告連結的 token 不會外流）。
// B、成人篩查不收款，照舊什麼都不送。代價：外站防盜鏈的圖（QQ 相冊的合作單位 LOGO）要在 `<img>` 上自己寫
// `referrerPolicy="no-referrer"`（護欄 test/referrerPolicy.http.test.ts）。
app.use(helmet({
  referrerPolicy: { policy: APP_MODE === 'full' ? 'strict-origin-when-cross-origin' : 'no-referrer' },
  contentSecurityPolicy: CSP_MODE === 'off'
    ? false
    : { useDefaults: false, directives: cspDirectives(), reportOnly: CSP_MODE === 'report' },
}));

// Raised limit so base64-encoded audio clips (<=10MB) can reach the ASR endpoint.
//
// `verify` keeps the untouched bytes around: WeChat Pay's callback signature
// covers the raw body, and JSON.parse → JSON.stringify does not round-trip
// byte-for-byte (key order, spacing, unicode escapes). Capturing it here beats
// mounting a separate express.raw() before this line — by the time a route-level
// parser runs, this one has already drained the stream.
app.use(express.json({
  limit: '15mb',
  verify: (req: any, _res, buf) => { req.rawBody = buf.toString('utf8'); },
}));

// ── Rate limiting (per-IP) to stop automated abuse burning DashScope quota ──
// Behind nginx (see deploy/nginx.conf) we must trust the first proxy hop so the
// limiter keys on the real client IP (X-Forwarded-For), not nginx's address.
app.set('trust proxy', 1);

const jsonTooMany = (req: express.Request, res: express.Response) =>
  res.status(429).json({ error: '请求过于频繁，请稍后再试。' });

/**
 * 讀一個非負整數的環境變數。
 *
 * 不用 `Number(process.env.X) || fallback` 的理由是**它會吃掉 0**：把某個上限
 * 調成 0 是「現在就停止」這個最急的操作，而那個寫法會安靜地還你預設值 ——
 * 唯一的症狀是「我明明調過了」而它照送。打錯字同理：`RATE_AUTH_MAX="3O"`
 * 退回預設而不留任何痕跡，等於那次調整從來沒發生過。
 *
 * 刻意**沒有**套用在 `PORT`（0 不是一個埠號）與 `UNLOCK_PRICE_FEN`
 * （0 元解鎖是真的會把付費內容送出去，那個值該被擋下而不是被接受）。
 */
function readIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    console.warn(`[Env] ${name}="${raw}" 不是非负整数，改用预设值 ${fallback}。`);
    return fallback;
  }
  return parsed;
}

// Generous defaults (tunable via env) so a full CPMV assessment (dozens of AI
// calls) never trips the limit, while a runaway loop hits it within seconds.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: readIntEnv('RATE_API_MAX', 800),
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonTooMany,
  // 付款連結開著時，收費頁每 3 秒問一次 `/api/t1/access`：一家機構幾個人同時等付款就會把整個來源的額度用完，
  // 所以那一支改按帳號另外算（下面）。
  skip: req => T1_PAY_LINK && isT1AccessPoll(req),
});
const isT1AccessPoll = (req: express.Request) => req.originalUrl.split('?')[0] === '/api/t1/access';
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: readIntEnv('RATE_AI_MAX', 200),
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonTooMany,
});
// 登入這一類的端點**各有各的計數**（2026-12-08）。以前四組共用一個 `authLimiter`：同一個來源（一家診所、
// 一間教室共用一條網路）索取驗證碼、核對驗證碼、後台登入全算在同一格 30 次裡，幾十個人同時登入就互相鎖住。
// 拆開之後每一組各自 15 分鐘一格；`RATE_AUTH_MAX` 仍是每一組的預設（舊的設定照樣生效），要單獨調再設各自的變數。
// 簡訊另有按號碼（一天 10 封）、按來源（`SMS_IP_DAILY_MAX`）與每個驗證碼 5 次的上限，這裡只是擋迴圈。
const RATE_AUTH_MAX = readIntEnv('RATE_AUTH_MAX', 30);
// 簡訊兩支沒特別設時是 120（一條網路上幾十個人各要一次、錯一兩次都夠用）；明講了 `RATE_AUTH_MAX` 就照它。
const RATE_SMS_DEFAULT = (process.env.RATE_AUTH_MAX ?? '').trim() === '' ? 120 : RATE_AUTH_MAX;
const authWindow = (limit: number) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, handler: jsonTooMany });
const adminLoginLimiter = authWindow(readIntEnv('RATE_ADMIN_LOGIN_MAX', RATE_AUTH_MAX));
const smsRequestLimiter = authWindow(readIntEnv('RATE_SMS_REQUEST_MAX', RATE_SMS_DEFAULT));
const smsVerifyLimiter = authWindow(readIntEnv('RATE_SMS_VERIFY_MAX', RATE_SMS_DEFAULT));
const handoffLimiter = authWindow(RATE_AUTH_MAX);
// 後台登入另外**按信箱**算失敗次數：換 IP 也猜不了同一個帳號的密碼。成功的登入不算；
// 沒帶信箱的請求歸在同一格（反正登不進去）。
const adminLoginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: readIntEnv('RATE_ADMIN_ACCOUNT_MAX', 10),
  standardHeaders: false,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: req => {
    const email = (req.body as { email?: unknown } | undefined)?.email;
    return `admin-email:${typeof email === 'string' ? email.trim().toLowerCase().slice(0, 200) : ''}`;
  },
  handler: jsonTooMany,
});

// Booking notifies real staff, so it gets a much tighter budget than the rest
// of /api. Generous enough for a clinic or school behind one NAT address, tight
// enough that a loop cannot bury the team in messages.
const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: readIntEnv('RATE_BOOKING_MAX', 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonTooMany,
});

app.use('/api', apiLimiter);
if (T1_PAY_LINK) {
  // 按帳號算：3 秒一次，15 分鐘是 300 次，兩台裝置同時開著也夠。沒有有效通行證的照來源算。
  app.use('/api/t1/access', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 800,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => {
      const userId = currentUserId(req);
      return userId ? `t1-access:u:${userId}` : `t1-access:ip:${ipKeyGenerator(req.ip ?? '')}`;
    },
    handler: jsonTooMany,
  }));
  // 付款連結那幾支（公開的三支與產連結的一支共用一格）：付一次大約 4–8 個請求，手機網路又常共用同一個來源
  app.use(PAY_LINK_API, authWindow(readIntEnv('RATE_T1_PAY_LINK_MAX', 300)));
}

// CSP 違規回報（`CSP_MODE` 是 report／enforce 才註冊）：瀏覽器送 `application/csp-report`（舊）或
// `application/reports+json`（新），一般的 express.json 不吃這兩種。同一種違規只記一次（最多 500 種），
// 一支迴圈灌不爆日誌；回 204、不給任何內容。
if (CSP_MODE !== 'off') {
  const seenCsp = new Set<string>();
  app.post(
    CSP_REPORT_PATH,
    express.json({ type: ['application/csp-report', 'application/reports+json', 'application/json'], limit: '16kb' }),
    (req, res) => {
      const items = Array.isArray(req.body) ? req.body.map((r: any) => r?.body ?? r) : [req.body];
      for (const item of items.slice(0, 10)) {
        const line = summariseCspReport(item);
        if (line && !seenCsp.has(line) && seenCsp.size < 500) {
          seenCsp.add(line);
          console.warn(`[CSP ${CSP_MODE}] ${line}`);
        }
      }
      res.status(204).end();
    },
  );
}
// 掃碼報告是 /api 之外唯一的公開路徑（issue #22）。token 猜不到，所以這不是
// 防暴力破解 —— 是防一支迴圈把一條打得到資料庫的公開路徑當成免費的壓力測試。
app.use('/r', apiLimiter);
app.use('/api/expert-booking', bookingLimiter);
// 後台登入：按來源一格、按信箱（只算失敗）一格。
app.use('/api/admin/login', adminLoginLimiter, adminLoginAccountLimiter);
app.use(['/api/report', '/api/specialized-report', '/api/motion-eval',
  '/api/motion-report', '/api/ali-language-eval', '/api/asr'], aiLimiter);
// 生成 T2 報告也叫模型（審查 #7）。只限 POST：讀報告（`GET /api/t2/findings/latest`）不算進 AI 的額度。
app.post('/api/t2/findings', aiLimiter);
app.use('/api/auth/sms/request', smsRequestLimiter);
app.use('/api/auth/sms/verify', smsVerifyLimiter);
// 邮箱登入與綁定（ADR-0023）：邮箱兩支各自一格（`RATE_EMAIL_*`，預設同簡訊）；綁手機號走簡訊那兩格（送的就是簡訊）。
if (EMAIL_LOGIN) {
  app.use(['/api/auth/email/request', '/api/account/email/request'], authWindow(readIntEnv('RATE_EMAIL_REQUEST_MAX', RATE_SMS_DEFAULT)));
  app.use(['/api/auth/email/verify', '/api/account/email/verify'], authWindow(readIntEnv('RATE_EMAIL_VERIFY_MAX', RATE_SMS_DEFAULT)));
  app.use('/api/account/phone/request', smsRequestLimiter);
  app.use('/api/account/phone/verify', smsVerifyLimiter);
}
// B→A 交接的兩支公開端點與登入同一道速率限制。內部兌換（/internal/handoff/redeem）不套：
// 呼叫它的是 A 的伺服器（永遠是同一個 127.0.0.1），套了等於全站共用一格額度；那一支靠密鑰擋。
app.use(['/api/handoff/start', '/api/handoff/redeem'], handoffLimiter);

// ── Auth: password hashing (bcrypt) + stateless HMAC session tokens ──
const BCRYPT_ROUNDS = 10;

// Signing secret for session tokens. Set SESSION_SECRET in production so tokens
// survive restarts; otherwise a random per-boot secret is used (tokens reset on restart).
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('[Auth] SESSION_SECRET not set — using a random per-boot secret. Set SESSION_SECRET in production to keep sessions valid across restarts.');
}
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * 一位家長的識別鍵 —— **通行證裡裝的、資料層唯一認得的那個值**。
 *
 * `users.id` 的十進位字串。#27 之後只有這一種來源 —— 登入只剩手機號，而那條
 * 路徑寫不進資料庫就明確失敗，不會發出一張指向記憶體帳號的通行證。
 *
 * 電子郵件註冊那條路曾經發過 `mem:N` 形狀的識別鍵（資料庫寫入失敗時退回記憶
 * 體），舊的通行證因此可能還在某些瀏覽器裡。`toDbUserId` 的非數字防線留著，
 * 就是為了那些 token：拿 `mem:3` 去 `WHERE id = 3` 會讀到別人的孩子檔案。
 *
 * 對外不做任何承諾：它是不透明的字串，客戶端只負責原封不動送回來。
 */
type UserId = string;

function signToken(userId: UserId): string {
  const payload = b64url(JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }));
  const sig = b64url(crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest());
  return `${payload}.${sig}`;
}

// Returns the token's user id if the signature is valid and unexpired, else null.
function verifyToken(token: string | null | undefined): UserId | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = b64url(crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
    if (typeof data.uid !== 'string' || !data.uid) return null;
    if (typeof data.exp !== 'number' || Date.now() > data.exp) return null;
    return data.uid as UserId;
  } catch {
    return null;
  }
}

function getBearerToken(req: express.Request): string | null {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** 這次請求的家長是誰。沒帶通行證或通行證無效一律 `null`。 */
function currentUserId(req: express.Request): UserId | null {
  return verifyToken(getBearerToken(req));
}

/**
 * 把識別鍵換成資料庫的 `users.id`。記憶體模式的帳號回 `null` ——
 * 它在資料庫裡根本不存在，拿 `mem:3` 去 `WHERE id = 3` 會讀到別人的資料。
 */
function toDbUserId(userId: UserId | null): number | null {
  if (!userId || !/^\d+$/.test(userId)) return null;
  const id = Number(userId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * 通行證上的識別鍵換回帳號本身。帳號已被刪除、或那是一個記憶體模式的識別鍵
 * （資料庫模式下不成立）時回 `null` —— 呼叫端一律當作「登入狀態已失效」。
 *
 * 簽章有效不等於帳號還在，這一步是那個差別。
 */
async function findSessionUser(userId: UserId | null): Promise<any | null> {
  const id = toDbUserId(userId);
  if (id === null) return null;
  return mysqlDb.findUserById(id);
}

/**
 * 雜湊一個一次性的秘密。#27 之後只剩**驗證碼**這一個呼叫端 —— 密碼登入已經
 * 下線，這個系統不再收任何一組密碼，函式名字也就不再提到密碼。
 *
 * 一併消失的是舊的 `verifyPassword`：它對非 bcrypt 的儲存值會退回
 * `明文 === 明文`，而那條退路在驗證碼上是一個洞（`sms_codes` 裡若因故存進明碼，
 * 明碼會直接比對成功，唯一的症狀是「登入正常」）。核對驗證碼因此直接用
 * `bcrypt.compare`，沒有任何一條非雜湊的旁路。
 */
async function hashSecret(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

// ── 手機號驗證碼登入（#25）──
//
// 純驗證碼登入沒有獨立的「註冊」動作：第一次驗證成功即建立帳號，歸屬在那一刻
// 寫入，此後不變。家長端因此只需要兩個動作 —— 索取、核對。

/** 中國大陸手機號。專家預約與登入是同一組規則，只寫一份。 */
const PHONE_PATTERN = /^1[3-9]\d{9}$/;

/**
 * 驗證碼有效期。短到被側錄也來不及用，長到來得及切出去看簡訊再切回來。
 *
 * 單位是**秒**，因為到期時刻是交給資料庫算的（`createSmsCode` 的
 * `DATE_ADD(NOW(), INTERVAL ? SECOND)`）—— 這一整張表只有一個時鐘。
 */
const SMS_CODE_TTL_SEC = 5 * 60;

/**
 * 兩次索取之間的等待。
 *
 * 單位是**秒**而不是毫秒，因為比較的對象是資料庫算出來的 `age_sec` ——
 * 兩個單位在同一段程式裡並存，遲早會有人拿其中一個去減另一個。
 */
const SMS_CODE_COOLDOWN_SEC = 60;

/**
 * 同一筆驗證碼容許猜錯幾次。達到上限即鎖定該筆 —— 六位數字只有一百萬種，
 * 沒有上限的話，在有效期內慢慢猜是划得來的。
 */
const SMS_CODE_MAX_ATTEMPTS = 5;

/** 同一支手機號一天最多索取幾次。簡訊要錢，而收到的是一個真實的人。 */
const SMS_CODE_DAILY_MAX_PER_PHONE = 10;

/**
 * 同一個來源位址一天最多索取幾次。
 *
 * 上面那個上限是按號碼算的，所以擋不住換號碼：一台機器帶著一份號碼表跑過去，
 * 每一支都在自己的額度之內，帳單卻是整份的。這一道是按來源算的那一半。
 *
 * 預設值刻意比單一號碼寬很多：合作公司的 iPad 是一整間診所共用一個對外位址，
 * 一天服務幾十位家長是正常使用。可用 `SMS_IP_DAILY_MAX` 依現場調整，
 * 設成 0 即停止一切按位址計費的發送（`readIntEnv` 收 0，`|| 50` 會吃掉它）。
 */
const SMS_CODE_DAILY_MAX_PER_IP = readIntEnv('SMS_IP_DAILY_MAX', 50);

/**
 * 把來源位址收斂成一個「同一個接取點」的鍵。
 *
 * 直接拿 `req.ip` 當鍵，上面那道上限有兩個洞，而且兩個都不必花錢：
 *
 *   - **表示法**：同一個 IPv4 客戶端會以 `::ffff:203.0.113.9` 或 `203.0.113.9`
 *     出現（取決於 socket 家族與前面幾層代理），兩種字串各算一個來源，
 *     額度直接翻倍。新測試裡那句「不寫死 127.0.0.1」講的就是這件事。
 *   - **IPv6 的位址量**：一般接取拿到的是一整段 /64，也就是 2^64 個位址 ——
 *     換位址跟換字串一樣便宜。按單一位址算等於沒有算，所以截到 /64：
 *     那才是 ISP 實際配給「一個接取點」的粒度。
 *
 * 收斂後的值同時是寫進 `request_ip` 的值，計數與紀錄因此永遠是同一個鍵。
 */
function normalizeRequestIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const ip = raw.trim().toLowerCase();
  if (!ip) return null;

  // IPv4-mapped IPv6 就是那個 IPv4 位址，不是另一個來源。
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;

  // IPv6 → /64。`::` 可能吃掉了中間任意多段，先補回來再取前四段。
  let groups: string[];
  if (ip.includes('::')) {
    const [head, tail] = ip.split('::');
    const headParts = head ? head.split(':') : [];
    const tailParts = tail ? tail.split(':') : [];
    const missing = Math.max(8 - headParts.length - tailParts.length, 0);
    groups = [...headParts, ...Array(missing).fill('0'), ...tailParts];
  } else {
    groups = ip.split(':');
  }
  return `${groups.slice(0, 4).map(g => g || '0').join(':')}::/64`;
}

/** 六位數字，取自 CSPRNG。`Math.random` 的輸出是可預測的。 */
function generateSmsCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * 展示環境的固定驗證碼（`src/demoLogin.ts`）。只有資料庫在本機時才收，否則程序起不來。
 * 設了它：索取驗證碼不送簡訊、不套防刷（沒有簡訊費、也沒有真人會被轟炸），其餘照正式那一條走。
 */
const DEMO_LOGIN_CODE = resolveDemoLoginCode(process.env.DEMO_LOGIN_CODE, process.env.MYSQL_HOST);

/**
 * 審核專用的測試帳號（`src/reviewLogin.ts`，微信支付 H5 審核用）：只有那一支手機號拿固定驗證碼、不送簡訊。
 * 只在專案 A；格式不對或只設一半起不來。審核通過後把兩行拿掉。
 */
const REVIEW_LOGIN_PARSED = resolveReviewLogin(process.env.REVIEW_LOGIN_PHONE, process.env.REVIEW_LOGIN_CODE);
const REVIEW_LOGIN = APP_MODE === 'full' ? REVIEW_LOGIN_PARSED : null;

// ── coze-coding-dev-sdk LLM client ──
const llmConfig = new Config();
const llmClient = new LLMClient(llmConfig);
const LLM_REPORT_MODEL = 'doubao-seed-2-0-pro-260215';
const LLM_QWEN_MODEL = 'qwen-3-5-plus-260215';

async function callLLMJSON(systemPrompt: string, userPrompt: string, model: string = LLM_REPORT_MODEL): Promise<any> {
  const response = await llmClient.invoke(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    { model, temperature: 0.7 }
  );
  const cleaned = response.content.replace(/```json/gi, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

// Initialize Gemini client lazily to avoid crashing on start if GEMINI_API_KEY is not defined yet
let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key === 'MY_GEMINI_API_KEY') {
      throw new Error('GEMINI_API_KEY is not set in secrets or environment.');
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// DashScope (Alibaba Qwen) helpers — OpenAI-compatible mode
const DASHSCOPE_COMPAT_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
const QWEN_REPORT_MODEL = process.env.QWEN_REPORT_MODEL || 'qwen3.7-max';
const QWEN_ASR_MODEL = process.env.QWEN_ASR_MODEL || 'qwen3-asr-flash';
const QWEN_VL_MODEL = process.env.QWEN_VL_MODEL || 'qwen3-vl-plus';

function getDashScopeKey(): string | null {
  const key = process.env.DASHSCOPE_API_KEY || process.env.ALI_LLM_API_KEY;
  if (!key || key === 'MY_DASHSCOPE_API_KEY') return null;
  return key;
}

// Uses axios (not global fetch) because @cloudbase/node-sdk pulls in web-streams-polyfill,
// which replaces the global ReadableStream and makes undici's fetch throw
// `webidl.is.ReadableStream` on some Node versions. axios goes through http/https directly.
async function postDashScope(key: string, payload: any): Promise<{ status: number; data: any }> {
  const resp = await axios.post(DASHSCOPE_COMPAT_URL, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    timeout: 120000,
    maxBodyLength: Infinity,
    validateStatus: () => true
  });
  return { status: resp.status, data: resp.data };
}

async function callQwenJSON(model: string, systemPrompt: string, userPrompt: string): Promise<any> {
  const key = getDashScopeKey();
  if (!key) throw new Error('DASHSCOPE_API_KEY is not configured.');

  const resp = await postDashScope(key, {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    response_format: { type: 'json_object' },
    // Flagship Qwen models default to deep-thinking mode, far too slow for a synchronous report request
    enable_thinking: false
  });

  if (resp.status < 200 || resp.status >= 300) {
    const errText = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
    throw new Error(`DashScope ${model} request failed (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const raw = resp.data;
  const content = raw.choices?.[0]?.message?.content;
  if (!content) throw new Error('DashScope returned empty content.');
  const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

// Shared multi-engine cascade for JSON report generation.
// Qwen SDK -> Doubao SDK -> DashScope Qwen. Throws if every engine fails.
async function generateReportJSON(systemInstruction: string, prompt: string): Promise<{ report: any; aiEngine: string }> {
  try {
    return { report: await callLLMJSON(systemInstruction, prompt, LLM_QWEN_MODEL), aiEngine: LLM_QWEN_MODEL };
  } catch (e1: any) {
    console.warn(`Qwen SDK (${LLM_QWEN_MODEL}) failed, trying Doubao:`, e1.message);
    try {
      return { report: await callLLMJSON(systemInstruction, prompt, LLM_REPORT_MODEL), aiEngine: LLM_REPORT_MODEL };
    } catch (e2: any) {
      console.warn(`Doubao SDK (${LLM_REPORT_MODEL}) failed, trying DashScope:`, e2.message);
      return { report: await callQwenJSON(QWEN_REPORT_MODEL, systemInstruction, prompt), aiEngine: QWEN_REPORT_MODEL };
    }
  }
}

// Vision call: send an ordered list of base64 JPEG frames + a prompt to qwen3-vl,
// treating the frames as a sampled video sequence. Returns parsed JSON.
async function callQwenVision(frames: string[], prompt: string): Promise<any> {
  const key = getDashScopeKey();
  if (!key) throw new Error('DASHSCOPE_API_KEY is not configured.');

  const content: any[] = [{ type: 'text', text: prompt }];
  frames.forEach(f => content.push({ type: 'image_url', image_url: { url: f } }));

  const resp = await postDashScope(key, {
    model: QWEN_VL_MODEL,
    messages: [{ role: 'user', content }]
  });

  if (resp.status < 200 || resp.status >= 300) {
    const errText = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
    throw new Error(`Qwen VL request failed (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const raw = resp.data;
  const msg = raw.choices?.[0]?.message?.content;
  const text = typeof msg === 'string'
    ? msg
    : Array.isArray(msg) ? msg.map((c: any) => c.text || '').join('') : '';
  if (!text) throw new Error('Qwen VL returned empty content.');
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

// 舊版 T1 報告的本地模板（開關 `T1_REPORT_REAL` 關著、或專案 B 時用）搬到 `src/t1report/legacy.ts`，
// 輸出一字不變；比對腳本 `scripts/t1-report-compare.ts` 也呼叫同一支。
function generateFallbackReport(child: any, scores: any[]) {
  // adhd 走不到這裡（/api/report 在白名單外），型別上當成 B。
  return generateLegacyFallbackReport(child, scores, APP_MODE === 'adhd' ? 't1only' : APP_MODE);
}

/**
 * 新版 T1 報告（`T1_REPORT_REAL`）用的引擎：與舊版 `/api/report` 同一串 —— Qwen → 豆包 → DashScope
 * （`generateReportJSON`）→ Gemini。整串都失敗就丟例外，由 `generateT1Report` 退模板。
 */
async function t1ReportEngine(system: string, user: string): Promise<{ report: unknown; aiEngine: string }> {
  try {
    return await generateReportJSON(system, user);
  } catch (err: any) {
    console.warn('[T1 report] Qwen/Doubao/DashScope all failed, trying Gemini:', err?.message);
    const response = await getGeminiClient().models.generateContent({
      model: 'gemini-3.5-flash',
      contents: user,
      config: { systemInstruction: system, responseMimeType: 'application/json' },
    });
    const cleaned = (response.text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
    return { report: JSON.parse(cleaned), aiEngine: 'gemini-3.5-flash' };
  }
}

// API endpoint for generating assessment report (combining static and dynamic Gemini call query)
app.post('/api/report', async (req: express.Request, res: express.Response) => {
  try {
    const { child, scores } = req.body;
    if (!child || !scores || !Array.isArray(scores)) {
      res.status(400).json({ error: 'Missing child profile or assessment scores in body.' });
      return;
    }
    // T1 收費（B）：還沒解鎖不產報告。只擋畫面等於沒擋。
    if (!(await passT1Gate(t1PayDeps, req, res))) return;

    if (T1_REPORT_REAL) {
      // 雙語（`T1_BILINGUAL`）：家長畫面是英文時前端帶 `lang: 'en'`，產英文報告（快照帶 `lang: 'en'`）；開關關著一律中文。
      const english = T1_BILINGUAL && req.body?.lang === 'en';
      const nextStep = APP_MODE === 't1only' ? 'expert' as const : 't2' as const;
      const pipeline = { salvage: T1_REPORT_SALVAGE, split: T1_REPORT_SPLIT };
      const outcome = english
        ? await generateT1ReportEn(t1ReportInputOf(child, scores), t1ReportEngine, { nextStep, ...pipeline })
        : await generateT1Report(t1ReportInputOf(child, scores), t1ReportEngine, {
          ...(T1_REPORT_1022 ? { writing: '1022' as const } : {}),
          nextStep,
          ...pipeline,
        });
      if (outcome.replaced.length) {
        console.warn(`[T1 report] repaired (${outcome.aiEngine}) ${outcome.replaced.join(', ')}:`, outcome.errors.slice(0, 8).join(' | '));
      }
      if (!outcome.isAiGenerated) {
        console.warn(`[T1 report] template (${outcome.aiEngine}):`, outcome.errors.slice(0, 8).join(' | '));
      }
      res.json({
        report: outcome.report,
        isAiGenerated: outcome.isAiGenerated,
        aiEngine: outcome.aiEngine,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    let reportData;
    let isAiGenerated = false;
    let aiEngine = 'fallback_template';

    const scoresSummaryStr = scores.map(s =>
      `- 维度：${s.dimensionName} | 阶：${s.tierId} | 本次筛查量表：${s.scaleName} | 分数：${s.score}/${s.maxScore} | 状态：${s.status}`
    ).join('\n');

    const reportSystemInstruction = 'You are a compassionate pediatric neuro-rehabilitation expert. You strictly return output as a single, valid JSON block exactly matching the instructed schema, with no markdown codeblocks, no front/end spacing, in Chinese language.';

    const basePrompt = `您是一位在儿童神经康复、脑科学发育及儿童成长心理学领域深耕20年的首席临床医学主任医生。
请针对以下儿童的基础发育筛查详细数据，结合${BRAND_NAME}儿童康复的“9维3层分层神经系统检测”理念，为其生成一份深度、高精准、温暖且富有专业建设意义的“AI脑神经分层网络智能评估报告”。

儿童档案:
- 姓名: ${child.name}
- 年龄: ${child.ageMonth}个月
- 性别: ${child.gender === 'boy' ? '男孩' : '女孩'}

已评估的多维度量表及评分结果:
${scoresSummaryStr}

请注意：
1. 您必须严格按照指定的JSON数据格式输出（不要夹杂任何额外的文字、\`\`\`json 格式标记，只返回标准的可解析的JSON对象）。
2. 在您的神经环路发育状态分析中，请以专业脑神经突触偶联、脑功能定位（如前额叶、小脑精细区、前庭反射等）、以及神经可塑性等先进脑科学概念给予严密解析，既要表现医学大师的透彻，又要字字充满对受测儿童的厚爱与成长温煦。
3. 训练建议及家庭指导方案要有极强的动作实操逻辑，不要给出假大空的敷衍建议。${WEARABLES_PROMPT_CLAUSE}
4. metrics（百分值度区间在45至98之间）要根据上面的筛查分值客观联动。
5. ${PARENT_WORDING_CLAUSE}
`;

    // Qwen has no responseSchema equivalent, so the JSON contract is embedded in the prompt
    const qwenPrompt = basePrompt + `
你必须严格返回以下JSON结构（字段齐全，不要任何额外文字或\`\`\`json标记）：
{
  "summary": "一句话总结该名受测少儿此时的核心脑成长特征（60-120字）",
  "neuralPathwayAnalysis": "深入剖析孩子当前的脑网络状态、感觉中枢协调性、前额皮层控制环等神经反射弧状态（100-250字）",
  "rehabSuggestions": ["训练方案建议（共3至4条）"],
  "homeGuidance": ["家庭场景协作活动（共3条）"],
  "prognosisPrediction": "3-6个月后的发展轨迹预判（100字左右）",
  "criticalMetrics": {
    "neuralPlasticity": 45至98的整数,
    "sensoryIntegration": 45至98的整数,
    "familyEnvironmentScore": 45至98的整数,
    "motorControlIndex": 45至98的整数
  }
}`;

    // Engine 1: Qwen 3.5 Plus via SDK (primary)
    try {
      reportData = await callLLMJSON(reportSystemInstruction, qwenPrompt, LLM_QWEN_MODEL);
      isAiGenerated = true;
      aiEngine = LLM_QWEN_MODEL;
    } catch (qwenSdkErr: any) {
      console.warn(`Qwen SDK (${LLM_QWEN_MODEL}) report generation failed, trying Doubao:`, qwenSdkErr.message);

      // Engine 2: Doubao Seed via SDK (secondary)
      try {
        reportData = await callLLMJSON(reportSystemInstruction, qwenPrompt, LLM_REPORT_MODEL);
        isAiGenerated = true;
        aiEngine = LLM_REPORT_MODEL;
      } catch (sdkErr: any) {
        console.warn(`Doubao SDK (${LLM_REPORT_MODEL}) also failed:`, sdkErr.message);

        // Engine 3: Alibaba Qwen via DashScope (tertiary)
        try {
          reportData = await callQwenJSON(QWEN_REPORT_MODEL, reportSystemInstruction, qwenPrompt);
          isAiGenerated = true;
          aiEngine = QWEN_REPORT_MODEL;
        } catch (qwenErr: any) {
          console.warn(`Qwen (${QWEN_REPORT_MODEL}) also failed, trying Gemini:`, qwenErr.message);

          // Engine 4: Google Gemini (quaternary)
          try {
        const gClient = getGeminiClient();
        const response = await gClient.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: basePrompt,
          config: {
            systemInstruction: 'You are a compassionate pediatric neuro-rehabilitation expert. You strictly return output as a single, valid JSON block exactly matching the instructed schema, with no markdown codeblocks, no front/end spacing, in Chinese language.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description: '一句话总结该名受测少儿此时的核心脑成长特征，字数在60-120格内。'
                },
                neuralPathwayAnalysis: {
                  type: Type.STRING,
                  description: '深入剖析孩子当前的脑软硬件网络状态、感觉中枢协调性、前额皮层控制环等神经反射弧状态（100-250字）。'
                },
                rehabSuggestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '输出具有极强指导力、适合由康复师或家长辅导的长效训练方案建议列表（3至4条）。'
                },
                homeGuidance: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '设计可在客厅、卧室、游乐园便捷操演的、富有趣味游戏性质、结合运动腰带或脑控智能头戴设备的家庭场景协作活动（3条）。'
                },
                prognosisPrediction: {
                  type: Type.STRING,
                  description: '中肯预判在实施针对性家庭训练3-6个月后的脑环路发展轨迹图景与给家长的鼓励话术（100字左右）。'
                },
                criticalMetrics: {
                  type: Type.OBJECT,
                  properties: {
                    neuralPlasticity: { type: Type.INTEGER, description: '脑神经可 plasticity 发育潜力指数（45-98）' },
                    sensoryIntegration: { type: Type.INTEGER, description: '感觉统合大脑协同度指数（45-98）' },
                    familyEnvironmentScore: { type: Type.INTEGER, description: '家庭氛围赋能康复支持支持系数（45-98）' },
                    motorControlIndex: { type: Type.INTEGER, description: '运动姿势力线控制指数（45-98）' }
                  },
                  required: ['neuralPlasticity', 'sensoryIntegration', 'familyEnvironmentScore', 'motorControlIndex']
                }
              },
              required: ['summary', 'neuralPathwayAnalysis', 'rehabSuggestions', 'homeGuidance', 'prognosisPrediction', 'criticalMetrics']
            }
          }
        });

        const responseText = response.text || '';
        const cleanedResponse = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
        reportData = JSON.parse(cleanedResponse);
        isAiGenerated = true;
        aiEngine = 'gemini-3.5-flash';
          } catch (apiErr: any) {
            console.warn('Gemini also unavailable, using local template engine:', apiErr.message);
            reportData = generateFallbackReport(child, scores);
            isAiGenerated = false;
            aiEngine = 'fallback_template';
          }
        }
      }
    }

    res.json({
      report: reportData,
      isAiGenerated,
      aiEngine,
      createdAt: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown internal assessment error.' });
  }
});

// ── Paid-content gate for the tier-2/3 endpoints ──
//
// The frontend paywall decides what a parent *sees*; this decides what they can
// actually *fetch*. Without it the wall is decorative: these endpoints took no
// token at all, so anyone who knew the path got the paid report for free — and
// the parent who paid ¥19.9 would have bought something everyone already had.
// Same lesson as the APP_MODE work: a check that only exists in the bundle is
// not a check.
//
// Memory mode deliberately allows everything. With no durable store no purchase
// can exist (/api/payment/create returns 503 for that very reason), so enforcing
// here would only kill deep assessment on the demo deployment and protect
// nothing. The moment MYSQL_* is set this becomes a real gate — and startup logs
// which of the two is in effect, because a silently-open paywall is exactly the
// kind of thing nobody notices until the revenue is missing.
type UnlockDenial = { status: number; body: { error: string; code: string } };

async function denyIfLocked(req: express.Request, dimensionId: unknown): Promise<UnlockDenial | null> {
  if (!mysqlDb.isConfigured()) return null;
  // Demo switch. Sits above the dimension check on purpose: the demo paywall's
  // skip entry sends the parent straight into the assessment without a purchase,
  // so a 400 here would break the very flow this flag exists to show.
  if (PAYWALL_OFF) return null;

  // No dimension means we cannot tell what was purchased. Refuse rather than
  // guess — guessing wrong in the permissive direction gives away paid content.
  if (typeof dimensionId !== 'string' || !DIMENSIONS_DATA.some(d => d.id === dimensionId)) {
    return { status: 400, body: { error: '缺少有效的维度标识。', code: 'DIMENSION_REQUIRED' } };
  }

  const userId = currentUserId(req);
  if (!userId) return { status: 401, body: { error: '请先登录后再使用深度评估。', code: 'UNAUTHENTICATED' } };

  const user = await findSessionUser(userId);
  if (!user) return { status: 401, body: { error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' } };

  const owned = await mysqlDb.listUnlockedDimensions(user.id);
  if (!owned.includes(dimensionId)) {
    return { status: 403, body: { error: '尚未解锁该维度的深度评估。', code: 'LOCKED' } };
  }
  return null;
}

/**
 * Applies denyIfLocked and writes the rejection. True means "already answered, stop".
 *
 * ⚠️ `dimensionId` must be the dimension the endpoint is about to SERVE, not a
 * field the caller can vary independently of the content. Getting this wrong is
 * not a small mistake: the first version of this gate checked a body field while
 * `/api/specialized-report` built its report from a *separate* body field
 * (`dimensionName`), so one ¥19.9 purchase unlocked all nine dimensions —
 * send the dimension you own, name the one you want. Endpoints that serve a
 * fixed dimension now pass a server-side constant; the rest look the name up
 * from the id they gated on.
 */
async function rejectIfLocked(req: express.Request, res: express.Response, dimensionId: unknown): Promise<boolean> {
  const denial = await denyIfLocked(req, dimensionId);
  if (!denial) return false;
  res.status(denial.status).json(denial.body);
  return true;
}

// ── Paid-content gate for T2 ──
//
// T2 is bought once, whole (ticket #45): one entitlement row per parent,
// `scope = 't2'`, no dimension. So this gate asks a yes/no question and has no
// dimension to be tricked about — the entire class of bug that denyIfLocked's
// comment describes cannot occur here, because there is nothing to name.
//
// A t3 entitlement does NOT open T2. They are two products: nine per-dimension
// purchases were the old model, and the migration marked every existing row
// 't3' precisely so they could not silently become free T2.
//
// Memory mode and the demo switch pass, same as the dimension gate — no durable
// store means no purchase can exist, and the demo paywall's skip entry sends the
// parent straight in.
async function denyIfT2Locked(req: express.Request, userId: UserId | null = currentUserId(req)): Promise<UnlockDenial | null> {
  if (!mysqlDb.isConfigured()) return null;
  if (PAYWALL_OFF) return null;

  if (!userId) return { status: 401, body: { error: '请先登录后再使用深度评估。', code: 'UNAUTHENTICATED' } };

  const user = await findSessionUser(userId);
  if (!user) return { status: 401, body: { error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' } };

  if (!(await mysqlDb.hasT2Unlock(user.id))) {
    // 訓練計劃包含 T2（#91）：有一段還沒到期的使用權就放行。
    if (TRAINING_PLAN && (await trainingPassOf(user.id)).active) return null;
    return { status: 403, body: { error: '尚未解锁深度评估。', code: 'LOCKED' } };
  }
  return null;
}

/**
 * Paths under `/api/t2` that stay open to a parent who has not paid.
 *
 * One: the paywall must say how many questions the child will answer BEFORE
 * asking for money (spec §9.2). Gating it would leave a price tag and nothing
 * else on the screen. (`/diagnosis` used to be the second one; the diagnosis
 * direction was removed on 2026-09-29 at the product owner's request.)
 *
 * The handler still requires a signed-in parent — "open" here means "not
 * behind the purchase", not "anonymous". The plan is computed from THIS
 * parent's child and screening; there is nothing to compute for nobody.
 *
 * Written as an allowlist, not as "remember to call the gate in each handler".
 * The 2026-07-31 bypass was exactly a per-handler check that one handler got
 * wrong; a guard on the prefix means the endpoints ticket #57 adds are closed
 * by default and opening one takes a deliberate line right here.
 */
const T2_OPEN_PATHS = new Set(['/plan']);

/**
 * `.ics` 那一支（相對 `/api/t2`）。它是唯一一支除了 Bearer 之外還認短時效連結的（票 B7，
 * `src/t2/icsLink.ts`）：手機「加入日曆」是瀏覽器自己去開網址，那一次請求帶不了 `Authorization`。
 *
 * 這**不是**第三條免付費的路徑：閘門照樣檢查，只是「這位家長是誰」改從連結上讀。別的路徑上帶了 `?t=`
 * 一律不看。
 *
 * 比對時照 Express 的路由規則正規化（`isT2IcsPath`）：路由不分大小寫、容許結尾斜線，所以
 * `/PRACTICE-PREFS.ics`、`/practice-prefs.ics/` 也會進 `.ics` 那一支。閘門若只比一模一樣的字串，
 * 那幾種寫法會改看 Bearer，而路由看的是連結 —— 兩邊認的不是同一個人（付費的 B 帶著自己的 Bearer，
 * 就能替沒付費的 A 拿到 A 的日曆檔）。正規化之後，只要進得了那一支，閘門就照連結上的人檢查。
 */
const T2_ICS_PATH = '/practice-prefs.ics';

function isT2IcsPath(path: string): boolean {
  return path.toLowerCase().replace(/\/+$/, '') === T2_ICS_PATH;
}

/**
 * `.ics` 請求的家長是誰：帶了連結（`?t=`）就**只看連結** —— 壞的、過期的就是沒有人，不退回 Bearer；
 * 沒帶連結才看 Bearer。閘門與路由（`requireIcsParent`）用同一個規則，兩邊不會各認一個人。
 */
function t2IcsRequestUserId(req: express.Request): UserId | null {
  const link = req.query[ICS_LINK_PARAM];
  if (link === undefined) return currentUserId(req);
  return typeof link === 'string' ? readIcsLinkToken(link, SESSION_SECRET) : null;
}

/**
 * 「线上干预」的收費站（`src/t2/trainingGate.ts`，使用者 2026-09-29）：從報告轉到線上干預再收一次，
 * 現在 0 元、直接通過。沒設或 0 以外的值讓程序起不來（線上干預的訂單與權益還沒做）。
 */
const TRAINING_PRICE_FEN = resolveTrainingPriceFen(process.env.TRAINING_PRICE_FEN);

/**
 * 線上干預那幾支（週活動、片庫、單支活動、打卡、提醒）自己的收費站，疊在 T2 閘門**後面**（ADR-0012：先買 T2，
 * 才能在 T2 報告裡買線上干預）。這一支只管線上干預的權益：要登入；價錢是 0 就放行。記憶體模式、展示開關同 T2 閘門放行。
 */
/** 居家訓練使用權的資料層（`TRAINING_PLAN`，#91）。 */
const TRAINING_PASS_DEPS: TrainingPassDeps = {
  list: listTrainingPasses,
  insert: insertTrainingPass,
  hasScaleT2Report: userId => hasScaleT2Findings(userId, NON_SCALE_TOOLKITS),
};

/**
 * 免費期間（`PAYWALL_FREE`）的居家訓練：登入的家長一律當成有一段沒有迄日的使用權（使用者 2026-10-27：
 * 「目前都是 demo 階段，不用實際要求價格跟兌換碼也可以進入」）。不寫進 `training_passes`、不發附送 ——
 * 開關一拿掉，沒買、沒兌換的家長照舊被帶到訓練計劃頁。
 */
const FREE_PERIOD_PASS: TrainingPassState = { active: true, endsOn: null, lastEndsOn: null };

/** 這位家長今天的使用權（`TRAINING_PLAN`，#91）。順手發 T2 附送的一個月。 */
function trainingPassOf(dbUserId: number): Promise<TrainingPassState> {
  if (PAYWALL_FREE) return Promise.resolve(FREE_PERIOD_PASS);
  return trainingPassState(TRAINING_PASS_DEPS, dbUserId, calendarDateOf(new Date()));
}

/**
 * 線上干預那幾支在 `TRAINING_PLAN` 開著時的閘門：只看使用權（取代 T2 閘門＋線上干預收費站）。
 * 展示開關（`PAYWALL_DEMO_OPEN`）只管 T2；免費期間（`PAYWALL_FREE`）連居家訓練也放行（`trainingPassOf`，使用者 2026-10-27
 * 推翻規格三「免費期間不讓居家訓練變免費」）。記憶體模式照其他閘門放行。
 */
async function denyIfNoTrainingPass(userId: UserId | null): Promise<UnlockDenial | null> {
  if (!mysqlDb.isConfigured()) return null;
  if (!userId) return { status: 401, body: { error: '请先登录后再使用居家训练。', code: 'UNAUTHENTICATED' } };
  const user = await findSessionUser(userId);
  if (!user) return { status: 401, body: { error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' } };
  if ((await trainingPassOf(user.id)).active) return null;
  return { status: 403, body: { error: '还没有开通居家训练，或已经到期。', code: 'TRAINING_PASS_REQUIRED' } };
}

async function denyIfTrainingLocked(userId: UserId | null): Promise<UnlockDenial | null> {
  if (!mysqlDb.isConfigured()) return null;
  if (PAYWALL_OFF) return null;

  if (!userId) return { status: 401, body: { error: '请先登录后再使用线上干预。', code: 'UNAUTHENTICATED' } };
  const user = await findSessionUser(userId);
  if (!user) return { status: 401, body: { error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' } };

  // 現在免費：收費時在這裡看線上干預的權益（見 trainingGate.ts 檔頭）。
  if (TRAINING_PRICE_FEN === 0) return null;
  return { status: 403, body: { error: '尚未开通线上干预。', code: 'TRAINING_LOCKED' } };
}

// Mounted on tier2Only rather than paidOnly: in project B these paths must not
// exist at all (B has no T2), and a guard that answered 403 there would confirm
// the endpoint exists. Same never-mounted-Router trick as the rest of tier 2.
tier2Only.use('/api/t2', async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    if (T2_OPEN_PATHS.has(req.path)) {
      next();
      return;
    }
    const userId = isT2IcsPath(req.path) ? t2IcsRequestUserId(req) : currentUserId(req);
    // 線上干預要先買過 T2，再過自己的收費站（現在免費；ADR-0012）；其餘照舊只看 T2。
    // `TRAINING_PLAN`（#91）：線上干預只看使用權。
    const denial = TRAINING_PLAN && isTrainingPath(req.path)
      ? await denyIfNoTrainingPass(userId)
      : (await denyIfT2Locked(req, userId)) ?? (isTrainingPath(req.path) ? await denyIfTrainingLocked(userId) : null);
    if (denial) {
      res.status(denial.status).json(denial.body);
      return;
    }
    next();
  } catch (err: any) {
    // Express 4 does not catch rejected promises from middleware. Without this
    // the request hangs until the client gives up — and a hanging paywall reads
    // as "the site is broken", not as "you have not paid".
    console.error('[Payment] T2 gate failed:', err.message);
    res.status(500).json({ error: '无法确认深度评估权益，请稍后重试。' });
  }
});

// ── T2 入口：題量預估（票 #56，規格 §4.4–4.5、§9.2）──
//
// `GET /api/t2/plan`：依這位家長的孩子與最新篩查算 `planT2()`（純函式，`src/t2/routing.ts`），
// 附上前端要的兩樣：九碼標記、入口要不要出現（`entranceState`）。在 `T2_OPEN_PATHS` 上：付費前就要顯示題量。
//
// 診斷方向（「医生是否已告知诊断方向」十選一、`PUT /api/t2/diagnosis`、`?diagnosis=`）2026-09-29 依使用者
// 要求前後端一起拿掉：入口不再問、題量與報告都不再帶它。`t2_intake` 表與舊資料留在資料庫裡不動（不再讀寫）；
// 規則引擎 `planT2` 的第三個參數（客戶的診斷方向表）也還在，只是沒有人傳。
//
// 月齡用**實足月齡**（CONTEXT.md）：路由決定的是「現在該做哪一段」，出生日期對今天算；
// 舊檔案沒有出生日期就退回檔案上的 `ageMonth`（與篩查那一側同一條退路）。
//
// 記憶體模式：孩子與篩查讀 `offlineUserData`（`/api/db/save` 的熱備份）—— 展示站沒有資料庫也要看得到入口長什麼樣子。

/** 這位家長的孩子與篩查結果。資料庫模式讀 `user_data`，否則讀記憶體熱備份；都沒有回 `null`。 */
async function loadParentData(userId: UserId): Promise<{ child: any; completedScores: any[] } | null> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    const row = await withTimeout(mysqlDb.getUserDataByUserId(dbUserId), 2000);
    const parsed = row ? mysqlDb.parseUserDataRow(row) : null;
    if (!parsed) return null;
    return { child: parsed.child ?? null, completedScores: Array.isArray(parsed.completedScores) ? parsed.completedScores : [] };
  }
  const local = offlineUserData.get(userId);
  if (!local) return null;
  return { child: local.child ?? null, completedScores: Array.isArray(local.completedScores) ? local.completedScores : [] };
}

/**
 * 孩子檔案的建檔時間（`child.t2Since`，審查 #20）：T2 的作答與報告只掛在家長帳號上，家長「清除档案」再建一個孩子時，
 * 前一個孩子的 T2 會原封不動帶過來。建新檔時記下這個時間（伺服器的鐘，`/api/db/save`），T2 只看這之後的；
 * 舊檔案沒有就是 `null`（不篩）。資料不刪。
 */
async function t2SinceOf(userId: UserId): Promise<number | null> {
  const since = (await loadParentData(userId))?.child?.t2Since;
  const ms = typeof since === 'string' ? Date.parse(since) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

function sinceFilter<T extends { createdAt: string }>(since: number | null): (r: T) => boolean {
  return r => since === null || Date.parse(r.createdAt) >= since;
}

/**
 * 存檔時的建檔時間（審查 #20）：前端本機的孩子物件沒有這個欄位，回存時從資料庫那一份帶過來；
 * 先前沒有孩子（第一次建檔、或剛清除檔案）才從現在起算。讀不到原本那一份就不動 —— 寧可不篩，
 * 也不要把一個舊孩子誤當成新檔、藏掉他的 T2。
 */
async function withT2Since(userId: UserId, child: any): Promise<any> {
  if (!child || typeof child !== 'object' || Array.isArray(child)) return child;
  let previous: any;
  try {
    previous = (await loadParentData(userId))?.child ?? null;
  } catch {
    return child;
  }
  // 只認伺服器記的：前端送來的 `t2Since` 一律不看
  const { t2Since: _ignored, ...rest } = child;
  if (previous && typeof previous === 'object') {
    return typeof previous.t2Since === 'string' ? { ...rest, t2Since: previous.t2Since } : rest;
  }
  return { ...rest, t2Since: new Date().toISOString() };
}

/**
 * 孩子今天的實足月齡。出生日期算得出來就用它；算不出來（舊檔案沒有出生日期）退回檔案上的
 * `ageMonth`。兩個都沒有回 `null` —— 不猜一個數字，`planT2` 對月齡是嚴格的。
 */
function liveAgeMonthOf(child: any): number | null {
  if (!child || typeof child !== 'object') return null;
  if (typeof child.birthDate === 'string') {
    const fromBirth = calculateAgeMonth(child.birthDate);
    if (fromBirth !== null) return fromBirth;
  }
  return Number.isInteger(child.ageMonth) && child.ageMonth >= 0 ? child.ageMonth : null;
}

/** T2 端點共用的登入檢查。回 `null` 代表已經回應（401），呼叫端直接 return。 */
async function requireT2Parent(req: express.Request, res: express.Response): Promise<UserId | null> {
  const userId = currentUserId(req);
  if (!userId) {
    res.status(401).json({ error: '请先登录后再查看深度评估。', code: 'UNAUTHENTICATED' });
    return null;
  }
  if (await sessionAccountMissing(userId)) {
    res.status(401).json({ error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' });
    return null;
  }
  return userId;
}

// T2 v3（`T2_RECOMMEND_V3`）：入口改成量表推薦引擎的輸出（客規 §13.2；推薦規格 §5）。
// 「近 3 個月做過的」＝完整版近 90 天每支最新一筆（R-29）；家長端的字在 `parentPlanV3`，客規原句不出去；T3 不回。
// `completed` 是近 90 天做完的（入口與作答清單標「已完成」）。
// 清單用不排除做過的那一份（`run.full`，報告快照的「推了哪些」也是它）：排除做過的再算，引擎會以為那個方面還沒有問卷、
// 補推別份，清單永遠做不完（審查 #3）。做過的留在清單裡打勾；「N 项」與價錢因此不會越做越少（使用者 2026-10-15）。
async function planV3(userId: UserId, child: any, t1Scores: any[], liveAgeMonth: number) {
  const recent = recentResultsV3(await loadT2ToolResultsV3(userId), new Date());
  const run = runRecommendation({ child, t1Scores, liveAgeMonth, doneCodes: recent.map(r => r.result.toolId) });
  return {
    ...parentPlanV3(run.full, run.itemsMissing, run.socialItems),
    ageMonth: run.ageM,
    // 作答用今天的月齡（早產 < 24 月矯正）與孩子檔案的情境 —— 畫面出的題要跟伺服器驗卷的同一份
    answerAgeMonth: correctedAgeMonth(liveAgeMonth, child?.gestationWeeks),
    context: childContextOf(child),
    completed: recent.map(r => ({ code: r.result.toolId, name: RECOMMEND_CONFIG.tools[r.result.toolId]?.name ?? r.result.toolId, createdAt: r.createdAt })),
  };
}

/**
 * 這位家長現在的 T2 安排，與卡上「N 项深度评估」的 N（`items`）。價錢照 N 分檔（`src/t2/pricing.ts`）：
 * `/api/t2/plan` 給畫面看的、`/api/payment/create` 實收的都從這一個函式算，畫面與帳單不會各數各的。
 */
type T2PlanOutcome =
  | { ok: true; plan: Record<string, unknown>; items: number }
  | { ok: false; status: number; body: { error: string; code: string } };

async function t2PlanFor(userId: UserId): Promise<T2PlanOutcome> {
  const data = await loadParentData(userId);
  const t1Scores = (data?.completedScores ?? []).filter((s: any) => s && typeof s === 'object' && s.tierId === 'T1');
  if (!data?.child || t1Scores.length === 0) {
    return { ok: false, status: 404, body: { error: '请先完成筛查，再查看深度评估的安排。', code: 'T1_REQUIRED' } };
  }
  const ageMonth = liveAgeMonthOf(data.child);
  if (ageMonth === null) {
    return { ok: false, status: 400, body: { error: '孩子档案里没有可用的月龄，请先补齐出生日期。', code: 'CHILD_AGE_REQUIRED' } };
  }

  if (T2_RECOMMEND_V3) {
    const plan = await planV3(userId, data.child, t1Scores, ageMonth);
    return { ok: true, plan, items: promoFromV3(plan).count };
  }

  const t1Flags = t1FlagsFromScores(t1Scores);
  // 暫行（使用者 2026-09-29）：每個被標記的維度只列一份、全部必做；選做／加測／補充問卷先不出（src/t2/interimPlan.ts）
  const full = planT2(t1Flags, ageMonth);
  const plan = SINGLE_FORM_PER_DIMENSION ? singleFormPlan(full, t1Flags) : full;
  const entrance = entranceState(plan, t1Flags);
  // 入口不出現（只導專家／全綠）就沒有卡，也沒有東西可賣
  return { ok: true, plan: { ...plan, t1Flags, entrance }, items: entrance === 'show' ? promoFromV2(plan).count : 0 };
}

tier2Only.get('/api/t2/plan', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    const outcome = await t2PlanFor(userId);
    if (!outcome.ok) {
      res.status(outcome.status).json(outcome.body);
      return;
    }
    // 價錢跟著 plan 走（每 3 項跳一檔，src/t2/pricing.ts）；沒有要做的是 null，畫面不出價錢
    res.json({ ...outcome.plan, pricing: t2PriceFor(outcome.items), ...(T2_RATER_V2 ? { raterV2: true } : {}) });
  } catch (err: any) {
    console.error('[T2] plan failed:', err.message);
    res.status(500).json({ error: '暂时无法读取深度评估的安排，请稍后重试。' });
  }
});

// ── T2 交卷與已完成清單（票 #57，規格 §9.1、§9.2）──
//
// `POST /api/t2/tool-results`：家長答完一支工具送上來。body 只有答案（`toolId`、`assessedAgeMonth`、
// `rater`、`pre`、`answers`），**分數是伺服器算的**（`scoreTool`）：窗口外、缺答、多餘的題、值域外
// 一律 400 且**不落表** —— 半套結果這種東西不存在（`scoring/index.ts` 檔頭）。算得出來就連同孩子
// 快照存一筆，**每次交卷一筆、不覆蓋**（§5.1「重做會是新的一筆」）。
// `GET /api/t2/tool-results`：這位家長每支工具**最新且完整**的一筆（挑法與 #52 的彙整同一個函式
// `latestCompleteResults`），每筆附這支對它餵的維度的 band —— 加測提示「星號做完且判留意或關注
// 才顯示」（#58）要的資料，前端不自己跑規則表。
//
// 兩支都在 T2 閘門後面（不在 `T2_OPEN_PATHS` 上）：未登入 401、沒買 403。B 模式整個前綴不存在。
//
// 回應的形狀兩支相同（`ToolResultEntry`：`id`、`createdAt`、`result`、`bands`），交卷成功後前端可以
// 直接把回應接到清單上、當場判斷要不要顯示加測提示，不必再 GET 一次。§9.2 那一格寫「回 `ToolResult`」，
// 這裡是它的超集（`result` 就是那份 `ToolResult`，一個欄位都沒動）。
//
// 記憶體模式：存 `offlineT2ToolResults` —— 展示站沒有資料庫也要走得完一支問卷。

const offlineT2ToolResults = new Map<UserId, ToolResultRecord[]>();
let offlineT2ToolResultSeq = 0;

/** 兩支端點回的一筆。 */
interface ToolResultEntry {
  id: number;
  createdAt: string;
  result: ToolResultRecord['result'];
  bands: ReturnType<typeof toolBands>;
}

function toolResultEntry(record: ToolResultRecord): ToolResultEntry {
  return { id: record.id, createdAt: record.createdAt, result: record.result, bands: toolBands(record.result) };
}

async function storeT2ToolResult(userId: UserId, childSnapshot: ChildSnapshot, result: ToolResultRecord['result']): Promise<ToolResultRecord> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    const id = await withTimeout(t2Store.insertToolResult(dbUserId, childSnapshot, result), 2000);
    return { id, createdAt: new Date().toISOString(), childSnapshot, result };
  }
  offlineT2ToolResultSeq += 1;
  const record: ToolResultRecord = { id: offlineT2ToolResultSeq, createdAt: new Date().toISOString(), childSnapshot, result };
  const list = offlineT2ToolResults.get(userId) ?? [];
  list.push(record);
  offlineT2ToolResults.set(userId, list);
  return record;
}

async function loadT2ToolResults(userId: UserId): Promise<ToolResultRecord[]> {
  const dbUserId = toDbUserId(userId);
  const records = mysqlDb.isConfigured() && dbUserId !== null
    ? await withTimeout(t2Store.listToolResults(dbUserId), 2000)
    : offlineT2ToolResults.get(userId) ?? [];
  return records.filter(sinceFilter(await t2SinceOf(userId)));
}

/** 交卷當下的孩子檔案。`ageMonth` 是今天算的實足月齡，可以與 body 的 `assessedAgeMonth` 不同（表單開著跨了月）。 */
function childSnapshotOf(child: any): ChildSnapshot {
  return {
    name: typeof child?.name === 'string' ? child.name : '',
    birthDate: typeof child?.birthDate === 'string' ? child.birthDate : null,
    gender: typeof child?.gender === 'string' ? child.gender : null,
    ageMonth: liveAgeMonthOf(child),
  };
}

// ── 完整版題庫的交卷（T2_RECOMMEND_V3，題庫規格 §8 R3g）──
//
// 同一支端點、同一張表；body 帶 `toolkitVersion: 'kit-20260923'` 才走這裡。規矩同上：伺服器算、拒算不落表、
// 每次交卷一筆。作答情境（有沒有上學、性別）取自孩子檔案，不收前端的；年級由家長送（學障兩支，可改）。
// 回應 `{id, createdAt, result}`：完整版的 0–3 已經在 `result.score.grade03`，不另附 band。

const offlineT2ToolResultsV3 = new Map<UserId, ToolResultRecordV3[]>();

function childContextOf(child: any): V3ChildContext {
  const sex = child?.gender === 'boy' ? 'male' : child?.gender === 'girl' ? 'female' : undefined;
  return {
    ...(typeof child?.inSchool === 'boolean' ? { inSchool: child.inSchool } : {}),
    ...(sex ? { sex } : {}),
  };
}

async function storeT2ToolResultV3(userId: UserId, childSnapshot: ChildSnapshot, result: ToolResultV3): Promise<ToolResultRecordV3> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    const id = await withTimeout(t2StoreV3.insertToolResultV3(dbUserId, childSnapshot, result), 2000);
    return { id, createdAt: new Date().toISOString(), childSnapshot, result };
  }
  offlineT2ToolResultSeq += 1;
  const record: ToolResultRecordV3 = { id: offlineT2ToolResultSeq, createdAt: new Date().toISOString(), childSnapshot, result };
  offlineT2ToolResultsV3.set(userId, [...(offlineT2ToolResultsV3.get(userId) ?? []), record]);
  return record;
}

async function loadT2ToolResultsV3(userId: UserId): Promise<ToolResultRecordV3[]> {
  const dbUserId = toDbUserId(userId);
  const records = mysqlDb.isConfigured() && dbUserId !== null
    ? await withTimeout(t2StoreV3.listToolResultsV3(dbUserId), 2000)
    : offlineT2ToolResultsV3.get(userId) ?? [];
  return records.filter(sinceFilter(await t2SinceOf(userId)));
}

/** 每支工具最新的一筆（完整版存進去的都是完整的：缺答在交卷時就擋了）。 */
function latestPerToolV3(records: ToolResultRecordV3[]): Array<{ id: number; createdAt: string; result: ToolResultV3 }> {
  const latest = new Map<string, ToolResultRecordV3>();
  for (const r of records) latest.set(r.result.toolId, r);
  return [...latest.values()].sort((a, b) => a.id - b.id).map(r => ({ id: r.id, createdAt: r.createdAt, result: r.result }));
}

async function submitT2ToolResultV3(userId: UserId, body: unknown, res: express.Response): Promise<void> {
  const parsed = readV3Submission(body, { raterV2: T2_RATER_V2 });
  if (!parsed.ok) {
    res.status(parsed.status).json(parsed.body);
    return;
  }
  const data = await loadParentData(userId);
  if (!data?.child) {
    res.status(404).json({ error: '还没有孩子的档案，请先完成筛查。', code: 'CHILD_REQUIRED' });
    return;
  }
  const outcome = scoreToolV3(parsed.value, childContextOf(data.child));
  if (!outcome.ok) {
    res.status(outcome.status).json(outcome.body);
    return;
  }
  const record = await storeT2ToolResultV3(userId, childSnapshotOf(data.child), outcome.result);
  res.status(201).json({ id: record.id, createdAt: record.createdAt, result: record.result });
}

tier2Only.post('/api/t2/tool-results', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    if (T2_RECOMMEND_V3 && req.body?.toolkitVersion === TOOLKIT_VERSION_V3) {
      await submitT2ToolResultV3(userId, req.body, res);
      return;
    }

    const parsed = readToolSubmission(req.body, { raterV2: T2_RATER_V2 });
    if (!parsed.ok) {
      res.status(parsed.status).json(parsed.body);
      return;
    }

    // 快照要有東西可照：沒有孩子檔案就沒有「這筆是誰的孩子答的」。T2 的入口本來就在 T1 報告上，
    // 走到這裡而沒有檔案，是前端狀態壞了，不是正常路徑。
    const data = await loadParentData(userId);
    if (!data?.child) {
      res.status(404).json({ error: '还没有孩子的档案，请先完成筛查。', code: 'CHILD_REQUIRED' });
      return;
    }

    const outcome = scoreTool(parsed.value);
    if (!outcome.ok) {
      const http = refusalToHttp(outcome);
      res.status(http.status).json(http.body);
      return;
    }

    const record = await storeT2ToolResult(userId, childSnapshotOf(data.child), outcome.result);
    res.status(201).json(toolResultEntry(record));
  } catch (err: any) {
    console.error('[T2] submit tool result failed:', err.message);
    res.status(500).json({ error: '暂时无法保存这份问卷，请稍后重试。' });
  }
});

tier2Only.get('/api/t2/tool-results', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    if (T2_RECOMMEND_V3 && req.query.kit === 'v3') {
      res.json({ results: latestPerToolV3(await loadT2ToolResultsV3(userId)) });
      return;
    }

    const records = await loadT2ToolResults(userId);
    // 每支最新且完整的一筆。`latestCompleteResults` 吃的是 `ToolResult`，挑完再對回那一列
    // （同一個物件，不是複本，所以 Map 用物件當鍵對得回去）。
    const byResult = new Map(records.map(r => [r.result, r] as const));
    const latest = latestCompleteResults(records.map(r => r.result));
    res.json({ results: latest.map(r => toolResultEntry(byResult.get(r)!)) });
  } catch (err: any) {
    console.error('[T2] list tool results failed:', err.message);
    res.status(500).json({ error: '暂时无法读取已完成的问卷，请稍后重试。' });
  }
});


// ── T2 生成報告（票 #59，規格 §9.1、§9.2、§6.4）──
//
// `POST /api/t2/findings`：家長按「生成」時的快照。撈這位家長每支**最新且完整**的 `ToolResult`
// → 彙整成 `T2Findings`（#52）→ 配這一週的四支（#53）→ SMART 目標（#54）→ 組提示（#55）→
// 走既有的三段備援（Qwen → Doubao → DashScope）→ 驗證 → 過就存 prose，不過或全掛就存模板。
// `GET /api/t2/findings/latest`：最新一筆；一筆都沒有是 404。
//
// 【寫下後不改】
// 與 T1 報告同一個哲學（§9.1）：一次生成一列，不覆蓋、不重算。門檻改版（`rulesVersion` 換了）
// 之後回頭看半年前那份報告，讀到的仍是當時那一份 —— `GET /latest` 只是把那一列端出來，
// 不會拿今天的規則表重跑一次。
//
// 【兩個月齡不是同一個】
// - **測評月齡**（`findings.child.assessedAgeMonth`）：家長作答時用的那一個，從最新那筆結果來。
//   報告講的是「那時候看到什麼」，用今天的月齡去描述半個月前的作答會對不上題目。
// - **實足月齡**（今天算的）：活動配對用（訓練是現在要做的事，`activityMatch.ts` 檔頭）。
// 孩子跨段之後兩者會分岔，畫面上要標出來（#60）。
//
// 【星號沒做完也允許生成】
// §10.2 第 5 項。彙整層自己會把那個維度標成 `partial`，報告層自己會寫出來 —— 這裡不擋。
//
// 記憶體模式：存 `offlineT2Findings`；活動庫在沒有資料庫時是空的，於是每個維度「準備中」，
// 那是 §7.4 寫好的行為，不是錯誤。

const offlineT2Findings = new Map<UserId, FindingsRecord[]>();
let offlineT2FindingsSeq = 0;

/** 生成與每週活動共用的一組輸入：孩子、九碼、今天的實足月齡。缺哪一項就回哪一種 HTTP。 */
interface T2Context {
  child: any;
  t1Flags: ReturnType<typeof t1FlagsFromScores>;
  /** T1 的成績原樣（v3 推送規則要每維分數推定顏色，`t1ScoresOf`）。 */
  t1Scores: ReadonlyArray<unknown>;
  /** 今天算的實足月齡（活動配對用）。 */
  liveAgeMonth: number;
}

/**
 * 讀齊生成報告要的東西。回 `null` 代表已經回應（404／400），呼叫端直接 return。
 * 檢查與 `GET /api/t2/plan` 同一套 —— 同一位家長在入口看得到題量，在這裡就該生得出報告。
 */
async function loadT2Context(userId: UserId, res: express.Response): Promise<T2Context | null> {
  const data = await loadParentData(userId);
  const t1Scores = (data?.completedScores ?? []).filter((s: any) => s && typeof s === 'object' && s.tierId === 'T1');
  if (!data?.child || t1Scores.length === 0) {
    res.status(404).json({ error: '请先完成筛查，再生成深度评估报告。', code: 'T1_REQUIRED' });
    return null;
  }
  const liveAgeMonth = liveAgeMonthOf(data.child);
  if (liveAgeMonth === null) {
    res.status(400).json({ error: '孩子档案里没有可用的月龄，请先补齐出生日期。', code: 'CHILD_AGE_REQUIRED' });
    return null;
  }
  return {
    child: data.child,
    t1Flags: t1FlagsFromScores(t1Scores),
    t1Scores,
    liveAgeMonth,
  };
}

/** 上一次讀成功的活動庫：讀失敗時拿它頂著（活動庫很少變；審查 #1）。 */
let lastActivityLibrary: Activity[] | null = null;

/**
 * 活動庫。讀失敗先重試一次，再失敗就用上一次讀到的那份；兩者都沒有才回 `null`。
 * 回 `null` 時呼叫端這一次不能寫任何東西：當成空庫往下走的話，`replaceInactive` 會把這一週每一格都當成停用、
 * 改成准备中並存回，之後再也恢復不了（審查 #1）。沒有資料庫（展示站）時是空的 —— 配不到就是「準備中」（§7.4）。
 */
async function readActivityLibrary(): Promise<Activity[] | null> {
  if (!mysqlDb.isConfigured()) return [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      lastActivityLibrary = await withTimeout(listActivityLibrary(), 2000);
      return lastActivityLibrary;
    } catch (err: any) {
      console.error(`[T2] 活動庫讀取失敗（第 ${attempt} 次）:`, err.message);
    }
  }
  if (lastActivityLibrary) console.warn('[T2] 活動庫改用上一次讀到的那份');
  return lastActivityLibrary;
}

/**
 * 報告生成用的活動庫。讀不出來不該讓整份報告生不出來：報告的判定與目標都不靠它，
 * 少的只是「本週四支」那一段，而那一段本來就有「準備中」這個出口；這裡只算不存，當成空庫無妨。
 */
async function loadActivityLibrary(): Promise<Activity[]> {
  return (await readActivityLibrary()) ?? [];
}

async function storeT2Findings(userId: UserId, stored: t2FindingsStore.FindingsInsert): Promise<FindingsRecord> {
  // 填表人 v2（#70）：快照記下「這一份要寫填表人」，報告頁看快照、不看開關。存的時候才蓋上，不進模型的輸入。
  const input = T2_RATER_V2 ? { ...stored, findings: { ...stored.findings, raterV2: true as const } } : stored;
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    const id = await withTimeout(t2FindingsStore.insertFindings(dbUserId, input), 2000);
    return { id, createdAt: new Date().toISOString(), ...input };
  }
  offlineT2FindingsSeq += 1;
  const record: FindingsRecord = { id: offlineT2FindingsSeq, createdAt: new Date().toISOString(), ...input };
  const list = offlineT2Findings.get(userId) ?? [];
  list.push(record);
  offlineT2Findings.set(userId, list);
  return record;
}

/**
 * 歷次深度評估報告（報告頁那份清單）。「只有 T1」推定的快照不算 —— 家長沒有做過那一次深度評估；
 * 早於建檔時間的是前一個孩子的，也不列（同 `loadLatestT2Findings`）。
 */
async function loadT2FindingsHistory(userId: UserId): Promise<FindingsRecord[]> {
  const dbUserId = toDbUserId(userId);
  const all = mysqlDb.isConfigured() && dbUserId !== null
    ? await withTimeout(t2FindingsStore.listFindings(dbUserId), 3000)
    : [...(offlineT2Findings.get(userId) ?? [])].reverse();
  return all.filter(sinceFilter<FindingsRecord>(await t2SinceOf(userId))).filter(r => r.findings.toolkitVersion !== T1_ONLY_TOOLKIT);
}

async function loadLatestT2Findings(userId: UserId): Promise<FindingsRecord | null> {
  const dbUserId = toDbUserId(userId);
  let latest: FindingsRecord | null;
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    latest = await withTimeout(t2FindingsStore.latestFindings(dbUserId), 2000);
  } else {
    const list = offlineT2Findings.get(userId) ?? [];
    latest = list.length === 0 ? null : list[list.length - 1];
  }
  // 最新那一份早於建檔時間，就是前一個孩子的（之後的不會比它舊）
  const found = latest && sinceFilter<FindingsRecord>(await t2SinceOf(userId))(latest) ? latest : null;
  if (found || !TRAINING_PLAN) return found;
  return ensureT1OnlySnapshot(userId);
}

/**
 * 「只有 T1」的快照（`TRAINING_PLAN`，#92）：有一段還沒到期的使用權、做過 T1、還沒有任何快照的家長，
 * 第一次要快照（進居家訓練）時產生一份 —— 九個方面 T1 推定，推送規則一行不動（`src/t2/t1OnlySnapshot.ts`）。
 * 沒有使用權不產生。之後做了 T2，生成的報告是更新的一份，下一期照它排。
 */
async function ensureT1OnlySnapshot(userId: UserId): Promise<FindingsRecord | null> {
  const dbUserId = toDbUserId(userId);
  if (!mysqlDb.isConfigured() || dbUserId === null) return null;
  if (!(await trainingPassOf(dbUserId)).active) return null;
  const data = await loadParentData(userId);
  const t1Scores = (data?.completedScores ?? []).filter((s: any) => s && typeof s === 'object' && s.tierId === 'T1');
  if (!data?.child || t1Scores.length === 0) return null;
  const assessedAgeMonth = latestAssessedAgeMonth(t1Scores, []) ?? liveAgeMonthOf(data.child);
  if (assessedAgeMonth === null) return null;
  const sex = data.child.gender === 'boy' || data.child.gender === 'girl' ? data.child.gender : undefined;
  const findings = t1OnlyFindings({ t1Flags: t1FlagsFromScores(t1Scores), assessedAgeMonth, sex, now: new Date() });
  return storeT2Findings(userId, { findings, prose: null, isAiGenerated: false, aiEngine: 't1-only' });
}

/**
 * 這份快照講的是幾個月大時的作答（檔頭「兩個月齡不是同一個」）。
 * 最新那筆完整結果的 `assessedAgeMonth`；一支都沒做過就用今天的實足月齡。
 */
function assessedAgeMonthOf(results: ReadonlyArray<ToolResultRecord['result']>, fallback: number): number {
  const selected = latestCompleteResults(results);
  if (selected.length === 0) return fallback;
  return selected[selected.length - 1].assessedAgeMonth;
}

/** 兩支端點回的一份快照。`findings` 與 `prose` 原樣，不重算、不改寫。 */
function findingsEntry(record: FindingsRecord) {
  return {
    id: record.id,
    createdAt: record.createdAt,
    findings: record.findings,
    prose: record.prose,
    isAiGenerated: record.isAiGenerated,
    aiEngine: record.aiEngine,
  };
}

// T2 v3（`T2_RECOMMEND_V3`）：完整版的快照（題庫規格 §5.2）。「推了哪些」用同一份 T1／孩子資料、不排除做過的（R-30）；
// 收近 90 天每支最新一筆（R-29）。報告文字照舊版：模型（T1 報告同一串 `generateReportJSON`）→ 驗證 → 不過就退模板
//（`src/t2/report/proseV3.ts`，使用者 2026-10-08）。
async function generateFindingsV3(userId: UserId, context: T2Context): Promise<FindingsRecord> {
  const now = new Date();
  const records = await loadT2ToolResultsV3(userId);
  const run = runRecommendation({
    child: context.child,
    t1Scores: context.t1Scores as any[],
    liveAgeMonth: context.liveAgeMonth,
    doneCodes: recentResultsV3(records, now).map(r => r.result.toolId),
  });
  const sex = context.child?.gender === 'boy' || context.child?.gender === 'girl' ? context.child.gender : undefined;
  // 入口最上方那幾句跟孩子有關的提示（安全、社交溝通警訊、抽動……，ADR-0011）報告也要出：照生成當下的 T1 存進快照
  const t1Notices = parentPlanV3(run.full, run.itemsMissing, run.socialItems).notices
    .filter(n => REPORT_NOTICE_KINDS.includes(n.kind))
    .map(n => ({ kind: n.kind, text: n.text, book: n.book === true }));
  const findings = buildFindingsV3({
    t1: context.t1Flags,
    t1Notices,
    recommended: run.full.tools.map(t => t.code),
    records,
    ...(sex ? { sex } : {}),
    fallbackAgeMonth: run.ageM,
    now,
    ...(T2_SCALE_DETAIL ? { scaleDetails: scaleDetailEntriesOf(records, now) } : {}),
    nextSteps: T2_NEXT_STEPS,
  });
  const childName = typeof context.child?.name === 'string' ? context.child.name : undefined;
  const outcome = await generateProseV3({ findings, ...(childName ? { childName } : {}) }, generateReportJSON);
  if (!outcome.isAiGenerated) console.warn(`[T2 v3] 報告退模板（${outcome.aiEngine}）：${outcome.errors.join(' | ')}`);
  return storeT2Findings(userId, { findings, prose: outcome.prose, isAiGenerated: outcome.isAiGenerated, aiEngine: outcome.aiEngine });
}

tier2Only.post('/api/t2/findings', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    const context = await loadT2Context(userId, res);
    if (!context) return;

    if (T2_RECOMMEND_V3) {
      // 一份都沒做不生成（審查 #8）：v3 的報告只講做了問卷的方面，0 份時模板會寫成「都还稳定」，線上干預也會把
      // 沒做的方面標成 T2 分級（#9）。舊題庫照勘誤 P4 放行（它的報告會寫「這幾項還沒做」）。
      if (recentResultsV3(await loadT2ToolResultsV3(userId), new Date()).length === 0) {
        res.status(409).json({ error: '还没有完成任何一份问卷，请先作答再生成报告。', code: 'T2_NO_RESULTS' });
        return;
      }
      res.status(201).json(findingsEntry(await generateFindingsV3(userId, context)));
      return;
    }

    const records = await loadT2ToolResults(userId);
    const results = records.map(r => r.result);
    const findings = buildT2Findings({
      results,
      t1Flags: context.t1Flags,
      assessedAgeMonth: assessedAgeMonthOf(results, context.liveAgeMonth),
      sex: context.child?.gender === 'boy' || context.child?.gender === 'girl' ? context.child.gender : undefined,
    });

    // 報告要的素材：這一週的四支（實足月齡）與最多三條目標。都是純函式算的，
    // 模型只負責把它們寫成句子（§6.2「AI 只寫字，不判斷」）。
    //
    // 「前四週派過的」要照實傳：報告的提示會逐支帶上活動標題，而家長在同一頁底下看到的是
    // `/api/t2/weekly-plan` 存下來的那一份（票 #61 把兩者排在一起）。這裡傳空陣列的話，
    // 「四週內派過 −2」不生效，兩邊就會對「這一週練什麼」給出兩個不一樣的答案。
    const childName = typeof context.child?.name === 'string' ? context.child.name : undefined;
    const library = await loadActivityLibrary();
    let activities: WeeklyActivities;
    if (TRAINING_PUSH_V3) {
      // v3：新報告＝新的一期從這一週開始（`periodForWeek`），第 1 週那幾格就是家長在報告底下會看到的。
      // 這裡只算不存 —— 開期與存週次是 `/api/t2/weekly-plan` 的事；同一週、同一份活動庫算出來的一樣（純函式）。
      const plan = planPeriod({
        dimensions: findings.dimensions,
        t1Scores: t1ScoresOf(context.t1Scores),
        ageMonth: context.liveAgeMonth,
        library,
        sampleOnly: TRAINING_SAMPLE_ONLY,
        tagged: TRAINING_PUSH_TAGS,
        ...(TRAINING_PUSH_CHILD_TAGS ? { childTags: childTagsOf(findings) } : {}),
        manualAge: TRAINING_PUSH_MANUAL_AGE,
      });
      activities = reportActivitiesOf(plan, 1, library);
    } else {
      const recentWeeks = await loadRecentWeeklyPlans(userId, weekStartOf(new Date()));
      activities = matchWeeklyActivities(
        findings,
        context.liveAgeMonth,
        recentWeeks.flatMap(p => p.activities.picks.map(x => x.id)),
        library,
        { sampleOnly: TRAINING_SAMPLE_ONLY },
      );
    }
    const input: T2ReportInput = {
      findings,
      activities,
      goals: buildSmartGoals(findings, { childName }),
      childName,
    };

    const outcome = await generateProse(input, generateReportJSON);
    if (!outcome.isAiGenerated) {
      // 家長拿到的是模板，而模板讀起來比較平。日誌是唯一看得出「為什麼」的地方。
      console.warn(`[T2] 報告退模板（${outcome.aiEngine}）：${outcome.errors.join(' | ')}`);
    }

    const record = await storeT2Findings(userId, {
      findings,
      prose: outcome.prose,
      isAiGenerated: outcome.isAiGenerated,
      aiEngine: outcome.aiEngine,
    });
    res.status(201).json(findingsEntry(record));
  } catch (err: any) {
    console.error('[T2] generate findings failed:', err.message);
    res.status(500).json({ error: '暂时无法生成报告，请稍后重试。' });
  }
});

tier2Only.get('/api/t2/findings/latest', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    const record = await loadLatestT2Findings(userId);
    if (!record) {
      res.status(404).json({ error: '还没有生成过深度评估报告。', code: 'T2_FINDINGS_NONE' });
      return;
    }
    res.json(findingsEntry(record));
  } catch (err: any) {
    console.error('[T2] latest findings failed:', err.message);
    res.status(500).json({ error: '暂时无法读取报告，请稍后重试。' });
  }
});

// 歷次深度評估報告（客戶 12/24：報告頁分成兩份清單，深度評估也能直接點開看每一次）。清單只給畫一行要的東西；
// 打開某一次讀 `/:id`，回的跟 `/latest` 同一個形狀。兩支都在 T2 閘門後面，只讀自己的。
tier2Only.get('/api/t2/findings', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;
    const reports = (await loadT2FindingsHistory(userId)).map(r => ({
      id: r.id,
      createdAt: r.createdAt,
      byTherapist: r.findings.toolkitVersion === PROXY_TOOLKIT,
      refer: r.findings.dimensions.filter(d => d.band === 'refer').length,
      watch: r.findings.dimensions.filter(d => d.band === 'watch').length,
    }));
    res.json({ reports });
  } catch (err: any) {
    console.error('[T2] findings history failed:', err.message);
    res.status(500).json({ error: '暂时无法读取报告，请稍后重试。' });
  }
});

tier2Only.get('/api/t2/findings/:id', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;
    const id = /^[1-9]\d{0,14}$/.test(req.params.id) ? Number(req.params.id) : null;
    const dbUserId = toDbUserId(userId);
    let record: FindingsRecord | null = null;
    if (id !== null) {
      record = mysqlDb.isConfigured() && dbUserId !== null
        ? await withTimeout(t2FindingsStore.findingsById(dbUserId, id), 2000)
        : (offlineT2Findings.get(userId) ?? []).find(r => r.id === id) ?? null;
      if (record && !sinceFilter<FindingsRecord>(await t2SinceOf(userId))(record)) record = null;
    }
    if (!record) {
      res.status(404).json({ error: '找不到这份报告。', code: 'T2_FINDINGS_NONE' });
      return;
    }
    res.json(findingsEntry(record));
  } catch (err: any) {
    console.error('[T2] findings by id failed:', err.message);
    res.status(500).json({ error: '暂时无法读取报告，请稍后重试。' });
  }
});

// ── T2 打卡與提醒（Keep 規格 K06、K07，§5.3）──
// 路由本身在 `src/t2/practiceRoutes.ts`。掛在 `tier2Only`、上面那道 T2 付費閘門之後（不在
// `T2_OPEN_PATHS` 上）：B 整組 404、未付費 403、未登入 401。記憶體模式的退路在那一檔裡。
//
// `.ics` 另外認短時效連結（票 B7）：`requireIcsParent` 與上面的閘門用同一個 `t2IcsRequestUserId`。
tier2Only.use(
  createPracticeRouter({
    requireParent: requireT2Parent,
    requireIcsParent: async (req, res) => {
      const userId = t2IcsRequestUserId(req);
      if (!userId) {
        res.status(401).json({ error: '日历链接已经失效，请回到页面重新加一次。', code: 'UNAUTHENTICATED' });
        return null;
      }
      if (await sessionAccountMissing(userId)) {
        res.status(401).json({ error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' });
        return null;
      }
      return userId;
    },
    signIcsLink: userId => createIcsLinkToken(userId, SESSION_SECRET),
    dbUserIdOf: userId => (mysqlDb.isConfigured() ? toDbUserId(userId) : null),
    latestFindingsId: async userId => (await loadLatestT2Findings(userId))?.id ?? null,
    withTimeout,
  }),
);

// ── T2 每週活動（票 #60，規格 §9.1、§9.2、§7.3）──
//
// `GET /api/t2/weekly-plan?week=`：查的那週有就回那一份；沒有就用最新的 `T2Findings` 快照
// ＋當週實足月齡＋前四週派過的編號跑一次配對（#53），存起來再回。**一週一筆**：同一週查兩次
// 回同一份，表裡仍是一筆。
//
// 【為什麼要存下來，不是每次算】
// 配對對「前四週派過的」會扣 2 分（§7.3 第 2 條）。不存的話，家長在同一週裡重整兩次頁面，
// 第二次算出來的四支可能與第一次不同 —— 昨天記下「這週要練 A017」的那位家長，今天打開找不到它。
//
// 【兩個月齡在畫面上要分得開】
// 配對吃**實足月齡**（訓練是現在要做的事）；報告寫的是**測評月齡**（那時候看到什麼）。
// 孩子跨段之後兩者會分岔，回應把兩個都帶上，畫面標出配對用的是哪一個（詞彙表的要求）。
// 「當週實足月齡」取的是那一週**星期一**那天的月齡：一週裡過生日的孩子，整週用同一個數字，
// 否則同一份已經存下來的活動，在畫面上會在生日那天突然變成「為另一個年齡段配的」。
//
// 【活動內容不存在這張表裡】
// 存的是編號；標題、時長、器材、圖文步驟每次都從活動庫查（`listActivityLibrary`）。
// 內容團隊今天補完一支活動的步驟，家長這一週打開就看得到 —— 存進來等於給每一週複製一份活動庫。
// 編號在庫裡查不到（今天不會發生：活動只停用不刪除）就略過那一支，不讓整週的畫面壞掉。
//
// 【Keep 規格 §5.1 多的兩樣】
// - `alternates`（換著玩，K08）：配對順手排好的備選，與四支存在**同一列**，同樣只存編號。
//   K08 之前存的週次沒有這一欄 → 回應不出 `alternates`，畫面就不出換著玩；不回頭重配。
// - `plan`（第幾週，§4.5）：第 1 週＝這一列那份快照在表裡最早的一週，`src/t2/trainingPlan.ts` 做減法。
//
// 記憶體模式：存 `offlineT2WeeklyPlans`；活動庫是空的，於是每個維度「準備中」（§7.4）。

const offlineT2WeeklyPlans = new Map<UserId, WeeklyPlanRecord[]>();
let offlineT2WeeklyPlanSeq = 0;

// ── v3 一期（TRAINING_PUSH_V3）的資料層接線 ──
// 記憶體模式與 `t2_weekly_plans` 同一種退路：一個 Map；活動庫是空的，所以每一格都是準備中。
const offlineT2Periods = new Map<UserId, TrainingPeriodRecord[]>();
let offlineT2PeriodSeq = 0;

function t2PeriodDeps(userId: UserId): PeriodDeps {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    return {
      latest: findingsId => withTimeout(t2PeriodStore.latestTrainingPeriod(dbUserId, findingsId), 2000),
      insert: async input => {
        try {
          const id = await withTimeout(t2PeriodStore.insertTrainingPeriod(dbUserId, input), 2000);
          return { id, createdAt: new Date().toISOString(), ...input };
        } catch (err: any) {
          // 兩個請求同時開同一期：唯一索引擋下後到的，讀回先到的那一期（同 `storeWeeklyPlan`）
          if (err?.code !== 'ER_DUP_ENTRY') throw err;
          const winner = await withTimeout(t2PeriodStore.latestTrainingPeriod(dbUserId, input.findingsId), 2000);
          if (winner && winner.periodNo === input.periodNo) return winner;
          throw err;
        }
      },
      updatePlan: (id, plan) => withTimeout(t2PeriodStore.updateTrainingPeriodPlan(dbUserId, id, plan), 2000),
      checkins: (from, to) => withTimeout(listT2Checkins(dbUserId, from, to), 2000),
    };
  }
  return {
    latest: async findingsId =>
      (offlineT2Periods.get(userId) ?? []).filter(p => p.findingsId === findingsId).sort((a, b) => b.periodNo - a.periodNo)[0] ?? null,
    insert: async input => {
      const list = offlineT2Periods.get(userId) ?? [];
      const existing = list.find(p => p.findingsId === input.findingsId && p.periodNo === input.periodNo);
      if (existing) return existing;
      offlineT2PeriodSeq += 1;
      const record: TrainingPeriodRecord = { id: offlineT2PeriodSeq, createdAt: new Date().toISOString(), ...input };
      list.push(record);
      offlineT2Periods.set(userId, list);
      return record;
    },
    updatePlan: async (id, plan) => {
      const found = (offlineT2Periods.get(userId) ?? []).find(p => p.id === id);
      if (found) found.plan = plan;
    },
    // 記憶體模式的打卡在 practiceRoutes 自己的 Map 裡、這裡讀不到：期末完成率當 0（記憶體模式只給展示用）
    checkins: async () => [],
  };
}

/** 配對要看「前幾週派過的」（§7.3 第 2 條）。 */
const RECENT_WEEKS = 4;

/** 可以查到多未來的一週（見端點裡那一段註解）。 */
const WEEK_LOOKAHEAD_MS = 7 * 24 * 60 * 60 * 1000;

async function loadWeeklyPlan(userId: UserId, weekStart: string): Promise<WeeklyPlanRecord | null> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) return withTimeout(t2WeeklyStore.findWeeklyPlan(dbUserId, weekStart), 2000);
  return (offlineT2WeeklyPlans.get(userId) ?? []).find(p => p.weekStart === weekStart) ?? null;
}

/**
 * 這份快照的計劃第 1 週（Keep 規格 §4.5）：同一個 `findings_id` 最早的 `week_start`。
 * 呼叫時這一週已經存好了，所以不會是 `null`；真的是 `null`（讀的瞬間資料不在）由呼叫端退回這一週。
 */
async function loadFirstWeekStart(userId: UserId, findingsId: number): Promise<string | null> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    return withTimeout(t2WeeklyStore.firstWeekStartOfFindings(dbUserId, findingsId), 2000);
  }
  const weeks = (offlineT2WeeklyPlans.get(userId) ?? []).filter(p => p.findingsId === findingsId).map(p => p.weekStart);
  return weeks.length === 0 ? null : weeks.reduce((a, b) => (a < b ? a : b));
}

async function loadRecentWeeklyPlans(userId: UserId, weekStart: string): Promise<WeeklyPlanRecord[]> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    return withTimeout(t2WeeklyStore.recentWeeklyPlans(dbUserId, weekStart, RECENT_WEEKS), 2000);
  }
  return (offlineT2WeeklyPlans.get(userId) ?? [])
    .filter(p => p.weekStart < weekStart)
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))
    .slice(0, RECENT_WEEKS);
}

/**
 * 存這一週的那一份。**兩個請求同時算完時，後到的那個讀回先到的那一份** ——
 * 一週一筆是 `uniq_user_week` 保證的，撞到它代表別人剛剛寫好了，不是錯誤。
 * 少了這一關，家長開兩個分頁（或連點兩下重整）時，第二個分頁會拿到 500。
 */
async function storeWeeklyPlan(
  userId: UserId,
  weekStart: string,
  input: t2WeeklyStore.WeeklyPlanInsert,
): Promise<WeeklyPlanRecord> {
  const dbUserId = toDbUserId(userId);
  if (mysqlDb.isConfigured() && dbUserId !== null) {
    try {
      const id = await withTimeout(t2WeeklyStore.insertWeeklyPlan(dbUserId, input), 2000);
      return { id, createdAt: new Date().toISOString(), ...input };
    } catch (err: any) {
      if (err?.code !== 'ER_DUP_ENTRY') throw err;
      const winner = await loadWeeklyPlan(userId, weekStart);
      if (winner) return winner;
      throw err;
    }
  }
  // 記憶體模式：沒有唯一索引，自己擋一次（兩個請求可以在 await 之間交錯）。
  const existing = (offlineT2WeeklyPlans.get(userId) ?? []).find(p => p.weekStart === weekStart);
  if (existing) return existing;
  offlineT2WeeklyPlanSeq += 1;
  const record: WeeklyPlanRecord = { id: offlineT2WeeklyPlanSeq, createdAt: new Date().toISOString(), ...input };
  const list = offlineT2WeeklyPlans.get(userId) ?? [];
  list.push(record);
  offlineT2WeeklyPlans.set(userId, list);
  return record;
}

/**
 * 那一週星期一當天的實足月齡（檔頭「兩個月齡」）。
 *
 * 有出生日期就照它算；那一週在孩子出生之前時 `calculateAgeMonth` 回 `null`，這裡跟著回 `null`
 * ——**不退回測評月齡**：那會讓 2019 年那一週的畫面寫著「按孩子现在 48 个月安排」，一個看起來
 * 像真的、其實與那一週無關的數字，而且還會為那一週寫一列。
 *
 * 沒有出生日期的舊檔案才退回快照上的測評月齡：那是我們僅有的資訊，而配對對月齡是嚴格的
 *（非負整數），不猜一個數字。
 */
function ageMonthForWeek(child: any, weekStart: string, fallback: number): number | null {
  if (typeof child?.birthDate === 'string') {
    return calculateAgeMonth(child.birthDate, new Date(`${weekStart}T00:00:00.000Z`));
  }
  return fallback;
}

// 整期 12 週的計劃（列印用，推送說明第九節）：只讀已存的那一期，不開期 —— 家長要先打開過本週的活動。
// 只有 v3 推送有「一期」；舊規則每週各自配，沒有整期可印。
//
// 印的是**家長這一週正在跟的那一期**：本週那一列存的是哪一份快照，就印那份快照的期。同一週裡重新生成報告時，
// 本週的活動照舊（已存的週次不回頭重配），新報告的期要到下一週才開 —— 只看最新快照的話，這一週整週都印不出來，
// 而家長明明打開過本週的活動（2026-10-08 展示站實測）。本週還沒有那一列（或是開關打開前存的舊週次）才看最新快照。
tier2Only.get('/api/t2/training-period', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;
    if (!TRAINING_PUSH_V3) {
      res.status(404).json({ error: '目前的家庭活动是每周安排的，还没有整期计划可以打印。', code: 'PERIOD_NOT_AVAILABLE' });
      return;
    }
    const snapshot = await loadLatestT2Findings(userId);
    const thisWeek = snapshot ? await loadWeeklyPlan(userId, weekStartOf(new Date())) : null;
    const findingsId = thisWeek && thisWeek.activities.picks.some(p => p.push) ? thisWeek.findingsId : snapshot?.id;
    const latest = findingsId !== undefined ? await t2PeriodDeps(userId).latest(findingsId) : null;
    if (!snapshot || !latest || !latest.plan) {
      res.status(404).json({ error: '请先打开本周的家庭活动，整期计划会在那时排好。', code: 'PERIOD_NOT_STARTED' });
      return;
    }
    res.json(periodSheetOf({ ...latest, plan: latest.plan }, await loadActivityLibrary()));
  } catch (err: any) {
    console.error('[T2] training-period failed:', err.message);
    res.status(500).json({ error: '暂时读不到整期计划，请稍后再试。' });
  }
});

tier2Only.get('/api/t2/weekly-plan', async (req, res) => {
  try {
    const userId = await requireT2Parent(req, res);
    if (!userId) return;

    // `week=` 帶了就以它為準（那一天所在那一週），沒帶就是這一週。認不得的日期是 400：
    // 安靜地當成「這一週」的話，家長看到的是一份與他選的日期無關的活動。
    const queried = req.query.week;
    if (queried !== undefined && (typeof queried !== 'string' || !isCalendarDate(queried))) {
      res.status(400).json({ error: '日期格式不正确，请用 2026-09-07 这样的写法。', code: 'WEEK_INVALID' });
      return;
    }
    const weekStart = weekStartOf(typeof queried === 'string' ? queried : new Date());

    // 只服務「這一週與它之前」，外加一週的餘裕（家長的裝置時鐘比伺服器快幾分鐘時，週日深夜
    // 送上來的「下一週」仍算得出來）。再往後的週次沒有意義，而每一個不同的週次都會寫一列——
    // 不擋的話，一個帶著自己 token 的腳本可以無上限地寫進去。
    if (weekStart > weekStartOf(new Date(Date.now() + WEEK_LOOKAHEAD_MS))) {
      res.status(400).json({ error: '还看不到这么远的安排，请先看这一周。', code: 'WEEK_OUT_OF_RANGE' });
      return;
    }

    const snapshot = await loadLatestT2Findings(userId);
    if (!snapshot) {
      res.status(404).json({
        error: '请先生成深度评估报告，本周的活动会依报告安排。',
        code: 'T2_FINDINGS_REQUIRED',
      });
      return;
    }

    const data = await loadParentData(userId);
    const ageMonth = ageMonthForWeek(data?.child, weekStart, snapshot.findings.child.assessedAgeMonth);
    if (ageMonth === null) {
      res.status(400).json({ error: '这一周在孩子出生之前，请换一个日期。', code: 'WEEK_OUT_OF_RANGE' });
      return;
    }

    // 活動庫一次請求讀一次：配對要它，把編號配回內容也要它。
    const loaded = await readActivityLibrary();
    const library = loaded ?? [];
    let record = await loadWeeklyPlan(userId, weekStart);
    // `peek=1`（簡報 11/03 第 25 頁「上周 3 个活动」）：只讀存過的那一週，沒有就 404、不配一份也不存。
    // 線上家庭訓練頁看上一週時帶它 —— 家長沒打開過的那一週不該因為看一眼就被補上一列。
    if (!record && req.query.peek === '1') {
      res.status(404).json({ error: '这一周没有安排过活动。', code: 'WEEK_NOT_STORED' });
      return;
    }
    if (!record) {
      // 報告生成之前的週次不補一列（Keep 規格 §4.5）：計劃的第 1 週是這份快照「最早的 week_start」，
      // 家長往回翻到三個月前、替那一週存下一列，這一週就從第 1 週跳成第 15 週。那一列本身也不對 ——
      // 報告還不存在的那一週，沒有「照這份報告配的活動」。已經存過的週次（上面讀到的）照讀。
      if (weekStart < weekStartOf(new Date(snapshot.createdAt))) {
        res.status(400).json({ error: '这一周在报告生成之前，还没有安排活动。', code: 'WEEK_OUT_OF_RANGE' });
        return;
      }
      if (loaded === null) {
        // 讀不到活動庫、手上也沒有上一份：這一次回空的一週，不開期、不補位、不存這一週 —— 重新整理就恢復（審查 #1）
        record = { id: 0, weekStart, findingsId: snapshot.id, activities: { picks: [], preparing: [] }, createdAt: null };
      } else if (TRAINING_PUSH_V3) {
        // v3：這一週屬於哪一期、第幾週（需要時開新的一期、期末判檔、補停用的），那幾格就是這一週
        const resolved = await periodForWeek(weekStart, t2PeriodContext(snapshot, data, library), t2PeriodDeps(userId));
        if (resolved.kind !== 'ok') {
          res.status(400).json({ error: '这一周还没有安排活动，请回到本周。', code: 'WEEK_OUT_OF_RANGE' });
          return;
        }
        record = await storeWeeklyPlan(userId, weekStart, {
          weekStart,
          findingsId: snapshot.id,
          activities: weeklyActivitiesOf(resolved.period, resolved.week, library),
        });
      } else {
        // 完整版的快照（T2_RECOMMEND_V3 開過又關掉）沒有舊配對要的標籤：請家長重新生成一份（舊題庫的）報告
        if (isFindingsV3(snapshot.findings)) {
          res.status(409).json({ error: '报告的版本已经更新，请重新生成一次报告。', code: 'FINDINGS_VERSION' });
          return;
        }
        const recent = await loadRecentWeeklyPlans(userId, weekStart);
        const recentIds = recent.flatMap(p => p.activities.picks.map(x => x.id));
        const matched = matchWeeklyActivities(snapshot.findings as T2Findings, ageMonth, recentIds, library, { sampleOnly: TRAINING_SAMPLE_ONLY });
        const alternates: Partial<Record<DimensionCode, string[]>> = {};
        for (const [dimension, list] of Object.entries(matched.alternates) as Array<[DimensionCode, Activity[]]>) {
          alternates[dimension] = list.map(a => a.id);
        }
        record = await storeWeeklyPlan(userId, weekStart, {
          weekStart,
          findingsId: snapshot.id,
          activities: {
            picks: matched.picks.map(p => ({ id: p.activity.id, dimension: p.dimension, reason: p.reason })),
            preparing: matched.preparing,
            // 換著玩（K08）與四支存同一筆：備選也吃「四週內派過 −2」，重算就可能換掉
            alternates,
          },
        });
      }
    }

    // v3 排的週次（每一支帶 `push`）：位置照那一期算 —— 第幾期、第幾週、本月做法、能力表（規格 §6.2、P17）。
    // 讀不到那一期（查詢失敗、或那一期已不是最新的）就退回下面的舊算法，只少了能力表，不讓整週 500。
    const push = record.activities.picks.find(p => p.push)?.push;
    if (push) {
      try {
        const latest = await t2PeriodDeps(userId).latest(record.findingsId);
        if (latest && latest.plan && latest.periodNo === push.periodNo) {
          const position = periodPosition({ ...latest, plan: latest.plan }, push.week);
          res.json({ ...weeklyPlanResponse(record, ageMonth, snapshot, library), plan: position });
          return;
        }
      } catch (err: any) {
        console.error('[T2] 一期讀取失敗，本次以舊算法回位置:', err.message);
      }
    }

    // 第幾週（§4.5）照**這一列**的快照算，不是最新的那份：已存的週次不回頭重配，它屬於哪個計劃也不變。
    // 這一列自己就在那份快照的週次裡，第 1 週不會比它晚；讀不到（查詢失敗、`null`、或讀到比它晚的）
    // 就以這一週為第 1 週 —— 不讓畫面拿到 0 或負數，也不因為一個週次數字讓整週的四支變成 500。
    let stored: string | null = null;
    try {
      stored = await loadFirstWeekStart(userId, record.findingsId);
    } catch (err: any) {
      console.error('[T2] 計劃第 1 週讀取失敗，本次以這一週為第 1 週:', err.message);
    }
    const plan = planPosition(record.weekStart, stored !== null && stored < record.weekStart ? stored : record.weekStart);

    res.json({ ...weeklyPlanResponse(record, ageMonth, snapshot, library), plan });
  } catch (err: any) {
    console.error('[T2] weekly plan failed:', err.message);
    res.status(500).json({ error: '暂时无法读取本周的活动，请稍后重试。' });
  }
});

/** v3 開期要的東西：這份快照的九個維度、家長資料裡的 T1 分數、活動庫、示範片模式、每一週的實足月齡。 */
function t2PeriodContext(snapshot: FindingsRecord, data: any, library: ReadonlyArray<Activity>): PeriodContext {
  return {
    findingsId: snapshot.id,
    dimensions: snapshot.findings.dimensions,
    t1Scores: t1ScoresOf(Array.isArray(data?.completedScores) ? data.completedScores : []),
    library,
    sampleOnly: TRAINING_SAMPLE_ONLY,
    tagged: TRAINING_PUSH_TAGS,
    ...(TRAINING_PUSH_CHILD_TAGS ? { childTags: childTagsOf(snapshot.findings) } : {}),
    manualAge: TRAINING_PUSH_MANUAL_AGE,
    ageMonthAt: weekStart => ageMonthForWeek(data?.child, weekStart, snapshot.findings.child.assessedAgeMonth),
  };
}

/** 把存下來的編號配回活動庫的內容。庫裡查不到的略過（檔頭）。`library` 由呼叫端讀好傳進來。 */
function weeklyPlanResponse(
  record: WeeklyPlanRecord,
  ageMonth: number,
  snapshot: FindingsRecord,
  library: ReadonlyArray<Activity>,
) {
  const byId = new Map(library.map(a => [a.id, a] as const));
  const activities = record.activities.picks
    .map(pick => {
      const activity = byId.get(pick.id);
      if (!activity) {
        console.warn(`[T2] 每週活動 ${record.weekStart} 的 ${pick.id} 不在活動庫裡，略過`);
        return null;
      }
      // 後台停用的（「关闭后这支不再派给任何孩子」）：已存的週次也不列，免得家長練到最後一步才被拒打卡（審查 #11）
      if (!activity.active) return null;
      // v3 排的多帶 `push`（第幾期、做法、顏色來源、模組、是否放寬）；舊週次沒有就不出這個鍵
      return { activity, dimension: pick.dimension, reason: pick.reason, ...(pick.push ? { push: pick.push } : {}) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // 換著玩（K08）：同樣存編號、每次從活動庫查內容；查不到的略過，略過後空了的維度不出鍵
  //（「有鍵＝有備選」）。舊週次沒有這一欄 → 回應也沒有，畫面就不出換著玩（§5.2）。
  let alternates: Partial<Record<DimensionCode, Activity[]>> | undefined;
  if (record.activities.alternates) {
    alternates = {};
    for (const dimension of DIMENSION_CODES) {
      const found = (record.activities.alternates[dimension] ?? [])
        .map(id => byId.get(id))
        .filter((a): a is Activity => a !== undefined && a.active);
      if (found.length > 0) alternates[dimension] = found;
    }
  }

  return {
    weekStart: record.weekStart,
    weekEnd: weekEndOf(record.weekStart),
    createdAt: record.createdAt,
    findingsId: record.findingsId,
    // 配對用的實足月齡與它落在哪一個年齡段（畫面上要標出來）
    ageMonth,
    ageKey: ageKeyOf(ageMonth),
    // 報告用的測評月齡。兩者不同時畫面要說明（孩子跨段後會分岔）
    reportAgeMonth: snapshot.findings.child.assessedAgeMonth,
    activities,
    preparing: record.activities.preparing,
    ...(alternates === undefined ? {} : { alternates }),
  };
}

// ── T2 示範片庫與單支活動（Keep 規格 K09、§5.3）──
// 處理函式在 `src/t2/libraryRoutes.ts`。掛在 `tier2Only`、在上面 `/api/t2` 付費閘門之後（不在
// `T2_OPEN_PATHS` 上）。活動庫讀不出來要丟錯（500），所以不用 `loadActivityLibrary` 那個吞錯的版本；
// 記憶體模式照舊是空的活動庫 —— 片庫空陣列、單支 404。
tier2Only.use(createT2LibraryRouter({
  requireParent: requireT2Parent,
  loadLibrary: async () => (mysqlDb.isConfigured() ? withTimeout(listActivityLibrary(), 2000) : []),
}));
// 商城商品（`MALL_V2`）：公開的清單，與每一支活動出現哪幾件（後者在上面 `/api/t2` 的線上干預收費站之後）。
if (MALL_V2) {
  app.use(createMallRouter({
    requireParent: requireT2Parent,
    loadLibrary: async () => (mysqlDb.isConfigured() ? withTimeout(listActivityLibrary(), 2000) : []),
    loadProducts: () => withTimeout(listActiveMallProducts(), 2000),
  }));
}

// ── 示範片與封面的靜態目錄 `/media`（Keep 規格 K05、§6.2 甲，使用者 2026-09-24 定）──
// 片子放在主機上 `dist/` 以外的目錄（`dist/` 每次部署整個換掉），預設 `<cwd>/media`，
// `MEDIA_DIR` 可覆寫；活動庫存的網址是 `/media/activities/A001.mp4`。日後搬物件儲存只改資料
// （`video_url`／`poster_url` 換成 `https://…`），這幾行可以留著也可以拿掉。
//
// - 只在專案 A 掛（`tier2Only`）：B 沒有 T2，也就沒有活動與片子。
// - 公開、不驗登入：網址只出現在付費閘門後面的活動資料裡；`<video>`／`<img>` 帶不了 Bearer token。
// - Range 由 `express.static` 的 send 處理（206），iOS 播 mp4 一定要。
// - 快取一小時＋ETag：檔名固定、內容可能換（客戶補拍），所以不是 immutable。
// - 目錄不在也起得來：`express.static` 不在啟動時檢查目錄，找不到就是 404。
// - 找不到一律在這裡回 404，不落到 `startServer()` 的 SPA 兜底 —— 那會對任何路徑回
//   `index.html`＋200，`<video>` 拿到一頁 HTML 不報錯、只是播不動。
//
// Render 展示環境沒有片子：設了 `MEDIA_UPSTREAM`（例：`https://sxkscreen.com`）時，本機找不到的
// 那幾支改由伺服器向正式站拿（`src/mediaProxy.ts`；不能讓瀏覽器直接連 —— 正式站回
// `Cross-Origin-Resource-Policy: same-origin`）。沒設就不掛，正式站 A 照舊。認不得的值讓程序起不來。
const MEDIA_DIR = process.env.MEDIA_DIR?.trim() || path.join(process.cwd(), 'media');
const MEDIA_UPSTREAM = resolveMediaUpstream(process.env.MEDIA_UPSTREAM);
tier2Only.use(
  '/media',
  express.static(MEDIA_DIR, { index: false, redirect: false, maxAge: '1h' }),
  ...(MEDIA_UPSTREAM ? [createMediaProxy(MEDIA_UPSTREAM)] : []),
  (_req: express.Request, res: express.Response) => {
    res.status(404).end();
  },
);
// 專案 B：只掛客服二維碼那一個子目錄（使用者 2026-11-19 把「预约专家改成二維碼、各合作公司自己上傳」開給 B）。
// B 沒有活動與片子，其餘 `/media` 照舊不掛。
// 成人篩查（2026-12-13）也掛：外殼頁尾與報告裡的「添加医助」二維碼。
if (APP_MODE === 't1only' || APP_MODE === 'adhd') {
  app.use(
    '/media/wecom',
    express.static(path.join(MEDIA_DIR, 'wecom'), { index: false, redirect: false, maxAge: '1h' }),
    (_req: express.Request, res: express.Response) => {
      res.status(404).end();
    },
  );
}
// 篩查系統開了素材與廣告（`B_HOME_MEDIA`，ADR-0024）：多掛 `home/` 那一個子目錄（T1 卡、登入頁的圖、廣告）。
// 其餘 `/media` 照舊不掛；找不到一律 404，不落到 SPA 兜底。
if (B_HOME_MEDIA) {
  app.use(
    '/media/home',
    express.static(path.join(MEDIA_DIR, 'home'), { index: false, redirect: false, maxAge: '1h' }),
    (_req: express.Request, res: express.Response) => {
      res.status(404).end();
    },
  );
}

/** Dimensions whose deep assessment is served by a fixed endpoint. */
const LANGUAGE_DIMENSION_ID = 'language';
const MOTION_DIMENSION_ID = 'gross_motor';

// API endpoint for single-dimension T2/T3 specialized deep report (AI-generated)
tier2Only.post('/api/specialized-report', async (req: express.Request, res: express.Response) => {
  try {
    const { child, dimensionId, t2Percent, t3Percent, status } = req.body;
    if (await rejectIfLocked(req, res, dimensionId)) return;
    // The report is built from the dimension we just authorized, looked up here
    // rather than taken from the body. Accepting a client-supplied display name
    // alongside the gated id is what let one purchase serve all nine reports.
    const dimensionName = DIMENSIONS_DATA.find(d => d.id === dimensionId)?.name;
    if (!child || !dimensionName) {
      res.status(400).json({ error: 'Missing child profile or dimension name.' });
      return;
    }

    // Same three labels the screens use (src/utils/statusWording.ts) — the model
    // echoes whatever we call the status, so feed it the parent-facing words.
    const statusText = status === 'delay' ? '需要较多支持' : status === 'borderline' ? '需要少量支持' : '发展稳定';
    // 提示改写于 #59（规格 v2 §6）。原本这里要模型谈「脑神经突触偶联」「前庭反射」与
    // 「森心康智能穿戴硬件」—— 前者是拿神经解剖的词包装一份筛查结果（§6.2「AI 只写字，
    // 不判断」：它手上只有两个百分比，写不出神经传导的事），后者是把带货写进报告正文。
    // 两者都与 §6 直接冲突，换成「这个能力由哪些小步骤搭起来、现在搭到哪里」。
    // JSON 的栏位名一个都没动（`SpecializedReportView.tsx` 照它渲染），换的是要它写什么。
    const systemInstruction = 'You are a warm, plain-spoken childhood development writer for parents. You strictly return output as a single, valid JSON block exactly matching the instructed schema, with no markdown codeblocks, no front/end spacing, in Chinese language.';
    const prompt = `您是一位替儿童发展筛查机构写家长版报告的中文写手，读者是孩子的家长。
请针对以下儿童在【${dimensionName}】这一单一发育维度的深度评估结果，生成一份聚焦该维度的“发展观察报告”。

儿童档案:
- 姓名: ${child.name}
- 年龄: ${child.ageMonth}个月
- 性别: ${child.gender === 'boy' ? '男孩' : '女孩'}

【${dimensionName}】维度评估结果:
- T2 家属自评得分率: ${typeof t2Percent === 'number' ? t2Percent : '未知'}%
- T3 临床实测得分率: ${typeof t3Percent === 'number' ? t3Percent : '未知'}%
- 综合判定: ${statusText}

请注意：
1. 只聚焦【${dimensionName}】这一个维度，不要泛谈其他维度。
2. neuralPathwayAnalysis 写的是「这项能力是由哪些更小的步骤一层层搭起来的，孩子现在搭到哪一层、下一层是什么」。用家长听得懂的日常语言，举孩子生活里看得到的例子。只写观察得到的行为，不要转而描述身体内部的运作机制 —— 这份评估看的是孩子在日常里做得到什么，写别的就超出了它能说的范围。
3. 训练建议与家庭指导要具体到「什么时候、用家里已经有的什么东西、做几分钟」，让家长今天就能开始。不要提任何品牌、产品，或需要另外购买的器材。
4. criticalMetrics 的百分值（45-98 之间的整数）要与上面的得分率客观联动（得分越低指标越低）。
5. ${PARENT_WORDING_CLAUSE}
你必须严格返回以下JSON结构（字段齐全，不要任何额外文字或\`\`\`json标记）：
{
  "summary": "一句话总结该维度目前的发展特点（60-120字）",
  "neuralPathwayAnalysis": "这项能力由哪些小步骤搭起来、孩子现在到哪一步、下一步是什么（120-250字）",
  "rehabSuggestions": ["针对该维度的训练建议（共3至4条）"],
  "homeGuidance": ["可在家操演的场景化活动（共3条）"],
  "prognosisPrediction": "3-6个月针对性训练后的发展轨迹预判（100字左右）",
  "criticalMetrics": {
    "neuralPlasticity": 45至98的整数,
    "sensoryIntegration": 45至98的整数,
    "familyEnvironmentScore": 45至98的整数,
    "motorControlIndex": 45至98的整数
  }
}`;

    try {
      const { report, aiEngine } = await generateReportJSON(systemInstruction, prompt);
      res.json({ report, isAiGenerated: true, aiEngine, createdAt: new Date().toISOString() });
    } catch (aiErr: any) {
      // All engines failed → let the frontend fall back to its per-dimension template
      console.warn('Specialized report AI generation failed, frontend will use template:', aiErr.message);
      res.json({ report: null, isAiGenerated: false, aiEngine: 'fallback_template' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown specialized report error.' });
  }
});

// API endpoint for CPMV-20 motion item scoring from sampled video frames (qwen3-vl)
tier2Only.post('/api/motion-eval', async (req: express.Request, res: express.Response) => {
  try {
    const { frames, item, child } = req.body;
    // CPMV-20 motion scoring is the gross-motor product (AssessmentPanel only
    // renders it for that dimension), so the gate binds to it server-side.
    if (await rejectIfLocked(req, res, MOTION_DIMENSION_ID)) return;
    if (!Array.isArray(frames) || frames.length === 0 || !item || !item.name) {
      res.status(400).json({ error: 'Missing frames or item definition.' });
      return;
    }

    const key = getDashScopeKey();
    if (!key) {
      // No key → let the frontend keep the item for manual scoring
      res.json({ score: null, isAiGenerated: false });
      return;
    }

    const ageInfo = child ? `受评儿童约 ${child.ageMonth} 个月（${child.gender === 'boy' ? '男' : '女'}）。` : '';
    const prompt = `你是一位资深小儿脑瘫康复评估治疗师，正在依据「脑瘫儿童动作影像筛查(CPMV-20)」量表，判读一段动作视频抽取的连续帧序列（按时间先后排列）。${ageInfo}

评估项目：${item.name}
指令要求：${item.cmd || ''}
临床观察要点：${item.watch}
量化观察指标：${item.ai}

评分锚点：
- 2 分（完成良好）：${item.s2}
- 1 分（可完成但质量异常）：${item.s1}
- 0 分（无法完成）：${item.s0}

请仔细观察这些帧中孩子的动作质量，严格对照上面的评分锚点，客观判读该项得分。若画面不足以判断，score 用 null。
你必须只返回以下 JSON（不要任何额外文字或\`\`\`标记）：
{
  "score": 0或1或2或null,
  "observation": "结合观察要点，用 60-120 字客观描述你在画面中看到的动作表现与评分理由",
  "flags": ["从以下键中选出观察到的异常，没有则空数组：tremor(震颤/抖动), assoc(联合动作/镜像), comp(代偿动作), worseL(左侧较差), worseR(右侧较差)"]
}`;

    try {
      const result = await callQwenVision(frames, prompt);
      const validScore = result.score === 0 || result.score === 1 || result.score === 2 ? result.score : null;
      const validFlags = Array.isArray(result.flags)
        ? result.flags.filter((f: any) => ['tremor', 'assoc', 'comp', 'worseL', 'worseR'].includes(f))
        : [];
      res.json({
        score: validScore,
        observation: typeof result.observation === 'string' ? result.observation : '',
        flags: validFlags,
        isAiGenerated: true,
        model: QWEN_VL_MODEL
      });
    } catch (aiErr: any) {
      console.warn('Motion-eval VL analysis failed, frontend will keep manual scoring:', aiErr.message);
      res.json({ score: null, isAiGenerated: false });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown motion evaluation error.' });
  }
});

// API endpoint for CPMV-20 overall narrative report (qwen3.7-max) once items are scored
tier2Only.post('/api/motion-report', async (req: express.Request, res: express.Response) => {
  try {
    const { child, total, domains, flags, lowItems } = req.body;
    if (await rejectIfLocked(req, res, MOTION_DIMENSION_ID)) return;
    if (!total || typeof total.pct !== 'number') {
      res.status(400).json({ error: 'Missing motion assessment totals.' });
      return;
    }

    const domainStr = Array.isArray(domains)
      ? domains.map((d: any) => `- ${d.name}: ${d.pct === null ? '未测' : d.pct + '%'}`).join('\n') : '';
    const flagStr = Array.isArray(flags) && flags.length
      ? flags.map((f: any) => `${f.label}（第${(f.items || []).join('、')}项）`).join('；')
      : '未标记明显异常运动表现';
    const ageInfo = child ? `${child.ageMonth}个月${child.gender === 'boy' ? '男' : '女'}童` : '受评儿童';

    const systemInstruction = 'You are a compassionate pediatric cerebral-palsy rehabilitation specialist. You strictly return output as a single valid JSON block, no markdown codeblocks, in Chinese.';
    const prompt = `你是一位资深小儿脑瘫康复评估治疗师。以下是一名${ageInfo}的「脑瘫儿童动作影像筛查(CPMV-20)」结果，请据此撰写专业、温暖、实操性强的观察摘要与训练建议。

总体：完成 ${total.tested}/20 项，实测总分 ${total.sum}/${total.max}，得分率 ${total.pct}%。
五维得分率：
${domainStr}
异常运动表现：${flagStr}
${Array.isArray(lowItems) && lowItems.length ? `得分偏低(0-1分)项目编号：${lowItems.join('、')}` : ''}

请只返回以下JSON（不要额外文字或\`\`\`标记）：
{
  "summary": ["观察摘要，3-5条，每条聚焦一个发现（受限领域/异常表现/偏侧性/发育顺序等），结合脑瘫康复专业视角，语气温暖客观"],
  "suggestions": ["训练与随访建议，3-5条，具体可操作，可提及GMFM/OT/PT专项、AI影像补拍要点、复评节奏"]
}`;

    try {
      const { report, aiEngine } = await generateReportJSON(systemInstruction, prompt);
      res.json({
        summary: Array.isArray(report.summary) ? report.summary : [],
        suggestions: Array.isArray(report.suggestions) ? report.suggestions : [],
        isAiGenerated: true,
        aiEngine
      });
    } catch (aiErr: any) {
      console.warn('Motion-report narrative failed, frontend will use local template:', aiErr.message);
      res.json({ isAiGenerated: false });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown motion report error.' });
  }
});

// Fallback advanced diagnostic engine for Language and Communication
function generateFallbackLanguageReport(
  child: any,
  targetPrompt: string,
  audioTranscribedText: string,
  articulation: string,
  fluency: string,
  sentenceLength: string
) {
  let condition = '发育性言语障碍-构音发育延迟';
  let pathMessage = `针对儿童【${child.name}】（${child.ageMonth}个月，${child.gender === 'boy' ? '男孩' : '女孩'}）的言语和构音功能深度评估。孩子在拼读测试“${targetPrompt}”时发音为“${audioTranscribedText || '(未记录发音)'}”。`;

  if (articulation.includes('辅音置换') || articulation.includes('省略')) {
    condition = '构音器官运动规划不佳 (辅音发音位置代偿性前移延迟)';
    pathMessage += `
临床脑神经言语学评估表明：受测儿在舌面后音（如 g, k）与舌尖前音（如 d, t）的运动支配规划上存在反馈滞后。儿童言语听觉传导带（Temporal Auditory Zone）对高频辅音音素的编码感知度完好，但 Broca 言语区在大脑下运动皮质向下颌、舌肌群下达动作脉冲时，空间控制不够精细。表现为舌根部肌肉上抬力线不稳，出现代偿性的舌尖前音置换发音。建议进行定向口肌抗阻与唇舌尖脱敏刺激。`;
  } else if (fluency.includes('连复') || fluency.includes('卡顿')) {
    condition = '儿童发育性不流畅 (口吃倾向与韵律传导受限)';
    pathMessage += `
言语声谱特征表明：患儿在言语声带起动阶段（Speech onset period）存在一过性气流控制失衡。由于言语运动区与脊髓前角细胞呼吸反馈存在轻微的时间不匹配，患儿在脑部产生词汇概念后，急于输出，导致声带在吸气末期过度扣紧，无法顺畅吐出首字。这常伴随情绪上的轻度应激性焦虑。建议采用“慢速起音法”及舒缓呼吸疗法，减少家长催促等负面心理干扰。`;
  } else if (sentenceLength.includes('单字') || sentenceLength.includes('无句法')) {
    condition = '表达性语言迟缓 (语义词汇及语法结构发育偏后)';
    pathMessage += `
神经网络评估反映：儿童处于典型的主动语篇词汇组织滞后状态。其理解性语言（言语解码区 Wernicke）能听懂日常指令，但表达性语言（言语编码区 Broca）中，由于工作记忆（Working Memory）存储容量较小，无法短时间内在线组装多级语法树。主要停留在以“单字”或“电报词”表达核心需求的阶段。需要高频的“双词句扩张”及声画情境强化。`;
  } else {
    condition = '轻度发育性音素转换延迟 (预后良性过渡阶段)';
    pathMessage += `
经脑功能多维言语测绘，患儿当前的构音肌肉反馈、构音规划、声气协调度均在正常可塑范围。个别复杂辅音拼读（如翘舌音、擦音）的轻微模糊属于3-4岁发育期常见生理现象。脑突触剪切与微电流传输极具潜力，建议在家庭陪伴中增加高频辅音对指纠音游戏。`;
  }

  return {
    speechPathology: pathMessage.trim(),
    diagnosedCondition: `${child.ageMonth}个月儿童：${condition}`,
    acousticProfile: {
      pitchAnalysis: `检测声带闭合弹性，基频 F0 平均在 285Hz 左右，发声力度均匀度可塑，声门下压在构音重音处有轻度偏窄。`,
      speechRate: `检测得出发声时间 1.4 秒。拼读语速约为 ${fluency.includes('卡顿') || fluency.includes('连复') ? '45' : '82'} 字/分钟，相较于同龄均值（约 90-110 字/分钟）显现${fluency.includes('卡顿') || fluency.includes('连复') ? '明显节律停滞，阻碍率约 18%' : '轻微词汇获取迟缓或普通流畅'}。`,
      resonance: `口腔共鸣正常。${articulation.includes('鼻音') ? '伴随有轻微的鼻腔共鸣漏气或腭咽闭合不足，导致清晰度下降 12%' : '下颌下拉幅度略窄，致使唇齿爆破音共鸣区受阻，音调略呈闭锁型'}。`
    },
    interventionGoals: [
      `【构音肌肉运动】每日进行10分钟口唇抗阻训练（如吹气、舌尖抵硬腭、吹肥皂泡等）以提升下颌关节张力。`,
      `【言语听觉联动】使用森心康定制慢语速法（120字/分钟）进行绘本故事跟读，每次 15 分钟，纠正辅音脱失。`,
      `【语法表达拉伸】采用双词组合扩展法（如：孩子说“苹果”，家长扩展为“吃大苹果”或“红色的苹果”），每日循环5组。`
    ],
    slpExercises: [
      {
        day: "第 1-2 天",
        target: "构音器官（唇舌肌张力）协调激活",
        exercise: "【舌尖点触操】：在儿童上唇、下唇以及上齿龈处涂抹少许酸奶或果酱，引导儿童自主用舌尖舔舐。再配合“呼气吹乒乓球”游戏，在桌面上放置3个小乒乓球，引导儿童张大口、深呼吸并猛烈吹气，每次5个回合。",
        duration: "10分钟 / 每日2次",
        tips: "吹气时注意儿童双肩保持放松，不要耸肩耸颈，保持唇部收紧成圆形。"
      },
      {
        day: "第 3-4 天",
        target: "特定音素“后/前音”构音位置矫正与阻力诱导",
        exercise: "【软腭抬高与低头构音】：针对g/k不分、读成d/t的儿童，让其稍微后仰头部，口含少许温水进行‘咕噜咕噜’漱口游戏。随后，让其尝试发出‘g-g-g’（嗝）的声音，通过声腔物理阻力和重力，协助舌根部上抬、接触软腭。",
        duration: "15分钟 / 每日1次",
        tips: "切勿强行责备患儿发音不准，通过好玩的‘嗝嗝小怪兽’角色扮演降低其抗拒情绪。"
      },
      {
        day: "第 5-7 天",
        target: "双词句/语法树多级扩展交互强化",
        exercise: "【实物选择与情境句子拉伸】：准备孩子喜爱的苹果、饼干、玩具汽车。第一步，让孩子指着说出名称（‘苹果’）；第二步，家长追问‘谁要吃苹果？’，引导发出‘宝宝吃’；第三步，扩展为‘宝宝吃苹果’。以此多级拉伸言语 Broca 中枢的工作记忆负荷。",
        duration: "200分钟 / 每日1次",
        tips: "当孩子说出三字短句后，给予非常夸张的正向肢体鼓励（如大力击掌、拥抱），重建其开口自信。"
      }
    ],
    parentGuidance: "首要建议家长克服自身急躁心理，严格控制患儿使用平板电脑、手机的时长（每日不超20分钟）。用极具眼神交汇、温柔对视、夸张口型、语速放慢一半的日常对话，取代命令式的提问。在舒适宽松且充满暖意的家庭语境中，滋润并唤醒儿童的言语皮层神经网络。"
  };
}

// API endpoint for deep language evaluation with Alibaba Qwen models
tier2Only.post('/api/ali-language-eval', async (req: express.Request, res: express.Response) => {
  try {
    const { child, audioTranscribedText, articulation, fluency, sentenceLength, targetPrompt } = req.body;

    // This endpoint only ever produces the language deep report, so it gates on
    // the language dimension — not on whatever the caller claims to own.
    if (await rejectIfLocked(req, res, LANGUAGE_DIMENSION_ID)) return;
    if (!child) {
      res.status(400).json({ error: 'Missing child profile.' });
      return;
    }

    const dashscopeKey = process.env.DASHSCOPE_API_KEY || process.env.ALI_LLM_API_KEY;
    let isAiGenerated = false;
    let evalReport;

    const langSystemPrompt = 'You are a compassionate pediatric speech-language pathologist and neurology expert. You strictly return output as a single, valid JSON block with no markdown code blocks, no front/end spacing, in Chinese language.';

    // Build the prompt regardless of engine
    const prompt = `请针对以下受评儿童的语言样本和临床发音构音障碍特征，进行深度脑神经语言学评估，并输出结构化儿童SLP诊疗报告：
儿童档案:
- 姓名: ${child.name}
- 年龄: ${child.ageMonth}个月
- 性别: ${child.gender === 'boy' ? '男孩' : '女孩'}

言语测试设定:
- 目标说词/说句模板: "${targetPrompt}"
- 儿童实际开口录制转录: "${audioTranscribedText || '(无转录，仅凭物理特征评估)'}"

临床听觉/视觉测绘观察特征:
- 发音清晰度 (Articulation): ${articulation}
- 口齿流畅度 (Fluency): ${fluency}
- 平均句子长度 (Syntactic complexity/MLU): ${sentenceLength}

请结合儿童的发育月龄，给出极度专业、充满厚爱、科学严谨的评估分析。
你必须严格返回以下JSON Schema格式的对象，不要夹杂任何额外的文字，不要夹杂 \`\`\`json 标记，确保可以被JSON.parse完美解析：
{
  "speechPathology": "从脑部颞叶言语中枢与构音肌张力角度，对儿童在该发音中的阻尼和剪裁异常进行病理机制深度剖析（150-250字）。",
  "diagnosedCondition": "一句话判定其言语障碍分类诊断名（例如：3岁儿童发育性言语障碍-构音延迟）及目前的发育分级。",
  "acousticProfile": {
    "pitchAnalysis": "声带声学频带振动分析及声学阻抗说明（60-100字）。",
    "speechRate": "说明儿童发音时间，推算当前语速并对比同龄标准（60-100字）。",
    "resonance": "判断是否存在异常共振（如软腭控制不佳导致的鼻腔漏气或口腔紧闭音，60-100字）。"
  },
  "interventionGoals": [
    "近期干预目标1（如口唇肌张力激活）",
    "近期干预目标2（如特定塞音/擦音舌位拉伸）",
    "近期干预目标3（如语法短句双向扩展）"
  ],
  "slpExercises": [
    {
      "day": "第1-2天",
      "target": "阶段训练一目标",
      "exercise": "具体游戏化操练步骤设计，指导家长协助儿童发音",
      "duration": "操练时间",
      "tips": "重点注意事项"
    },
    {
      "day": "第3-4天",
      "target": "阶段训练二目标",
      "exercise": "具体游戏化操练步骤设计",
      "duration": "操练时间",
      "tips": "重点注意事项"
    },
    {
      "day": "第5-7天",
      "target": "阶段训练三目标",
      "exercise": "具体游戏化操练步骤设计",
      "duration": "操练时间",
      "tips": "重点注意事项"
    }
  ],
  "parentGuidance": "舒缓抚养人心理情绪压力，提供关于语言刺激环境赋能（如慢速伴读、声画互联）的资深SLP指导意见。"
}`;

    // Engine 1: Qwen 3.5 Plus via SDK (primary)
    try {
      evalReport = await callLLMJSON(langSystemPrompt, prompt, LLM_QWEN_MODEL);
      isAiGenerated = true;
    } catch (qwenSdkErr: any) {
      console.warn(`Qwen SDK language eval failed, trying Doubao:`, qwenSdkErr.message);

      // Engine 2: Doubao Seed via SDK (secondary)
      try {
        evalReport = await callLLMJSON(langSystemPrompt, prompt, LLM_REPORT_MODEL);
        isAiGenerated = true;
      } catch (sdkErr: any) {
        console.warn(`Doubao SDK language eval also failed:`, sdkErr.message);
      }
    }

    if (!evalReport) {
      evalReport = generateFallbackLanguageReport(child, targetPrompt, audioTranscribedText, articulation, fluency, sentenceLength);
      isAiGenerated = false;
    }

    res.json({
      report: evalReport,
      isAiGenerated,
      createdAt: new Date().toISOString()
    });

  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown deep language evaluation error.' });
  }
});

// API endpoint for real speech recognition via Qwen3-ASR-Flash
tier2Only.post('/api/asr', async (req: express.Request, res: express.Response) => {
  try {
    const { audioData, context, dimensionId } = req.body;
    // Transcription is a utility used inside several already-gated flows rather
    // than a per-dimension product, so it keeps the caller-supplied id. Residual
    // exposure, stated plainly: owning any one dimension buys transcription in
    // general. That costs DashScope quota, not paid content — every report this
    // could feed is gated on its own dimension above.
    if (await rejectIfLocked(req, res, dimensionId)) return;
    if (!audioData || typeof audioData !== 'string') {
      res.status(400).json({ error: 'Missing audioData (base64 data URL or public audio URL).' });
      return;
    }

    const key = getDashScopeKey();
    if (!key) {
      res.status(503).json({ error: 'DASHSCOPE_API_KEY is not configured, real speech recognition unavailable.' });
      return;
    }

    // Note: qwen3-asr-flash rejects plain-text system messages ("does not support this input"),
    // so the `context` field from the client is accepted but not forwarded.
    void context;
    const messages: any[] = [{
      role: 'user',
      content: [{ type: 'input_audio', input_audio: { data: audioData } }]
    }];

    const resp = await postDashScope(key, { model: QWEN_ASR_MODEL, messages });

    if (resp.status < 200 || resp.status >= 300) {
      const errText = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
      res.status(502).json({ error: `Qwen ASR request failed (${resp.status}): ${errText.slice(0, 300)}` });
      return;
    }

    const raw = resp.data;
    const message = raw.choices?.[0]?.message;
    const text = typeof message?.content === 'string'
      ? message.content
      : Array.isArray(message?.content)
        ? message.content.map((c: any) => c.text || '').join('')
        : '';
    const audioInfo = Array.isArray(message?.annotations)
      ? message.annotations.find((a: any) => a.type === 'audio_info')
      : null;

    res.json({
      text: text.trim(),
      language: audioInfo?.language || null,
      emotion: audioInfo?.emotion || null,
      model: QWEN_ASR_MODEL
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Unknown ASR error.' });
  }
});

// MySQL (Alibaba Cloud RDS) integration
// mysqlDb imported at top of file

// Offline-mode fallback in-memory datastore (used when MySQL is unavailable)
//
// 以**使用者 id** 為鍵：孩子檔案與分數認的是帳號本身，登入方式怎麼變都不關
// 它的事 —— 電子郵件下線的這一次，這張表一個字都不必動。
//
// #27 之後**沒有任何一條路會在記憶體裡建帳號**：登入只剩手機號，而那條路徑
// 沒有記憶體模式（寫不進資料庫就明確失敗，見 `/api/auth/sms/verify`）。
// 這張表因此只剩一個用途：已登入的家長遇上資料庫暫時寫不進去時的熱備份。
const offlineUserData = new Map<UserId, any>();

// Bookings taken while MySQL is unconfigured. Lost on restart — acceptable for
// demos, NOT for production: a real booking that vanishes is a parent left
// waiting for a call. The response tells the client which mode it landed in.
const offlineBookings: any[] = [];

function withTimeout<T>(promise: Promise<T>, timeoutMs: number = 2500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Database operation timed out')), timeoutMs);
    promise.then((res) => { clearTimeout(timer); resolve(res); })
      .catch((err) => { clearTimeout(timer); reject(err); });
  });
}

app.get('/api/db/status', (req, res) => {
  res.json({
    configured: mysqlDb.isConfigured(),
    engine: mysqlDb.isConfigured() ? 'mysql' : 'memory',
  });
});

/**
 * 報告版面的伺服器開關（#71）。家長端、後台、掃碼頁畫同一個 `ReportBody`，三處都讀這一支
 * （`src/utils/reportLayout.ts`），所以公開、不需登入；只帶開關，不帶任何資料。
 */
app.get('/api/report-config', (_req, res) => {
  res.json({ noWeeklyPlan: T1_NO_WEEKLY_PLAN, bilingual: T1_BILINGUAL, ...(MALL_V2 ? { mallV2: true } : {}) });
});

/**
 * Dimensions this user has paid to unlock. The paywall reads this; it is the
 * only source of truth for access, never anything the client stores.
 */
paidOnly.get('/api/unlocks', async (req, res) => {
  try {
    // The store check comes before the token check on purpose. In memory mode
    // there is no gate at all (denyIfLocked lets everything through), so a 401
    // here would leave the client unable to learn that — it would fail closed
    // and lock a demo box out of its own deep assessment. Saying "this server
    // keeps no purchases" leaks nothing.
    // `available: false` is the frontend's cue that no purchase can gate anything
    // here, so the paywall renders with its skip entry. Two different reasons
    // produce it — no durable store, or the demo switch — and neither one lets a
    // 401 happen first, because a client that cannot ask is a client that fails
    // closed and locks a demo box out of its own deep assessment.
    // 免費期間（PAYWALL_FREE）兩個開關都開著時以免費為準：真的家長不該看到「展示用」的略過鍵。
    if (!mysqlDb.isConfigured() || (PAYWALL_DEMO_OPEN && !PAYWALL_FREE)) {
      res.json({ dimensionIds: [], t2: false, available: false, priceFen: UNLOCK_PRICE_FEN });
      return;
    }
    const userId = currentUserId(req);
    if (!userId) {
      res.status(401).json({ error: '请先登录。' });
      return;
    }
    const user = await findSessionUser(userId);
    if (!user) {
      res.status(401).json({ error: '登录状态已失效，请重新登录。' });
      return;
    }
    // 免費期間：登入的家長一律當成已經買了 T2，前端直接進深度評估、不畫付費牆。權益表一次都不查 ——
    // 這不是一筆購買，不寫進任何地方；開關一拿掉，沒買的家長照舊看到付費牆。
    // 居家訓練使用權（`TRAINING_PLAN`，#91）：有效與否、到哪天。免費期間一律有效、沒有迄日（`trainingPassOf`）。
    const trainingPass = TRAINING_PLAN ? await trainingPassOf(user.id) : undefined;
    // 代填過的家長（#112）：最新那份快照是治療師給的 —— 登入就直接到居家訓練，不必作答。
    const proxyFilled = TRAINING_PLAN
      ? (await withTimeout(t2FindingsStore.latestFindings(user.id), 2000).catch(() => null))?.findings.toolkitVersion === PROXY_TOOLKIT
      : undefined;
    if (PAYWALL_FREE) {
      res.json({ dimensionIds: [], t2: true, available: true, free: true, priceFen: UNLOCK_PRICE_FEN, ...(trainingPass ? { trainingPass, proxyFilled } : {}) });
      return;
    }
    // The price ships with the list so the paywall never hardcodes its own copy
    // of it. UNLOCK_PRICE_FEN is env-tunable; a screen showing ¥19.9 while the
    // order is opened for something else is a refund dispute by construction.
    res.json({
      // Two products in one response. `dimensionIds` is the old per-dimension T3
      // list; `t2` is the whole-of-T2 entitlement (#45). They are separate keys
      // rather than one merged list because merging them is exactly how a t3
      // purchase would start opening T2.
      dimensionIds: await mysqlDb.listUnlockedDimensions(user.id),
      // 訓練計劃包含 T2（#91）。
      t2: (await mysqlDb.hasT2Unlock(user.id)) || trainingPass?.active === true,
      available: true,
      priceFen: UNLOCK_PRICE_FEN,
      ...(trainingPass ? { trainingPass, proxyFilled } : {}),
      // 開了支付寶才帶：前端據此多畫付款方式的選擇
      ...(ALIPAY_ON ? { alipay: true } : {}),
    });
  } catch (err: any) {
    console.error('[Payment] Failed to list unlocks:', err.message);
    res.status(500).json({ error: '无法读取已解锁维度。' });
  }
});

/**
 * Opens a pending payment for one dimension and returns the merchant order
 * number. Placing the actual WeChat order is stage 3-4 and is blocked on ICP
 * filing plus the mchid — and on the still-open H5-vs-JSAPI choice.
 *
 * There is deliberately NO endpoint that settles a payment. The only legitimate
 * triggers are a signature-verified WeChat callback and the query-order
 * compensation path; exposing anything else would hand out paid content for
 * free to whoever found the URL.
 */
/** 訓練計劃能不能付款（#111）：開關、價錢、微信支付設齊、H5。 */
function trainingPlanPayAvailable(): boolean {
  return TRAINING_PLAN && TRAINING_PLAN_PRICES !== null
    && (ALIPAY_ON || (Boolean(wechatPayStatus.config) && (PAY_TRADE_TYPE === 'h5' || WECHAT_OAUTH !== null)));
}

/**
 * 訓練計劃的訂單（`scope: 'plan'`，#111）。沒有「已經買過」這回事（續買接在後面）。金額只照伺服器設定的價錢，
 * 不收前端送的。微信支付沒設齊、價錢沒設：不開單（409），方案卡那顆本來就按不下去。
 */
async function createPlanPayment(req: express.Request, res: express.Response, userId: UserId): Promise<void> {
  const months = req.body?.months;
  if (!TRAINING_PLAN) return void res.status(400).json({ error: '购买范围不正确。' });
  if (!isPassMonths(months)) return void res.status(400).json({ error: '方案只有 1、3、6、12 个月。' });
  if (!mysqlDb.isConfigured()) return void res.status(503).json({ error: '支付服务暂未开放，请稍后再试。' });
  if (!trainingPlanPayAvailable() || !TRAINING_PLAN_PRICES) {
    return void res.status(409).json({ error: '暂未开放付款，可以使用兑换码。', code: 'PAY_UNAVAILABLE' });
  }
  const user = await findSessionUser(userId);
  if (!user) return void res.status(401).json({ error: '登录状态已失效，请重新登录。' });
  const amountFen = TRAINING_PLAN_PRICES[months];
  if (amountFen === undefined) {
    return void res.status(409).json({ error: '这个方案暂未开放付款，可以使用兑换码。', code: 'PAY_UNAVAILABLE' });
  }
  const channel = await resolvePayChannel(req, user.id);
  if (refusePayChannel(res, channel)) return;
  const byAlipay = channel.kind === 'alipay';
  if (!byAlipay && !wechatPayStatus.config) {
    return void res.status(409).json({ error: '微信支付暂未开放，请用支付宝付款。', code: 'PAY_UNAVAILABLE' });
  }
  if (await resolveEarlierOrders({ userId: user.id, scope: 'plan', dimensionId: null, months })) {
    return void res.json({ alreadyUnlocked: true });
  }
  const split = await resolvePaymentSplit(user.id, byAlipay ? ALIPAY_FEE_BP : WECHAT_FEE_BP);
  const outTradeNo = generateOutTradeNo();
  if (!isValidOutTradeNo(outTradeNo)) throw new Error(`generated out_trade_no violates the official contract: ${outTradeNo}`);
  const paymentId = await mysqlDb.createPayment({ userId: user.id, outTradeNo, amountFen, scope: 'plan', dimensionId: null, months, ...(byAlipay ? { channel: 'alipay' as const } : {}) });
  // 微信分账只能分微信的錢：支付寶的訂單一律線下結
  const profitSharing = byAlipay ? false : await resolveProfitSharingFlag(amountFen, split);
  await recordPaymentSplit(paymentId, split);
  await recordProfitSharingFlag(paymentId, profitSharing);
  const placed = await placeChannelOrder(req, channel, { description: `居家训练 ${months} 个月`, outTradeNo, amountFen, profitSharing });
  res.json({ outTradeNo, paymentId, amountFen, scope: 'plan', months, wechatReady: true, ...placed });
}

/** 線上體適能會員的依賴（`src/fitness/`）。規則與端點都在那裡，這裡只接資料層、登入與付款。 */
const fitnessDeps: FitnessDeps = {
  config: FITNESS_CONFIG,
  prices: FITNESS_PRICES,
  dbReady: () => mysqlDb.isConfigured(),
  today: () => calendarDateOf(new Date()),
  parentOf: async req => {
    const user = await findSessionUser(currentUserId(req));
    return user ? Number(user.id) : null;
  },
  payReady: () => ALIPAY_ON || (Boolean(wechatPayStatus.config) && (PAY_TRADE_TYPE === 'h5' || WECHAT_OAUTH !== null)),
  alipay: ALIPAY_ON,
  listPasses: fitnessDb.listFitnessPasses,
  listPassesByMember: fitnessDb.listFitnessPassesByMember,
  createTicket: fitnessDb.createFitnessTicket,
  redeemTicket: fitnessDb.redeemFitnessTicket,
};
paidOnly.use(createFitnessRouter(fitnessDeps));
// 合作方的伺服器打的兩支。每個產品都掛：B、成人篩查一律 404，不落到 SPA 兜底。限流自成一格（對方的請求全從同一個來源來，所以放寬）。
app.use('/partner', authWindow(readIntEnv('RATE_FITNESS_PARTNER_MAX', 1200)), createFitnessPartnerRouter(fitnessDeps));

const placeFitnessPayment = (req: express.Request, res: express.Response) =>
  createFitnessPayment<PayChannel, SplitSnapshot | null>({
    enabled: FITNESS_CONFIG !== null,
    prices: FITNESS_PRICES,
    dbReady: fitnessDeps.dbReady,
    wechatReady: () => Boolean(wechatPayStatus.config),
    payReady: fitnessDeps.payReady,
    parentOf: fitnessDeps.parentOf,
    resolveChannel: resolvePayChannel,
    refuseChannel: refusePayChannel,
    resolveEarlier: resolveEarlierOrders,
    resolveSplit: (userId, byAlipay) => resolvePaymentSplit(userId, byAlipay ? ALIPAY_FEE_BP : WECHAT_FEE_BP),
    createPayment: input => mysqlDb.createPayment(input),
    recordSplit: async (paymentId, amountFen, split, byAlipay) => {
      // 微信分账只能分微信的錢：支付寶的訂單一律線下結（同訓練計劃）
      const flagged = byAlipay ? false : await resolveProfitSharingFlag(amountFen, split);
      await recordPaymentSplit(paymentId, split);
      await recordProfitSharingFlag(paymentId, flagged);
      return flagged;
    },
    placeOrder: placeChannelOrder,
  }, req, res);

// ── T1 篩查站收費（`T1_PAYWALL`，只在專案 B，`src/t1pay/`）──
const T1_PAY_READY = Boolean(wechatPayStatus.config) && WECHAT_OAUTH !== null;
const t1PayDeps: T1PayDeps = {
  enabled: T1_PAYWALL,
  priceFen: T1_PRICE_FEN,
  payReady: T1_PAY_READY,
  parentOf: async req => {
    const user = await withTimeout(findSessionUser(currentUserId(req)), 5000);
    return user ? Number(user.id) : null;
  },
  accessOf: userId => withTimeout(t1PayDb.t1AccessOfUser(userId), 5000),
  redeem: async (userId, code) => {
    const outcome = await t1PayDb.redeemT1Code(userId, code);
    // 用碼解鎖了，付款連結可能還開在家人手機上：把沒付的單關掉，免得又付一次
    if (outcome === 'redeemed' && T1_PAY_LINK && wechatPayStatus.config) {
      void inT1Queue(userId, () => settleOpenT1Orders(userId)).catch(err => console.error('[T1Pay] close after redeem failed:', err?.message ?? err));
    }
    return outcome;
  },
  limiter: createRedeemLimiter(Date.now, 300),
  sourceKey: req => normalizeRequestIp(req.ip) || 'unknown',
  payLink: T1_PAY_LINK && T1_PAY_READY,
  placeOrder: async (req, res, userId, priceFen) => {
    const channel = await resolvePayChannel(req, userId);
    if (refusePayChannel(res, channel)) return null;
    return openT1Order(req, channel, userId, priceFen);
  },
};

const inT1Queue = createUserQueue();

/** 這個帳號還沒付的 T1 舊單：付了就結算（回 true，不要再開新單），還沒付的關掉。 */
async function settleOpenT1Orders(userId: number): Promise<boolean> {
  let paidWhileClosing = false;
  const open = await mysqlDb.listOpenPayments({ userId, scope: 't1', dimensionId: null, months: null }, OPEN_ORDER_MINUTES);
  const alreadyPaid = await resolveOpenOrders(open, {
    query: queryRemoteOrder,
    settle: settleRemote,
    close: async no => {
      try {
        await wechatPay.closeOrder(wechatPayStatus.config!, no);
      } catch (err) {
        if (!T1_PAY_LINK) throw err;
        // 查的時候還沒付、關的時候剛好付了：微信不給關。再查一次，付了就結算
        const remote = await queryRemoteOrder(no, 'wechat');
        if (remote.tradeState !== 'SUCCESS') throw err;
        const outcome = await settleRemote(no, remote, 'wechat');
        if (outcome === 'granted' || outcome === 'already') paidWhileClosing = true;
      }
    },
    log: line => console.warn(line),
  });
  return alreadyPaid || paidWhileClosing;
}

async function openT1Order(req: express.Request, channel: PayChannel, userId: number, priceFen: number): Promise<Record<string, unknown>> {
  const open = async () => {
    // 剛付完、回調還沒到又按一次：先問舊單付了沒，付了就直接解鎖，不讓他付第二次
    if (await settleOpenT1Orders(userId)) return { alreadyUnlocked: true };
    // 排隊等的時候別人付好了
    if (T1_PAY_LINK && !(await t1PayDeps.accessOf(userId))?.locked) return { alreadyUnlocked: true };
    // 與 A 共用商戶號：前綴分得出是哪一站的單
    const outTradeNo = generateOutTradeNo().replace(/^SXK/, 'SXKT1');
    if (!isValidOutTradeNo(outTradeNo)) throw new Error(`generated out_trade_no violates the official contract: ${outTradeNo}`);
    const paymentId = await mysqlDb.createPayment({ userId, outTradeNo, amountFen: priceFen, scope: 't1', dimensionId: null });
    const placed = await placeChannelOrder(req, channel, { description: '儿少综合发展评估', outTradeNo, amountFen: priceFen });
    return { alreadyUnlocked: false, outTradeNo, paymentId, amountFen: priceFen, scope: 't1', wechatReady: true, ...placed };
  };
  return T1_PAY_LINK ? inT1Queue(userId, open) : open();
}

if (APP_MODE === 't1only') app.use(createT1PayRouter(t1PayDeps));
if (T1_PAY_LINK && WECHAT_OAUTH) {
  app.use(createPayLinkRouter(t1PayDeps, {
    secret: SESSION_SECRET,
    publicBase: WECHAT_OAUTH.publicBase,
    authorizeUrl: state => buildAuthorizeUrl(WECHAT_OAUTH, state),
    phoneTailOf: async userId => /(\d{4})$/.exec((await withTimeout(mysqlDb.findUserById(userId), 5000))?.phone ?? '')?.[1] ?? null,
    placeOrderFor: (req, userId, openid, priceFen) => openT1Order(req, { kind: 'jsapi', openid }, userId, priceFen),
    orderStateOf: async (userId, outTradeNo) => {
      const payment = isValidOutTradeNo(outTradeNo) ? await mysqlDb.findPaymentByOutTradeNo(outTradeNo) : null;
      if (!payment || Number(payment.user_id) !== userId || payment.scope !== 't1') return null;
      if (payment.status === 'success') return 'paid';
      const remote = await queryRemoteOrder(outTradeNo, 'wechat');
      if (remote.tradeState !== 'SUCCESS') return 'pending';
      return (await settleRemote(outTradeNo, remote, 'wechat')) === 'mismatch' ? 'review' : 'paid';
    },
  }));
}

// ── 服務號網頁授權（JSAPI 支付的 openid，2026-11-08，src/wechatOauth.ts）──
// 三支都只在專案 A（paidOnly）；`WECHAT_OAUTH` 沒設時 status 回 enabled:false、另兩支 404。

/** 這位家長要不要先走一次授權（前端在微信裡、已登入時問一次）。 */
wechatPayOnly.get('/api/wechat/oauth/status', async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) return void res.status(401).json({ error: '请先登录。' });
    if (!WECHAT_OAUTH || !wechatPayStatus.config || !mysqlDb.isConfigured()) return void res.json({ enabled: false, needed: false });
    const user = await findSessionUser(userId);
    if (!user) return void res.status(401).json({ error: '登录状态已失效，请重新登录。' });
    const openid = await findOpenid(user.id, WECHAT_OAUTH.appid);
    res.json({ enabled: true, needed: !openid });
  } catch (err: any) {
    console.error('[WechatOauth] status failed:', err.message);
    res.json({ enabled: false, needed: false });
  }
});

/** 換一條授權網址（帶簽過的 state，10 分鐘）。前端拿到用 location.href 過去。 */
wechatPayOnly.post('/api/wechat/oauth/link', async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) return void res.status(401).json({ error: '请先登录。' });
    if (!WECHAT_OAUTH) return void res.status(404).json({ error: 'Not found' });
    const user = await findSessionUser(userId);
    if (!user) return void res.status(401).json({ error: '登录状态已失效，请重新登录。' });
    const state = signOauthState(user.id, safeReturnPath(req.body?.returnPath), SESSION_SECRET);
    // 回到家長原本的網域（www 或不帶 www）：通行證存在各自網域的 localStorage
    const origin = callbackOrigin(WECHAT_OAUTH, typeof req.headers.origin === 'string' ? req.headers.origin : `https://${req.headers.host ?? ''}`);
    res.set('Cache-Control', 'no-store').json({ url: buildAuthorizeUrl(WECHAT_OAUTH, state, origin) });
  } catch (err: any) {
    console.error('[WechatOauth] link failed:', err.message);
    res.status(500).json({ error: '暂时无法完成微信授权，请稍后再试。' });
  }
});

/** 微信帶 code 回來：驗 state、換 openid、存起來，導回原頁。任何失敗都導回原頁（不留在錯誤頁）。 */
wechatPayOnly.get('/api/wechat/oauth/callback', async (req, res) => {
  if (!WECHAT_OAUTH) return void res.status(404).send('Not found');
  const state = readOauthState(req.query.state, SESSION_SECRET);
  if (!state) {
    // 付款連結的授權：這個微信是付款人，不一定是帳號本人 —— 不存進帳號，只放在這個瀏覽器的 cookie 裡給這一筆用
    const payer = T1_PAY_LINK ? openPayToken('state', req.query.state, SESSION_SECRET) : null;
    if (!payer) return void res.redirect(302, '/');
    try {
      const openid = await exchangeCodeForOpenid(WECHAT_OAUTH, typeof req.query.code === 'string' ? req.query.code : '');
      res.append('Set-Cookie', payerCookie({ ...payer, openid }, SESSION_SECRET));
    } catch (err: any) {
      console.error('[WechatOauth] payer authorization failed:', err.message);
    }
    return void res.set('Cache-Control', 'no-store').redirect(302, payPagePath(sealPayToken('link', payer, SESSION_SECRET), true));
  }
  const back = state.returnPath;
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) return void res.redirect(302, back);
    const openid = await exchangeCodeForOpenid(WECHAT_OAUTH, code);
    await saveOpenid(state.userId, WECHAT_OAUTH.appid, openid);
    res.redirect(302, back);
  } catch (err: any) {
    console.error('[WechatOauth] callback failed:', err.message);
    res.redirect(302, back);
  }
});

paidOnly.post('/api/payment/create', async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      res.status(401).json({ error: '请先登录后再购买。' });
      return;
    }
    // `scope` says what is being bought. Absent means the old shape (a dimension
    // and nothing else) — treated as t3, which is both the previous behaviour and
    // the conservative side: a request that forgets to say what it wants must not
    // end up buying the bigger product.
    const { scope: rawScope, dimensionId } = req.body || {};
    // 訓練計劃（#111）另一條：月數照設定的價錢收，成功回調發一段使用權。
    if (rawScope === 'plan') {
      await createPlanPayment(req, res, userId);
      return;
    }
    if (rawScope === 'fitness') return void (await placeFitnessPayment(req, res));
    if (rawScope !== undefined && rawScope !== 't2' && rawScope !== 't3') {
      res.status(400).json({ error: '购买范围不正确。' });
      return;
    }
    const scope: UnlockScope = rawScope === 't2' ? 't2' : 't3';
    if (scope === 't3' && !DIMENSIONS_DATA.some(d => d.id === dimensionId)) {
      res.status(400).json({ error: '维度不存在。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      // Taking money without a durable order record is not a degraded mode, it
      // is a refund dispute waiting to happen. Refuse.
      res.status(503).json({ error: '支付服务暂未开放，请稍后再试。' });
      return;
    }

    const user = await findSessionUser(userId);
    if (!user) {
      res.status(401).json({ error: '登录状态已失效，请重新登录。' });
      return;
    }

    // Already owned → do not create another order. A parent who taps twice, or
    // returns to an old paywall page, must not be able to pay for the same thing
    // a second time. Asked per scope: holding a dimension's T3 says nothing about
    // whether T2 has been bought.
    const owned = scope === 't2'
      ? await mysqlDb.hasT2Unlock(user.id)
      : (await mysqlDb.listUnlockedDimensions(user.id)).includes(dimensionId);
    if (owned) {
      res.json({ alreadyUnlocked: true });
      return;
    }

    // T2 照這次要做幾項分檔（src/t2/pricing.ts，與卡上畫的同一份 plan）；T3 照舊單一價
    let amountFen = UNLOCK_PRICE_FEN;
    let appliedCoupon: { codeId: number; listAmountFen: number } | undefined;
    if (scope === 't2') {
      const outcome = await t2PlanFor(userId);
      const pricing = outcome.ok ? t2PriceFor(outcome.items) : null;
      if (!pricing) {
        // 沒做篩查、或這次沒有要做的問卷：沒有東西可賣，不開單
        res.status(409).json({ error: '目前没有需要进行的深度评估。', code: 'NOTHING_TO_BUY' });
        return;
      }
      amountFen = pricing.priceFen;
      // 用過優惠券的家長照那一批的折法收（`T2_COUPON`）；免費期（PAYWALL_FREE）走不到這裡
      if (T2_COUPON && toDbUserId(userId) !== null) {
        const coupon = await withTimeout(couponOfUser(toDbUserId(userId)!), 5000);
        if (coupon) {
          appliedCoupon = { codeId: coupon.id, listAmountFen: amountFen };
          amountFen = applyCouponDiscount(amountFen, coupon.discount);
        }
      }
    }

    const channel: PayChannel = wechatPayStatus.config || req.body?.channel === 'alipay'
      ? await resolvePayChannel(req, user.id)
      : { kind: 'h5' };
    if (refusePayChannel(res, channel)) return;
    const byAlipay = channel.kind === 'alipay';
    if (await resolveEarlierOrders({ userId: user.id, scope, dimensionId: scope === 't2' ? null : dimensionId, months: null })) {
      res.json({ alreadyUnlocked: true });
      return;
    }
    const split = await resolvePaymentSplit(user.id, byAlipay ? ALIPAY_FEE_BP : WECHAT_FEE_BP);

    const outTradeNo = generateOutTradeNo();
    if (!isValidOutTradeNo(outTradeNo)) {
      // Can only fire if the generator is changed badly; failing here beats
      // failing at WeChat's door with the parent mid-payment.
      throw new Error(`generated out_trade_no violates the official contract: ${outTradeNo}`);
    }
    // T2 stores no dimension at all. Putting a placeholder one here would make
    // the reconciliation report show a purchase of something nobody sold.
    const paidDimensionId = scope === 't2' ? null : (dimensionId as string);
    const paymentId = await mysqlDb.createPayment({
      userId: user.id,
      outTradeNo,
      amountFen,
      scope,
      dimensionId: paidDimensionId,
      ...(appliedCoupon ? { coupon: appliedCoupon } : {}),
      ...(byAlipay ? { channel: 'alipay' as const } : {}),
    });
    await recordPaymentSplit(paymentId, split);
    // 微信支付沒設好就開不了單，也就不必記分账標記；微信分账只能分微信的錢，支付寶的訂單一律線下結
    const profitSharing = wechatPayStatus.config && !byAlipay ? await resolveProfitSharingFlag(amountFen, split) : false;
    await recordProfitSharingFlag(paymentId, profitSharing);

    // Credentials missing → the order row exists but there is nothing to pay
    // with. Say so; the client must never read this as success.
    if (!byAlipay && !wechatPayStatus.config) {
      res.json({
        alreadyUnlocked: false, outTradeNo, paymentId, amountFen,
        scope, dimensionId: paidDimensionId,
        wechatReady: false,
        reason: `微信支付尚未配置：缺少 ${wechatPayStatus.missing.join('、')}`,
      });
      return;
    }

    const dimensionName = DIMENSIONS_DATA.find(d => d.id === dimensionId)?.name || dimensionId;
    // What the parent will see on the WeChat payment sheet.
    const orderDescription = scope === 't2'
      ? '森心康 深度评估解锁'
      : `森心康 ${dimensionName} 深度评估解锁`;
    const placed = await placeChannelOrder(req, channel, { description: orderDescription, outTradeNo, amountFen, profitSharing });

    res.json({
      alreadyUnlocked: false,
      outTradeNo,
      paymentId,
      amountFen,
      scope,
      dimensionId: paidDimensionId,
      wechatReady: true,
      // H5：h5Url 有效期只有 5 分鐘 —— 前端拿到就該立刻跳轉，不可存起來重用。JSAPI：jsapi 是調起支付的參數。
      ...placed,
    });
  } catch (err: any) {
    console.error('[Payment] Failed to create payment:', err.message);
    // 商戶號還沒開通 H5 支付（微信回 NO_AUTH）：不是伺服器壞了，是微信外現在付不了 —— 說清楚要用微信打開，
    // 也不算進 5xx 告警。JSAPI 的 NO_AUTH 是別的問題（授權目錄等），照舊 500。
    if (isH5NotOpened(err, req.body?.channel, PAY_TRADE_TYPE)) {
      res.status(409).json({ error: '请用微信打开本页再付款。', code: 'WECHAT_ONLY' });
      return;
    }
    res.status(500).json({ error: '创建订单失败，请稍后重试。' });
  }
});

const CHANNEL_NAME: Record<PayChannelName, string> = { wechat: '微信', alipay: '支付宝' };
/** 訂單記的付款方式；沒有那一欄（還沒跑遷移、沒接支付寶）都是微信。 */
const paymentChannel = (payment: { channel?: unknown }): PayChannelName => (payment.channel === 'alipay' ? 'alipay' : 'wechat');

/** 兩種付款方式都開著時，同一樣東西付了兩次：權益照給，通知人去退一筆。查不到不影響結算。 */
async function warnDuplicatePaid(payment: any, outTradeNo: string): Promise<void> {
  try {
    const other = await mysqlDb.findDuplicatePaid(payment);
    if (!other) return;
    console.error(`[Payment] ALERT possible duplicate payment: ${outTradeNo} and ${other} (user ${payment.user_id})`);
    void alerter.alert('payment', `同一位家长（编号 ${payment.user_id}）可能重复付款：订单 ${other} 与 ${outTradeNo} 买的是同一样东西，请核对后退回一笔。`, `duplicate:${outTradeNo}`);
  } catch (err: any) {
    console.error(`[Payment] duplicate check failed for ${outTradeNo}: ${err.message}`);
  }
}

/** 付款連結還開著時帳號已經用兌換碼（或我們手動開通）解鎖了，家人又付了：錢多收了，通知人去退。查不到不影響結算。 */
async function warnPaidAfterUnlock(payment: any, outTradeNo: string): Promise<void> {
  try {
    const source = await t1PayDb.activeT1UnlockSource(Number(payment.user_id));
    // 上一筆付款解鎖的由 `warnDuplicatePaid` 說（它寫得出另一張單號）
    if (source === null || source === 'payment') return;
    console.error(`[Payment] ALERT paid after unlock: ${outTradeNo} (user ${payment.user_id}, already unlocked by ${source})`);
    void alerter.alert('payment', `家长（编号 ${payment.user_id}）已经不用付款了（兑换码、免收或手动开通），又付了一笔：订单 ${outTradeNo}。请核对后退回。`, `after-unlock:${outTradeNo}`);
  } catch (err: any) {
    console.error(`[Payment] unlock check failed for ${outTradeNo}: ${err.message}`);
  }
}

/**
 * Settles one payment and grants the unlock. The single place entitlements are
 * ever created from a payment — both the callback and the query-order
 * compensation path funnel through here.
 *
 * Idempotency lives in markPaymentSuccess's conditional UPDATE
 * (`WHERE status = 'pending'`): WeChat retries a callback up to 15 times and the
 * return page fires a query on top of that, so several racing paths will try to
 * settle the same order. Only the one that actually moved the row wins; everyone
 * else sees affectedRows = 0 and must not grant anything.
 */
async function settlePayment(
  outTradeNo: string,
  transactionId: string | null,
  paid: PaidOrderFacts,
): Promise<'granted' | 'already' | 'unknown' | 'mismatch'> {
  const payment = await mysqlDb.findPaymentByOutTradeNo(outTradeNo);
  if (!payment) {
    console.error(`[Payment] Settlement for an unknown order: ${outTradeNo}`);
    return 'unknown';
  }
  // 微信（或支付寶）說付了的那一張，要是我們開的那一張、那個金額（src/payments/paidOrderCheck.ts）。對不上不發、不標成功，留 pending 給人查。
  // 拿哪一家的帳號核對看**訂單自己記的**付款方式，不看消息說自己是誰。
  const channel = paymentChannel(payment);
  const payee = channel === 'alipay'
    ? alipayConfig && { appid: alipayConfig.appId, mchid: alipayConfig.sellerId }
    : wechatPayStatus.config && { appid: wechatPayStatus.config.appid, mchid: wechatPayStatus.config.mchid };
  const check = !payee
    ? { ok: false as const, reason: `${channel === 'alipay' ? 'Alipay' : 'WeChat Pay'} is not configured` }
    : (paid.channel ?? 'wechat') !== channel
      ? { ok: false as const, reason: `order was opened for ${channel}, paid message came from ${paid.channel ?? 'wechat'}` }
      : checkPaidOrder(paid, { ...payee, amountFen: Number(payment.amount_fen) });
  if (!check.ok) {
    console.error(`[Payment] ALERT settlement refused for ${outTradeNo}: ${check.reason}; nothing granted, order left pending`);
    void alerter.alert('payment', `订单 ${outTradeNo} ${CHANNEL_NAME[channel]}说已付款，但与订单对不上（${check.reason}）。没有发放权益，订单留在 pending，请人工核对。`, `mismatch:${outTradeNo}`);
    return 'mismatch';
  }
  const moved = await mysqlDb.markPaymentSuccess(outTradeNo, transactionId);
  if (!moved) return 'already';
  if (T1_PAY_LINK && payment.scope === 't1') await warnPaidAfterUnlock(payment, outTradeNo);
  if (alipayConfig) void warnDuplicatePaid(payment, outTradeNo);

  // 訓練計劃（#111）：發一段 `payment` 使用權（接在既有的後面）。`unique_key` 再擋一次重送。
  if (payment.scope === 'plan') {
    const months = Number(payment.months);
    if (!isPassMonths(months)) {
      console.error(`[Payment] plan payment ${outTradeNo} has no valid months (${payment.months}); nothing granted`);
      return 'granted';
    }
    await grantTrainingPass(TRAINING_PASS_DEPS, Number(payment.user_id), calendarDateOf(new Date()), {
      months, source: 'payment', refId: Number(payment.id), uniqueKey: `payment:${Number(payment.id)}`,
    });
    console.log(`[Payment] Training pass ${months} months for user ${payment.user_id} (${outTradeNo})`);
    return 'granted';
  }

  // 線上體適能會員：發一段（接在既有的後面）。不看現在開不開，付了就要給。
  if (payment.scope === 'fitness') {
    await grantPaidFitness({
      grant: fitnessDb.grantFitnessPass,
      today: calendarDateOf(new Date()),
      alert: (text, key) => void alerter.alert('payment', text, key),
    }, payment, outTradeNo);
    return 'granted';
  }

  // T1 篩查站收費：永久解鎖。不看現在開不開，付了就要給。
  if (payment.scope === 't1') {
    await t1PayDb.grantT1Unlock({ userId: Number(payment.user_id), source: 'payment', paymentId: Number(payment.id) });
    void warnDuplicatePaid(payment, outTradeNo);
    console.log(`[Payment] T1 unlocked for user ${payment.user_id} (${outTradeNo})`);
    return 'granted';
  }

  // Anything that is not literally 't2' settles as a dimension purchase — the
  // shape every row had before #45, and the one that grants less.
  const scope: UnlockScope = payment.scope === 't2' ? 't2' : 't3';
  await mysqlDb.grantUnlock({
    userId: payment.user_id,
    scope,
    dimensionId: scope === 't2' ? null : payment.dimension_id,
    source: 'payment',
    paymentId: payment.id,
  });
  console.log(`[Payment] Unlocked ${scope === 't2' ? '整份 T2' : payment.dimension_id} for user ${payment.user_id} (${outTradeNo})`);
  return 'granted';
}

/**
 * 對帳補結（`PAY_RECONCILE_MINUTES`，src/payments/reconcile.ts）：回調丟了、家長又沒回到頁面的單，
 * 定時去問微信，付了的走同一個 settlePayment（核對金額、擋重複）。只在專案 A、微信支付與資料庫都設好時跑；
 * 只在 `startServer` 裡啟動，測試載入 server.ts 不會有計時器。
 */
const PAY_RECONCILE_MINUTES = readReconcileMinutes(process.env.PAY_RECONCILE_MINUTES);

function startPaymentReconcile(): void {
  if (PAY_RECONCILE_MINUTES === 0) return;
  if (!(APP_MODE === 'full' || T1_PAYWALL) || !(wechatPayStatus.config || alipayConfig) || !mysqlDb.isConfigured()) {
    console.warn('[Reconcile] PAY_RECONCILE_MINUTES is set but WeChat Pay or the database is not configured; not running.');
    return;
  }
  let running = false;
  // 開單失敗的單（例如 H5 還沒開通時開的）在微信那邊不存在，48 小時內每一輪都會問不到：同一句只記一次
  const logged = new Set<string>();
  const logOnce = (line: string) => {
    if (logged.has(line)) return;
    if (logged.size > 1000) logged.clear();
    logged.add(line);
    console.log(line);
  };
  const tick = async () => {
    if (running) return; // 上一輪還沒問完（微信慢）就不疊上去
    running = true;
    try {
      const r = await reconcilePendingOnce({
        listPending: (olderThan, newerThan, limit) =>
          mysqlDb.listPendingPaymentsForReconcile(olderThan, newerThan, limit, { channels: alipayConfig !== null }),
        query: queryRemoteOrder,
        settle: settleRemote,
        log: logOnce,
      });
      if (r.settled > 0) console.log(`[Reconcile] checked ${r.checked}, settled ${r.settled}, failed ${r.failed}`);
    } catch (err: any) {
      console.error('[Reconcile] run failed:', err?.message ?? err);
    } finally {
      running = false;
    }
  };
  setInterval(tick, PAY_RECONCILE_MINUTES * 60_000).unref();
  setTimeout(tick, 60_000).unref(); // 開機一分鐘後先跑一輪，補上重啟那段時間丟的回調
  console.log(`[Reconcile] every ${PAY_RECONCILE_MINUTES} min: pending orders 5 min – 48 h old are checked with ${alipayConfig ? 'WeChat Pay / Alipay' : 'WeChat Pay'}.`);
}

/** 加密敏感欄位（分账接收方的商戶全稱）用的那一把：公鑰模式用微信支付公鑰，平台證書模式用一張現在有效的平台證書。 */
async function wechatEncryptKey(): Promise<EncryptKey | null> {
  const config = wechatPayStatus.config;
  if (!config) return null;
  if (config.verifyMode === 'public_key') return { serial: config.platformKeyId, publicKey: config.platformPublicKey };
  const cert = await platformCerts?.current();
  return cert ? { serial: cert.serialNo, publicKey: cert.publicKey } : null;
}

const profitSharingApi = wechatPayStatus.config ? createProfitSharingApi(wechatPayStatus.config, wechatEncryptKey) : null;

/** 微信分账跑一輪（後台按鈕與定時器共用，`src/profitSharing/run.ts`）。 */
async function runProfitSharing(): Promise<RunResult> {
  if (!profitSharingApi) throw new Error('WeChat Pay is not configured');
  return runProfitSharingOnce({
    listDue: profitSharingDb.listDue,
    listOpen: profitSharingDb.listOpen,
    loadReceivers: profitSharingDb.loadReceiverMap,
    startRecord: profitSharingDb.startRecord,
    updateRecord: profitSharingDb.updateRecord,
    api: profitSharingApi,
    maxBp: PROFIT_SHARING_CONFIG.maxBp,
    delayDays: PROFIT_SHARING_CONFIG.delayDays,
    log: line => console.log(line),
    alert: (text, key) => void alerter.alert('payment', text, key),
  });
}

/** 定時分账（`PROFIT_SHARING_AUTO_MINUTES`，預設關＝只有後台按鈕）。只在 `startServer` 裡啟動。 */
function startProfitSharingTimer(): void {
  if (!PROFIT_SHARING || PROFIT_SHARING_CONFIG.autoMinutes === 0) return;
  if (!profitSharingApi || !mysqlDb.isConfigured()) {
    console.warn('[ProfitSharing] PROFIT_SHARING_AUTO_MINUTES is set but WeChat Pay or the database is not configured; not running.');
    return;
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runProfitSharing();
      if (r.started + r.requested + r.finished + r.failed > 0) {
        console.log(`[ProfitSharing] started ${r.started}, requested ${r.requested}, finished ${r.finished}, failed ${r.failed}, retry later ${r.retryLater}`);
      }
    } catch (err: any) {
      console.error('[ProfitSharing] run failed:', err?.message ?? err);
    } finally {
      running = false;
    }
  };
  setInterval(tick, PROFIT_SHARING_CONFIG.autoMinutes * 60_000).unref();
  console.log(`[ProfitSharing] every ${PROFIT_SHARING_CONFIG.autoMinutes} min: orders paid ${PROFIT_SHARING_CONFIG.delayDays}+ days ago are shared.`);
}

/**
 * WeChat Pay result callback.
 *
 * On `paidOnly` like the rest of payments: project B never submits a notify_url,
 * so no callback can legitimately arrive there, and an endpoint that can only
 * ever receive forgeries has no business existing on the box handed to the
 * partner company. Same rule as the tier-2/3 routes — don't register what the
 * product doesn't have.
 *
 * Order of operations is not negotiable — verify, then decrypt. Decrypting first
 * means feeding unverified ciphertext to the cipher.
 *
 * Answering within 5 seconds is a hard requirement (WeChat retries otherwise),
 * which is why the reply goes out before the entitlement work.
 */
wechatPayOnly.post('/api/pay/wechat/notify', async (req: any, res) => {
  const fail = (status: number, why: string) => {
    console.error(`[Payment] Callback rejected: ${why}`);
    res.status(status).json({ code: 'FAIL', message: '失败' });
  };

  if (!wechatPayStatus.config) return fail(503, 'WeChat Pay is not configured on this deployment');

  const signature = String(req.headers['wechatpay-signature'] || '');
  const timestamp = String(req.headers['wechatpay-timestamp'] || '');
  const nonce = String(req.headers['wechatpay-nonce'] || '');
  const serial = String(req.headers['wechatpay-serial'] || '');
  const rawBody = typeof req.rawBody === 'string' ? req.rawBody : '';

  if (!signature || !timestamp || !nonce || !rawBody) return fail(400, 'missing signature headers or body');

  // Wechatpay-Serial identifies WeChat's key, not ours.
  // - 公鑰模式：要等於設定的公鑰 ID。對不上表示對方換了鑰匙、我們的過期了 —— 拒收讓微信重試，也不拿錯的鑰匙驗。
  // - 平台證書模式：依序列號找平台證書（不認得會先重新下載一次）；找不到就拒收，微信會重試。
  let publicKey: string;
  if (wechatPayStatus.config.verifyMode === 'public_key') {
    if (serial && serial !== wechatPayStatus.config.platformKeyId) {
      return fail(401, `Wechatpay-Serial ${serial} does not match the configured public key id`);
    }
    publicKey = wechatPayStatus.config.platformPublicKey;
  } else {
    if (!serial) return fail(401, 'missing Wechatpay-Serial');
    const found = await platformCerts!.publicKeyFor(serial);
    if (!found) return fail(401, `Wechatpay-Serial ${serial} is not a known, unexpired platform certificate`);
    publicKey = found;
  }

  const verified = wechatPay.verifyCallbackSignature({ timestamp, nonce, rawBody, signature, publicKey });
  if (!verified.ok) return fail(401, verified.reason || 'signature verification failed');

  let decrypted: any;
  try {
    const body = JSON.parse(rawBody);
    if (body.event_type !== 'TRANSACTION.SUCCESS') {
      // Not a success event — acknowledge so WeChat stops retrying, do nothing.
      console.log(`[Payment] Callback ignored, event_type=${body.event_type}`);
      res.status(204).end();
      return;
    }
    decrypted = JSON.parse(wechatPay.decryptResource(wechatPayStatus.config.apiV3Key, body.resource));
  } catch (err: any) {
    return fail(400, `decrypt failed: ${err.message}`);
  }

  const outTradeNo = decrypted?.out_trade_no;
  const tradeState = decrypted?.trade_state;
  if (!outTradeNo) return fail(400, 'decrypted payload has no out_trade_no');

  // Acknowledge first: the 5-second budget is for receipt, not for our
  // bookkeeping. If the grant below fails, the query-order path recovers it.
  res.status(204).end();

  if (tradeState !== 'SUCCESS') {
    console.log(`[Payment] ${outTradeNo} callback trade_state=${tradeState}, nothing granted`);
    return;
  }
  try {
    await settlePayment(outTradeNo, decrypted?.transaction_id ?? null, {
      appid: decrypted?.appid,
      mchid: decrypted?.mchid,
      totalFen: decrypted?.amount?.total,
    });
  } catch (err: any) {
    console.error(`[Payment] Settlement failed for ${outTradeNo}: ${err.message}`);
    void alerter.alert('payment', `订单 ${outTradeNo} 回调结算失败：${err.message}。对账补结（PAY_RECONCILE_MINUTES）或家长回到页面查单会再试。`, `settle:${outTradeNo}`);
  }
});

/**
 * 支付寶的異步通知（表單，不是 JSON）。密鑰設齊才註冊；不看 `ALIPAY` 開關 —— 關掉之後才到的付款也要結得了。
 *
 * 先驗簽，再看狀態，再結算，**做完才回** `success`：回別的（或逾時）支付寶會照 4 分、10 分…15 小時重送，
 * 資料庫剛好斷線的那一次就靠重送補上。重送不會重複開通（`markPaymentSuccess` 只成功一次）。
 */
(alipayConfig ? paidOnly : express.Router()).post(
  '/api/pay/alipay/notify',
  express.urlencoded({ extended: false, limit: '64kb' }),
  async (req, res) => {
    const reply = (text: 'success' | 'fail') => void res.status(200).type('text/plain').send(text);
    const n = (req.body ?? {}) as Record<string, unknown>;
    if (!alipay.verifyNotify(alipayConfig!, n)) {
      console.error('[Payment] Alipay notify rejected: signature invalid');
      return reply('fail');
    }
    const outTradeNo = String(n.out_trade_no ?? '');
    try {
      // 帶退款金額的是退款通知（全額退款 TRADE_CLOSED、部分退款仍是 TRADE_SUCCESS），不是付款
      const refundFen = alipay.yuanToFen(n.refund_fee);
      if (refundFen) {
        const payment = await mysqlDb.findPaymentByOutTradeNo(outTradeNo);
        const full = n.trade_status === 'TRADE_CLOSED' && payment && paymentChannel(payment) === 'alipay' && refundFen === Number(payment.amount_fen);
        if (full) await mysqlDb.markPaymentRefunded(outTradeNo);
        console.log(`[Payment] Alipay refund notice for ${outTradeNo}: ${n.refund_fee} (${full ? 'full, marked refunded' : 'partial or unmatched, not marked'})`);
        void alerter.alert('payment', `支付宝订单 ${outTradeNo} 已退款 ¥${n.refund_fee}${full ? '（全额，订单已标为已退款）' : '（部分或对不上，订单状态没有改）'}。已开通的服务不会自动收回，请人工处理。`, `refund:${outTradeNo}:${n.refund_fee}`);
        return reply('success');
      }
      if (!alipay.isPaidState(n.trade_status)) {
        console.log(`[Payment] ${outTradeNo} Alipay notify trade_status=${n.trade_status}, nothing granted`);
        return reply('success');
      }
      const outcome = await settlePayment(outTradeNo, typeof n.trade_no === 'string' ? n.trade_no : null, {
        channel: 'alipay', appid: n.app_id, mchid: n.seller_id, totalFen: alipay.yuanToFen(n.total_amount),
      });
      // 對不上的已經告警、留 pending 給人查，重送也不會對上；查無此單可能是資料庫切換中，讓它重送
      return reply(outcome === 'unknown' ? 'fail' : 'success');
    } catch (err: any) {
      console.error(`[Payment] Alipay settlement failed for ${outTradeNo}: ${err.message}`);
      void alerter.alert('payment', `支付宝订单 ${outTradeNo} 回调结算失败：${err.message}。支付宝会重送，对账补结或家长回到页面查单也会再试。`, `settle:${outTradeNo}`);
      return reply('fail');
    }
  },
);

/**
 * Query-order compensation.
 *
 * Callbacks are not guaranteed: a deploy, a network blip or a bad notify_url and
 * the parent has paid with nothing to show. This asks WeChat directly and is the
 * only other path allowed to grant an unlock — note it takes no state from the
 * client beyond an order number it must already own.
 */
wechatPayOnly.get('/api/payment/status', async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      res.status(401).json({ error: '请先登录。' });
      return;
    }
    const outTradeNo = typeof req.query.outTradeNo === 'string' ? req.query.outTradeNo : '';
    if (!outTradeNo || !isValidOutTradeNo(outTradeNo)) {
      res.status(400).json({ error: '订单号格式不正确。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: '支付服务暂未开放。' });
      return;
    }

    const user = await findSessionUser(userId);
    const payment = await mysqlDb.findPaymentByOutTradeNo(outTradeNo);
    // Only the owner may ask. Otherwise the endpoint becomes an oracle for
    // anyone guessing order numbers.
    if (!user || !payment || payment.user_id !== user.id) {
      res.status(404).json({ error: '订单不存在。' });
      return;
    }

    if (payment.status === 'success') {
      res.json({ outTradeNo, status: 'success', scope: payment.scope ?? 't3', dimensionId: payment.dimension_id });
      return;
    }
    const channel = paymentChannel(payment);
    if (channel === 'alipay' ? !alipayConfig : !wechatPayStatus.config) {
      res.json({ outTradeNo, status: payment.status, wechatReady: false });
      return;
    }

    const remote = await queryRemoteOrder(outTradeNo, channel);
    if (remote.tradeState === 'SUCCESS') {
      const settled = await settleRemote(outTradeNo, remote, channel);
      if (settled === 'mismatch') {
        // 付了，但不是對得上的那一張：不說成功（前端會叫家長聯絡客服），也不發權益
        res.json({ outTradeNo, status: payment.status, tradeState: remote.tradeState, review: true });
        return;
      }
      res.json({ outTradeNo, status: 'success', scope: payment.scope ?? 't3', dimensionId: payment.dimension_id });
      return;
    }
    res.json({ outTradeNo, status: payment.status, tradeState: remote.tradeState });
  } catch (err: any) {
    console.error('[Payment] Status query failed:', err.message);
    res.status(500).json({ error: '查询订单状态失败。' });
  }
});

/**
 * 家長端的專家名單 —— **只回他所屬公司的專家**。
 *
 * 回應刻意用一個明確的 `reason` 說明「為什麼是空的」，而不是回一個空陣列讓
 * 前端自己猜。三種空法在畫面上要長得不一樣：
 *   - `unassigned`：這位家長沒有歸屬，任何一家公司的專家都不該出現在他眼前
 *   - `none_configured`：他的公司還沒設定專家，這是公司的待辦，不是系統故障
 *   - `unavailable`：這個部署沒有資料庫（展示站），談不上專家名單
 */
app.get('/api/specialists', async (req, res) => {
  try {
    if (!mysqlDb.isConfigured()) {
      res.json({ specialists: [], reason: 'unavailable' });
      return;
    }
    const userId = currentUserId(req);
    if (!userId) {
      // 未登入就沒有歸屬可言。與「未歸屬」回同一種結果 —— 兩者都不該看到任何公司的專家。
      res.json({ specialists: [], reason: 'unassigned' });
      return;
    }
    const user = await withTimeout(findSessionUser(userId), 2000).catch(() => null);
    const companyId = user?.company_id ?? null;
    if (companyId === null) {
      res.json({ specialists: [], reason: 'unassigned' });
      return;
    }
    const specialists = await withTimeout(mysqlDb.listActiveSpecialists(Number(companyId)), 2000);
    res.json({
      specialists,
      reason: specialists.length ? 'ok' : 'none_configured',
    });
  } catch (err: any) {
    console.error('[Specialists] Lookup failed:', err.message);
    res.status(500).json({ error: '读取专家名单失败。' });
  }
});

/**
 * 這家合作公司的 LOGO —— 家長端頁首與登入卡那顆方塊要畫什麼（專案 B 專屬）。
 *
 * **公開，不需要登入。** 那顆方塊在登入畫面上就要出現，而那時候還沒有帳號可查。
 * 唯一的線索是進站連結上的 `?c=<識別碼>`（前端記在 localStorage，見
 * `src/utils/attribution.ts`），由呼叫端當查詢參數帶過來。
 *
 * 【只回 LOGO，不回公司名稱】
 * 識別碼印在傳單上、貼在轉發的訊息裡，任何人都拿得到，所以這條路徑的輸出
 * 等於對外公開。家長端**不顯示合作公司名稱**是既有的產品決定（見
 * `deploy/schema.sql` 的 `companies.name` 註解），這裡多回一個欄位就等於
 * 悄悄推翻它。資料層那一句也只 SELECT `logo_url` 一欄。
 *
 * 【永遠回 200，用 `reason` 說明】
 * 呼叫端在任何情況下都畫得出東西（取不到就用建置內建的字標），所以「查不到」
 * 不是錯誤。但也不能只回一個空值讓前端自己猜 —— 同 `/api/specialists`，
 * 回應永遠帶一個明確的 `reason`，「為什麼沒顯示」才有得查：
 *
 *   ok              這家公司設了 LOGO
 *   no_slug         請求沒帶識別碼（家長從乾淨連結或書籤進來）
 *   bad_slug        識別碼格式不對
 *   unavailable     這個部署沒有資料庫
 *   unknown         查無此識別碼，或那家公司已停用
 *   not_configured  公司在，但還沒設 LOGO
 */
companiesOnly.get('/api/company-brand', async (req, res) => {
  const done = (logoUrl: string | null, reason: string) => res.json({ logoUrl, reason });
  try {
    const raw = req.query.c;
    const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!slug) return done(null, 'no_slug');
    // 形狀不對的一律不查資料庫。這是一條公開路徑，每一次查詢都是別人可以
    // 免費叫我們做的工 —— 與 `/r/:token` 同一個處置。
    if (!isValidCompanySlug(slug)) return done(null, 'bad_slug');
    if (!mysqlDb.isConfigured()) return done(null, 'unavailable');

    const logoUrl = await withTimeout(mysqlDb.findCompanyLogoBySlug(slug), 2000);
    if (logoUrl === null) {
      // 查無此公司與「公司在但沒設 LOGO」在資料層長得一樣（都是 null）。
      // 對呼叫端來說結果相同（畫字標），所以不為了分辨它們再查一次。
      return done(null, 'unknown_or_not_configured');
    }
    return done(logoUrl, 'ok');
  } catch (err: any) {
    // 這一頁是裝飾，不該因為資料庫慢就讓家長看到錯誤。記在日誌，畫面退回字標。
    console.error('[CompanyBrand] Lookup failed:', err.message);
    return done(null, 'unavailable');
  }
});

/**
 * Expert consultation booking. Registered in both products — the booking flow
 * lives in the shared AnalysisReport, and it is project B's entire conversion
 * point (B has no paid tier; the consultation list IS the deliverable).
 *
 * Until now the frontend only flipped a local flag to "success", so a parent was
 * told an expert would call and nobody ever heard about it. This persists the
 * booking first, then notifies staff best-effort.
 */
app.post('/api/expert-booking', async (req, res) => {
  try {
    const {
      specialistId, specialistName, parentName, parentPhone,
      childAgeMonth, childGender, reportSummary, preferredSlot, deviceId, serviceType,
    } = req.body || {};

    const name = typeof parentName === 'string' ? parentName.trim() : '';
    const phone = typeof parentPhone === 'string' ? parentPhone.trim() : '';

    if (!specialistId || typeof specialistId !== 'string') {
      res.status(400).json({ error: '缺少指定专家。' });
      return;
    }
    /**
     * 四種服務中的哪一種（issue #21）。
     *
     * 沒帶就是既有的線上諮詢說明 —— 還沒更新的家長端建置不送這個欄位，
     * 拒絕它會讓專案 B 唯一的轉換點在部署當下停擺。
     *
     * 但**認不得就 400，不猜**。悄悄落回預設值的話，一筆該是線下訓練的預約
     * 會存成線上諮詢，客服照著線上的流程回電，家長在機構門口等，
     * 而從頭到尾沒有任何一個畫面看得出這個落差。
     */
    const service = readServiceType(serviceType);
    if (service === null) {
      res.status(400).json({ error: '无法辨识的服务类型。' });
      return;
    }
    if (!name || name.length > 64) {
      res.status(400).json({ error: '请填写家长姓名。' });
      return;
    }
    // Mainland mobile number. Staff call this back, so a malformed one is a
    // dead booking — reject at the door rather than storing garbage.
    if (!PHONE_PATTERN.test(phone)) {
      res.status(400).json({ error: '请填写正确的 11 位手机号码。' });
      return;
    }

    const ageMonth = Number.isFinite(Number(childAgeMonth)) ? Number(childAgeMonth) : null;
    const summary = typeof reportSummary === 'string' ? reportSummary.slice(0, 2000) : null;
    const slot = typeof preferredSlot === 'string' ? preferredSlot.slice(0, 64) : null;

    // Resolve the signed-in user when a token is present. Project B is
    // anonymous, so absence of a token is normal, not an error.
    let userId: number | null = null;
    const sessionUserId = currentUserId(req);
    if (sessionUserId) {
      const user = await findSessionUser(sessionUserId).catch(() => null);
      if (user) userId = user.id;
    }

    // 通知要送到**這位家長所屬公司**的企業微信，不是那個全域的單一位置。
    // 未歸屬（或查不到）時 company 為 null，notify 會退回全域設定並在日誌說明。
    const company =
      userId !== null && mysqlDb.isConfigured()
        ? await mysqlDb.findCompanyByUserId(userId).catch(() => null)
        : null;

    let bookingId: number | null = null;
    let persisted = false;
    if (mysqlDb.isConfigured()) {
      bookingId = await mysqlDb.createExpertBooking({
        userId,
        deviceId: typeof deviceId === 'string' ? deviceId : null,
        specialistId,
        parentName: name,
        parentPhone: phone,
        childAgeMonth: ageMonth,
        childGender: typeof childGender === 'string' ? childGender : null,
        reportSummary: summary,
        preferredSlot: slot,
        serviceType: service,
      });
      persisted = true;
    } else {
      offlineBookings.push({
        id: offlineBookings.length + 1, userId, specialistId, parentName: name,
        parentPhone: phone, childAgeMonth: ageMonth, childGender, reportSummary: summary,
        preferredSlot: slot, serviceType: service, createdAt: new Date().toISOString(),
      });
      bookingId = offlineBookings.length;
      console.warn('[Booking] MySQL not configured — booking held in memory only and will be lost on restart.');
    }

    // Answer as soon as the booking is durable. Notification is advisory: staff
    // can always work the queue by created_at, and making the parent wait on a
    // webhook round-trip would be worse than notifying a second later.
    res.json({ ok: true, bookingId, persisted });

    notifyExpertBooking({
      bookingId,
      serviceType: service,
      specialistName: typeof specialistName === 'string' ? specialistName : specialistId,
      parentName: name,
      parentPhone: phone,
      childAgeMonth: ageMonth,
      childGender: typeof childGender === 'string' ? childGender : null,
      preferredSlot: slot,
      reportSummary: summary,
      companyName: company?.name ?? null,
      companyWebhookUrl: company?.wecomWebhookUrl ?? null,
    })
      .then(results => {
        if (persisted && bookingId && results.some(r => r.ok)) {
          return mysqlDb.markBookingNotified(bookingId);
        }
      })
      .catch(err => console.error('[Booking] Notification pipeline failed:', err.message));
  } catch (err: any) {
    console.error('[Booking] Failed to record booking:', err.message);
    res.status(500).json({ error: '预约提交失败，请稍后重试或直接联系微信客服。' });
  }
});

// ── 電子郵件註冊與登入已於 #27 移除 ──
//
// 手機號驗證碼是家長端唯一的入口（`/api/auth/sms/*`，見下方）。既有電子郵件
// 家長的資料列留在資料庫裡一列都沒動，但**不提供認領路徑** —— 那個代價在
// grilling 階段已明確提出並由產品端選定，見
// `docs/adr/0002-parent-identity-is-company-plus-phone.md`。
//
// 一併消失的還有：展示用的明文種子帳號、記憶體模式的帳號表，以及那條在資料庫
// 寫入失敗時吞掉例外、退回記憶體、仍回報成功並發 token 的路 —— 家長看到註冊
// 成功、帳號卻在下次重啟時消失，那不是降級，是靜默的資料遺失。

/**
 * 這次登入落在哪一個歸屬範圍。
 *
 * 「查不到公司」與「查不動」是**兩個不同的答案**，所以回的是一個可辨別的
 * union，而不是一個 `number | null`：
 *
 *   - 查不到（沒帶識別碼、識別碼無效）→ 未歸屬，是一個確定且正常的答案。
 *   - 查不動（逾時、資料庫掛了）→ **沒有安全的預設值**。退成未歸屬會讓一位
 *     歸屬甲公司的家長在那一刻查不到自己的帳號，於是在未歸屬範圍內被建出
 *     第二個，孩子的檔案與分數留在他再也走不回去的那一個帳號裡。
 *
 * 因此查詢失敗時明確失敗，讓家長重試一次。
 */
type CompanyScope = { ok: true; companyId: number | null } | { ok: false; detail: string };

async function resolveCompanyScope(raw: unknown): Promise<CompanyScope> {
  if (typeof raw !== 'string') return { ok: true, companyId: null };
  const slug = raw.trim().toLowerCase();
  if (!slug || slug.length > 64) return { ok: true, companyId: null };
  try {
    const company = await withTimeout(mysqlDb.findCompanyBySlug(slug), 2000);
    if (!company) {
      // 查無此公司是一個**確定**的答案：這位家長落在未歸屬，不猜一家填上去。
      console.warn(`[Company] 进站识别码查无对应公司，该家长归属留空: ${slug}`);
      return { ok: true, companyId: null };
    }
    return { ok: true, companyId: company.id };
  } catch (err: any) {
    // 只报告「查不动」这件事，不在这里替呼叫端决定怎么处置 ——
    // 那个决定写在 `/api/auth/sms/verify` 里，而且只有一种：拒绝这次登入。
    console.warn('[Company] 归属查询失败:', err.message);
    return { ok: false, detail: err.message };
  }
}

/**
 * 索取一則登入驗證碼。
 *
 * 順序是**先寫入、再送出**，而不是反過來。寫不進去時家長還沒收到任何東西，
 * 重試一次就好；反過來的話，一則已經送達的驗證碼會因為那一列沒進資料庫而
 * 永遠驗不了，而家長手上拿著它。
 *
 * 這條路徑**沒有記憶體模式**。已經下線的電子郵件註冊那條路會吞掉資料庫例外、
 * 退回記憶體、仍回報成功並發 token —— 家長看到成功，帳號卻在下次重啟時消失。
 * 那不是降級，是靜默的資料遺失，這條路不沿用。
 */
async function handleSmsRequest(req: express.Request, res: express.Response): Promise<void> {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  if (!PHONE_PATTERN.test(phone)) {
    res.status(400).json({ error: '请填写正确的 11 位手机号码。' });
    return;
  }
  if (!mysqlDb.isConfigured()) {
    res.status(503).json({ error: '短信登录暂未开放，请稍后再试。' });
    return;
  }

  const requestIp = normalizeRequestIp(req.ip);
  let codeId: number | null = null;

  // 固定驗證碼：展示環境（任何號碼）或審核專用帳號（只有那一支號碼）。都不送簡訊，其餘照正式那一條。
  const fixedCode = DEMO_LOGIN_CODE ?? (isReviewPhone(REVIEW_LOGIN, phone) ? REVIEW_LOGIN!.code : null);
  if (fixedCode) {
    try {
      await withTimeout(mysqlDb.createSmsCode({
        phone,
        codeHash: await hashSecret(fixedCode),
        ttlSec: SMS_CODE_TTL_SEC,
        requestIp,
      }), 2000);
      res.json({ success: true, expiresInSec: SMS_CODE_TTL_SEC, cooldownSec: 0 });
    } catch (err: any) {
      console.error('[SMS Request Error] (demo):', err.message);
      res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
    }
    return;
  }

  try {
    // ── 防刷（一）：冷卻期 ──
    //
    // 「上一次是多久以前」由**資料庫**算好放在 `age_sec` 裡送回來。這裡不碰
    // `created_at`：那一欄是資料庫寫的，拿它去減 `Date.now()` 需要資料庫與
    // Node 行程的時區剛好一樣，而沒有人保證過那件事（見 `findLatestSmsCode`）。
    const latest = await withTimeout(mysqlDb.findLatestSmsCode(phone), 2000);
    // `== null` 這一句是必要的，不能只靠底下的 `Number.isFinite`：
    // `Number(null)` 是 **0**，而 0 是有限的。少了它，一個 NULL 的 age_sec
    // 會被讀成「才剛過 0 秒」而不是「算不出來」，於是每一次索取都回 429 ——
    // 那正是這段程式當初要消滅的那個全體登入關閉。
    const elapsedSec = latest?.age_sec == null ? NaN : Number(latest.age_sec);
    if (latest && Number.isFinite(elapsedSec) && elapsedSec < SMS_CODE_COOLDOWN_SEC) {
      const wait = Math.max(1, Math.ceil(SMS_CODE_COOLDOWN_SEC - elapsedSec));
      res.status(429).json({ error: `请求过于频繁，请 ${wait} 秒后再试。`, retryAfterSec: wait });
      return;
    }
    if (latest && !Number.isFinite(elapsedSec)) {
      // 算不出來就不擋 —— 下面兩道當日上限仍然是硬邊界，而擋下去的代價是
      // 家長完全登不進來（登入只剩這一條路）。
      console.warn('[SMS] 冷却期无法计算（age_sec 缺失），本次不套用冷却。');
    }

    // ── 防刷（二）(三)：兩道當日上限 ──
    //
    // 按號碼算的那一道擋不住換號碼：一台機器把號碼表跑過去，每一支都在自己的
    // 額度之內，而帳單是整份的，收到簡訊的人也都是真的。按來源算的是另一半。
    //
    // 兩支查詢彼此不相干，所以一起發 —— 序列跑只是把登入路徑上的等待加倍
    // （每一支各有兩秒的預算）。代價是號碼已經超標的那一次會多問一句位址，
    // 那是罕見的那條路，換常見的那條快一倍划得來。
    const [phoneCount, ipCount] = await Promise.all([
      withTimeout(mysqlDb.countRecentSmsCodesByPhone(phone, 24), 2000),
      requestIp
        ? withTimeout(mysqlDb.countRecentSmsCodesByIp(requestIp, 24), 2000)
        : Promise.resolve(0),
    ]);

    if (phoneCount >= SMS_CODE_DAILY_MAX_PER_PHONE) {
      res.status(429).json({ error: '本手机号今日验证码索取次数已达上限，请明天再试或联系客服。' });
      return;
    }
    if (requestIp && ipCount >= SMS_CODE_DAILY_MAX_PER_IP) {
      // 與上面那句**刻意不同字**。這一道擋下的家長自己一次都沒索取過 ——
      // 他只是跟別人共用一條網路。兩種原因回同一句話的話，家長會照著去等
      // 一個永遠不會到的明天，而客服從他的轉述裡分不出是哪一種。
      console.warn(`[SMS] 来源 ${requestIp} 今日索取次数已达上限，暂停发送。`);
      res.status(429).json({
        error: '当前网络今日验证码发送量已达上限。若您与他人共用同一网络（如机构 WiFi），请稍后再试或联系客服。',
      });
      return;
    }

    const code = generateSmsCode();
    codeId = await withTimeout(mysqlDb.createSmsCode({
      phone,
      // 只存雜湊。這一列若是明碼，任何一份備份都等同一把能登入的鑰匙。
      codeHash: await hashSecret(code),
      // 到期時刻由資料庫算（見 `createSmsCode`）——`created_at`、`expires_at`、
      // `consumed_at` 因此同屬一個時鐘，沒有「哪一欄歸誰管」要記。
      ttlSec: SMS_CODE_TTL_SEC,
      requestIp,
    }), 2000);

    // 雙語：英文畫面帶 `lang: 'en'`，送英文範本（`ALI_SMS_TEMPLATE_CODE_EN`，沒設退回中文）；開關關著一律中文。
    const smsLang = T1_BILINGUAL && req.body?.lang === 'en' ? 'en' : 'zh';
    const delivery = await sendVerificationCode(phone, code, smsLang);
    if (!delivery.ok) {
      // 沒送出去的那一列必須收回去，否則冷卻期會把家長擋在門外一分鐘，
      // 而他手上並沒有任何一組可以輸入的驗證碼。
      try {
        await withTimeout(mysqlDb.deleteSmsCode(codeId), 2000);
      } catch (cleanupErr: any) {
        console.error('[SMS] 未送出的验证码回收失败，该笔将留到过期:', cleanupErr.message);
      }
      res.status(503).json({
        error: delivery.reason === 'not_configured'
          ? '短信通道尚未开放，暂时无法发送验证码。'
          : '验证码发送失败，请稍后再试。',
      });
      return;
    }

    // 回應裡**沒有驗證碼**。帶上去的話，這支 API 就是「誰打得到誰就能登入」。
    res.json({
      success: true,
      expiresInSec: SMS_CODE_TTL_SEC,
      cooldownSec: SMS_CODE_COOLDOWN_SEC,
    });
  } catch (err: any) {
    console.error('[SMS Request Error]:', err.message);
    res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
  }
}
// 綁手機號（`/api/account/phone/request`，ADR-0023）送的也是這一條。
app.post('/api/auth/sms/request', handleSmsRequest);

/**
 * 建一個手機號帳號；只在專案 A、撞唯一鍵時重查並回既有的那一個（`created: false`）：
 * - 兩個請求同時建，後到的撞上（`uk_company_phone` 或 `uk_a_active_phone`）——先寫進去的那一個就是帳號
 * - #116 的手機號唯一鍵（`uk_a_active_phone`）加上之後、身分開關卻關著：照（歸屬，手機號）找不到、建又撞號。
 *   那個鍵在 A 的意思就是一支手機一個啟用中的帳號，所以以手機號找那一個（review；以前回 500）
 * B 照舊丟出（ADR-0002 的身分在 B 一個字都不變）。
 */
async function createPhoneUserOrExisting(phone: string, companyId: number | null): Promise<any> {
  try {
    const id = await withTimeout(mysqlDb.createPhoneUser(phone, companyId), 2000);
    return { id, phone, company_id: companyId, created: true };
  } catch (err: any) {
    if (APP_MODE !== 'full' || err?.code !== 'ER_DUP_ENTRY') throw err;
    const existing =
      (await withTimeout(findLoginAccount(companyId, phone), 2000)) ??
      pickPhoneAccount(await withTimeout(mysqlDb.listUsersByPhone(phone), 2000));
    if (!existing) throw err;
    return { ...existing, created: false };
  }
}

/**
 * 這支手機號在這次登入該進哪一個帳號（找不到回 null，由呼叫端建）。
 * 身分開關開著（只在 A）：只看手機號，不看歸屬；有好幾個時照 `pickPhoneAccount` 固定挑一個。
 * 關著：（歸屬，手機號）這一組（ADR-0002）。
 */
async function findLoginAccount(companyId: number | null, phone: string): Promise<any | null> {
  if (A_PHONE_IDENTITY) return pickPhoneAccount(await mysqlDb.listUsersByPhone(phone));
  return mysqlDb.findUserByPhone(companyId, phone);
}

/**
 * 服務關係的來源 → 規則用的 `RelationSource`（#118／#120，ADR-0020；`SERVICE_RELATIONS` 開著才呼叫）。
 * - 連結：單位要啟用（`findCompanyBySlug` 只回啟用的）；推薦人照代號在那個單位裡找，找不到、不屬於、停用＝只帶單位
 *   （個人治療師單位的單位連結指向那位推薦人）
 * - 兌換碼：只認**這位家長自己用掉的**那一組；推薦人停用或沒有單位＝沒有來源；單位層的碼（#124）＝那個單位
 * - 優惠券（2026-11-25 起綁推薦人）：同兌換碼的推薦人那一半；之前沒綁推薦人的批次（含測試優惠碼）＝沒有來源
 */
async function relationSourceOf(userId: number, source: SwitchSource): Promise<RelationSource | null> {
  if (source.kind === 'coupon') {
    const owner = await withTimeout(mysqlDb.findUsedCouponOwner(userId, source.couponId), 2000);
    if (!owner || owner.referrerId === null) return null;
    const referrer = await withTimeout(mysqlDb.findReferrerById(owner.referrerId), 2000);
    if (!referrer || !referrer.active || referrer.companyId === null) return null;
    return { kind: 'code', companyId: referrer.companyId, referrerId: referrer.id };
  }
  if (source.kind === 'code') {
    const owner = await withTimeout(mysqlDb.findUsedCodeOwner(userId, source.codeId), 2000);
    if (!owner) return null;
    if (owner.referrerId !== null) {
      const referrer = await withTimeout(mysqlDb.findReferrerById(owner.referrerId), 2000);
      if (!referrer || !referrer.active || referrer.companyId === null) return null;
      return { kind: 'code', companyId: referrer.companyId, referrerId: referrer.id };
    }
    // 單位層的碼（#124）：掛到那個單位、推薦人空（規則同單位連結）；個人治療師單位掛到那位推薦人。單位停用＝沒有來源。
    if (owner.companyId === null || !owner.companyActive) return null;
    const unitReferrer = await withTimeout(mysqlDb.findLinkReferrer(owner.companyId, null), 2000);
    return unitReferrer?.active
      ? { kind: 'code', companyId: owner.companyId, referrerId: unitReferrer.id }
      : { kind: 'company_link', companyId: owner.companyId };
  }
  const company = await withTimeout(mysqlDb.findCompanyBySlug(source.companySlug), 2000);
  if (!company) return null;
  const referrer =
    (source.referrerCode !== null ? await withTimeout(mysqlDb.findLinkReferrer(company.id, source.referrerCode), 2000) : null) ??
    (await withTimeout(mysqlDb.findLinkReferrer(company.id, null), 2000));
  return resolveLinkSource({ id: company.id, active: company.active }, referrer);
}

/**
 * 家長自己帶來的來源（連結、兌換碼）照 `decideAttach`：還沒有服務關係就掛上（紀錄原因＝連結／兌換碼）；
 * 已經有了而來源不同，回提示資料（#120，家長選「換」才打 `/api/service-relation/switch`）；其他不動。
 */
async function applyServiceSource(
  userId: number,
  source: SwitchSource,
  { ask = true }: { ask?: boolean } = {}
): Promise<{ attached: boolean; prompt: ServiceSwitchPrompt | null }> {
  const relationSource = await relationSourceOf(userId, source);
  const current = await withTimeout(mysqlDb.getServiceRelationByUserId(userId), 2000);
  const decision = decideAttach(current, relationSource);
  if (decision.kind === 'attach') {
    return { attached: await withTimeout(mysqlDb.attachServiceRelation(userId, decision.to, source.kind), 2000), prompt: null };
  }
  if (decision.kind === 'ask' && ask) {
    const [from, to] = await Promise.all([
      withTimeout(mysqlDb.serviceRelationNames(decision.current), 2000),
      withTimeout(mysqlDb.serviceRelationNames(decision.to), 2000),
    ]);
    return { attached: false, prompt: { currentName: displayNameOf(from), toName: displayNameOf(to), source } };
  }
  return { attached: false, prompt: null };
}

/**
 * 驗證碼核對成功、帳號已確定之後的那一半（簡訊與邮箱登入共用，ADR-0023）：服務關係（#118／#120）、讀既有資料、
 * 發通行證並回應。`identity` 放在 `success` 之後（簡訊是 `{phone}`，回應形狀與抽出來之前一字不差）。
 */
async function respondLoggedIn(
  req: express.Request,
  res: express.Response,
  user: any,
  identity: Record<string, unknown>,
): Promise<void> {
  // 服務關係（#118／#120）：這次進站的連結（`visitLink`），沒有就用記下的那一組（`companySlug`＋`referrerCode`）。
  // 還沒有服務關係就掛上；已經有了而來源不同，回應多帶 `serviceSwitch`（換人提示）。出錯不擋登入（帳號已經確定），記一行。
  let serviceSwitch: ServiceSwitchPrompt | null = null;
  // 記下的那一組是**第一次**進站的連結：只用來掛上還沒有服務關係的家長，不拿來問——否則改派過的家長每次登入
  // 都會被問要不要換回第一位（review）。要問只看這次進站的連結。
  const visitLink = SERVICE_RELATIONS ? readLinkSource(req.body?.visitLink) : null;
  const storedLink = SERVICE_RELATIONS && !visitLink
    ? readLinkSource({ companySlug: req.body?.companySlug, referrerCode: req.body?.referrerCode })
    : null;
  const entryLink = visitLink ?? storedLink;
  if (entryLink) {
    serviceSwitch = await applyServiceSource(Number(user.id), entryLink, { ask: visitLink !== null })
      .then(r => r.prompt)
      .catch((err: any) => {
        console.warn('[ServiceRelation] entry link failed:', err.message);
        return null;
      });
  }

  const sessionUserId: UserId = String(user.id);
  let child = null;
  let completedScores: any[] = [];
  let orders: any[] = [];
  let reportHistory: any[] = [];
  try {
    const dataRow = await withTimeout(mysqlDb.getUserDataByUserId(Number(user.id)), 2000);
    if (dataRow) {
      const parsed = mysqlDb.parseUserDataRow(dataRow);
      child = parsed.child;
      completedScores = parsed.completedScores;
      orders = parsed.orders;
      reportHistory = parsed.reportHistory;
    }
  } catch (dbErr: any) {
    // 讀不到既有資料不該擋住登入 —— 帳號本身已經確定了，同步會再試一次。
    console.warn('[MySQL] Load user data failed:', dbErr.message);
  }

  res.json({
    success: true,
    ...identity,
    token: signToken(sessionUserId),
    child, completedScores, orders, reportHistory,
    // 不用問的時候不帶這一欄：回應形狀與以前一樣。
    ...(serviceSwitch ? { serviceSwitch } : {}),
  });
}

/**
 * 核對驗證碼。成功即登入 —— **第一次成功時建立帳號**，歸屬在那一刻寫入。
 *
 * 帳號是以（歸屬，手機號）這一組去找的，不是手機號本身：同一支手機號在兩家
 * 合作公司是兩位家長（`docs/adr/0002-parent-identity-is-company-plus-phone.md`）。
 * 身分開關 `A_PHONE_IDENTITY` 開著（只在 A，ADR-0020）時只看手機號，見 `findLoginAccount`。
 */
app.post('/api/auth/sms/verify', async (req, res) => {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!PHONE_PATTERN.test(phone) || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: '请填写手机号与 6 位验证码。' });
    return;
  }
  if (!mysqlDb.isConfigured()) {
    res.status(503).json({ error: '短信登录暂未开放，请稍后再试。' });
    return;
  }

  try {
    const row = await withTimeout(mysqlDb.findLatestSmsCode(phone), 2000);
    // 過期與否由**資料庫**判斷（`is_expired`），與 `age_sec` 同一個理由。
    // 判斷不出來時當作已過期 —— **這個方向失敗是安全的**（家長重新索取一次
    // 就好），反過來會讓一組早就該作廢的驗證碼繼續通得過。
    const expired = Number(row?.is_expired ?? 1) !== 0;
    // 不存在、已用過、已過期，對外是同一句話：多說一個字都是在告訴猜的人
    // 他猜對了哪一半。
    const stale = !row || row.consumed_at || expired;
    if (stale) {
      res.status(401).json({ error: '验证码错误或已失效，请重新获取。' });
      return;
    }
    if (Number(row.attempts) >= SMS_CODE_MAX_ATTEMPTS) {
      res.status(401).json({ error: '错误次数过多，请重新获取验证码。' });
      return;
    }

    // 直接比對雜湊，沒有任何一條「儲存值不像雜湊就當明文比」的旁路 ——
    // `sms_codes` 裡若因故存進明碼，那條旁路會讓明碼直接通過，
    // 而唯一的症狀是「登入正常」。（那正是 #27 一併移除的舊 verifyPassword。）
    // 先佔一次嘗試再比對（審查 #4）：同時送來的那幾個，只有前幾個佔得到
    if (!(await withTimeout(mysqlDb.claimSmsCodeAttempt(row.id, SMS_CODE_MAX_ATTEMPTS), 2000))) {
      res.status(401).json({ error: '错误次数过多，请重新获取验证码。' });
      return;
    }
    if (!(await bcrypt.compare(code, row.code_hash))) {
      const left = SMS_CODE_MAX_ATTEMPTS - (Number(row.attempts) + 1);
      res.status(401).json({
        error: left > 0 ? `验证码错误，还可以再试 ${left} 次。` : '错误次数过多，请重新获取验证码。',
      });
      return;
    }

    // 歸屬先問清楚，**再**作廢驗證碼。
    //
    // 順序反過來的代價全落在家長身上：資料庫慢個兩秒，這一句就查不動，
    // 而他手上那組正確的驗證碼已經被作廢了 —— 他按「重新获取」會撞上冷卻期，
    // 於是被擋在門外一分鐘，手裡拿著一組再也驗不過的號碼。
    // 這一句查的是公司名冊，跟驗證碼有沒有被用過完全無關，先問不會少任何保護。
    // A 沒開合作公司（`A_COMPANIES` 關著）時進站代號一律忽略 —— 家長全部未歸屬，與現在一樣。
    const scope = await resolveCompanyScope(COMPANIES_ENABLED ? req.body?.companySlug : undefined);
    if (!scope.ok) {
      console.error('[SMS Verify] 归属查询失败，无法判断这次登入属于哪一个范围，拒绝继续。');
      res.status(503).json({ error: '登录暂时不可用，请稍后再试。' });
      return;
    }

    // 讀完再作廢。`findUserByPhone` 跟上面那句歸屬查詢是同一件事的兩半 ——
    // 都是**沒有副作用的讀**，都有兩秒的預算會逾時，而排在作廢之後的那一次
    // 逾時會把家長手上那組正確的驗證碼一起帶走：他按「重新获取」撞上冷卻期，
    // 被擋在門外一分鐘，手裡拿著一組再也驗不過的號碼。讀先做完不少任何保護。
    const existing = await withTimeout(findLoginAccount(scope.companyId, phone), 2000);

    // 先作廢再建帳號。反過來的話，同一組驗證碼在兩個同時進來的請求裡都會通過。
    if (!await withTimeout(mysqlDb.consumeSmsCode(row.id), 2000)) {
      res.status(401).json({ error: '验证码错误或已失效，请重新获取。' });
      return;
    }

    let user = existing;
    if (!user) {
      // 歸屬只在這一行寫得進去，此後不再改變 —— 已有帳號的家長走的是上面那條路。
      user = await createPhoneUserOrExisting(phone, scope.companyId);
      if (user.created) console.log(`[MySQL] Registered phone account (company: ${scope.companyId ?? '未归属'})`);
    }

    await respondLoggedIn(req, res, user, { phone });
  } catch (err: any) {
    // 建帳號寫不進去就是失敗。**不得**退回記憶體再發一張通行證 ——
    // 家長會看到登入成功，而那個帳號在下一次重啟時就不存在了。
    console.error('[SMS Verify Error]:', err.message);
    res.status(500).json({ error: '登录失败，请稍后再试。' });
  }
});

// ══════════════════════════════════════════════════════════════
// 邮箱验证码登入与帐号绑定（ADR-0023，開關 `EMAIL_LOGIN`）
// ══════════════════════════════════════════════════════════════
//
// 與簡訊登入同一套防護：先寫入再寄出、只存雜湊、冷卻期、每個邮箱／每個來源的當日上限（與簡訊分開算）、
// 先佔嘗試再比對、先作廢再建帳號、到期由資料庫判斷、不存在／已用／過期同一句話、沒有記憶體模式。
// 帳號上的邮箱是 `users.login_email`（不是 #27 下線的 `users.email`）。綁定不合併帳號：已被別的帳號用了就 409。

/** 前端要知道邮箱登入開了沒（登入畫面的分頁、個人中心的綁定）。公開、只帶開關。ADHD 的白名單不放行＝前端當關著。 */
app.get('/api/auth/config', (_req, res) => {
  res.json({ emailLogin: EMAIL_LOGIN });
});

/** 信裡的產品名：專案 B 不寫交付方的品牌名（同 `BRAND_NAME` 的理由）。 */
// A 的家長端 2026-10-22 起叫「家庭评估与训练平台」（`VITE_UI_1022`，正式站開著），信件標題跟著頁面走（使用者 2026-12-18）。
const MAIL_PRODUCT_NAME = APP_MODE === 'full'
  ? { zh: '家庭评估与训练平台', en: 'Family Assessment & Training Platform' }
  : { zh: '儿少综合发展评估系统', en: 'Child Development Assessment System' };

/** 同一個邮箱一天最多索取幾次（登入與綁定合計）。 */
const EMAIL_CODE_DAILY_MAX_PER_EMAIL = 10;
/** 同一個來源一天最多索取幾次邮箱驗證碼。與 `SMS_IP_DAILY_MAX` 分開算；設成 0 即停止寄送。 */
const EMAIL_CODE_DAILY_MAX_PER_IP = readIntEnv('EMAIL_IP_DAILY_MAX', 50);

const EMAIL_UNAVAILABLE = '邮件验证码暂未开放，请稍后再试。';
const CODE_STALE = '验证码错误或已失效，请重新获取。';
const CODE_LOCKED = '错误次数过多，请重新获取验证码。';
const EMAIL_TAKEN = '该邮箱已被其他账户使用，无法绑定。';
const PHONE_TAKEN = '该手机号已被其他账户使用，无法绑定。';

/**
 * 核對一筆驗證碼（邮箱登入、兩種綁定共用；簡訊登入那一支照舊自己做，一字不動）。
 * 回 `null`＝通過（還沒作廢，呼叫端讀完該讀的再作廢）；否則是要回給家長的那一句（401）。
 */
async function checkCodeRow(row: any | null, code: string, claim: (id: number) => Promise<boolean>): Promise<string | null> {
  const expired = Number(row?.is_expired ?? 1) !== 0;
  if (!row || row.consumed_at || expired) return CODE_STALE;
  if (Number(row.attempts) >= SMS_CODE_MAX_ATTEMPTS) return CODE_LOCKED;
  if (!(await withTimeout(claim(row.id), 2000))) return CODE_LOCKED;
  if (!(await bcrypt.compare(code, row.code_hash))) {
    const left = SMS_CODE_MAX_ATTEMPTS - (Number(row.attempts) + 1);
    return left > 0 ? `验证码错误，还可以再试 ${left} 次。` : CODE_LOCKED;
  }
  return null;
}

/** 索取一封邮箱驗證碼（登入或綁定）。順序與理由同 `handleSmsRequest`。 */
async function issueEmailCode(req: express.Request, res: express.Response, email: string, purpose: 'login' | 'bind'): Promise<void> {
  const requestIp = normalizeRequestIp(req.ip);
  if (DEMO_LOGIN_CODE) {
    try {
      await withTimeout(mysqlDb.createEmailCode({
        email, codeHash: await hashSecret(DEMO_LOGIN_CODE), ttlSec: SMS_CODE_TTL_SEC, requestIp, purpose,
      }), 2000);
      res.json({ success: true, expiresInSec: SMS_CODE_TTL_SEC, cooldownSec: 0 });
    } catch (err: any) {
      console.error('[Email Request Error] (demo):', err.message);
      res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
    }
    return;
  }

  try {
    const latest = await withTimeout(mysqlDb.findLatestEmailCode(email, purpose), 2000);
    const elapsedSec = latest?.age_sec == null ? NaN : Number(latest.age_sec);
    if (latest && Number.isFinite(elapsedSec) && elapsedSec < SMS_CODE_COOLDOWN_SEC) {
      const wait = Math.max(1, Math.ceil(SMS_CODE_COOLDOWN_SEC - elapsedSec));
      res.status(429).json({ error: `请求过于频繁，请 ${wait} 秒后再试。`, retryAfterSec: wait });
      return;
    }

    const [emailCount, ipCount] = await Promise.all([
      withTimeout(mysqlDb.countRecentEmailCodesByEmail(email, 24), 2000),
      requestIp ? withTimeout(mysqlDb.countRecentEmailCodesByIp(requestIp, 24), 2000) : Promise.resolve(0),
    ]);
    if (emailCount >= EMAIL_CODE_DAILY_MAX_PER_EMAIL) {
      res.status(429).json({ error: '本邮箱今日验证码索取次数已达上限，请明天再试或联系客服。' });
      return;
    }
    if (requestIp && ipCount >= EMAIL_CODE_DAILY_MAX_PER_IP) {
      console.warn(`[Email] 来源 ${requestIp} 今日索取次数已达上限，暂停寄送。`);
      res.status(429).json({
        error: '当前网络今日验证码发送量已达上限。若您与他人共用同一网络（如机构 WiFi），请稍后再试或联系客服。',
      });
      return;
    }

    const code = generateSmsCode();
    const codeId = await withTimeout(mysqlDb.createEmailCode({
      email, codeHash: await hashSecret(code), ttlSec: SMS_CODE_TTL_SEC, requestIp, purpose,
    }), 2000);

    const lang = T1_BILINGUAL && req.body?.lang === 'en' ? 'en' : 'zh';
    const delivery = await sendVerificationMail(
      buildVerificationMail({
        to: email, code, ttlMin: Math.round(SMS_CODE_TTL_SEC / 60), lang, productName: MAIL_PRODUCT_NAME[lang], purpose,
      }),
      code,
    );
    if (!delivery.ok) {
      try {
        await withTimeout(mysqlDb.deleteEmailCode(codeId), 2000);
      } catch (cleanupErr: any) {
        console.error('[Email] 未寄出的验证码回收失败，该笔将留到过期:', cleanupErr.message);
      }
      res.status(503).json({ error: delivery.reason === 'not_configured' ? EMAIL_UNAVAILABLE : '验证码发送失败，请稍后再试。' });
      return;
    }
    res.json({ success: true, expiresInSec: SMS_CODE_TTL_SEC, cooldownSec: SMS_CODE_COOLDOWN_SEC });
  } catch (err: any) {
    console.error(`[Email Request Error] ${maskEmail(email)}:`, err.message);
    res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
  }
}

/** 這個邮箱在這次登入該進哪一個帳號（規則同 `findLoginAccount`：身分開關開著只看邮箱，關著看（歸屬，邮箱））。 */
async function findEmailLoginAccount(companyId: number | null, email: string): Promise<any | null> {
  if (A_PHONE_IDENTITY) return pickPhoneAccount(await mysqlDb.listUsersByLoginEmail(email));
  return mysqlDb.findUserByLoginEmail(companyId, email);
}

/** 建一個邮箱帳號；兩個請求同時建、後到的撞唯一鍵時重查回先寫進去的那一個。 */
async function createEmailUserOrExisting(email: string, companyId: number | null): Promise<any> {
  try {
    const id = await withTimeout(mysqlDb.createEmailUser(email, companyId), 2000);
    return { id, phone: null, login_email: email, company_id: companyId, created: true };
  } catch (err: any) {
    if (err?.code !== 'ER_DUP_ENTRY') throw err;
    const existing = await withTimeout(findEmailLoginAccount(companyId, email), 2000);
    if (!existing) throw err;
    return { ...existing, created: false };
  }
}

/** 綁定的登入檢查：帳號要還在。回 `null` 時已經回應了 401。 */
async function bindingSessionUser(req: express.Request, res: express.Response): Promise<any | null> {
  const userId = currentUserId(req);
  if (!userId) {
    res.status(401).json({ error: '未授权：请重新登录' });
    return null;
  }
  const user = await withTimeout(findSessionUser(userId), 2000);
  if (!user) {
    res.status(401).json({ error: '帐号已不存在，请重新登录' });
    return null;
  }
  return user;
}

/** 這個邮箱是不是已經屬於別的帳號（同一身分範圍：身分開關開著＝全部，關著＝同一歸屬）。 */
async function emailTakenByOther(user: any, email: string): Promise<boolean> {
  const others = A_PHONE_IDENTITY
    ? await withTimeout(mysqlDb.listUsersByLoginEmail(email), 2000)
    : [await withTimeout(mysqlDb.findUserByLoginEmail(user.company_id ?? null, email), 2000)].filter(Boolean);
  return others.some((u: any) => Number(u.id) !== Number(user.id));
}

/** 這支手機號是不是已經屬於別的帳號（同上）。 */
async function phoneTakenByOther(user: any, phone: string): Promise<boolean> {
  const others = A_PHONE_IDENTITY
    ? await withTimeout(mysqlDb.listUsersByPhone(phone), 2000)
    : [await withTimeout(mysqlDb.findUserByPhone(user.company_id ?? null, phone), 2000)].filter(Boolean);
  return others.some((u: any) => Number(u.id) !== Number(user.id));
}

const identityOf = (user: any) => ({
  phone: typeof user?.phone === 'string' && user.phone ? user.phone : null,
  email: typeof user?.login_email === 'string' && user.login_email ? user.login_email : null,
});

if (EMAIL_LOGIN) {
  app.post('/api/auth/email/request', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: '请填写正确的邮箱地址。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: EMAIL_UNAVAILABLE });
      return;
    }
    await issueEmailCode(req, res, email, 'login');
  });

  /** 核對邮箱驗證碼並登入；第一次成功即建帳號（歸屬在那一刻寫入），回應形狀同簡訊登入（`email`，綁了手機號另帶 `phone`）。 */
  app.post('/api/auth/email/verify', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!email || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: '请填写邮箱与 6 位验证码。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: EMAIL_UNAVAILABLE });
      return;
    }
    try {
      const row = await withTimeout(mysqlDb.findLatestEmailCode(email, 'login'), 2000);
      const failure = await checkCodeRow(row, code, id => mysqlDb.claimEmailCodeAttempt(id, SMS_CODE_MAX_ATTEMPTS));
      if (failure) {
        res.status(401).json({ error: failure });
        return;
      }
      // 歸屬與帳號先讀完、再作廢（理由同簡訊登入）。
      const scope = await resolveCompanyScope(COMPANIES_ENABLED ? req.body?.companySlug : undefined);
      if (!scope.ok) {
        res.status(503).json({ error: '登录暂时不可用，请稍后再试。' });
        return;
      }
      const existing = await withTimeout(findEmailLoginAccount(scope.companyId, email), 2000);
      if (!(await withTimeout(mysqlDb.consumeEmailCode(row.id), 2000))) {
        res.status(401).json({ error: CODE_STALE });
        return;
      }
      let user = existing;
      if (!user) {
        user = await createEmailUserOrExisting(email, scope.companyId);
        if (user.created) console.log(`[MySQL] Registered email account (company: ${scope.companyId ?? '未归属'})`);
      }
      const { phone } = identityOf(user);
      await respondLoggedIn(req, res, user, { email, ...(phone ? { phone } : {}) });
    } catch (err: any) {
      console.error(`[Email Verify Error] ${maskEmail(email)}:`, err.message);
      res.status(500).json({ error: '登录失败，请稍后再试。' });
    }
  });

  /** 這個帳號綁了哪些登入方式（個人中心的綁定那一格用）。 */
  app.get('/api/account/identity', async (req, res) => {
    try {
      const user = await bindingSessionUser(req, res);
      if (user) res.json(identityOf(user));
    } catch (err: any) {
      console.error('[Account Identity Error]:', err.message);
      res.status(500).json({ error: '读取失败，请稍后再试。' });
    }
  });

  /**
   * 綁定邮箱：寄驗證碼到那個邮箱（用途 bind，與登入的碼不通用）。這一步**不說**那個邮箱有沒有人用 ——
   * 證明收得到之後（verify）才說，免得登入的人拿這支去探別人的邮箱有沒有帳號。
   */
  app.post('/api/account/email/request', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: '请填写正确的邮箱地址。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: EMAIL_UNAVAILABLE });
      return;
    }
    try {
      const user = await bindingSessionUser(req, res);
      if (!user) return;
      if (identityOf(user).email) {
        res.status(409).json({ error: '此账户已绑定邮箱。', code: 'ALREADY_BOUND' });
        return;
      }
    } catch (err: any) {
      console.error('[Bind Email Request Error]:', err.message);
      res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
      return;
    }
    await issueEmailCode(req, res, email, 'bind');
  });

  app.post('/api/account/email/verify', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!email || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: '请填写邮箱与 6 位验证码。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: EMAIL_UNAVAILABLE });
      return;
    }
    try {
      const user = await bindingSessionUser(req, res);
      if (!user) return;
      if (identityOf(user).email) {
        res.status(409).json({ error: '此账户已绑定邮箱。', code: 'ALREADY_BOUND' });
        return;
      }
      const row = await withTimeout(mysqlDb.findLatestEmailCode(email, 'bind'), 2000);
      const failure = await checkCodeRow(row, code, id => mysqlDb.claimEmailCodeAttempt(id, SMS_CODE_MAX_ATTEMPTS));
      if (failure) {
        res.status(401).json({ error: failure });
        return;
      }
      if (await emailTakenByOther(user, email)) {
        res.status(409).json({ error: EMAIL_TAKEN, code: 'EMAIL_TAKEN' });
        return;
      }
      if (!(await withTimeout(mysqlDb.consumeEmailCode(row.id), 2000))) {
        res.status(401).json({ error: CODE_STALE });
        return;
      }
      let bound: boolean;
      try {
        bound = await withTimeout(mysqlDb.bindUserLoginEmail(Number(user.id), email), 2000);
      } catch (err: any) {
        if (err?.code !== 'ER_DUP_ENTRY') throw err;
        res.status(409).json({ error: EMAIL_TAKEN, code: 'EMAIL_TAKEN' });
        return;
      }
      if (!bound) {
        res.status(409).json({ error: '此账户已绑定邮箱。', code: 'ALREADY_BOUND' });
        return;
      }
      res.json({ success: true, ...identityOf({ ...user, login_email: email }) });
    } catch (err: any) {
      console.error(`[Bind Email Verify Error] ${maskEmail(email)}:`, err.message);
      res.status(500).json({ error: '绑定失败，请稍后再试。' });
    }
  });

  /** 綁定手機號：送的就是登入那一則簡訊（同一條 `handleSmsRequest`、同一張 `sms_codes`、同樣的冷卻與上限）。 */
  app.post('/api/account/phone/request', async (req, res) => {
    try {
      const user = await bindingSessionUser(req, res);
      if (!user) return;
      if (identityOf(user).phone) {
        res.status(409).json({ error: '此账户已绑定手机号。', code: 'ALREADY_BOUND' });
        return;
      }
    } catch (err: any) {
      console.error('[Bind Phone Request Error]:', err.message);
      res.status(500).json({ error: '验证码发送失败，请稍后再试。' });
      return;
    }
    await handleSmsRequest(req, res);
  });

  app.post('/api/account/phone/verify', async (req, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!PHONE_PATTERN.test(phone) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: '请填写手机号与 6 位验证码。' });
      return;
    }
    if (!mysqlDb.isConfigured()) {
      res.status(503).json({ error: '短信登录暂未开放，请稍后再试。' });
      return;
    }
    try {
      const user = await bindingSessionUser(req, res);
      if (!user) return;
      if (identityOf(user).phone) {
        res.status(409).json({ error: '此账户已绑定手机号。', code: 'ALREADY_BOUND' });
        return;
      }
      const row = await withTimeout(mysqlDb.findLatestSmsCode(phone), 2000);
      const failure = await checkCodeRow(row, code, id => mysqlDb.claimSmsCodeAttempt(id, SMS_CODE_MAX_ATTEMPTS));
      if (failure) {
        res.status(401).json({ error: failure });
        return;
      }
      if (await phoneTakenByOther(user, phone)) {
        res.status(409).json({ error: PHONE_TAKEN, code: 'PHONE_TAKEN' });
        return;
      }
      if (!(await withTimeout(mysqlDb.consumeSmsCode(row.id), 2000))) {
        res.status(401).json({ error: CODE_STALE });
        return;
      }
      let bound: boolean;
      try {
        bound = await withTimeout(mysqlDb.bindUserPhone(Number(user.id), phone), 2000);
      } catch (err: any) {
        if (err?.code !== 'ER_DUP_ENTRY') throw err;
        res.status(409).json({ error: PHONE_TAKEN, code: 'PHONE_TAKEN' });
        return;
      }
      if (!bound) {
        res.status(409).json({ error: '此账户已绑定手机号。', code: 'ALREADY_BOUND' });
        return;
      }
      res.json({ success: true, ...identityOf({ ...user, phone }) });
    } catch (err: any) {
      console.error('[Bind Phone Verify Error]:', err.message);
      res.status(500).json({ error: '绑定失败，请稍后再试。' });
    }
  });
}

/**
 * 這一位家長是誰，以及他有沒有資格問。
 *
 * 三種答案：登入了（`userId`）、沒登入（兩者皆空）、拿了一張不算數的通行證
 * （`unauthorized`）。第三種要與第二種分開：**帶著壞掉的通行證不能悄悄退回
 * 裝置紀錄** —— 那會讓一位其實已經登入的家長看到裝置上的舊檔案，而他不會知道
 * 自己看的不是自己的那一份。
 *
 * 身分只從通行證來。query 或 body 裡的 `email`、`userId` 一律不看 ——
 * 客戶端送上來的識別鍵不是身分，是一個請求。
 */
function resolveSyncIdentity(req: express.Request): { userId: UserId } | 'anonymous' | 'unauthorized' {
  if (!getBearerToken(req)) return 'anonymous';
  const userId = currentUserId(req);
  return userId ? { userId } : 'unauthorized';
}

/**
 * 這個工作階段的帳號還在嗎（ADR-0006）。
 *
 * 後台的刪除是硬刪：`users` 那一列不見了，但家長手機上那顆通行證還是有效的簽章。
 * 少了這一步，被刪掉的家長會看到一個空白的評估面板，存檔靜靜落進記憶體備份，
 * 而他以為自己的資料還在。回 401 之後前端會請他重新登入 —— 重新登入即新帳號，
 * 這正是「刪了就刪了」的意思。
 *
 * **資料庫出問題時不回 401。** 只有明確查到「沒有這個人」才算帳號不在；一次逾時
 * 就把所有人登出，代價比漏判一位已刪帳號大得多。
 */
async function sessionAccountMissing(userId: UserId | null): Promise<boolean> {
  if (!userId || !mysqlDb.isConfigured()) return false;
  const user = await withTimeout(findSessionUser(userId), 2000).catch(() => undefined);
  return user === null;
}

// ══════════════════════════════════════════════════════════════
// B→A 交接（ADR-0009、docs/specs/b-to-a-handoff.md）
// ══════════════════════════════════════════════════════════════
//
// 專案 B 的家長按「到森心康做深度评估」→ B 發一組交接碼 → 瀏覽器到 A → A 的伺服器向 B（同一台主機、
// 內部端點＋共用密鑰）兌換 → 找或建 A 帳號、帶入孩子與 T1 → 直接登入。端點本身在 `src/handoff/routes.ts`。
// 沒設 HANDOFF_SECRET＝功能關閉；設一半或設錯，程序起不來（`resolveHandoff*Config`）。

const HANDOFF_SOURCE_CONFIG = APP_MODE === 't1only' ? resolveHandoffSourceConfig(process.env) : null;
const HANDOFF_TARGET_CONFIG = APP_MODE === 'full' ? resolveHandoffTargetConfig(process.env) : null;

/** 交接只走資料庫（沒有記憶體模式）：家長的孩子檔案、成績、報告歷史與訂單。 */
async function readHandoffParentData(userId: number): Promise<HandoffParentData | null> {
  const row = await withTimeout(mysqlDb.getUserDataByUserId(userId), 2000);
  const parsed = row ? mysqlDb.parseUserDataRow(row) : null;
  if (!parsed) return null;
  return {
    child: parsed.child ?? null,
    completedScores: Array.isArray(parsed.completedScores) ? parsed.completedScores : [],
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    reportHistory: Array.isArray(parsed.reportHistory) ? parsed.reportHistory : [],
  };
}

multiCompanyOnly.use(createHandoffSourceRouter({
  config: HANDOFF_SOURCE_CONFIG,
  dbReady: () => mysqlDb.isConfigured(),
  requireParent: async (req, res) => {
    const userId = currentUserId(req);
    const dbUserId = toDbUserId(userId);
    if (dbUserId === null || await sessionAccountMissing(userId)) {
      res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
      return null;
    }
    return dbUserId;
  },
  loadParent: async userId => {
    const user = await withTimeout(mysqlDb.findUserById(userId), 2000);
    if (!user) return null;
    return { phone: typeof user.phone === 'string' ? user.phone : null, data: await readHandoffParentData(userId) };
  },
  loadCompany: async userId => {
    const company = await withTimeout(mysqlDb.findCompanyByUserId(userId), 2000);
    return company ? { id: Number(company.id), slug: company.slug, name: company.name } : null;
  },
  createCode: input => withTimeout(createHandoffCode(input), 2000),
  redeemCode: codeHash => withTimeout(redeemHandoffCode(codeHash), 2000),
}));

tier2Only.use(createHandoffTargetRouter({
  config: HANDOFF_TARGET_CONFIG,
  dbReady: () => mysqlDb.isConfigured(),
  fetchImpl: fetch,
  // 關著：A 的家長以未歸屬找（ADR-0002 的範圍＝未歸屬）。身分開關開著：只看手機號，已有帳號（不管歸屬）就轉進那一個。
  findUserIdByPhone: async phone => {
    const user = await withTimeout(findLoginAccount(null, phone), 2000);
    return user ? Number(user.id) : null;
  },
  createUser: async phone => Number((await createPhoneUserOrExisting(phone, null)).id),
  loadData: readHandoffParentData,
  saveData: (userId, data) =>
    withTimeout(mysqlDb.saveUserData(userId, null, data.child, data.completedScores, data.orders, data.reportHistory), 2000),
  recordImport: input => withTimeout(recordHandoffImport(input), 2000),
  signToken,
}));

// ── 跨站免重新登入（A → 成人篩查，docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）──
// 已登入的家長點首頁「心理情绪」→ A 發一次性碼 → 成人篩查的伺服器向 A 兌換手機號 → 登入（第一次先勾條款）。
// 端點在 `src/sso/routes.ts`。沒設 SSO_SECRET＝不掛（404）；設一半、太短起不來。專案 B 不讀這幾個變數。
const SSO_SOURCE_CONFIG = APP_MODE === 'full' ? resolveSsoSourceConfig(process.env) : null;
const SSO_TARGET_CONFIG = APP_MODE === 'adhd' ? resolveSsoTargetConfig(process.env) : null;
if (SSO_SOURCE_CONFIG || SSO_TARGET_CONFIG) {
  // 同登入類端點，自成一格。`/internal/sso/redeem` 不套：呼叫它的永遠是同一個 127.0.0.1，靠密鑰擋（同交接）。
  app.use('/api/sso', authWindow(readIntEnv('RATE_SSO_MAX', RATE_SMS_DEFAULT)));
}
if (SSO_SOURCE_CONFIG) {
  app.use(createSsoSourceRouter({
    config: SSO_SOURCE_CONFIG,
    dbReady: () => mysqlDb.isConfigured(),
    requireParent: async (req, res) => {
      const userId = currentUserId(req);
      const dbUserId = toDbUserId(userId);
      if (dbUserId === null || await sessionAccountMissing(userId)) {
        res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
        return null;
      }
      return dbUserId;
    },
    loadPhone: async userId => (await withTimeout(mysqlDb.findUserById(userId), 2000))?.phone ?? null,
    createCode: input => withTimeout(createSsoCode(input), 2000),
    redeemCode: (codeHash, target) => withTimeout(redeemSsoCode(codeHash, target), 2000),
  }));
}
if (SSO_TARGET_CONFIG) {
  app.use(createSsoTargetRouter({
    config: SSO_TARGET_CONFIG,
    dbReady: () => mysqlDb.isConfigured(),
    fetchImpl: fetch,
    targetOf: req => {
      const module = moduleForHost(req.hostname);
      return module === null ? null : module === 'psych' || module === 'psych_child' ? 'psy' : 'adhd';
    },
    // 一律未歸屬（`null`）：不看 `?c=`，也不找掛在合作公司底下的同一支手機。
    findUser: phone => withTimeout(findLoginAccount(null, phone), 2000),
    createUser: phone => createPhoneUserOrExisting(phone, null),
    respondLoggedIn,
    sessionSecret: SESSION_SECRET,
  }));
}

// Endpoint to load child assessment records
app.get('/api/db/load', async (req, res) => {
  try {
    const { deviceId } = req.query;
    const identity = resolveSyncIdentity(req);
    if (identity === 'unauthorized') {
      res.status(401).json({ error: '未授权：请重新登录' });
      return;
    }
    // 登入了就讀他自己的那一份；沒登入才讀裝置紀錄 —— 後者的鍵是客戶端產生的
    // 不可猜測 UUID，那是註冊之前的匿名使用方式，行為不變。
    const userId = identity === 'anonymous' ? null : identity.userId;
    if (!userId && (!deviceId || typeof deviceId !== 'string')) {
      res.status(400).json({ error: 'Missing deviceId parameter.' });
      return;
    }

    if (await sessionAccountMissing(userId)) {
      res.status(401).json({ error: '帐号已不存在，请重新登录' });
      return;
    }

    const dbUserId = toDbUserId(userId);
    if (mysqlDb.isConfigured() && (!userId || dbUserId !== null)) {
      try {
        const row = userId
          ? await withTimeout(mysqlDb.getUserDataByUserId(dbUserId as number), 2000)
          : await withTimeout(mysqlDb.getUserDataByDevice(deviceId as string), 2000);

        if (row) {
          const parsed = mysqlDb.parseUserDataRow(row);
          // `revision`：這一列的版本，前端存檔時帶回來（`src/utils/syncMerge.ts`）。
          res.json({ source: 'mysql', ...parsed, revision: revisionOf(row) });
        } else {
          res.json({ source: 'mysql', child: null, completedScores: [], orders: [], reportHistory: [] });
        }
        return;
      } catch (dbErr: any) {
        console.warn('[MySQL] Load failed, falling back to memory:', dbErr.message);
      }
    }

    // Memory fallback
    if (userId) {
      const localData = offlineUserData.get(userId);
      if (localData) {
        res.json({ source: 'memory', child: localData.child || null, completedScores: localData.completedScores || [], orders: localData.orders || [], reportHistory: localData.reportHistory || [] });
        return;
      }
    }
    res.json({ source: 'unconfigured' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load data.' });
  }
});

// Endpoint to save child assessment records
app.post('/api/db/save', async (req, res) => {
  try {
    const { deviceId, baseRevision, baseReportIds } = req.body;
    let { child, completedScores, orders, reportHistory } = req.body;
    const identity = resolveSyncIdentity(req);
    if (identity === 'unauthorized') {
      res.status(401).json({ error: '未授权：请重新登录' });
      return;
    }
    const userId = identity === 'anonymous' ? null : identity.userId;
    if (!userId && !deviceId) {
      res.status(400).json({ error: 'Missing deviceId.' });
      return;
    }

    // 帳號被後台刪掉之後，這顆通行證仍然是有效的簽章（ADR-0006）。不先擋下來的話，
    // 這一次存檔會因為外鍵而寫不進資料庫，然後落進下面那條「記憶體備份」的退路，
    // 回給家長一句 `success: true` —— 他以為存好了。
    if (await sessionAccountMissing(userId)) {
      res.status(401).json({ error: '帐号已不存在，请重新登录' });
      return;
    }

    if (userId) child = await withT2Since(userId, child);

    const dbUserId = toDbUserId(userId);

    // 這個分頁讀的不是最新那一份（別的裝置或後台之後改過）→ 合併，不整份蓋掉（`src/utils/syncMerge.ts`）。
    // 舊版前端不帶 `baseRevision`，照舊整份存。讀不到現有那一列也照舊（下面的存檔自己會報錯）。
    let merged = false;
    if (mysqlDb.isConfigured() && dbUserId !== null && typeof baseRevision === 'number') {
      try {
        const row = await withTimeout(mysqlDb.getUserDataByUserId(dbUserId), 2000);
        const storedRevision = revisionOf(row);
        if (row && storedRevision !== null && storedRevision !== baseRevision) {
          const stored = mysqlDb.parseUserDataRow(row);
          const out = mergeStaleSave(
            { child: stored.child ?? null, completedScores: stored.completedScores || [], orders: stored.orders || [], reportHistory: stored.reportHistory || [] },
            { child: child ?? null, completedScores: completedScores || [], orders: orders || [], reportHistory: reportHistory || [] },
            Array.isArray(baseReportIds) ? baseReportIds.filter((x: unknown): x is string => typeof x === 'string') : [],
          );
          ({ child, completedScores, orders, reportHistory } = out as any);
          merged = true;
          console.log(`[MySQL] Stale save for user ${dbUserId} merged (base ${baseRevision}, stored ${storedRevision})`);
        }
      } catch (err: any) {
        console.warn('[MySQL] Revision check failed, saving as sent:', err.message);
      }
    }

    // Always save to memory as hot-backup
    if (userId) {
      offlineUserData.set(userId, { child, completedScores, orders, reportHistory });
    }

    if (mysqlDb.isConfigured() && dbUserId !== null) {
      try {
        // 通行證保證這個 id 來自一次成功的登入，帳號因此已經存在 ——
        // 這裡不會、也不該隱式建立帳號。
        await withTimeout(
          mysqlDb.saveUserData(dbUserId, deviceId || null, child, completedScores || [], orders || [], reportHistory || []),
          2000
        );
        console.log(`[MySQL] Saved data for user ${dbUserId}`);
        // 新的版本給前端記著；合併過就把合好的那一份一起回，前端照它換掉畫面上的。
        const revision = revisionOf(await withTimeout(mysqlDb.getUserDataByUserId(dbUserId), 2000).catch(() => null));
        res.json({ success: true, revision, ...(merged ? { merged: { child, completedScores, orders, reportHistory } } : {}) });
        return;
      } catch (err: any) {
        console.warn('[MySQL] Save failed, data in memory backup:', err.message);
        res.json({ success: true, localSavedFallback: true });
        return;
      }
    }

    res.json({ success: true, localSaved: true });
  } catch (err: any) {
    console.error('[Save Error]:', err.message);
    res.status(500).json({ error: `Save failed: ${err.message}` });
  }
});

// ══════════════════════════════════════════════════════════════
// 掃碼帶走報告（issue #22）
// ══════════════════════════════════════════════════════════════
//
// 家長在合作公司的 iPad 上看完報告，掃畫面上的二維碼，同一份報告就在他自己的
// 手機上打開。手機沒有登入，所以那條連結**本身就是憑據**。
//
// ⚠️ 已知取捨：**永久有效，沒有撤回手段**。二維碼被拍到就等於那份報告永久
// 公開，而系統沒有任何作廢的動作可以做。此取捨在規格階段被明確提出並由產品端
// 選定（issue #22 / #14），不是遺漏。剩下的唯一防線是猜不到 —— 32 位元組的
// 密碼學亂數，見 src/utils/reportLink.ts。
//
// 這裡刻意**複用後台匯出的那個 HTML 產生器**（src/admin/exportView.ts），不另寫
// 一份：兩邊各寫一份的話，同一位孩子的判定說法會在兩張紙上分岔，而那正是
// issue #8 當初把 statusLabel 收成一份的理由。

/** 二維碼裡那串網址的來源。沒設定就用請求本身的來源（見 resolveReportLinkBase）。 */
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL;

function requestOrigin(req: express.Request): string {
  // `trust proxy` 已設為 1，因此 nginx 帶進來的 X-Forwarded-Proto／Host 算數。
  return `${req.protocol}://${req.get('host') ?? ''}`;
}

/**
 * 把網址畫成二維碼（SVG）。
 *
 * 在伺服器端做，理由是**前端包裡不必多一個編碼器** —— 二維碼一份報告只需要
 * 產生一次，而那個編碼器（Reed-Solomon、遮罩、格式資訊）在瀏覽器裡的唯一用途
 * 就是這一張圖。
 *
 * 糾錯等級選 M（約 15%）而不是 L：這張圖會被印在 iPad 螢幕上、隔著反光與指紋
 * 被另一支手機拍下來，容錯多一點的代價只是圖密一點。
 */
function renderQrSvg(url: string): string {
  // typeNumber 0 = 依內容自動挑最小的版本。
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  // `scalable` 讓 SVG 帶 viewBox 而不是寫死的像素尺寸 —— 畫面上要多大由 CSS 決定。
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/**
 * 為某一份報告取得（必要時建立）它的永久連結。
 *
 * 回應刻意分成三種而不是「成功／失敗」：
 *   - `available: false` + 原因碼 → 這個部署沒有資料庫，做不出永久連結。
 *     畫面因此整個不顯示二維碼區塊，而不是顯示一個掃出來 404 的二維碼。
 *   - 401 → 沒登入。連結綁在帳號上，匿名的裝置紀錄沒有 user id 可以綁。
 *   - 200 + url/qrSvg → 有連結。
 */
app.post('/api/report-link', async (req, res) => {
  try {
    const userId = currentUserId(req);
    const dbUserId = toDbUserId(userId);
    if (!userId) {
      res.status(401).json({ error: '未授权：请重新登录' });
      return;
    }

    const reportId = typeof req.body?.reportId === 'string' ? req.body.reportId.trim() : '';
    if (!reportId || reportId.length > 128) {
      res.status(400).json({ error: '缺少报告编号。' });
      return;
    }

    // 記憶體模式沒有 user_data 以外的持久層，發出去的 token 重啟就消失 ——
    // 那不是「永久連結」，是一條會在某個看不見的時刻壞掉的連結。明說做不到。
    if (!mysqlDb.isConfigured() || dbUserId === null) {
      res.json({ available: false, reason: 'NO_DATABASE' });
      return;
    }

    const token = await withTimeout(
      mysqlDb.issueReportLink(dbUserId, reportId, generateReportLinkToken()),
      2000
    );
    if (!token) {
      res.status(500).json({ error: '产生报告连结失败，请稍后再试。' });
      return;
    }

    const url = resolveReportLinkBase(PUBLIC_BASE_URL, requestOrigin(req)) + reportLinkPath(token);
    res.json({ available: true, url, qrSvg: renderQrSvg(url) });
  } catch (err: any) {
    console.error('[ReportLink] issue failed:', err.message);
    res.status(500).json({ error: '产生报告连结失败，请稍后再试。' });
  }
});

/**
 * 新版首頁開了沒（開關 `HOME_V2`，issue #72）。**公開，不需要登入** —— 未登入的家長就是要看到新首頁。
 * 只在專案 A（`tier2Only`）：B 沒有這支，前端也不問（`PRODUCT.features.home`）。
 */
tier2Only.get('/api/home/config', (_req, res) => {
  // `homeMedia`（#87）：開屏與輪播讀後台素材。`companies`（#90）：A 開了合作公司，頁首要問家長歸屬哪一家。
  // `sso`：跨站免登入開著，首頁「心理情绪」的連結點下去先換碼。關著不帶這一欄（回應一字不變）。
  res.json({ enabled: HOME_V2_REQUESTED, homeMedia: HOME_MEDIA, companies: A_COMPANIES, ...(SSO_SOURCE_CONFIG ? { sso: true } : {}) });
});

/** 頁首徽章與客服二維碼的進站代號（`?c=`）：去頭尾空白、轉小寫；沒帶或形狀不對是 null。 */
function companySlugQuery(req: express.Request): string | null {
  const raw = req.query.c;
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return slug && isValidCompanySlug(slug) ? slug : null;
}

/**
 * 專案 A 頁首的合作公司徽章（`A_COMPANIES`，#90）：回 `{company: {name, logoUrl} | null}`。**公開**（登入前也畫）。
 * 帶了通行證看帳號上的歸屬（不可逆，以它為準 —— 進站代號可能是後來另一家的連結）；沒帶看 `?c=`。
 * 服務關係開著（`SERVICE_RELATIONS`，#121）：帶了通行證改看服務關係的單位，沒有服務關係＝`company: null`；改派後下一次讀就換。
 * 沒歸屬、查無、停用、逾時一律 `company: null`（頁首照規格一）。LOGO 網址再擋一次（會進 `<img src>`）。
 */
(A_COMPANIES ? app : express.Router()).get('/api/company-badge', async (req, res) => {
  const none = () => res.json({ company: null });
  try {
    if (!mysqlDb.isConfigured()) return none();
    const lookup = headerUnitLookup({ serviceRelations: SERVICE_RELATIONS, userId: toDbUserId(currentUserId(req)), slug: companySlugQuery(req) });
    let row: mysqlDb.CompanyBadgeRow | null = null;
    if (lookup.kind === 'service_relation') row = await withTimeout(mysqlDb.findServiceCompanyBadgeByUserId(lookup.userId), 2000);
    else if (lookup.kind === 'account') row = await withTimeout(mysqlDb.findCompanyBadgeByUserId(lookup.userId), 2000);
    else if (lookup.kind === 'slug') row = await withTimeout(mysqlDb.findCompanyBadgeBySlug(lookup.slug), 2000);
    if (!row) return none();
    const logoUrl = row.logoUrl && isAllowedAssetUrl(row.logoUrl) ? row.logoUrl : null;
    return res.json({ company: { name: row.name, logoUrl } });
  } catch (err: any) {
    console.error('[CompanyBadge] Lookup failed:', err.message);
    return none();
  }
});

/**
 * 企業微信客服二維碼（使用者 2026-11-10，`src/wecomQr/store.ts`）：回 `{url}`，家長端「1 对 1 专家咨询」那張圖。**公開**（只回一個圖片網址）。
 * 先看家長歸屬那家公司自己的（`A_COMPANIES` 開著才看；登入看帳號、沒登入看 `?c=`），沒有退預設那張，都沒有回 `null`
 * （前端照舊用內建的 `/kefu-qr.jpg`）。服務關係開著（#121）：登入了改看服務關係的單位，沒有服務關係退預設那張。A、B 都有（B 2026-11-19 起；B 本來就分合作公司，不看 `A_COMPANIES`，檔案在 `/media/wecom`）。
 */
app.get('/api/wecom-qr', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if ((A_COMPANIES || APP_MODE === 't1only' || APP_MODE === 'adhd') && mysqlDb.isConfigured()) {
      const lookup = headerUnitLookup({ serviceRelations: SERVICE_RELATIONS, userId: toDbUserId(currentUserId(req)), slug: companySlugQuery(req) });
      let companyId: number | null = null;
      if (lookup.kind === 'service_relation') companyId = await withTimeout(mysqlDb.findServiceActiveCompanyIdByUserId(lookup.userId), 2000);
      else if (lookup.kind === 'account') companyId = await withTimeout(mysqlDb.findActiveCompanyIdByUserId(lookup.userId), 2000);
      else if (lookup.kind === 'slug') companyId = await withTimeout(mysqlDb.findActiveCompanyIdBySlug(lookup.slug), 2000);
      if (companyId !== null) {
        const own = await findWecomQr(MEDIA_DIR, { companyId });
        if (own) return res.json({ url: own });
      }
    }
    return res.json({ url: await findWecomQr(MEDIA_DIR, 'default') });
  } catch (err: any) {
    console.error('[WecomQr] Lookup failed:', err.message);
    try {
      return res.json({ url: await findWecomQr(MEDIA_DIR, 'default') });
    } catch {
      return res.json({ url: null });
    }
  }
});

/**
 * 訓練計劃的方案（`TRAINING_PLAN`，#110）：一個月、三個月、六個月，價錢（#111 由 `TRAINING_PLAN_PRICES_FEN` 給，
 * 沒設是 null＝價格待定）與一句說明（暫採字，`src/t2/trainingPlanCopy.ts`）。`payAvailable`：微信支付設齊才 true。
 * **公開**（未登入也看得到方案頁）。開關關著、或 B，不註冊（404）。
 */
(TRAINING_PLAN ? app : express.Router()).get('/api/training/plans', (_req, res) => {
  res.json({
    plans: PASS_MONTHS.map(months => ({ months, priceFen: TRAINING_PLAN_PRICES?.[months] ?? null, ...PLAN_BLURBS[months] })),
    // 能不能付款（#111）：價錢設了、微信支付設齊、走 H5（JSAPI 還沒實裝）。
    payAvailable: trainingPlanPayAvailable(),
  });
});

/** 兌換碼的限流（#110，暫採：每位家長每小時 10 次、每個來源每小時 30 次）。 */
const redeemLimiter = createRedeemLimiter();

/**
 * 家長兌換一組碼（`TRAINING_PLAN`，#110）：要登入；碼大小寫與分隔符不拘（`normalizeCode`）；一個交易裡改已用、
 * 發一段使用權、第一次綁推薦人（`src/db/redeemCodes.ts`）。已用／作廢／不存在／形狀不對都是同一句話（不告訴試碼的人
 * 哪一種）。成功回 `{months, endsOn}`（`endsOn` 是接得上的最後一天）。
 */
(TRAINING_PLAN ? app : express.Router()).post('/api/training/redeem', async (req, res) => {
  try {
    const userId = currentUserId(req);
    const dbUserId = toDbUserId(userId);
    if (!userId || dbUserId === null || !mysqlDb.isConfigured() || (await sessionAccountMissing(userId))) {
      res.status(401).json({ error: '请先登录，再输入兑换码。', code: 'UNAUTHENTICATED' });
      return;
    }
    if (!redeemLimiter.take(String(dbUserId), normalizeRequestIp(req.ip) || 'unknown')) {
      res.status(429).json({ error: '试得太多次了，请过一小时再试。', code: 'RATE_LIMITED' });
      return;
    }
    const code = normalizeCode(req.body?.code);
    if (code && TEST_VIP_CODE && code === TEST_VIP_CODE) {
      // 測試 VIP 碼：不會用掉，每兌一次接一個月（`TEST_VIP_CODE`）
      const range = await withTimeout(grantTestPassForUser(dbUserId, calendarDateOf(new Date()), TEST_VIP_MONTHS), 5000);
      console.log(`[Redeem] test VIP code used by user ${dbUserId} (until ${range.endsOn})`);
      const state = await trainingPassOf(dbUserId);
      res.json({ months: TEST_VIP_MONTHS, endsOn: state.endsOn ?? range.endsOn });
      return;
    }
    const outcome = code ? await withTimeout(redeemCodeForUser(dbUserId, code, calendarDateOf(new Date()), { unitCodes: SERVICE_RELATIONS }), 5000) : { ok: false as const };
    if (!outcome.ok) {
      res.status(400).json({ error: '兑换码不正确或已使用', code: 'REDEEM_INVALID' });
      return;
    }
    const state = await trainingPassOf(dbUserId);
    // 服務關係（#120）：還沒有就掛到這組碼的推薦人與他的單位；已經由別人服務就回換人提示。碼照樣用掉、使用權照樣發。
    const serviceSwitch = SERVICE_RELATIONS
      ? await applyServiceSource(dbUserId, { kind: 'code', codeId: outcome.codeId })
          .then(r => r.prompt)
          .catch((err: any) => {
            console.warn('[ServiceRelation] redeem attach failed:', err.message);
            return null;
          })
      : null;
    res.json({ months: outcome.months, endsOn: state.endsOn ?? outcome.endsOn, ...(serviceSwitch ? { serviceSwitch } : {}) });
  } catch (err: any) {
    console.error('[Redeem] failed:', err.message);
    res.status(500).json({ error: '暂时无法兑换，请稍后再试。' });
  }
});

/** 已登入、資料庫裡有這位家長 → 資料庫的使用者編號；否則 null（呼叫端回 401）。 */
async function serviceParentOf(req: express.Request): Promise<number | null> {
  const userId = currentUserId(req);
  const dbUserId = toDbUserId(userId);
  if (!userId || dbUserId === null || !mysqlDb.isConfigured() || (await sessionAccountMissing(userId))) return null;
  return dbUserId;
}

/**
 * 已登入的家長點了單位或推薦人的連結（#120）：前端一進站看到 `?c=` 就打這一支。還沒有服務關係就掛上
 * （`{attached: true}`）；已經有了而來源不同回 `{attached: false, serviceSwitch}`；其他 `{attached: false}`。
 * `SERVICE_RELATIONS` 關著不註冊（404）。
 */
(SERVICE_RELATIONS ? app : express.Router()).post('/api/service-relation/link', async (req, res) => {
  try {
    const userId = await serviceParentOf(req);
    if (userId === null) return void res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
    const link = readLinkSource(req.body);
    if (!link) return void res.json({ attached: false });
    const result = await applyServiceSource(userId, link);
    res.json({ attached: result.attached, ...(result.prompt ? { serviceSwitch: result.prompt } : {}) });
  } catch (err: any) {
    console.error('[ServiceRelation] link failed:', err.message);
    res.status(500).json({ error: '暂时无法处理，请稍后再试。' });
  }
});

/**
 * 家長在換人提示裡選「換」（#120）：`{source}` 是提示原樣送回的來源。伺服器照來源重查、用同一份規則
 * （`relationAfterConsent`）重算，要換才寫（紀錄：家長自己、原因＝連結／兌換碼），回 `{changed}`；
 * 規則說不用換（已經是同一個、來源認不得、不是自己用掉的碼）就不寫。服務關係在這中間被改過回 409。
 */
(SERVICE_RELATIONS ? app : express.Router()).post('/api/service-relation/switch', async (req, res) => {
  try {
    const userId = await serviceParentOf(req);
    if (userId === null) return void res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
    const source = readSwitchSource(req.body?.source);
    if (!source) return void res.status(400).json({ error: '来源不正确。', code: 'INVALID_SOURCE' });
    const relationSource = await relationSourceOf(userId, source);
    const current = await withTimeout(mysqlDb.getServiceRelationByUserId(userId), 2000);
    const to = relationAfterConsent(current, relationSource);
    if (to === null) return void res.json({ changed: false });
    const outcome = await withTimeout(mysqlDb.parentSwitchServiceRelation(userId, current, to, source.kind), 2000);
    if (outcome === 'stale') return void res.status(409).json({ error: '刚刚已经有变动，请重新整理后再试。', code: 'STALE' });
    res.json({ changed: true });
  } catch (err: any) {
    console.error('[ServiceRelation] switch failed:', err.message);
    res.status(500).json({ error: '暂时无法更换，请稍后再试。' });
  }
});

/** 優惠券的限流（同兌換碼的暫採：每位家長每小時 10 次、每個來源每小時 30 次）；與兌換碼各算各的。 */
const couponLimiter = createRedeemLimiter();

/** 已登入、資料庫裡有這位家長 → 資料庫的使用者編號；否則 null（呼叫端回 401）。 */
async function couponUserOf(req: express.Request): Promise<number | null> {
  const userId = currentUserId(req);
  const dbUserId = toDbUserId(userId);
  if (!userId || dbUserId === null || !mysqlDb.isConfigured() || (await sessionAccountMissing(userId))) return null;
  return dbUserId;
}

/** 家長端看到的那一張。測試優惠碼那一批顯示家長輸入的測試碼（系統替每位家長另產的那一張碼家長沒見過，2026-11-10）。 */
const parentCouponOf = (c: StoredCoupon): ParentCoupon => ({
  code: formatCode(TEST_COUPON_CODE && c.batchNote === TEST_COUPON_BATCH_NOTE ? TEST_COUPON_CODE : c.code),
  discount: c.discount,
  label: couponDiscountLabel(c.discount),
});

/**
 * T2 優惠券（`T2_COUPON`，客戶 11/03）：`GET` 這位家長用了哪一張（`{coupon: null}`＝還沒用）；`POST {code}` 兌一張，兌到就算用掉、
 * 綁在這位家長身上（`src/db/coupons.ts`）。已用／作廢／不存在／過期／形狀不對同一句 400 `COUPON_INVALID`；已經用過一張 409
 * `COUPON_ALREADY_CLAIMED`。路徑不在 `/api/t2` 底下：付費閘門擋的是 T2 本身，還沒買的家長要先兌得到券。
 */
(T2_COUPON ? app : express.Router()).get('/api/coupon', async (req, res) => {
  try {
    const dbUserId = await couponUserOf(req);
    if (dbUserId === null) return void res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
    const coupon = await withTimeout(couponOfUser(dbUserId), 5000);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ coupon: coupon ? parentCouponOf(coupon) : null });
  } catch (err: any) {
    console.error('[Coupon] read failed:', err.message);
    res.status(500).json({ error: '暂时读不到优惠码，请稍后再试。' });
  }
});

(T2_COUPON ? app : express.Router()).post('/api/coupon', async (req, res) => {
  try {
    const dbUserId = await couponUserOf(req);
    if (dbUserId === null) return void res.status(401).json({ error: '请先登录，再输入优惠码。', code: 'UNAUTHENTICATED' });
    if (!couponLimiter.take(String(dbUserId), normalizeRequestIp(req.ip) || 'unknown')) {
      return void res.status(429).json({ error: COUPON_RATE_LIMITED, code: 'RATE_LIMITED' });
    }
    const code = normalizeCode(req.body?.code);
    const outcome = !code
      ? { ok: false as const, reason: 'invalid' as const }
      : TEST_COUPON_CODE && code === TEST_COUPON_CODE
        // 測試優惠碼：碼不會用掉，每位家長綁一張半價券（`TEST_COUPON_CODE`）
        ? await withTimeout(claimTestCouponForUser(dbUserId, { note: TEST_COUPON_BATCH_NOTE, discount: TEST_COUPON_DISCOUNT, generate: () => generateCode(max => crypto.randomInt(max)) }), 5000)
        : await withTimeout(claimCouponForUser(dbUserId, code, calendarDateOf(new Date())), 5000);
    if (!outcome.ok) {
      if (outcome.reason === 'already_claimed') return void res.status(409).json({ error: COUPON_ALREADY_CLAIMED, code: 'COUPON_ALREADY_CLAIMED' });
      return void res.status(400).json({ error: COUPON_INVALID, code: 'COUPON_INVALID' });
    }
    // 服務關係（2026-11-25 起優惠券綁推薦人，規則同兌換碼）：還沒有就掛到這張券的推薦人與他的單位；已經由別人服務
    // 就回換人提示。券照樣用掉。之後的 T2 訂單照開單那一刻的服務關係清分（ADR-0016）。
    const serviceSwitch = SERVICE_RELATIONS
      ? await applyServiceSource(dbUserId, { kind: 'coupon', couponId: outcome.coupon.id })
          .then(r => r.prompt)
          .catch((err: any) => {
            console.warn('[ServiceRelation] coupon attach failed:', err.message);
            return null;
          })
      : null;
    res.json({ coupon: parentCouponOf(outcome.coupon), ...(serviceSwitch ? { serviceSwitch } : {}) });
  } catch (err: any) {
    console.error('[Coupon] claim failed:', err.message);
    res.status(500).json({ error: '暂时无法兑换，请稍后再试。' });
  }
});

/**
 * 條款（開關 `LEGAL_DOCS`，11/03 第 14 頁）：後台存過的兩份 Markdown 與存檔時間；沒存過是 null（家長端畫內建條款）。
 * **公開，不需要登入**（登入頁勾同意之前就要看得到）。關著、沒有資料庫、讀失敗一律回兩份都沒存過。只在專案 A。
 */
tier2Only.get('/api/legal', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  if (!LEGAL_DOCS) {
    res.json(EMPTY_LEGAL_DOCS);
    return;
  }
  try {
    res.json(await loadLegalDocs());
  } catch (err: any) {
    console.error('[Legal] load failed:', err.message);
    res.json(EMPTY_LEGAL_DOCS);
  }
});

/**
 * 首頁素材（開關 `HOME_MEDIA`，#87／#88）：啟用中的開屏（排序最前的一張）與輪播。**公開，不需要登入**（同首頁設定）。
 * 開關關著、沒有資料庫、讀失敗一律回沒有素材 —— 首頁照舊是固定示範片，不擋家長。專案 A 一直有這一支；
 * 篩查系統（B）在 `B_HOME_MEDIA` 開著時才註冊（T1 卡與登入頁的圖，ADR-0024），關著照舊是 404。廣告不在這一份裡。
 */
(APP_MODE === 'full' || B_HOME_MEDIA ? app : express.Router()).get('/api/home/media', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  if (!HOME_MEDIA && !B_HOME_MEDIA) {
    res.json(EMPTY_HOME_MEDIA);
    return;
  }
  try {
    res.json(await loadPublicHomeMedia());
  } catch (err: any) {
    console.error('[HomeMedia] load failed:', err.message);
    res.json(EMPTY_HOME_MEDIA);
  }
});

/**
 * 廣告橫幅（`B_HOME_MEDIA`，ADR-0024，**只在篩查系統**）：回 `{items: [{id, url, link}]}`，這位家長看的那幾張。
 * 是哪一家公司的家長：登入了看帳號的歸屬，沒登入看 `?c=`（與 `/api/company-brand`、`/api/wecom-qr` 同一套）；
 * 公司停用、查不到、沒有歸屬＝預設廣告。那家公司有自己啟用中的廣告就只回自己的，沒有回預設的（`adsForCompany`）。
 * **公開**（只回圖片網址與連結，不帶是哪一家的）；`no-store`（同一個網址不同家長拿到的不一樣）。
 * 沒有資料庫、讀失敗回空 —— 沒有廣告不擋家長。開關關著、A、成人篩查都不註冊（404）。
 * 路徑不寫 `ads`：瀏覽器的廣告攔截外掛照網址擋。
 */
(B_HOME_MEDIA ? app : express.Router()).get('/api/home/promos', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!mysqlDb.isConfigured()) {
      res.json({ items: [] });
      return;
    }
    let companyId: number | null = null;
    try {
      const lookup = headerUnitLookup({ serviceRelations: false, userId: toDbUserId(currentUserId(req)), slug: companySlugQuery(req) });
      if (lookup.kind === 'account') companyId = await withTimeout(mysqlDb.findActiveCompanyIdByUserId(lookup.userId), 2000);
      else if (lookup.kind === 'slug') companyId = await withTimeout(mysqlDb.findActiveCompanyIdBySlug(lookup.slug), 2000);
    } catch (err: any) {
      // 查不出是哪一家：退預設廣告（不猜、也不因此整塊不出）。
      console.warn('[Promos] company lookup failed:', err.message);
    }
    res.json({ items: await withTimeout(loadAdsForCompany(companyId), 2000) });
  } catch (err: any) {
    console.error('[Promos] load failed:', err.message);
    res.json({ items: [] });
  }
});

/**
 * 掃碼頁（開關 `REPORT_SCAN_SPA` 開著時）的資料：token 指的**那一筆**報告快照，收乾淨後只剩
 * 報告本體要的欄位（`renderableReportOf`），加上當時的孩子（姓名、月齡、性別）。**公開，不需要登入**。
 *
 * 查法與下面的 `/r/:token` 相同：token 形狀不對不碰資料庫；查無、報告已不在歷史裡一律 404，
 * **不退回最新一份**；2 秒逾時。不帶手機號、帳號、其他報告 —— 這條連結撤不回來。
 * 歷次對照因此畫不出來（那要其他報告），掃碼頁不畫那一塊。
 */
async function findScannedReport(token: string) {
  if (!isValidReportLinkToken(token) || !mysqlDb.isConfigured()) return null;
  const link = await withTimeout(mysqlDb.findReportLinkByToken(token), 2000);
  if (!link) return null;
  const row = await withTimeout(mysqlDb.getUserDataByUserId(link.userId), 2000);
  const data = row ? mysqlDb.parseUserDataRow(row) : null;
  const history: unknown[] = Array.isArray(data?.reportHistory) ? data.reportHistory : [];
  const raw: any = history.find((r: any) => r?.id === link.reportId);
  const record = raw ? renderableReportOf(raw) : null;
  if (!record) return null;
  const child = raw.child ?? {};
  return {
    child: {
      name: typeof child.name === 'string' ? child.name : null,
      ageMonth: typeof child.ageMonth === 'number' ? child.ageMonth : null,
      gender: child.gender === 'boy' || child.gender === 'girl' ? child.gender : null,
    },
    record,
  };
}

if (REPORT_SCAN_SPA) {
  app.get('/api/r/:token', async (req, res) => {
    try {
      const found = await findScannedReport(req.params.token);
      if (!found) {
        res.status(404).json({ error: 'REPORT_LINK_NOT_FOUND' });
        return;
      }
      res.json(found);
    } catch (err: any) {
      console.error('[ReportLink] scan data failed:', err.message);
      res.status(500).json({ error: 'REPORT_LINK_UNAVAILABLE' });
    }
  });
}

/**
 * 代填簡訊的短連結（`PROXY_SMS`）：`t<推薦人>`／`u<單位>` 轉到既有的進站連結。公開、不是登入憑據。
 * 認不得、停用、查不到或資料庫慢都轉到首頁：家長照樣能用手機號登入，帳號只認手機號。
 */
if (PROXY_SMS) {
  app.get('/g/:code', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let target = '/';
    const entry = parseEntryCode(req.params.code);
    try {
      if (entry?.kind === 'referrer') {
        const r = await withTimeout(findReferrer(entry.id), 2000);
        const unit = r?.active && r.companyId !== null ? await withTimeout(findCompanyById(r.companyId), 2000) : null;
        if (r && unit?.active) target = referrerEntryUrl('', r) ?? `/?c=${encodeURIComponent(unit.slug)}`;
      } else if (entry) {
        const unit = await withTimeout(findCompanyById(entry.id), 2000);
        if (unit?.active) target = `/?c=${encodeURIComponent(unit.slug)}`;
      }
    } catch (err: any) {
      console.warn('[ProxySms] short link lookup failed:', err.message);
    }
    res.redirect(302, target);
  });
}

/**
 * 掃碼之後打開的那一頁。**公開，不需要登入** —— 那正是這個功能存在的理由。
 *
 * 走的是伺服器端渲染的 HTML，不是 SPA：手機上打開就是一頁純文件，
 * 不必下載整個前端，離線存下來也還讀得到。
 */
app.get('/r/:token', async (req, res, next) => {
  // 開關開著：交給 SPA（正式站是 `startServer()` 的 `app.get('*')`、開發是 Vite 的 SPA 兜底），
  // 前端看路徑畫掃碼報告頁（`src/components/ScanReportPage.tsx`）。失效字樣也由前端畫，這裡不先查。
  if (REPORT_SCAN_SPA) {
    next();
    return;
  }
  try {
    const token = req.params.token;
    // 形狀不對的一律 404，不去碰資料庫。這是一條公開路徑，每一次查詢都是
    // 別人可以免費叫我們做的工。
    if (!isValidReportLinkToken(token) || !mysqlDb.isConfigured()) {
      res.status(404).type('html').send(reportLinkNotFoundHtml());
      return;
    }

    const link = await withTimeout(mysqlDb.findReportLinkByToken(token), 2000);
    if (!link) {
      res.status(404).type('html').send(reportLinkNotFoundHtml());
      return;
    }

    const row = await withTimeout(mysqlDb.getUserDataByUserId(link.userId), 2000);
    const data = row ? mysqlDb.parseUserDataRow(row) : null;
    const reportHistory: any[] = data?.reportHistory ?? [];
    const record = reportHistory.find(r => r?.id === link.reportId);

    // token 有效但那份報告已經不在歷史裡（家長刪掉了、或舊資料被覆蓋）。
    // 這裡刻意不退回「最新的那一份」—— 拿著這張二維碼的人可能是另一位醫師，
    // 他不會知道自己看的已經換了一份。
    if (!record) {
      res.status(404).type('html').send(reportLinkNotFoundHtml());
      return;
    }

    // 分數取自**那一筆報告紀錄**，不是家長當下的 completedScores：紀錄是
    // 當時的事實快照，重測之後仍然要讀得出這份報告當初說了什麼。
    const scores = Array.isArray(record.scores) ? record.scores : [];
    const assessedAgeMonth = latestAssessedAgeMonth(scores, [record]);

    res.type('html').send(
      renderParentExportHtml(
        {
          childName: record.child?.name ?? null,
          childAgeMonth: typeof record.child?.ageMonth === 'number' ? record.child.ageMonth : null,
          childGender: record.child?.gender ?? null,
          // 帳號那一欄留空：這是給家長自己與他挑的醫師看的一頁，
          // 手機號印在一條撤不回的連結上沒有任何好處。
          email: null,
          phone: null,
          screenedAt: record.createdAt ?? null,
          scores,
          reportHistory: [record],
          bookings: [],
          assessedAgeMonth,
          assessedBandName: assessedAgeMonth === null ? null : ageBandOf(assessedAgeMonth).name,
        },
        {
          reportId: link.reportId,
          includeBookings: false,
          hint: '这一页是您扫码带走的报告，网址可以收藏起来，之后随时打开。',
          // 家長會把這個網址收藏起來反覆打開 —— 它是這個網域對外的一頁，
          // 備案號要在。後台匯出那條路徑不傳，那一份是列印文件不是網頁。
          icpBeian: ICP_BEIAN,
        }
      )
    );
  } catch (err: any) {
    console.error('[ReportLink] render failed:', err.message);
    res.status(500).type('html').send(reportLinkNotFoundHtml('报告暂时读取不了，请稍后再扫一次。'));
  }
});

/**
 * 掃不到東西時的那一頁。
 *
 * 刻意是一頁人看得懂的中文，不是 JSON 也不是 SPA：站在這一頁前面的是一位
 * 拿著手機的家長，`{"error":"Not found"}` 對他沒有任何意義。
 */
function reportLinkNotFoundHtml(message = '这个报告连结无效，或对应的报告已经不在了。'): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>找不到这份报告</title>
${BRAND_FONT_LINK_TAG}
<style>
  body { font-family: ${BRAND_FONT_STACK}; color: #1f2933;
         margin: 0; min-height: 100vh; display: flex; align-items: center;
         justify-content: center; background: #f0f4f8; padding: 24px; }
  .box { background: #fff; border-radius: 16px; padding: 28px 24px; max-width: 380px;
         text-align: center; line-height: 1.8; }
  p { margin: 0; font-size: 15px; }
  .sub { margin-top: 10px; font-size: 13px; color: #829ab1; }
  .beian { margin-top: 18px; font-size: 12px; color: #9fb3c8; }
  .beian a { color: inherit; text-decoration: none; }
</style>
</head>
<body><div class="box">
  <p>${message.replace(/</g, '&lt;')}</p>
  <p class="sub">请回到评估现场的画面，重新扫一次二维码。</p>
  ${
    // 這一頁也是這個網域回給訪客的一頁 —— 掃到失效連結的家長停在這裡，
    // 它跟報告頁一樣看得到、一樣會被抽查到。
    ICP_BEIAN
      ? `<p class="beian"><a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">${ICP_BEIAN.replace(/</g, '&lt;')}</a></p>`
      : ''
  }
</div></body>
</html>`;
}

// ── 成人 ADHD 的作答與報告頁（客戶的 HTML ＋ bridge，src/adhd/page.ts）──
// 只在 `APP_MODE=adhd`。正式站讀建置時寫好的 `dist/assess/`；開發與測試從 `ADHD/` 原檔現組。啟動時就讀，
// 讀不到或客戶換版少了探針就讓程序起不來（不要起一個 /assess/ 是 404 的站）。
// 頁面與 bridge 都不放長快取：換版本後下一次開頁就是新的（bridge 網址另帶內容雜湊）。
if (APP_MODE === 'adhd') {
  // 每個模組一份（`ADULT_PAGES`：成人 ADHD 在 /assess/、成人心理在 /psych/）。
  for (const page of Object.values(ADULT_PAGES)) {
    const files =
      process.env.NODE_ENV === 'production'
        ? readBuiltPageFiles(path.join(process.cwd(), 'dist'), page)
        : buildPageFiles(process.cwd(), page);
    // 這一頁自己的 CSP（`CSP_MODE` 開著才送）：外殼那一份的 `script-src 'self'` 會擋掉客戶寫在頁面裡的程式，
    // 這裡改成只放行檔案裡那幾段的雜湊（src/security/csp.ts 的 `clientPageCspDirectives`）。啟動時算一次。
    const pageCsp = CSP_MODE === 'off' ? null : cspHeaderValue(clientPageCspDirectives(files.html));
    // Express 預設不分結尾斜線，`/assess` 與 `/assess/` 會進同一支：沒有斜線的轉一次（頁面裡的相對路徑才對）。
    app.get([page.path, `${page.path}index.html`], (req, res) => {
      const [pathname, query] = req.originalUrl.split(/\?(.*)/s, 2);
      if (pathname === page.path.slice(0, -1)) {
        return res.redirect(302, page.path + (query ? `?${query}` : ''));
      }
      res.setHeader('Cache-Control', 'no-cache');
      if (pageCsp && CSP_MODE !== 'off') res.setHeader(cspHeaderName(CSP_MODE), pageCsp);
      res.type('html').send(files.html);
    });
    app.get(page.bridgePath, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/javascript').send(files.bridge);
    });
  }
}

// 成人 ADHD 受評者端的三支（src/adhd/routes.ts）。只在 `APP_MODE=adhd`。
if (APP_MODE === 'adhd') {
  app.use(
    createAdhdRouter({
      requireUser: async (req, res) => {
        const userId = currentUserId(req);
        if (!userId) {
          res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
          return null;
        }
        if (await sessionAccountMissing(userId)) {
          res.status(401).json({ error: '登录状态已失效，请重新登录。', code: 'UNAUTHENTICATED' });
          return null;
        }
        return userId;
      },
      dbUserIdOf: userId => (mysqlDb.isConfigured() ? toDbUserId(userId) : null),
      store: {
        upsert: (userId, input) => withTimeout(adhdAssessments.upsertAdhdAssessment(userId, input), 5000),
        list: userId => withTimeout(adhdAssessments.listAdhdAssessments(userId), 5000),
        findPayload: (userId, id) => withTimeout(adhdAssessments.findAdhdAssessmentPayload(userId, id), 5000),
      },
    }),
  );
}

// ── 管理中心 ──
// 掛在這裡（所有家長端路由之後、404 兜底之前）。路由本身在 src/admin/routes.ts，
// 那個檔案不得直接碰資料庫 —— 後台的每一句家長查詢都必須經過帶公司條件的
// 單一入口，見 src/admin/adminStore.ts 與 test/adminScope.structure.test.ts。
app.use(
  '/api/admin',
  createAdminRouter(
    // `serviceRelations`（#118）：開著時後台範圍改看服務關係（`src/serviceRelations/scope.ts`）。關著不帶這一欄（`/me` 的 shape 一字不動）。
    { multiCompany: ADMIN_MULTI_COMPANY, projectA: APP_MODE === 'full', ...(SERVICE_RELATIONS ? { serviceRelations: true } : {}), ...(B_HOME_MEDIA ? { siteMedia: true } : {}), ...(T1_PAYWALL ? { t1Paywall: true } : {}), ...(MALL_V2 ? { mall: true } : {}) },
    {
      // 硬刪要連記憶體裡這份熱備份一起刪（ADR-0006）。少了這一行，被刪掉的孩子的
      // 姓名、生日、分數與整串報告歷史會留在跑著的進程裡直到下一次重啟，而條款
      // 承諾的是全部關聯資料都刪掉。
      // 鍵是 `UserId`（字串形式的帳號 id），與 `/api/db/save` 寫進去時用的同一個。
      onParentDeleted: parentId => {
        offlineUserData.delete(String(parentId));
      },
      // T1 收費：每家公司的開關、兌換碼、手動開通（只在 B、`T1_PAYWALL` 開著）
      ...(T1_PAYWALL
        ? {
            t1Pay: {
              priceFen: T1_PRICE_FEN,
              payReady: T1_PAY_READY,
              listTargets: t1PayDb.listT1Targets,
              setTarget: t1PayDb.setT1Target,
              setPrice: t1PayDb.setT1Price,
              listCodes: t1PayDb.listT1Codes,
              createCodes: t1PayDb.createT1Codes,
              voidCode: t1PayDb.voidT1Code,
              findParents: t1PayDb.findT1Parents,
              setParent: t1PayDb.setT1Parent,
            },
          }
        : {}),
      // B→A 交接的邀請簡訊（ADR-0009）：只有 B 發、而且交接開著才有。連結指向 A（`HANDOFF_TARGET_ORIGIN`）。
      handoffInvite: HANDOFF_SOURCE_CONFIG
        ? {
            consentVersion: HANDOFF_SOURCE_CONFIG.consentVersion,
            channel: inviteChannelStatus,
            send: (phone, code) =>
              sendHandoffInvite(phone, code, handoffInviteUrl(HANDOFF_SOURCE_CONFIG.targetOrigin, code)),
          }
        : undefined,
      // 後台上傳示範片與封面（使用者 2026-10-08）：寫進同一個 `/media` 目錄。只有專案 A（B 沒有活動）。
      activityMediaDir: APP_MODE === 'full' ? MEDIA_DIR : undefined,
      // 首頁素材（#87）：專案 A、`HOME_MEDIA` 開著；或篩查系統、`B_HOME_MEDIA` 開著（ADR-0024，開的槽位不一樣）。
      homeMediaDir: HOME_MEDIA || B_HOME_MEDIA ? MEDIA_DIR : undefined,
      // 商城商品（2026-12-25）：只在專案 A、`MALL_V2` 開著。
      mallDir: MALL_V2 ? MEDIA_DIR : undefined,
      homeMediaSlots: B_HOME_MEDIA ? HOME_MEDIA_SLOTS_B : HOME_MEDIA_SLOTS_A,
      // 企業微信客服二維碼（使用者 2026-11-10）：只在專案 A（`/media` 只在 A 掛）。
      wecomQrDir: MEDIA_DIR,
      // 兌換碼（#110）：只在專案 A、`TRAINING_PLAN` 開著。
      redeemCodes: TRAINING_PLAN,
      // 代填簡訊（使用者 2026-11-24）：只在專案 A、`PROXY_SMS` 開著。
      proxySms: PROXY_SMS ? { ready: proxySmsChannelReady, reserve: reserveProxySms, send: sendProxySms, finish: finishProxySms } : undefined,
      // 條款（11/03 第 14 頁）：只在專案 A、`LEGAL_DOCS` 開著。
      legalDocs: LEGAL_DOCS,
      // T2 優惠券（客戶 11/03）：只在專案 A、`T2_COUPON` 開著。
      coupons: T2_COUPON,
      // 清分（ADR-0016）：只在專案 A、`REVENUE_SPLIT` 開著。改看服務關係（#122）時多篩查渠道比例、兌換碼對帳的兩方金額。
      revenueSplit: REVENUE_SPLIT
        ? { feeBp: WECHAT_FEE_BP, ...(alipayConfig ? { alipayFeeBp: ALIPAY_FEE_BP } : {}), ...(SPLIT_BY_SERVICE_RELATIONS ? { serviceRelations: true, planPrices: TRAINING_PLAN_PRICES } : {}) }
        : undefined,
      // 微信分账（ADR-0017）：只在專案 A、`PROFIT_SHARING` 開著。
      profitSharing: PROFIT_SHARING
        ? {
            config: PROFIT_SHARING_CONFIG,
            ready: Boolean(profitSharingApi),
            listReceivers: profitSharingDb.listReceivers,
            loadReceiverMap: profitSharingDb.loadReceiverMap,
            saveReceiver: profitSharingDb.saveReceiver,
            addReceiverAtWechat: r => {
              if (!profitSharingApi) throw new Error('WeChat Pay is not configured');
              return profitSharingApi.addReceiver(r);
            },
            markReceiverRegistered: profitSharingDb.markReceiverRegistered,
            setReceiverActive: profitSharingDb.setReceiverActive,
            listRecords: profitSharingDb.listRecords,
            findRecord: profitSharingDb.findRecord,
            restartRecord: profitSharingDb.restartRecord,
            findOpenidByPhone: phone => profitSharingDb.findOpenidByPhone(phone, wechatPayStatus.config?.appid ?? ''),
            run: runProfitSharing,
          }
        : undefined,
      // 家長詳情與列印帶出最新的 T2 報告（#67）。只有專案 A（B 沒有 T2）。
      t2Reports: APP_MODE === 'full',
      // 训练情况（使用者 2026-12-22）：只在專案 A、`TRAINING_PLAN` 開著。
      trainingStatus: TRAINING_PLAN ? { freeAccess: PAYWALL_FREE } : undefined,
      // 發育指數的算法（`DEV_INDEX_BASIS`）。
      developmentIndexOf: developmentIndexFor(DEV_INDEX_BASIS),
      // 成人 ADHD 的受評者評估（src/adhd/adminRoutes.ts）。
      adhd: APP_MODE === 'adhd',
    }
  )
);

// Anything under /api that reached this point matched no route. Answer with a
// JSON 404 before the SPA fallback in startServer() gets a chance to serve
// index.html.
//
// Without this, a GET to a route that is not registered — every tier-2/3 and
// paid endpoint in project B — falls through to `app.get('*')` and comes back
// as HTML with status 200. The client then parses a web page as JSON, and a
// deliberately disabled endpoint looks like a success. POSTs happened to 404
// correctly only because the catch-all is GET-only, which made the bug
// invisible on half the surface.
//
// Registered here, at the bottom of the module, because Express matches in
// registration order and every route above is already in. It deliberately does
// NOT live inside startServer(): a test that loads the app without listening
// must see the same 404 behaviour as production, or "the route exists" and
// "the route is registered" stop being the same question.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

/**
 * Binds the port and mounts the SPA. Deliberately separate from the module body
 * above, which only *defines* the app.
 *
 * The split is what makes the HTTP tests possible: importing this module gives
 * a fully-routed Express app that has not touched the network. `main.ts` is the
 * only caller — nothing else should start listening as an import side effect.
 */
export async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    // Dynamic import so `vite` (a devDependency) is never required in production,
    // where hosting platforms may prune devDependencies after build.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // 思源黑体（`src/brandFont.ts`）：路徑帶套件版本號，換版就換目錄，所以可以放心快取一年。
    // 找不到的字檔一律 404，不落到下面的 SPA 兜底 —— 把 index.html 當 woff2 回給瀏覽器只會
    // 讓它安靜地退回系統字。
    app.use(
      `/${BRAND_FONT_DIR}`,
      express.static(path.join(distPath, BRAND_FONT_DIR), {
        index: false,
        redirect: false,
        fallthrough: false,
        immutable: true,
        maxAge: '365d',
      })
    );
    // Vite 打包出來的檔名都帶內容雜湊（`index-CU_f4pr3.js`），內容一換檔名就換，所以可以快取一年。
    // 以前寫在 nginx 的 `proxy_set_header Cache-Control` 是送給 Node 的請求標頭，瀏覽器根本收不到，
    // 每次開頁都重新驗證 680 KB 的主程式。找不到的一律 404，不落到 SPA 兜底（把 index.html 當 JS 回去只會更難查）。
    // index.html 本身仍由下面的 static／兜底回，沒有長快取 —— 部署後家長下一次開頁就拿到新的檔名。
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        index: false,
        redirect: false,
        fallthrough: false,
        immutable: true,
        maxAge: '365d',
      })
    );
    // `dist/` 裡也放著伺服器自己那一包（`server.cjs`、`.map`）：先擋掉，再交給 static（src/security/staticGuard.ts）。
    app.use((req, res, next) => {
      if (isPrivateDistPath(req.path)) return res.status(404).type('text/plain').send('Not found');
      next();
    });
    // 成人篩查的 `psy.` 子網域：index.html 的標題換成情緒那一個（`documentTitleForHost`；建置只寫得出 ADHD 那一個，
    // 微信分享卡讀的就是它）。其他網址照回檔案。
    const indexPath = path.join(distPath, 'index.html');
    const indexHtml = APP_MODE === 'adhd' ? readFileSync(indexPath, 'utf8') : '';
    const sendIndex = (req: express.Request, res: express.Response) => {
      const title = APP_MODE === 'adhd' ? documentTitleForHost(req.hostname) : null;
      if (!title) return res.sendFile(indexPath);
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(indexHtml.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`));
    };
    if (APP_MODE === 'adhd') app.get(['/', '/index.html'], sendIndex);
    app.use(express.static(distPath));
    // SPA 兜底只回「像一頁」的路徑；像一個檔而沒找到的（`/robots.txt`、`/x.js`）是 404。
    app.get('*', (req, res) => {
      if (spaFallbackVerdict(req.path) === 'not_found') return res.status(404).type('text/plain').send('Not found');
      sendIndex(req, res);
    });
  }

  startPaymentReconcile();
  startProfitSharingTimer();

  // 程序要掛了：先通知（最多等 3 秒），再照 Node 的預設結束、讓 pm2 重開。只在真的起伺服器時裝，測試不受影響。
  if (alerter.enabled) {
    const dying = (what: string) => (err: unknown) => {
      console.error(`[Process] ${what}:`, err);
      const msg = err instanceof Error ? `${err.name}: ${err.message}\n${(err.stack || '').split('\n').slice(1, 4).join('\n')}` : String(err);
      const done = () => process.exit(1);
      setTimeout(done, 3000).unref();
      alerter.alert('crash', `${what}，程序将重启。\n${msg}`).finally(done);
    };
    process.on('uncaughtException', dying('uncaughtException'));
    process.on('unhandledRejection', dying('unhandledRejection'));
  }

  app.listen(PORT, LISTEN_HOST, () => {
    console.log(`[SenXinKang Server] Server is booted successfully on http://${LISTEN_HOST}:${PORT}`);
    // Log the mode and where the port came from. Both have burned us before:
    // a wrong APP_MODE silently exposes the tier-2/3 endpoints, and
    // DEPLOY_RUN_PORT taking precedence over the platform-injected PORT makes a
    // service unreachable with no other symptom.
    const portSource = process.env.DEPLOY_RUN_PORT
      ? 'DEPLOY_RUN_PORT'
      : process.env.PORT
        ? 'PORT'
        : 'default';
    console.log(
      `[SenXinKang Server] APP_MODE=${APP_MODE} (${APP_MODE === 'full'
        ? 'project A — tier-2/3 endpoints registered'
        : APP_MODE === 'adhd'
          ? 'adult ADHD — only login, admin, company brand and /api/adhd/* are open; assessment page at /assess/'
          : 'project B — tier-2/3 endpoints NOT registered'}), port from ${portSource}`
    );
    if (T1_REPORT_REAL) {
      console.log('[SenXinKang Server] T1_REPORT_REAL=1: T1 reports use per-item answers, validated AI text or the per-child template; no gauge numbers.');
    }
    if (T1_REPORT_1022) {
      console.log('[SenXinKang Server] T1_REPORT_1022=1: T1 report summary in three sentences, per-dimension notes open with 这次看到的是 (no item tallies).');
    }
    if (HOME_V2_REQUESTED) {
      console.log(
        APP_MODE === 'full'
          ? '[SenXinKang Server] HOME_V2=1: parents land on the new home page (banner + three cards).'
          : '[SenXinKang Server] HOME_V2 is set but ignored: project B has no new home page (A only).'
      );
    }
    if (TRAINING_PLAN_REQUESTED) {
      console.log(
        TRAINING_PLAN
          ? '[SenXinKang Server] TRAINING_PLAN=1: home training opens with a training pass (training_passes); a pass also opens T2.'
          : '[SenXinKang Server] TRAINING_PLAN is set but ignored: project B has no home training (A only).'
      );
    }
    if (FITNESS_CONFIG) {
      console.log(`[SenXinKang Server] Online fitness is open (${new URL(FITNESS_CONFIG.h5Url).host}); prices ${FITNESS_PRICES ? 'set' : 'NOT set (cannot be bought)'}.`);
    }
    if (A_COMPANIES_REQUESTED) {
      console.log(
        A_COMPANIES
          ? '[SenXinKang Server] A_COMPANIES=1: project A has partner companies (entry slug sets the account owner, admin company scope).'
          : '[SenXinKang Server] A_COMPANIES is set but ignored: project B always has partner companies (A only).'
      );
    }
    if (SERVICE_RELATIONS) {
      console.log('[SenXinKang Server] SERVICE_RELATIONS=1: admin scope and entry links follow service relations (ADR-0020).');
    } else if (SERVICE_RELATIONS_SWITCH.notice) {
      console.log(SERVICE_RELATIONS_SWITCH.notice);
    }
    if (A_PHONE_IDENTITY_REQUESTED) {
      console.log(
        A_PHONE_IDENTITY
          ? '[SenXinKang Server] A_PHONE_IDENTITY=1: parent login finds the account by phone only (entry slug only sets the owner of new accounts).'
          : '[SenXinKang Server] A_PHONE_IDENTITY is set but ignored: project B keeps company + phone identity (A only).'
      );
    }
    if (MALL_V2_REQUESTED) {
      console.log(
        MALL_V2
          ? '[SenXinKang Server] MALL_V2=1: the mall, training pages and T1 report use the products managed in the admin centre (mall_products).'
          : '[SenXinKang Server] MALL_V2 is set but ignored: only project A has a mall.'
      );
    }
    if (LEGAL_DOCS_REQUESTED) {
      console.log(
        LEGAL_DOCS
          ? '[SenXinKang Server] LEGAL_DOCS=1: terms come from the admin editor (legal_documents) once saved.'
          : '[SenXinKang Server] LEGAL_DOCS is set but ignored: project B keeps the built-in terms (A only).'
      );
    }
    if (PROFIT_SHARING_REQUESTED) {
      console.log(
        PROFIT_SHARING
          ? `[SenXinKang Server] PROFIT_SHARING=1: orders whose partner has a registered receiver are flagged for WeChat profit sharing (cap ${PROFIT_SHARING_CONFIG.maxBp} bp, ${PROFIT_SHARING_CONFIG.delayDays} days after payment, ${PROFIT_SHARING_CONFIG.autoMinutes ? `every ${PROFIT_SHARING_CONFIG.autoMinutes} min` : 'manual only'}).`
          : '[SenXinKang Server] PROFIT_SHARING is set but ignored: project B has no paid orders to share (A only).'
      );
    }
    if (REVENUE_SPLIT_REQUESTED) {
      console.log(
        REVENUE_SPLIT
          ? `[SenXinKang Server] REVENUE_SPLIT=1: each order records its split (payments.split_snapshot); WeChat fee ${WECHAT_FEE_BP} bp.`
          : '[SenXinKang Server] REVENUE_SPLIT is set but ignored: project B has no paid orders to split (A only).'
      );
    }
    if (TEST_VIP_CODE || TEST_COUPON_CODE) {
      console.log(`[SenXinKang Server] Reusable test codes set: ${[TEST_VIP_CODE && 'TEST_VIP_CODE', TEST_COUPON_CODE && 'TEST_COUPON_CODE'].filter(Boolean).join(', ')} (anyone with the code gets access; remove to disable).`);
    }
    if (T2_COUPON_REQUESTED) {
      console.log(
        T2_COUPON
          ? '[SenXinKang Server] T2_COUPON=1: parents can claim one T2 coupon (coupon_codes); T2 orders use the discounted price.'
          : '[SenXinKang Server] T2_COUPON is set but ignored: project B has no T2 (A only).'
      );
    }
    if (HOME_MEDIA_REQUESTED) {
      console.log(
        HOME_MEDIA
          ? '[SenXinKang Server] HOME_MEDIA=1: splash and home carousel come from the admin uploads (home_media).'
          : '[SenXinKang Server] HOME_MEDIA is set but ignored: project B has no home page (A only).'
      );
    }
    if (T1_PAYWALL_REQUESTED) {
      console.log(T1_PAYWALL
        ? `[SenXinKang Server] T1 PAYWALL on: ${T1_PRICE_FEN} fen, WeChat ${T1_PAY_READY ? 'ready' : 'NOT configured (codes only)'}. Companies are charged only after being switched on in the admin.`
        : '[SenXinKang Server] T1_PAYWALL is set but ignored: only project B uses it.');
    }
    if (T1_PAY_LINK_REQUESTED) {
      console.log(!T1_PAY_LINK
        ? '[SenXinKang Server] T1_PAY_LINK is set but ignored: only project B uses it.'
        : T1_PAY_READY
          ? '[SenXinKang Server] T1 PAY LINK on: outside WeChat the paywall shows a QR code / payment link.'
          : '[SenXinKang Server] T1_PAY_LINK is on but WeChat Pay or the 服务号 authorization is not configured: no link is offered.');
    }
    if (B_HOME_MEDIA_REQUESTED) {
      console.log(
        B_HOME_MEDIA
          ? '[SenXinKang Server] B_HOME_MEDIA=1: T1 card picture, login picture and per-company ad banners come from the admin uploads (home_media).'
          : '[SenXinKang Server] B_HOME_MEDIA is set but ignored: only the screening product (project B) uses it.'
      );
    }
    if (REVIEW_LOGIN) {
      console.warn(
        `[SenXinKang Server] REVIEW LOGIN ACTIVE (REVIEW_LOGIN_*): phone ending ${REVIEW_LOGIN.phone.slice(-4)} gets a fixed code and no SMS. ` +
        'Meant for the WeChat Pay H5 review only: remove both lines once the review has passed.'
      );
    } else if (REVIEW_LOGIN_PARSED) {
      console.log('[SenXinKang Server] REVIEW_LOGIN_* is set but ignored: only project A uses it.');
    }
    if (DEMO_LOGIN_CODE) {
      console.warn(
        '[SenXinKang Server] DEMO LOGIN CODE ACTIVE (DEMO_LOGIN_CODE): no SMS is sent and a fixed code logs in any phone number. ' +
        'Allowed only because MYSQL_HOST is local (the demo box database).'
      );
    }
    // Say out loud whether the paywall is enforced. Memory mode lets every
    // tier-2/3 request through (see denyIfLocked) — fine for a demo box, a
    // silent giveaway on a production one.
    if (APP_MODE === 'full') {
      console.log(
        PAYWALL_FREE
          ? '[SenXinKang Server] FREE PERIOD (PAYWALL_FREE=1): no paywall — every logged-in parent is treated as having bought T2. Unset this once WeChat Pay is connected.'
          : PAYWALL_DEMO_OPEN
          ? '[SenXinKang Server] Paywall NOT enforced (PAYWALL_DEMO_OPEN=1): the wall still renders but tier-2/3 endpoints are open to anyone. Demo only — unset this before selling.'
          : mysqlDb.isConfigured()
            ? '[SenXinKang Server] Paywall ENFORCED — tier-2/3 requests require a matching unlock.'
            : '[SenXinKang Server] Paywall NOT enforced (no MYSQL_* configured): tier-2/3 endpoints are open to anyone. Demo mode only.'
      );
      console.log(
        wechatPayStatus.config
          ? `[SenXinKang Server] WeChat Pay configured (trade type: ${PAY_TRADE_TYPE}, callbacks verified by ${wechatPayStatus.config.verifyMode}).`
          : `[SenXinKang Server] WeChat Pay NOT configured — orders can be opened but not paid. Missing: ${wechatPayStatus.missing.join(', ')}`
      );
      if (alipayConfig || ALIPAY_REQUESTED) {
        console.log(
          APP_MODE !== 'full'
            ? '[SenXinKang Server] ALIPAY=1 has no effect: only project A takes payments.'
            : !alipayConfig
              ? `[SenXinKang Server] ALIPAY=1 but Alipay is NOT configured — parents only see WeChat Pay. Missing: ${alipayStatus.missing.join(', ')}`
              : `[SenXinKang Server] Alipay configured (${alipayConfig.gateway === alipay.ALIPAY_GATEWAY ? 'live' : 'SANDBOX'}); new Alipay orders: ${ALIPAY_ON ? 'on' : 'off (ALIPAY is not 1)'}.`
        );
      }
      // 平台證書模式：開機先下載一次，設定錯（私鑰、序列號、APIv3 密鑰）在日誌裡馬上看得到，不等第一筆付款
      if (platformCerts && !process.env.VITEST) {
        platformCerts
          .refresh()
          .then(() => console.log(`[SenXinKang Server] WeChat Pay platform certificates loaded: ${platformCerts.serials().join(', ')}`))
          .catch(err => console.error(`[SenXinKang Server] WeChat Pay platform certificates could not be downloaded: ${err.message}`));
      }
    }
  });
}

export { app };
