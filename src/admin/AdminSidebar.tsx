/**
 * 管理中心的導覽：桌面（≥1024px）是固定在左邊的側邊欄，窄螢幕是頂列＋從左邊滑出的抽屜，兩邊畫同一份內容。
 *
 * 這裡只管畫。有哪些分頁由 `visibleTabs` 給、怎麼分組與哪一組展開由 `adminNav.ts` 決定。
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Clapperboard,
  ClipboardPenLine,
  FileText,
  Hospital,
  Images,
  Library,
  ListChecks,
  Loader2,
  LogOut,
  Menu,
  PieChart,
  Settings,
  Stethoscope,
  Table2,
  Ticket,
  ShoppingBag,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { isGroupOpen, navNodes, parseNavPrefs, tabHref, type AdminNavGroupId, type NavGroupPrefs } from './adminNav';
import type { AdminTab, AdminTabId, SwitcherOption } from './adminView';
import type { AdminCenterShape } from './companyScope';

const TAB_ICONS: Record<AdminTabId, LucideIcon> = {
  parents: Users,
  training: ListChecks,
  proxy: ClipboardPenLine,
  summary: Table2,
  companies: Hospital,
  company: Settings,
  adminUsers: UserCog,
  specialists: Stethoscope,
  videos: Clapperboard,
  activities: Library,
  homeMedia: Images,
  mallProducts: ShoppingBag,
  legal: FileText,
  referrers: Ticket,
  myCodes: Ticket,
  unitCodes: Ticket,
  revenueSplit: PieChart,
  t1Paywall: Ticket,
};

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-brand-forest focus-visible:ring-offset-1';

/** 切換要看哪一個單位。沒有第二個視野可切的帳號拿到的是 `undefined`，只寫一行字。 */
export interface ScopeSwitch {
  /** 未選定時是空字串，讓那個 disabled 的提示項顯示出來。 */
  value: string;
  placeholder: string;
  options: SwitcherOption[];
  busy: boolean;
  onChange: (value: string) => void;
}

export interface AdminNavProps {
  centerName: string;
  email: string;
  scopeLabel: string;
  scope?: ScopeSwitch;
  tabs: AdminTab[];
  shape: AdminCenterShape;
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onSignOut: () => void;
}

export function ScopeSelect({ scope, id }: { scope: ScopeSwitch; id?: string }) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-label={id ? undefined : scope.placeholder}
        value={scope.value}
        onChange={e => scope.onChange(e.target.value)}
        disabled={scope.busy}
        className={`min-h-11 w-full appearance-none truncate rounded-xl border bg-white py-2 pl-3 pr-8 text-[13px] font-bold text-brand-forest disabled:opacity-50 lg:min-h-9 ${
          scope.value === '' ? 'border-amber-400' : 'border-brand-stone'
        } ${FOCUS}`}
      >
        <option value="" disabled>
          {scope.placeholder}
        </option>
        {scope.options.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {scope.busy ? (
        <Loader2 size={14} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -mt-1.75 animate-spin text-brand-charcoal/60" />
      ) : (
        <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-brand-charcoal/60" />
      )}
    </div>
  );
}

const PREFS_KEY = 'sxk_admin_nav_groups';

function loadPrefs(): NavGroupPrefs {
  try {
    return parseNavPrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return {};
  }
}

function savePrefs(prefs: NavGroupPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 存不下就只在這次開著的期間有效。
  }
}

/** 側邊欄與抽屜共用的內容：系統名稱、目前視野、分頁、帳號。`onNavigate` 給抽屜關自己。 */
function NavBody({ centerName, email, scopeLabel, scope, tabs, shape, activeTab, onSelect, onSignOut, onNavigate, onClose }: AdminNavProps & { onNavigate?: () => void; onClose?: () => void }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  const uid = useId();

  function toggle(group: AdminNavGroupId) {
    const next = { ...prefs, [group]: !isGroupOpen(group, activeTab, prefs) };
    setPrefs(next);
    savePrefs(next);
  }

  function item(tab: AdminTab, nested: boolean) {
    const Icon = TAB_ICONS[tab.id];
    const active = tab.id === activeTab;
    return (
      <li key={tab.id}>
        {/* 真的連結：重新整理、按中鍵開新分頁都到同一頁；一般點擊由這裡接手，不重新載入。 */}
        <a
          href={tabHref(window.location, tab.id)}
          aria-current={active ? 'page' : undefined}
          onClick={e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onSelect(tab.id);
            onNavigate?.();
          }}
          className={`flex min-h-11 items-center gap-2.5 rounded-xl py-1.5 pr-3 text-[13px] leading-snug lg:min-h-9 ${nested ? 'pl-5' : 'pl-3'} ${FOCUS} ${
            active ? 'bg-brand-forest font-bold text-white' : 'font-medium text-brand-charcoal hover:bg-brand-sage'
          }`}
        >
          <Icon size={16} aria-hidden className={`shrink-0 ${active ? '' : 'text-brand-charcoal/70'}`} />
          {tab.label}
        </a>
      </li>
    );
  }

  return (
    <>
      <div className="space-y-3 border-b border-brand-stone px-4 pb-4 pt-4 lg:pt-5">
        <div className="flex items-start gap-2">
          <Building2 size={16} aria-hidden className="mt-0.5 shrink-0 text-brand-moss" />
          <p className="flex-1 text-sm font-bold leading-snug text-brand-forest">
            {/* 名稱放不下一行時從「管理中心」前面斷，不要剩一個字掉到下一行。 */}
            {centerName.replace(/管理中心$/, '')}<span className="inline-block">{centerName.match(/管理中心$/)?.[0]}</span>
          </p>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="关闭选单" className={`-mr-2 -mt-3 grid size-11 shrink-0 place-items-center rounded-xl text-brand-charcoal hover:bg-brand-sage ${FOCUS}`}>
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
        {scope ? (
          <div>
            <label htmlFor={`${uid}-scope`} className="mb-1 block text-xs text-brand-charcoal/80">当前视野</label>
            <ScopeSelect
              id={`${uid}-scope`}
              scope={{ ...scope, onChange: value => { scope.onChange(value); onNavigate?.(); } }}
            />
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            当前视野：<span className="font-bold text-brand-forest">{scopeLabel}</span>
          </p>
        )}
      </div>

      <nav aria-label="管理中心选单" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
        <ul className="space-y-1">
          {navNodes(tabs, shape).map(node => {
            if (node.kind === 'item') return item(node.tab, false);
            const open = isGroupOpen(node.id, activeTab, prefs);
            // 目前所在的那一組收不起來：不畫箭頭，按了也不動。
            const locked = node.tabs.some(t => t.id === activeTab);
            const listId = `${uid}-${node.id}`;
            return (
              <li key={node.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-disabled={locked || undefined}
                  onClick={() => { if (!locked) toggle(node.id); }}
                  className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-[13px] font-bold text-brand-forest lg:min-h-9 ${FOCUS} ${
                    locked ? 'cursor-default' : 'hover:bg-brand-sage'
                  }`}
                >
                  {node.label}
                  {!locked && <ChevronDown size={14} aria-hidden className={`text-brand-charcoal/70 transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} />}
                </button>
                <ul id={listId} hidden={!open} className="space-y-0.5 pb-1">
                  {node.tabs.map(t => item(t, true))}
                </ul>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex items-center gap-2 border-t border-brand-stone py-2 pl-4 pr-2">
        <span className="min-w-0 flex-1 break-all text-xs leading-snug text-brand-charcoal/80">{email}</span>
        <button type="button" onClick={onSignOut} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-brand-charcoal hover:bg-brand-sage lg:min-h-9 ${FOCUS}`}>
          <LogOut size={14} aria-hidden />
          登出
        </button>
      </div>
    </>
  );
}

export function AdminSidebar(props: AdminNavProps) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-brand-stone bg-white print:hidden lg:flex">
      <NavBody {...props} />
    </aside>
  );
}

/** 窄螢幕的頂列與抽屜。抽屜用原生 `<dialog>`：Esc、焦點留在裡面、關掉後焦點回到選單按鈕都由瀏覽器負責。 */
export function AdminTopBar(props: AdminNavProps) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    // 開著時轉成橫的、拉寬到桌面版：抽屜被 CSS 藏起來但背景還鎖著，所以一起關。
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onDesktop = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener('change', onDesktop);
    return () => {
      desktop.removeEventListener('change', onDesktop);
      root.style.overflow = overflow;
      dialog.close();
    };
  }, [open]);

  const label = props.tabs.find(t => t.id === props.activeTab)?.label ?? '';
  return (
    <>
      <div className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-brand-stone bg-white px-1.5 print:hidden lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="打开选单" aria-haspopup="dialog" aria-expanded={open} className={`grid size-11 shrink-0 place-items-center rounded-xl text-brand-forest hover:bg-brand-sage ${FOCUS}`}>
          <Menu size={20} aria-hidden />
        </button>
        <div className="min-w-0 flex-1 pr-2">
          <p className="truncate text-sm font-bold leading-tight text-brand-forest">{label}</p>
          <p className="truncate text-xs leading-tight text-brand-charcoal/80">当前视野：{props.scopeLabel}</p>
        </div>
      </div>
      <dialog
        ref={dialogRef}
        aria-label="管理中心选单"
        onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}
        className="m-0 h-dvh max-h-none w-[min(20rem,85vw)] max-w-none -translate-x-full overflow-hidden bg-white shadow-xl transition-transform duration-200 backdrop:bg-brand-charcoal/50 open:translate-x-0 starting:open:-translate-x-full motion-reduce:transition-none lg:hidden"
      >
        {open && (
          <div className="flex h-full flex-col">
            <NavBody {...props} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
          </div>
        )}
      </dialog>
    </>
  );
}
