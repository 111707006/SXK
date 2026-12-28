/**
 * 「训练情况」分頁（使用者 2026-12-22，docs/specs/admin-training-status.md）：管理員每天打開看一眼就知道今天要找誰。
 * 上面一排數字點了就篩，下面預設把最需要跟進的排前面；點一列開家長詳情（同家長列表那一個抽屜）。
 * 篩選、搜尋、排序、分頁都在伺服器做，畫面只畫；判定在 `trainingStatus.ts`。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Download, Phone, Search } from 'lucide-react';
import { adminApi } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import {
  EXPIRING_WITHIN_DAYS,
  MOOD_LABEL,
  SILENT_AFTER_DAYS,
  TRAINING_SEARCH_MAX,
  TRAINING_SORTS,
  TRAINING_SORT_LABEL,
  TRAINING_STATUS_LABEL,
  daysAgoLabel,
  type TrainingCounts,
  type TrainingFilter,
  type TrainingOptions,
  type TrainingRow,
  type TrainingSort,
} from '../trainingStatus';
import { Button, EmptyState, ErrorNote, Panel, Select, Spinner, TextInput, toErrorView, useAsyncData } from '../ui';
import { ParentDetailModal } from './ParentsPanel';
import { ExpiringPill, TrainingStatusPill, daysLeftLabel, shortDate } from './TrainingBits';

/** 打字停多久才送搜尋：每按一個字就查一次的話，每次還會多一筆瀏覽紀錄。 */
const SEARCH_DEBOUNCE_MS = 400;

const TILES: ReadonlyArray<{ filter: TrainingFilter; label: string; hint: string }> = [
  { filter: 'all', label: '全部', hint: '开通过或打过卡' },
  { filter: 'silent', label: TRAINING_STATUS_LABEL.silent, hint: '练过，最近停了' },
  { filter: 'not_started', label: TRAINING_STATUS_LABEL.not_started, hint: '开通后还没打过卡' },
  { filter: 'practicing', label: TRAINING_STATUS_LABEL.practicing, hint: `${SILENT_AFTER_DAYS} 天内打过卡` },
  { filter: 'ended', label: TRAINING_STATUS_LABEL.ended, hint: '使用权过期没续' },
  { filter: 'no_pass', label: TRAINING_STATUS_LABEL.no_pass, hint: '免费期间练过' },
  { filter: 'expiring', label: `${EXPIRING_WITHIN_DAYS} 天内到期`, hint: '可以谈续约，与前面几种重叠' },
];

/** 不會有人的那幾格不擺：免費期間沒有到期這回事；「没有使用权」只有收費之後、免費期間練過的人才有。 */
function tilesFor(counts: TrainingCounts, freeAccess: boolean, current: TrainingFilter) {
  return TILES.filter(t => {
    if (t.filter === current) return true;
    if (t.filter === 'no_pass') return counts.no_pass > 0;
    return !(freeAccess && (t.filter === 'ended' || t.filter === 'expiring'));
  });
}

export default function TrainingPanel({
  onError,
  readOnly = false,
  serviceRelations = false,
  canRemoveRelation = false,
  refreshKey = 0,
  onOpenParent,
  unitName,
  initialFilter = 'all',
}: {
  onError: (view: AdminErrorView) => void;
  /** 推薦人：不能導出、詳情不能刪除與列印（同「我的家长」）。 */
  readOnly?: boolean;
  serviceRelations?: boolean;
  canRemoveRelation?: boolean;
  /** 新版後台：詳情那一頁改過東西，回到列表要重讀。 */
  refreshKey?: number;
  /** 新版後台：點一列到詳情那一頁；沒給就照舊開抽屜。 */
  onOpenParent?: (userId: number) => void;
  /** 「全部单位」才給（ADR-0025）：每一位寫出單位；導出要先選一個單位。 */
  unitName?: (companyId: number | null) => string;
  /** 从总览点进来的：一進來就篩好。 */
  initialFilter?: TrainingFilter;
}) {
  const [filter, setFilter] = useState<TrainingFilter>(initialFilter);
  const [sort, setSort] = useState<TrainingSort>('follow_up');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  // 開著的那一位整列記下來：抽屜開著時列表重讀、他換到別頁，抽屜的服務關係不能跟著變成「沒有」。
  const [open, setOpen] = useState<TrainingRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(prev => {
        const next = typed.trim();
        if (next !== prev) setPage(1);
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const options: TrainingOptions = { filter, sort, q };
  const load = useCallback(() => adminApi.trainingStatus(options, page), [filter, sort, q, page, refreshKey]);
  const { data, loading, failure, reload } = useAsyncData(load, [filter, sort, q, page, refreshKey], onError);
  const pick = (next: TrainingFilter) => {
    setFilter(next);
    setPage(1);
  };

  const showReferrer = serviceRelations && !readOnly;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const listRef = useRef<HTMLDivElement>(null);
  const turn = (next: number) => {
    setPage(next);
    listRef.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <>
      <Panel
        title="训练情况"
        description="开通过线上家庭训练（付款、兑换码、代填、深度评估附送）或打过卡的家长。打卡是家长练完自己按的，没打卡不一定没练。"
        action={!readOnly && !unitName ? <ExportButton options={options} disabled={!data || data.total === 0} onError={onError} /> : undefined}
      >
        {notice && (
          <p className="mb-3 rounded-xl border border-brand-moss/30 bg-brand-cream/60 px-4 py-2.5 text-xs text-brand-forest" role="status">
            {notice}
          </p>
        )}
        {data?.freeAccess && (
          <p className="mb-3 rounded-xl border border-brand-moss/30 bg-brand-cream/60 px-4 py-2.5 text-xs leading-relaxed text-brand-forest">
            现在是免费期间：家长登录就能练，不看使用权、也没有到期。没开通过、也还没打过卡的家长不会列在这里。
          </p>
        )}

        {data && (
          // 格數不固定（4–7 格，`tilesFor`）：寬螢幕有幾格就分幾欄、排成一排；手機兩欄，多出來的那一格佔滿整排。
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none" role="group" aria-label="按状态筛选">
            {tilesFor(data.counts, data.freeAccess, filter).map(t => (
              <button
                key={t.filter}
                type="button"
                aria-pressed={filter === t.filter}
                onClick={() => pick(t.filter)}
                className={`rounded-2xl border px-3 py-2.5 text-left transition last:odd:col-span-2 sm:last:odd:col-span-1 ${
                  filter === t.filter ? 'border-brand-forest bg-brand-forest text-white' : 'border-brand-stone bg-white text-brand-charcoal hover:bg-brand-cream'
                }`}
              >
                <span className="block text-xl font-bold tabular-nums">{data.counts[t.filter]}</span>
                <span className="block text-xs font-bold">{t.label}</span>
                <span className={`block text-[11px] leading-snug ${filter === t.filter ? 'text-white/80' : 'text-brand-charcoal/60'}`}>{t.hint}</span>
              </button>
            ))}
          </div>
        )}

        <div ref={listRef} className="mb-3 flex flex-wrap gap-2">
          <label className="relative min-w-0 flex-1 basis-52">
            <span className="sr-only">搜索</span>
            <Search size={13} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-charcoal/50" />
            <TextInput
              type="search"
              value={typed}
              maxLength={TRAINING_SEARCH_MAX}
              onChange={e => setTyped(e.target.value)}
              placeholder={showReferrer ? '搜孩子名字、手机、推荐人' : '搜孩子名字、手机'}
              className="pl-8"
            />
          </label>
          {/* 寬度給外層：`Select` 自己是滿版的，直接給它 w-auto 蓋不掉。 */}
          <div className="w-full sm:w-52">
          <Select
            value={sort}
            onChange={e => {
              setSort(e.target.value as TrainingSort);
              setPage(1);
            }}
            aria-label="排序"
          >
            {TRAINING_SORTS.map(s => (
              <option key={s} value={s}>
                {TRAINING_SORT_LABEL[s]}
              </option>
            ))}
          </Select>
          </div>
        </div>

        {/* 換篩選時舊的一頁留著、變淡：整塊換成轉圈的話，按一下數字畫面就跳一次。 */}
        {!data && loading ? (
          <Spinner />
        ) : failure ? (
          <ErrorNote message={failure} onRetry={reload} />
        ) : !data ? null : data.rows.length === 0 ? (
          <Empty counts={data.counts} filtered={filter !== 'all' || q !== ''} onClear={() => { pick('all'); setTyped(''); setQ(''); }} />
        ) : (
          <div className={loading ? 'opacity-50' : ''} aria-busy={loading}>
            <Table rows={data.rows} today={data.today} freeAccess={data.freeAccess} showReferrer={showReferrer} unitName={unitName} onOpen={row => (onOpenParent ? onOpenParent(row.userId) : setOpen(row))} />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-brand-charcoal/60">
              <span>
                共 {data.total} 位{lastPage > 1 && `，第 ${data.page}／${lastPage} 页`}
              </span>
              {lastPage > 1 && (
                <>
                  <Button variant="ghost" disabled={loading || data.page <= 1} onClick={() => turn(data.page - 1)}>
                    上一页
                  </Button>
                  <Button variant="ghost" disabled={loading || data.page >= lastPage} onClick={() => turn(data.page + 1)}>
                    下一页
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </Panel>

      {open !== null && (
        <ParentDetailModal
          id={open.userId}
          readOnly={readOnly}
          showTraining
          initialTab="training"
          service={
            serviceRelations
              ? {
                  value: open.service ?? null,
                  canEdit: !readOnly,
                  canRemove: canRemoveRelation,
                  // 改派之後他可能已經不在這個視野：關掉抽屜、重讀，說一句就好（這一頁分頁又有篩選，分不出是哪一種不見）。
                  onChanged: () => {
                    setNotice(`已保存「${open.childName ?? '未填姓名'}」的服务关系。改到别的单位或推荐人的家长，不会再出现在这个视野。`);
                    setOpen(null);
                    reload();
                  },
                }
              : undefined
          }
          onClose={() => setOpen(null)}
          onError={onError}
          onDeleted={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function Empty({ counts, filtered, onClear }: { counts: TrainingCounts; filtered: boolean; onClear: () => void }) {
  if (counts.all === 0) {
    return <EmptyState title="这个视野里还没有人开通家庭训练" hint="家长付款、用兑换码、由你们代填开通，或做完深度评估拿到附送的一个月，就会出现在这里。" />;
  }
  return (
    <div className="text-center">
      <EmptyState title="没有符合条件的家长" />
      {filtered && (
        <Button variant="ghost" onClick={onClear}>
          看全部
        </Button>
      )}
    </div>
  );
}

function ExportButton({ options, disabled, onError }: { options: TrainingOptions; disabled: boolean; onError: (view: AdminErrorView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const { blob, fileName } = await adminApi.exportTrainingStatus(options);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      const view = toErrorView(err);
      onError(view);
      setError(view.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-right">
      <Button variant="ghost" onClick={run} busy={busy} disabled={disabled}>
        <Download size={12} />
        导出 xlsx
      </Button>
      {error && <p className="mt-1 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}

// ── 列表：桌面一張表，手機一人一張卡 ──

interface RowProps {
  row: TrainingRow;
  today: string;
  freeAccess: boolean;
  showReferrer: boolean;
  unitName?: (companyId: number | null) => string;
  onOpen: (row: TrainingRow) => void;
}

const nameOf = (r: TrainingRow) => r.childName ?? '未填姓名';

function planLabel(r: TrainingRow): string {
  if (r.plan === null) return r.status === 'ended' || r.status === 'no_pass' ? '—' : '没打开过计划';
  const period = r.plan.periodNo > 1 ? `第 ${r.plan.periodNo} 期 · ` : '';
  return r.plan.weekIndex > r.plan.totalWeeks ? `${period}已满 ${r.plan.totalWeeks} 周` : `${period}第 ${r.plan.weekIndex}／${r.plan.totalWeeks} 周`;
}

function referrerLabel(r: TrainingRow, unitName?: (companyId: number | null) => string): string {
  if (unitName) return [unitName(r.service?.companyId ?? null), r.service && referrerLabel(r)].filter(Boolean).join(' · ');
  if (!r.service) return '—';
  if (r.service.referrerId === null) return '还没标注';
  return r.service.referrerName ?? `推荐人 #${r.service.referrerId}`;
}

/** 到期那一格：日期一定寫，還剩幾天寫在下面。 */
function expiryLabel(r: TrainingRow, today: string, freeAccess: boolean): { date: string; note: string } {
  if (r.endsOn === null) return { date: freeAccess ? '免费期间' : '—', note: '' };
  if (r.daysLeft === null) {
    return freeAccess ? { date: '免费期间', note: `使用权 ${shortDate(r.endsOn, today)} 到期` } : { date: shortDate(r.endsOn, today), note: '已到期' };
  }
  return { date: shortDate(r.endsOn, today), note: daysLeftLabel(r.daysLeft) };
}

function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone) return <span className="text-brand-charcoal/50">没有手机号</span>;
  // 「全部单位」時手機是遮過的，撥不出去。
  if (phone.includes('*')) return <span className="tabular-nums text-brand-charcoal/80">{phone}</span>;
  return (
    <a href={`tel:${phone}`} onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 tabular-nums text-brand-charcoal/80 underline-offset-2 hover:underline">
      <Phone size={11} aria-hidden />
      {phone}
    </a>
  );
}

function LastCheckin({ row, today }: { row: TrainingRow; today: string }) {
  if (row.lastCheckinDate === null || row.daysSinceCheckin === null) return <span className="text-brand-charcoal/60">没打过卡</span>;
  return (
    <>
      <span className="font-bold">{daysAgoLabel(row.daysSinceCheckin)}</span>
      {row.daysSinceCheckin > 1 && <span className="ml-1 inline-block text-[11px] text-brand-charcoal/60">{shortDate(row.lastCheckinDate, today)}</span>}
    </>
  );
}

function Table({ rows, today, freeAccess, showReferrer, unitName, onOpen }: { rows: TrainingRow[] } & Omit<RowProps, 'row'>) {
  const common = { today, freeAccess, showReferrer, unitName, onOpen };
  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-brand-stone text-[11px] text-brand-charcoal/60">
              <th className="py-2 pr-3 font-bold">孩子／手机</th>
              <th className="py-2 pr-3 font-bold">状态</th>
              <th className="py-2 pr-3 font-bold">最近打卡</th>
              <th className="py-2 pr-3 font-bold">本周打卡</th>
              <th className="py-2 pr-3 font-bold">最近心情</th>
              <th className="py-2 pr-3 font-bold">计划</th>
              <th className="py-2 pr-3 font-bold">到期</th>
              {showReferrer && <th className="py-2 pr-3 font-bold">{unitName ? '单位与推荐人' : '推荐人'}</th>}
              <th className="py-2"><span className="sr-only">打开</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <DesktopRow key={r.userId} row={r} {...common} />
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 lg:hidden">
        {rows.map(r => (
          <MobileCard key={r.userId} row={r} {...common} />
        ))}
      </ul>
    </>
  );
}

function DesktopRow({ row: r, today, freeAccess, showReferrer, unitName, onOpen }: RowProps) {
  const expiry = expiryLabel(r, today, freeAccess);
  return (
    // 整列點得開是給滑鼠的方便；鍵盤與讀屏走名字那顆按鈕。
    <tr className="cursor-pointer border-b border-brand-stone/60 align-top last:border-0 hover:bg-brand-cream/50" onClick={() => onOpen(r)}>
      <td className="py-2.5 pr-3">
        <button type="button" className="block text-left font-bold text-brand-forest underline-offset-2 hover:underline" onClick={e => { e.stopPropagation(); onOpen(r); }}>
          {nameOf(r)}
        </button>
        <PhoneLink phone={r.phone} />
      </td>
      <td className="py-2.5 pr-3">
        <span className="flex flex-col items-start gap-1">
          <TrainingStatusPill state={r} />
          {r.expiring && <ExpiringPill daysLeft={r.daysLeft} />}
        </span>
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3"><LastCheckin row={r} today={today} /></td>
      <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums">
        <span className={r.weekSessions > 0 ? 'font-bold' : 'text-brand-charcoal/60'}>{r.weekSessions} 次</span>
        <span className="block text-[11px] text-brand-charcoal/60">累计 {r.totalSessions} 次</span>
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3">
        {r.lastMood ? <span className={r.lastMood.mood === 'reluctant' ? 'font-bold text-amber-800' : ''}>{MOOD_LABEL[r.lastMood.mood]}</span> : <span className="text-brand-charcoal/50">—</span>}
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3">{planLabel(r)}</td>
      <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums">
        {expiry.date}
        {expiry.note && <span className="block text-[11px] text-brand-charcoal/60">{expiry.note}</span>}
      </td>
      {showReferrer && <td className="py-2.5 pr-3 text-brand-charcoal/80">{referrerLabel(r, unitName)}</td>}
      <td className="py-2.5 text-right text-brand-charcoal/50"><ChevronRight size={14} aria-hidden className="inline" /></td>
    </tr>
  );
}

function MobileCard({ row: r, today, freeAccess, showReferrer, unitName, onOpen }: RowProps) {
  const expiry = expiryLabel(r, today, freeAccess);
  return (
    <li className="rounded-2xl border border-brand-stone bg-white p-3 text-xs" onClick={() => onOpen(r)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button type="button" className="block py-0.5 text-left text-sm font-bold text-brand-forest" onClick={e => { e.stopPropagation(); onOpen(r); }}>
            {nameOf(r)}
          </button>
          <PhoneLink phone={r.phone} />
        </div>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <TrainingStatusPill state={r} />
          {r.expiring && <ExpiringPill daysLeft={r.daysLeft} />}
        </span>
      </div>
      <dl className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-1.5 border-t border-brand-stone/60 pt-2.5">
        <Pair label="最近打卡"><LastCheckin row={r} today={today} /></Pair>
        <Pair label="本周打卡">{r.weekSessions} 次<span className="block text-[11px] text-brand-charcoal/60">累计 {r.totalSessions} 次</span></Pair>
        <Pair label="计划">{planLabel(r)}</Pair>
        <Pair label="到期">{expiry.date}</Pair>
        {r.lastMood && <Pair label="最近心情">{MOOD_LABEL[r.lastMood.mood]}</Pair>}
        {showReferrer && <Pair label={unitName ? '单位与推荐人' : '推荐人'}>{referrerLabel(r, unitName)}</Pair>}
      </dl>
    </li>
  );
}

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-brand-charcoal/60">{label}</dt>
      <dd className="text-brand-charcoal">{children}</dd>
    </div>
  );
}
