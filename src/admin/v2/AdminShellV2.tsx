/**
 * 新版後台的外框（`VITE_ADMIN_V2`）：桌面左邊一排入口、不折疊；手機底部選單，放不下的與帳號收在「更多」。
 * 有哪些入口由 `sections.ts` 決定，這裡只管畫。
 */
import { useState, type ReactNode } from 'react';
import { Activity, Building2, Images, LayoutDashboard, LogOut, MoreHorizontal, Search, Settings, Users, Wallet, type LucideIcon } from 'lucide-react';
import { ScopeSelect, type AdminNavProps } from '../AdminSidebar';
import { tabHref } from '../adminNav';
import type { AdminTab } from '../adminView';
import AdminDialog from './AdminDialog';
import { withoutParent } from './parentRoute';
import { BOTTOM_NAV_MAX, SECTION_OF, adminSections, type AdminSection, type SectionId } from './sections';
import './adminV2.css';

const ICONS: Record<SectionId, LucideIcon> = {
  overview: LayoutDashboard,
  people: Users,
  training: Activity,
  orgs: Building2,
  money: Wallet,
  content: Images,
  settings: Settings,
};
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-brand-forest focus-visible:ring-offset-1';

/** 真的連結：重新整理、按中鍵開新分頁都到同一頁；一般點擊由這裡接手，不重新載入。 */
function TabLink({ tab, onSelect, children, ...rest }: { tab: AdminTab; onSelect: () => void; children: ReactNode; className: string; 'aria-current'?: 'page' }) {
  return (
    <a
      {...rest}
      href={tabHref(withoutParent(window.location), tab.id)}
      onClick={e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onSelect();
      }}
    >
      {children}
    </a>
  );
}

export default function AdminShellV2({ nav, detailOpen, onSearch, footer, children }: {
  nav: AdminNavProps;
  /** 打開全站搜尋；成人篩查沒有。 */
  onSearch?: () => void;
  /** 正在看某一位家長：上方的分頁列先收起來，那一頁有自己的「返回」。 */
  detailOpen: boolean;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { centerName, email, scope, scopeLabel, tabs, shape, activeTab, onSelect, onSignOut } = nav;
  const [more, setMore] = useState(false);
  const sections = adminSections(tabs, shape);
  const activeId = SECTION_OF[activeTab];
  const section = sections.find(s => s.id === activeId);
  const onBar = sections.slice(0, BOTTOM_NAV_MAX);
  const rest = sections.slice(BOTTOM_NAV_MAX);
  const current = (s: AdminSection) => (s.id === activeId ? 'page' as const : undefined);

  const sideItem = (s: AdminSection, after?: () => void) => {
    const Icon = ICONS[s.id];
    return (
      <li key={s.id}>
        <TabLink
          tab={s.tabs[0]}
          onSelect={() => { onSelect(s.tabs[0].id); after?.(); }}
          aria-current={current(s)}
          className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm ${FOCUS} ${current(s) ? 'bg-brand-sage font-bold text-brand-forest' : 'text-brand-charcoal hover:bg-brand-cream'}`}
        >
          <Icon size={18} aria-hidden className="shrink-0" />
          {s.label}
        </TabLink>
      </li>
    );
  };
  const account = (
    <div className="flex items-center gap-2 border-t border-brand-stone pt-2">
      <span className="min-w-0 flex-1 break-all text-[12px] leading-snug text-brand-charcoal/80">{email}</span>
      <button type="button" onClick={onSignOut} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-brand-charcoal hover:bg-brand-sage ${FOCUS}`}>
        <LogOut size={15} aria-hidden />
        登出
      </button>
    </div>
  );

  return (
    <div className="admin-v2 min-h-screen bg-brand-cream lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-4 border-r border-brand-stone bg-white p-3 print:hidden lg:flex">
        <p className="px-2 pt-2 text-sm font-bold leading-snug text-brand-forest">{centerName}</p>
        {scope ? (
          <label className="block px-1">
            <span className="mb-1 block text-[12px] text-brand-charcoal/80">现在看的是</span>
            <ScopeSelect scope={scope} />
          </label>
        ) : (
          <p className="px-2 text-[12px] text-brand-charcoal/80">{scopeLabel}</p>
        )}
        {onSearch && (
          <button type="button" onClick={onSearch} aria-haspopup="dialog" className={`mx-1 flex min-h-10 items-center gap-2 rounded-xl border border-brand-stone bg-white px-3 text-xs text-brand-charcoal/80 hover:bg-brand-cream ${FOCUS}`}>
            <Search size={15} aria-hidden />
            搜索
          </button>
        )}
        <nav aria-label="主选单" className="min-h-0 flex-1 overflow-y-auto"><ul className="space-y-0.5">{sections.map(s => sideItem(s))}</ul></nav>
        {account}
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-brand-stone bg-white px-4 print:hidden lg:hidden">
        <p className="shrink-0 text-base font-bold text-brand-forest">{section?.label}</p>
        <div className="flex min-w-0 items-center gap-1">
          {scope ? <div className="w-40 min-w-0"><ScopeSelect scope={scope} /></div> : <p className="min-w-0 truncate text-[12px] text-brand-charcoal/80">{scopeLabel}</p>}
          {onSearch && (
            <button type="button" onClick={onSearch} aria-haspopup="dialog" aria-label="搜索" className={`-mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-brand-forest ${FOCUS}`}>
              <Search size={20} aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="min-w-0 flex-1 px-4 pb-24 pt-4 sm:px-6 lg:pb-8 lg:pt-6">
        <main className="max-w-[1360px]">
          {!detailOpen && section && section.tabs.length > 1 && (
            <nav aria-label={section.label} className="mb-5 flex gap-1 overflow-x-auto border-b border-brand-stone">
              {section.tabs.map(t => (
                <TabLink
                  key={t.id}
                  tab={t}
                  onSelect={() => onSelect(t.id)}
                  aria-current={t.id === activeTab ? 'page' : undefined}
                  className={`flex min-h-11 items-center whitespace-nowrap border-b-2 px-3.5 text-xs ${FOCUS} ${t.id === activeTab ? 'border-brand-forest font-bold text-brand-forest' : 'border-transparent text-brand-charcoal/80 hover:text-brand-charcoal'}`}
                >
                  {t.label}
                </TabLink>
              ))}
            </nav>
          )}
          {children}
        </main>
        <div className="max-w-[1360px] pt-8 text-center text-[12px] text-brand-charcoal/80">{footer}</div>
      </div>

      <nav aria-label="主选单" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-brand-stone bg-white pb-[env(safe-area-inset-bottom)] print:hidden lg:hidden">
        {onBar.map(s => {
          const Icon = ICONS[s.id];
          return (
            <TabLink key={s.id} tab={s.tabs[0]} onSelect={() => onSelect(s.tabs[0].id)} aria-current={current(s)} className={`${BAR_ITEM} ${current(s) ? 'font-bold text-brand-forest' : 'text-brand-charcoal/80'}`}>
              <Icon size={20} aria-hidden />
              {s.label}
            </TabLink>
          );
        })}
        <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={`${BAR_ITEM} ${rest.some(s => s.id === activeId) ? 'font-bold text-brand-forest' : 'text-brand-charcoal/80'}`}>
          <MoreHorizontal size={20} aria-hidden />
          更多
        </button>
      </nav>
      {more && (
        <AdminDialog title="更多" onClose={() => setMore(false)}>
          {rest.length > 0 && <ul className="space-y-0.5">{rest.map(s => sideItem(s, () => setMore(false)))}</ul>}
          {account}
        </AdminDialog>
      )}
    </div>
  );
}

const BAR_ITEM = `flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] leading-tight ${FOCUS}`;
