import { useEffect, useState, type ReactNode } from 'react';
import { PRODUCT } from '../productConfig';
import { WORDING_1022 } from '../wording1022';
import { reportLangOf } from '../t1report/shape';
import { trFor } from '../i18n/lang';
import { formatAgeIn, genderIn } from '../i18n/common';
import ReportBody from './ReportBody';
import { BeianFooter } from './BeianFooter';
import { formatAge } from '../utils/dateUtils';
import type { RenderableReport } from '../utils/reportHistory';
import { useReportLayout } from '../utils/reportLayout';
import { reportProducts, useMall } from '../mall/useMall';

/**
 * 掃碼報告頁（客戶 10/17 第 1 項，規格 docs/specs/client-changes-2026-10-17.md §2.2）。
 *
 * 家長在 iPad 上看完報告、掃二維碼，同一份報告在自己手機上打開。開關 `REPORT_SCAN_SPA` 開著時伺服器把
 * `/r/:token` 交給 SPA，`main.tsx` 看路徑進這一頁（不進 App：App 會要人登入、畫導覽列）。
 *
 * 畫的是與 App、後台**同一個** `ReportBody`（ADR-0007）。**只讀**：插槽一個都不放（T2 入口、二維碼卡、預約），
 * 這一頁自己沒有按鈕與連結。資料是 `GET /api/r/:token` 回的那一筆快照（伺服器收乾淨過），不帶手機號、
 * 帳號、其他報告 —— 所以歷次對照畫不出真的樣子，那一塊不畫（`historyUnavailable`）。
 *
 * 拿不到時的字照舊（伺服器拼的那一頁的原句），家長看到的不變。
 */

interface ScanData {
  child: { name: string | null; ageMonth: number | null; gender: 'boy' | 'girl' | null };
  record: RenderableReport;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; data: ScanData }
  | { kind: 'failed'; message: string };

const NOT_FOUND = '这个报告连结无效，或对应的报告已经不在了。';
const UNAVAILABLE = '报告暂时读取不了，请稍后再扫一次。';

export default function ScanReportPage({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const { noWeeklyPlan } = useReportLayout();
  const mall = useMall();

  useEffect(() => {
    let alive = true;
    fetch(`/api/r/${encodeURIComponent(token)}`)
      .then(async resp => {
        if (resp.status === 404) return { kind: 'failed', message: NOT_FOUND } as const;
        if (!resp.ok) return { kind: 'failed', message: UNAVAILABLE } as const;
        const data = (await resp.json()) as ScanData;
        if (!data?.record?.aiReport) return { kind: 'failed', message: NOT_FOUND } as const;
        return { kind: 'ok', data } as const;
      })
      .catch(() => ({ kind: 'failed', message: UNAVAILABLE }) as const)
      .then(next => {
        if (alive) setState(next);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (state.kind !== 'ok') return;
    const name = state.data.child.name;
    const en = reportLangOf(state.data.record.aiReport) === 'en';
    document.title = en ? (name ? `${name}'s development report` : 'Development report') : name ? `${name} 的发展报告` : '发展报告';
    document.documentElement.lang = en ? 'en' : 'zh-CN';
  }, [state]);

  if (state.kind === 'loading') {
    return <Centered><p className="text-sm text-brand-charcoal/80">正在载入报告…</p></Centered>;
  }

  if (state.kind === 'failed') {
    return (
      <Centered>
        <div className="bg-white rounded-2xl px-6 py-7 max-w-sm text-center leading-relaxed">
          <p className="text-[15px] text-brand-charcoal">{state.message}</p>
          <p className="mt-2.5 text-[13px] text-brand-charcoal/80">请回到评估现场的画面，重新扫一次二维码。</p>
        </div>
      </Centered>
    );
  }

  const { child, record } = state.data;
  // 雙語：這一頁沒有切換鈕，字跟著這份報告的語言（快照上的 `lang`）。
  const rl = reportLangOf(record.aiReport);
  const tr = trFor(rl);
  const childLine = [
    child.name ?? record.childName,
    child.gender === 'boy' || child.gender === 'girl' ? genderIn(rl, child.gender) : null,
    child.ageMonth === null ? null : formatAgeIn(rl, child.ageMonth),
  ].filter(Boolean).join(' · ');

  return (
    <div className={PRODUCT.features.ledo ? 'min-h-screen bg-ledo-stage' : 'min-h-screen bg-brand-cream/20'}>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 space-y-4">
        {PRODUCT.features.ledo ? (
          // Ledo 版（設計稿第 17 頁）：孩子資料一張色塊，下面就是報告（最上面是摘要）
          <div className="flex items-center gap-3 rounded-3xl bg-ledo-ok p-3.5 text-ledo-ok-ink">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-sm font-black">{(child.name ?? record.childName).slice(0, 1)}</span>
            <span className="min-w-0">
              <b className="block text-sm font-bold text-ledo-ink">{childLine}</b>
              <small className="text-xs">{tr('综合发展评估报告', 'Development screening report')}</small>
            </span>
          </div>
        ) : (
          <p className="text-xs font-semibold text-brand-forest">{PRODUCT.features.ui1022 ? WORDING_1022.report.profileChip : '受测儿档案'}：{childLine}</p>
        )}
        <ReportBody
          ledoSummary={PRODUCT.features.ledo}
          childName={record.childName}
          scores={record.scores}
          aiReport={record.aiReport}
          isAiGenerated={record.isAiGenerated}
          reportId={record.id || null}
          reportCreatedAt={record.createdAt || null}
          historyUnavailable
          noWeeklyPlan={noWeeklyPlan}
          mallProducts={reportProducts(mall)}
        />
        <p className="text-xs text-brand-charcoal/80 text-center print:hidden">
          {tr('这一页是您扫码带走的报告，网址可以收藏起来，之后随时打开。', 'This is the report you scanned. Bookmark this page to open it again any time.')}
        </p>
      </div>
      <BeianFooter />
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-brand-cream/40">
      <div className="flex-1 flex items-center justify-center p-6">{children}</div>
      <BeianFooter />
    </div>
  );
}
