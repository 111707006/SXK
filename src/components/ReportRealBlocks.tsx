import { ClipboardList, History, ShoppingBag, Sprout } from 'lucide-react';
import { PRODUCT } from '../productConfig';
import type { DimensionScore } from '../types';
import { STATUS_WORDING } from '../utils/statusWording';
import {
  ANSWER_LABEL, flaggedDimensions, itemsAnswered, screeningSeries, t1AnswersOf, type ScreeningPoint,
} from '../t1report/answers';
import type { T1DimensionNote } from '../t1report/shape';
import type { PublicProduct } from '../mall/shape';
import { RELATED_PRODUCTS_COPY, pickRelatedProducts, relatedFromMall } from '../t1report/relatedProducts';
import { STATUS_CLASS } from './reportStatusClass';
import { trFor, type Lang } from '../i18n/lang';
import { statusWordingIn } from '../i18n/common';
import { OPTION_LABEL_EN, T1_BAND_NAME_EN, T1_QUESTION_TEXT_EN, bandDisplayName, dimensionNameIn } from '../i18n/t1En';

/** 作答標籤（2／1／0）照報告語言。 */
const answerLabelIn = (lang: Lang, a: 0 | 1 | 2) => (lang === 'en' ? OPTION_LABEL_EN[a] : ANSWER_LABEL[a]);

/**
 * 新版 T1 報告（`T1_REPORT_REAL`，只在專案 A）取代舊版三塊的畫面（`ReportBody.tsx` 看快照換版）：
 *
 * - `AnswersOverview` 取代四個儀表（`IntegrationGauges`，數字是模型照 45–98 填的）與同齡比較條
 *   （`PeerComparison`，「居同龄前 X%」沒有常模）：這個年齡題組做到了幾項、三種作答的分布、
 *   被標記的方面各一段說明與還不能／有時做得到的那幾題。
 * - `ScreeningHistory` 取代三條寫死的預測曲線（`PrognosisTrajectoryChart`，每個孩子一樣）：
 *   這位家長自己歷次報告的關注分。
 *
 * 這裡每一個數字都從 `src/t1report/answers.ts` 算，讀不到就不畫那一塊，不補數字。
 * 不跟其他孩子比、不預測：T1 沒有常模，也沒有依據說三個月後會怎樣。
 */

const STATUS_DOT: Record<string, string> = {
  normal: 'bg-emerald-500',
  borderline: 'bg-amber-500',
  delay: 'bg-rose-500',
};

export const STATUS_HEX: Record<string, string> = {
  normal: '#10b981',
  borderline: '#f59e0b',
  delay: '#e11d48',
};

/** `wide`：電腦版整列寬時，各方面的說明排兩欄（奇數個時最後一張佔滿一列，不留半格空白）。 */
export function AnswersOverview({ scores, notes, lang = 'zh', wide = false }: { scores: DimensionScore[]; notes: T1DimensionNote[]; lang?: Lang; wide?: boolean }) {
  const tr = trFor(lang);
  const answers = t1AnswersOf(scores);
  const bandLabel = lang === 'en' && answers.bandId ? T1_BAND_NAME_EN[answers.bandId] ?? answers.bandName : answers.bandName;
  const questionText = (i: { questionId: string; text: string }) => (lang === 'en' ? T1_QUESTION_TEXT_EN[i.questionId] ?? i.text : i.text);
  const flagged = flaggedDimensions(answers);
  const counts = answers.counts;
  const noteOf = (id: string) => notes.find(n => n.dimensionId === id)?.note;
  const sum = answers.dimensions.reduce((a, d) => a + d.score, 0);
  const max = answers.dimensions.reduce((a, d) => a + d.maxScore, 0);
  if (answers.dimensions.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-brand-stone/70 p-5 shadow-sm space-y-4 text-left">
      <div className="border-b border-brand-cream pb-2.5">
        <h3 className="text-sm font-extrabold text-brand-forest flex items-center gap-1.5">
          <ClipboardList size={15} className="text-brand-moss" />
          {tr('这次作答的样子', 'How the answers looked')}
        </h3>
        {/* 原本後面還有半句「只看這一次的作答」的防禦性說明，拿掉了（客戶 10/17、使用者 10-18：報告要行銷出去）。 */}
        {answers.bandName && (
          <p className="text-xs text-brand-charcoal/80 mt-0.5">{lang === 'en'
            ? `The questions were chosen for your child's age at the time (${bandLabel}).`
            : `题目是按孩子当时的年龄出的：${bandDisplayName(answers.bandName)}。`}</p>
        )}
      </div>

      {counts ? (
        <div className="space-y-2.5">
          {lang === 'en' ? (
            <p className="text-sm font-extrabold text-brand-forest">
              Of the {counts.total} questions for this age, your child can do <span className="text-brand-moss text-base">{counts.can}</span>
              {counts.partly > 0 && (
                <span className="text-xs font-semibold text-brand-charcoal/80"> (and {counts.partly} sometimes)</span>
              )}
            </p>
          ) : (
          <p className="text-sm font-extrabold text-brand-forest">
            这个年龄的 {counts.total} 题里，做到了 <span className="text-brand-moss text-base">{counts.can}</span> 题
            {counts.partly > 0 && (
              <span className="text-xs font-semibold text-brand-charcoal/80">（另有 {counts.partly} 题有时做得到）</span>
            )}
          </p>
          )}
          <div className="w-full h-4 rounded-full overflow-hidden flex border border-brand-stone/50" role="img"
            aria-label={lang === 'en'
              ? `Yes ${counts.can}, sometimes ${counts.partly}, not yet ${counts.notYet}`
              : `可以做到 ${counts.can} 题，有时・部分 ${counts.partly} 题，还不能 ${counts.notYet} 题`}>
            <div className="h-full bg-emerald-400" style={{ width: `${(counts.can / counts.total) * 100}%` }} />
            <div className="h-full bg-amber-300" style={{ width: `${(counts.partly / counts.total) * 100}%` }} />
            <div className="h-full bg-rose-300" style={{ width: `${(counts.notYet / counts.total) * 100}%` }} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-charcoal/80 font-semibold">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />{answerLabelIn(lang, 2)} {counts.can}{tr(' 题', '')}</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-300" />{answerLabelIn(lang, 1)} {counts.partly}{tr(' 题', '')}</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-300" />{answerLabelIn(lang, 0)} {counts.notYet}{tr(' 题', '')}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-sm font-extrabold text-brand-forest">
            {lang === 'en'
              ? <>Total across {answers.dimensions.length} areas: <span className="text-brand-moss text-base">{sum}</span> / {max}</>
              : <>{answers.dimensions.length} 个方面合计 <span className="text-brand-moss text-base">{sum}</span> / {max} 分</>}
          </p>
          <p className="text-xs text-brand-charcoal/80">{tr('这份报告没有存下每一题的作答，所以这里只有合计分数。', 'This report did not keep each answer, so only the total is shown.')}</p>
        </div>
      )}

      <div className="border-t border-brand-cream pt-3 space-y-3">
        <p className="text-xs font-extrabold text-brand-forest flex items-center gap-1.5">
          <Sprout size={14} className="text-brand-moss" />
          {tr('接下来可以多练的', 'What to practice next')}
        </p>
        {flagged.length === 0 ? (
          <p className="text-xs text-brand-charcoal/80 leading-relaxed">
            {tr('这次没有被标记的方面，每一题都做得到。下面的居家建议照常进行，三个月后再做一次筛查作为对照。',
              'No area was flagged this time. Keep up the everyday activities, and screen again in three months to compare.')}
          </p>
        ) : (
          <div className={wide ? 'grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2' : 'space-y-3'}>
          {flagged.map(d => {
            const notYet = itemsAnswered(d, 0);
            const partly = itemsAnswered(d, 1);
            const note = noteOf(d.dimensionId);
            return (
              <div key={d.dimensionId} className="rounded-xl border border-brand-stone/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-brand-forest">{dimensionNameIn(lang, d.dimensionId, d.dimensionName)}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full border font-bold ${STATUS_CLASS[d.status]}`}>
                    {statusWordingIn(lang, d.status).label}
                  </span>
                </div>
                {note && <p className="text-xs text-brand-charcoal leading-relaxed">{note}</p>}
                {/* 1022：每個方面只畫那一段說明，不畫逐題清單（規格「接下来可以多练的」）。 */}
                {!PRODUCT.features.ui1022 && (notYet.length > 0 || partly.length > 0) && (
                  <ul className="space-y-1">
                    {notYet.map(i => (
                      <li key={i.questionId} className="flex items-start gap-1.5 text-xs text-brand-charcoal">
                        <span className="shrink-0 mt-0.5 px-1.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{answerLabelIn(lang, 0)}</span>
                        <span>{questionText(i)}</span>
                      </li>
                    ))}
                    {partly.map(i => (
                      <li key={i.questionId} className="flex items-start gap-1.5 text-xs text-brand-charcoal/80">
                        <span className="shrink-0 mt-0.5 px-1.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold">{answerLabelIn(lang, 1)}</span>
                        <span>{questionText(i)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          </div>
        )}
      </div>
    </div>
  );
}

function shortDate(iso: string, lang: Lang = 'zh'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[2])}/${Number(m[3])}` : lang === 'en' ? 'This time' : '本次';
}

/**
 * 一個維度的小折線：橫軸是歷次報告（由舊到新），縱軸是關注分 0–8（越高越建議多了解）。
 *
 * 不用 viewBox 縮放：手機上一格只剩約 100px 寬，原本 150 寬的 viewBox 會把點上的數字縮到 5px。
 * 改成固定高度、橫向用百分比，字就是真的 12px（家長端最小字級，#74）。折線因此拆成一段一段的 `<line>`
 * —— `polyline` 的座標不收百分比。
 */
/** 小折線的橫向座標（SVG 長度單位，不是給家長看的字）。 */
const pct = (v: number) => `${v}%`;

function DimensionSpark({ name, points, id, lang = 'zh' }: { name: string; points: ScreeningPoint[]; id: string; lang?: Lang }) {
  const H = 64, padX = 10, padTop = 18, padBottom = 8;
  const n = points.length;
  const x = (i: number) => pct(n === 1 ? 50 : padX + (i * (100 - 2 * padX)) / (n - 1));
  // 關注分越高畫得越高（與雷達圖同一個方向：越凸出去越建議了解）。
  const y = (c: number) => padTop + (1 - c / 8) * (H - padTop - padBottom);
  const pts = points.map((p, i) => ({ i, v: p.dimensions[id] })).filter(p => p.v);
  const last = pts[pts.length - 1]?.v;
  return (
    <div className="rounded-xl border border-brand-stone/50 p-2.5">
      {/* 名字一行、分數一行：兩欄的格子在手機上只有約 100px，擠在同一行會把「生活自理与适应」截成「生活自…」。 */}
      <div className="text-xs font-bold text-brand-forest leading-snug">
        <div>{name}</div>
        {last && <div style={{ color: STATUS_HEX[last.status] }}>{lang === 'en' ? 'Concern score' : '关注分'} {last.concern}</div>}
      </div>
      <svg width={pct(100)} height={H} className="block mt-1 overflow-visible">
        <line x1={pct(padX)} y1={y(0)} x2={pct(100 - padX)} y2={y(0)} stroke="#e5e7eb" strokeWidth="1" />
        <line x1={pct(padX)} y1={y(8)} x2={pct(100 - padX)} y2={y(8)} stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3,3" />
        {pts.slice(1).map((p, k) => (
          <line
            key={`seg-${p.i}`}
            x1={x(pts[k].i)} y1={y(pts[k].v!.concern)} x2={x(p.i)} y2={y(p.v!.concern)}
            stroke="#9ca3af" strokeWidth="1.5"
          />
        ))}
        {pts.map(p => (
          <g key={p.i}>
            <circle cx={x(p.i)} cy={y(p.v!.concern)} r="3.5" fill={STATUS_HEX[p.v!.status] ?? STATUS_HEX.normal} stroke="white" strokeWidth="1.5" />
            <text x={x(p.i)} y={y(p.v!.concern) - 7} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#374151">{p.v!.concern}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ScreeningHistory({ history, current, lang = 'zh' }: {
  history: unknown;
  current: { id?: string | null; createdAt?: string | null; scores: DimensionScore[] };
  lang?: Lang;
}) {
  const tr = trFor(lang);
  const series = screeningSeries(history, current);
  const now = series[series.length - 1];
  const dims = t1AnswersOf(current.scores).dimensions;
  if (dims.length === 0) return null;
  // 1022（簡報第 21 頁，使用者 2026-10-27）：只做過一次就沒有東西可對照，整塊不畫。
  if (PRODUCT.features.ui1022 && series.length < 2) return null;
  const bands = new Set(series.map(p => p.bandName).filter(Boolean));

  return (
    <div className="bg-white rounded-2xl border border-brand-stone/70 p-5 shadow-sm space-y-3 text-left">
      <div className="border-b border-brand-cream pb-2.5">
        <h3 className="text-sm font-extrabold text-brand-forest flex items-center gap-1.5">
          <History size={15} className="text-brand-moss" />
          {tr('历次筛查对照', 'Past screenings compared')}
        </h3>
        <p className="text-xs text-brand-charcoal/80 mt-0.5">
          {tr('每个点是一次筛查里这一方面的「关注分」（0–8，分数越高，越建议进一步了解）；图上只有您自己做过的筛查。',
            "Each dot is this area's concern score in one screening (0–8; higher means it is worth a closer look). Only your own screenings are shown.")}
        </p>
      </div>

      {series.length > 1 && (
        <div className="flex flex-wrap gap-1.5 text-xs text-brand-charcoal/80 font-semibold">
          {series.map((p, i) => (
            <span key={p.id + i} className="px-2 py-0.5 rounded-full bg-brand-cream/60 border border-brand-stone/40">
              {lang === 'en' ? `#${i + 1}` : `第 ${i + 1} 次`} · {p === now ? tr('本次', 'This time') : shortDate(p.createdAt, lang)}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {dims.map(d => <DimensionSpark key={d.dimensionId} id={d.dimensionId} name={dimensionNameIn(lang, d.dimensionId, d.dimensionName)} points={series} lang={lang} />)}
      </div>

      {series.length === 1 ? (
        <p className="text-xs text-brand-charcoal/80 leading-relaxed font-semibold">
          {tr('这是第一次报告，图上只有这一次的点。三个月后再做一次，就能看到变化。', 'This is the first report, so there is only one dot. Screen again in three months to see the change.')}
        </p>
      ) : bands.size > 1 ? (
        <p className="text-xs text-brand-charcoal/80 leading-relaxed">
          {tr('这几次之间孩子换了年龄段，前后题目不同，请主要对照同一年龄段的几次。', 'Your child moved to a new age band between these screenings, so the questions differ. Compare mainly within the same band.')}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-brand-charcoal/80">
        {(['normal', 'borderline', 'delay'] as const).map(s => (
          <span key={s} className="flex items-center gap-1 whitespace-nowrap">
            <span className={`w-2.5 h-2.5 rounded-full ${STATUS_DOT[s]}`} /> {statusWordingIn(lang, s).label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * 報告最底下的「相关产品」（只在專案 A 的新版、有商城時；`ReportBody.tsx` 決定畫不畫）。挑法在
 * `src/t1report/relatedProducts.ts`：對得上被標記的方面才列，全綠整塊不出現。與評估內容分開：另一個底色、
 * 明說上面的練習不必買東西；沒有按鈕（報告本體不做動作，後台也看這一頁）。
 */
export function RelatedProducts({ scores, products }: {
  scores: DimensionScore[];
  /** 商城商品（`MALL_V2`）。沒給＝原來的示範清單。 */
  products?: ReadonlyArray<PublicProduct>;
}) {
  const picks = products ? pickRelatedProducts(scores, products.map(relatedFromMall)) : pickRelatedProducts(scores);
  if (picks.length === 0) return null;
  return (
    <section aria-label={RELATED_PRODUCTS_COPY.title} className="rounded-2xl border border-dashed border-brand-stone bg-brand-cream/30 p-4 space-y-3 text-left">
      <div>
        <h3 className="text-xs font-extrabold text-brand-charcoal/80 flex items-center gap-1.5">
          <ShoppingBag size={14} className="text-brand-clay" />
          {RELATED_PRODUCTS_COPY.title}
        </h3>
        <p className="text-xs text-brand-charcoal/80 mt-1 leading-relaxed">{RELATED_PRODUCTS_COPY.intro}</p>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {picks.map(({ product, matched }) => (
          <li key={product.id} className="flex gap-3 rounded-xl bg-white border border-brand-stone/60 p-3">
            <img src={product.image} alt={product.name} referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-lg object-cover border border-brand-stone/40 shrink-0" />
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-bold text-brand-forest">{product.name}</p>
              {product.desc && <p className="text-xs text-brand-charcoal/80 leading-relaxed">{product.desc}</p>}
              <p className="text-xs text-brand-charcoal/80">{RELATED_PRODUCTS_COPY.matched(matched)} · {product.price === null ? RELATED_PRODUCTS_COPY.noPrice : `¥${product.price}`}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-brand-charcoal/80">{products ? RELATED_PRODUCTS_COPY.whereMall : RELATED_PRODUCTS_COPY.where}</p>
    </section>
  );
}
