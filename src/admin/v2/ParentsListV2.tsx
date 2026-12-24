/**
 * 新版後台的家長列表（`VITE_ADMIN_V2`）：最多 7 欄，手機變卡片；搜尋與篩選在上面，篩了什麼看得出來、一次清掉。
 * 資料、範圍、邀請簡訊與匯總都沿用舊頁那一套，這裡只換畫面。點一位到詳情頁（`ParentPage`），這個列表留著不卸掉，回來還在原處。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { adminApi, type AdminInviteConfig, type AdminParentListItem } from '../adminApi';
import { byScreeningTotalAsc, formatDateTime, genderLabel, type AdminErrorView } from '../adminView';
import { INVITE_STATUS_LABEL, inviteStatus } from '../../handoff/invite';
import { formatAge } from '../../utils/dateUtils';
import { InviteBar } from '../panels/ParentsPanel';
import ParentSummaryView from '../panels/ParentSummaryView';
import { TrainingCell } from '../panels/TrainingBits';
import { Button, EmptyState, ErrorNote, Select, Spinner, StatusBadge, TextInput, useAsyncData } from '../ui';
import type { OverviewTodoKey } from '../overview';
import { RESULT_FILTERS, dayLabel, filterParents, flagCounts, flaggedNames, type ResultFilter } from './parentList';
import { parentRouteHref } from './parentRoute';

type Sort = 'newest' | 'oldest' | 'score_low';
type Booked = 'all' | 'booked' | 'not_booked';

export interface ParentsListProps {
  onError: (view: AdminErrorView) => void;
  onOpenParent: (id: number) => void;
  /** 詳情那一頁改過東西（刪除、改派）就加一，回來重讀。 */
  refreshKey: number;
  /** 專案 B 的全域管理員：邀請簡訊（ADR-0009）。 */
  canInvite: boolean;
  /** 接收端（A）：從篩查系統轉進來的寫出來。 */
  showSource: boolean;
  /** 推薦人：只看，沒有匯總與導出。 */
  readOnly: boolean;
  serviceRelations: boolean;
  showTraining: boolean;
  /** 「全部单位」（ADR-0025）：每一位寫出單位；匯總、導出、邀請要先選一個單位。看單一單位時不給。 */
  unitName?: (companyId: number | null) => string;
  /** 這個系統叫「单位」還是「公司」。 */
  unitNoun: string;
  /** 从总览点「看全部」来的：一進來就篩好。 */
  show?: OverviewTodoKey | null;
}

export default function ParentsListV2({ onError, onOpenParent, refreshKey, canInvite, showSource, readOnly, serviceRelations, showTraining, unitName, unitNoun, show }: ParentsListProps) {
  const [sort, setSort] = useState<Sort>('newest');
  const [booked, setBooked] = useState<Booked>(show === 'contact' ? 'not_booked' : 'all');
  const [assigned, setAssigned] = useState<'all' | 'unassigned'>(show === 'unassigned' ? 'unassigned' : 'all');
  const [result, setResult] = useState<ResultFilter>(show === 'contact' ? 'delay' : 'all');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'summary'>('list');

  const serverSort = sort === 'oldest' ? 'oldest' : 'newest';
  const load = useCallback(() => adminApi.parents(serverSort, booked, assigned), [serverSort, booked, assigned, refreshKey]);
  const { data, loading, failure, reload } = useAsyncData(load, [serverSort, booked, assigned, refreshKey], onError);
  const all = data?.parents ?? [];
  const parents = useMemo(() => {
    const shown = filterParents(all, { q, result });
    return sort === 'score_low' ? shown.sort(byScreeningTotalAsc) : shown;
  }, [data, q, result, sort]);

  const filtered = q.trim() !== '' || result !== 'all' || booked !== 'all' || assigned !== 'all';
  const clear = () => { setQ(''); setResult('all'); setBooked('all'); setAssigned('all'); };

  const [inviteConfig, setInviteConfig] = useState<AdminInviteConfig | null>(null);
  useEffect(() => {
    if (!canInvite) return;
    let cancelled = false;
    // 問不到就當作沒開：少一欄，不是一個錯誤。
    adminApi.inviteConfig().then(config => { if (!cancelled) setInviteConfig(config); }).catch(() => {});
    return () => { cancelled = true; };
  }, [canInvite]);
  const inviting = inviteConfig?.enabled === true;

  const statuses = useMemo(() => {
    const now = new Date();
    return new Map(all.map(p => [p.id, inviteStatus({ phone: p.phone, hasScreening: p.screeningTotal !== null, lastInvitedAt: p.lastInvitedAt, handoffUsedAt: p.handoffUsedAt }, now)]));
  }, [data]);
  // 只算畫面上看得到的：篩掉的人不會被「全选」一起寄出去。
  const eligible = parents.filter(p => statuses.get(p.id) === 'eligible').map(p => p.id);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const chosen = eligible.filter(id => selected.has(id));
  const toggle = (id: number) => setSelected(prev => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const showReferrer = serviceRelations && !readOnly;
  const now = formatDateTime(new Date().toISOString());

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-bold leading-tight text-brand-forest">{readOnly ? '我的家长' : view === 'summary' ? '家长汇总' : '家长'}</h1>
        {!readOnly && !unitName && (
          <Button variant="ghost" className="ml-auto min-h-10" onClick={() => setView(view === 'list' ? 'summary' : 'list')}>
            {view === 'list' ? '九个方面汇总与导出' : '回到家长列表'}
          </Button>
        )}
      </div>

      {unitName && <p className="-mt-2 mb-4 text-[13px] text-brand-charcoal/80">打开一位才看得到手机号，每次打开会留纪录。汇总与导出要先选一个{unitNoun}。</p>}

      <div className="mb-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap">
        {view === 'list' && (
          <label className="relative col-span-2 min-w-0 md:w-72">
            <span className="sr-only">搜索</span>
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-charcoal/80" />
            <TextInput type="search" value={q} maxLength={40} onChange={e => setQ(e.target.value)} placeholder={showReferrer ? (unitName ? '孩子姓名、手机后 4 位、单位' : '孩子姓名、手机号、推荐人') : unitName ? '孩子姓名、手机后 4 位' : '孩子姓名、手机号'} className="min-h-10 bg-white pl-9" />
          </label>
        )}
        {view === 'list' && (
          <Select value={result} onChange={e => setResult(e.target.value as ResultFilter)} aria-label="筛查结果" className={FILTER}>
            {RESULT_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </Select>
        )}
        <Select value={booked} onChange={e => setBooked(e.target.value as Booked)} aria-label="预约" className={FILTER}>
          <option value="all">全部预约状态</option>
          <option value="booked">已预约专家</option>
          <option value="not_booked">还没预约</option>
        </Select>
        {showReferrer && view === 'list' && (
          <Select value={assigned} onChange={e => setAssigned(e.target.value as 'all' | 'unassigned')} aria-label="推荐人" className={FILTER}>
            <option value="all">全部推荐人</option>
            <option value="unassigned">还没标注推荐人</option>
          </Select>
        )}
        <Select value={sort} onChange={e => setSort(e.target.value as Sort)} aria-label="排序" className={FILTER}>
          <option value="newest">最近筛查在前</option>
          <option value="oldest">最早筛查在前</option>
          <option value="score_low">总分低的在前</option>
        </Select>
        {filtered && view === 'list' && <Button variant="ghost" className="min-h-10" onClick={clear}>清除筛选</Button>}
      </div>

      {view === 'summary' ? (
        <section className="rounded-xl border border-brand-stone bg-white p-4 sm:p-5"><ParentSummaryView options={{ sort, booked }} onError={onError} /></section>
      ) : (
        <>
          {/* 不跟著列表的載入狀態開關：送完會重讀列表，送出的結果不能跟著不見。 */}
          {inviting && <InviteBar config={inviteConfig!} selectedIds={chosen} eligibleCount={eligible.length} onDone={() => { setSelected(new Set()); reload(); }} />}
          {loading ? (
            <Spinner />
          ) : failure ? (
            <ErrorNote message={failure} onRetry={reload} />
          ) : parents.length === 0 ? (
            <section className="rounded-xl border border-brand-stone bg-white pb-8 text-center">
              {filtered ? (
                <>
                  <EmptyState title="没有符合条件的家长" />
                  <Button variant="ghost" onClick={clear}>清除筛选</Button>
                </>
              ) : (
                <EmptyState
                  title={readOnly ? '你名下还没有家长' : '这里还没有家长'}
                  hint={readOnly || serviceRelations ? '家长用了你们的连结或兑换码、由你们代填，或被改派过来，就会出现在这里。' : '家长从这家公司的连结进站并注册，就会出现在这里。'}
                />
              )}
            </section>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border border-brand-stone bg-white md:overflow-x-auto">
                <table className="w-full text-left text-xs max-md:block">
                  <thead className="max-md:hidden">
                    <tr className="border-b border-brand-stone text-[13px] text-brand-charcoal/80">
                      {inviting && (
                        <th className="w-11 py-2.5 pl-4">
                          <input type="checkbox" aria-label="选取全部可邀请的家长" className="size-4.5 accent-brand-forest" disabled={eligible.length === 0} checked={eligible.length > 0 && chosen.length === eligible.length} onChange={() => setSelected(chosen.length === eligible.length ? new Set() : new Set(eligible))} />
                        </th>
                      )}
                      <Th>孩子</Th>
                      <Th>筛查结果</Th>
                      {showTraining && <Th>居家训练</Th>}
                      {serviceRelations ? <Th>{readOnly ? '筛查渠道' : unitName ? '单位与推荐人' : '推荐人'}</Th> : unitName && <Th>{unitNoun}</Th>}
                      <Th>最近筛查</Th>
                      <Th>预约</Th>
                      {inviting && <Th>深度评估邀请</Th>}
                    </tr>
                  </thead>
                  <tbody className="max-md:block">
                    {parents.map(p => {
                      const status = statuses.get(p.id)!;
                      return (
                        <tr
                          key={p.id}
                          // 整列都按得到；名字是真的連結，鍵盤與開新分頁走它。
                          onClick={e => { if (!(e.target as HTMLElement).closest('a,button,input,label')) onOpenParent(p.id); }}
                          className="cursor-pointer border-b border-brand-stone last:border-0 hover:bg-brand-cream max-md:relative max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1.5 max-md:px-4 max-md:py-3.5"
                        >
                          {inviting && (
                            <td className="py-3 pl-4 max-md:p-0">
                              <label className="grid size-6 place-items-center max-md:size-11">
                                <input type="checkbox" aria-label={`选取 ${p.childName ?? '这位家长'}`} className="size-4.5 accent-brand-forest" checked={selected.has(p.id) && status === 'eligible'} disabled={status !== 'eligible'} onChange={() => toggle(p.id)} />
                              </label>
                            </td>
                          )}
                          <Td className="max-md:min-w-28 max-md:flex-1">
                            <a
                              href={parentRouteHref(window.location, { parentId: p.id, part: null })}
                              onClick={e => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                                e.preventDefault();
                                onOpenParent(p.id);
                              }}
                              className="font-bold text-brand-forest underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-forest max-md:text-sm"
                            >
                              {p.childName ?? '未填姓名'}
                            </a>
                            <span className="block text-[13px] text-brand-charcoal/80">{p.childAgeMonth === null ? '月龄未填' : formatAge(p.childAgeMonth)} · {genderLabel(p.childGender)}</span>
                          </Td>
                          <Td><Result parent={p} /></Td>
                          {showTraining && <Td className={p.training === null ? 'max-md:hidden' : 'max-md:order-1 max-md:basis-full'}><TrainingCell training={p.training} /></Td>}
                          {serviceRelations && (
                            <Td className="max-md:order-2 max-md:basis-[60%]">
                              {!readOnly && unitName && <span className="block">{unitName(p.service?.companyId ?? null)}</span>}
                              {!readOnly && !(unitName && !p.service) && <Referrer parent={p} />}
                              {p.screeningChannel && <span className="block text-[13px] text-brand-charcoal/80">{readOnly ? '' : '筛查：'}{p.screeningChannel}</span>}
                              {showSource && p.handoffSource && <span className="block text-[13px] text-brand-charcoal/80">从筛查系统转入</span>}
                            </Td>
                          )}
                          {!serviceRelations && unitName && <Td className="max-md:order-2 max-md:basis-[60%]">{unitName(p.companyId)}</Td>}
                          <Td className="whitespace-nowrap tabular-nums max-md:order-3 max-md:ml-auto max-md:text-[13px]">
                            <span title={formatDateTime(p.screenedAt)}>{p.screeningTotal === null ? '—' : dayLabel(formatDateTime(p.screenedAt), now)}</span>
                          </Td>
                          <Td className={p.hasBooking ? 'max-md:order-4' : 'max-md:hidden'}>{p.hasBooking ? <b className="whitespace-nowrap text-brand-forest">已预约</b> : '—'}</Td>
                          {inviting && (
                            <Td className="max-md:order-5 max-md:basis-full">
                              <span className={status === 'eligible' ? 'font-bold text-brand-forest' : ''}>{INVITE_STATUS_LABEL[status]}</span>
                              {p.lastInvitedAt && <span className="text-[13px] text-brand-charcoal/80">（上次 {dayLabel(formatDateTime(p.lastInvitedAt), now)}）</span>}
                            </Td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[13px] text-brand-charcoal/80">
                {filtered ? `符合 ${parents.length} 位，` : ''}共 {all.length} 位{all.length >= 500 && '（一次最多列最近 500 位，搜索也只在这 500 位里找）'}
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}

const FILTER = 'min-h-10 min-w-0 bg-white md:w-auto';

const Th = ({ children }: { children: string }) => <th className="whitespace-nowrap px-4 py-2.5 font-medium">{children}</th>;
const Td = ({ className = '', children }: { className?: string; children: React.ReactNode }) => <td className={`px-4 py-3 align-middle max-md:p-0 ${className}`}>{children}</td>;

/** 需關注、需留意各幾個方面；電腦版下面再寫是哪幾個。 */
function Result({ parent }: { parent: AdminParentListItem }) {
  const c = flagCounts(parent);
  if (c === null) return <span className="text-brand-charcoal/80">还没筛查</span>;
  const names = flaggedNames(parent);
  return (
    <>
      <span className="flex flex-wrap gap-1">
        {c.delay > 0 && <StatusBadge status="delay">需关注 {c.delay}</StatusBadge>}
        {c.borderline > 0 && <StatusBadge status="borderline">需留意 {c.borderline}</StatusBadge>}
        {names.length === 0 && <StatusBadge status="normal">各方面正常</StatusBadge>}
      </span>
      {names.length > 0 && <span className="mt-1 block text-[13px] text-brand-charcoal/80 max-md:hidden">{names.slice(0, 3).join('、')}{names.length > 3 && '…'}</span>}
    </>
  );
}

function Referrer({ parent }: { parent: AdminParentListItem }) {
  if (!parent.service) return <span className="max-md:hidden">—</span>;
  if (parent.service.referrerId === null) return <span className="font-bold text-amber-800">还没标注</span>;
  return <span>{parent.service.referrerName ?? `推荐人 #${parent.service.referrerId}`}</span>;
}
