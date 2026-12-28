import { useEffect, useState, type ReactNode } from 'react';
import { STATUS_WORDING } from '../../utils/statusWording';
import { authFetch } from '../../utils/api';
import { trFor, useLang, type Lang } from '../../i18n/lang';
import { statusWordingIn } from '../../i18n/common';
import { Avatar, ListRow, SectionHead } from './ui';

/** 歷次報告的清單與一行：評估報告頁（`LedoReportLibrary`）與深度評估問卷清單頁（`T2AssessmentV3`）共用。 */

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
export function useDeepReports(enabled: boolean): { rows: DeepReportRow[] | null; failed: boolean } {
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
export function ReportList<T>({ id, title, count, items, empty, moreLabel, renderRow }: {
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

/** 「2 项需要较多支持 · 1 项需要少量支持」；都沒有寫「发展稳定」。 */
export function levelsText(lang: Lang, delay: number, mild: number): string {
  const tr = trFor(lang);
  const parts = [
    delay > 0 ? tr(`${delay} 项${STATUS_WORDING.delay.label}`, `${delay} × ${statusWordingIn(lang, 'delay').label.toLowerCase()}`) : '',
    mild > 0 ? tr(`${mild} 项${STATUS_WORDING.borderline.label}`, `${mild} × ${statusWordingIn(lang, 'borderline').label.toLowerCase()}`) : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : statusWordingIn(lang, 'normal').label;
}

export const toneOf = (delay: number, mild: number) => (delay > 0 ? 'more' : mild > 0 ? 'mild' : 'ok');

/** 歷次深度評估報告的一行：點了打開那一次。 */
export function DeepReportItem({ row, onOpen }: { row: DeepReportRow; onOpen: (id: number) => void }) {
  const lang = useLang();
  const tr = trFor(lang);
  const d = new Date(row.createdAt);
  const day = Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
  return (
    <ListRow
      id={`ledo-deep-report-${row.id}`}
      avatar={<Avatar tone={toneOf(row.refer, row.watch)} text={day} />}
      title={tr('深度评估报告', 'In-depth assessment report')}
      sub={`${row.byTherapist ? `${tr('由治疗师填写', 'Completed by a therapist')} · ` : ''}${levelsText(lang, row.refer, row.watch)}`}
      onClick={() => onOpen(row.id)}
    />
  );
}
