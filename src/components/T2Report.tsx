import React, { useEffect, useRef, useState } from 'react';
import { WORDING_1022 } from '../wording1022';
import { PRODUCT } from '../productConfig';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  UserRound,
} from 'lucide-react';
import { authFetch } from '../utils/api';
import { reportSourceLabel } from '../utils/reportSource';
import { STATUS_WORDING } from '../utils/statusWording';
import type { ServiceType } from '../utils/serviceTypes';
import { ServiceNote, serviceChoices } from './serviceChoices';
import { SITE_DIMENSION_NAME } from '../t2/dimensionMap';
import { buildSmartGoals } from '../t2/goals';
import { hasSafetyConcern } from '../t2/report/prose';
import type { T2ReportProse, ProseDimension } from '../t2/report/prose';
import type { T2ReportProseV3 } from '../t2/report/proseV3';
import { SAFETY_SENTENCE } from '../t2/report/sentences';
import { dimensionAdvice } from '../t2/advice';
import {
  ADVICE_HEADING,
  ADVICE_LEAD_SENTENCE,
  ADVICE_RANK_LABEL,
  RETEST_SENTENCE,
  REVIEW_EMPTY_SENTENCE,
  dimensionStatus,
  gridDimensions,
  redoSentence,
  reviewGroups,
  stripSafetyPrefix,
} from '../t2/reportCopy';
import type { DimensionCode, DimensionFinding, T2Findings } from '../t2/types';
import { REPORT_TRAINING_LINK } from '../t2/trainingCopy';
import { isLedoPage } from './ledo/ui';
import { STATUS_CLASS } from './reportStatusClass';
import { isFindingsV3, type T2FindingsV3 } from '../t2/findingsV3';
import { isNonScaleSnapshot, PROXY_TOOLKIT } from '../t2/snapshotKinds';
import T2ReportV3 from './T2ReportV3';
import { useDesktopLayout } from '../desktop/useDesktopLayout';

/**
 * 一份 T2 報告快照：`POST /api/t2/findings`、`GET /api/t2/findings/latest` 回的，
 * 也是後台家長詳情的 `t2Report`（#67）。
 */
export interface T2ReportEntry {
  id: number;
  createdAt: string;
  /** 舊題庫的 `T2Findings`，或完整版的 `T2FindingsV3`（`toolkitVersion` 分流，`isFindingsV3`）。 */
  findings: T2Findings | T2FindingsV3;
  /** 存的時候壞掉會是 `null`；那時只剩狀態總覽與回顧可看。完整版的快照配 `T2ReportProseV3`。 */
  prose: T2ReportProse | T2ReportProseV3 | null;
  isAiGenerated: boolean;
  aiEngine: string | null;
}
type FindingsEntry = T2ReportEntry;

/**
 * 報告上按得下去的東西（生成、預約、線上干預），家長端的報告頁組好傳進來。
 * **不給＝只讀**（#67）：後台的家長詳情與列印畫同一份報告，但那些是家長的動作 ——
 * 後台按「重新生成」等於替家長另存一份、叫一次模型。
 */
export interface T2ReportActions {
  /** 「重新生成」那一顆與它底下那一行；`null`＝看的是以前那一份，不出。 */
  regenerate: React.ReactNode;
  errorLine: React.ReactNode;
  /** 四種服務的按鈕（`serviceChoices`）。 */
  serviceButtons: React.ReactNode;
  /** 第六段的連結 → 導覽列那一頁「线上干预」。沒給就不出連結。 */
  onOpenTraining?: () => void;
  /** 已經有有效的居家訓練使用權：報告裡那張訓練卡改寫「已开通」。 */
  trainingActive?: { endsOn: string | null } | null;
  /** 報告結尾「接下来可以做什么」的「1 对 1 专家咨询」：四種服務裡開預約（或企業微信二維碼）的那一種。 */
  onBookConsult?: () => void;
  /** 同上，結果是「先補齊」時回問卷清單。 */
  onOpenForms?: () => void;
}

interface T2ReportProps {
  onBack: () => void;
  /** 配不到活動、沒有問卷的維度導向四種服務：開預約表、預選那一種。 */
  onBookService: (type: ServiceType) => void;
  /** 家長填的孩子名字；目標句的主詞。沒有就用「孩子」。 */
  childName?: string;
  /** 進來就按「生成」（從作答清單的按鈕來），而不是先讀最新那一份。 */
  generateOnOpen?: boolean;
  /** 打開歷次清單裡的某一份（報告頁點進來）；不給＝最新那一份。看舊的那一份不出「重新生成」。 */
  reportId?: number | null;
  /** 從評估報告頁的歷次清單進來的：返回鈕寫「返回评估报告」。 */
  backToLibrary?: boolean;
  /** 第六段的連結 → 導覽列那一頁「线上干预」（2026-09-28 起線上干預不放在報告裡）。沒給就不出連結。 */
  onOpenTraining?: () => void;
  /** 已經有有效的居家訓練使用權（`/api/unlocks` 的 `trainingPass`）。 */
  trainingActive?: { endsOn: string | null } | null;
  /** 回問卷清單。與 `onBack` 分開：看歷次清單裡的某一份時，返回鍵是回報告頁。 */
  onOpenForms?: () => void;
}

/** 「9 月 12 日」。 */
function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/**
 * T2 深度評估的報告頁（票 #61，規格 §6.3 的段落順序與 §6.4 的作答回顧）—— **家長端專屬**。
 *
 * 【這一頁做什麼】
 * 家長按「生成」→ `POST /api/t2/findings`（伺服器彙整、配活動、算目標、叫模型、驗證、存一列）→
 * 把回來的那一份排出來。沒按時讀 `GET /latest`。這一檔**不判定、不改寫、不重算**：
 * 判定在快照裡、句子在 prose 裡、活動在 `/api/t2/weekly-plan` 那一份裡；只有 SMART 目標是
 * 純函式從快照算的（與伺服器組提示時用的是同一支 `buildSmartGoals`）。
 *
 * 【段落順序】（§6.3）
 * `safety_concern` 橫幅（有才有）→ 總覽（overview ＋ 九個維度的狀態）→ 逐維度（只有 watch／refer）
 * → 沒有問卷的維度（no_tool 的專屬段落，導向專家）→ 氣質（有標籤才有）→ 目標 → 线上干预
 * （2026-09-28 起只是一行連結，內容在導覽列「线上干预」那一頁：`training/TrainingPage`）→ 三个月后重评（v2.1 S14）→ closing
 * → 作答回顧（可摺疊）。
 *
 * 逐維度卡片裡、caveats 之前另有「若持续不处理」與「建议后续项目」兩段（規格 v2.1 §6.3，S09）：
 * 規則從快照取題庫原文（`advice.ts`），不經 AI，所以 AI 與模板兩條路都一樣有。題庫現在沒有這份
 * 內容，兩段連段名都不出現。
 *
 * 【四種非 band 值不能長得像 clear】（§5.7）
 * prose 對 `partial`／`not_assessed` 不出段落（勘誤 M1），所以它們只在「總覽」的九宮格上出現 ——
 * 那一格必須明寫「此次没做」，膠囊帶 T1 的紅／黃（v2.1 S02），整句是 `DIMENSION_STATE_SENTENCE`，
 * 與 clear 的綠色「目前发展稳定」分得開。`test/t2ReportView.structure.test.ts` 釘住。
 *
 * 【6 歲以上的認知、語言、動作】（v2.1 S05）
 * 客戶的固定句由規則輸出、畫面直接顯示：`no_tool` 時是九宮格那一格與 no_tool 段標題旁的狀態句
 * （`dimensionStatus` 依維度與測評月齡選）；做了只能當加測的、判出留意／關注時，是逐維度卡片裡
 * `no_star_tool` 那一條 caveat（驗證器要它原樣）。兩種情況各出一次，不重複。
 *
 * 【三个月后重评】（v2.1 S14）
 * 本週活動段的容器之後一句固定句（`RETEST_SENTENCE`），規則輸出、不經 AI，模板與 AI 兩條路都有。
 * 現在沒有打卡，一律出現。
 *
 * 【不篩的維度整格不出】（v2.1 §4.7、S08）
 * 學習 0–36、注意力 0–11 是 `not_screened`：九宮格從 `gridDimensions` 取（10 個月的個案只有七格），
 * 逐維度與 no_tool 兩段本來就只挑自己的 band，也不會有它。舊快照沒有這個值，照存的九格出。
 *
 * 【用字】
 * band 只走 `statusWording.ts`（經 `reportCopy.ts`）；tier 的內部名稱一個都不出現（快照裡有，
 * 畫面不讀它）。題目原文只在回顧那一段（`reviewGroups`），敘述段不引用。
 */
export default function T2Report({ onBack, onBookService, childName, generateOnOpen, reportId = null, backToLibrary = false, onOpenTraining, trainingActive = null, onOpenForms }: T2ReportProps) {
  // 電腦版（VITE_DESKTOP_LAYOUT）：外框放寬，T2ReportV3 裡分兩欄。
  const desk = useDesktopLayout();
  const [entry, setEntry] = useState<FindingsEntry | null>(null);
  const [status, setStatus] = useState<'loading' | 'generating' | 'ready' | 'none' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const openedRef = useRef(false);

  const generate = async () => {
    setStatus('generating');
    setError(null);
    try {
      const resp = await authFetch('/api/t2/findings', { method: 'POST' });
      const ct = resp.headers.get('content-type');
      const body = ct && ct.includes('application/json') ? await resp.json() : null;
      if (!resp.ok || !body || !body.findings) {
        setError(typeof body?.error === 'string' ? body.error : '暂时无法生成报告，请稍后再试。');
        setStatus(entry ? 'ready' : 'error');
        return;
      }
      setEntry(body as FindingsEntry);
      setStatus('ready');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.warn('Failed to generate T2 report:', err);
      setError('暂时无法生成报告，请稍后再试。');
      setStatus(entry ? 'ready' : 'error');
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (generateOnOpen) {
      // 一次掛載只打一次 POST：每次生成都另存一列、叫一次模型，StrictMode 的雙重掛載不該變成兩份報告。
      if (!openedRef.current) {
        openedRef.current = true;
        void generate();
      }
      return;
    }
    (async () => {
      try {
        const resp = await authFetch(reportId === null ? '/api/t2/findings/latest' : `/api/t2/findings/${reportId}`);
        if (resp.status === 404) {
          if (!cancelled) setStatus('none');
          return;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const body = (await resp.json()) as FindingsEntry;
        if (cancelled) return;
        setEntry(body);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        console.warn('Failed to load T2 report:', err);
        setStatus('error');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = status === 'generating';

  const backButton = (
    <button
      type="button"
      onClick={onBack}
      disabled={busy}
      className={`tap-area print:hidden flex items-center gap-1.5 text-xs font-semibold text-brand-charcoal hover:text-brand-forest transition ${busy ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <ArrowLeft size={16} />
      {backToLibrary ? '返回评估报告' : '返回问卷清单'}
    </button>
  );

  const generateButton = (label: string) => (
    <button
      type="button"
      id="t2-generate-btn"
      disabled={busy}
      onClick={generate}
      className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-md ${
        busy
          ? 'bg-brand-cream border border-brand-stone text-brand-charcoal/80 cursor-not-allowed shadow-none'
          : 'bg-brand-forest hover:bg-brand-forest/90 text-white shadow-brand-forest/20 active:scale-[0.98] cursor-pointer'
      }`}
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
      {busy ? '正在生成…' : label}
    </button>
  );

  const shell = (children: React.ReactNode) => (
    <div className={isLedoPage()
      ? (desk ? 'bg-white rounded-[32px] p-8 max-w-6xl mx-auto shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)] text-left' : 'bg-white rounded-[32px] p-4 sm:p-6 max-w-xl mx-auto shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] text-left')
      : 'bg-white rounded-3xl border border-brand-stone p-5 md:p-8 max-w-3xl mx-auto shadow-sm text-left'}>
      <div className="flex items-center justify-between border-b border-brand-cream pb-5 mb-6">
        {backButton}
        <span className="px-2.5 py-0.5 rounded-full bg-brand-sage/20 border border-brand-moss/20 text-xs font-bold text-brand-moss inline-flex items-center gap-1 uppercase tracking-wider">
          <Layers size={10} /> {PRODUCT.features.ui1022 ? WORDING_1022.t2Name : '第二层 · 深度评估'}
        </span>
      </div>
      {children}
    </div>
  );

  const errorLine = error && (
    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{error}</p>
  );

  if (status === 'loading') {
    return shell(
      <div className="flex items-center gap-2 text-xs text-brand-charcoal/80">
        <Loader2 size={14} className="animate-spin text-brand-moss" />
        正在读取报告...
      </div>,
    );
  }

  if (status === 'generating' && !entry) {
    return shell(
      <div className="space-y-3 py-6 text-center">
        <Loader2 size={22} className="animate-spin text-brand-moss mx-auto" />
        <p className="text-xs font-bold text-brand-forest">正在整理这次填写的问卷，写成一份报告…</p>
        <p className="text-xs text-brand-charcoal/80">通常需要半分钟左右，请不要关闭这一页。</p>
      </div>,
    );
  }

  if (reportId !== null && (status === 'none' || status === 'error') && !entry) {
    // 打開的是歷次清單裡的某一份：讀不到就說讀不到，不叫家長重新生成。
    return shell(
      <p className="text-sm text-brand-charcoal/80">{status === 'none' ? '找不到这份报告，请返回清单再选一次。' : '暂时读不到这份报告，请稍后再打开。'}</p>,
    );
  }

  if (status === 'none' || (status === 'error' && !entry)) {
    return shell(
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-extrabold text-brand-forest">
            {status === 'none' ? '还没有生成过深度评估报告' : '暂时读不到报告'}
          </h2>
          <p className="text-xs text-brand-charcoal/80 leading-relaxed">
            {status === 'none'
              ? '答完问卷后按下面的按钮，系统会把这次填写的结果整理成一份报告，并安排这一周的家庭活动。'
              : '请稍后再打开这一页，或直接重新生成一份。'}
          </p>
        </div>
        {errorLine}
        {generateButton('生成报告')}
      </div>,
    );
  }

  // status === 'ready'（或正在重新生成、畫面上還留著上一份）
  const choices = serviceChoices({ book: onBookService, openTraining: onOpenTraining });
  const serviceButtons = (
    <div className="flex flex-wrap gap-2 pt-1">
      {choices.map(c => (
        <button
          key={c.descriptor.type}
          type="button"
          disabled={!c.onSelect}
          onClick={c.onSelect ?? undefined}
          className="px-3 py-2 rounded-xl border border-brand-moss/30 bg-brand-sage/10 hover:bg-brand-sage/30 text-brand-forest text-xs font-bold transition active:scale-[0.99] cursor-pointer text-left flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-brand-sage/10 disabled:active:scale-100"
        >
          <UserRound size={12} className="shrink-0" />
          {c.descriptor.label}
          <ServiceNote state={c.state} className="text-brand-charcoal/80" />
        </button>
      ))}
    </div>
  );

  const regenerate = (
    <div className="shrink-0 space-y-1.5">
      {generateButton('重新生成')}
      <p className="text-xs text-brand-charcoal/80 max-w-[14rem]">照现在已填的问卷再整理一份；上一份仍保留。</p>
    </div>
  );

  return shell(
    <T2ReportSnapshot
      key={entry!.id}
      entry={entry!}
      childName={childName}
      actions={{
        regenerate: reportId === null ? regenerate : null,
        errorLine,
        serviceButtons,
        onOpenTraining,
        trainingActive,
        onBookConsult: choices.find(c => c.state === 'book')?.onSelect ?? undefined,
        onOpenForms,
      }}
    />,
  );
}

/**
 * 一份快照排成報告。`actions` 不給就是只讀（後台，#67）：生成、預約、線上干預那幾顆與講「生成」的那一行都不出，
 * 作答回顧一打開就是展開的（列印頁沒有人去點它）。完整版題庫的快照（T2 v3）是另一個形狀，整頁改畫 `T2ReportV3`；
 * 舊快照照存的樣子走 `LegacyReport`。
 */
export function T2ReportSnapshot({
  entry,
  childName,
  actions,
  onReady,
}: {
  entry: T2ReportEntry;
  childName?: string;
  actions?: T2ReportActions;
  /** 畫完、要非同步載的都載完之後呼叫一次（後台列印頁等它才叫列印）。 */
  onReady?: () => void;
}) {
  if (isFindingsV3(entry.findings)) {
    return (
      <T2ReportV3
        entry={entry as T2ReportEntry & { findings: T2FindingsV3 }}
        actions={actions}
        onReady={onReady}
        formatDay={formatDay}
      />
    );
  }
  // 不是量表交卷生成的快照（「只有 T1」#92、「代填」#112）：只畫九宮格，沒有作答回顧與 AI 敘述。
  if (isNonScaleSnapshot(entry.findings.toolkitVersion)) {
    return <NonScaleReport entry={entry as T2ReportEntry & { findings: T2Findings }} onReady={onReady} />;
  }
  return <LegacyReport entry={entry as T2ReportEntry & { findings: T2Findings }} childName={childName} actions={actions} onReady={onReady} />;
}

/** 「只有 T1」與「代填」的快照（`src/t2/snapshotKinds.ts`）：九宮格與一句它從哪裡來。 */
function NonScaleReport({ entry, onReady }: { entry: T2ReportEntry & { findings: T2Findings }; onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { findings } = entry;
  const proxy = findings.toolkitVersion === PROXY_TOOLKIT;
  return (
    <div className="space-y-4" id="t2-non-scale-report" data-kind={proxy ? 'proxy' : 't1-only'}>
      <div>
        <h2 className="text-lg font-bold text-brand-forest">评估结果</h2>
        <p className="text-xs font-bold text-brand-moss mt-1">{proxy ? NON_SCALE_COPY.proxy : NON_SCALE_COPY.t1Only}</p>
        <p className="text-xs text-brand-charcoal/80 mt-1">{formatDay(entry.createdAt) && `${formatDay(entry.createdAt)} · `}{NON_SCALE_COPY.note}</p>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2" id="t2-non-scale-grid">
        {gridDimensions(findings).map(d => {
          const s = dimensionStatus(d, findings.child.assessedAgeMonth);
          const cls = STATUS_CLASS[s.kind === 'band' ? s.status : s.tone];
          return (
            <li key={d.dimensionId} data-band={d.band} className={`rounded-xl border px-3 py-2 ${cls}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{SITE_DIMENSION_NAME[d.dimensionId]}</span>
                <span className="text-xs font-bold shrink-0">{s.label}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const NON_SCALE_COPY = {
  proxy: '由治疗师填写',
  t1Only: '按儿少综合发展评估推定',
  note: '每周的家庭活动照这份结果安排；做了深度评估之后，下一期改照深度评估的结果。',
} as const;

function LegacyReport({
  entry,
  childName,
  actions,
  onReady,
}: {
  entry: T2ReportEntry & { findings: T2Findings };
  childName?: string;
  actions?: T2ReportActions;
  onReady?: () => void;
}) {
  const [reviewOpen, setReviewOpen] = useState(!actions);
  // 舊題庫的報告沒有要另外載的東西，畫完就算好
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { findings } = entry;
  const prose = entry.prose as T2ReportProse | null;
  const ageMonth = findings.child.assessedAgeMonth;
  const goals = buildSmartGoals(findings, { childName });
  const byId = new Map<DimensionCode, DimensionFinding>(findings.dimensions.map(d => [d.dimensionId, d]));
  const proseById = new Map<DimensionCode, ProseDimension>((prose?.perDimension ?? []).map(p => [p.dimensionId, p]));
  // 段落順序照 prose（伺服器已依 §8 排好）；watch／refer 與 no_tool 分開兩段（§6.3）。
  const flagged = (prose?.perDimension ?? []).filter(p => {
    const band = byId.get(p.dimensionId)?.band;
    return band === 'watch' || band === 'refer';
  });
  const noTool = findings.dimensions.filter(d => d.band === 'no_tool');
  const redoByTool = new Map((findings.redos ?? []).map(r => [r.toolId, r.daysSinceLast]));
  const review = reviewGroups(findings);
  const safety = hasSafetyConcern(findings);

  /** 這個維度用到的工具裡，30 天內重做過的（§10.2 第 2 項）。 */
  const redoLines = (d: DimensionFinding) =>
    [...new Set(d.tools.filter(t => redoByTool.has(t)).map(t => redoSentence(redoByTool.get(t)!)))];

  const sectionTitle = (icon: React.ReactNode, text: string) => (
    <h3 className="text-sm font-extrabold text-brand-forest flex items-center gap-1.5">
      {icon}
      {text}
    </h3>
  );

  return (
    <div className="space-y-7">
      {/* 標頭：來源三態、生成日期、測評月齡 */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-brand-moss font-bold text-xs uppercase tracking-wider">
            <Award size={14} />
            {reportSourceLabel(entry.isAiGenerated)}
          </div>
          <h2 className="text-lg font-bold text-brand-forest mt-1">深度评估报告</h2>
          <p className="text-xs text-brand-charcoal/80 mt-1">
            {formatDay(entry.createdAt) && `${formatDay(entry.createdAt)}生成 · `}按答题时 {findings.child.assessedAgeMonth} 个月整理
          </p>
        </div>
        {actions?.regenerate}
      </div>
      {actions?.errorLine}

      {/* safety_concern 置頂（§5.6）：整份報告最該被讀到的一句，原樣照抄，不交給任何人改寫 */}
      {safety && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl flex items-start gap-3 text-xs font-bold leading-relaxed" id="t2-safety-banner">
          <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={16} />
          <span>{SAFETY_SENTENCE}</span>
        </div>
      )}

      {/* 1. 總覽 */}
      <section className="space-y-3">
        {sectionTitle(<ClipboardList size={15} />, '总览')}
        {prose ? (
          <p className="text-xs text-brand-charcoal leading-relaxed">{stripSafetyPrefix(prose.overview)}</p>
        ) : (
          <p className="text-xs text-brand-charcoal/80">这份报告的文字读不出来，下面先看各方面的结果。</p>
        )}
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2" id="t2-dimension-grid">
          {gridDimensions(findings).map(d => {
            const s = dimensionStatus(d, ageMonth);
            const cls = STATUS_CLASS[s.kind === 'band' ? s.status : s.tone];
            return (
              <li key={d.dimensionId} data-band={d.band} className={`rounded-xl border px-3 py-2 ${cls}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{SITE_DIMENSION_NAME[d.dimensionId]}</span>
                  <span className="text-xs font-bold shrink-0">{s.label}</span>
                </div>
                <p className="text-xs leading-relaxed mt-0.5 opacity-90">{s.tag}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 2. 逐維度：只有 watch／refer 的維度有段落（§6.4） */}
      {flagged.length > 0 && (
        <section className="space-y-3" id="t2-per-dimension">
          {sectionTitle(<Layers size={15} />, '各方面')}
          {flagged.map(p => {
            const d = byId.get(p.dimensionId)!;
            const s = dimensionStatus(d, ageMonth);
            const redos = redoLines(d);
            // CONSEQ／PLAN（v2.1 §6.3）：規則從快照取、原樣顯示，不經 AI。題庫現在沒有內容 → null → 兩段都不出。
            const advice = dimensionAdvice(findings, p.dimensionId);
            return (
              <article key={p.dimensionId} className="rounded-2xl border border-brand-moss/20 bg-white/70 p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <h4 className="text-xs font-extrabold text-brand-forest">{SITE_DIMENSION_NAME[p.dimensionId]}</h4>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full border text-xs font-bold ${STATUS_CLASS[s.kind === 'band' ? s.status : s.tone]}`}>
                    {s.tag}
                  </span>
                </div>
                <p className="text-xs text-brand-charcoal leading-relaxed">{p.whatWeSaw}</p>
                <p className="text-xs text-brand-charcoal/80 leading-relaxed">{p.whyItMatters}</p>
                {advice && advice.consequences.length > 0 && (
                  <div data-advice="consequences" className="rounded-xl border border-amber-100 bg-amber-50/50 px-3 py-2.5 space-y-1.5">
                    <p className="text-xs font-extrabold text-brand-forest">{ADVICE_HEADING.consequences}</p>
                    <p className="text-xs text-brand-charcoal/80 leading-relaxed">{ADVICE_LEAD_SENTENCE}</p>
                    <ul className="space-y-1">
                      {advice.consequences.map(c => (
                        <li key={c.sectionKey} className="text-xs text-brand-charcoal leading-relaxed">
                          <span className="font-bold text-brand-forest mr-1.5">{c.sectionName}</span>
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {advice && advice.plans.length > 0 && (
                  <div data-advice="plans" className="rounded-xl border border-brand-moss/20 bg-brand-sage/10 px-3 py-2.5 space-y-2">
                    <p className="text-xs font-extrabold text-brand-forest">{ADVICE_HEADING.plans}</p>
                    {advice.plans.map(plan => (
                      <div key={plan.sectionKey} className="space-y-1">
                        <p className="text-xs font-bold text-brand-charcoal leading-relaxed">
                          {ADVICE_RANK_LABEL[plan.rank]} · {plan.title}
                          <span className="ml-1.5 text-xs font-semibold text-brand-charcoal/80">{plan.sectionName}</span>
                        </p>
                        <ul className="space-y-0.5">
                          {plan.focus.map((f, i) => (
                            <li key={i} className="text-xs text-brand-charcoal leading-relaxed flex gap-1.5">
                              <span className="shrink-0">·</span>
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
                {p.caveats.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-brand-stone/40">
                    {p.caveats.map((c, i) => (
                      <li key={i} className="text-xs text-brand-charcoal/80 leading-relaxed flex gap-1.5">
                        <span className="shrink-0">·</span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {redos.length > 0 && (
                  <p className="text-xs text-brand-clay font-semibold">{redos.join('；')}</p>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* 3. 沒有問卷的維度：no_tool 的專屬段落，導向專家（§4.5、§6.4） */}
      {noTool.length > 0 && (
        <section className="space-y-3" id="t2-no-tool">
          {sectionTitle(<UserRound size={15} />, '这个月龄没有问卷可以做的方面')}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            {noTool.map(d => {
              const p = proseById.get(d.dimensionId);
              return (
                <div key={d.dimensionId} className="space-y-1">
                  <h4 className="text-xs font-extrabold text-brand-forest">
                    {SITE_DIMENSION_NAME[d.dimensionId]}
                    <span className="ml-2 font-bold text-xs text-brand-charcoal/80">{dimensionStatus(d, ageMonth).tag}</span>
                  </h4>
                  {p && <p className="text-xs text-brand-charcoal leading-relaxed">{p.whatWeSaw}</p>}
                  {p && <p className="text-xs text-brand-charcoal/80 leading-relaxed">{p.whyItMatters}</p>}
                </div>
              );
            })}
            {actions && (
              <>
                <p className="text-xs text-brand-charcoal/80">这几个方面可以直接和专家聊一聊：</p>
                {actions.serviceButtons}
              </>
            )}
          </div>
        </section>
      )}

      {/* 4. 氣質：有標籤才有 */}
      {prose?.temperament && (
        <section className="space-y-2" id="t2-temperament">
          {sectionTitle(<Sparkles size={15} />, '孩子的风格')}
          <p className="text-xs text-brand-charcoal leading-relaxed">{prose.temperament}</p>
        </section>
      )}

      {/* 5. 目標（§8） */}
      {goals.length > 0 && (
        <section className="space-y-3" id="t2-goals">
          {sectionTitle(<Target size={15} />, '接下来的目标')}
          <ol className="space-y-2">
            {goals.map(g => (
              <li key={g.dimensionId} className="rounded-2xl border border-brand-stone/60 bg-brand-cream/30 p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-brand-forest">{g.area}</span>
                  <span className="text-xs font-bold text-brand-charcoal/80 shrink-0">
                    {STATUS_WORDING[g.band === 'refer' ? 'delay' : 'borderline'].label}
                  </span>
                </div>
                <p className="text-xs text-brand-charcoal leading-relaxed"><span className="font-bold">十二周：</span>{g.longTerm}</p>
                <p className="text-xs text-brand-charcoal leading-relaxed"><span className="font-bold">四周：</span>{g.shortTerm}</p>
                <p className="text-xs text-brand-charcoal/80 leading-relaxed">{g.measure}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/*
        6. 线上干预：2026-09-28 起不放在報告裡（使用者），內容搬到導覽列「线上干预」那一頁
        （`training/TrainingPage`）。這裡只留一行連結過去。
      */}
      <section className="space-y-3" id="t2-weekly">
        {prose && <p className="text-xs text-brand-charcoal leading-relaxed">{prose.weeklyPlanIntro}</p>}
        {actions?.onOpenTraining && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-2xl bg-brand-forest text-white px-5 py-4">
            <p className="text-xs leading-relaxed">{REPORT_TRAINING_LINK.text}</p>
            <button
              type="button"
              id="t2-open-training-btn"
              onClick={actions.onOpenTraining}
              className="shrink-0 px-4 py-2 rounded-xl bg-white text-brand-forest text-xs font-bold hover:bg-brand-cream active:scale-[0.98] transition cursor-pointer"
            >
              {REPORT_TRAINING_LINK.action}
            </button>
          </div>
        )}
      </section>

      {/* 6 之後：三个月后重评（v2.1 S14）。規則輸出、不經 AI；沒有打卡紀錄的判斷，一律出現 */}
      <p className="text-xs text-brand-charcoal/80 leading-relaxed" id="t2-retest">{RETEST_SENTENCE}</p>

      {/* 7. closing */}
      {prose && (
        <p className="text-xs text-brand-charcoal leading-relaxed border-t border-brand-cream pt-5" id="t2-closing">
          {prose.closing}
        </p>
      )}

      {/* 8. 作答回顧（§6.4）：題目原文只出現在這裡，可摺疊 */}
      <section className="space-y-3" id="t2-review">
        <button
          type="button"
          onClick={() => setReviewOpen(o => !o)}
          aria-expanded={reviewOpen}
          className="flex flex-wrap items-center gap-x-1 text-left text-sm font-extrabold text-brand-forest hover:text-brand-moss transition cursor-pointer"
        >
          {reviewOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <span className="whitespace-nowrap">你勾选的项目</span>
          <span className="text-xs font-bold text-brand-charcoal/80">（还没稳定的那些，可以当成练习目标）</span>
        </button>
        {reviewOpen && (
          review.length === 0 ? (
            <p className="text-xs text-brand-charcoal/80">{REVIEW_EMPTY_SENTENCE}。</p>
          ) : (
            <div className="space-y-3">
              {review.map(g => (
                <div key={g.toolId} className="rounded-2xl border border-brand-stone/60 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-brand-forest">{g.heading}</span>
                    <span className="text-xs text-brand-charcoal/80 shrink-0">
                      {formatDay(g.computedAt)}
                      {redoByTool.has(g.toolId) && ` · ${redoSentence(redoByTool.get(g.toolId)!)}`}
                    </span>
                  </div>
                  {g.raterLine && <p className="text-xs text-brand-charcoal/80">{g.raterLine}</p>}
                  <ul className="space-y-1.5">
                    {g.items.map(item => (
                      <li key={item.key} className="text-xs text-brand-charcoal leading-relaxed flex gap-2">
                        <span className="text-brand-charcoal/80 shrink-0">{item.sectionName ? `${item.sectionName} ${item.no}` : item.no}</span>
                        <span className="flex-1">
                          {item.text}
                          <span className="ml-1.5 text-xs font-bold text-brand-clay">{item.answer}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )
        )}
      </section>

      {actions?.regenerate && (
        <div className="pt-2 flex items-center gap-2">
          <RefreshCw size={12} className="text-brand-charcoal/80" />
          <p className="text-xs text-brand-charcoal/80">每次生成都会另存一份，之后打开这一页看到的是最新的那一份。</p>
        </div>
      )}
    </div>
  );
}
