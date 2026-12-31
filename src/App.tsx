/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { Child, DimensionScore, MallOrder, AssessmentRecord, AssessmentStatus } from './types';
import { DIMENSIONS_DATA } from './data';
import { PRODUCT } from './productConfig';
import { STATUS_WORDING } from './utils/statusWording';
import { getOrCreateDeviceId } from './utils/deviceId';
import ChildProfileForm from './components/ChildProfileForm';
import DimensionGrid from './components/DimensionGrid';
import AnalysisReport from './components/AnalysisReport';
import T1Screening from './components/T1Screening';
import EditProfileModal from './components/EditProfileModal';
import AuthScreen from './components/AuthScreen';
import AgeBandDriftNotice from './components/AgeBandDriftNotice';
import PromoBanner from './components/PromoBanner';

/**
 * 專案 A 專屬的大型元件，改用 lazy 載入切成獨立 chunk。
 * 專案 B（VITE_APP_MODE=t1only）的流程止於聯繫專家，永遠不會走到這些畫面，
 * 因此瀏覽器不會下載這些 chunk。檔案仍存在於建置產物中，但不載入、不執行。
 * MotionVideoAssessment 由 AssessmentPanel 內部引用，會一併切出。
 */
const AssessmentPanel = lazy(() => import('./components/AssessmentPanel'));
const WearablesMall = lazy(() => import('./components/WearablesMall'));
const MallPage = lazy(() => import('./mall/MallPage'));
const LanguageSpecialAssessment = lazy(() => import('./components/LanguageSpecialAssessment'));
const SpecializedReportView = lazy(() => import('./components/SpecializedReportView'));
const Paywall = lazy(() => import('./components/Paywall'));
const PayReturnNotice = lazy(() => import('./components/PayReturnNotice'));
const T2Assessment = lazy(() => import('./components/T2Assessment'));
const T2Report = lazy(() => import('./components/T2Report'));
const TrainingPage = lazy(() => import('./components/training/TrainingPage'));
// 新版首頁（`HOME_V2`，issue #72）也只在 A：B 的 `PRODUCT.features.home` 是 false，永遠走不到。
const HomePage = lazy(() => import('./home/HomePage'));
const OfflineServicePage = lazy(() => import('./home/OfflineServicePage'));
// Ledo 版首頁（`PRODUCT.features.ledo`）：B 沒有首頁，A 的建置才會載入它。
const LedoHomePage = lazy(() => import('./home/LedoHomePage'));

/**
 * 手機上的導覽放在底部黑色那一條（Ledo 版），還是頁首的分頁（之前那一版）。
 * 1022 開著改回頁首分頁（使用者 2026-10-27：「黑色導覽鈕改為前版本再上面的那種」）；其他 Ledo 樣式照舊。
 */
const LEDO_TAB_BAR = PRODUCT.features.ledo && !PRODUCT.features.ui1022;
/**
 * 專案 A 1022 版的手機頁首：第一列平台名稱＋孩子按鈕、第二列四個分頁（2026-12-22）。
 * 之前孩子按鈕排在分頁後面，四個分頁佔滿一列就把它擠到第三列，頁首高 165px。B 只有兩個分頁，照舊兩列。
 */
const COMPACT_HEADER = PRODUCT.mode === 'full' && PRODUCT.features.ui1022;
import LedoDashboard from './components/ledo/LedoDashboard';
import OutOfRangeCard from './components/OutOfRangeCard';
import { useViewHistory } from './utils/viewHistory';
import SplashScreen from './home/SplashScreen';
import ServiceSwitchPrompt from './components/ServiceSwitchPrompt';
import { forgetServiceSwitch } from './serviceRelations/promptStore';
import CompanyBadge from './components/CompanyBadge';
import { openFitness, resumeFitness, setFitnessLoginHandler } from './fitness/launcher';
import TrainingPlanPage from './components/training/TrainingPlanPage';
import RedeemCodeForm from './components/training/RedeemCodeForm';
import AccountBinding from './components/AccountBinding';
import { useEmailLogin } from './utils/authConfig';
import { maybeSilentWechatOauth, startPayment } from './utils/wechatPayClient';
import { capturePayReturn } from './utils/payReturn';
import T1Paywall from './t1pay/T1Paywall';
import { takeT1PayResume, useT1Access } from './t1pay/access';
import { TRAINING_PLAN_PAGE } from './t2/trainingPlanCopy';
import { isInT1Range } from './t1Data';
import LedoReportLibrary from './components/ledo/LedoReportLibrary';

import LazyBoundary from './components/LazyBoundary';
import { useMall } from './mall/useMall';
import { generateSpecializedReportRecord } from './utils/reportUtils';
import { formatAge, refreshChildAge } from './utils/dateUtils';
import { ageBandDrift, latestAssessedAgeMonth } from './utils/ageBandDrift';
import { useToday } from './utils/useToday';
import { authFetch, setUnauthorizedHandler } from './utils/api';
import { getT2Access, isPaywallActive } from './utils/access';
import type { ServiceType } from './utils/serviceTypes';
import { DEFAULT_UNLOCK_PRICE_FEN } from './utils/price';
import { BeianFooter } from './components/BeianFooter';
import { BrandMark } from './components/BrandMark';
import LedoTabBar, { type NavItem } from './components/ledo/LedoTabBar';
import { DESKTOP_CHILD_BUTTON, DESKTOP_CHILD_MENU, DESKTOP_FRAME, DesktopContext, DesktopTopBar, type DesktopNextStep } from './desktop/DesktopShell';
import { DesktopLayoutScope, useDesktopWide } from './desktop/useDesktopLayout';
import { WORDING_1022 } from './wording1022';
import { LEDO_ART } from './components/ledo/ui';
import { HOME_COPY, openHomeCard, viewAfterLogin, readHomeV2Hint, writeHomeV2Hint, type HomeTarget } from './home/homeNav';
// 條款內文的唯一來源。登入頁（AuthScreen）渲染的是同一份 —— 見該檔說明。
import { ServiceTerms, PrivacyTerms, LegalFooterLine } from './components/LegalTerms';
import { WecomQrModal, expertBookingIsQr } from './components/WecomQr';
import {
  Activity, ShoppingBag, BarChart3, User, RefreshCw, 
  Heart, HeartHandshake, FileText, CheckCircle2, ListFilter,
  ChevronDown, Truck, Package, LogOut, ArrowRight, UserCheck,
  BookOpen, Award, Layers, ShieldCheck, ChevronRight, Sparkles, CalendarCheck, Loader2, Home, Gift,
} from 'lucide-react';
import { TRAINING_NAME, TRAINING_PAGE } from './t2/trainingCopy';
import { latestT1ReportFor } from './utils/reportResume';
import { readHandoffLink } from './handoff/fragment';
import { HANDOFF_INVITE, HANDOFF_LANDING } from './handoff/handoffCopy';
import { clearT1Draft } from './utils/t1Draft';
import { applyT2Verdicts, t2VerdictsFrom } from './t2/t2Verdicts';
import { trFor, useLang } from './i18n/lang';
import LangToggle from './i18n/LangToggle';
import { formatAgeIn, statusWordingIn } from './i18n/common';
import { dimensionNameIn } from './i18n/t1En';

/** App 的主畫面（`currentView`）。返回鍵的歷史記的就是這幾個名字（`useViewHistory`）。 */
const APP_VIEWS = ['home', 'offline_service', 'dashboard', 't1_screening', 'assessment', 'report', 'mall', 'language_special', 'specialized_report', 'paywall', 't2_assessment', 't2_report', 'training', 'training_plan'] as const;
type AppView = typeof APP_VIEWS[number];
function isAppView(v: string): v is AppView {
  return (APP_VIEWS as readonly string[]).includes(v);
}

export default function App() {
  // 雙語（`T1_BILINGUAL`）：開關關著 `lang` 一律是 'zh'，`tr` 回中文那一半 —— 畫面一字不變。
  const lang = useLang();
  const tr = trFor(lang);
  /** 孩子檔案，**照存下來的樣子**。上面的 `ageMonth` 是寫入當下的值，會過期。 */
  const [childProfile, setChildProfile] = useState<Child | null>(null);

  const today = useToday();

  /**
   * 畫面上的孩子 —— 實足月齡永遠是**算到今天**的。
   *
   * 存下來的 `ageMonth` 是寫入當下算出來的，放著就會過期，而它決定篩查出哪一段
   * 的題目。與其在每一條寫入路徑上記得重算一次（漏掉一條就沒有人會發現），不如
   * 讓它成為推導值：`childProfile` 或 `today` 一變，這裡就跟著變。
   *
   * 全App 只有這一個地方重算。篩查紀錄裡的 `child` **不經過這裡**：那是測評月齡，
   * 是那一次篩查的事實記錄，永不重算。
   */
  const child = useMemo(() => refreshChildAge(childProfile, today), [childProfile, today]);
  // 電腦版側欄（`VITE_DESKTOP_LAYOUT`，≥ 1024px）：只在有孩子檔案（登入後的工作台）時換外框；登入前照舊。
  const desktopWide = useDesktopWide();

  // Navigation: 'dashboard' | 't1_screening' | 'assessment' | 'report' | 'mall' | 'language_special' | 'specialized_report' | 'paywall' | 't2_assessment' | 't2_report'
  /**
   * 新版首頁（客戶 10/17 第 4 項，issue #72，規格 docs/specs/client-changes-2026-10-17.md §5）。
   * `homeConfigOn`：伺服器說 `HOME_V2` 開了沒（`GET /api/home/config`）；回來之前先照這台裝置上次記的（`readHomeV2Hint`）。
   * 開關關著（或 B）`homeV2` 一直是 false，下面每一處新畫面都包在它後面 —— 畫面一行不動。
   */
  const [homeConfigOn, setHomeConfigOn] = useState<boolean>(() => PRODUCT.features.home && readHomeV2Hint());
  /** 家長在首頁開關問到之前自己按過「评估面板」：問到之後不把他換回首頁。 */
  const dashboardChosenRef = useRef(false);
  const homeV2 = PRODUCT.features.home && homeConfigOn;
  /** 商城商品（`MALL_V2`）：開著時原來的商城、假訂單都不出現；有啟用中的商品，導覽列才有「商城」。 */
  const mall = useMall();
  /** A 開了合作公司（`A_COMPANIES`，#90）：頁首要畫家長歸屬那家的徽章。由同一支 `/api/home/config` 帶回來。 */
  const [companiesOn, setCompaniesOn] = useState(false);
  /** 跨站免登入（`SSO_SECRET`，2026-12-25）：首頁「心理情绪」的連結要不要先換碼。同一支端點帶回來，關著沒有這一欄。 */
  const [ssoOn, setSsoOn] = useState(false);
  /** 未登入時：開關開著先給首頁；點了卡或「登录／注册」才是登入頁。 */
  const [homeLoginOpen, setHomeLoginOpen] = useState(false);
  /** 未登入點的那張卡：登入後帶過去（`viewAfterLogin`）。 */
  const [pendingHomeTarget, setPendingHomeTarget] = useState<HomeTarget | null>(null);
  const [currentView, setCurrentView] = useState<AppView>(() => (homeV2 ? 'home' : 'dashboard'));
  // 1022（issue #86）：換主畫面推一格歷史，返回鍵（含微信左上角）回上一個主畫面。
  useViewHistory(currentView, setCurrentView, isAppView, PRODUCT.features.ui1022);
  /**
   * 換頁回到頂端：以前沿用上一頁的捲動位置，建完檔到首頁時「早上好」被固定頁首蓋住、T1 題卡的返回鈕被蓋掉一半
   * （2026-11-10 實際走一遍清單第 13 條）。layout effect 跑在子元件的 effect／計時器之前，
   * 報告頁「捲到 T2 卡」（`focusT2`，setTimeout）之類的捲動照樣在它之後生效。
   */
  const firstViewRef = useRef(true);
  React.useLayoutEffect(() => {
    if (firstViewRef.current) { firstViewRef.current = false; return; }
    window.scrollTo(0, 0);
  }, [currentView]);
  // T2 報告頁（票 #61）是從作答清單的「生成报告」還是「查看上次的报告」進來的：前者一進去就打 POST。
  const [t2ReportGenerate, setT2ReportGenerate] = useState(false);
  // 從報告頁的歷次清單打開的那一份深度評估報告（客戶 12/24）；null＝從作答清單進來，看最新的。
  const [t2ReportId, setT2ReportId] = useState<number | null>(null);
  
  const [selectedDimensionId, setSelectedDimensionId] = useState<string | null>(null);
  
  // Scoring record states (save inside localStorage on update for persistence!)
  const [completedScores, setCompletedScores] = useState<DimensionScore[]>([]);
  
  // Orders states (save inside localStorage)
  const [orders, setOrders] = useState<MallOrder[]>([]);

  // Assessment reports history
  const [reportHistory, setReportHistory] = useState<AssessmentRecord[]>([]);

  // For viewing historical reports in detail
  const [activeSpecializedRecordId, setActiveSpecializedRecordId] = useState<string | null>(null);
  const [activeT1Record, setActiveT1Record] = useState<AssessmentRecord | null>(null);
  const [viewingLiveT1, setViewingLiveT1] = useState(false);
  /** 即時 T1 報告一開就生成 —— 只有面板的「生成全维 AI 深度评估报告」會設成 true，其他入口一律 false。 */
  const [t1ReportGenerate, setT1ReportGenerate] = useState(false);
  /**
   * 1022（ADR-0014）：剛交卷、要生成**新的一份**。重做 T1 答得跟上次一模一樣時，`liveReportResume` 會接上舊的那一份
   * 而不生成 —— 交卷即生成的意思是每交一次就多一份，所以這一次不接舊的。其他進報告頁的路都會把它清掉。
   */
  const [freshT1Report, setFreshT1Report] = useState(false);
  /** 付費（或跳過付費）回到即時 T1 報告時捲到 T2 入口卡；其他入口一律 false。 */
  const [focusT2, setFocusT2] = useState(false);
  // 專案 B 從維度卡片進報告時，要求報告頁捲到專家預約區塊。
  // 從導覽列或「查看報告」進來時為 false，維持原本停在頁首的行為。
  const [focusBooking, setFocusBooking] = useState(false);
  // T2 報告頁（票 #61）導向四種服務時要預選那一種：預約表在 T1 報告頁裡，所以帶著類型過去開。
  const [focusBookingService, setFocusBookingService] = useState<ServiceType | null>(null);

  // Dropdown visibility for customer info & order details
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);

  // Profile editing modal open/close
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  /**
   * 畫面上顯示的那一個帳號 —— 手機號或（舊帳號的）電子郵件。
   *
   * **只是一個標籤，不是識別鍵。** 讀寫孩子檔案與分數認的是通行證裡的使用者
   * id（見 `authHeaders`）；這個值換成手機號時，資料層一個字都不必動。
   *
   * localStorage 的鍵仍是 `senxinkang_user_email`：改掉它會讓每一位已登入的
   * 家長在下次開啟時被登出，而它只是一個鍵名。
   */
  const [userIdentity, setUserIdentity] = useState<string | null>(() => localStorage.getItem('senxinkang_user_email'));
  // 電腦版外框只給登入後、有孩子檔案的家長：通行證過期（`sessionNotice`）時孩子檔案可能還在，那時畫的是登入頁，不該套外框。
  const desktopLayout = desktopWide && Boolean(child) && Boolean(userIdentity);
  const [authToken, setAuthToken] = useState<string | null>(() => localStorage.getItem('senxinkang_token'));
  // 邮箱登入（ADR-0023，伺服器 `EMAIL_LOGIN`）：開著時個人中心多「登录方式」那一格（綁定邮箱／手機號）。
  const emailLoginOn = useEmailLogin();

  // ── 付費解鎖狀態 ──
  // 存取權的唯一真實來源是後端（`GET /api/unlocks`），這裡存的只是畫面用的快取。
  // 真正的閘門在 server.ts 的 denyIfT2Locked —— 前端擋畫面、後端擋資料。
  /**
   * 這位家長有沒有**整份 T2** 的權益；`null` 代表尚未查到（判斷上等同未解鎖）。
   *
   * 是一個布林而不是一份維度清單，因為 T2 整份買一次（票 #45）——
   * 「買了哪幾個維度」這個問題在 T2 這一層不存在。
   */
  const [t2Unlocked, setT2Unlocked] = useState<boolean | null>(null);
  /** 後端是否有持久層可承載購買；`null` 代表尚未確定，一律當作付費牆會執行。 */
  const [unlocksAvailable, setUnlocksAvailable] = useState<boolean | null>(null);
  // 免費期間（伺服器 `PAYWALL_FREE`，`/api/unlocks` 回 `free: true`）：權益照開，但 T1 報告上的 T2 卡仍畫價錢當參考（使用者 2026-10-11）
  const [t2FreePeriod, setT2FreePeriod] = useState(false);
  /** 可以選支付寶付款（伺服器 `ALIPAY`，`/api/unlocks` 回 `alipay: true`）。 */
  const [alipayOn, setAlipayOn] = useState(false);
  /** 剛從支付寶付完回來的那張單（網址的 `pay_order`）：頁面上方確認付款結果。 */
  const [payReturnOrder, setPayReturnOrder] = useState<string | null>(() => (PRODUCT.features.paywall ? capturePayReturn() : null));
  /** 居家訓練使用權（伺服器 `TRAINING_PLAN`，#91）：`null`＝這個部署沒有這回事（或還沒查到）。 */
  /** 最新的評估結果是治療師代填的（#112）：登入後直接到居家訓練。 */
  const [proxyFilled, setProxyFilled] = useState(false);
  const proxyLandedRef = useRef(false);
  /** 兌換或付款成功之後重讀一次 `/api/unlocks`（#110）。 */
  const [unlocksNonce, setUnlocksNonce] = useState(0);
  /** 個人中心的兌換碼（2026-11-03）：展開了沒、兌換成功到哪一天。 */
  const [profileRedeemOpen, setProfileRedeemOpen] = useState(false);
  const [profileRedeemedTo, setProfileRedeemedTo] = useState<string | null>(null);
  const [trainingPass, setTrainingPass] = useState<{ active: boolean; endsOn: string | null; lastEndsOn: string | null } | null>(null);
  /** 單價（分）。以後端回傳為準，前端不自己寫死金額。 */
  const [unlockPriceFen, setUnlockPriceFen] = useState<number>(DEFAULT_UNLOCK_PRICE_FEN);
  /**
   * 家長被付費牆攔下來之前正要去的地方。解鎖之後把他送回那裡，
   * 而不是丟回總覽讓他自己再找一次。
   */
  const [paywallReturn, setPaywallReturn] = useState<
    | { dimensionId: string; target: 'assessment' | 'language_special' }
    // 整份 T2 的入口（票 #56）：買的是整份，沒有維度可回；解鎖後回到即時 T1 報告，入口就在那裡。
    | { target: 't2' }
    | null
  >(null);

  const [dbConfigured, setDbConfigured] = useState<boolean | null>(null);
  const [dbEnvId, setDbEnvId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  /**
   * 給家長看的一句話，登入頁上方那條橫幅。
   *
   * 與 `syncError` 分開，因為兩者的可見度不是同一件事：`syncError` 畫成頁首
   * 一個 9px 的「⚠️ 同步失败」，訊息本體藏在 `title` 裡 —— 共用 iPad 上沒有
   * 滑鼠，那句話等於不存在。而「你被登出了」是家長必須讀到才知道要重新登入的。
   */
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  /** 1022：「预约专家」改成企業微信二維碼，在哪一頁按就在哪一頁出（`expertBookingIsQr`）。 */
  const [showWecomQr, setShowWecomQr] = useState(false);

  /**
   * B→A 交接的落地（ADR-0009、docs/specs/b-to-a-handoff.md §5）：B 的家長按了「到 A 做深度評估」
   * （`/handoff#code=…`），或點了後台發的邀請簡訊（`/handoff#invite=…`）。只有 A 接收；開頁那一刻讀一次，
   * 之後網址就換成 `/`。
   *
   * 簡訊那一條先停在同意畫面（`confirm`），家長按下才兌換；按鈕那一條在 B 已經同意過，直接兌換。
   * 兌換期間整個主畫面換成「正在把筛查结果带过来…」—— 不先畫這台裝置上舊的登入狀態，
   * 否則家長會先看到別人的（或上一次的）孩子閃一下。
   */
  const [handoffLink] = useState(() =>
    PRODUCT.features.handoff === 'receive' ? readHandoffLink(window.location.pathname, window.location.hash) : null,
  );
  const [handoffStage, setHandoffStage] = useState<'confirm' | 'redeeming' | null>(() =>
    handoffLink === null ? null : handoffLink.via === 'invite' ? 'confirm' : 'redeeming',
  );
  // StrictMode 會把掛載的 effect 跑兩次；交接碼是一次性的，第二次兌換一定失敗，會把第一次的成功蓋掉。
  const handoffStartedRef = useRef(false);
  const [showServiceModal, setShowServiceModal] = useState(false);

  // authHeaders 已移到 src/utils/api.ts —— 深度評估端點現在也要帶 token，
  // 而呼叫它們的元件在別的檔案裡，各拼各的標頭遲早會漏掉一個。

  /**
   * 把這台裝置上的登入痕跡與本機快取一併清掉。
   *
   * 登出與「通行證已經不算數了」共用同一段 —— 兩者留下的狀態必須一模一樣，
   * 否則其中一條路會留下半個登入。
   *
   * 連本機的孩子檔案一起清，是因為它已經沒有主人了：留著的話，下一個在這台
   * iPad 上登入的人會把前一個孩子的檔案同步到自己的帳號下（伺服器那一份是空的
   * 時候，這支程式會把本機這一份送上去）。合作公司的 iPad 是共用的。
   */
  const clearLocalSession = () => {
    setChildProfile(null);
    setCompletedScores([]);
    setOrders([]);
    setReportHistory([]);
    syncBase.current = { revision: null, reportIds: [] };
    setUserIdentity(null);
    setAuthToken(null);
    forgetServiceSwitch();

    localStorage.removeItem('senxinkang_child');
    localStorage.removeItem('senxinkang_scores');
    localStorage.removeItem('senxinkang_orders');
    localStorage.removeItem('senxinkang_history');
    localStorage.removeItem('senxinkang_user_email');
    localStorage.removeItem('senxinkang_token');
    localStorage.removeItem('senxinkang_device_id');
    clearT1Draft();
  };

  /**
   * 伺服器說這張通行證不算數（401）。**這件事必須看得見。**
   *
   * 畫面上「已登入」是 localStorage 裡的一個字串撐著的，而同步認的是通行證。
   * 兩者分家時（token 過期、或那是一張舊格式的通行證），家長會對著自己的孩子
   * 檔案做完一整份篩查，而每一次保存都被退回 —— 靜靜地退回，因為讀取那條路
   * 原本連狀態碼都沒看。#27 之後更沒有退路：電子郵件登入不在了，而他不會自己
   * 想到要按登出。
   */
  const handleSessionExpired = () => {
    clearLocalSession();
    setSyncError(null);
    setSessionNotice(tr('登录状态已失效，请重新登录。您已完成的评估已保存在云端，重新登录后即可看到。', "You've been logged out. Please log in again. Your completed screenings are saved in the cloud and will be here when you do."));
    setCurrentView('dashboard');
    // 新版首頁開著時：那句話叫他重新登入，就直接給登入頁，不先停首頁。
    setHomeLoginOpen(true);
  };

  /**
   * 401 只在 `authFetch` 裡認一次，所以每一支帶通行證的請求都算數 ——
   * 不只是這個檔案裡的四支。掛載時登記一次就夠：`handleSessionExpired`
   * 只呼叫 setState，而那些函式的身分在整個生命週期裡不變。
   */
  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired);
    return () => setUnauthorizedHandler(null);
  }, []);

  /**
   * 上次從伺服器讀到（或存成功）的版本，與那時有的報告 id（`src/utils/syncMerge.ts`）：存檔時帶回去，
   * 伺服器發現這個分頁不是最新的就合併、不整份蓋掉，並把合好的那一份回來。
   */
  const syncBase = useRef<{ revision: number | null; reportIds: string[] }>({ revision: null, reportIds: [] });
  const rememberSyncBase = (revision: unknown, history: AssessmentRecord[]) => {
    syncBase.current = { revision: typeof revision === 'number' ? revision : null, reportIds: history.map(r => r.id) };
  };

  // Helper to sync state to cloud
  const syncToCloud = async (
    currentChild: Child | null,
    currentScores: DimensionScore[],
    currentOrders: MallOrder[],
    currentHistory: AssessmentRecord[]
  ) => {
    const deviceId = getOrCreateDeviceId();
    try {
      setSyncing(true);
      // 不送任何識別欄位 —— 家長是誰由 `authHeaders()` 帶的通行證決定。
      // 客戶端送上來的識別鍵不是身分，伺服器也不再看它。
      const resp = await authFetch('/api/db/save', {
        method: 'POST',
        body: JSON.stringify({
          deviceId,
          child: currentChild,
          completedScores: currentScores,
          orders: currentOrders,
          reportHistory: currentHistory,
          ...(syncBase.current.revision !== null ? { baseRevision: syncBase.current.revision, baseReportIds: syncBase.current.reportIds } : {}),
        })
      });
      // 401 的處置已經在 `authFetch` 裡發生（登出並回登入頁）。這裡只是不要
      // 再把它畫成一次同步失敗 —— 家長看到的該是「請重新登入」那一句。
      if (resp.status === 401) return;
      if (!resp.ok) {
        throw new Error(`Sync failed with status ${resp.status}`);
      }
      const ct = resp.headers.get('content-type');
      if (!ct || !ct.includes('application/json')) {
        throw new Error(tr('服务器响应格式不正确(期望JSON格式)', 'The server response was not in the expected format.'));
      }
      const data = await resp.json();
      if (data.success) {
        setSyncError(null);
        // 伺服器合併過（這個分頁不是最新的）：照合好的那一份換掉畫面與本機的。
        const m = data.merged;
        const history: AssessmentRecord[] = m && Array.isArray(m.reportHistory) ? m.reportHistory : currentHistory;
        if (m) {
          setChildProfile(m.child ?? null);
          setCompletedScores(m.completedScores || []);
          setOrders(m.orders || []);
          setReportHistory(history);
          if (m.child) localStorage.setItem('senxinkang_child', JSON.stringify(m.child));
          localStorage.setItem('senxinkang_scores', JSON.stringify(m.completedScores || []));
          localStorage.setItem('senxinkang_orders', JSON.stringify(m.orders || []));
          localStorage.setItem('senxinkang_history', JSON.stringify(history));
        }
        if (typeof data.revision === 'number') rememberSyncBase(data.revision, history);
      }
    } catch (err: any) {
      console.warn('Sync Error:', err.message);
      setSyncError(err.message || tr('网络连接异常', 'Network error'));
    } finally {
      setSyncing(false);
    }
  };

  /**
   * 分頁標題。`index.html` 是兩個建置共用的同一份靜態檔，裡面的 `<title>`
   * 沒辦法依 VITE_APP_MODE 分歧，所以改在執行期設定 —— 專案 B 的分頁上
   * 不該出現「森心康」。
   */
  useEffect(() => {
    document.title = lang === 'en' ? PRODUCT.brand.headerTitleEn : PRODUCT.brand.documentTitle;
  }, [lang]);

  /**
   * 新版首頁開了沒（只有 A 問；B 沒有這支端點）。讀不到當成關著 —— 關著就是現在的畫面。
   * 開著而且還停在預設的評估面板（剛開頁、還沒走去別處）就換到首頁；改成關著時離開首頁那兩頁。
   */
  useEffect(() => {
    if (!PRODUCT.features.home) return;
    let cancelled = false;
    (async () => {
      let on = false;
      try {
        const resp = await fetch('/api/home/config');
        const ct = resp.headers.get('content-type');
        if (resp.ok && ct && ct.includes('application/json')) {
          const body = await resp.json();
          on = body?.enabled === true;
          if (!cancelled) setCompaniesOn(body?.companies === true);
          if (!cancelled) setSsoOn(body?.sso === true);
        }
      } catch {
        // 網路斷了：當成關著。
      }
      if (cancelled) return;
      writeHomeV2Hint(on);
      setHomeConfigOn(on);
      // 停在評估面板只因為還沒問到開關時才換成首頁；家長自己按了「评估面板」就不搶回來。
      setCurrentView(v => (on ? (v === 'dashboard' && !dashboardChosenRef.current ? 'home' : v) : v === 'home' || v === 'offline_service' ? 'dashboard' : v));
    })();
    return () => { cancelled = true; };
  }, []);

  /** 首頁的卡片：已登入直接去；未登入先到登入頁，登入後帶過去（`handleAuthSuccess`）。 */
  const openHomeTarget = (target: HomeTarget) => {
    const step = openHomeCard(target, Boolean(userIdentity));
    if ('login' in step) {
      setPendingHomeTarget(step.after);
      setHomeLoginOpen(true);
      return;
    }
    // 1022 首頁的 T2 卡（簡報 11/03 第 13 頁，使用者 2026-11-06）：做過 T1 → 即時報告上的 T2 購買區；
    // 還沒做 → 先到評估面板做 T1。T1 卡照舊到評估面板（做過的在那裡重新評估）。
    if (step.view === 't2') {
      if (completedScores.some(s => s.tierId === 'T1')) goToT2Entrance();
      else { setCurrentView('dashboard'); setSelectedDimensionId(null); }
      return;
    }
    // 訓練計劃（`TRAINING_PLAN`，#110）：沒有有效使用權的家長點「线上家庭个性化训练」先到方案頁。
    // 1022（簡報 11/03 第 13 頁，使用者 2026-11-06）：首頁那張卡一律先到方案頁（一／三／六個月＋VIP 兌換）；已開通的在方案頁上直接進去。
    // 已開通的直接進訓練頁（2026-11-17：卡上已經寫「已开通，开始线上家庭训练」，不再繞方案頁）；沒開通的照舊先到方案頁。
    setCurrentView(step.view === 'training' && trainingPass !== null && !trainingPass.active ? 'training_plan' : step.view);
    setSelectedDimensionId(null);
  };

  /** 頁首的「登录／注册」：純驗證碼登入沒有另外的註冊，兩顆都到同一個登入頁；登入後停首頁。 */
  const openHomeLogin = () => {
    setPendingHomeTarget(null);
    setHomeLoginOpen(true);
  };

  // 線上體適能（只在專案 A，`src/fitness/launcher.ts`）：沒登入按「开通」就到登入頁；登入好了接著打開方案。
  useEffect(() => {
    setFitnessLoginHandler(openHomeLogin);
    return () => setFitnessLoginHandler(null);
  }, []);
  useEffect(() => {
    if (userIdentity) resumeFitness();
  }, [userIdentity]);

  // Load from local storage and sync with Cloud Database on mount
  useEffect(() => {
    let localChild: Child | null = null;
    let localScores: DimensionScore[] = [];
    let localOrders: MallOrder[] = [];
    let localHistory: AssessmentRecord[] = [];

    // 1. Initial hydration from localStorage (instant rendering)
    //
    // 交接落地時先不做：兌換成功會整份換掉，先畫出來的是這台裝置上上一位家長的孩子（頁首會閃一下）。
    const hydrateLocal = () => {
      try {
        const storedChild = localStorage.getItem('senxinkang_child');
        if (storedChild) {
          localChild = JSON.parse(storedChild);
          setChildProfile(localChild);
        }

        const storedScores = localStorage.getItem('senxinkang_scores');
        if (storedScores) {
          localScores = JSON.parse(storedScores);
          setCompletedScores(localScores);
        }

        const storedOrders = localStorage.getItem('senxinkang_orders');
        if (storedOrders) {
          localOrders = JSON.parse(storedOrders);
          setOrders(localOrders);
        }

        const storedHistory = localStorage.getItem('senxinkang_history');
        if (storedHistory) {
          localHistory = JSON.parse(storedHistory);
          setReportHistory(localHistory);
        }
      } catch (e) {
        console.error('Error hydrating state from localStorage:', e);
      }
    };

    // 2. Fetch connection status & sync with Database
    //
    // `statusOnly`：交接剛登入完（資料由兌換的回應帶來），只讀連線狀態，不再讀一次家長資料。
    const initCloudSync = async (statusOnly = false) => {
      try {
        const statusResp = await fetch('/api/db/status');
        if (!statusResp.ok) return;
        const statusCt = statusResp.headers.get('content-type');
        if (!statusCt || !statusCt.includes('application/json')) return;
        const statusData = await statusResp.json();
        
        setDbConfigured(statusData.configured);
        setDbEnvId(statusData.envId);
        if (statusOnly) return;

        const activeToken = localStorage.getItem('senxinkang_token');
        const deviceId = getOrCreateDeviceId();
        // 有通行證就讀自己的那一份（識別鍵在通行證裡，不放進網址）；沒有才讀
        // 裝置紀錄。兩者不併送 —— 帶著過期的通行證卻附上 deviceId，伺服器就得
        // 在「你是誰」與「這台裝置上有什麼」之間挑一個，而挑錯的那一次會把別的
        // 孩子的檔案端到已登入的家長面前。
        const loadUrl = activeToken ? '/api/db/load' : `/api/db/load?deviceId=${deviceId}`;

        const loadResp = await authFetch(loadUrl);
        // 通行證不算數就地了結，不要繼續用一個伺服器不認得的身分跑下去 ——
        // 底下那條「伺服器是空的就把本機這一份送上去」的路會一路撞到同一個
        // 401。登出本身已經由 `authFetch` 做掉了，這裡只負責停下來。
        if (loadResp.status === 401) return;
        if (!loadResp.ok) return;
        const loadCt = loadResp.headers.get('content-type');
        if (!loadCt || !loadCt.includes('application/json')) return;
        const loadData = await loadResp.json();

        if (loadData.source === 'mysql' || loadData.source === 'memory') {
          if (loadData.child || loadData.completedScores?.length > 0) {
            // Server has data: sync to client and localStorage
            setChildProfile(loadData.child);
            setCompletedScores(loadData.completedScores || []);
            setOrders(loadData.orders || []);
            setReportHistory(loadData.reportHistory || []);
            rememberSyncBase(loadData.revision, loadData.reportHistory || []);

            if (loadData.child) {
              localStorage.setItem('senxinkang_child', JSON.stringify(loadData.child));
            } else {
              localStorage.removeItem('senxinkang_child');
            }
            localStorage.setItem('senxinkang_scores', JSON.stringify(loadData.completedScores || []));
            localStorage.setItem('senxinkang_orders', JSON.stringify(loadData.orders || []));
            localStorage.setItem('senxinkang_history', JSON.stringify(loadData.reportHistory || []));
          } else if (localChild || localScores.length > 0) {
            // Server is empty but client has local data: sync local data up.
            // 走 `syncToCloud` 而不是自己再拼一次請求 —— 手拼的那一份沒有狀態碼
            // 檢查、沒有 401 處置、失敗也不會留下任何痕跡，而它送的是家長目前
            // 唯一的一份資料。
            await syncToCloud(localChild, localScores, localOrders, localHistory);
          }
        }
      } catch (err) {
        console.warn('Failed to synchronize with database on load:', err);
        setSyncing(false);
      }
    };

    // B→A 交接：先兌換，成功就是登入（覆蓋這台裝置上原本的狀態）；失敗才照一般開頁讀資料 ——
    // 這台裝置上本來登入著的 A 家長不因為一條不能用的連結被登出。簡訊那一條先等家長在同意畫面按下
    // （`acceptHandoffInvite`），這裡只讀連線狀態。
    if (handoffLink) {
      if (handoffStartedRef.current) return;
      handoffStartedRef.current = true;
      // 碼不留在網址列、瀏覽紀錄與之後的 Referer 裡（還要用的那一份在 state 裡）。
      window.history.replaceState(null, '', '/');
      if (handoffLink.via === 'invite') {
        initCloudSync(true);
        return;
      }
      redeemHandoff(handoffLink.code).then(ok => {
        if (!ok) hydrateLocal();
        initCloudSync(ok);
      });
      return;
    }

    hydrateLocal();
    initCloudSync();
  }, []);

  /**
   * 讀取已解鎖的維度。登入狀態改變就重讀 —— 換帳號後沿用上一個帳號的權益，
   * 就是把付費內容送給下一個登入的人。
   *
   * 專案 B 不發這個請求：`/api/unlocks` 註冊在 `paidOnly` 上，B 的伺服器
   * 根本沒有這條路由。
   */
  useEffect(() => {
    if (!PRODUCT.features.paywall) return;
    if (!userIdentity) {
      setT2Unlocked(null);
      setUnlocksAvailable(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const resp = await authFetch('/api/unlocks');
        const ct = resp.headers.get('content-type');
        if (!resp.ok || !ct || !ct.includes('application/json')) return;
        const data = await resp.json();
        if (cancelled) return;
        // 回應裡的 `dimensionIds` 是 T3 的（每個維度各買一次），這裡不讀 ——
        // 把兩種權益混成一份清單，正是「買了一個維度就打開整份 T2」的走法。
        setT2Unlocked(data.t2 === true);
        setUnlocksAvailable(data.available === true);
        setT2FreePeriod(data.free === true);
        setAlipayOn(data.alipay === true);
        setProxyFilled(data.proxyFilled === true);
        setTrainingPass(
          data.trainingPass && typeof data.trainingPass.active === 'boolean'
            ? {
                active: data.trainingPass.active,
                endsOn: typeof data.trainingPass.endsOn === 'string' ? data.trainingPass.endsOn : null,
                lastEndsOn: typeof data.trainingPass.lastEndsOn === 'string' ? data.trainingPass.lastEndsOn : null,
              }
            : null,
        );
        if (typeof data.priceFen === 'number' && data.priceFen > 0) setUnlockPriceFen(data.priceFen);
      } catch (err) {
        // 保持 null（尚未確定）—— 讀不到權益時 fail-closed，不樂觀放行。
        console.warn('Failed to load T2 entitlement:', err);
      }
    })();
    return () => { cancelled = true; };
  }, [userIdentity, authToken, unlocksNonce]);

  /**
   * 做過 T2 的方面，評估面板與首頁概況改照 T2 的判定（`src/t2/t2Verdicts.ts`，2026-11-10 實際走一遍清單第 5 條）。
   * 回到首頁或面板時重讀一次：剛生成完 T2 報告回來就是新的。讀不到（沒報告 404、沒解鎖 403、斷線）就照 T1。
   */
  const [t2Verdicts, setT2Verdicts] = useState<Record<string, AssessmentStatus>>({});
  const onPanelOrHome = currentView === 'home' || currentView === 'dashboard';
  useEffect(() => {
    if (!authToken) { setT2Verdicts({}); return; }
    if (!PRODUCT.features.ui1022 || !PRODUCT.features.tier2And3 || !onPanelOrHome) return;
    let cancelled = false;
    authFetch('/api/t2/findings/latest')
      .then(async resp => {
        const data = resp.ok ? await resp.json() : null;
        if (!cancelled) setT2Verdicts(t2VerdictsFrom(data?.findings));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authToken, onPanelOrHome]);
  const t1Access = useT1Access(authToken);
  const panelScores = useMemo(() => applyT2Verdicts(completedScores, t2Verdicts), [completedScores, t2Verdicts]);

  /**
   * 在微信裡付款（JSAPI，2026-11-08）要家長的 openid：權益讀到了、不是免費期、在微信裡、伺服器開了 JSAPI、
   * 還沒授權過 → 先靜默走一次服務號授權（snsapi_base，看不到同意畫面），之後按付款不必再跳一次。
   * 一個分頁只試一次；伺服器沒開 JSAPI 時 status 回 enabled:false，什麼都不做。
   * 只在首頁／總覽這兩個落地畫面走：整頁導去微信再回來，記憶體裡的畫面狀態（作答到一半、預約表）會不見；
   * 家長已經在別的畫面就不打斷，等按付款時伺服器要了再走（OPENID_REQUIRED）。
   */
  const onLandingView = currentView === 'home' || currentView === 'dashboard';
  useEffect(() => {
    if (!PRODUCT.features.paywall || !userIdentity || t2Unlocked === null || t2FreePeriod || !onLandingView) return;
    void maybeSilentWechatOauth();
  }, [userIdentity, t2Unlocked, t2FreePeriod, onLandingView]);

  /**
   * 進入某維度的深度評估，未解鎖則先過付費牆。
   *
   * 檢查的是**整份 T2 的權益**，不是這一個維度 —— 家長買的是一份，
   * 九個維度的深度評估不再各賣各的（票 #45）。
   *
   * `target` 讓語言專項走同一道檢查 —— 它是語言維度的深度評估內容，
   * 另開一條不檢查的路等於在付費牆旁邊挖一個洞。
   */
  const enterDimension = (dimensionId: string, target: 'assessment' | 'language_special' = 'assessment') => {
    const access = getT2Access({
      paywallEnabled: PRODUCT.features.paywall,
      unlocksAvailable,
      isLoggedIn: Boolean(userIdentity),
      t2Unlocked,
    });
    // locked 與 demo 去的是同一個畫面，但結果相反：前者過不去，後者可以略過。
    // 略過的入口只在 demo 下渲染，所以資料庫一接上它就消失。
    if (access === 'locked' || access === 'demo') {
      setPaywallReturn({ dimensionId, target });
      setCurrentView('paywall');
      return;
    }
    // needs_login 時整個畫面本來就會是 AuthScreen（main 區塊以 userIdentity 判斷），
    // 這裡不另做導向。
    if (target === 'language_special') {
      setCurrentView('language_special');
      return;
    }
    setSelectedDimensionId(dimensionId);
    setCurrentView('assessment');
  };

  /**
   * T1 報告上的 T2 入口（票 #56、#58）。同一道存取檢查：未解鎖進付費牆（解鎖後送回報告，
   * 入口以已解鎖的樣子重畫）；已解鎖進逐支作答（`T2Assessment`）。入口上按「解鎖」與
   * 「開始作答」走的是同一支 —— 入口自己依 access 決定顯示哪一顆，這裡不重複判斷。
   */
  const enterT2 = () => {
    const access = getT2Access({
      paywallEnabled: PRODUCT.features.paywall,
      unlocksAvailable,
      isLoggedIn: Boolean(userIdentity),
      t2Unlocked,
    });
    if (access === 'locked' || access === 'demo') {
      setPaywallReturn({ target: 't2' });
      setCurrentView('paywall');
      return;
    }
    if (access === 'open') setCurrentView('t2_assessment');
  };

  // Handler for successful authentication (registration or login)
  //
  // `identity` 是拿來顯示的標籤（手機號，或舊帳號的電子郵件），不是識別鍵 ——
  // 識別鍵在 `token` 裡，而那是唯一被伺服器採信的東西。
  const handleAuthSuccess = (
    identity: string,
    token: string | null,
    cloudChild: Child | null,
    cloudScores: DimensionScore[],
    cloudOrders: MallOrder[],
    cloudHistory: AssessmentRecord[]
  ) => {
    setUserIdentity(identity);
    setSessionNotice(null);
    localStorage.setItem('senxinkang_user_email', identity);
    setAuthToken(token);
    if (token) {
      localStorage.setItem('senxinkang_token', token);
    } else {
      localStorage.removeItem('senxinkang_token');
    }

    // Update child profile, assessment scores, orders, and reports in state
    setChildProfile(cloudChild);
    setCompletedScores(cloudScores);
    setOrders(cloudOrders);
    setReportHistory(cloudHistory);
    // 登入回來的資料沒帶版本：第一次存檔照舊整份存，存完伺服器回版本，之後才比。
    rememberSyncBase(null, cloudHistory);

    // Save locally
    if (cloudChild) {
      localStorage.setItem('senxinkang_child', JSON.stringify(cloudChild));
    } else {
      localStorage.removeItem('senxinkang_child');
    }
    localStorage.setItem('senxinkang_scores', JSON.stringify(cloudScores));
    localStorage.setItem('senxinkang_orders', JSON.stringify(cloudOrders));
    localStorage.setItem('senxinkang_history', JSON.stringify(cloudHistory));

    // Send back to dashboard dashboard —— 新版首頁開著時停首頁，或帶到未登入時點的那張卡（`viewAfterLogin`；關著就是 dashboard）。
    setCurrentView(viewAfterLogin(pendingHomeTarget, homeV2));
    setPendingHomeTarget(null);
    setHomeLoginOpen(false);
  };

  // Save states to local storage and sync to Database
  const handleSaveChild = (newChild: Child) => {
    setChildProfile(newChild);
    localStorage.setItem('senxinkang_child', JSON.stringify(newChild));
    setCurrentView('dashboard'); // Go to dashboard to let user choose to enter T1

    // Explicit save to trigger background sync.
    //
    // 走 `syncToCloud`。原本這裡是自己拼的一支 `fetch`，只掛了 `.catch` ——
    // 而 401 是一個**成功兌現**的 Promise，`.catch` 不會被呼叫到：通行證過期的
    // 家長會看到檔案存好了、繼續做完一整份篩查，而伺服器那邊一個字都沒收到。
    syncToCloud(newChild, completedScores, orders, reportHistory);
  };

  const handleUpdateChild = (updatedChild: Child) => {
    setChildProfile(updatedChild);
    localStorage.setItem('senxinkang_child', JSON.stringify(updatedChild));
    setIsEditingProfile(false);
    syncToCloud(updatedChild, completedScores, orders, reportHistory);
  };

  const handleClearProfile = () => {
    // 專案 B 沒有 T2 與訓練（2026-11-19 B 開 1022 時補上）：只說評估結果會清空。
    if (confirm(!PRODUCT.features.tier2And3
      ? tr('确定要清除孩子的档案并重新开始吗？已保存的评估结果会清空。', "Delete your child's profile and start over? All saved results will be cleared.")
      : PRODUCT.features.ui1022
      ? `确定要清除孩子的档案并重新开始吗？已保存的评估结果会清空，深度评估与${TRAINING_NAME}也会从头开始。`
      : `确认清除当前受评少儿档案并重启评测？已保存的成绩和物流状态将会复位，深度评估与${TRAINING_NAME}也会从头开始！`)) {
      setChildProfile(null);
      setCompletedScores([]);
      setOrders([]);
      setReportHistory([]);
      localStorage.removeItem('senxinkang_child');
      localStorage.removeItem('senxinkang_scores');
      localStorage.removeItem('senxinkang_orders');
      localStorage.removeItem('senxinkang_history');
      setCurrentView('dashboard');
      syncToCloud(null, [], [], []);
    }
  };

  const handleLogout = () => {
    if (confirm(PRODUCT.features.ui1022 ? tr('确定要退出登录吗？您的资料已保存在云端，下次登录就能看到。', 'Log out now? Your data is saved in the cloud and will be here next time you log in.') : '确认登出当前账户并返回登录首页吗？您的数据安全保存在云端。')) {
      clearLocalSession();
      setSyncError(null);
      // 自己按的登出不需要那條橫幅 —— 他知道剛剛發生了什麼。
      setSessionNotice(null);
      setCurrentView('dashboard');
      setIsCustomerDropdownOpen(false);
    }
  };

  const handleSaveScore = (result: DimensionScore, shouldGoBack: boolean = true, aiReportOverride?: AssessmentRecord['aiReport'] | null) => {
    // Overwrite previous score of the same dimension and same tier if matching
    const updated = completedScores.filter(
      s => !(s.dimensionId === result.dimensionId && s.tierId === result.tierId)
    );
    const finalScores = [...updated, result];

    setCompletedScores(finalScores);
    localStorage.setItem('senxinkang_scores', JSON.stringify(finalScores));
    
    let updatedHistory = reportHistory;
    if (result.tierId === 'T3' && shouldGoBack && child) {
      // Generate specialized clinical diagnostic report for this dimension!
      const newRecord = generateSpecializedReportRecord(child, finalScores, result.dimensionId, result, aiReportOverride);
      
      // Save report to history
      updatedHistory = [...reportHistory.filter(r => r.id !== newRecord.id), newRecord];
      setReportHistory(updatedHistory);
      localStorage.setItem('senxinkang_history', JSON.stringify(updatedHistory));

      // Directly navigate to specialized report view!
      setActiveSpecializedRecordId(newRecord.id);
      setCurrentView('specialized_report');
      setSelectedDimensionId(null);
    } else if (shouldGoBack) {
      // Auto head back to diagnostic board
      setCurrentView('dashboard');
      setSelectedDimensionId(null);
    }
    syncToCloud(child, finalScores, orders, updatedHistory);
  };

  const handlePlaceOrder = (newOrder: MallOrder) => {
    const updatedOrders = [...orders, newOrder];
    setOrders(updatedOrders);
    localStorage.setItem('senxinkang_orders', JSON.stringify(updatedOrders));
    syncToCloud(child, completedScores, updatedOrders, reportHistory);
  };

  const handleUpdateOrderStatus = (updatedOrder: MallOrder) => {
    const index = orders.findIndex(o => o.id === updatedOrder.id);
    if (index !== -1) {
      const updatedList = [...orders];
      updatedList[index] = updatedOrder;
      setOrders(updatedList);
      localStorage.setItem('senxinkang_orders', JSON.stringify(updatedList));
      syncToCloud(child, completedScores, updatedList, reportHistory);
    }
  };

  /**
   * 即時報告要接續的那一份：歷史裡**分數與現在一模一樣**的最新一筆 T1 報告。
   * 分數有任何一筆不同（重做過 T1）就是 null，報告頁照舊從「一键生成」開始。
   * 見 `AnalysisReport` 的 `resumeFrom`。
   */
  const liveReportResume = useMemo(
    // 與 B→A 交接挑「帶過去的那一份報告」是同一個規則（src/utils/reportResume.ts）。
    () => latestT1ReportFor(reportHistory, completedScores),
    [reportHistory, completedScores],
  );

  const handleSaveReportToHistory = (record: AssessmentRecord) => {
    const updatedHistory = [...reportHistory.filter(r => r.id !== record.id), record];
    setReportHistory(updatedHistory);
    localStorage.setItem('senxinkang_history', JSON.stringify(updatedHistory));
    syncToCloud(child, completedScores, orders, updatedHistory);
  };

  /**
   * 把家長送到報告頁的專家預約區塊。
   *
   * **優先走已歸檔的那一份報告**，而不是即時報告。預約區塊在 `{aiReport && …}`
   * 裡面，即時報告的 `aiReport` 一開始是 null —— 家長按下「联系专家」會落在一頁
   * 看不到專家區塊的報告上，還得自己先按一次「生成 AI 发展报告」才看得到。
   * 已歸檔的那一份帶著 `aiReport` 進去，區塊當場就在，捲動也才捲得到東西。
   *
   * 一份都沒有時退回即時報告 —— 那時本來就沒有報告可看，這是誠實的去向。
   */
  const goToExpertBooking = (service: ServiceType | null = null) => {
    // 1022：不帶去報告頁開預約表，原地出企業微信二維碼。
    if (expertBookingIsQr()) {
      setShowWecomQr(true);
      return;
    }
    // 時間讀不出來的當成空字串再比 —— 任何正常的時間都比空字串大，所以一筆
    // `createdAt` 壞掉的紀錄不會只因為排在前面就贏過所有正常的紀錄（同
    // `ageBandDrift.ts` 的 `latestBy`；雲端同步回來的歷史紀錄真的會缺這個欄位）。
    const timeOf = (r: AssessmentRecord) => (typeof r.createdAt === 'string' ? r.createdAt : '');
    const archived = reportHistory
      .filter(r => r.type === 'T1_SCREENING' && r.aiReport)
      .reduce<AssessmentRecord | null>(
        (latest, r) => (!latest || timeOf(r) >= timeOf(latest) ? r : latest),
        null
      );
    setActiveSpecializedRecordId(null);
    // 即時報告接得上上一份（`liveReportResume`）就走即時報告：預約區塊當場就在，
    // 而且 T2 入口只有即時報告有 —— 從 T2 報告按預約過來的家長，回去才找得到路。
    // 接不上（分數變過、還沒生成過）才退回歸檔那一份。
    const useLive = liveReportResume !== null;
    setViewingLiveT1(useLive || !archived);
    setT1ReportGenerate(false); setFreshT1Report(false);
    setActiveT1Record(useLive ? null : archived);
    setFocusBooking(true);
    setFocusBookingService(service);
    // 上一次「重新评估」或付費回來留下的 focusT2 會讓報告同時捲去 T2 入口與預約區塊，這裡要的是後者。
    setFocusT2(false);
    setCurrentView('report');
  };

  /**
   * 送到 T2 入口：入口只掛在即時 T1 報告上（票 #56），回去並捲到那張卡。
   * 「线上干预」那一頁的「重新评估」、還沒報告／還沒解鎖時的按鈕都走這裡。
   */
  const goToT2Entrance = () => {
    setViewingLiveT1(true);
    setT1ReportGenerate(false); setFreshT1Report(false);
    setActiveT1Record(null);
    setFocusBooking(false);
    setFocusT2(true);
    setCurrentView('report');
  };

  /**
   * 兌換交接碼（A 的 `POST /api/handoff/redeem`）。成功＝照一般登入處理，然後打開即時 T1 報告並捲到
   * T2 入口（與付費回來同一條 `focusT2`）；帶過來的報告接得上就直接顯示，接不上（B 那邊還沒生成）就一進去生成。
   * 失敗回登入頁並說原因。回傳成功與否。
   */
  const redeemHandoff = async (code: string): Promise<boolean> => {
    let notice: string = HANDOFF_LANDING.unavailable;
    try {
      const resp = await fetch('/api/handoff/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success === true && typeof data.token === 'string' && typeof data.phone === 'string') {
        handleAuthSuccess(
          data.phone,
          data.token,
          data.child ?? null,
          Array.isArray(data.completedScores) ? data.completedScores : [],
          Array.isArray(data.orders) ? data.orders : [],
          Array.isArray(data.reportHistory) ? data.reportHistory : [],
        );
        goToT2Entrance();
        setT1ReportGenerate(true); setFreshT1Report(false);
        setHandoffStage(null);
        return true;
      }
      // 410＝B 說這個碼不算數（不存在、帳號刪了）；其餘（502、503、500）是伺服器之間不通。
      if (resp.status === 410) notice = HANDOFF_LANDING.invalid;
    } catch {
      // 網路斷了：同「不通」。
    }
    setSessionNotice(notice);
    setHandoffStage(null);
    return false;
  };

  /**
   * 簡訊邀請的同意畫面按下「同意并继续」。失敗就退回一般開頁（讀這台裝置上本來的狀態）。
   * 不用重新讀一次網址：碼在 `handoffLink` 裡，網址早就換成 `/` 了。
   */
  const acceptHandoffInvite = async () => {
    if (!handoffLink) return;
    setHandoffStage('redeeming');
    const ok = await redeemHandoff(handoffLink.code);
    if (!ok) reloadAfterDeclinedHandoff();
  };

  /** 同意畫面按「不用了」：不兌換，照一般開頁走（本來登入著的就還登入著，沒有就到登入頁）。 */
  const declineHandoffInvite = () => {
    setHandoffStage(null);
    reloadAfterDeclinedHandoff();
  };

  /**
   * 交接沒成（不同意、或兌換失敗）時，補做開頁本來會做的事：這台裝置上本來登入著的家長照常顯示。
   * 掛載時那一輪刻意跳過了（見上面的 effect），這裡用整頁重新整理補上 —— 網址已經是 `/`，不會再進交接。
   */
  const reloadAfterDeclinedHandoff = () => {
    if (localStorage.getItem('senxinkang_token')) window.location.reload();
  };

  // Find active dimension config
  const activeDimension = DIMENSIONS_DATA.find(d => d.id === selectedDimensionId);

  /**
   * 孩子的實足月齡是否已經跨出上一次篩查所在的年齡段。
   *
   * 與 `child` 一樣是**推導值**：`today` 一往前走就跟著重算，所以一個開著不動的
   * 分頁跨過生日當天也會自己長出提示。判斷本身在 `ageBandDrift`（純函式，有測試），
   * 這裡只負責把資料餵進去。
   *
   * `reportHistory` 只是**讀**來找測評月齡，一筆都沒有被過濾或改寫 —— 舊報告照常
   * 可讀是這張票的驗收條件之一。
   */
  const bandDrift = useMemo(
    () => ageBandDrift(child?.ageMonth, latestAssessedAgeMonth(completedScores, reportHistory)),
    [child?.ageMonth, completedScores, reportHistory]
  );

  // 付費 UI 是否該出現。只有專案 B 完全沒有 —— 展示模式仍要看得到付費牆長什麼樣子。
  const paywallActive = isPaywallActive({ paywallEnabled: PRODUCT.features.paywall });
  const t2Access = getT2Access({
    paywallEnabled: PRODUCT.features.paywall,
    unlocksAvailable,
    isLoggedIn: Boolean(userIdentity),
    t2Unlocked,
  });
  /**
   * 深度評估要不要在卡片上顯示鎖頭：真的鎖住的，以及展示模式下「本來會鎖住」的。
   *
   * 一個布林、不是一份維度清單 —— 九張卡片各掛一個價格的做法在 #45 退場了。
   * 價格只出現在付費牆上一次，因為家長也只付一次。
   */
  const deepAssessmentLocked = paywallActive && ['locked', 'demo'].includes(t2Access);
  /**
   * 路由層的最後一道 —— **只認 `locked`**。展示模式略過付費牆之後仍要進得去，
   * 所以不能拿上面那個含 `demo` 的旗標來擋。
   */
  const isRouteBlocked = t2Access === 'locked';

  // 代填過的家長（#112）：有效使用權、沒做過 T1、還停在首頁或評估面板 —— 直接帶到居家訓練（只帶一次）。
  useEffect(() => {
    if (proxyLandedRef.current || !proxyFilled || !trainingPass?.active) return;
    if (completedScores.some(s => s.tierId === 'T1')) return;
    proxyLandedRef.current = true;
    setCurrentView(v => (v === 'home' || v === 'dashboard' ? 'training' : v));
  }, [proxyFilled, trainingPass, completedScores]);

  /**
   * 1022（issue #82）：12–180 個月以外的孩子不給 T1 —— 評估面板與 T1 那一頁都改畫紅燈卡「建议寻找专业人士」。
   * 依當下月齡算（`child.ageMonth` 由 `refreshChildAge` 跟著日子走）。
   */
  const t1Blocked = PRODUCT.features.ui1022 && !!child && !isInT1Range(child.ageMonth);
  const startT1Screening = () => setCurrentView('t1_screening');
  /** T1 收費（篩查系統）：付款或兌換好了。作答已經存著、還沒有報告的（交卷才發現要付）直接去出報告，其他人開始作答。 */
  const t1ReportBlocked = useRef(false);
  const onT1Unlocked = () => {
    t1Access.markUnlocked();
    const answered = completedScores.some(s => s.tierId === 'T1');
    const wantsReport = t1ReportBlocked.current || !reportHistory.some(r => r.type === 'T1_SCREENING');
    t1ReportBlocked.current = false;
    if (!answered || !wantsReport) { setCurrentView('t1_screening'); return; }
    setViewingLiveT1(true);
    setT1ReportGenerate(true); setFreshT1Report(true);
    setActiveT1Record(null);
    setActiveSpecializedRecordId(null);
    setCurrentView('report');
  };
  // 為了付款去微信授權，整頁重載回來：接著回收費頁
  useEffect(() => {
    // 有付款連結時，去微信付完回來這一頁可能已經被瀏覽器重載過：不用付了也照樣接著開始
    if ((t1Access.locked || t1Access.payLink) && child && takeT1PayResume()) setCurrentView('t1_screening');
  }, [t1Access.locked, t1Access.payLink, child]);
  const outOfRangeCard = t1Blocked && child ? (
    <OutOfRangeCard
      childName={child.name}
      onBook={type => goToExpertBooking(type)}
      onOpenTraining={PRODUCT.features.tier2And3 ? () => setCurrentView('training') : undefined}
    />
  ) : null;

  /** 評估面板（舊版 `DimensionGrid` 與 Ledo 版 `LedoDashboard` 共用）：點一個方面。 */
  const selectDashboardDimension = (dimId: string) => {
    // 去向由 productConfig 決定，不在這裡判斷模式：
    // A → 即時 T1 報告（T2 入口在那裡，票 #56）；B → 報告頁的專家預約區塊。
    //
    // 2026-09-13 起 A 不再進舊的逐維度 T3 面板（`AssessmentPanel`）：T2 v2 是整份作答、
    // 入口只掛在即時報告上，卡片再導去 T3 會讓家長在兩條互不相通的深測路之間迷路。
    // T3 面板與 `enterDimension` 都留著，語言專項仍走它；T3 何時回來、怎麼接 T2，另議。
    setViewingLiveT1(true);
    setT1ReportGenerate(false); setFreshT1Report(false);
    setActiveT1Record(null);
    setActiveSpecializedRecordId(null);
    setFocusBooking(PRODUCT.nextStep.action === 'contact_expert');
    setCurrentView('report');
  };

  /** 評估面板：生成 AI 報告。 */
  const viewDashboardReport = () => {
    // Jump straight to the live T1 AI report page, skipping the archive/library page.
    // 按鈕寫的是「生成」：到了就生成，不再要家長按第二次（已有同分數的報告則直接顯示）。
    setViewingLiveT1(true);
    setActiveT1Record(null);
    setActiveSpecializedRecordId(null);
    setFocusBooking(false); setFocusT2(false);
    setT1ReportGenerate(true); setFreshT1Report(false);
    setCurrentView('report');
  };

  /**
   * 導覽列的幾個去處。頁首那一排（桌機；舊版連手機也是）與 Ledo 版手機的底欄（`LedoTabBar`）畫的是同一份，
   * 點下去做的事只寫在這裡一次。`short` 是底欄的字（底欄放不下「评估面板 (9维)」）。
   */
  const navItems: NavItem[] = [
    ...(homeV2
      ? [{
          key: 'home', id: 'nav-home-btn', label: HOME_COPY.navLabel, short: HOME_COPY.navLabel, icon: Home,
          active: currentView === 'home' || currentView === 'offline_service',
          onClick: () => { setCurrentView('home'); setSelectedDimensionId(null); },
        }]
      : []),
    {
      key: 'dashboard', id: 'nav-dashboard-btn', label: tr('评估面板 (9维)', 'Assessment'), short: tr('评估', 'Assess'), icon: BarChart3,
      active: currentView === 'dashboard' || currentView === 'assessment',
      onClick: () => { dashboardChosenRef.current = true; setCurrentView('dashboard'); setSelectedDimensionId(null); },
    },
    {
      key: 'report', id: 'nav-report-btn', label: tr('评估报告', 'Reports'), short: tr('报告', 'Reports'), icon: FileText,
      active: currentView === 'report', disabled: completedScores.length === 0,
      onClick: () => {
        setCurrentView('report');
        setSelectedDimensionId(null);
        setViewingLiveT1(false);
        setActiveT1Record(null);
        setActiveSpecializedRecordId(null);
        // 從導覽列進來是「我要看報告」，不是「帶我去預約」。這一行少了
        // 的話，按過一次干預包的「联系专家」之後，此後每一份報告都會
        // 自己捲到最底下的預約區塊 —— 而家長沒有要求過那件事。
        setFocusBooking(false); setFocusT2(false);
      },
    },
    // 线上干预（2026-09-28 使用者：不放在報告裡，從這裡另外開）。只有專案 A 有深度評估，
    // 也就只有 A 有這一頁；沒解鎖、沒報告時頁面自己說要先做什麼。
    ...(PRODUCT.features.tier2And3
      ? [{
          key: 'training', id: 'nav-training-btn', label: TRAINING_PAGE.navLabel, short: TRAINING_PAGE.navLabel, icon: CalendarCheck,
          // 沒做 T1 也可能有居家訓練：治療師代填過（#112，家長不必作答）或已有使用權（兌換碼／方案）。
          // 只看 T1 會讓代填的家長導覽列這一格永遠是灰的，只剩首頁那顆按鈕進得去（2026-11-20 正式站）。
          active: currentView === 'training', disabled: completedScores.length === 0 && !proxyFilled && trainingPass?.active !== true,
          onClick: () => { setCurrentView('training'); setSelectedDimensionId(null); },
        }]
      : []),
    ...(PRODUCT.features.mall && !mall.on || mall.products.length > 0
      ? [{
          key: 'mall', id: 'nav-mall-btn', label: '商城', short: '商城', icon: ShoppingBag,
          active: currentView === 'mall',
          onClick: () => { setCurrentView('mall'); setSelectedDimensionId(null); },
        }]
      : []),
  ];

  /** 個人中心的商城訂單（商城開著才有）。1022 排在「已完成的评估成绩」後面（issue #85）。 */
  const mallOrdersSection = PRODUCT.features.mall ? (
                      <div className="pt-3.5 pb-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="font-extrabold text-brand-forest flex items-center gap-1.5">
                            <Package size={13} className="text-brand-moss" />
                            商城订单明细
                          </h4>
                          <button 
                            onClick={() => {
                              setCurrentView('mall');
                              setSelectedDimensionId(null);
                              setIsCustomerDropdownOpen(false);
                            }}
                            className="text-xs text-brand-moss hover:text-brand-forest font-bold flex items-center gap-0.5 cursor-pointer"
                          >
                            去商城
                            <ArrowRight size={10} />
                          </button>
                        </div>

                        {orders.length === 0 ? (
                          <div className="text-center py-5 bg-brand-cream/30 rounded-xl border border-dashed border-brand-stone/40 text-xs text-brand-charcoal/80">
                            暂无辅助康复设备订单
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1">
                            {orders.map((order) => (
                              <div key={order.id} className="p-2.5 bg-brand-cream/20 rounded-xl border border-brand-stone/30 space-y-2">
                                <div className="flex justify-between items-start gap-2">
                                  <div className="font-bold text-brand-forest leading-snug">
                                    {order.product.name}
                                  </div>
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-black shrink-0 ${
                                    order.status === 'delivered' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                                    order.status === 'shipped' || order.status === 'delivering' ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' :
                                    'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}>
                                    {order.status === 'pending_payment' ? '待付款' :
                                     order.status === 'paid' ? '已付款' :
                                     order.status === 'shipped' ? '已发货' :
                                     order.status === 'delivering' ? '派送中' : '已签收'}
                                  </span>
                                </div>

                                <div className="flex justify-between text-xs text-brand-charcoal/80">
                                  <span>单价 ¥{order.product.price} · 数量 x{order.quantity}</span>
                                  <span className="font-bold text-brand-forest">总计: ¥{order.totalPrice}</span>
                                </div>

                                {order.logisticsTimeline && order.logisticsTimeline.length > 0 && (
                                  <div className="bg-white/80 p-1.5 rounded border border-brand-stone/20 text-xs text-brand-charcoal/80 flex items-start gap-1">
                                    <Truck size={10} className="text-indigo-600 mt-0.5 shrink-0" />
                                    <div className="line-clamp-2 leading-relaxed">
                                      <span className="font-bold text-indigo-700">最新物流:</span> {order.logisticsTimeline[0].content} ({order.logisticsTimeline[0].time})
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
  ) : null;

  /**
   * 電腦版情境欄的「下一步」（版型 C）：只看這位家長現有的資料、字用家長端已經在用的那幾句。
   * 還沒做 T1 → 做 T1；T1 有需要支持的方面（而且有 T2）→ 深度評估；全部穩定 → 不畫。
   */
  /** 電腦版正在讀一份 T1 報告（這一次的，或歷次裡點開的一份）。 */
  const desktopReportFocus = currentView === 'report' && (viewingLiveT1 || Boolean(activeT1Record));
  const desktopT1 = panelScores.filter(s => s.tierId === 'T1');
  const desktopFlagged = desktopT1.filter(s => s.status !== 'normal').map(s => dimensionNameIn(lang, s.dimensionId, s.dimensionName));
  const desktopNextStep: DesktopNextStep | null = !PRODUCT.features.ui1022
    ? null
    : desktopT1.length === 0
      ? { title: tr(WORDING_1022.t1Name, 'Child Development Screening'), action: tr(WORDING_1022.buttons.startAssess, 'Start screening'), onClick: startT1Screening }
      : desktopFlagged.length > 0 && PRODUCT.features.tier2And3
        ? { title: PRODUCT.nextStep.actionLabelHigh, detail: lang === 'en' ? desktopFlagged.join(', ') : desktopFlagged.join('、'), action: WORDING_1022.buttons.deepAssess, onClick: goToT2Entrance }
        : null;

  /**
   * 孩子按鈕與它打開的個人中心面板。手機與平板掛在頁首；電腦版（`VITE_DESKTOP_LAYOUT`）掛在電腦版頂欄的右邊。
   * 內容同一份，只有按鈕與面板的位置不同（`inSidebar` 為 false 時 class 一字不差）。
   */
  const customerMenu = (inSidebar: boolean, child: Child) => (
  <div className="relative">
    <button
      id="customer-dropdown-btn"
      onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
      className={inSidebar ? DESKTOP_CHILD_BUTTON : "flex min-h-10 items-center gap-1.5 px-3.5 py-2 bg-brand-sage/20 hover:bg-brand-sage/35 border border-brand-stone/60 rounded-xl text-xs font-extrabold text-brand-forest transition shadow-sm cursor-pointer select-none"}
    >
      <User size={12} className="shrink-0 text-brand-moss" />
      <span className={inSidebar ? "min-w-0 flex-1 truncate text-left" : "truncate max-w-[90px]"}>{child.name} ({formatAgeIn(lang, child.ageMonth)})</span>
      <ChevronDown size={11} className={`text-brand-moss transition-transform duration-200 ${isCustomerDropdownOpen ? 'rotate-180' : ''}`} />
    </button>

    {isCustomerDropdownOpen && (
      <>
        {/* Dark/Translucent background overlay to detect clicks outside */}
        <div className="fixed inset-0 z-40 bg-black/10 backdrop-blur-[1px]" onClick={() => setIsCustomerDropdownOpen(false)} />
        {/* 1022（簡報 11/03 第 7 頁）：手機上頁首分頁在上、孩子按鈕靠左，面板改對齊左邊、寬度不超過螢幕（原本對齊右邊會跑出畫面左側）。 */}
        <div className={`${inSidebar ? DESKTOP_CHILD_MENU : `${PRODUCT.features.ui1022 ? `absolute ${COMPACT_HEADER ? 'right-0' : 'left-0 lg:left-auto lg:right-0'} w-[min(22rem,calc(100vw-2rem))]` : 'absolute right-0 w-88'} mt-3`} bg-white rounded-2xl shadow-xl border border-brand-stone/50 z-50 p-4.5 space-y-4 text-xs divide-y divide-brand-stone/40 animate-fade-in text-left max-h-[85vh] overflow-y-auto`}>
          
          {/* 1. Customer Basic Profile */}
          <div className="pb-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-brand-forest flex items-center gap-1.5">
                <UserCheck size={14} className="text-brand-moss" />
                {PRODUCT.features.ui1022 ? tr('孩子档案', 'Child profile') : '客户服务中心'}
              </h3>
              <span className="text-xs px-2 py-0.5 bg-brand-sage/20 rounded-md text-brand-forest font-bold">
                {PRODUCT.features.ui1022 ? tr('成长档案', 'Growth record') : '儿童健康档案'}
              </span>
            </div>
            
            <div className="bg-brand-beige/25 rounded-xl p-3 border border-brand-stone/40 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-brand-forest text-sm flex items-center gap-1.5">
                  <span>{child.name}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded-full font-black tracking-wider bg-white text-brand-clay border border-brand-stone/30">
                    {child.gender === 'boy' ? tr('男童 👦', 'Boy 👦') : tr('女童 👧', 'Girl 👧')}
                  </span>
                </div>
                <div className="text-xs text-brand-charcoal/80 space-x-2">
                  <span>{tr('年龄', 'Age')}: {formatAgeIn(lang, child.ageMonth)}</span>
                  <span>•</span>
                  <span>{tr(`月龄: ${child.ageMonth} 个月`, `${child.ageMonth} months old`)}</span>
                </div>
              </div>
              
              <button
                onClick={() => {
                  setIsEditingProfile(true);
                  setIsCustomerDropdownOpen(false);
                }}
                className="px-2.5 py-1 bg-white hover:bg-brand-sage/20 border border-brand-stone/40 text-brand-forest rounded-lg text-xs font-bold flex items-center gap-1 transition shadow-sm cursor-pointer"
                title={tr('修改受评少儿成长档案', 'Edit child profile')}
              >
                <User size={10} className="text-brand-moss" />
                {tr('修改档案', 'Edit')}
              </button>
            </div>

            {/* Screening progress */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-brand-charcoal/80 font-semibold">
                <span>{PRODUCT.features.ui1022 ? tr(`评估进度（${completedScores.length}/9 个方面）`, `Progress (${completedScores.length}/9 areas)`) : `脑功能评估进度 (${completedScores.length}/9 维度)`}</span>
                <span>{Math.round((completedScores.length / 9) * 100)}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                <div 
                  className="bg-brand-moss h-full rounded-full transition-all duration-300" 
                  style={{ width: `${(completedScores.length / 9) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {!PRODUCT.features.ui1022 && !mall.on && mallOrdersSection}

          {/*
            兌換碼（使用者 2026-11-03：「加入口」）：免費期間家長登入就進得了居家訓練、不會被帶到訓練計劃頁，
            那裡角落的兌換碼就找不到了。伺服器開著訓練計劃（`trainingPass` 不是 null）才出現；兌換成功照樣綁推薦人、記一段使用權。
          */}
          {trainingPass !== null && (
            <div id="profile-redeem-section" className="pt-3.5 space-y-2.5">
              <h4 className="font-extrabold text-brand-forest flex items-center gap-1.5">
                <Gift size={13} className="text-brand-moss" />
                {TRAINING_PLAN_PAGE.redeemEntry}
              </h4>
              {profileRedeemedTo ? (
                <p id="profile-redeem-done" className="text-xs font-bold text-brand-forest">{TRAINING_PLAN_PAGE.activated(profileRedeemedTo)}</p>
              ) : profileRedeemOpen ? (
                <RedeemCodeForm
                  idPrefix="profile-redeem"
                  loggedIn={Boolean(userIdentity)}
                  onActivated={endsOn => {
                    setProfileRedeemedTo(endsOn);
                    setUnlocksNonce(n => n + 1);
                  }}
                />
              ) : (
                <button
                  type="button"
                  id="profile-redeem-open"
                  onClick={() => setProfileRedeemOpen(true)}
                  className="w-full px-3 py-2 bg-white hover:bg-brand-sage/20 border border-brand-stone/40 text-brand-forest rounded-lg text-xs font-bold transition cursor-pointer text-left"
                >
                  {TRAINING_PLAN_PAGE.profileRedeemHint}
                </button>
              )}
            </div>
          )}

          {/* 3. Completed Screening Scores */}
          <div className="pt-3.5 space-y-2.5">
            <h4 className="font-extrabold text-brand-forest flex items-center gap-1.5">
              <FileText size={13} className="text-brand-moss" />
              {PRODUCT.features.ui1022 ? tr('已完成的评估', 'Completed assessments') : '已完成的评估成绩'}
            </h4>
            
            {completedScores.length === 0 ? (
              <div className="text-center py-4 text-xs text-brand-charcoal/80">
                {PRODUCT.features.ui1022 ? tr('还没有完成评估', 'No assessments yet') : '尚未完成任何康复测评'}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 max-h-[140px] overflow-y-auto pr-1">
                {(PRODUCT.features.ui1022 ? panelScores : completedScores).map((score) => (
                  <div key={`${score.dimensionId}-${score.tierId}`} className="p-1.5 bg-brand-sage/10 rounded-lg border border-brand-stone/20 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-brand-forest truncate text-xs">{dimensionNameIn(lang, score.dimensionId, score.dimensionName)}</span>
                      {/* 1022：不出「T1层」與分數 —— 報告的「关注分」是越高越需要支持，這裡的得分是越高越好，
                          同一個方面兩頁的數字方向相反（2026-11-10 實際走一遍清單第 4 條）。家長端只留判定。 */}
                      {!PRODUCT.features.ui1022 && (
                        <span className="px-1 py-0.2 bg-white border border-brand-stone/30 rounded text-xs font-bold text-brand-moss shrink-0">{score.tierId}层</span>
                      )}
                    </div>
                    <div className={`flex items-center mt-1 ${PRODUCT.features.ui1022 ? 'justify-end' : 'justify-between'}`}>
                      {!PRODUCT.features.ui1022 && <span className="text-xs font-bold text-brand-forest/70">{score.score}分</span>}
                      <span className={`text-xs font-extrabold ${
                        score.status === 'delay' ? 'text-rose-600' :
                        score.status === 'borderline' ? 'text-amber-600' : 'text-emerald-600'
                      }`}>
                        {statusWordingIn(lang, score.status).label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {PRODUCT.features.ui1022 && !mall.on && mallOrdersSection}

          {/* 登录方式：綁定邮箱／手機號（ADR-0023，開關開著、已登入才畫） */}
          {emailLoginOn && authToken && <AccountBinding token={authToken} />}

          {/* 5. Logout Profile Button */}
          <div className="pt-3.5 pb-0.5">
            <button
              type="button"
              id="logout-profile-btn"
              onClick={handleLogout}
              className="w-full py-2.5 px-4 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 hover:text-rose-800 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition duration-200 active:scale-[0.98] shadow-sm cursor-pointer"
            >
              <LogOut size={13} className="shrink-0 text-rose-600" />
              <span>{PRODUCT.features.ui1022 ? tr('退出登录', 'Log out') : '登出账户'}</span>
            </button>
          </div>

        </div>
      </>
    )}
  </div>
  );

  return (
    <DesktopLayoutScope.Provider value={desktopLayout}>
    <div className="min-h-screen bg-brand-cream text-brand-charcoal font-sans flex flex-col justify-between">
      {/* 開屏（#88，`HOME_MEDIA`）：有啟用中的開屏素材才出現，同一分頁一次；掃碼頁與後台不經過 App。 */}
      {PRODUCT.features.home && <SplashScreen />}
      {/* 換人提示（#120）：只有專案 A 有服務關係；伺服器開關關著時不會有提示。 */}
      {PRODUCT.mode === 'full' && <ServiceSwitchPrompt loggedIn={authToken !== null} />}
      {/* 剛從支付寶付完回來：確認結果，成功就帶去買的那一樣（深度評估回 T2 入口、訓練計劃進訓練頁）。 */}
      {payReturnOrder && (
        <Suspense fallback={null}>
          <PayReturnNotice
            order={payReturnOrder}
            loggedIn={Boolean(userIdentity)}
            onClose={() => setPayReturnOrder(null)}
            onPaid={scope => {
              setUnlocksNonce(n => n + 1);
              if (scope === 'plan') setCurrentView('training');
              else if (scope === 't2') { setT2Unlocked(true); goToT2Entrance(); }
              else if (scope === 'fitness') void openFitness({ stay: true });
            }}
          />
        </Suspense>
      )}

      {/* 電腦版分屏導覽（版型 C）：導覽、孩子按鈕與個人中心都是頁首那一份，換成電腦版的頂欄；這時不畫手機頁首。 */}
      {desktopLayout && child && (
        <DesktopTopBar
          title={homeV2 && !PRODUCT.features.ui1022 ? HOME_COPY.siteTitle : tr(PRODUCT.brand.headerTitle, PRODUCT.brand.headerTitleEn)}
          badge={PRODUCT.mode === 'full' ? <CompanyBadge enabled={companiesOn} identity={userIdentity} /> : (
            // 專案 B：合作公司的 LOGO（2026-11-19 B 開電腦版時補上）
            <BrandMark box="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-brand-moss text-sm font-extrabold text-white" />
          )}
          status={(syncing || syncError) ? (
            <div className="text-xs text-brand-charcoal/80 font-medium flex items-center gap-1.5">
              {syncing && <span className="text-brand-moss animate-spin text-xs" title={tr('正在云端保存中...', 'Saving...')}>⏳</span>}
              {syncError && <span className="text-red-500 text-xs font-bold" title={syncError}>⚠️ {tr('同步失败', 'Sync failed')}</span>}
            </div>
          ) : undefined}
          items={navItems}
          right={<div className="flex items-center gap-3"><LangToggle />{customerMenu(true, child)}</div>}
        />
      )}
      
      {/* Top Professional Master Header Navbar */}
      {!desktopLayout && <header className="sticky top-0 z-40 w-full bg-white border-b border-brand-stone/60 shadow-sm">
        {/*
          平板（640–1023px）也上下兩列：標題一列、導覽＋孩子一列。原本 sm 就並排，820px 寬時標題擠成兩行、
          孩子的選單掉到導覽底下（2026-09-29 三種寬度截圖時看到的）。
        */}
        {/* 新版首頁、未登入：標題與「登录、注册」手機上也同一列（客戶示意圖）；Ledo 版手機的導覽在底欄，頁首只剩標題與孩子，也一列。其他情況照舊。 */}
        <div className={(homeV2 && !userIdentity) || LEDO_TAB_BAR ? 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-row items-center justify-between gap-3' : COMPACT_HEADER && child ? 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 lg:py-4 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 lg:gap-4' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col lg:flex-row items-center justify-between gap-4'}>
          <div className="flex items-center gap-2.5">
            {/* 1022：頁首不畫「森」字方塊，只留平台名稱（規格「品牌」）。專案 B 那一塊是合作公司的 LOGO，照畫（2026-11-19）。 */}
            {(!PRODUCT.features.ui1022 || PRODUCT.brand.logoSource === 'company') && (
            <BrandMark box="w-10 h-10 bg-brand-moss rounded-xl flex items-center justify-center text-white font-extrabold shadow-md shadow-brand-moss/10 scale-105" />
            )}
            <div className="text-left">
              <div className="flex flex-wrap items-center gap-2">
                {/* 新版首頁開著時頁首寫客戶示意圖上那一行（規格 §5.1）；關著照舊是系統名。 */}
                <h1 className={`text-base font-extrabold font-sans text-brand-forest tracking-tight${LEDO_TAB_BAR && child ? ' max-sm:sr-only' : ''}`}>{homeV2 && !PRODUCT.features.ui1022 ? HOME_COPY.siteTitle : tr(PRODUCT.brand.headerTitle, PRODUCT.brand.headerTitleEn)}</h1>
                {/* A 的合作公司（#90）：家長歸屬某家醫院時，平台名稱旁畫那家的 LOGO 與名稱。 */}
                {PRODUCT.mode === 'full' && <CompanyBadge enabled={companiesOn} identity={userIdentity} />}
                {/*
                  建置模式標記 —— 2026-09-10 起**不顯示在畫面上**。

                  它原本是掛在標題旁的一顆徽章（A 灰綠色「完整版」、B 琥珀色「T1 版」），
                  用來一眼看出當前開的是哪一個產品。那是**開發與驗收**要的訊號，對家長
                  沒有意義；而 B 是交付給合作公司的網站，掛一個看不懂的內部標籤只會讓
                  對方問「T1 是什麼」。

                  但「這份產物是 A 還是 B」仍然要答得出來 —— 每一次部署都靠它擋住
                  「把 A 版傳到合作公司網域上」這種錯誤。所以標記留在 DOM 裡但不渲染：
                  `hidden` 不佔任何版面，文字與 `data-build-mode` 仍然會被打包進產物。

                  查法：
                    產物　`grep -c 'T1 版' dist/assets/index-*.js`（B 回 1，A 回 0）
                    線上　開發者工具貼
                          document.getElementById('build-mode-badge').dataset.buildMode
                */}
                <LangToggle />
                <span id="build-mode-badge" hidden data-build-mode={PRODUCT.mode} title={PRODUCT.buildBadge.title}>
                  {PRODUCT.buildBadge.label}
                </span>
              </div>
              <div className="text-xs text-brand-charcoal/80 font-medium flex items-center gap-1.5 mt-0.5">
                {syncing && <span className="text-brand-moss animate-spin text-xs" title={tr('正在云端保存中...', 'Saving...')}>⏳</span>}
                {syncError && <span className="text-red-500 text-xs font-bold" title={syncError}>⚠️ {tr('同步失败', 'Sync failed')}</span>}
              </div>
            </div>
          </div>

          {/* Navigation and switch views controls */}
          {child ? (
            <div className={`${COMPACT_HEADER ? 'contents lg:flex' : 'flex'} flex-wrap items-center gap-2 sm:gap-3`}>
              {/* 手機寬度放四個分頁：小螢幕收掉圖示、縮一點邊距、字不換行（2026-09-28 加「线上干预」之後會擠成兩行） */}
              {/*
                新版首頁開著時多一顆「首页」（五顆）：375px 一行放不下就橫捲（`overflow-x-auto`），不換行、不縮字。
                關著照舊（class 一字不差）。
              */}
              {/* 1022：導覽列底色加深（簡報 11/03 第 10 頁「底色深一点」）。 */}
              <nav className={`${homeV2 ? 'flex max-w-full overflow-x-auto p-1 rounded-xl border' : 'flex p-1 rounded-xl border'} ${PRODUCT.features.ui1022 ? 'bg-ledo-accent-soft border-ledo-accent-soft' : 'bg-brand-beige/50 border-brand-stone/40'}${LEDO_TAB_BAR ? ' max-lg:hidden' : ''}${COMPACT_HEADER ? ' max-lg:order-last max-lg:w-full max-sm:justify-between' : ''}`}>
                {navItems.map(item => (
                  <button
                    key={item.key}
                    id={item.id}
                    disabled={item.disabled}
                    onClick={item.onClick}
                    className={[
                      item.key === 'home' && 'shrink-0',
                      'min-h-10 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition flex items-center gap-1',
                      item.disabled && 'opacity-40 cursor-not-allowed',
                      item.active ? 'bg-white text-brand-forest shadow-sm font-extrabold' : 'text-brand-charcoal/80 hover:text-brand-forest',
                    ].filter(Boolean).join(' ')}
                  >
                    <item.icon size={12} className="hidden sm:block" />
                    {item.label}
                  </button>
                ))}
              </nav>

              {/* Interactive Customer Dropdown Service Center */}
              {customerMenu(false, child)}
            </div>
          ) : homeV2 && !userIdentity ? (
            /* 新版首頁、未登入：右上「登录、注册」（規格 §5.1）。純驗證碼登入沒有另外的註冊，兩顆到同一個登入頁。
               1022（issue #84）合成一顆「登录／注册」；從頁首登入完回首頁（viewAfterLogin）。 */
            // 已經在登入頁上就不再畫這顆（2026-11-10 清單第 21 條）
            PRODUCT.features.ui1022 ? (homeLoginOpen ? null : (
              <button
                type="button"
                id="header-login-btn"
                onClick={openHomeLogin}
                className="shrink-0 min-h-10 px-3.5 py-1.5 rounded-xl bg-brand-moss hover:bg-brand-moss/90 text-white text-xs font-extrabold transition shadow-sm cursor-pointer"
              >
                {WORDING_1022.home.login}
              </button>
            )) : (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                id="header-login-btn"
                onClick={openHomeLogin}
                className="px-3.5 py-1.5 rounded-xl bg-brand-moss hover:bg-brand-moss/90 text-white text-xs font-extrabold transition shadow-sm cursor-pointer"
              >
                {HOME_COPY.login}
              </button>
              <button
                type="button"
                id="header-register-btn"
                onClick={openHomeLogin}
                className="px-3.5 py-1.5 rounded-xl border border-brand-moss/40 bg-white hover:bg-brand-sage/20 text-brand-forest text-xs font-extrabold transition shadow-sm cursor-pointer"
              >
                {HOME_COPY.register}
              </button>
            </div>
            )
          ) : userIdentity ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-brand-charcoal/80 font-medium">
                {tr('当前账户', 'Account')}: <span className="font-bold text-brand-forest">{userIdentity}</span>
              </span>
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <LogOut size={12} className="text-rose-600" />
                <span>{tr('退出登录', 'Log out')}</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>}

      {/* Main Container Workspace */}
      {/* 電腦版分屏導覽：左邊情境欄（≥1280 寬 300px；1024–1279 收成 248px，內容才不擠）、右邊頁面內容（內容靠上，不上下置中）。 */}
      {/* 讀報告時（2026-12-14）收掉情境欄，整個寬度給報告：它的三個數字與「下一步」報告裡本來就有，並排的圖表才不擠。 */}
      <main className={desktopLayout && desktopReportFocus ? `flex-1 ${DESKTOP_FRAME} py-8` : desktopLayout ? `flex-1 ${DESKTOP_FRAME} py-8 grid grid-cols-[248px_minmax(0,1fr)] items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)] xl:gap-8` : "flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex items-center justify-center"}>
        {desktopLayout && child && !desktopReportFocus && (
          <DesktopContext
            childName={child.name}
            childAge={formatAgeIn(lang, child.ageMonth)}
            childGender={child.gender}
            scores={completedScores}
            showStatus={currentView !== 'home' && currentView !== 'dashboard'}
            next={desktopNextStep}
            onOpenStatus={PRODUCT.features.ui1022 && PRODUCT.features.tier2And3 ? goToT2Entrance : undefined}
          />
        )}
        {handoffStage === 'redeeming' ? (
          <div id="handoff-landing" role="status" className="py-24 flex flex-col items-center gap-3 text-center">
            <Loader2 size={28} className="animate-spin text-brand-moss" />
            <p className="text-sm font-extrabold text-brand-forest">{HANDOFF_LANDING.loading}</p>
            <p className="text-xs text-brand-charcoal/80">{HANDOFF_LANDING.hint}</p>
          </div>
        ) : handoffStage === 'confirm' ? (
          <div id="handoff-invite" className="w-full max-w-md bg-white rounded-3xl border border-brand-moss/30 ring-1 ring-brand-moss/10 p-6 shadow-sm text-left space-y-4">
            <span className="px-2.5 py-0.5 rounded-full bg-brand-sage/20 border border-brand-moss/20 text-xs font-bold text-brand-moss inline-flex items-center gap-1 uppercase tracking-wider">
              <Layers size={10} /> {HANDOFF_INVITE.badge}
            </span>
            <h2 className="text-base font-extrabold text-brand-forest">{HANDOFF_INVITE.title(PRODUCT.brand.welcomeName ?? '')}</h2>
            <p className="text-xs text-brand-charcoal/80 leading-relaxed">{HANDOFF_INVITE.body}</p>
            <button
              id="handoff-invite-accept-btn"
              type="button"
              onClick={acceptHandoffInvite}
              className="w-full px-6 py-3 rounded-xl bg-brand-moss hover:bg-brand-moss/90 text-white text-sm font-extrabold transition shadow-md shadow-brand-moss/20 active:scale-[0.99] cursor-pointer flex items-center justify-center gap-1.5"
            >
              {HANDOFF_INVITE.accept}
              <ChevronRight size={14} />
            </button>
            <p className="text-xs text-brand-charcoal/80 leading-relaxed">
              {HANDOFF_INVITE.consent(PRODUCT.brand.welcomeName ?? '')}，
              <button type="button" onClick={() => setShowPrivacyModal(true)} className="underline underline-offset-2 hover:text-brand-forest cursor-pointer">
                {HANDOFF_INVITE.privacy}
              </button>
            </p>
            <button type="button" onClick={declineHandoffInvite} className="w-full text-xs text-brand-charcoal/80 hover:text-brand-forest cursor-pointer">
              {HANDOFF_INVITE.decline}
            </button>
          </div>
        ) : !userIdentity ? (
          <div className="w-full flex flex-col items-center gap-5">
            {/* 被登出這件事必須讀得到，不能只有頁首那個 9px 的徽章。 */}
            {sessionNotice && (
              <div
                id="session-expired-notice"
                role="alert"
                className="w-full max-w-md rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-xs font-bold leading-relaxed text-amber-900 shadow-sm"
              >
                {sessionNotice}
              </div>
            )}
            {homeV2 && !homeLoginOpen ? (
              <LazyBoundary tall>
                {PRODUCT.features.ledo ? <LedoHomePage onOpen={openHomeTarget} wide={desktopWide} /> : <HomePage onOpen={openHomeTarget} />}
              </LazyBoundary>
            ) : (
              <>
                <AuthScreen onAuthSuccess={handleAuthSuccess} dbConfigured={dbConfigured} wide={desktopWide} />
                {homeV2 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHomeLoginOpen(false);
                      setPendingHomeTarget(null);
                    }}
                    className="min-h-10 px-4 text-xs font-bold text-brand-moss hover:text-brand-forest cursor-pointer"
                  >
                    {HOME_COPY.offline.back}
                  </button>
                )}
              </>
            )}
          </div>
        ) : !child ? (
          /* Profile Registry form shown when child is unconfigured */
          desktopWide && PRODUCT.features.ledo ? (
          // 電腦版建檔頁（2026-12-14）：跟登入頁同一種左圖右表單的卡，登入後第一頁不再是一張小卡浮在空白中間。
          <div id="profile-desktop" className="grid w-full max-w-5xl mx-auto grid-cols-2 overflow-hidden rounded-[32px] bg-white shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] animate-fade-in">
            <div className="relative min-h-[560px] bg-ledo-accent-soft">
              <img src={LEDO_ART.panel} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            </div>
            <div className="flex flex-col justify-center px-12 py-12 text-left">
              <p className="text-xs text-ledo-ink-2">{tr(`欢迎使用${PRODUCT.brand.headerTitle}`, 'Welcome')}</p>
              <h2 className="mt-2 text-[22px] font-black leading-snug text-ledo-ink">
                {PRODUCT.features.ui1022 ? tr(WORDING_1022.profile.title, 'Child Development Screening') : '儿少综合发展评估'}
              </h2>
              <p className="mt-2 mb-7 text-[13px] leading-relaxed text-ledo-ink-2">
                {tr(`${WORDING_1022.profile.intro}，填好就可以开始评估。`, "Start by filling in your child's basic details.")}
              </p>
              <ChildProfileForm currentChild={child} onSave={handleSaveChild} bare />
            </div>
          </div>
          ) : (
          <div className="py-12 animate-fade-in text-center w-full">
            <h2 className="text-2xl md:text-3xl font-black text-brand-forest tracking-tight max-w-lg mx-auto leading-tight mb-4">
              {/* 專案 B 的 welcomeName 是 null —— 整個強調 span 不渲染，不是留一個空的。1022 只寫平台名稱。 */}
              {PRODUCT.features.ui1022
                ? tr(WORDING_1022.profile.title, 'Child Development Screening')
                : <>欢迎使用{PRODUCT.brand.welcomeName && <> <span className="text-brand-moss">{PRODUCT.brand.welcomeName}</span> </>}儿少综合发展评估</>}
            </h2>
            {/* 1022：建檔頁標題是「儿少综合发展评估」、說明一句（issue #83）；歡迎語放在標題上面一行。 */}
            {PRODUCT.features.ui1022 ? (
              <p className="text-xs text-brand-charcoal/80 max-w-md mx-auto mb-10 leading-relaxed">
                {/* 系統名照各產品自己的（A 1022＝平台名稱；B＝儿少综合发展评估系统，2026-11-19） */}
                {tr(`欢迎使用${PRODUCT.brand.headerTitle}。${WORDING_1022.profile.intro}`, "Welcome. Please start by filling in your child's basic details.")}
              </p>
            ) : (
            <p className="text-xs text-brand-charcoal/80 max-w-md mx-auto mb-10 leading-relaxed">
              您的账户 (<span className="font-bold text-brand-forest">{userIdentity}</span>) 已成功连线。为了开启全方位脑功能评估，请填写您孩子的基本信息，登记创建成长档案。
            </p>
            )}
            <ChildProfileForm currentChild={child} onSave={handleSaveChild} />
          </div>
          )
        ) : (
          /*
            Dashboard of 9 portals & corresponding tools views

            `min-w-0` 不是排版微調，拿掉會在手機上把整頁往左推出畫面。

            外層 `<main>` 是 `flex ... justify-center`，這個 div 是它唯一的
            flex item，而 flex item 預設 `min-width: auto` —— 縮不到自己內容的
            最小寬度以下。iPhone（375px）上報告頁的內容最小寬約 491px，大於
            可用的 343px，於是 item 撐到 491 溢出容器，`justify-center` 再把
            多出來的 148px 平均分到左右兩邊，item 的左緣落在 x = -58。

            右邊那 58px 捲得到（scrollWidth 只計右側溢出），左邊那 58px
            **永遠捲不回來**：報告標題、維度卡片的左緣就是這樣被切掉的。

            `min-w-0` 解除下限，item 縮回 343px 正常換行。刻意不用 `w-full`：
            那會讓桌機上原本依內容寬置中的版面（實測 723px）變成滿版 1216px，
            修手機的同時改掉了桌機。上面兩個分支用 `w-full` 是因為它們本來就
            該滿版，不是同一件事。
          */
          // 首頁要滿版（banner 撐滿寬度）；其他頁照舊依內容寬置中（上面那段說的桌機 723px）。
          // Ledo 版每一頁自己是一張置中的卡（max-w-xl 等），外層一律滿版，卡才不會縮成內容寬。
          <div className={(homeV2 && (currentView === 'home' || currentView === 'offline_service')) || PRODUCT.features.ledo ? 'min-w-0 w-full space-y-6' : 'min-w-0 space-y-6'}>
            
            {currentView === 'home' && homeV2 ? (
              <LazyBoundary tall>
                {PRODUCT.features.ledo ? (
                  <LedoHomePage
                    onOpen={openHomeTarget}
                    childName={child?.name}
                    scores={panelScores}
                    sso={ssoOn}
                    onOpenReport={completedScores.length > 0 ? navItems.find(i => i.key === 'report')?.onClick : undefined}
                  />
                ) : (
                  <HomePage onOpen={openHomeTarget} />
                )}
              </LazyBoundary>
            ) : currentView === 'offline_service' && homeV2 ? (
              <LazyBoundary>
                <OfflineServicePage onBack={() => setCurrentView('home')} />
              </LazyBoundary>
            ) : currentView === 'dashboard' && PRODUCT.features.ledo ? (
              <div className="space-y-4">
                <AgeBandDriftNotice drift={bandDrift} onStartT1Screening={startT1Screening} />
                <LedoDashboard
                  t1Blocked={outOfRangeCard}
                  childName={child.name}
                  completedScores={panelScores}
                  t2Dimensions={t2Verdicts}
                  onSelectDimension={selectDashboardDimension}
                  onViewReport={viewDashboardReport}
                  onStartT1Screening={startT1Screening}
                  onOpenT2={PRODUCT.features.ui1022 && PRODUCT.features.tier2And3 ? goToT2Entrance : undefined}
                />
                {/* 廣告橫幅（篩查系統，12/21，ADR-0024）：登入後才問，沒有廣告整塊不畫。 */}
                {PRODUCT.mode === 't1only' && userIdentity && <PromoBanner place="home" />}
              </div>
            ) : currentView === 'dashboard' ? (
              <div className="space-y-8 animate-fade-in">
                {/* Visual Hero Banner */}
                <div className="bg-gradient-to-r from-brand-forest via-brand-forest/95 to-brand-moss text-white p-6 md:p-8 rounded-3xl text-left shadow-lg relative overflow-hidden">
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent" />
                  <div className="absolute bottom-[-10px] right-[-10px] w-48 h-48 bg-white/5 rounded-full blur-2xl" />

                  <div className="relative z-10 max-w-2xl space-y-3.5">
                    {/*
                      系統只有一個名字（見 productConfig 的 brand 說明與
                      test/productNaming.structure.test.ts）。2026-09-11 之前這裡寫死
                      「儿童神经网络综合发展评估」，上面還掛一顆「儿童生长发育评定专家」
                      的膠囊 —— 頁首、分頁、頁尾好不容易統一了，家長往下捲一格又看到
                      第四、第五個名字。標題改讀同一個來源；膠囊拿掉，留著就是同一個
                      名字上下疊兩次。
                    */}
                    <h2 className="text-2xl md:text-3xl font-black font-sans leading-tight">
                      {PRODUCT.brand.headerTitle}
                    </h2>
                    <div className="flex flex-col gap-1">
                      <p className="text-xs text-brand-sand/90 font-medium"><span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-brand-moss/40 text-xs font-bold mr-1">1</span>点击「启动综合评估」，完成基础评估</p>
                      <p className="text-xs text-brand-sand/90 font-medium"><span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-brand-moss/40 text-xs font-bold mr-1">2</span>{PRODUCT.dashboard.stepTwoHint}{PRODUCT.dashboard.stepTwoIsPaid && <span className="inline-block ml-0.5 px-1 py-0 rounded bg-amber-400/90 text-xs font-bold text-brand-moss align-middle">VIP</span>}</p>
                    </div>
                  </div>
                </div>

                {/*
                  跨年齡段的提示。放在維度卡片**之上** —— 家長讀那九張卡片上的
                  燈號之前就得知道它們是用另一組題目測出來的。
                */}
                <AgeBandDriftNotice
                  drift={bandDrift}
                  onStartT1Screening={startT1Screening}
                />

                {outOfRangeCard}
                <DimensionGrid
                  completedScores={completedScores}
                  onSelectDimension={selectDashboardDimension}
                  deepAssessmentLocked={deepAssessmentLocked}
                  onViewReport={viewDashboardReport}
                  onStartT1Screening={startT1Screening}
                />
              </div>
            ) : currentView === 't1_screening' && outOfRangeCard ? (
              <div className="mx-auto w-full max-w-xl animate-fade-in">{outOfRangeCard}</div>
            ) : currentView === 't1_screening' && t1Access.locked ? (
              <T1Paywall access={t1Access} refresh={t1Access.refresh} onUnlocked={onT1Unlocked} onBack={() => setCurrentView('dashboard')} />
            ) : currentView === 't1_screening' ? (
              /* Global adaptive age-band comprehensive questionnaire T1 */
              <div className="animate-fade-in">
                <T1Screening
                  child={child}
                  answeredBefore={completedScores.some(s => s.tierId === 'T1')}
                  onBack={() => setCurrentView('dashboard')}
                  onSaveT1Results={(t1Scores, childWithSupplement) => {
                    // Overwrite state and save
                    const updated = completedScores.filter(s => s.tierId !== 'T1');
                    const finalScores = [...updated, ...t1Scores];
                    setCompletedScores(finalScores);
                    localStorage.setItem('senxinkang_scores', JSON.stringify(finalScores));
                    setViewingLiveT1(true);
                    if (PRODUCT.features.ui1022) {
                      // 1022（ADR-0014）：交卷那一下就存成績（中途關掉也不白做）、到報告頁就生成新的一份。
                      // 補充資料（issue #83）一起寫回孩子檔案。
                      const savedChild = childWithSupplement ?? child;
                      if (childWithSupplement) {
                        setChildProfile(childWithSupplement);
                        localStorage.setItem('senxinkang_child', JSON.stringify(childWithSupplement));
                      }
                      syncToCloud(savedChild, finalScores, orders, reportHistory);
                      setT1ReportGenerate(true); setFreshT1Report(true);
                    } else {
                      // Go straight to the live AI report instead of bouncing off the
                      // dashboard. The user still taps "一键启动 AI 突触分析" there, so
                      // finishing T1 never spends AI quota on its own.
                      setT1ReportGenerate(false); setFreshT1Report(false);
                    }
                    setActiveT1Record(null);
                    setActiveSpecializedRecordId(null);
                    setCurrentView('report');
                  }}
                />
              </div>
            ) : currentView === 'assessment' && activeDimension && PRODUCT.features.tier2And3 && !isRouteBlocked ? (
              /* Inside selected Portal Questions screen */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <AssessmentPanel
                    dimension={activeDimension}
                    child={child}
                    onBack={() => {
                      setCurrentView('dashboard');
                      setSelectedDimensionId(null);
                    }}
                    onSaveResult={handleSaveScore}
                    existingScores={completedScores}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 'report' ? (
              /* Detailed clinic analysis reports with server-side AI report features and Specialized Archive */
              viewingLiveT1 ? (
                <div className="animate-fade-in">
                  <AnalysisReport
                    loggedIn={Boolean(userIdentity)}
                    child={child}
                    completedScores={completedScores}
                    onBack={() => {
                      setViewingLiveT1(false);
                      setFocusBooking(false); setFocusT2(false);
                    }}
                    onSaveReportToHistory={handleSaveReportToHistory}
                    onT1Locked={PRODUCT.mode === 't1only' ? () => { t1ReportBlocked.current = true; t1Access.markLocked(); setCurrentView('t1_screening'); } : undefined}
                    // T2 入口只掛在即時報告上（票 #56）；B 沒有 T2。
                    t2={PRODUCT.features.tier2And3 ? { access: t2Access, freePeriod: t2FreePeriod, onUnlock: enterT2, onStart: enterT2, bonusMonth: trainingPass !== null && !t2FreePeriod } : undefined}
                    // B 在同一個位置放「到 A 做深度評估」（ADR-0009）；卡自己問伺服器交接開了沒。
                    handoff={PRODUCT.features.handoff === 'send' ? { onShowPrivacy: () => setShowPrivacyModal(true) } : undefined}
                    historicalRecord={null}
                    reportHistory={reportHistory}
                    resumeFrom={freshT1Report ? null : liveReportResume}
                    generateOnOpen={t1ReportGenerate}
                    focusT2={focusT2}
                    focusBooking={focusBooking}
                    focusBookingService={focusBookingService}
                    // 「线上干预训练指导」＝導覽列那一頁「线上干预」（2026-09-29）；B 沒有那一頁
                    onOpenTraining={PRODUCT.features.tier2And3 ? () => setCurrentView('training') : undefined}
                  />
                </div>
              ) : activeT1Record ? (
                <div className="animate-fade-in">
                  <AnalysisReport
                    loggedIn={Boolean(userIdentity)}
                    child={child}
                    completedScores={activeT1Record.scores}
                    onBack={() => {
                      setActiveT1Record(null);
                      setFocusBooking(false); setFocusT2(false);
                    }}
                    onSaveReportToHistory={handleSaveReportToHistory}
                    historicalRecord={activeT1Record}
                    reportHistory={reportHistory}
                    // 從干預包的「联系专家」進來時要捲到預約區塊 —— 這一支是
                    // `goToExpertBooking` 優先走的那一條路（已歸檔的報告帶著
                    // aiReport，區塊當場就在）。少了這個 prop，捲動只在即時報告
                    // 那一支生效，而那一支正好是區塊還沒出現的那一支。
                    focusBooking={focusBooking}
                    focusBookingService={focusBookingService}
                    // 「线上干预训练指导」＝導覽列那一頁「线上干预」（2026-09-29）；B 沒有那一頁
                    onOpenTraining={PRODUCT.features.tier2And3 ? () => setCurrentView('training') : undefined}
                  />
                </div>
              ) : PRODUCT.features.ledo ? (
                <LedoReportLibrary
                  childName={child?.name ?? ''}
                  t1Count={completedScores.filter(s => s.tierId === 'T1').length}
                  history={reportHistory.filter(r => r.type === 'T1_SCREENING')}
                  onOpenLive={() => { setT1ReportGenerate(false); setFreshT1Report(false); setViewingLiveT1(true); }}
                  onOpenDeepReport={PRODUCT.features.tier2And3 && PRODUCT.features.ui1022 && authToken ? id => {
                    setT2ReportGenerate(false);
                    setT2ReportId(id);
                    setCurrentView('t2_report');
                  } : undefined}
                  onOpenRecord={rec => {
                    setActiveT1Record(rec);
                    // 同舊版：從歸檔清單點進來的報告要從頭看起，清掉上一次「联系专家」留下的捲動旗標。
                    setFocusBooking(false); setFocusT2(false);
                  }}
                />
              ) : (
                <div className="animate-fade-in max-w-5xl mx-auto space-y-8 pb-12">
                  {/* Page header */}
                  <div className="bg-white px-6 py-6 rounded-3xl border border-brand-stone shadow-sm text-left flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-black text-brand-forest tracking-tight">综合发育评估报告库</h2>
                      <p className="text-xs text-brand-charcoal/80 font-medium mt-1">历次综合评估与专项深度评估数据资料库，符合隐私保护条款管理规范。</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs bg-brand-sage/60 border border-brand-stone/40 px-3 py-1 rounded-full text-brand-forest font-bold">
                        受测儿：{child?.name} ({child?.gender === 'boy' ? '男' : '女'})
                      </span>
                      <button
                        onClick={() => setCurrentView('dashboard')}
                        className="px-4 py-1.5 rounded-xl border border-brand-stone/80 text-xs font-bold hover:bg-brand-sage/20 transition"
                      >
                        返回控制面板
                      </button>
                    </div>
                  </div>

                  {/* 2-Column Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Left side: T1 screening reports (full width) */}
                    <div className="lg:col-span-12 bg-white border border-brand-stone rounded-3xl p-6 shadow-sm space-y-6 text-left">
                      <div className="flex items-center justify-between border-b border-brand-stone/60 pb-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-brand-sage/60 rounded-lg flex items-center justify-center text-brand-forest">
                            <Layers size={16} />
                          </div>
                          <div>
                            <h3 className="text-sm font-black text-brand-charcoal">{PRODUCT.features.ui1022 ? WORDING_1022.report.listItemTitle : '儿少综合发展评估报告'}</h3>
                            <p className="text-xs text-brand-charcoal/80">9维度多感官神经网络基础评估</p>
                          </div>
                        </div>
                        <span className="text-xs font-bold bg-brand-sage px-2 py-0.5 rounded text-brand-forest">评估层</span>
                      </div>

                      {/* Live Screening Card */}
                      <div className="bg-brand-sage/20 border border-brand-stone/60 rounded-2xl p-4 space-y-3">
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="text-xs bg-brand-forest text-white font-extrabold px-1.5 py-0.5 rounded">实时动态</span>
                            <h4 className="text-xs font-bold mt-1.5 text-brand-charcoal">当前全维动态脑智评估进度</h4>
                            <p className="text-xs text-brand-charcoal/80 mt-0.5">基于已导入的测评分数实时核算</p>
                          </div>
                          <span className="text-xs font-extrabold text-brand-forest">{completedScores.filter(s => s.tierId === 'T1').length}/9 维度</span>
                        </div>
                        <button
                          onClick={() => { setT1ReportGenerate(false); setFreshT1Report(false); setViewingLiveT1(true); }}
                          className="w-full py-2 bg-brand-forest hover:bg-brand-forest-dark text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md shadow-brand-forest/10"
                        >
                          <Sparkles size={12} />
                          查看实时综合评估报告
                        </button>
                      </div>

                      {/* Saved T1 Reports History List */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-bold text-brand-charcoal/80">已存归档报告：</h4>
                        {reportHistory.filter(r => r.type === 'T1_SCREENING').length === 0 ? (
                          <div className="border border-dashed border-brand-stone rounded-2xl py-6 px-4 text-center text-xs text-brand-charcoal/80">
                            暂无归档的综合评估
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                            {reportHistory
                              .filter(r => r.type === 'T1_SCREENING')
                              .map(rec => {
                                const delayCount = rec.scores.filter(s => s.status === 'delay').length;
                                return (
                                  <div
                                    key={rec.id}
                                    onClick={() => {
                                      setActiveT1Record(rec);
                                      // 從歸檔清單點進來的報告要從頭看起。
                                      // `focusBooking` 是上一次「联系专家」留下的
                                      // 旗標，不清掉就會把這一份也捲到預約區塊。
                                      setFocusBooking(false); setFocusT2(false);
                                    }}
                                    className="border border-brand-stone/60 hover:border-brand-forest/60 hover:bg-brand-sage/5 rounded-2xl p-3.5 text-left cursor-pointer transition group"
                                  >
                                    <div className="flex justify-between items-center">
                                      <span className="text-xs text-brand-charcoal/80 font-bold">
                                        {new Date(rec.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                      <span className="text-xs text-brand-forest font-bold flex items-center gap-0.5 group-hover:underline">
                                        查看报告 <ChevronRight size={10} />
                                      </span>
                                    </div>
                                    <h5 className="text-xs font-bold text-brand-charcoal mt-1">{PRODUCT.features.ui1022 ? WORDING_1022.report.listItemTitle : '儿少综合发展评估报告'}</h5>
                                    <div className="flex items-center gap-2 mt-2">
                                      <span className="text-xs bg-red-50 text-red-600 border border-red-100 rounded px-1.5 font-medium">
                                        {STATUS_WORDING.delay.label}: {delayCount}
                                      </span>
                                      <span className="text-xs bg-brand-sage/40 text-brand-forest border border-brand-stone/40 rounded px-1.5 font-medium">
                                        已测: {rec.scores.length}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 2026-09-16：右欄的「T2/T3 专项报告」區塊拿掉 —— T2 v2 的報告在作答清單那頁，舊 T3 已從家長端下架。 */}
                  </div>
                </div>
              )
            ) : currentView === 'specialized_report' && PRODUCT.features.tier2And3 ? (
              /* Display high-fidelity multi-dimensional T2/T3 specialized report */
              <div className="animate-fade-in">
                {reportHistory.find(r => r.id === activeSpecializedRecordId) ? (
                  <LazyBoundary>
                    <SpecializedReportView
                      record={reportHistory.find(r => r.id === activeSpecializedRecordId)!}
                      onBack={() => {
                        setCurrentView('report');
                        setActiveSpecializedRecordId(null);
                      }}
                      onGoToMall={PRODUCT.features.mall && !mall.on ? () => {
                        setCurrentView('mall');
                        setActiveSpecializedRecordId(null);
                      } : undefined}
                    />
                  </LazyBoundary>
                ) : (
                  <div className="py-12 bg-white rounded-3xl border border-brand-stone p-8 text-center text-brand-charcoal/80">
                    <p>无法加载指定专项评估报告，请返回重试</p>
                    <button
                      onClick={() => setCurrentView('report')}
                      className="mt-4 px-4 py-2 bg-brand-forest text-white rounded-xl text-xs font-bold"
                    >
                      返回报告归档库
                    </button>
                  </div>
                )}
              </div>
            ) : currentView === 'paywall' && PRODUCT.features.tier2And3 && PRODUCT.features.paywall ? (
              /* 整份 T2 深度評估的付費解鎖牆（僅專案 A）—— 一個入口、一個價格 */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <Paywall
                    priceFen={unlockPriceFen}
                    isDemo={t2Access === 'demo'}
                    alipay={alipayOn}
                    onBack={() => setCurrentView('dashboard')}
                    onAlreadyUnlocked={() => {
                      // 別的分頁買完了 —— 記下權益後把他送回原本要去的地方，
                      // 不讓家長再付一次，也不讓他回總覽自己再找一次。
                      setT2Unlocked(true);
                      if (paywallReturn?.target === 'language_special') {
                        setCurrentView('language_special');
                        return;
                      }
                      if (paywallReturn?.target === 't2') {
                        // 從 T1 報告的 T2 入口過來的：送回那份報告，入口會以已解鎖的樣子重畫，並捲到那張卡。
                        setViewingLiveT1(true);
                        setT1ReportGenerate(false); setFreshT1Report(false);
                        setActiveT1Record(null);
                        setFocusT2(true);
                        setCurrentView('report');
                        return;
                      }
                      if (paywallReturn) setSelectedDimensionId(paywallReturn.dimensionId);
                      setCurrentView('assessment');
                    }}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 't2_assessment' && PRODUCT.features.tier2And3 && !isRouteBlocked ? (
              /* T2 深度評估的逐支作答（票 #58）：只有解鎖後到得了；回去是即時 T1 報告（入口在那裡） */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <T2Assessment
                    onBack={() => {
                      setViewingLiveT1(true);
                      setT1ReportGenerate(false); setFreshT1Report(false);
                      setActiveT1Record(null);
                      setCurrentView('report');
                    }}
                    onOpenReport={generate => {
                      setT2ReportGenerate(generate);
                      setT2ReportId(null);
                      setCurrentView('t2_report');
                    }}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 't2_report' && PRODUCT.features.tier2And3 && !isRouteBlocked ? (
              /* T2 深度評估的報告頁（票 #61）：從作答清單進來；沒有問卷／配不到活動的維度導向預約表（在 T1 報告頁裡） */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <T2Report
                    childName={child?.name}
                    key={t2ReportId ?? 'latest'}
                    generateOnOpen={t2ReportGenerate}
                    reportId={t2ReportId}
                    onBack={() => {
                      if (t2ReportId === null) { setCurrentView('t2_assessment'); return; }
                      setViewingLiveT1(false);
                      setActiveT1Record(null);
                      setCurrentView('report');
                    }}
                    onBookService={type => goToExpertBooking(type)}
                    // 1022：報告裡那張「线上家庭个性化训练」卡與首頁同一個去處（方案頁；已開通的在那裡直接進去，2026-11-11）
                    onOpenTraining={PRODUCT.features.ui1022 ? () => openHomeTarget('training') : () => setCurrentView('training')}
                    trainingActive={trainingPass?.active ? { endsOn: trainingPass.endsOn } : null}
                    onOpenForms={enterT2}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 'training_plan' && PRODUCT.features.tier2And3 && trainingPass !== null ? (
              <LazyBoundary>
                <TrainingPlanPage
                  loggedIn={Boolean(userIdentity)}
                  active={trainingPass.active ? { endsOn: trainingPass.endsOn } : undefined}
                  onActivated={() => setUnlocksNonce(n => n + 1)}
                  onGoTraining={() => setCurrentView('training')}
                  alipay={alipayOn}
                  onPay={async (months, method) => {
                    // 訓練計劃付款（#111）：伺服器照設定的價錢開單。微信裡調起 JSAPI、付完問伺服器查單再重讀使用權；
                    // 微信外拿到 H5 網址就跳過去，回來時 `/api/unlocks` 會重讀（`startPayment`）。
                    try {
                      const outcome = await startPayment({ scope: 'plan', months }, undefined, method);
                      if (outcome.kind === 'already') {
                        // 剛才那一張其實已經付成功（換付款方式時伺服器先查了舊單）：直接帶過去，不再付一次
                        setUnlocksNonce(n => n + 1);
                        setCurrentView('training');
                      } else if (outcome.kind === 'jsapi') {
                        if (outcome.result === 'cancel') return;
                        // 付完直接帶去線上家庭訓練（2026-11-10 使用者：付完還停在方案頁、看不出成功，又按了兩次開通）。
                        // 回呼可能比畫面慢一點：查單最多 5 次、每次隔 1.5 秒；查到成功才跳，查不到就說確認中。
                        let paid = false;
                        for (let i = 0; i < 5 && !paid; i++) {
                          if (i > 0) await new Promise(r => setTimeout(r, 1500));
                          const resp = await authFetch(`/api/payment/status?outTradeNo=${encodeURIComponent(outcome.outTradeNo)}`).catch(() => null);
                          const body = resp && resp.ok ? await resp.json().catch(() => null) : null;
                          paid = body?.status === 'success';
                        }
                        setUnlocksNonce(n => n + 1);
                        if (paid) setCurrentView('training');
                        else if (outcome.result === 'ok') alert('付款结果确认中，稍后在「线上家庭训练」查看是否已开通，请不要重复付款。');
                      } else if (outcome.kind === 'not_ready') {
                        alert(outcome.reason || '暂时无法付款，请稍后再试。');
                      }
                    } catch (err: any) {
                      alert(err?.message || '网络连接异常，请稍后再试。');
                    }
                  }}
                />
              </LazyBoundary>
            ) : currentView === 'training' && PRODUCT.features.tier2And3 ? (
              /*
                线上干预（2026-09-28 起從導覽列開，不在報告裡）。要先買過 T2，再在 T2 報告裡另外買（ADR-0012；
                src/t2/trainingGate.ts，現在免費）；沒買 T2、沒有報告時頁面自己說要先做什麼。
              */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <TrainingPage
                    trainingPass={trainingPass}
                    onOpenPlans={() => setCurrentView('training_plan')}
                    childName={child?.name}
                    onBookService={type => goToExpertBooking(type)}
                    onGoToT2={goToT2Entrance}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 'language_special' && PRODUCT.features.tier2And3 && !isRouteBlocked ? (
              /* Deep Language and SLP Diagnostic Assessment Page */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <LanguageSpecialAssessment
                    child={child}
                    onBack={() => setCurrentView('report')}
                  />
                </LazyBoundary>
              </div>
            ) : currentView === 'mall' && (mall.on || !mall.ready) ? (
              /* 商城商品（`MALL_V2`）。還沒問完先畫它的「正在读取」，不先露出原來那個付款是假的商城。 */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <MallPage />
                </LazyBoundary>
              </div>
            ) : currentView === 'mall' && PRODUCT.features.mall ? (
              /* Products purchase & Logistics tracker */
              <div className="animate-fade-in">
                <LazyBoundary>
                  <WearablesMall
                    orders={orders}
                    onPlaceOrder={handlePlaceOrder}
                    onUpdateOrderStatus={handleUpdateOrderStatus}
                  />
                </LazyBoundary>
              </div>
            ) : (
              /* Fallback safety view if state gets misaligned */
              <div className="py-12 bg-white rounded-3xl border border-brand-stone p-8 text-center text-brand-charcoal/80">
                <p>视图丢失，请点击头部“评估面板”重新载入</p>
              </div>
            )}

          </div>
        )}
      </main>

      {/* Aesthetic footer */}
      {LEDO_TAB_BAR && child && <LedoTabBar items={navItems} />}

      {/* 1022（簡報 10/22 第 3、6 頁、11/03 第 4 頁「缩小 1/2」）：字已是最小的 12px，改縮留白與行距、版權與條款併成一行。 */}
      <footer className={`bg-white border-t border-brand-stone/60 ${PRODUCT.features.ui1022 ? 'py-2.5 mt-8 leading-snug' : 'py-6 mt-16'}${LEDO_TAB_BAR && child ? ' max-lg:pb-28' : ''} text-center text-xs text-brand-charcoal/80 font-medium relative z-10`}>
        <div className={PRODUCT.features.ui1022 ? 'max-w-7xl mx-auto px-4 flex flex-wrap justify-center items-center gap-x-3 gap-y-0.5 max-sm:[&>p]:w-full [&>div]:contents [&_div]:pt-0' : 'max-w-7xl mx-auto px-4 space-y-2'}>
          <p>{tr(PRODUCT.brand.copyright, `© 2026 ${PRODUCT.brand.headerTitleEn}`)}</p>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
            <button onClick={() => setShowServiceModal(true)} className="py-1.5 whitespace-nowrap hover:text-brand-forest transition-colors cursor-pointer">{tr('服务及免责条款', 'Terms of Service')}</button>
            <span>•</span>
            <button onClick={() => setShowPrivacyModal(true)} className="py-1.5 whitespace-nowrap hover:text-brand-forest transition-colors cursor-pointer">{tr('隐私保护条款', 'Privacy Policy')}</button>
            {/* 服务与价格（只在 A）：不用登入的公開頁，微信支付 H5 審核要從首頁走得到。 */}
            {PRODUCT.mode === 'full' && (<>
            <span>•</span>
            <a id="footer-services" href="/services" className="py-1.5 whitespace-nowrap hover:text-brand-forest transition-colors">{tr('服务与价格', 'Services & Pricing')}</a>
            </>)}
            {/* 1022：頁尾只留版權、兩個條款、備案號（暫採：歸檔聲明從頁尾拿掉；它連的 `#specs` 站上本來就沒有這個錨點）。 */}
            {!PRODUCT.features.ui1022 && (<>
            <span>•</span>
            <a href="#specs" className="whitespace-nowrap hover:text-brand-forest transition-colors">发育评估量表归档声明</a>
            </>)}
          </div>
          {/* 備案號。未設定時整段不渲染 —— 見 BeianFooter 的說明。 */}
          <BeianFooter />
        </div>
      </footer>

      {isEditingProfile && child && (
        <EditProfileModal
          child={child}
          onSave={handleUpdateChild}
          onClose={() => setIsEditingProfile(false)}
          onResetAll={handleClearProfile}
        />
      )}

      {/* 隐私保护条款弹窗 */}
      {showWecomQr && <WecomQrModal onClose={() => setShowWecomQr(false)} />}

      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowPrivacyModal(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 标题栏 */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-brand-stone/30 bg-gradient-to-r from-brand-sage/20 to-brand-cream/30">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-brand-moss rounded-xl flex items-center justify-center">
                  <ShieldCheck size={16} className="text-white" />
                </div>
                <h2 className="text-base font-black text-brand-forest">{tr('隐私保护条款', 'Privacy Policy')}</h2>
              </div>
              <button
                onClick={() => setShowPrivacyModal(false)}
                className="w-7 h-7 rounded-full bg-brand-stone/20 hover:bg-brand-stone/40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="text-brand-charcoal/80 text-sm font-bold">✕</span>
              </button>
            </div>

            {/* 内容区 */}
            <div className="overflow-y-auto px-6 py-5 space-y-5 text-xs text-brand-charcoal/80 leading-relaxed">
              <PrivacyTerms />
              <LegalFooterLine docs={['privacy']} />
            </div>
          </div>
        </div>
      )}

      {/* 服务及免责条款弹窗 */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowServiceModal(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 标题栏 */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-brand-stone/30 bg-gradient-to-r from-brand-sage/20 to-brand-cream/30">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-brand-moss rounded-xl flex items-center justify-center">
                  <FileText size={16} className="text-white" />
                </div>
                <h2 className="text-base font-black text-brand-forest">{tr('服务及免责条款', 'Terms of Service')}</h2>
              </div>
              <button
                onClick={() => setShowServiceModal(false)}
                className="w-7 h-7 rounded-full bg-brand-stone/20 hover:bg-brand-stone/40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="text-brand-charcoal/80 text-sm font-bold">✕</span>
              </button>
            </div>

            {/* 内容区 */}
            <div className="overflow-y-auto px-6 py-5 space-y-5 text-xs text-brand-charcoal/80 leading-relaxed">
              <ServiceTerms />
              <LegalFooterLine docs={['service']} />
            </div>
          </div>
        </div>
      )}
    </div>
    </DesktopLayoutScope.Provider>
  );
}
