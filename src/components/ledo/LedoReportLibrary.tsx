import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import type { AssessmentRecord } from '../../types';
import { STATUS_WORDING } from '../../utils/statusWording';
import { Avatar, Greeting, LEDO_ART, ListRow, SectionHead } from './ui';
import { PRODUCT } from '../../productConfig';
import { WORDING_1022 } from '../../wording1022';
import { useDesktopLayout } from '../../desktop/useDesktopLayout';
import { trFor, useLang } from '../../i18n/lang';
import { statusWordingIn } from '../../i18n/common';
import { replaceableArt, useHomeMedia } from '../../home/homeMediaClient';
import { authFetch } from '../../utils/api';

/** `GET /api/t2/findings` 的一列。 */
export interface DeepReportRow {
  id: number;
  createdAt: string;
  /** 治療師代填的那一種 */
  byTherapist: boolean;
  refer: number;
  watch: number;
}

/** 每份清單先列幾份，其餘按「看全部」才展開（兩份清單上下排，第一份太長會把第二份推到看不見）。 */
const ROWS_SHOWN = 5;

/** 深度評估的歷次報告。`rows` 是 null＝還在讀；沒解鎖深度評估（403）當成一份都沒有。 */
function useDeepReports(enabled: boolean): { rows: DeepReportRow[] | null; failed: boolean } {
  const [state, setState] = useState<{ rows: DeepReportRow[] | null; failed: boolean }>({ rows: null, failed: false });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    authFetch('/api/t2/findings')
      .then(async resp => {
        if (resp.status === 403) return [];
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const body = (await resp.json()) as { reports?: DeepReportRow[] };
        if (!Array.isArray(body.reports)) throw new Error('bad reports body');
        return body.reports;
      })
      .then(rows => { if (alive) setState({ rows, failed: false }); })
      .catch(err => {
        console.warn('Failed to load deep assessment reports:', err);
        if (alive) setState({ rows: [], failed: true });
      });
    return () => { alive = false; };
  }, [enabled]);
  return state;
}

/** 一份歷次清單：標題、份數、前幾份、看全部。 */
function ReportList<T>({ id, title, count, items, empty, moreLabel, renderRow }: {
  id: string;
  title: string;
  count?: string;
  items: readonly T[];
  empty: string;
  moreLabel: string;
  renderRow: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  return (
    <div id={id} className="space-y-3">
      <SectionHead title={title} action={items.length > 0 ? count : undefined} />
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-ledo-line py-6 text-center text-xs text-ledo-ink-2">{empty}</p>
      ) : (
        <div className="space-y-2.5">{(all ? items : items.slice(0, ROWS_SHOWN)).map(renderRow)}</div>
      )}
      {!all && items.length > ROWS_SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="w-full rounded-full border border-ledo-line py-2.5 text-xs font-bold text-ledo-ink cursor-pointer">{moreLabel}</button>
      )}
    </div>
  );
}

/**
 * Ledo 版報告庫（設計稿第 5 頁）：「查看最新评估报告」插畫大卡（打開即時報告），下面一行一份歸檔報告。
 * 舊版的資料庫說明文字拿掉。歷次報告分兩份清單（客戶 12/24）：儿少综合发展评估、深度评估，各自點開看那一次；
 * 篩查系統沒有深度評估（不給 `onOpenDeepReport`），照舊一份「历次报告」。
 */
export default function LedoReportLibrary({ childName, t1Count, history: stored, onOpenLive, onOpenRecord, onOpenDeepReport }: {
  childName: string;
  /** 目前做了幾個方面的 T1（0＝還沒做，大卡不出） */
  t1Count: number;
  /** 歸檔的 T1 報告（存的順序是舊的在前；這裡排成新的在前） */
  history: AssessmentRecord[];
  onOpenLive: () => void;
  onOpenRecord: (record: AssessmentRecord) => void;
  /** 有深度評估的產品才給：打開某一次的深度評估報告 */
  onOpenDeepReport?: (id: number) => void;
}) {
  const md = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
  };
  // 新的在前；時間讀不出來的排最後（雲端同步回來的舊紀錄可能沒有這一欄）。
  const timeOf = (r: AssessmentRecord) => Date.parse(r.createdAt) || 0;
  const history = [...stored].sort((a, b) => timeOf(b) - timeOf(a));
  const desk = useDesktopLayout();
  const lang = useLang();
  const tr = trFor(lang);
  // 「查看最新评估报告」大卡的圖可以在後台換（客戶 2026-12-21，槽位 card_report）；沒設用內建的插畫。
  const media = useHomeMedia();
  const deep = useDeepReports(Boolean(onOpenDeepReport));
  const reportArt = replaceableArt(media, m => m.cards.report, LEDO_ART.report);

  const liveCard = t1Count > 0 && (
        <button
          type="button"
          id="ledo-open-live-report"
          onClick={onOpenLive}
          className={desk ? 'relative block aspect-[4/3] w-full overflow-hidden rounded-[32px] bg-ledo-ok text-left cursor-pointer transition hover:brightness-[0.98]' : 'relative block aspect-[4/3] w-full overflow-hidden rounded-[28px] bg-ledo-ok text-left cursor-pointer active:scale-[0.99] transition'}
        >
          {reportArt && <img src={reportArt} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          {/* 客戶 12/24：拿掉「这次的报告 · 日期 · 9/9」與播放鈕，改成一顆大一點的白底按鈕（整張卡都能按，這裡只是樣子） */}
          <span className={`absolute inline-flex items-center gap-2 rounded-full bg-white font-black text-ledo-ink shadow-[0_10px_24px_-12px_rgba(36,51,44,0.6)] ${desk ? 'bottom-5 right-5 px-7 py-4 text-lg' : 'bottom-3 right-3 px-5 py-3 text-base'}`}>
            {tr('查看最新评估报告', 'View latest report')} <ArrowRight size={desk ? 20 : 18} strokeWidth={2.4} />
          </span>
        </button>
  );

  const levels = (delay: number, mild: number): string => {
    const parts = [
      delay > 0 ? tr(`${delay} 项${STATUS_WORDING.delay.label}`, `${delay} × ${statusWordingIn(lang, 'delay').label.toLowerCase()}`) : '',
      mild > 0 ? tr(`${mild} 项${STATUS_WORDING.borderline.label}`, `${mild} × ${statusWordingIn(lang, 'borderline').label.toLowerCase()}`) : '',
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : statusWordingIn(lang, 'normal').label;
  };
  const toneOf = (delay: number, mild: number) => (delay > 0 ? 'more' : mild > 0 ? 'mild' : 'ok');
  const reportsCount = (n: number) => tr(`${n} 份`, `${n}`);
  const showAll = (n: number) => tr(`看全部 ${n} 份`, `Show all ${n}`);

  const historyList = (
    <ReportList
      id="ledo-t1-history"
      title={onOpenDeepReport ? tr(WORDING_1022.t1Name, 'Child development screening') : tr('历次报告', 'Past reports')}
      count={reportsCount(history.length)}
      items={history}
      empty={tr('还没有以前的报告', 'No earlier reports yet')}
      moreLabel={showAll(history.length)}
      renderRow={rec => {
        const delay = rec.scores.filter(s => s.status === 'delay').length;
        const mild = rec.scores.filter(s => s.status === 'borderline').length;
        return (
          <ListRow
            key={rec.id}
            avatar={<Avatar tone={toneOf(delay, mild)} text={md(rec.createdAt)} />}
            title={tr(PRODUCT.features.ui1022 ? WORDING_1022.report.listItemTitle : '儿少综合发展评估报告', 'Child development screening report')}
            sub={levels(delay, mild)}
            onClick={() => onOpenRecord(rec)}
          />
        );
      }}
    />
  );

  const deepList = onOpenDeepReport && deep.rows !== null && (
    <ReportList
      id="ledo-deep-history"
      title={tr(WORDING_1022.t2Name, 'In-depth assessment')}
      count={reportsCount(deep.rows.length)}
      items={deep.rows}
      empty={deep.failed ? tr('暂时读不到，请稍后再打开', 'Unavailable right now, please try again later') : tr('还没有深度评估报告', 'No in-depth reports yet')}
      moreLabel={showAll(deep.rows.length)}
      renderRow={r => (
        <ListRow
          key={r.id}
          id={`ledo-deep-report-${r.id}`}
          avatar={<Avatar tone={toneOf(r.refer, r.watch)} text={md(r.createdAt)} />}
          title={tr('深度评估报告', 'In-depth assessment report')}
          sub={`${r.byTherapist ? `${tr('由治疗师填写', 'Completed by a therapist')} · ` : ''}${levels(r.refer, r.watch)}`}
          onClick={() => onOpenDeepReport(r.id)}
        />
      )}
    />
  );

  if (desk) {
    // 電腦版：左邊「查看最新评估报告」大卡，右邊歷次報告清單。
    return (
      <div id="ledo-report-library" className="mx-auto w-full max-w-6xl space-y-5 text-left animate-fade-in">
        <div className="px-1"><Greeting small={tr(`${childName}的报告`, `${childName}'s reports`)} title={tr('评估报告', 'Reports')} /></div>
        <div className="grid grid-cols-12 items-start gap-5">
          {liveCard && <div className="col-span-7 min-w-0">{liveCard}</div>}
          <div className={`${liveCard ? 'col-span-5' : 'col-span-12'} min-w-0 space-y-5`}>
            <section className="rounded-[32px] bg-white p-6 shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)]">{historyList}</section>
            {deepList && <section className="rounded-[32px] bg-white p-6 shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)]">{deepList}</section>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="ledo-report-library" className="mx-auto w-full max-w-xl space-y-4 rounded-[32px] bg-white p-4 text-left shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] sm:p-6 animate-fade-in">
      <Greeting small={tr(`${childName}的报告`, `${childName}'s reports`)} title={tr('评估报告', 'Reports')} />

      {liveCard}

      {historyList}

      {deepList && <div className="border-t border-ledo-line pt-4">{deepList}</div>}
    </div>
  );
}
