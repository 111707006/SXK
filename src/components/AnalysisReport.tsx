import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Child, DimensionScore, AssessmentRecord } from '../types';
import { authFetch } from '../utils/api';
import { formatAge } from '../utils/dateUtils';
import { bookingDateError, bookingWindow } from '../utils/bookingWindow';
import { useToday } from '../utils/useToday';
import {
  ArrowLeft, Brain, Sparkles, CheckCircle2, AlertTriangle, AlertCircle, RefreshCw, Printer,
  Activity, MessageSquare, Smile, BookOpen, Target, Home, Heart, Calendar, User, Phone, Check,
  Loader2, QrCode
} from 'lucide-react';
import { DIMENSIONS_DATA } from '../data';
import { PRODUCT } from '../productConfig';
import PromoBanner from './PromoBanner';
import { peekDeviceId } from '../utils/deviceId';
import {
  DEFAULT_SERVICE_TYPE,
  describeServiceType,
  serviceAvailability,
  type ServiceType,
} from '../utils/serviceTypes';
import { ServiceNote, serviceChoices } from './serviceChoices';
import {
  emptySpecialistsMessage,
  useReportSpecialists,
  type ReportSpecialist,
} from '../utils/specialists';
import { BUILTIN_SPECIALISTS } from '../builtinSpecialists';
import { STATUS_WORDING } from '../utils/statusWording';
import LedoReportSummary from './ledo/LedoReportSummary';
import ReportBody from './ReportBody';
import PrintButton from './PrintButton';
import { WORDING_1022 } from '../wording1022';
import { useReportLayout } from '../utils/reportLayout';
import { reportProducts, useMall } from '../mall/useMall';
import T2Entrance from './T2Entrance';
import { WecomQrBlock, WecomQrModal, expertBookingIsQr } from './WecomQr';
import { useWecomQrSrc } from './useWecomQrSrc';
import HandoffCard from './HandoffCard';
import type { DimensionAccess } from '../utils/access';
import { useDesktopLayout } from '../desktop/useDesktopLayout';
import { trFor, useLang } from '../i18n/lang';
import { serverErrorText } from '../i18n/serverErrors';
import { reportLangOf } from '../t1report/shape';
import { formatAgeIn, genderIn } from '../i18n/common';

/** 沒有照片時的替代標記 —— 合作公司多半不會有每位治療師的沙龍照。 */
function SpecialistAvatar({ spec, size }: { spec: ReportSpecialist; size: number }) {
  if (spec.avatarUrl) {
    return (
      <img
        src={spec.avatarUrl}
        alt={spec.name}
        referrerPolicy="no-referrer"
        className="rounded-full object-cover border border-brand-stone/80"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full bg-brand-sage/30 border border-brand-stone/80 flex items-center justify-center text-brand-forest font-bold"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {spec.name.slice(0, 1)}
    </div>
  );
}

const IconComponent = ({ name, size = 20 }: { name: string; size?: number }) => {
  switch (name) {
    case 'Activity': return <Activity size={size} />;
    case 'Sparkles': return <Sparkles size={size} />;
    case 'Brain': return <Brain size={size} />;
    case 'MessageSquare': return <MessageSquare size={size} />;
    case 'Smile': return <Smile size={size} />;
    case 'BookOpen': return <BookOpen size={size} />;
    case 'Target': return <Target size={size} />;
    case 'Home': return <Home size={size} />;
    case 'Heart': return <Heart size={size} />;
    default: return <Brain size={size} />;
  }
};

/**
 * 掃碼把報告帶回家（issue #22）。
 *
 * 場景是合作公司的 iPad：家長看完報告，掃畫面上的二維碼，同一份報告就在他自己
 * 的手機上打開，而且之後隨時打得開。
 *
 * ⚠️ **那條連結永久有效，而且沒有撤回手段** —— 二維碼被拍到就等於那份報告永久
 * 公開。這個取捨由產品端在規格階段選定（issue #22），不是遺漏；剩下的防線是
 * token 猜不到（32 位元組亂數，見 `src/utils/reportLink.ts`）。
 *
 * 二維碼由**伺服器**畫好（SVG），前端只負責顯示：一份報告只需要畫一次，
 * 把整個編碼器塞進瀏覽器包裡不划算。
 *
 * 三種狀態各自有明確的畫面，沒有一種是「什麼都不說」：
 *   - 還沒好 → 一句「正在产生…」
 *   - 這個部署沒有資料庫（`available: false`）→ **整張卡片不出現**。做不出永久
 *     連結時，一張掃出來是 404 的二維碼比沒有二維碼糟得多。
 *   - 失敗 → 說出來，不留一個空框。
 */
function ReportTakeawayCard({ reportId }: { reportId: string | null }) {
  const lang = useLang();
  const tr = trFor(lang);
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'ready'; qrSvg: string }
    | { kind: 'unavailable' }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' });

  useEffect(() => {
    // 沒有報告編號（還沒存進歷史）或沒登入就不要問 —— 連結綁在帳號上，
    // 匿名的裝置紀錄沒有 user id 可以綁，問了只會拿到 401。
    const token = localStorage.getItem('senxinkang_token');
    if (!reportId || !token) {
      setState({ kind: 'idle' });
      return;
    }

    let cancelled = false;
    setState({ kind: 'loading' });
    (async () => {
      try {
        const resp = await fetch('/api/report-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ reportId }),
        });
        const data = await resp.json().catch(() => ({}));
        if (cancelled) return;
        if (!resp.ok) throw new Error(serverErrorText(lang, data.error, '报告链接生成失败，请稍后再试。', 'Could not create the report link. Please try again later.'));
        if (!data.available) {
          setState({ kind: 'unavailable' });
          return;
        }
        setState({ kind: 'ready', qrSvg: data.qrSvg });
      } catch (err: any) {
        if (!cancelled) setState({ kind: 'error', message: err.message || tr('报告链接生成失败，请稍后再试。', 'Could not create the report link. Please try again later.') });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  if (state.kind === 'idle' || state.kind === 'unavailable') return null;

  return (
    // `print:hidden`：列印出來的那張紙上不需要一個指回螢幕的二維碼，
    // 而且既有的「打印报告」行為不該因為多了這張卡片而改變。
    <div className="print:hidden bg-white border border-brand-stone rounded-3xl p-6 mt-6 text-left flex flex-col sm:flex-row items-center gap-5">
      {/*
        144px 是量出來的下限，不是隨手挑的。這串網址編出來是 37×37 個模組，
        144px 下每個模組約 3.9px —— 隔著 iPad 的反光用另一支手機拍還讀得到。
        再小（例如 112px，約 3px）在髒鏡頭上就開始失敗，而失敗的樣子是家長
        對著螢幕舉半天手機，什麼都沒發生。
      */}
      <div className="w-40 h-40 shrink-0 flex items-center justify-center rounded-2xl border border-brand-stone/60 bg-brand-cream/30">
        {state.kind === 'ready' ? (
          <img
            // 伺服器畫好的 SVG 以 data URI 帶進來，不用 dangerouslySetInnerHTML ——
            // 這張圖沒有任何理由需要注入 HTML 的能力。
            src={`data:image/svg+xml;utf8,${encodeURIComponent(state.qrSvg)}`}
            alt={tr('扫码在手机上打开这份报告', 'Scan to open this report on your phone')}
            className="w-36 h-36"
          />
        ) : (
          <QrCode size={36} className="text-brand-charcoal/80" />
        )}
      </div>

      <div className="space-y-1.5 text-center sm:text-left">
        <h3 className="text-sm font-bold text-brand-forest flex items-center gap-1.5 justify-center sm:justify-start">
          <QrCode size={15} className="text-brand-moss" />
          {tr('把这份报告带回家', 'Take this report home')}
        </h3>
        {state.kind === 'loading' && (
          <p className="text-xs text-brand-charcoal/80">{tr('正在生成报告链接…', 'Creating the report link…')}</p>
        )}
        {state.kind === 'error' && (
          <p className="text-xs text-rose-600">{state.message}</p>
        )}
        {/* 只留這一句（客戶 10/17，規格 client-changes-2026-10-17 §2.2 第 4 點）：網址與提醒句拿掉了。 */}
        {state.kind === 'ready' && (
          <p className="text-xs text-brand-charcoal/80 leading-relaxed max-w-md">
            {tr(PRODUCT.features.ui1022 ? WORDING_1022.report.qrHint : '用手机相机扫一下，这份报告就会在您自己的手机上打开，之后随时都能再看。', 'Scan the QR code (or long-press it) to open this report on your own phone and come back to it any time.')}
          </p>
        )}
      </div>
    </div>
  );
}

interface AnalysisReportProps {
  child: Child;
  completedScores: DimensionScore[];
  onBack: () => void;
  onSaveReportToHistory: (record: AssessmentRecord) => void;
  /** T1 收費（篩查系統，`src/t1pay/`）：伺服器說還沒解鎖，帶去收費頁。 */
  onT1Locked?: () => void;
  /** 家長已登入（廣告橫幅只給登入後的家長，篩查系統，ADR-0024）。 */
  loggedIn?: boolean;
  /**
   * T2 深度評估入口（票 #56）。專案 B 不會收到（`features.tier2And3` 為 false）；
   * 只在**即時**報告上出現（`historicalRecord` 為 null）—— plan 是伺服器依最新篩查算的，
   * 掛在一份舊報告底下會對不上那份報告的判定。
   */
  t2?: { access: DimensionAccess; freePeriod?: boolean; onUnlock: () => void; onStart: () => void; /** 伺服器開著訓練計劃（`TRAINING_PLAN`）：做完 T2 附送一個月，卡上才寫。 */ bonusMonth?: boolean };
  /**
   * B→A 交接（ADR-0009）：專案 B 在 T2 插槽的位置放「到 A 做深度評估」那張卡。A 不會收到（A 有 `t2`）。
   * 同 `t2`，只掛在即時報告上 —— 帶過去的是**現在**的篩查。卡自己問伺服器交接開了沒，沒開就不出現。
   */
  handoff?: { onShowPrivacy: () => void };
  historicalRecord?: AssessmentRecord | null;
  /**
   * 開啟後自動捲到專家預約區塊。專案 B 的維度卡片會走這條路 ——
   * 家長點了亮燈的維度，就直接把他帶到諮詢入口。
   */
  focusBooking?: boolean;
  /**
   * 與 `focusBooking` 一起用：不只捲到預約區塊，還直接開預約表並預選這一種服務。
   * T2 報告頁（票 #61）導向四種服務時走這條路 —— 預約表在這一頁裡，那一頁帶著類型過來。
   */
  focusBookingService?: ServiceType | null;
  /**
   * 即時報告接續上一次生成的那一份（只在 `historicalRecord` 為 null 時看）。
   *
   * 生成的報告本來只活在這個元件的 state 裡：去一趟付費牆再回來，元件重掛，
   * 家長看到的又是「一键生成」—— 付完錢先得再等一次 AI、再找一次 T2 入口。
   * 生成時已經歸檔一份（`onSaveReportToHistory`），App 從歷史裡挑出**分數與現在
   * 完全相同**的最新一筆傳進來，這裡直接接著顯示；分數變了就不會傳，照舊從頭生成。
   */
  resumeFrom?: AssessmentRecord | null;
  /**
   * 一進來就生成（面板上「生成全维 AI 深度评估报告」那顆按鈕，2026-09-16）。
   * 按鈕的字是「生成」，跳到這頁再要家長按一次「一键生成」是多一步。
   * 已經有報告（`resumeFrom` 接上、或歷史紀錄）就不再打一次 —— 只在什麼都沒有時才生成。
   */
  generateOnOpen?: boolean;
  /**
   * 一進來就捲到 T2 入口那張卡（付費／跳過付費之後回來，2026-09-16）。
   * 家長剛在那張卡上按了「解鎖」，回來應該停在同一張卡上看到它變成「開始作答」，不該從頁首再滑一次。
   */
  focusT2?: boolean;
  /**
   * 「线上干预训练指导」那一顆 → 導覽列那一頁「线上干预」（2026-09-29 使用者：四種並列，线上干预训练指导
   * 就是那一頁）。只有專案 A 有那一頁；沒給的話那一顆灰掉（`serviceChoices`）。
   */
  onOpenTraining?: () => void;
  /**
   * 這位家長的報告歷史。新版 T1 報告（`T1_REPORT_REAL`）的「历次筛查对照」畫的就是它；舊版不看。
   */
  reportHistory?: AssessmentRecord[];
}

export default function AnalysisReport({ child, completedScores, onBack, onSaveReportToHistory, onT1Locked, loggedIn, t2, handoff, historicalRecord, focusBooking, focusBookingService, resumeFrom, generateOnOpen, focusT2, onOpenTraining, reportHistory }: AnalysisReportProps) {
  const resumed = !historicalRecord && resumeFrom?.aiReport ? resumeFrom : null;
  // 電腦版側欄工作台：報告寬一點，ReportBody 裡兩兩並排。
  const desk = useDesktopLayout();
  const lang = useLang();
  const tr = trFor(lang);
  const hasT1 = completedScores.some(s => s.tierId === 'T1');
  /**
   * 1022（issue #82）：還沒有 T1 成績的家長（T1 範圍外的孩子從紅燈卡來約專家）—— 沒有報告可生成，
   * 這一頁只畫專家預約。
   */
  const bookingOnly = PRODUCT.features.ui1022 && !hasT1 && !historicalRecord;
  const [loading, setLoading] = useState(false);
  const [aiReport, setAiReport] = useState<AssessmentRecord['aiReport'] | null>(() => resumed?.aiReport ?? null);
  // 三態：true = AI 生成、false = 本地模板兜底、null = 來源不明（舊的歷史紀錄沒存這個旗標）
  const [isAiGenerated, setIsAiGenerated] = useState<boolean | null>(() => (resumed ? (resumed.isAiGenerated ?? null) : false));
  const [error, setError] = useState('');
  /**
   * 這份報告在歷史紀錄裡的編號 —— 掃碼連結綁的就是它（issue #22）。
   *
   * 從歷史紀錄開啟時是那一筆的 id；現場生成時是剛存下去的那一筆。`null` 代表
   * 還沒有報告可以帶走（尚未生成），此時二維碼那張卡片整個不出現。
   */
  const [reportId, setReportId] = useState<string | null>(() => resumed?.id ?? null);
  /** 這份報告的產生時間（歷次對照只算到它為止）。與 `reportId` 同時設。 */
  const [reportCreatedAt, setReportCreatedAt] = useState<string | null>(() => resumed?.createdAt ?? null);

  /**
   * 這份報告該用誰的年齡來讀。
   *
   * 看歷史紀錄時是**那一次篩查當下**的孩子（測評月齡），不是今天的孩子 ——
   * 分數是照那個年齡段的題目算出來的，配上今天的年齡就沒有人讀得懂了。
   * 只有現場產出的新報告才用 `child`，那時兩者本來就是同一個。
   */
  const reportChild = historicalRecord?.child ?? child;

  useEffect(() => {
    if (historicalRecord && historicalRecord.aiReport) {
      setAiReport(historicalRecord.aiReport);
      // 舊紀錄沒有 isAiGenerated 欄位，此時來源不明，不能預設成 AI 生成
      setIsAiGenerated(historicalRecord.isAiGenerated ?? null);
      setReportId(historicalRecord.id);
      setReportCreatedAt(historicalRecord.createdAt);
    }
  }, [historicalRecord]);

  const [showBookingModal, setShowBookingModal] = useState(false);
  /** 1022：預約改成企業微信二維碼（`expertBookingIsQr`）。 */
  const [showWecomQr, setShowWecomQr] = useState(false);
  /** 客服二維碼：後台「合作公司」分頁可以換（`/api/wecom-qr`），讀不到用內建的。`undefined`＝還在問。 */
  const wecomQrSrc = useWecomQrSrc();
  /** `focusBookingService` 已經自動開過一次表；`focusBooking` 回到 false 時重置。 */
  const bookingAutoOpenedRef = useRef(false);
  /**
   * 家長要約哪一種服務（issue #21）。
   *
   * 預設是既有的線上諮詢說明 —— 那是絕大多數家長要的東西，也是這個功能之前
   * 唯一存在的那一種。四種共用同一張表、同一個通知、同一個後台分頁。
   */
  const [serviceType, setServiceType] = useState<ServiceType>(DEFAULT_SERVICE_TYPE);
  const currentService = describeServiceType(serviceType);
  // 專案 A 是內建的三位；專案 B 是這位家長所屬合作公司的專家。
  const { specialists, reason: specialistsReason } = useReportSpecialists(BUILTIN_SPECIALISTS);
  const [selectedSpecialist, setSelectedSpecialist] = useState<string>('');
  const currentSpecialist = specialists.find(s => s.id === selectedSpecialist) ?? null;
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  // 區間跟著今天走。凍在掛載當下的話，開著不動的分頁跨過午夜就會拿昨天的區間
  // 在驗，於是「今天」變成一個可以預約的日子 —— 而專家排不進去。
  const today = useToday();
  const bookingRange = useMemo(() => bookingWindow(today), [today]);
  const [bookingDate, setBookingDate] = useState<string>(() => bookingWindow(today).min);
  const [parentName, setParentName] = useState<string>('');
  const [parentPhone, setParentPhone] = useState<string>('');
  const [bookingStatus, setBookingStatus] = useState<'idle' | 'success'>('idle');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const bookingSectionRef = useRef<HTMLDivElement>(null);
  const t2SlotRef = useRef<HTMLDivElement>(null);
  // 報告版面的開關（#71）：開著時 T2 卡在專家預約上面，關著在二維碼卡上面。
  const layout = useReportLayout();
  const mall = useMall();

  // 付費回來：報告在（接續上一份）、入口卡在，就捲到那張卡。只捲一次。
  const t2AutoScrolledRef = useRef(false);
  useEffect(() => {
    if (!focusT2) { t2AutoScrolledRef.current = false; return; }
    if (t2AutoScrolledRef.current || !aiReport) return;
    // 版面開關還沒問完不捲：捲完才換版的話，T2 卡被移到預約上面，畫面停在一個不相干的地方。
    if (!layout.ready) return;
    // 報告底下的圖表是掛上去之後才長高的，捲一次會被後面的版面位移推回去；
    // 捲兩次（畫完那一輪、圖表長完之後），用瞬間捲不用平滑 —— 平滑捲會被位移打斷。
    // 「捲過了」在真的捲到時才記：StrictMode 會把 effect 跑兩次，第一次的計時器被清掉，
    // 先記的話第二次就以為捲過了。
    const scroll = () => {
      t2SlotRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
      t2AutoScrolledRef.current = true;
    };
    const timers = [setTimeout(scroll, 250), setTimeout(scroll, 1200)];
    return () => timers.forEach(clearTimeout);
  }, [focusT2, aiReport, layout.ready, layout.noWeeklyPlan]);

  // 名單是非同步來的，預設選擇不能寫死成 'spec-1' —— 那個 id 在合作公司的名單裡
  // 根本不存在，會讓「已選定」與「選了一個不存在的人」長得一模一樣。
  //
  // 比對在 effect 裡直接做，**不放進 setState 的 updater**：updater 必須是純函式，
  // React 會在 StrictMode 下重複呼叫、也可能在並行渲染時丟棄後重跑，在裡面順手
  // 改另一個 state 遲早會產生只在特定排程下重現的錯誤狀態。
  useEffect(() => {
    if (specialists.length === 0) {
      setSelectedSpecialist('');
      setSelectedSlot('');
      return;
    }
    // 目前選的人還在新名單裡就不要動他 —— 名單重新抓取不該把使用者選到一半的
    // 預約洗掉。不在了才換成第一位，並清掉屬於前一位的時段。
    setSelectedSpecialist(prev => {
      if (specialists.some(s => s.id === prev)) return prev;
      return specialists[0].id;
    });
    if (!specialists.some(s => s.id === selectedSpecialist)) {
      setSelectedSlot('');
    }
    // selectedSpecialist 刻意不在依賴裡：這個 effect 是「名單變了要不要改選擇」，
    // 把它加進去會在每次使用者換人時多跑一輪，並在名單沒變時清掉剛選的時段。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialists]);

  // 專案 B 從維度卡片進來時捲到專家預約區塊。
  // 必須等 aiReport 就緒 —— 該區塊在 `{aiReport && ...}` 裡面，報告還在載入時
  // ref 是 null，掛載當下就捲會什麼事都沒發生。
  useEffect(() => {
    if (!focusBooking) {
      bookingAutoOpenedRef.current = false;
      return;
    }
    if (!aiReport && !bookingOnly) return;
    if (focusBookingService) {
      // 帶著服務類型來的（T2 報告頁的四顆按鈕）：捲過去之外還把表打開。只開一次 ——
      // 家長關掉表之後重新生成 T1 報告（aiReport 換了）不該再彈一次。
      if (!bookingAutoOpenedRef.current) {
        bookingAutoOpenedRef.current = true;
        openBookingModal(focusBookingService);
      }
      return;
    }
    bookingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusBooking, focusBookingService, aiReport]);

  const delayList = completedScores.filter(s => s.status === 'delay');
  const borderlineList = completedScores.filter(s => s.status === 'borderline');
  const normalList = completedScores.filter(s => s.status === 'normal');


  /**
   * 送出專家預約。
   *
   * 在這之前，這顆按鈕只做 `setBookingStatus('success')` —— 家長看到「預約成功
   * 確認書」，但沒有任何人被通知、沒有留下任何紀錄。現在要等後端確認寫入成功
   * 才切到成功畫面，寫不進去就顯示錯誤，不再給假的成功。
   */
  const handleSubmitBooking = async () => {
    // `min`／`max` 只擋日曆上的點選，清空欄位或鍵盤打進去的值照樣過得了。
    // 少了這一條，`preferredSlot` 會組成「` 09:30 - 10:20`」送進資料庫，
    // 客服拿到一筆沒有日期的預約，而家長看到的是「預約成功」。
    const dateError = bookingDateError(bookingDate, bookingRange);
    if (dateError) {
      setBookingError(dateError);
      return;
    }

    setBookingSubmitting(true);
    setBookingError('');
    try {
      // 交給專家的行前摘要：只列被標記的維度，正常的不佔篇幅。
      const flagged = [
        ...delayList.map(s => `${s.dimensionName}（${STATUS_WORDING.delay.label} ${s.score}/${s.maxScore}）`),
        ...borderlineList.map(s => `${s.dimensionName}（${STATUS_WORDING.borderline.label} ${s.score}/${s.maxScore}）`),
      ];
      const summary = flagged.length ? flagged.join('；') : '本次筛查各维度发展稳定';

      const token = localStorage.getItem('senxinkang_token');
      const resp = await fetch('/api/expert-booking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          specialistId: selectedSpecialist,
          specialistName: currentSpecialist?.name,
          parentName: parentName.trim(),
          parentPhone: parentPhone.trim(),
          childAgeMonth: reportChild.ageMonth,
          childGender: reportChild.gender,
          reportSummary: summary,
          preferredSlot: `${bookingDate} ${selectedSlot}`,
          serviceType,
          deviceId: peekDeviceId(),
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(serverErrorText(lang, data.error, '预约提交失败，请稍后重试。', "Your booking couldn't be sent. Please try again later."));

      setBookingStatus('success');
    } catch (err: any) {
      setBookingError(err.message || tr('预约提交失败，请检查网络后重试。', "Your booking couldn't be sent. Please check your connection and try again."));
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleGenerateReport = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await authFetch('/api/report', {
        method: 'POST',
        // 雙語：畫面是英文就請伺服器寫英文報告（伺服器開關關著會忽略、照寫中文）。
        body: JSON.stringify({
          child,
          scores: completedScores,
          ...(lang === 'en' ? { lang: 'en' } : {}),
        })
      });

      if (response.status === 403 && onT1Locked && (await response.clone().json().catch(() => null))?.code === 'T1_LOCKED') {
        onT1Locked();
        return;
      }

      if (!response.ok) {
        throw new Error(tr('网络应答异常，请重试', "The network didn't respond properly. Please try again."));
      }

      const ct = response.headers.get('content-type');
      if (!ct || !ct.includes('application/json')) {
        throw new Error(tr('服务器响应格式不正确，未能生成AI评估报告', 'The server response was not in the expected format, so the report could not be created.'));
      }

      const data = await response.json();
      if (data.error) {
        throw new Error(serverErrorText(lang, data.error, data.error, 'Please try again later.'));
      }

      setAiReport(data.report);
      // 後端降級到本地模板時會回傳 isAiGenerated: false，照實收下
      setIsAiGenerated(data.isAiGenerated === true);

      // Optionally trigger parent state to record the report
      const newRecord: AssessmentRecord = {
        id: 'rec_' + Date.now(),
        type: 'T1_SCREENING',
        child,
        scores: completedScores,
        aiReport: data.report,
        // 一併存下來源，之後從歷史紀錄重開時才標得出來
        isAiGenerated: data.isAiGenerated === true,
        createdAt: new Date().toISOString()
      };
      onSaveReportToHistory(newRecord);
      // 掃碼連結綁的是這一筆的編號。設在存進歷史之後 —— 家長掃到的那一頁
      // 是從資料庫的 report_history 讀出來的，順序反了就會有一小段時間掃出 404。
      setReportId(newRecord.id);
      setReportCreatedAt(newRecord.createdAt);

    } catch (e: any) {
      console.error(e);
      // 家長看得懂才有用：「生成中偏离」與「未知微差」既沒說發生什麼，
      // 也沒說接下來能做什麼（issue #18 / p.10）。
      setError(tr('AI 报告生成失败：', 'The AI report could not be created: ') + (e.message || tr('请稍后再试一次', 'Please try again later.')));
    } finally {
      setLoading(false);
    }
  };

  // 面板按鈕帶著「到了就生成」進來：沒有任何報告可顯示才打，有就直接顯示（見 prop 說明）。
  // 1022（ADR-0014）沒有「按了才生成」這一步：有 T1 成績、還沒有報告就生成，不會停在一個不動的「正在生成」。
  const autoGenerated = useRef(false);
  useEffect(() => {
    const shouldGenerate = generateOnOpen || (PRODUCT.features.ui1022 && hasT1);
    if (!shouldGenerate || autoGenerated.current) return;
    if (historicalRecord || aiReport || loading) return;
    autoGenerated.current = true;
    void handleGenerateReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generateOnOpen]);

  const calculateStatusPercentage = (status: 'normal' | 'borderline' | 'delay') => {
    const total = completedScores.length;
    if (total === 0) return 0;
    const count = completedScores.filter(s => s.status === status).length;
    return Math.round((count / total) * 100);
  };

  /**
   * 開預約表：捲到預約區塊、清掉上一次填的東西、預選一種服務。
   *
   * 沒指定就回到預設的那一種 —— 留著上一次的選擇，家長會在一個他沒有再選過的類型上
   * 按下送出。T2 入口導向四種服務時會指定（票 #56：沒有工具的維度直接約專家）。
   * 指定的那一種現在不開預約表（2026-09-29：只有線上諮詢說明開；舊的連結或別處帶來的）也落回預設，
   * 不在一張把它灰掉的表上預選它。
   */
  const openBookingModal = (requested: ServiceType = DEFAULT_SERVICE_TYPE) => {
    // 1022：不開預約表，直接出企業微信二維碼（不選專家、不選時段）。
    if (expertBookingIsQr()) {
      setShowWecomQr(true);
      return;
    }
    const type = serviceAvailability(requested, PRODUCT.features.tier2And3) === 'book' ? requested : DEFAULT_SERVICE_TYPE;
    // 滚动到预约模块并居中
    bookingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // 延迟打开弹窗，等待滚动完成
    setTimeout(() => {
      setParentName('');
      setParentPhone('');
      setBookingStatus('idle');
      setBookingError('');
      setSelectedSlot('');
      setServiceType(type);
      setShowBookingModal(true);
    }, 400);
  };

  /**
   * T2 深度評估的入口 —— **家長端專屬**，放進報告本體的 T2 插槽（票 #56）。
   * 只掛在即時報告上（見 prop 的說明）。沒有工具的維度由它導向四種服務，走同一張預約表。
   */
  const t2Slot = t2 && !historicalRecord ? (
    // scroll-margin：頂上有固定的導覽列，捲到 start 時卡片標題會被它蓋住
    // 頁首在手機是三列（約 169px）、平板兩列（約 127px）、電腦一列（約 73px），捲到的位置要讓開它。
    // 1022（issue #80）：入口卡醒目 —— 跳色邊框加光暈，家長一眼知道下一步點哪裡。
    <div ref={t2SlotRef} id="t2-entrance-slot" className={PRODUCT.features.ui1022
      ? 'scroll-mt-44 lg:scroll-mt-24 rounded-[28px] p-1 bg-gradient-to-r from-ledo-coral via-ledo-accent to-ledo-coral shadow-[0_0_28px_rgba(217,130,111,0.55)]'
      : 'scroll-mt-44 lg:scroll-mt-24'}>
      <T2Entrance
        access={t2.access}
        freePeriod={t2.freePeriod === true}
        bonusMonth={t2.bonusMonth === true}
        onUnlock={t2.onUnlock}
        onStart={t2.onStart}
        onBookService={openBookingModal}
        onOpenTraining={onOpenTraining}
      />
    </div>
  ) : handoff && !historicalRecord ? (
    <HandoffCard onShowPrivacy={handoff.onShowPrivacy} />
  ) : null;

  /**
   * 專家預約入口 —— **家長端專屬**，放進報告本體的預約插槽（ADR-0007）。
   *
   * 沒有可預約的專家時，這裡**不出現空白的預約區塊**，而是說清楚為什麼。
   * 一顆按不出東西的「立即預約」比沒有按鈕更糟：家長會以為是自己操作錯了。
   */
  // 1022 的二維碼不需要專家名單：名單讀不到也照樣出二維碼。
  const bookingSlot = specialists.length === 0 && !expertBookingIsQr() ? (
    <div ref={bookingSectionRef} className="bg-brand-cream/30 border border-brand-stone rounded-3xl p-6 mt-6 text-left space-y-2">
      <h3 className="text-sm font-bold text-brand-forest">
        {emptySpecialistsMessage(specialistsReason).title}
      </h3>
      {emptySpecialistsMessage(specialistsReason).body && (
        <p className="text-xs text-brand-charcoal/80 leading-relaxed max-w-xl">
          {emptySpecialistsMessage(specialistsReason).body}
        </p>
      )}
    </div>
  ) : (
    /* Highly visual Online Appointment Booking CTA card */
    <div ref={bookingSectionRef} className="bg-gradient-to-r from-brand-forest to-brand-moss text-white rounded-3xl p-6 shadow-md relative overflow-hidden mt-6 text-left">
      <div className="absolute inset-0 bg-grid-white/[0.05] pointer-events-none" />
      <div className="absolute -right-12 -bottom-12 w-40 h-40 bg-brand-sage/20 rounded-full blur-2xl" />

      {expertBookingIsQr() ? (
      /* 1022（使用者 2026-10-24）：預約改成企業微信二維碼，掃碼加客服，不選專家與時段。 */
      <div className="relative z-10 flex flex-col items-center gap-4 text-center">
        <div className="space-y-2">
          <h3 className="text-lg font-bold">{tr(WORDING_1022.expertQr.title, 'One-on-one specialist consultation')}</h3>
          <p className="text-xs text-brand-cream/90 max-w-xl leading-relaxed">{tr(WORDING_1022.expertQr.sub, 'Scan to add us on WeCom. A child development specialist will go through the report with you and explain what you can do next.')}</p>
        </div>
        {/* 簡報 11/03 第 22 頁：這張卡只留二維碼，不放「去线上家庭训练」。 */}
        <WecomQrBlock tone="dark" />
      </div>
      ) : PRODUCT.features.tier2And3 ? (
      <>
      <div className="relative z-10">
        <div className="space-y-2">
          {/*
            入口不只講線上（issue #21）：四種服務都列在下面，這裡的標題不寫死「线上」。
          */}
          <span className="px-2.5 py-0.5 rounded-full bg-brand-sage/20 border border-brand-sage/30 text-xs font-bold text-brand-sage inline-block uppercase tracking-wider">
            专家咨询与干预训练
          </span>
          <h3 className="text-lg font-bold">预约 1 对 1 专家</h3>
          <p className="text-xs text-brand-cream/90 max-w-xl leading-relaxed">
            由儿童发展评估专家为您逐项说明这份报告，并告诉您接下来可以怎么做。
          </p>
        </div>
      </div>

      {/*
        專案 A：四種並列（使用者 2026-09-29），不再是一顆「预约专家」預設成其中一種。能不能按照 `serviceChoices`：
        線上諮詢說明開預約表、线上干预训练指导去「线上干预」那一頁、還沒做的灰掉寫「暂未开放」。
      */}
      <div className="relative z-10 mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
        {serviceChoices({ book: openBookingModal, openTraining: onOpenTraining }).map(c => (
          <button
            key={c.descriptor.type}
            type="button"
            id={`booking-cta-${c.descriptor.type}`}
            disabled={!c.onSelect}
            onClick={c.onSelect ?? undefined}
            className="px-3 py-3 rounded-xl bg-brand-sage text-brand-forest font-bold text-xs text-left flex flex-col gap-1 hover:bg-white transition duration-200 shadow-lg active:scale-95 cursor-pointer disabled:bg-white/10 disabled:text-white/60 disabled:shadow-none disabled:cursor-not-allowed disabled:hover:bg-white/10 disabled:active:scale-100"
          >
            {c.descriptor.label}
            <ServiceNote state={c.state} className={c.state === 'soon' ? 'text-white/60' : 'text-brand-forest/70'} />
          </button>
        ))}
      </div>
      </>
      ) : (
      /* 專案 B 照舊（使用者 2026-09-29：「不要動到 B，B 又沒有 T2」）：一顆按鈕，四種在預約表第一步選。 */
      <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-2">
          {/*
            入口不再只講線上（issue #21）。四種服務走同一顆按鈕、同一張
            表單，這裡若還寫死「线上」，要約線下訓練的家長根本不會點進去 ——
            而選類型的那一步就在點進去之後的第一格。
          */}
          <span className="px-2.5 py-0.5 rounded-full bg-brand-sage/20 border border-brand-sage/30 text-xs font-bold text-brand-sage inline-block uppercase tracking-wider">
            专家咨询与干预训练
          </span>
          <h3 className="text-lg font-bold">预约 1 对 1 专家，线上或到机构都可以</h3>
          <p className="text-xs text-brand-cream/90 max-w-xl leading-relaxed">
            四种可选：线上咨询说明、线上干预训练指导、线下干预训练、线下咨询。
            由儿童发展评估专家为您逐项说明这份报告，并告诉您接下来可以怎么做。
          </p>
        </div>

        <button
          onClick={() => openBookingModal()}
          className="px-6 py-3 bg-brand-sage text-brand-forest font-bold text-xs rounded-xl hover:bg-white transition duration-200 shadow-lg shrink-0 w-full md:w-auto text-center active:scale-95 cursor-pointer"
        >
          预约专家
        </button>
      </div>
      )}
    </div>
  );

  return (
    <div className={desk ? 'max-w-6xl mx-auto space-y-8 pb-12' : 'max-w-4xl mx-auto space-y-8 pb-12'}>
      {/* Back navigation header */}
      <div className={PRODUCT.features.ledo
        ? 'flex items-center justify-between gap-2 bg-white px-4 py-3 rounded-full shadow-sm'
        : 'flex items-center justify-between bg-white px-5 py-4 rounded-2xl border border-brand-stone shadow-sm'}>
        <button
          onClick={onBack}
          className="-my-2 flex min-h-10 items-center gap-1.5 text-xs font-semibold text-brand-charcoal hover:text-brand-forest transition"
        >
          <ArrowLeft size={16} />
          {tr('返回评估面板', 'Back to assessment')}
        </button>
        {/* 1022：列印鈕放進這一列（以前自己佔一排）；手機上位置不夠，孩子名字頁首已經有，讓給列印鈕。 */}
        <div className="flex items-center gap-3">
        <span className={`text-xs bg-brand-sage px-3 py-1 text-brand-forest border border-brand-stone/40 rounded-full font-bold${PRODUCT.features.ui1022 && aiReport ? ' max-sm:hidden' : ''}`}>
          {tr(PRODUCT.features.ui1022 ? WORDING_1022.report.profileChip : '受测儿档案', 'Profile')}{tr('：', ': ')}{reportChild.name} ({genderIn(lang, reportChild.gender)}) | {formatAgeIn(lang, reportChild.ageMonth)}
        </span>
        {PRODUCT.features.ui1022 && aiReport && <PrintButton id="print-report-btn" />}
        </div>
      </div>

      {/*
        Ledo 版：三個數字＋「先看这几项」由 LedoReportSummary 畫（報告生成後在報告本體最上面，生成前放這裡），
        這三張大卡不再畫第二次。
      */}
      {/* 1022（ADR-0014）：報告頁生成前不畫摘要與生成器卡，只畫「正在生成」（見下面）。 */}
      {PRODUCT.features.ui1022 ? null : PRODUCT.features.ledo ? (
        !aiReport && (
          <div className="rounded-[32px] bg-white p-4 shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] sm:p-6">
            <LedoReportSummary scores={completedScores} />
          </div>
        )
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-brand-sage/40 border border-brand-stone p-5 rounded-2xl text-left shadow-sm">
          <div className="flex items-center gap-2.5 text-brand-forest">
            <CheckCircle2 size={18} className="text-brand-moss" />
            <h3 className="text-sm font-bold">{STATUS_WORDING.normal.tag}</h3>
          </div>
          <div className="text-2xl font-bold font-sans text-brand-forest mt-2.5">
            {completedScores.filter(s => s.status === 'normal').length} 个维度
          </div>
          <p className="text-xs text-brand-charcoal mt-1">占比约 {calculateStatusPercentage('normal')}%，可在日常互动中继续保持</p>
        </div>

        <div className="bg-brand-sand/55 border border-brand-stone p-5 rounded-2xl text-left shadow-sm">
          <div className="flex items-center gap-2.5 text-brand-clay">
            <AlertTriangle size={18} className="text-brand-clay" />
            <h3 className="text-sm font-bold">{STATUS_WORDING.borderline.tag}</h3>
          </div>
          <div className="text-2xl font-bold font-sans text-brand-clay mt-2.5">
            {completedScores.filter(s => s.status === 'borderline').length} 个维度
          </div>
          <p className="text-xs text-brand-charcoal mt-1">占比约 {calculateStatusPercentage('borderline')}%，仍在建立中，可在日常中多加练习</p>
        </div>

        <div className="bg-rose-50/30 border border-rose-200/60 p-5 rounded-2xl text-left shadow-sm">
          <div className="flex items-center gap-2.5 text-rose-800">
            <AlertCircle size={18} className="text-rose-600" />
            <h3 className="text-sm font-bold">{STATUS_WORDING.delay.tag}</h3>
          </div>
          <div className="text-2xl font-bold font-sans text-rose-700 mt-2.5">
            {completedScores.filter(s => s.status === 'delay').length} 个维度
          </div>
          <p className="text-xs text-brand-charcoal mt-1">占比约 {calculateStatusPercentage('delay')}%，建议近期安排专业咨询</p>
        </div>
      </div>
      )}

      {bookingOnly && bookingSlot}
      {PRODUCT.features.ui1022 && !aiReport && !bookingOnly && (
        error ? (
          <div id="report-generate-error" className="rounded-[28px] bg-white p-5 text-left shadow-sm space-y-3">
            <p className="flex items-center gap-2 text-sm font-bold text-rose-700"><AlertCircle size={15} />{error}</p>
            <button
              id="ai-report-retry-btn"
              type="button"
              onClick={handleGenerateReport}
              className="w-full rounded-full bg-ledo-bar py-3 text-sm font-black text-white cursor-pointer"
            >
              {tr(WORDING_1022.buttons.generateReport, 'Generate report')}
            </button>
          </div>
        ) : (
          // 交卷就到這一頁、一進來就生成：生成完之前只有這一個狀態，不必按任何按鈕。
          <div id="report-generating" role="status" aria-live="polite" className="rounded-[28px] bg-white p-5 text-left shadow-sm space-y-4">
            <p className="flex items-center gap-2 text-sm font-bold text-ledo-ink">
              <RefreshCw size={15} className="animate-spin" />
              {tr(WORDING_1022.report.generating, 'Creating your report')}…
            </p>
            <div className="space-y-2.5 animate-pulse" aria-hidden="true">
              <div className="h-4 w-2/3 rounded-full bg-ledo-field" />
              <div className="h-3 w-full rounded-full bg-ledo-field" />
              <div className="h-3 w-5/6 rounded-full bg-ledo-field" />
              <div className="h-40 w-full rounded-3xl bg-ledo-field" />
            </div>
          </div>
        )
      )}

      {/* AI neural network generator gate (Brain/Synapse animation) - Moved above detail table & compacted */}
      {!PRODUCT.features.ui1022 && (
      <div className={PRODUCT.features.ledo
        ? 'bg-ledo-accent-soft text-ledo-ink rounded-[28px] p-4 md:p-5 relative overflow-hidden text-left [&_p]:!text-ledo-accent-soft-ink'
        : 'bg-brand-forest text-white rounded-2xl p-4 md:p-5 shadow-lg relative overflow-hidden text-left'}>
        {/* Abstract cyber backdrop（Ledo 版是淺色卡，不畫） */}
        {!PRODUCT.features.ledo && <div className="absolute inset-0 bg-gradient-to-tr from-brand-forest to-brand-moss opacity-95" />}
        {!PRODUCT.features.ledo && <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-brand-sage/10 rounded-full blur-2xl animate-pulse" />}

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 max-w-full">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 bg-gradient-to-br from-brand-moss to-brand-clay rounded-xl flex items-center justify-center shadow-md shrink-0">
              <Brain className={`${loading ? 'animate-spin' : ''} text-white`} size={20} />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold font-sans flex items-center gap-1.5">
                {PRODUCT.brand.reportTitle}
                <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-brand-sage/20 border border-brand-sage/30 text-xs font-bold text-brand-sage">
                  <Sparkles size={8} /> 9 维发育分析
                </span>
              </h2>
              <p className="text-xs text-brand-cream/80 max-w-xl">
                根据 9 个维度的筛查结果，生成发展情况说明、训练建议与居家互动方案。
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-stretch md:items-end gap-1.5">
            {!aiReport ? (
              <button
                id="ai-report-trigger-btn"
                disabled={loading}
                onClick={handleGenerateReport}
                className="px-5 py-2.5 bg-brand-moss hover:bg-brand-moss/90 border border-brand-sage/20 text-white text-xs font-bold rounded-xl shadow-md transition active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
              >
                {loading ? '正在生成报告…' : '一键生成 AI 发展报告'}
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  id="re-evaluate-btn"
                  onClick={handleGenerateReport}
                  className={PRODUCT.features.ledo
                  ? 'px-3.5 py-2 bg-white text-ledo-ink text-xs font-bold rounded-full transition flex items-center gap-1'
                  : 'px-3.5 py-2 bg-brand-cream/10 hover:bg-brand-cream/20 border border-brand-cream/20 text-white text-xs font-bold rounded-lg transition flex items-center gap-1'}
                >
                  <RefreshCw size={12} />
                  重新评估
                </button>
                <button
                  id="print-report-btn"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 bg-brand-moss hover:bg-brand-moss/95 text-white text-xs font-bold rounded-lg transition flex items-center gap-1"
                >
                  <Printer size={12} />
                  打印报告
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="relative z-10 mt-3 p-2.5 bg-rose-500/20 border border-rose-500/30 text-rose-200 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle size={13} />
            <span>{error}</span>
          </div>
        )}
      </div>
      )}

      {/* Dimensions Detail - 3x3 Grid (九宫格) */}
      {!aiReport && !PRODUCT.features.ui1022 && (
        <div className="bg-white rounded-3xl border border-brand-stone p-6 md:p-8 shadow-sm text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-base font-bold text-brand-forest">9 维度评估结果明细</h3>
              <p className="text-xs text-brand-charcoal/80 mt-1">9 个维度各自的得分，看得出哪几项需要先跟进</p>
            </div>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {DIMENSIONS_DATA.map((dim) => {
              const score = completedScores.find(s => s.dimensionId === dim.id);
              if (!score) return null;

              return (
                <div 
                  key={dim.id} 
                  className="relative overflow-hidden bg-white border border-brand-stone/70 rounded-2xl p-5 hover:translate-y-[-2px] hover:shadow-md transition duration-200 flex flex-col justify-between"
                >
                  {/* Color Accent Top Bar */}
                  <div className={`absolute top-0 left-0 right-0 h-1.5 ${dim.color.split(' ')[0]}`} />

                  <div className="space-y-4">
                    {/* Header: Icon, Name & Level */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className={`p-2 rounded-xl text-xs font-bold shrink-0 ${dim.color}`}>
                          <IconComponent name={dim.iconName} size={15} />
                        </div>
                        <div>
                          <h4 className="text-sm font-extrabold text-brand-forest leading-tight">{dim.name}</h4>
                          <span className="text-xs text-brand-charcoal/80 font-medium">
                            {PRODUCT.features.ui1022
                              ? (score.tierId === 'T1' ? WORDING_1022.t1Name : WORDING_1022.t2Name)
                              : score.tierId === 'T1' ? 'T1 评估层' : score.tierId === 'T2' ? 'T2 问卷层' : 'T3 评估层'}
                          </span>
                        </div>
                      </div>
                      
                      {/* Score display */}
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-brand-forest leading-none">
                          {score.score} <span className="text-brand-charcoal/80 text-xs font-normal">/ {score.maxScore}</span>
                        </p>
                        <p className="text-xs text-brand-charcoal/80 mt-0.5">得分</p>
                      </div>
                    </div>

                    {/* Score Progress Bar */}
                    <div className="space-y-1">
                      <div className="w-full h-1.5 bg-brand-cream/50 rounded-full overflow-hidden border border-brand-stone/30">
                        <div 
                          className="h-full rounded-full transition-all duration-500" 
                          style={{ 
                            width: `${Math.min(100, Math.max(0, (score.score / score.maxScore) * 100))}%`,
                            backgroundColor: score.status === 'normal' ? '#5f7161' : score.status === 'borderline' ? '#cda07c' : '#e11d48' 
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Status Indicator */}
                  <div className="mt-4 pt-3 border-t border-brand-cream/50 flex flex-col gap-2">
                    <div className={`flex items-center justify-center gap-1.5 py-1 px-3 rounded-xl text-xs font-extrabold border w-full text-center ${
                      score.status === 'normal' ? 'bg-brand-sage/20 text-brand-forest border-brand-moss/20' :
                      score.status === 'borderline' ? 'bg-brand-sand text-brand-clay border-brand-clay/30 animate-pulse' :
                      'bg-rose-50 text-rose-700 border-rose-200'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        score.status === 'normal' ? 'bg-brand-forest' :
                        score.status === 'borderline' ? 'bg-brand-clay' :
                        'bg-rose-600'
                      }`} />
                      {STATUS_WORDING[score.status].tag}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/*
        報告本體 —— 與後台的家長詳情共用同一個元件（ADR-0007）。
        家長端專屬的三塊從插槽放回原位，順序與抽出去之前完全相同。
      */}
      {/*
        雙語：報告的字是生成那一刻寫好的（快照上的 `lang`）。畫面語言跟報告不同時說一聲 ——
        不然家長切到 EN 卻看到一整份中文，會以為切換壞了。
      */}
      {aiReport && reportLangOf(aiReport) !== lang && (
        <p id="report-lang-notice" lang={lang === 'en' ? 'en' : 'zh-CN'}
          className="rounded-2xl border border-brand-stone/60 bg-brand-cream/60 px-4 py-3 text-xs text-brand-charcoal leading-relaxed">
          {tr('这份报告是用英文生成的，所以内容是英文。用中文重新做一次筛查，就会得到中文的报告。',
            'This report was written in Chinese when it was generated, so it stays in Chinese. Take the screening again in English to get an English report.')}
        </p>
      )}
      {aiReport && (
        <ReportBody
          ledoSummary={PRODUCT.features.ledo}
          childName={reportChild.name}
          scores={completedScores}
          aiReport={aiReport}
          isAiGenerated={isAiGenerated}
          reportId={reportId}
          t2Slot={t2Slot}
          takeawaySlot={<ReportTakeawayCard reportId={reportId} />}
          adSlot={PRODUCT.mode === 't1only' && loggedIn ? <PromoBanner place="report" /> : undefined}
          bookingSlot={bookingSlot}
          history={reportHistory}
          reportCreatedAt={reportCreatedAt}
          noWeeklyPlan={layout.noWeeklyPlan}
          mallProducts={reportProducts(mall)}
        />
      )}


      {showWecomQr && <WecomQrModal onClose={() => setShowWecomQr(false)} />}

      {/* Specialist Booking Modal Dialog */}
      {showBookingModal && (
        <div className={PRODUCT.features.ledo
          // Ledo 版（設計稿第 15 頁）：手機上是從底下拉起來的抽屜
          ? 'fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[rgba(36,51,44,0.35)] animate-fade-in'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in'}>
          <div className={PRODUCT.features.ledo
            ? 'bg-white rounded-t-[28px] sm:rounded-[28px] max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-slide-up text-left'
            : 'bg-white rounded-3xl max-w-2xl w-full border border-brand-stone shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-slide-up text-left'}>
            {/* Header */}
            <div className={PRODUCT.features.ledo ? 'bg-white text-ledo-ink px-5 pt-5 pb-2 flex justify-between items-start gap-3 [&_p]:!text-ledo-ink-2' : 'bg-brand-forest text-white p-5 flex justify-between items-center'}>
              <div>
                {/*
                  抬頭跟著家長選的服務走（issue #21）。寫死「线上…」的話，
                  選了線下訓練的家長會在一個寫著「线上」的表單上填完全部欄位。
                */}
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Calendar size={16} /> 预约{currentService.label}
                </h3>
                <p className="text-xs text-brand-cream/80 mt-0.5">{currentService.description}</p>
              </div>
              <button 
                onClick={() => setShowBookingModal(false)}
                aria-label="关闭"
                className={PRODUCT.features.ledo
                  ? 'w-9 h-9 shrink-0 rounded-full border border-ledo-line flex items-center justify-center text-ledo-ink text-sm font-bold cursor-pointer'
                  : 'w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-sm font-bold transition cursor-pointer'}
              >
                ✕
              </button>
            </div>

            {bookingStatus === 'idle' ? (
              <div className="p-6 overflow-y-auto space-y-6 flex-1">
                {/*
                  第一步是選服務類型（issue #21）。放在最前面而不是塞在最後：
                  它決定的是「這位家長是要連線還是要來機構」，後面每一個欄位
                  （選誰、哪一天、哪個班次）都是在那個前提之下填的。

                  四種排成兩排：線上一排、線下一排，順序由 `serviceTypes.ts`
                  給定，不在這裡重排 —— 那個順序是資料，不是版面。
                */}
                <div className="space-y-2.5">
                  <span className="text-xs font-bold text-brand-forest block uppercase tracking-wider">
                    第一步: 选择服务类型
                  </span>
                  <div className={PRODUCT.features.ledo ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
                    {serviceChoices({
                      book: setServiceType,
                      // 去「线上干预」那一頁之前先把表關掉：換頁之後它不該還開著等人回來。
                      openTraining: onOpenTraining
                        ? () => {
                            setShowBookingModal(false);
                            onOpenTraining();
                          }
                        : undefined,
                    }).map(({ descriptor: d, description, state, onSelect }) => {
                      const isSelected = serviceType === d.type;
                      return (
                        <button
                          key={d.type}
                          type="button"
                          id={`service-type-${d.type}`}
                          aria-pressed={isSelected}
                          disabled={!onSelect}
                          onClick={onSelect ?? undefined}
                          className={PRODUCT.features.ledo
                            ? `rounded-3xl p-3.5 text-left transition disabled:cursor-not-allowed ${
                                !onSelect ? 'bg-ledo-field [&_*]:!text-ledo-ink-2' : isSelected ? 'bg-ledo-accent-soft ring-2 ring-ledo-accent' : 'bg-ledo-ok'
                              }`
                            : `rounded-2xl border p-3 text-left transition disabled:opacity-50 disabled:cursor-not-allowed ${
                            isSelected
                              ? 'border-brand-moss bg-brand-sage/15 ring-1 ring-brand-moss/30 shadow-sm'
                              : 'border-brand-stone hover:bg-brand-cream/25 disabled:hover:bg-transparent'
                          }`}
                        >
                          <span className={`flex items-center gap-1.5 text-xs font-bold text-brand-forest ${PRODUCT.features.ledo ? 'flex-wrap text-[13px]' : ''}`}>
                            <span
                              className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                d.venue === 'online' ? 'bg-brand-moss' : 'bg-brand-clay'
                              }`}
                            />
                            <span className="flex-1">{d.label}</span>
                            <ServiceNote state={state} className={PRODUCT.features.ledo ? 'basis-full pl-3 text-ledo-ink-2 font-medium' : 'text-brand-charcoal/80'} />
                          </span>
                          <span className="mt-1 block text-xs leading-relaxed text-brand-charcoal/80">
                            {description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/*
                    線下的地點**不進系統**（本 issue 的取捨：據點資訊常變）。
                    在家長按下送出之前就說清楚，他才不會在表單上找一個不存在的
                    地址欄位、或以為選完就知道要去哪裡。
                  */}
                  {currentService.venue === 'offline' && (
                    <p className="rounded-xl border border-brand-clay/30 bg-brand-sand/40 px-3 py-2 text-xs leading-relaxed text-brand-charcoal/80">
                      线下服务的<strong className="font-bold">具体地点由客服致电与您确认</strong>，
                      下方选的时段是您方便的时间，客服会照它安排。
                    </p>
                  )}
                </div>

                {/* Step 2: Select Specialist */}
                <div className="space-y-2.5">
                  <span className="text-xs font-bold text-brand-forest block uppercase tracking-wider">
                    第二步: 选择特邀专家成员
                  </span>
                  <div className={PRODUCT.features.ledo ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'}>
                    {specialists.map((spec) => {
                      const isSelected = selectedSpecialist === spec.id;
                      return (
                        <div
                          key={spec.id}
                          onClick={() => {
                            setSelectedSpecialist(spec.id);
                            setSelectedSlot('');
                          }}
                          className={PRODUCT.features.ledo
                            ? `p-2.5 rounded-3xl transition cursor-pointer flex items-center gap-3 text-left ${isSelected ? 'bg-ledo-accent-soft ring-2 ring-ledo-accent' : 'bg-ledo-field'}`
                            : `p-3 rounded-2xl border transition duration-200 cursor-pointer flex flex-col items-center text-center space-y-2 ${
                            isSelected
                              ? 'border-brand-moss bg-brand-sage/10 ring-1 ring-brand-moss/30 shadow-sm'
                              : 'border-brand-stone hover:bg-brand-cream/20'
                          }`}
                        >
                          <SpecialistAvatar spec={spec} size={48} />
                          <div>
                            <h4 className="text-xs font-bold text-brand-forest">{spec.name}</h4>
                            {spec.title && (
                              <span className="text-xs text-brand-charcoal/80 leading-none block mt-0.5">{spec.title}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Specialist Detail Card */}
                {currentSpecialist && (currentSpecialist.specialty || currentSpecialist.experience) && (
                  <div className="bg-brand-cream/20 border border-brand-stone/60 rounded-2xl p-4 space-y-2 text-xs">
                    {currentSpecialist.specialty && (
                      <div>
                        <span className="text-xs font-bold text-brand-moss block">专家执业专长:</span>
                        <p className="text-brand-charcoal leading-relaxed">{currentSpecialist.specialty}</p>
                      </div>
                    )}
                    {currentSpecialist.experience && (
                      <div>
                        <span className="text-xs font-bold text-brand-clay block">学术及评估背景:</span>
                        <p className="text-brand-charcoal/80">{currentSpecialist.experience}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 2: Select Date & Slot */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-brand-forest block uppercase tracking-wider">
                      第三步: 选择希望的日期
                    </label>
                    <input 
                      type="date" 
                      value={bookingDate}
                      min={bookingRange.min}
                      max={bookingRange.max}
                      onChange={(e) => setBookingDate(e.target.value)}
                      className="w-full p-2.5 bg-brand-cream/20 border border-brand-stone/80 rounded-xl text-xs text-brand-charcoal font-semibold focus:outline-none focus:border-brand-forest"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-brand-forest block uppercase tracking-wider">
                      第四步: 选择专家的出诊班次
                    </label>
                    <div className="flex gap-1.5 flex-wrap">
                      {currentSpecialist && currentSpecialist.slots.length === 0 && (
                        <p className="text-xs text-brand-charcoal/80 leading-relaxed">
                          这位专家尚未开放可预约的时段，请改选其他专家，或直接与机构联系。
                        </p>
                      )}
                      {currentSpecialist?.slots.map((slot) => {
                        const isSlotSelected = selectedSlot === slot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setSelectedSlot(slot)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                              isSlotSelected
                                ? 'bg-brand-forest text-white border-brand-forest'
                                : 'bg-white text-brand-charcoal border-brand-stone/80 hover:bg-brand-cream/35'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Step 3: Contact details */}
                <div className="space-y-3 pt-3 border-t border-brand-cream">
                  <span className="text-xs font-bold text-brand-forest block uppercase tracking-wider">
                    第五步: 完善家长联系资料
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-brand-charcoal/80">家长姓名</span>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-charcoal/80" size={13} />
                        <input 
                          type="text" 
                          placeholder="请输入家长/监护人姓名"
                          value={parentName}
                          onChange={(e) => setParentName(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 bg-brand-cream/20 border border-brand-stone/80 rounded-xl text-xs focus:outline-none focus:border-brand-forest text-brand-charcoal"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-bold text-brand-charcoal/80">联系手机</span>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-charcoal/80" size={13} />
                        <input 
                          type="tel" 
                          placeholder="请输入 11 位手机号码"
                          value={parentPhone}
                          onChange={(e) => setParentPhone(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 bg-brand-cream/20 border border-brand-stone/80 rounded-xl text-xs focus:outline-none focus:border-brand-forest text-brand-charcoal"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Booking confirmation action */}
                {bookingError && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 leading-relaxed">
                    {bookingError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!currentSpecialist || !selectedSlot || !parentName.trim() || !parentPhone.trim() || bookingSubmitting}
                  onClick={handleSubmitBooking}
                  className="w-full py-3 bg-brand-moss hover:bg-brand-moss/90 text-white text-xs font-bold rounded-xl transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
                >
                  {bookingSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      正在提交预约...
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      {/* 送出前最後一次說出約的是哪一種 —— 這一顆按鈕是最後的確認。 */}
                      确认预约{currentService.label}
                    </>
                  )}
                </button>
              </div>
            ) : (
              /* Success Receipts - Ticket Style */
              <div className="p-8 text-center space-y-6 overflow-y-auto flex-1 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-brand-sage/30 flex items-center justify-center text-brand-forest animate-bounce">
                  <CheckCircle2 size={36} className="text-brand-moss" />
                </div>

                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-brand-forest">{currentService.label} 预约成功确认书</h4>
                  <p className="text-xs text-brand-charcoal/80">预约成功编号: RSV-SXK-{Date.now().toString().slice(-6)}</p>
                </div>

                {/* Decorative Ticket Details */}
                <div className="max-w-md w-full border border-dashed border-brand-stone bg-brand-cream/10 rounded-2xl p-4 text-xs text-brand-charcoal text-left space-y-2 relative">
                  {/* Left & Right punch holes */}
                  <div className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white border-r border-brand-stone/40" />
                  <div className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white border-l border-brand-stone/40" />

                  <div className="grid grid-cols-2 gap-y-2 gap-x-4 border-b border-brand-stone/30 pb-2">
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">预定专家:</span>
                      <span className="font-bold text-brand-forest">
                        {currentSpecialist?.name}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">出诊职称:</span>
                      <span className="font-bold text-brand-forest">
                        {currentSpecialist?.title?.split(' ')[0] ?? '—'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-y-2 gap-x-4 pt-1">
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">希望时段:</span>
                      <span className="font-extrabold text-brand-clay font-mono">{bookingDate} {selectedSlot}</span>
                    </div>
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">受测儿档案:</span>
                      <span className="font-bold text-brand-forest">{reportChild.name} ({formatAge(reportChild.ageMonth)})</span>
                    </div>
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">联系家长:</span>
                      <span className="font-semibold text-brand-charcoal">{parentName}</span>
                    </div>
                    <div>
                      <span className="text-xs text-brand-charcoal/80 block">预留手机:</span>
                      <span className="font-mono text-brand-charcoal">{parentPhone}</span>
                    </div>
                  </div>
                </div>

                {/* Guidance Text */}
                {/*
                  預約後的指引要跟著服務走（issue #21）。線上的是「同步視訊會議室
                  入口」，線下的是「約定地點」—— 對線下的家長說「視訊入口」，他會
                  一直等一個永遠不會來的連結。**地點由客服在電話裡談，不進系統。**
                */}
                <p className="text-xs text-brand-charcoal/80 max-w-md leading-relaxed bg-brand-sage/10 p-3.5 rounded-2xl border border-brand-moss/20">
                  <strong>💡 预约后指引:</strong>{' '}
                  {currentService.venue === 'online' ? (
                    <>
                      咨询通道已自动预留。专家专属评估顾问将在 <strong>10 分钟内</strong> 进行电话回访，向您同步视频咨询室入口，并为您预备本次测评的纸质脑图解析手册。请保持电话畅通。
                    </>
                  ) : (
                    <>
                      预约已送出。专家专属评估顾问将在 <strong>10 分钟内</strong> 进行电话回访，<strong>与您确认具体地点与到场时间</strong>，并为您预备本次测评的纸质脑图解析手册。请保持电话畅通。
                    </>
                  )}
                </p>

                {/* 轉接微信客服：電話回訪之外的第二條路。家長多半更習慣微信，
                    而且工作人員的通知管道若有延遲，這裡讓家長能主動找上來。 */}
                {/*
                  二維碼或微信號，有一個就顯示這整塊。
                  原本只看 wechatId —— 有了真實二維碼但沒有微信號時整塊會消失，
                  而二維碼本身就足以完成轉接。
                */}
                {(PRODUCT.expertBooking.wechatId || PRODUCT.expertBooking.wechatQrSrc) && (
                  <div className="max-w-md w-full bg-white border border-brand-stone rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-brand-forest">
                      <QrCode size={14} />
                      也可以直接加微信客服
                    </div>
                    {wecomQrSrc === undefined ? (
                      <div className="w-36 h-36 mx-auto rounded-xl border border-brand-stone/60 bg-brand-cream/40" />
                    ) : wecomQrSrc ? (
                      <img
                        src={wecomQrSrc}
                        alt="微信客服二维码"
                        className="w-36 h-36 mx-auto rounded-xl border border-brand-stone/60"
                      />
                    ) : (
                      <div className="w-36 h-36 mx-auto rounded-xl border border-dashed border-brand-stone/60 flex items-center justify-center text-xs text-brand-charcoal/80 text-center px-3 leading-relaxed">
                        客服二维码
                        <br />
                        待上传
                      </div>
                    )}
                    <p className="text-xs text-brand-charcoal/80 text-center leading-relaxed">
                      {PRODUCT.expertBooking.wechatId && (
                        <>
                          微信号：
                          <span className="font-mono font-bold text-brand-forest select-all">
                            {PRODUCT.expertBooking.wechatId}
                          </span>
                          <br />
                        </>
                      )}
                      添加后请说明「已预约专家说明」，客服会为您衔接。
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowBookingModal(false)}
                  className="px-8 py-2.5 bg-brand-forest hover:bg-brand-moss text-white text-xs font-bold rounded-xl shadow-md transition active:scale-95 cursor-pointer"
                >
                  确 定
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

