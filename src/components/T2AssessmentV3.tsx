import React, { useEffect, useMemo, useState } from 'react';
import { WORDING_1022 } from '../wording1022';
import { ArrowLeft, Check, ChevronRight, FileText, Layers, Loader2, RotateCcw, Send, Sparkles } from 'lucide-react';
import { PRODUCT } from '../productConfig';
import { Avatar, Chip, LEDO_ART, ListRow, PlayButton } from './ledo/ui';
import { authFetch } from '../utils/api';
import { formatAge } from '../utils/dateUtils';
import { raterOptions, raterPayload } from '../t2/raterV2';
import T2RaterNoteInput from './T2RaterNoteInput';
import T2LevelOptions, { usesLevelRows } from './T2LevelOptions';
import { GRADE_LABELS, formV3, isNa, keepAnswersFor, missingV3, setNa, type V3Answers } from '../t2/answeringV3';
import { KITV3_LOADERS } from '../t2/kitv3/lazy';
import { clearDraft, loadDraft, ownerOf, saveDraft } from '../t2/draftV3';
import type { ScoreContext } from '../t2/kitv3/score';
import type { KitV3Bank } from '../t2/kitv3/types';
import type { PlanV3Response } from '../t2/recommend/parentPlan';
import type { Rater } from '../t2/types';
import { useDesktopLayout } from '../desktop/useDesktopLayout';
import { replaceableArt, useHomeMedia } from '../home/homeMediaClient';

interface T2AssessmentV3Props {
  plan: PlanV3Response;
  onBack: () => void;
  onOpenReport: (generate: boolean) => void;
}

/** 清單上的一份：這次推的，或近 90 天做過的。 */
interface ListTool {
  code: string;
  name: string;
  reason?: string;
  rater?: string;
  minutes?: number;
  session?: 1 | 2;
}

/** 「10 月 7 日」—— 完成日期，只要日期。 */
function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/**
 * 完整版題庫的逐支作答（T2 v3，`T2_RECOMMEND_V3`）—— `T2Assessment` 讀到 v3 的 plan 時改走這裡。
 *
 * 【清單】入口那份推薦（第一次／第二次填寫）＋近 90 天做過的（標「已完成」、可再做一次）。打開這一頁時的清單就是這一份；
 * 交完一份只在畫面上標完成，不重讀推薦 —— 引擎會把做過的換成別的，清單在家長眼前變來變去比少一格糟。
 *
 * 【題目】那一支的題庫在打開時才下載（`KITV3_LOADERS`），表單走 `formV3`（與伺服器驗卷同一份 `askedItems`），
 * 這一檔不手抄任何一題。月齡用 plan 上的 `answerAgeMonth`、情境用 `context`，與伺服器一致。
 */
/** 草稿用的帳號標籤：登入時存的那一個（讀不到就不存草稿）。 */
function draftOwner(): string | null {
  try {
    const identity = window.localStorage.getItem('senxinkang_user_email');
    return identity ? ownerOf(identity) : null;
  } catch {
    return null;
  }
}

export default function T2AssessmentV3({ plan, onBack, onOpenReport }: T2AssessmentV3Props) {
  const [completed, setCompleted] = useState<Record<string, string>>(
    Object.fromEntries(plan.completed.map(c => [c.code, c.createdAt])),
  );
  const [hasReport, setHasReport] = useState(false);
  const [selected, setSelected] = useState<ListTool | null>(null);
  const [bank, setBank] = useState<KitV3Bank | null>(null);
  const [loadingBank, setLoadingBank] = useState(false);
  const [rater, setRater] = useState<Rater | null>(null);
  /** 填表人選「其他」時的選填說明（#70）；不進草稿，換一支就清掉。 */
  const [raterNote, setRaterNote] = useState('');
  /** 伺服器開了 `T2_RATER_V2`（plan 上帶 `raterV2: true`）：沒有「老师」、「其他」可寫是谁。 */
  const raterV2 = plan.raterV2 === true;
  const [grade, setGrade] = useState<number | undefined>(undefined);
  const [answers, setAnswers] = useState<V3Answers>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /** 這一份是接著上次的草稿答的（表單上方出一行字）。 */
  const [resumed, setResumed] = useState(false);
  const owner = useMemo(draftOwner, []);
  // 清單最上面那張圖可以在後台換（客戶 12/24，槽位 card_t2）；沒設用內建的插畫。
  const listArtUrl = replaceableArt(useHomeMedia(), m => m.cards.t2, LEDO_ART.deepAssessment);

  useEffect(() => {
    let cancelled = false;
    // 只有真的生成過深度評估報告（快照裡有量表結果）才給「查看上次的报告」：還沒做任何一份時，
    // 讀得到的是照 T1 推定的那一份，點進去九項都「此次没做」（2026-11-10 實際走一遍清單第 7 條）。
    authFetch('/api/t2/findings/latest')
      .then(async r => {
        const body = r.ok ? await r.json().catch(() => null) : null;
        const results = body?.findings?.toolResults;
        if (!cancelled) setHasReport(Array.isArray(results) && results.length > 0);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const ctx: ScoreContext = useMemo(
    () => ({ ageM: plan.answerAgeMonth, ...plan.context, ...(grade !== undefined ? { grade } : {}) }),
    [plan, grade],
  );
  const form = useMemo(() => (bank ? formV3(bank, ctx) : null), [bank, ctx]);
  const missing = useMemo(() => (bank && form ? missingV3(bank, { ...ctx, ...(form.grade ? { grade: form.grade.value } : {}) }, answers) : []), [bank, form, ctx, answers]);

  const tools: ListTool[] = [
    ...plan.tools,
    ...plan.completed.filter(c => !plan.tools.some(t => t.code === c.code)).map(c => ({ code: c.code, name: c.name })),
  ];

  const openTool = async (tool: ListTool) => {
    const load = KITV3_LOADERS[tool.code];
    if (!load) return;
    setSelected(tool);
    setBank(null);
    setRater(null);
    setRaterNote('');
    setGrade(undefined);
    setAnswers({});
    setError(null);
    setFlash(null);
    setLoadingBank(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setResumed(false);
    try {
      const loaded = await load();
      // 上次沒答完的草稿：照這次的表單留下還在的題（月齡段換了的題自然丟掉）
      const draft = owner ? loadDraft(owner, tool.code) : null;
      if (draft) {
        const g = loaded.family === 'ld' ? draft.grade : undefined;
        // 開關打開以前存的草稿選了老师：畫面上已經沒有這一項，請家長重選
        setRater(raterV2 && draft.rater === 'teacher' ? null : draft.rater);
        setGrade(g);
        setAnswers(keepAnswersFor(formV3(loaded, { ageM: plan.answerAgeMonth, ...plan.context, ...(g !== undefined ? { grade: g } : {}) }), draft.answers));
        setResumed(Object.keys(draft.answers).length > 0);
      }
      setBank(loaded);
    } catch (err) {
      console.warn('Failed to load T2 v3 bank:', err);
      setError('暂时打不开这份问卷，请稍后再试。');
    } finally {
      setLoadingBank(false);
    }
  };

  const closeTool = () => {
    setSelected(null);
    setBank(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const changeGrade = (g: number) => {
    if (!bank) return;
    setGrade(g);
    setAnswers(a => keepAnswersFor(formV3(bank, { ...ctx, grade: g }), a));
  };

  // 作答中每一次改動都存草稿（交卷成功才清）
  useEffect(() => {
    if (!owner || !selected || !bank) return;
    saveDraft(owner, selected.code, { rater, ...(grade !== undefined ? { grade } : {}), answers });
  }, [owner, selected, bank, rater, grade, answers]);

  const ready = rater !== null && missing.length === 0;

  /**
   * 1022（簡報第 27 頁「未答题，跳到题目处」，使用者 2026-10-27）：按「还有 N 题未作答」或還不能交的「交卷」，
   * 捲到第一題沒答的（沒選填表人就捲到填表人那一格），那一格閃一下框。
   */
  const jumpTo1022 = PRODUCT.features.ui1022;
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const jumpToMissing = () => {
    const key = rater === null ? 'rater' : missing[0];
    if (!key) return;
    document.getElementById(key === 'rater' ? 't2v3-rater-section' : `t2v3-item-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashKey(key);
    window.setTimeout(() => setFlashKey(k => (k === key ? null : k)), 2000);
  };
  const flashRing = (key: string) => (flashKey === key ? ' ring-2 ring-brand-clay ring-offset-2' : '');

  const submit = async () => {
    if (!selected || !form || !ready || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const resp = await authFetch('/api/t2/tool-results', {
        method: 'POST',
        body: JSON.stringify({
          toolkitVersion: 'kit-20260923',
          toolId: selected.code,
          assessedAgeMonth: plan.answerAgeMonth,
          ...raterPayload(raterV2, rater, raterNote),
          answers,
          ...(form.grade ? { grade: form.grade.value } : {}),
        }),
      });
      const ct = resp.headers.get('content-type');
      const body = ct && ct.includes('application/json') ? await resp.json() : null;
      if (!resp.ok || !body || typeof body.id !== 'number') {
        setError(typeof body?.error === 'string' ? body.error : '暂时无法保存这份问卷，请稍后再试。');
        return;
      }
      if (owner) clearDraft(owner, selected.code);
      setCompleted(c => ({ ...c, [selected.code]: body.createdAt }));
      setFlash(`「${selected.name}」已完成并保存。`);
      closeTool();
    } catch (err) {
      console.warn('Failed to submit T2 v3 tool result:', err);
      setError('暂时无法保存这份问卷，请稍后再试。');
    } finally {
      setSubmitting(false);
    }
  };

  const backButton = (label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      disabled={submitting}
      className={`tap-area flex items-center gap-1.5 text-xs font-semibold text-brand-charcoal hover:text-brand-forest transition ${submitting ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <ArrowLeft size={16} />
      {label}
    </button>
  );

  // Ledo 版（設計稿第 7、8 頁）：外框、選項、清單換畫法；清單、作答、交卷的邏輯與舊版同一份。
  const ledo = PRODUCT.features.ledo;
  // 電腦版（VITE_DESKTOP_LAYOUT）：外框放寬；清單分左右兩欄、作答時填表人與交卷固定在右邊。
  const desk = useDesktopLayout() && ledo;
  const shell = (children: React.ReactNode, back: React.ReactNode) => (
    <div className={desk
      ? 'bg-white rounded-[32px] p-8 max-w-6xl mx-auto shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)] text-left'
      : ledo
      ? 'bg-white rounded-[32px] p-4 sm:p-6 max-w-xl mx-auto shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] text-left'
      : 'bg-white rounded-3xl border border-brand-stone p-6 md:p-8 max-w-3xl mx-auto shadow-sm text-left'}>
      <div className="flex items-center justify-between border-b border-brand-cream pb-5 mb-6">
        {back}
        <span className="px-2.5 py-0.5 rounded-full bg-brand-sage/20 border border-brand-moss/20 text-xs font-bold text-brand-moss inline-flex items-center gap-1 uppercase tracking-wider">
          <Layers size={10} /> {PRODUCT.features.ui1022 ? WORDING_1022.t2Name : '第二层 · 深度评估'}
        </span>
      </div>
      {children}
    </div>
  );

  const choice = (on: boolean) =>
    ledo
      ? on
        ? '!rounded-[18px] border-[1.5px] border-ledo-accent bg-ledo-accent text-white font-bold [&>span:nth-child(2)]:!text-white/85'
        : '!rounded-[18px] border-[1.5px] border-ledo-line bg-white text-ledo-ink font-bold'
      : on
      ? 'border-brand-moss bg-brand-sage text-brand-forest font-semibold shadow-sm'
      : 'border-brand-stone/40 bg-brand-cream/15 hover:bg-brand-cream/50 text-brand-charcoal/80 font-medium';

  // ── 作答 ──
  if (selected) {
    if (loadingBank || !form) {
      return shell(
        error
          ? <p className="text-xs text-brand-charcoal/80">{error}</p>
          : (
            <div className="flex items-center gap-2 text-xs text-brand-charcoal/80">
              <Loader2 size={14} className="animate-spin text-brand-moss" />
              正在打开问卷...
            </div>
          ),
        backButton('返回问卷清单', closeTool),
      );
    }
    let no = 0;
    const gateText = rater === null ? '请先选择填表人' : missing.length > 0 ? `还有 ${missing.length} 题未作答` : '全部答完，可以交卷';
    const header = (
        <div className="bg-brand-cream/35 p-4 rounded-2xl border border-brand-stone/50">
          <h2 className="text-sm font-extrabold text-brand-forest">{selected.name}</h2>
          <p className="text-xs text-brand-charcoal/80 mt-0.5">
            按孩子现在 {formatAge(plan.answerAgeMonth)} 出题；请照孩子平常的表现作答。
          </p>
          {resumed && (
            <p className="text-xs text-brand-moss font-semibold mt-1" id="t2v3-resumed">已接着上次没答完的地方继续，答案都还在。</p>
          )}
        </div>
    );
    const raterSection = (
        <section id="t2v3-rater-section" className={`space-y-2 rounded-2xl transition${flashRing('rater')}`}>
          <h3 className="text-xs font-bold text-brand-forest">这份问卷由谁填写？</h3>
          <div className="flex flex-wrap gap-2">
            {raterOptions(raterV2).map(o => (
              <button
                key={o.value}
                type="button"
                id={`t2v3-rater-${o.value}`}
                disabled={submitting}
                onClick={() => setRater(o.value)}
                className={`px-3.5 py-2 rounded-xl border text-xs transition cursor-pointer ${choice(rater === o.value)}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <T2RaterNoteInput v2={raterV2} rater={rater} value={raterNote} onChange={setRaterNote} disabled={submitting} id="t2v3-rater-note" />
        </section>
    );
    const gradeSection = form.grade && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold text-brand-forest">孩子现在读几年级？</h3>
            <p className="text-xs text-brand-charcoal/80">按年龄先选好了；跳级或晚读的请改成实际的年级，题目会跟着换。</p>
            <select
              id="t2v3-grade"
              value={form.grade.value}
              disabled={submitting}
              onChange={e => changeGrade(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-brand-stone/60 bg-white text-xs text-brand-forest"
            >
              {Array.from({ length: form.grade.range[1] - form.grade.range[0] + 1 }, (_, i) => form.grade!.range[0] + i).map(g => (
                <option key={g} value={g}>{GRADE_LABELS[g]}</option>
              ))}
            </select>
          </section>
    );
    const itemSections = form.sections.map(section => {
          const na = isNa(answers, section.key);
          return (
            <section key={section.key} id={`t2v3-section-${section.key}`} className="space-y-3 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-brand-forest border-l-4 border-brand-moss pl-2">{section.name}</h3>
                {section.naLabel && (
                  <label className="text-xs text-brand-charcoal/80 flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      id={`t2v3-na-${section.key}`}
                      checked={na}
                      disabled={submitting}
                      onChange={e => setAnswers(a => setNa(a, section, e.target.checked))}
                    />
                    {section.naLabel}
                  </label>
                )}
              </div>
              {section.optional && <p className="text-xs text-brand-charcoal/80">这一部分可以不填。</p>}
              {na ? (
                <p className="text-xs text-brand-charcoal/80 bg-brand-cream/30 rounded-xl px-3 py-2">这一部分这次不作答。</p>
              ) : (
                section.items.map(item => {
                  no += 1;
                  const chosen = answers[item.key];
                  const wide = !!item.anchors || section.options.some(o => o.hint) || section.options.length > 4;
                  return (
                    <div key={item.key} id={`t2v3-item-${item.key}`} className={(ledo ? 'p-4 bg-ledo-accent-soft rounded-3xl space-y-3' : 'p-4 bg-white border border-brand-stone rounded-2xl space-y-3 hover:border-brand-moss/40 transition') + flashRing(item.key)}>
                      <div className="flex gap-2.5">
                        <span className="text-xs font-bold text-brand-charcoal/80 bg-brand-cream border border-brand-stone/30 w-5.5 h-5.5 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                          {no}
                        </span>
                        <div className="flex-1 space-y-1">
                          <h4 className="text-xs sm:text-sm font-semibold text-brand-forest leading-relaxed">{item.text}</h4>
                          {item.hint && <p className="text-xs text-brand-charcoal/80 leading-relaxed">{item.hint}</p>}
                        </div>
                      </div>
                      {!item.anchors && usesLevelRows(section.options) ? (
                        <T2LevelOptions
                          code={selected.code}
                          itemKey={item.key}
                          options={section.options}
                          chosen={chosen}
                          ledo={ledo}
                          disabled={submitting}
                          onChoose={value => setAnswers(a => ({ ...a, [item.key]: value }))}
                        />
                      ) : (
                        <div className={desk
                          // 電腦版：選項並排（附說明的兩兩一排，短的一排放完）
                          // 只是每個選項多一行說明、不超過四個的，寬螢幕（≥1280）一排放完：一份問卷的長度少一半（2026-12-14）。
                          ? `grid gap-2 pl-8 ${wide ? (!item.anchors && section.options.length <= 4 ? 'grid-cols-2 xl:grid-cols-4' : 'grid-cols-2') : section.options.length <= 3 ? 'grid-cols-3' : 'grid-cols-4'}`
                          : `grid grid-cols-1 gap-2 pl-8 ${wide ? '' : section.options.length <= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
                          {section.options.map((opt, oi) => {
                            const anchor = item.anchors?.[oi];
                            const on = chosen === opt.value && item.key in answers;
                            return (
                              <button
                                key={String(opt.value)}
                                type="button"
                                id={`t2v3-opt-${item.key}-${opt.value ?? 'na'}`}
                                disabled={submitting}
                                onClick={() => setAnswers(a => ({ ...a, [item.key]: opt.value }))}
                                className={`py-2.5 px-3 rounded-xl border text-xs transition cursor-pointer ${wide ? 'text-left' : 'text-center'} ${choice(on)}`}
                              >
                                <span className="block leading-relaxed">{anchor ?? opt.label}</span>
                                {anchor && <span className="block text-xs text-brand-charcoal/80 mt-0.5">{opt.label}</span>}
                                {!anchor && opt.hint && <span className="block text-xs text-brand-charcoal/80 font-normal leading-relaxed mt-0.5">{opt.hint}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          );
        });
    const errorNote = error && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{error}</p>;
    const submitBar = (
        <div className={desk ? 'pt-5 border-t border-brand-stone/60 flex flex-col items-stretch gap-3 [&>button:last-child]:justify-center' : 'pt-6 border-t border-brand-stone/60 flex flex-col sm:flex-row items-center justify-between gap-3'}>
          {jumpTo1022 && !ready ? (
            <button type="button" id="t2v3-jump-missing" onClick={jumpToMissing} className="text-xs font-bold text-brand-clay underline underline-offset-4 cursor-pointer">
              {gateText}，点这里跳到那一题
            </button>
          ) : (
            <span className={`text-xs font-semibold ${ready ? 'text-brand-moss' : 'text-brand-charcoal/80'}`}>{gateText}</span>
          )}
          <button
            type="button"
            id="t2v3-submit-btn"
            disabled={(!ready && !jumpTo1022) || submitting}
            onClick={ready ? submit : jumpToMissing}
            className={`px-6 py-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md transition ${
              ready && !submitting
                ? 'bg-brand-forest hover:bg-brand-forest/90 text-white shadow-brand-forest/20 active:scale-[0.98] cursor-pointer'
                : 'bg-brand-cream border border-brand-stone text-brand-charcoal/80 cursor-not-allowed shadow-none'
            }`}
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {submitting ? '正在保存...' : '交卷'}
          </button>
        </div>
    );
    if (desk) {
      // 電腦版右欄的進度（2026-12-14）：已答幾題、各部分各答了幾題，點一下跳到那一部分。
      const progressRows = form.sections
        .filter(section => !isNa(answers, section.key))
        .map(section => ({
          key: section.key,
          name: section.name,
          total: section.items.length,
          done: section.items.filter(item => item.key in answers).length,
        }));
      const totalItems = progressRows.reduce((n, r) => n + r.total, 0);
      const doneItems = progressRows.reduce((n, r) => n + r.done, 0);
      const progressSection = (
        <section id="t2v3-progress" className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-bold text-brand-forest">作答进度</h3>
            <span className="text-xs font-bold tabular-nums text-brand-forest">{doneItems} / {totalItems} 题</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuemin={0} aria-valuemax={totalItems} aria-valuenow={doneItems}>
            <div className="h-full rounded-full bg-ledo-accent transition-all" style={{ width: `${totalItems ? (doneItems / totalItems) * 100 : 0}%` }} />
          </div>
          {progressRows.length > 1 && (
            <div className="max-h-[38vh] space-y-1 overflow-y-auto pr-1">
              {progressRows.map(r => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => document.getElementById(`t2v3-section-${r.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition hover:bg-white cursor-pointer"
                >
                  <span className={`min-w-0 truncate ${r.done === r.total ? 'text-brand-charcoal/80' : 'font-bold text-brand-forest'}`}>{r.name}</span>
                  <span className={`shrink-0 tabular-nums ${r.done === r.total ? 'font-bold text-brand-moss' : 'text-brand-charcoal/80'}`}>{r.done}/{r.total}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      );
      return shell(
        <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-8">
          <div className="min-w-0 space-y-6">
            {header}
            {gradeSection}
            {itemSections}
            {errorNote}
          </div>
          <aside className="sticky top-[88px] space-y-5 rounded-3xl bg-ledo-field p-5">
            {raterSection}
            {progressSection}
            {submitBar}
          </aside>
        </div>,
        backButton('返回问卷清单', closeTool),
      );
    }
    return shell(
      <div className="space-y-6">
        {header}

        {raterSection}

        {gradeSection}

        {itemSections}

        {errorNote}

        {submitBar}
      </div>,
      backButton('返回问卷清单', closeTool),
    );
  }

  // ── 清單 ──
  const doneCount = tools.filter(t => completed[t.code]).length;
  const bySession: Array<{ title: string; items: ListTool[] }> = [
    // 「第一次／第二次填写」家長看不懂是什麼意思（2026-11-10 清單第 26 條）：說成先填哪幾份、哪幾份可以換一天
    { title: plan.sessions === 2 ? '先填这几份' : '要填的问卷', items: tools.filter(t => t.session === 1) },
    { title: '接着填这几份（可以换一天）', items: tools.filter(t => t.session === 2) },
    { title: '最近做过的', items: tools.filter(t => t.session === undefined) },
  ].filter(g => g.items.length > 0);

  const listArt = (
    <>
      {ledo && (
        <div className="relative aspect-video w-full overflow-hidden rounded-[28px] bg-ledo-mild">
          {listArtUrl && <img src={listArtUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <span className="absolute inset-x-3 bottom-3 flex">
            <Chip tone="white">已完成 {doneCount} / {tools.length} 份{plan.totalMinutes > 0 ? ` · 约 ${plan.totalMinutes} 分钟` : ''}</Chip>
          </span>
        </div>
      )}
    </>
  );
  const listIntro = (
      <div className="space-y-1">
        <h2 className="text-sm font-extrabold text-brand-forest">逐份作答</h2>
        <p className="text-xs text-brand-charcoal/80 leading-relaxed">
          按孩子现在 {formatAge(plan.answerAgeMonth)} 出题，每份都可以分开做、也可以重做（每次都另记一笔）。
          {!ledo && (
            <>
              已完成 {doneCount} / {tools.length} 份{plan.totalMinutes > 0 && <>，全部约 {plan.totalMinutes} 分钟</>}。
            </>
          )}
        </p>
      </div>
  );
  const listBody = (
    <>
      {flash && (
        <div className="p-3 bg-brand-sage/40 border border-brand-moss/30 rounded-xl flex items-center gap-2 text-brand-forest text-xs font-bold">
          <Check size={14} className="text-brand-moss shrink-0" />
          {flash}
        </div>
      )}

      {tools.length === 0 && <p className="text-xs text-brand-charcoal/80">目前没有要作答的问卷。请回到报告查看安排。</p>}

      {bySession.map(g => (
        <section key={g.title} className="space-y-2">
          <div className="text-xs font-bold text-brand-charcoal/80 uppercase tracking-wider">{g.title}</div>
          {ledo ? (
            <div className="space-y-2.5">
              {g.items.map(t => {
                const when = completed[t.code];
                return (
                  <ListRow
                    key={t.code}
                    id={`t2v3-open-${t.code}`}
                    avatar={<Avatar tone={when ? 'ok' : 'mild'} text={when ? <Check size={18} /> : t.name.slice(0, 1)} />}
                    title={t.name}
                    sub={when ? `已完成 · ${formatDay(when)}` : [t.rater, t.minutes ? `约 ${t.minutes} 分钟` : null].filter(Boolean).join(' · ')}
                    right={when ? <Chip tone="ok">再做一次</Chip> : <PlayButton size="sm" />}
                    onClick={() => openTool(t)}
                  />
                );
              })}
            </div>
          ) : (
          <ul className="space-y-2">
            {g.items.map(t => {
              const when = completed[t.code];
              return (
                <li key={t.code} className="p-4 bg-white border border-brand-stone rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-brand-forest">{t.name}</div>
                    {t.reason && <div className="text-xs text-brand-charcoal/80 leading-relaxed">{t.reason}</div>}
                    {(t.rater || t.minutes) && (
                      <div className="text-xs text-brand-charcoal/80">
                        {[t.rater, t.minutes ? `约 ${t.minutes} 分钟` : null].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {when && (
                      <div className="text-xs text-emerald-700 flex items-center gap-1">
                        <Check size={11} /> 已完成 · {formatDay(when)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    id={`t2v3-open-${t.code}`}
                    onClick={() => openTool(t)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1 transition shrink-0 cursor-pointer ${
                      when
                        ? 'border border-brand-moss/30 bg-brand-sage/10 hover:bg-brand-sage/30 text-brand-forest'
                        : 'bg-brand-moss hover:bg-brand-moss/90 text-white shadow-sm active:scale-[0.98]'
                    }`}
                  >
                    {when ? <RotateCcw size={12} /> : <ChevronRight size={12} />}
                    {when ? '再做一次' : '开始作答'}
                  </button>
                </li>
              );
            })}
          </ul>
          )}
        </section>
      ))}
    </>
  );
  const listFoot = (
      <div className="pt-5 border-t border-brand-stone/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-brand-charcoal/80 leading-relaxed">
          {doneCount === 0 ? '还没有完成任何一份问卷；至少答完一份才能生成报告。' : `已完成的 ${doneCount} 份会整理成一份报告。`}
        </p>
        <div className="flex flex-wrap gap-2 shrink-0">
          {hasReport && (
            <button
              type="button"
              id="t2v3-view-report-btn"
              onClick={() => onOpenReport(false)}
              className="px-4 py-2.5 rounded-xl border border-brand-moss/30 bg-brand-sage/10 hover:bg-brand-sage/30 text-brand-forest text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText size={13} />
              查看上次的报告
            </button>
          )}
          <button
            type="button"
            id="t2v3-generate-report-btn"
            onClick={() => onOpenReport(true)}
            // 一份都沒做不能生成（伺服器也回 409，審查 #8）
            disabled={doneCount === 0}
            className={ledo
              ? 'px-6 py-3 rounded-full bg-ledo-bar text-white text-sm font-black flex items-center gap-1.5 active:scale-[0.98] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100'
              : 'px-5 py-2.5 rounded-xl bg-brand-forest hover:bg-brand-forest/90 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-brand-forest/20 active:scale-[0.98] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100'}
          >
            <Sparkles size={13} />
            生成报告
          </button>
        </div>
      </div>
  );

  if (desk) {
    // 電腦版：左邊插畫、說明與「生成报告」，右邊要填的問卷清單。
    return shell(
      <div className="grid grid-cols-12 items-start gap-8">
        <div className="col-span-5 min-w-0 space-y-5">{listArt}{listIntro}{listFoot}</div>
        <div className="col-span-7 min-w-0 space-y-5">{listBody}</div>
      </div>,
      backButton('返回报告', onBack),
    );
  }

  return shell(
    <div className="space-y-5">
      {listArt}
      {listIntro}
      {listBody}
      {listFoot}
    </div>,
    backButton('返回报告', onBack),
  );
}
