/** 新版後台的「总览」：打開就看到今天要處理的事，每一件列幾位、點名字直接打開，其餘按「看全部」。算法在 `../overview.ts`。 */
import { useCallback } from 'react';
import { ChevronRight } from 'lucide-react';
import { adminApi } from '../adminApi';
import { formatDateTime, type AdminErrorView } from '../adminView';
import { OVERVIEW_PEOPLE_MAX, OVERVIEW_RECENT_DAYS, OVERVIEW_TODO_TITLE, type OverviewPerson, type OverviewTodoKey } from '../overview';
import { EmptyState, ErrorNote, Spinner, useAsyncData } from '../ui';
import { dayLabel } from './parentList';
import { SHOW_TAB } from './show';

export interface OverviewPageProps {
  onError: (view: AdminErrorView) => void;
  onOpenParent: (tab: 'parents' | 'training', id: number) => void;
  onShowAll: (key: OverviewTodoKey) => void;
  onOpenList: () => void;
  /** 「全部单位」時每一位寫出他的單位；看單一單位時不給。 */
  unitName?: (companyId: number | null) => string;
}

export default function OverviewPage({ onError, onOpenParent, onShowAll, onOpenList, unitName }: OverviewPageProps) {
  const load = useCallback(() => adminApi.overview(), []);
  const { data, loading, failure, reload } = useAsyncData(load, [], onError);
  const title = <h1 className="text-[22px] font-bold leading-tight text-brand-forest">总览</h1>;
  if (!data) return <>{title}{loading ? <Spinner /> : <div className="mt-4"><ErrorNote message={failure ?? '读取总览失败。'} onRetry={reload} /></div>}</>;

  const { parents, todos, recent, trainingFailed } = data.overview;
  const now = formatDateTime(new Date().toISOString());
  const person = (p: OverviewPerson, tab: 'parents' | 'training', note?: string) => (
    <li key={p.id}>
      <button type="button" onClick={() => onOpenParent(tab, p.id)} className="flex min-h-12 w-full items-center gap-3 px-5 py-2 text-left outline-none hover:bg-brand-cream focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-forest">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-xs font-bold text-brand-forest">{p.childName ?? '未填姓名'}</span>
          <span className="block text-[13px] text-brand-charcoal/80">{[p.line, unitName?.(p.companyId)].filter(Boolean).join(' · ')}</span>
        </span>
        {note && <span className="shrink-0 text-[13px] text-brand-charcoal/80">{note}</span>}
        <ChevronRight size={16} aria-hidden className="shrink-0 text-brand-charcoal/80" />
      </button>
    </li>
  );

  return (
    <>
      {title}
      <p className="mb-5 mt-1 text-xs text-brand-charcoal/80">
        {parents.capped ? `最近的 ${parents.total} 位家长里` : `共 ${parents.total} 位家长`}，最近 {OVERVIEW_RECENT_DAYS} 天新筛查 {parents.recentScreened} 位。
      </p>
      {trainingFailed && <div className="mb-4"><ErrorNote message="训练资料这次读不到，下面没有列训练的部分。" onRetry={reload} /></div>}

      {parents.total === 0 ? (
        <section className="rounded-xl border border-brand-stone bg-white pb-6"><EmptyState title="这里还没有家长" hint="有家长注册后，要处理的事会列在这里。" /></section>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {todos.length === 0 && !trainingFailed && (
            <section className="rounded-xl border border-brand-stone bg-white pb-6"><EmptyState title="今天没有要处理的事" /></section>
          )}
          {todos.map(t => (
            <section key={t.key} aria-label={OVERVIEW_TODO_TITLE[t.key]} className="overflow-hidden rounded-xl border border-brand-stone bg-white">
              <h2 className="flex items-baseline gap-2.5 px-5 pb-2 pt-4 text-brand-forest">
                <b className="text-[22px] leading-none tabular-nums">{t.count}</b>
                <span className="text-xs font-bold">{OVERVIEW_TODO_TITLE[t.key]}</span>
              </h2>
              <ul className="divide-y divide-brand-stone border-t border-brand-stone">{t.people.map(p => person(p, SHOW_TAB[t.key]))}</ul>
              {t.count > OVERVIEW_PEOPLE_MAX && <More onClick={() => onShowAll(t.key)}>看全部 {t.count} 位</More>}
            </section>
          ))}
          {recent.length > 0 && (
            <section aria-label="最近新筛查" className="overflow-hidden rounded-xl border border-brand-stone bg-white">
              <h2 className="px-5 pb-2 pt-4 text-xs font-bold leading-[22px] text-brand-forest">最近新筛查</h2>
              <ul className="divide-y divide-brand-stone border-t border-brand-stone">{recent.map(p => person(p, 'parents', dayLabel(formatDateTime(p.screenedAt), now)))}</ul>
              <More onClick={onOpenList}>看家长列表</More>
            </section>
          )}
        </div>
      )}
    </>
  );
}

const More = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} className="min-h-11 w-full border-t border-brand-stone px-5 text-left text-xs font-bold text-brand-forest outline-none hover:bg-brand-cream focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-forest">
    {children}
  </button>
);
