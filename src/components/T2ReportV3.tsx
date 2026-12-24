import React, { useEffect, useState } from 'react';
import { AlertTriangle, Award, ChevronDown, ChevronRight, ClipboardList, HeartHandshake, Layers, RefreshCw, Sparkles, UserRound } from 'lucide-react';
import { reportSourceLabel } from '../utils/reportSource';
import { formatAge } from '../utils/dateUtils';
import { SITE_DIMENSION_NAME } from '../t2/dimensionMap';
import type { T2FindingsV3 } from '../t2/findingsV3';
import { KITV3_LOADERS } from '../t2/kitv3/lazy';
import type { KitV3Bank } from '../t2/kitv3/types';
import type { ProseDimensionV3, T2ReportProseV3 } from '../t2/report/proseV3';
import type { DimensionCode } from '../t2/types';
import { RETEST_SENTENCE, REVIEW_EMPTY_SENTENCE, dimensionStatus } from '../t2/reportCopy';
import {
  TEMPERAMENT_LEAD,
  TEMPERAMENT_NO_NORM,
  noticeLinesV3,
  qolSummaryV3,
  reviewGroupsV3,
  temperamentLinesV3,
  toolNameV3,
} from '../t2/reportCopyV3';
import { REPORT_TRAINING_LINK, TRAINING_NAME } from '../t2/trainingCopy';
import { PRODUCT } from '../productConfig';
import { STATUS_CLASS } from './reportStatusClass';
import { STATUS_TONE, TONE, isLedoPage } from './ledo/ui';
import PrintButton from './PrintButton';
import ScaleDetailCard from './ScaleDetailCard';
import NextStepsCard from './NextStepsCard';
import type { T2ReportActions } from './T2Report';
import { SCALE_DETAIL_FOOTER, SCALE_DETAIL_LEAD, SCALE_DETAIL_TITLE, clientWording } from '../t2/scaleDetailCopy';
import { useDesktopLayout } from '../desktop/useDesktopLayout';
import TrainingPromoCard from '../home/TrainingPromoCard';

/** 氣質與生活品質那兩支的客規代碼（不進九宮格，各有一段）。 */
const TEMPERAMENT_TOOL = 'ITQ/TTS/BSQ';
const QOL_TOOL = 'SXK-QOL';

interface T2ReportV3Props {
  /** `prose` 是伺服器存的那一份（模型或模板）；舊的 v3 快照（2026-10-08 之前）是 null，那時只有規則輸出。 */
  entry: { createdAt: string; findings: T2FindingsV3; prose: unknown; isAiGenerated: boolean };
  /**
   * 生成、預約、線上干預，家長端的 `T2Report` 組好傳進來（生成的狀態在那邊）。
   * 不給＝只讀（後台，#67）：那幾顆、列印鈕與講「生成」的那一行都不出，作答回顧一打開就展開。
   */
  actions?: T2ReportActions;
  /** 題庫載完（載不到的也算完）之後呼叫一次：後台列印頁等它才叫列印，不然回顧與氣質那兩段還沒出來。 */
  onReady?: () => void;
  formatDay: (iso: string) => string;
}

/** 讀回來的是不是完整版的文字（舊版的有 `weeklyPlanIntro`）；不是就當沒有。 */
function proseOf(raw: unknown): T2ReportProseV3 | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const x = raw as Record<string, unknown>;
  return typeof x.overview === 'string' && typeof x.closing === 'string' && Array.isArray(x.perDimension) && !('weeklyPlanIntro' in x)
    ? (x as unknown as T2ReportProseV3)
    : null;
}

/**
 * 完整版題庫的報告（T2 v3，題庫規格 §5.3）—— `T2Report` 讀到 `toolkitVersion: 'kit-20260923'` 的快照改畫這裡。
 *
 * 【文字】兩種來源分開放：
 * - 伺服器生成時寫好的 `prose`（模型或模板，`src/t2/report/proseV3.ts`，已過驗證器）：總覽一段、留意／關注的維度各一段、
 *   沒有問卷的方面各一句、結尾。這一頁不叫模型。
 * - 規則輸出：最上方提示、九宮格（狀態句照舊走 `dimensionStatus`）、生活品質、氣質、線上干預的連結、「三个月后重评」、
 *   作答回顧。句子全在 `reportCopyV3.ts`／`reportCopy.ts`（都在用字掃描裡）。
 * 2026-10-08 之前存的 v3 快照沒有 `prose`，只出規則輸出那幾段。
 *
 * 【題庫】氣質的兩極與作答回顧要題庫：打開時把快照裡用到的那幾支延遲載入（每支一個 chunk）；
 * 載不到的那一支，回顧先不列、氣質那一段不出 —— 不影響九宮格與提示。
 */
export default function T2ReportV3({ entry, actions, onReady, formatDay }: T2ReportV3Props) {
  const { findings } = entry;
  const prose = proseOf(entry.prose);
  const proseById = new Map<DimensionCode, ProseDimensionV3>((prose?.perDimension ?? []).map(p => [p.dimensionId, p]));
  const flagged = findings.dimensions.filter(d => (d.band === 'refer' || d.band === 'watch') && proseById.has(d.dimensionId));
  const [banks, setBanks] = useState<Record<string, KitV3Bank>>({});
  const [reviewOpen, setReviewOpen] = useState(!actions);
  /** 量表详解正在看哪一份（工具代碼）；還沒點就是第一份。 */
  const [scaleTab, setScaleTab] = useState<string | null>(null);

  // 列印／存 PDF 時把作答回顧展開（紙上沒有「點開」這回事）
  useEffect(() => {
    const open = () => setReviewOpen(true);
    window.addEventListener('beforeprint', open);
    return () => window.removeEventListener('beforeprint', open);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set(findings.toolResults.map(r => r.toolId))].filter(id => KITV3_LOADERS[id]);
    void Promise.allSettled(ids.map(id => KITV3_LOADERS[id]().then(bank => [id, bank] as const))).then(settled => {
      if (cancelled) return;
      const loaded: Record<string, KitV3Bank> = {};
      for (const s of settled) if (s.status === 'fulfilled') loaded[s.value[0]] = s.value[1];
      setBanks(loaded);
      onReady?.();
    });
    return () => { cancelled = true; };
  }, [findings]);

  const ageMonth = findings.child.assessedAgeMonth;
  const notices = noticeLinesV3(findings);
  const t1Notices = findings.t1Notices ?? [];
  const grid = findings.dimensions.filter(d => d.band !== 'not_screened');
  const noTool = findings.dimensions.filter(d => d.band === 'no_tool');
  // 量表详解（T2_SCALE_DETAIL，2026-10-15）：快照有這一欄才畫；舊快照沒有，照舊。
  const scaleDetails = findings.scaleDetails ?? [];
  const activeScale = scaleDetails.some(e => e.toolId === scaleTab) ? scaleTab : scaleDetails[0]?.toolId;
  const qolResult = findings.toolResults.find(r => r.toolId === QOL_TOOL);
  // 生活品質有详解時，那一張卡講得比「日常生活」那一句完整，不重複出
  const qol = qolResult && !scaleDetails.some(e => e.toolId === QOL_TOOL) ? qolSummaryV3(qolResult) : null;
  const tempResult = findings.toolResults.find(r => r.toolId === TEMPERAMENT_TOOL);
  const tempLines = tempResult && banks[TEMPERAMENT_TOOL] ? temperamentLinesV3(tempResult, banks[TEMPERAMENT_TOOL]) : [];
  const review = reviewGroupsV3(findings, banks);
  const doneNames = findings.toolResults.map(r => toolNameV3(r.toolId));

  const sectionTitle = (icon: React.ReactNode, text: string) => (
    <h3 className="text-sm font-extrabold text-brand-forest flex items-center gap-1.5">
      {icon}
      {text}
    </h3>
  );

  const desk = useDesktopLayout();
  // 1. 總覽：九宮格（不篩的不出）
  const secOverview = (
    <>
      {/* 總覽框起來，跟下面各段分得開（客戶 12/28） */}
      <section className="space-y-3 rounded-[24px] border-2 border-brand-moss/40 p-4 sm:p-5" id="t2v3-overview-box">
        {sectionTitle(<ClipboardList size={15} />, '总览')}
        {prose && <p className="text-xs text-brand-charcoal leading-relaxed" id="t2v3-overview">{clientWording(prose.overview)}</p>}
        <p className="text-xs text-brand-charcoal/80 leading-relaxed">
          {doneNames.length > 0
            ? prose
              // 上面那段報告文字已經說了「整理了近 3 个月填写的 N 份问卷」，這裡只列是哪幾份（2026-11-10 清單第 15 條）
              ? `这次整理的问卷：${doneNames.join('、')}。`
              : `这份报告整理自近 3 个月填写的 ${doneNames.length} 份问卷：${doneNames.join('、')}。`
            : '近 3 个月没有填完的问卷，下面先按筛查结果列出各方面。'}
        </p>
        {isLedoPage() ? (
          // Ledo 版（設計稿第 9 頁）：九宮格當摘要，一格只放方面與狀態；沒判定的那幾格的說明列在下面，字不丟。
          <>
            <ul className="grid grid-cols-3 gap-1.5" id="t2v3-dimension-grid">
              {grid.map(d => {
                const s = dimensionStatus(d, ageMonth);
                const tone = s.kind === 'band' ? STATUS_TONE[s.status] : 'field';
                return (
                  <li key={d.dimensionId} data-band={d.band} className={`flex min-w-0 flex-col gap-0.5 rounded-[18px] p-2.5 ${TONE[tone].bg} ${TONE[tone].ink}`}>
                    <span className="text-xs font-bold text-ledo-ink">{SITE_DIMENSION_NAME[d.dimensionId]}</span>
                    <span className="text-xs">{s.label}</span>
                  </li>
                );
              })}
            </ul>
            {grid.some(d => dimensionStatus(d, ageMonth).kind !== 'band') && (
              <ul className="space-y-1 text-xs leading-relaxed text-ledo-ink-2">
                {grid.filter(d => dimensionStatus(d, ageMonth).kind !== 'band').map(d => (
                  <li key={d.dimensionId}>{SITE_DIMENSION_NAME[d.dimensionId]}：{dimensionStatus(d, ageMonth).tag}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2" id="t2v3-dimension-grid">
          {grid.map(d => {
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
        )}
      </section>
    </>
  );
  // 2. 逐維度：留意／關注的維度各一段（prose 有才出）
  const secPerDim = (
    <>
      {flagged.length > 0 && (
        <section className="space-y-3" id="t2v3-per-dimension">
          {sectionTitle(<Layers size={15} />, '各方面')}
          <div className={desk && flagged.length > 2 ? 'grid grid-cols-2 gap-3 [&>:last-child:nth-child(odd)]:col-span-2' : 'space-y-3'}>
          {flagged.map(d => {
            const p = proseById.get(d.dimensionId)!;
            const s = dimensionStatus(d, ageMonth);
            return (
              <article key={d.dimensionId} className="rounded-2xl border border-brand-stone/60 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold text-brand-forest">{SITE_DIMENSION_NAME[d.dimensionId]}</h4>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${STATUS_CLASS[s.kind === 'band' ? s.status : s.tone]}`}>{s.label}</span>
                </div>
                <p className="text-xs text-brand-charcoal leading-relaxed">{clientWording(p.whatWeSaw)}</p>
                <p className="text-xs text-brand-charcoal/80 leading-relaxed">{clientWording(p.whyItMatters)}</p>
              </article>
            );
          })}
          </div>
        </section>
      )}
    </>
  );
  // 2.5 量表详解：每一份問卷照它自己的分法講（規格 t2-v3-scale-detail-report.md）
  const secScale = (
    <>
      {scaleDetails.length > 0 && (
        <section className="space-y-3" id="t2v3-scale-details">
          {sectionTitle(<ClipboardList size={15} />, SCALE_DETAIL_TITLE)}
          <p className="text-xs text-brand-charcoal/80 leading-relaxed">{SCALE_DETAIL_LEAD}</p>
          {/* 一份問卷一顆按鈕，點哪一份出哪一份（客戶 12/28：不要一長串）；列印／存 PDF 時每一份都印。 */}
          {scaleDetails.length > 1 && (
            <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="选择要看的问卷" id="t2v3-scale-tabs">
              {scaleDetails.map(e => {
                const on = e.toolId === activeScale;
                return (
                  <button
                    key={e.toolId}
                    type="button"
                    id={`t2v3-scale-tab-${e.toolId}`}
                    aria-pressed={on}
                    onClick={() => setScaleTab(e.toolId)}
                    className={`min-h-10 rounded-full border px-4 py-2 text-xs font-bold transition cursor-pointer ${on ? 'border-brand-moss bg-brand-moss text-white' : 'border-brand-stone bg-white text-brand-forest hover:bg-brand-cream/50'}`}
                  >
                    {e.detail.displayName}
                  </button>
                );
              })}
            </div>
          )}
          {scaleDetails.map(e => (
            <div key={e.toolId} className={e.toolId === activeScale ? '' : 'hidden print:block'}>
              <ScaleDetailCard entry={e} />
            </div>
          ))}
          <p className="text-xs text-brand-charcoal/80 leading-relaxed">{SCALE_DETAIL_FOOTER}</p>
        </section>
      )}
    </>
  );
  // 3. 沒有問卷的方面：導向四種服務
  const secNoTool = (
    <>
      {noTool.length > 0 && (
        <section className="space-y-3" id="t2v3-no-tool">
          <p className="text-xs text-brand-charcoal leading-relaxed">以下是孩子没有适龄量表可以深度评估，我们可以参考以下：</p>
          {sectionTitle(<UserRound size={15} />, '这个月龄没有问卷可以做的方面')}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            {noTool.map(d => (
              <div key={d.dimensionId} className="space-y-1">
                <h4 className="text-xs font-extrabold text-brand-forest">
                  {SITE_DIMENSION_NAME[d.dimensionId]}
                  {/* 有 prose 時那一段已經講了「这个年龄没有问卷」，標題旁的狀態句就不重複 */}
                  {!proseById.get(d.dimensionId) && (
                    <span className="ml-2 font-bold text-xs text-brand-charcoal/80">{dimensionStatus(d, ageMonth).tag}</span>
                  )}
                </h4>
                {proseById.get(d.dimensionId) && (
                  <p className="text-xs text-brand-charcoal leading-relaxed">{clientWording(proseById.get(d.dimensionId)!.whatWeSaw)}</p>
                )}
              </div>
            ))}
            {actions && (
              <>
                <p className="text-xs text-brand-charcoal/80">这几个方面可以直接和专家聊一聊{t1Notices.some(n => n.book) ? '（预约按钮在最上方）' : '：'}</p>
                {!t1Notices.some(n => n.book) && <div className="print:hidden">{actions.serviceButtons}</div>}
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
  // 4. 生活品質（不進九宮格）
  const secQol = (
    <>
      {qol && (
        <section className="space-y-2" id="t2v3-qol">
          {sectionTitle(<HeartHandshake size={15} />, '日常生活')}
          <p className="text-xs text-brand-charcoal leading-relaxed">{qol.sentence}</p>
          {qol.heavier.length > 0 && (
            <p className="text-xs text-brand-charcoal/80 leading-relaxed">比较明显的是：{qol.heavier.join('、')}。</p>
          )}
        </section>
      )}
    </>
  );
  // 5. 氣質（不進九宮格；講偏向，不講好壞）
  const secTemp = (
    <>
      {tempLines.length > 0 && (
        <section className="space-y-2" id="t2v3-temperament">
          {sectionTitle(<Sparkles size={15} />, '孩子的风格')}
          <p className="text-xs text-brand-charcoal/80 leading-relaxed">{TEMPERAMENT_LEAD}</p>
          {tempResult?.score.flags?.includes('no_norm') && (
            <p className="text-xs text-brand-charcoal/80 leading-relaxed">{TEMPERAMENT_NO_NORM}</p>
          )}
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {tempLines.map(l => (
              <li key={l.dimension} className="rounded-lg border border-brand-stone/60 bg-brand-cream/25 px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-xs text-brand-charcoal/80">{l.dimension}</span>
                <span className={`text-xs font-bold ${l.band === 1 ? 'text-brand-charcoal/80' : 'text-brand-forest'}`}>{l.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );

  return (
    <div className="space-y-7">
      {/* 標頭：來源、生成日期、測評月齡 */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          {/* 家長那一份（有 actions）不出「本地模板生成」這種內部標籤；後台的只讀快照照舊（2026-11-10 清單第 18 條） */}
          {(!actions || entry.isAiGenerated === true) && (
            <div className="flex items-center gap-2 text-brand-moss font-bold text-xs uppercase tracking-wider">
              <Award size={14} />
              {reportSourceLabel(entry.isAiGenerated)}
            </div>
          )}
          <h2 className="text-lg font-bold text-brand-forest mt-1">深度评估报告</h2>
          <p className="text-xs text-brand-charcoal/80 mt-1">
            {formatDay(entry.createdAt) && `${formatDay(entry.createdAt)}生成 · `}按答题时 {formatAge(ageMonth)} 整理
          </p>
        </div>
        {actions && (
          <div className="flex flex-col items-start sm:items-end gap-2">
            <PrintButton id="t2v3-print-btn" />
          </div>
        )}
      </div>
      {actions?.errorLine}

      {/*
        最上方的提示：先是生成當下 T1 帶來的（安全、社交溝通警訊、抽動……，ADR-0011，快照的 t1Notices，附預約），
        再是問卷的旗標（§5.3：轉介、倒退、情緒影響大、能作答的題不夠）
      */}
      {(t1Notices.length > 0 || notices.length > 0) && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl space-y-3" id="t2v3-notices">
          <ul className="space-y-1.5">
            {[...t1Notices.map(n => n.text), ...notices].map(line => (
              <li key={line} className="flex items-start gap-2.5 text-xs font-bold leading-relaxed">
                <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={15} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          {actions && t1Notices.some(n => n.book) && <div className="print:hidden">{actions.serviceButtons}</div>}
        </div>
      )}

      {desk ? (
        // 電腦版（VITE_DESKTOP_LAYOUT）：兩邊差不多高才並排，不留半邊空白（客戶 12/24、12/28）——
        // 一兩個方面：總覽在左、各方面在右（只有一個時，沒有問卷的方面也放右邊補滿）；三個以上：各段都用整個寬度、
        // 各方面自己排兩欄。量表详解一份就好幾屏，一律用整個寬度。
        <>
          {flagged.length === 1 || flagged.length === 2 ? (
            <div className="grid grid-cols-2 items-start gap-8">
              <div className="min-w-0">{secOverview}</div>
              <div className="min-w-0 space-y-7">{secPerDim}{flagged.length === 1 && secNoTool}</div>
            </div>
          ) : (
            <>{secOverview}{secPerDim}</>
          )}
          {flagged.length !== 1 && secNoTool}
          {secQol}{secTemp}{secScale}
        </>
      ) : (
        <>{secOverview}{secPerDim}{secScale}{secNoTool}{secQol}{secTemp}</>
      )}
      {/* 6. 線上干預。1022（使用者 2026-11-11：T2 報告缺這一塊）：放首頁那張「线上家庭个性化训练」卡（圖、價錢、选方案），點了到方案頁。
          報告結尾有「接下来怎么做」（`T2_NEXT_STEPS`）時不畫：那裡已經有同一個入口，同一頁不放兩次。 */}
      {actions?.onOpenTraining && PRODUCT.features.ui1022 && !findings.nextSteps && (
        <section id="t2v3-weekly" className="print:hidden">
          <div className="max-w-2xl"><TrainingPromoCard id="t2v3-training-card" desk={desk} active={actions.trainingActive ?? null} onOpen={actions.onOpenTraining} /></div>
        </section>
      )}
      {/* 舊版（沒開 1022）：只留一行連結（2026-09-28 起不放在報告裡） */}
      {actions?.onOpenTraining && !PRODUCT.features.ui1022 && (
        <section id="t2v3-weekly" className="print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-2xl bg-brand-forest text-white px-5 py-4">
            <p className="text-xs leading-relaxed">{REPORT_TRAINING_LINK.text}</p>
            <button
              type="button"
              id="t2v3-open-training-btn"
              onClick={actions.onOpenTraining}
              className="shrink-0 px-4 py-2 rounded-xl bg-white text-brand-forest text-xs font-bold hover:bg-brand-cream active:scale-[0.98] transition cursor-pointer"
            >
              {REPORT_TRAINING_LINK.action}
            </button>
          </div>
        </section>
      )}

      <p className="text-xs text-brand-charcoal/80 leading-relaxed" id="t2v3-retest">{RETEST_SENTENCE}</p>

      {prose && (
        <p className="text-xs text-brand-charcoal leading-relaxed border-t border-brand-cream pt-5" id="t2v3-closing">{PRODUCT.features.ui1022 ? prose.closing.replaceAll('「线上干预」', `「${TRAINING_NAME}」`) : prose.closing}</p>
      )}

      {/* 7. 作答回顧：選了最差兩檔的題，可摺疊 */}
      <section className="space-y-3" id="t2v3-review">
        <button
          type="button"
          onClick={() => setReviewOpen(o => !o)}
          aria-expanded={reviewOpen}
          className="flex flex-wrap items-center gap-x-1 text-left text-sm font-extrabold text-brand-forest hover:text-brand-moss transition cursor-pointer"
        >
          {reviewOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <span className="whitespace-nowrap">您勾选的项目</span>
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
                    <span className="text-xs text-brand-charcoal/80 shrink-0">{formatDay(g.computedAt)}</span>
                  </div>
                  {g.raterLine && <p className="text-xs text-brand-charcoal/80">{g.raterLine}</p>}
                  <ul className="space-y-1.5">
                    {g.items.map(item => (
                      <li key={item.key} className="text-xs text-brand-charcoal leading-relaxed flex gap-2">
                        <span className="text-brand-charcoal/80 shrink-0">{item.sectionName}</span>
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

      {/* 8. 接下来可以做什么（T2_NEXT_STEPS）：快照有這一欄才畫；只讀（後台、列印）不畫，裡面全是家長的動作。 */}
      {actions && findings.nextSteps && (
        <NextStepsCard
          next={findings.nextSteps}
          dimensions={findings.dimensions}
          onOpenTraining={actions.onOpenTraining}
          onBookConsult={actions.onBookConsult}
          onOpenForms={actions.onOpenForms}
        />
      )}

      {/* 「重新生成」放到最後：放在標題下會比報告本身還顯眼（2026-11-10 清單第 16 條） */}
      {actions?.regenerate && <div className="print:hidden pt-2">{actions.regenerate}</div>}
      {actions?.regenerate && (
        <div className="print:hidden pt-2 flex items-center gap-2">
          <RefreshCw size={12} className="text-brand-charcoal/80" />
          <p className="text-xs text-brand-charcoal/80">每次生成都会另存一份，之后打开这一页看到的是最新的那一份。</p>
        </div>
      )}
    </div>
  );
}
