/**
 * 成人篩查後台「受评者列表」（設計第 2.3 節）：一筆評估一行（哪一項筛查、誰、手機、單位、什麼時候做、主要結論），
 * 點「查看报告」在同一頁用客戶頁面只讀打開那一筆（iframe，`<模組頁面>?admin-view=`），導出 `.xlsx`（一次一個模組）。
 *
 * 2026-12-02 成人篩查平台：
 * - 只列這個帳號看得到的模組（伺服器照 `admin_users.adult_modules` 過濾；這裡只決定有哪些分頁）；
 * - 成人心理「重点关注」那一筆標紅（使用者 2026-12-02：先不做復核，最高一級在後台標紅）；
 * - 全域管理員多一塊「后台帐号能看的筛查」：每個帳號勾選模組，或設成通用。
 */
import { useCallback, useState } from 'react';
import { adminApi, type AdminUser } from '../admin/adminApi';
import type { AdminErrorView } from '../admin/adminView';
import { Button, EmptyState, ErrorNote, Panel, Spinner, toErrorView, useAsyncData } from '../admin/ui';
import { ADULT_PAGES, type AdultModule } from './page';
import type { AdhdAdminListItem } from './adminRows';
import { PSYCH_CHILD_FLAG_STATUS, PSYCH_FLAG_STATUS } from './psychPayload';
import { CHILD_FLAG_STATUS } from './childPayload';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';

/** 一筆結果的模組（舊資料沒有＝ADHD）。 */
const pageOf = (module: string) => ADULT_PAGES[(Object.hasOwn(ADULT_PAGES, module) ? module : 'adhd') as AdultModule];

/** 要在列表上標紅的那一筆。 */
const flagged = (r: AdhdAdminListItem) =>
  (r.module === 'psych' && r.conclusionStatus === PSYCH_FLAG_STATUS) ||
  (r.module === 'psych_child' && r.conclusionStatus === PSYCH_CHILD_FLAG_STATUS) ||
  (r.module === 'child' && r.conclusionStatus === CHILD_FLAG_STATUS);

function saveBlob({ blob, fileName }: { blob: Blob; fileName: string }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdhdPeoplePanel({ onError, isGlobal = false }: { onError: (view: AdminErrorView) => void; isGlobal?: boolean }) {
  const [page, setPage] = useState(1);
  /** `''` ＝ 看得到的全部。 */
  const [module, setModule] = useState<string>('');
  const loadMine = useCallback(() => adminApi.adhdModules(), []);
  const mine = useAsyncData(loadMine, [], onError);
  /** 搜尋框裡打的字，與按下「搜索」後真的拿去查的那一段分開：不是每打一個字就查一次。 */
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const load = useCallback(() => adminApi.adhdAssessments(page, module || undefined, query || undefined), [page, module, query]);
  const { data, loading, failure, reload } = useAsyncData(load, [page, module, query], onError);
  const search = (q: string) => {
    setQuery(q.trim());
    setPage(1);
  };
  const [open, setOpen] = useState<AdhdAdminListItem | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const modules = (mine.data?.modules ?? []).filter((m): m is AdultModule => Object.hasOwn(ADULT_PAGES, m));

  const runExport = async (m: AdultModule) => {
    setExporting(m);
    try {
      saveBlob(await adminApi.exportAdhdAssessments(m));
    } catch (err) {
      onError(toErrorView(err));
    } finally {
      setExporting(null);
    }
  };

  if (open) {
    return (
      <Panel
        title={`${open.subjectName} · ${open.conclusionTitle}`}
        description={`${pageOf(open.module).label} · ${open.phone ?? ''} ${open.companyName ? `· ${open.companyName} ` : ''}· ${when(open.createdAt)}`}
        action={
          <Button variant="ghost" onClick={() => setOpen(null)}>
            返回列表
          </Button>
        }
      >
        <iframe
          title="评估报告"
          // 報告頁是客戶的單頁 HTML：只給它跑程式、讀同源（後台通行證）、開列印對話框；
          // 不准它把整個後台導走、開新視窗或送表單。
          sandbox="allow-scripts allow-same-origin allow-modals"
          referrerPolicy="no-referrer"
          src={`${pageOf(open.module).path}?admin-view=${open.id}`}
          className="w-full rounded-2xl border border-brand-stone"
          style={{ height: '80vh' }}
        />
      </Panel>
    );
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const exportable = module ? modules.filter(m => m === module) : modules;
  return (
    <div className="space-y-4">
      <Panel
        title="受评者列表"
        description="每一行是一次完成的评估（走到结果报告的那一份）。点「查看报告」看受评者当时看到的同一份报告。情绪行为筛查与儿少 ADHD 筛查「重点关注」、儿少情绪行为筛查「建议尽快寻求专业协助」的那一笔以红色标示。"
        action={
          <div className="flex flex-wrap gap-2">
            {exportable.map(m => (
              <Button key={m} onClick={() => runExport(m)} busy={exporting === m} disabled={exporting !== null}>
                导出 Excel{exportable.length > 1 ? `（${ADULT_PAGES[m].label}）` : ''}
              </Button>
            ))}
          </div>
        }
      >
        {mine.data && modules.length === 0 && <EmptyState title="这个帐号还没有开通任何筛查" hint="请联系平台管理员开通。" />}
        {modules.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            {['', ...modules].map(m => (
              <button
                key={m || 'all'}
                type="button"
                onClick={() => {
                  setModule(m);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-full border font-bold ${
                  module === m ? 'bg-brand-forest text-white border-brand-forest' : 'border-brand-stone text-brand-forest hover:bg-brand-sage/30'
                }`}
              >
                {m ? ADULT_PAGES[m as AdultModule].label : '全部'}
              </button>
            ))}
          </div>
        )}
        {modules.length > 0 && (
          <form
            className="mb-3 flex flex-wrap items-center gap-2 text-xs"
            onSubmit={e => {
              e.preventDefault();
              search(draft);
            }}
          >
            <input
              type="search"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              maxLength={40}
              placeholder="搜索姓名或手机号"
              aria-label="搜索姓名或手机号"
              className="w-56 rounded-full border border-brand-stone px-3 py-1.5 outline-none focus:border-brand-forest"
            />
            <Button type="submit">搜索</Button>
            {query && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft('');
                  search('');
                }}
              >
                清除
              </Button>
            )}
            {data && <span className="text-brand-charcoal/50">共 {data.total} 笔</span>}
          </form>
        )}
        {loading && <Spinner />}
        {failure && <ErrorNote message={failure} onRetry={reload} />}
        {data && data.rows.length === 0 && modules.length > 0 && (
          <EmptyState title={query ? `找不到「${query}」` : '还没有完成的评估'} />
        )}
        {data && data.rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] text-brand-charcoal/50">
                  <tr>
                    <th className="py-2 pr-3">筛查</th>
                    <th className="py-2 pr-3">姓名</th>
                    <th className="py-2 pr-3">手机</th>
                    <th className="py-2 pr-3">单位</th>
                    <th className="py-2 pr-3">评估时间</th>
                    <th className="py-2 pr-3">主要结论</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-stone/50">
                  {data.rows.map(r => (
                    <tr key={r.id} className={flagged(r) ? 'bg-rose-50' : undefined}>
                      <td className="py-2 pr-3 whitespace-nowrap">{pageOf(r.module).label}</td>
                      <td className="py-2 pr-3 font-bold text-brand-forest">{r.subjectName}</td>
                      <td className="py-2 pr-3">{r.phone ?? ''}</td>
                      <td className="py-2 pr-3">{r.companyName ?? '未归属'}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{when(r.createdAt)}</td>
                      <td className={`py-2 pr-3 ${flagged(r) ? 'font-black text-rose-700' : ''}`}>{r.conclusionTitle}</td>
                      <td className="py-2 text-right">
                        <button type="button" onClick={() => setOpen(r)} className="font-bold text-brand-forest hover:underline">
                          查看报告
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-xs">
                <Button variant="ghost" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
                  上一页
                </Button>
                <span>
                  {data.page} / {pages}（共 {data.total} 笔）
                </span>
                <Button variant="ghost" disabled={data.page >= pages} onClick={() => setPage(data.page + 1)}>
                  下一页
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>
      {isGlobal && <ModuleAccessPanel onError={onError} />}
    </div>
  );
}

/** 全域管理員：每個後台帳號看得到哪些筛查（通用＝全部，以後新加的也看得到）。 */
function ModuleAccessPanel({ onError }: { onError: (view: AdminErrorView) => void }) {
  const load = useCallback(async () => {
    const [{ adminUsers }, access] = await Promise.all([adminApi.adminUsers(), adminApi.adhdAdminModules()]);
    return { adminUsers, access };
  }, []);
  const { data, loading, failure, reload } = useAsyncData(load, [], onError);
  const [saving, setSaving] = useState<number | null>(null);

  const save = async (user: AdminUser, body: { all: true } | { modules: string[] }) => {
    setSaving(user.id);
    try {
      await adminApi.setAdhdAdminModules(user.id, body);
      reload();
    } catch (err) {
      onError(toErrorView(err));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Panel title="后台帐号能看的筛查" description="勾选这个帐号能看哪几项筛查的受评者与报告；「通用」＝全部都看得到，以后新增的筛查也看得到。改了立刻生效。">
      {loading && <Spinner />}
      {failure && <ErrorNote message={failure} onRetry={reload} />}
      {data && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-xs text-brand-charcoal/80">
              <tr>
                <th className="py-2 pr-3">帐号</th>
                <th className="py-2 pr-3">通用</th>
                {data.access.modules.map(m => (
                  <th key={m} className="py-2 pr-3">
                    {ADULT_PAGES[m as AdultModule]?.label ?? m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-stone/50">
              {data.adminUsers.map(u => {
                const a = data.access.accounts.find(x => x.adminUserId === u.id);
                const all = a?.all ?? true;
                const chosen = a?.modules ?? [];
                const busy = saving === u.id;
                return (
                  <tr key={u.id}>
                    <td className="py-2 pr-3">
                      <span className="font-bold text-brand-forest">{u.email}</span>
                      {u.role === 'global_admin' && <span className="ml-1 text-brand-charcoal/80">（全域管理员）</span>}
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`${u.email} 通用`}
                        checked={all}
                        disabled={busy}
                        onChange={e => save(u, e.target.checked ? { all: true } : { modules: chosen })}
                      />
                    </td>
                    {data.access.modules.map(m => (
                      <td key={m} className="py-2 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`${u.email} ${ADULT_PAGES[m as AdultModule]?.label ?? m}`}
                          checked={chosen.includes(m)}
                          disabled={busy || all}
                          onChange={e =>
                            save(u, { modules: e.target.checked ? [...chosen, m] : chosen.filter(x => x !== m) })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
