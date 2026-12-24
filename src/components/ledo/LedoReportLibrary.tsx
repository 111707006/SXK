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

/**
 * Ledo 版報告庫（設計稿第 5 頁）：「查看最新评估报告」插畫大卡（打開即時報告），下面一行一份歸檔報告。
 * 舊版的資料庫說明文字拿掉。設計稿的分類膠囊（筛查／深度评估／历次对照）先不做：這一頁只有篩查報告，
 * 深度評估的報告在 T2 那一頁 —— 放一排只有一顆能按的膠囊沒有意義。
 */
export default function LedoReportLibrary({ childName, t1Count, history: stored, onOpenLive, onOpenRecord }: {
  childName: string;
  /** 目前做了幾個方面的 T1（0＝還沒做，大卡不出） */
  t1Count: number;
  /** 歸檔的 T1 報告（存的順序是舊的在前；這裡排成新的在前） */
  history: AssessmentRecord[];
  onOpenLive: () => void;
  onOpenRecord: (record: AssessmentRecord) => void;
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

  const historyList = (
    <>
      <SectionHead title={tr('历次报告', 'Past reports')} action={history.length > 0 ? tr(`${history.length} 份`, `${history.length}`) : undefined} />
      {history.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-ledo-line py-6 text-center text-xs text-ledo-ink-2">{tr('还没有以前的报告', 'No earlier reports yet')}</p>
      ) : (
        <div className="space-y-2.5">
          {history.map(rec => {
            const delay = rec.scores.filter(s => s.status === 'delay').length;
            const mild = rec.scores.filter(s => s.status === 'borderline').length;
            const parts = [
              delay > 0 ? tr(`${delay} 项${STATUS_WORDING.delay.label}`, `${delay} × ${statusWordingIn(lang, 'delay').label.toLowerCase()}`) : '',
              mild > 0 ? tr(`${mild} 项${STATUS_WORDING.borderline.label}`, `${mild} × ${statusWordingIn(lang, 'borderline').label.toLowerCase()}`) : '',
            ].filter(Boolean);
            return (
              <ListRow
                key={rec.id}
                avatar={<Avatar tone={delay > 0 ? 'more' : mild > 0 ? 'mild' : 'ok'} text={md(rec.createdAt)} />}
                title={tr(PRODUCT.features.ui1022 ? WORDING_1022.report.listItemTitle : '儿少综合发展评估报告', 'Child development screening report')}
                sub={parts.length > 0 ? parts.join(' · ') : statusWordingIn(lang, 'normal').label}
                onClick={() => onOpenRecord(rec)}
              />
            );
          })}
        </div>
      )}
    </>
  );

  if (desk) {
    // 電腦版：左邊「查看最新评估报告」大卡，右邊歷次報告清單。
    return (
      <div id="ledo-report-library" className="mx-auto w-full max-w-6xl space-y-5 text-left animate-fade-in">
        <div className="px-1"><Greeting small={tr(`${childName}的报告`, `${childName}'s reports`)} title={tr('评估报告', 'Reports')} /></div>
        <div className="grid grid-cols-12 items-start gap-5">
          {liveCard && <div className="col-span-7 min-w-0">{liveCard}</div>}
          <section className={`${liveCard ? 'col-span-5' : 'col-span-12'} min-w-0 space-y-3 rounded-[32px] bg-white p-6 shadow-[0_14px_34px_-26px_rgba(36,51,44,0.5)]`}>
            {historyList}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div id="ledo-report-library" className="mx-auto w-full max-w-xl space-y-4 rounded-[32px] bg-white p-4 text-left shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] sm:p-6 animate-fade-in">
      <Greeting small={tr(`${childName}的报告`, `${childName}'s reports`)} title={tr('评估报告', 'Reports')} />

      {liveCard}

      {historyList}
    </div>
  );
}
