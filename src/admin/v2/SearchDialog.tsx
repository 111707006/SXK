/** 全站搜尋：孩子姓名、手機、單位。範圍是現在的視野；看單一單位時可以改到全部单位找。手機一律遮碼，字不寫進網址。 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Loader2, Search } from 'lucide-react';
import { adminApi, type AdminSearchResult } from '../adminApi';
import type { AdminErrorView } from '../adminView';
import { SEARCH_MAX, SEARCH_PARENTS_MAX } from '../search';
import { Button, ErrorNote, TextInput, toErrorView } from '../ui';
import { formatAge } from '../../utils/dateUtils';
import AdminDialog from './AdminDialog';
import { PHONE_SEARCH_MIN } from './parentList';

const DEBOUNCE_MS = 300;

export interface SearchDialogProps {
  /** 現在的視野叫什麼、換了就重找。 */
  scopeLabel: string;
  scopeId: string;
  /** 能找單位的（全域管理員）才給：這個系統叫「单位」還是「公司」。 */
  unitNoun?: string;
  /** 看單一單位的全域管理員才給：改到全部单位找。 */
  searchAll?: { label: string; onClick: () => void };
  unitName?: (companyId: number | null) => string;
  onOpenParent: (id: number) => void;
  onOpenUnit: (id: number) => void;
  onError: (view: AdminErrorView) => void;
  onClose: () => void;
}

export default function SearchDialog({ scopeLabel, scopeId, unitNoun, searchAll, unitName, onOpenParent, onOpenUnit, onError, onClose }: SearchDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<AdminSearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const q = typed.trim();

  // 彈窗自己的 effect 先跑（打開），這裡才放得進焦點。
  useLayoutEffect(() => input.current?.focus(), []);

  const report = useRef(onError);
  report.current = onError;
  useEffect(() => {
    setFailure('');
    if (q === '') {
      setResult(null);
      setBusy(false);
      return;
    }
    let cancelled = false;
    setBusy(true);
    const timer = setTimeout(() => {
      adminApi.search(q).then(
        r => { if (!cancelled) { setResult(r); setBusy(false); } },
        err => {
          if (cancelled) return;
          const view = toErrorView(err);
          setBusy(false);
          setResult(null);
          setFailure(view.message);
          if (view.action !== 'none') report.current(view);
        },
      );
    }, DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [q, scopeId]);

  const empty = result !== null && !busy && result.parents.length === 0 && result.units.length === 0;
  const shortNumber = /^\d+$/.test(q) && q.length < PHONE_SEARCH_MIN;

  return (
    <AdminDialog title={`搜索 · ${scopeLabel}`} onClose={onClose}>
      <div>
        <label className="relative block">
          <span className="sr-only">搜索</span>
          <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-charcoal/80" />
          <TextInput ref={input} type="search" value={typed} maxLength={SEARCH_MAX} onChange={e => setTyped(e.target.value)} placeholder={['孩子姓名', '手机号', unitNoun].filter(Boolean).join('、')} className="min-h-11 pl-9 pr-9" />
          {busy && <Loader2 size={16} aria-label="搜索中" className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-brand-charcoal/80" />}
        </label>
        <p className="mt-2 text-[13px] text-brand-charcoal/80">手机号至少打 {PHONE_SEARCH_MIN} 位，后 {PHONE_SEARCH_MIN} 位也可以。</p>
      </div>

      {failure && <ErrorNote message={failure} />}
      {result && result.units.length > 0 && (
        <Group title={unitNoun ?? '单位'}>
          {result.units.map(u => <Row key={u.id} title={u.name} note={u.active ? `看这个${unitNoun}` : '已停用'} onClick={() => onOpenUnit(u.id)} />)}
        </Group>
      )}
      {result && result.parents.length > 0 && (
        <Group title="家长">
          {result.parents.map(p => (
            <Row
              key={p.id}
              title={p.childName ?? '未填姓名'}
              note={[p.childAgeMonth === null ? '月龄未填' : formatAge(p.childAgeMonth), p.phone ?? '没有手机号', unitName?.(p.service !== undefined ? p.service?.companyId ?? null : p.companyId)].filter(Boolean).join(' · ')}
              onClick={() => onOpenParent(p.id)}
            />
          ))}
        </Group>
      )}
      {result?.more && <p className="text-[13px] text-brand-charcoal/80">只列前 {SEARCH_PARENTS_MAX} 位，请打完整一点。</p>}
      {empty && <p role="status" className="text-xs text-brand-charcoal">{shortNumber ? `手机号要打到 ${PHONE_SEARCH_MIN} 位。` : `在「${scopeLabel}」里找不到「${q}」。`}</p>}
      {searchAll && q !== '' && !busy && <Button variant="ghost" className="min-h-11" onClick={searchAll.onClick}>{searchAll.label}</Button>}
    </AdminDialog>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h3 className="mb-1 text-[13px] text-brand-charcoal/80">{title}</h3>
    <ul className="divide-y divide-brand-stone overflow-hidden rounded-xl border border-brand-stone">{children}</ul>
  </section>
);

const Row = ({ title, note, onClick }: { title: string; note: string; onClick: () => void }) => (
  <li>
    <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-brand-cream focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-forest">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-xs font-bold text-brand-forest">{title}</span>
        <span className="block text-[13px] text-brand-charcoal/80">{note}</span>
      </span>
      <ChevronRight size={16} aria-hidden className="shrink-0 text-brand-charcoal/80" />
    </button>
  </li>
);
