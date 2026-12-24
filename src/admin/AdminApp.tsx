/**
 * 管理中心的殼 —— 登入、公司切換、分頁切換。
 *
 * 這個檔案刻意只做三件事：拿身分、依身分決定顯示什麼、把錯誤分流。
 * **「誰看得到什麼」的判斷一律來自 `adminView.ts`**，不寫在下面的 JSX 條件裡：
 * 專案沒有 jsdom，寫在這裡的判斷沒有任何一條測試驗得到，而它們錯掉的樣子
 * 恰好都很正常（一個空列表、一個多出來的選單項目）。
 *
 * 與家長端共用同一份部署與資料庫，但工作階段完全分開（不同的 localStorage 鍵、
 * 後端不同的簽章）—— 後台成員在同一台電腦上通常也是家長。
 */
import { lazy, useCallback, useEffect, useState } from 'react';
import { Building2, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  adminApi,
  getAdminToken,
  setAdminToken,
  type AdminCompany,
  type AdminIdentityView,
} from './adminApi';
import {
  allUnitsLabel,
  isAllUnitsView,
  parentPrintIdFromPath,
  parseSwitcherValue,
  resolveScreen,
  scopeKey,
  selectionLabel,
  showCompanySwitcher,
  switcherOptions,
  tabNeedsCompany,
  tabNeedsOneUnit,
  unassignedLabel,
  unitNoun,
  unitsMergedView,
  visibleTabs,
  type AdminErrorView,
  type AdminTabId,
} from './adminView';
import { resolveTab, tabFromSearch, tabHref } from './adminNav';
import { AdminSidebar, AdminTopBar, ScopeSelect, type AdminNavProps, type ScopeSwitch } from './AdminSidebar';
import { PRODUCT } from '../productConfig';
import { isProjectA, type AdminCenterShape } from './companyScope';
import { BeianFooter } from '../components/BeianFooter';
import LazyBoundary from '../components/LazyBoundary';
import { Button, ErrorNote, Field, Spinner, TextInput, toErrorView } from './ui';
import ParentsPanel from './panels/ParentsPanel';
import TrainingPanel from './panels/TrainingPanel';
import SpecialistsPanel from './panels/SpecialistsPanel';
import CompanySettingsPanel from './panels/CompanySettingsPanel';
import CompaniesPanel from './panels/CompaniesPanel';
import AdminUsersPanel from './panels/AdminUsersPanel';
import SummaryPanel from './panels/SummaryPanel';
import ActivitiesPanel from './panels/ActivitiesPanel';
import VideoTaggingPanel from './panels/VideoTaggingPanel';
import HomeMediaPanel from './panels/HomeMediaPanel';
import LegalPanel from './panels/LegalPanel';
import ReferrersPanel from './panels/ReferrersPanel';
import { unitsEnabled } from './units';
import RedeemCodesBlock from './panels/RedeemCodesBlock';
import MyCouponsBlock from './panels/MyCouponsBlock';
import { ReferrerCouponsBlock, useCouponBatches } from './panels/CouponsPanel';
import RevenueSplitPanel from './panels/RevenueSplitPanel';
import ProxyPanel from './panels/ProxyPanel';
import AdminShellV2 from './v2/AdminShellV2';
import OverviewPage from './v2/OverviewPage';
import ParentTab from './v2/ParentTab';
import SearchDialog from './v2/SearchDialog';
import { SHOW_TAB, readShow, withShow } from './v2/show';
import type { OverviewTodoKey } from './overview';
import { useParentRoute, withoutParent } from './v2/parentRoute';
// 成人 ADHD 的受評者列表：只有 adhd 的建置用得到，lazy 讓 A、B 的後台不多載一份。
const AdhdPeoplePanel = lazy(() => import('../adhd/AdhdPeoplePanel'));

/**
 * 列印頁連同整份報告本體（雷達圖、儀表、軌跡圖）另外切一包。
 *
 * 管理中心平常不需要它 —— 只有按下「打印报告」開出來的那個分頁會用到，
 * 而那一頁本來就要重新載入一次。
 */
const ParentReportPrint = lazy(() => import('./panels/ParentReportPrint'));

/**
 * 這個產品有沒有合作公司這回事。**分歧只有一個入口**（`productConfig.ts`），
 * 不在下面的 JSX 裡出現任何 `mode === ...`。
 *
 * 伺服器端有對應的一份，由 `APP_MODE` 決定（見 `server.ts`）。兩邊必須一致：
 * 畫面藏了分頁而路由還在，等於功能還在只是找不到；反過來則是一顆按下去 404
 * 的按鈕。
 */
const BUILD_SHAPE = PRODUCT.adminCenter;

/**
 * `/me` 帶回來的形狀（#89）：A 開了合作公司（伺服器開關 `A_COMPANIES`）時 `multiCompany` 是 true。
 * 讀不懂就照建置期的那一份 —— 寧可少幾個分頁，也不要猜。
 */
function shapeFrom(raw: unknown): AdminCenterShape {
  if (typeof raw !== 'object' || raw === null) return BUILD_SHAPE;
  const r = raw as Record<string, unknown>;
  if (typeof r.multiCompany !== 'boolean') return BUILD_SHAPE;
  return {
    multiCompany: r.multiCompany,
    ...(typeof r.projectA === 'boolean' ? { projectA: r.projectA } : {}),
    // 成人 ADHD 是建置期決定的，伺服器不回這一欄。
    ...(BUILD_SHAPE.adhd ? { adhd: true } : {}),
    // 服務關係開關（#119）：伺服器開著才帶。
    ...(r.serviceRelations === true ? { serviceRelations: true } : {}),
    // 篩查系統的素材與廣告（`B_HOME_MEDIA`，ADR-0024）：伺服器開著才帶。
    ...(r.siteMedia === true ? { siteMedia: true } : {}),
    // 训练情况：伺服器註冊了那幾支（專案 A、`TRAINING_PLAN` 開著）才帶。
    ...(r.trainingStatus === true ? { trainingStatus: true } : {}),
  };
}

/**
 * 後台的入口。`/admin/parents/:id/print` 走列印頁，其餘一律是管理中心本體。
 *
 * 路徑在一次頁面載入中不會改變，因此這個分支不會在兩個元件之間來回切換 ——
 * 兩邊各自有自己的 hook，互不影響。
 *
 * 列印頁**不走管理中心的殼**：它只畫報告本體，沒有頁首、沒有分頁、沒有公司
 * 切換器。那一頁的下一步是列印對話框，紙上不該有導覽列。
 */
export default function AdminApp() {
  const printParentId = parentPrintIdFromPath(window.location.pathname);
  if (printParentId !== null) {
    return (
      <LazyBoundary>
        <ParentReportPrint id={printParentId} />
      </LazyBoundary>
    );
  }
  return <AdminCenter />;
}

const V2 = PRODUCT.features.adminV2;

function AdminCenter() {
  const [identity, setIdentity] = useState<AdminIdentityView | null>(null);
  const [companies, setCompanies] = useState<AdminCompany[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [booting, setBooting] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  // 分頁記在網址上（`/admin?tab=…`）。這裡存的是網址寫的字，看不看得到由下面的 `resolveTab` 決定。
  const [requestedTab, setRequestedTab] = useState(() => tabFromSearch(window.location.search));
  const [switching, setSwitching] = useState(false);
  const [shape, setShape] = useState<AdminCenterShape>(BUILD_SHAPE);
  // 新版後台（`VITE_ADMIN_V2`）：家長詳情是一頁，寫在網址上（`&parent=12&part=t1`）。
  const parentRoute = useParentRoute();
  const [searching, setSearching] = useState(false);

  const boot = useCallback(async () => {
    if (!getAdminToken()) {
      setIdentity(null);
      setBooting(false);
      return;
    }
    try {
      const result = await adminApi.me();
      const nextShape = shapeFrom(result.shape);
      // 新版後台登入後先看全部單位（ADR-0025）；選不成就照舊請他先選一個。
      const all = V2 && !nextShape.adhd && nextShape.multiCompany && result.identity.role === 'global_admin' && result.identity.selection === null
        ? await adminApi.selectCompany('all').catch(() => null)
        : null;
      setShape(nextShape);
      setIdentity(all?.identity ?? result.identity);
      setCompanies(result.companies);
      setUnavailable(false);
    } catch (err) {
      const view = toErrorView(err);
      if (view.action === 'unavailable') setUnavailable(true);
      else {
        // 開機時的任何其他失敗都當作「這顆 token 用不了」。留著它只會讓
        // 每一支後續請求都用同一個壞掉的身分再失敗一次。
        setAdminToken(null);
        setIdentity(null);
        if (view.action === 'relogin') setNotice(view.message);
      }
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  // 「后台帐号」併進「合作单位」（建置期 `VITE_ADMIN_UNITS_MERGED`，只在 A 開了合作單位時）。
  const unitsMerged = unitsMergedView(PRODUCT.features.adminUnitsMerged, shape);
  const tabs = identity ? visibleTabs(identity, shape, { unitsMerged, overview: V2 }) : [];
  const activeTab = resolveTab(requestedTab, tabs);
  const activeLabel = tabs.find(t => t.id === activeTab)?.label;

  useEffect(() => {
    // 分頁名稱放前面：同時開好幾頁時，瀏覽器的分頁標籤只看得到前幾個字。
    document.title = [activeLabel, PRODUCT.brand.adminCenterName].filter(Boolean).join(' - ');
  }, [activeLabel]);

  useEffect(() => {
    const onPopState = () => setRequestedTab(tabFromSearch(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // 網址寫了一個看不到的分頁（打錯、別的帳號留下的連結）：畫面已經退回第一頁，網址也跟著改，不留一筆返回紀錄。
  useEffect(() => {
    if (!identity || requestedTab === null || requestedTab === activeTab) return;
    window.history.replaceState(null, '', tabHref(window.location, activeTab));
    setRequestedTab(activeTab);
  }, [identity, requestedTab, activeTab]);

  function selectTab(next: AdminTabId) {
    if (next !== activeTab || parentRoute.parentId !== null) {
      window.history.pushState(null, '', tabHref(withoutParent(window.location), next));
      setRequestedTab(next);
      if (parentRoute.parentId !== null) parentRoute.leave();
    }
    window.scrollTo(0, 0);
  }

  /** 总览、搜尋裡點一位：直接到詳情，返回鍵回到原來那一頁。 */
  function openParentIn(tab: 'parents' | 'training', id: number) {
    setSearching(false);
    parentRoute.jumpTo(tabHref(withoutParent(window.location), tab), id);
    setRequestedTab(tab);
  }

  /** 总览的「看全部」：到那一頁、篩好。 */
  function openShow(key: OverviewTodoKey) {
    window.history.pushState(null, '', withShow(tabHref(withoutParent(window.location), SHOW_TAB[key]), key));
    setRequestedTab(SHOW_TAB[key]);
    window.scrollTo(0, 0);
  }

  /** 分頁把處理不了的錯誤丟上來 —— 401 與 503 不該由分頁自己畫一個紅框。 */
  const handleError = useCallback(
    (view: AdminErrorView) => {
      setNotice(view.message);
      if (view.action === 'unavailable') setUnavailable(true);
      if (view.action === 'relogin') {
        setAdminToken(null);
        setIdentity(null);
      }
      // 畫面以為選好了、後端說沒有 —— 以後端為準，重新取一次身分。
      if (view.action === 'select_company') void boot();
    },
    [boot]
  );

  // 「兑换码与优惠券」分頁的優惠券批次（2026-11-24：優惠券併進推薦人清單）：整頁只讀一次，每位推薦人那一列依 referrerId 分。
  // 只有全域管理員在那一頁時才打網路（hook 要在下面的提早 return 之前）。
  const couponState = useCouponBatches(identity?.role === 'global_admin' && activeTab === 'referrers', handleError);

  async function switchScope(value: string): Promise<boolean> {
    const selection = parseSwitcherValue(value);
    if (!selection) return false;
    setSwitching(true);
    setNotice(null);
    try {
      // token 由 adminApi 自己輪替 —— 這裡拿到的 identity 與新 token 是同一個視野。
      const result = await adminApi.selectCompany(selection);
      if (parentRoute.parentId !== null) parentRoute.leave();
      setIdentity(result.identity);
      return true;
    } catch (err) {
      handleError(toErrorView(err));
      return false;
    } finally {
      setSwitching(false);
    }
  }

  function retryBoot() {
    setBooting(true);
    // 先清掉才看得到重試的結果 —— boot() 只在成功時清它，失敗會再設回來。
    setUnavailable(false);
    setNotice(null);
    void boot();
  }

  function signOut() {
    setAdminToken(null);
    setIdentity(null);
    setCompanies([]);
    setNotice(null);
    setSearching(false);
    // 下一個登入的人從自己的第一頁開始，不接著看上一個人停的那一頁。
    window.history.replaceState(null, '', tabHref(withoutParent(window.location), null));
    parentRoute.leave();
    setRequestedTab(null);
  }

  if (booting) {
    return (
      <Shell>
        <Spinner label="正在确认登入状态…" />
      </Shell>
    );
  }

  const screen = resolveScreen({ identity, unavailable, shape: shape });

  if (screen.kind === 'unavailable') {
    return (
      <Shell>
        <div className="rounded-3xl border border-brand-stone bg-white p-8 text-center">
          <ShieldAlert size={28} className="mx-auto text-amber-500" />
          <p className="mt-3 text-xs font-bold text-brand-forest">管理中心当前不可用</p>
          <p className="mx-auto mt-2 max-w-md text-[11px] leading-relaxed text-brand-charcoal/60">
            后台需要数据库与 SESSION_SECRET。这个部署缺少其中之一，因此没有任何后台资料可以读取。
            这不是登入问题，重新登入不会有帮助——请联系部署维运人员。
          </p>
          {/*
            必须有一条出路。资料库短暂断线是常见情况，而这个画面既不显示 header
            也没有登出，少了这颗按钮就只能靠使用者自己想到按 F5。
          */}
          <Button variant="ghost" className="mt-4" onClick={retryBoot}>
            <RefreshCw size={12} />
            重试
          </Button>
        </div>
      </Shell>
    );
  }

  if (screen.kind === 'login') {
    return (
      <Shell>
        <LoginForm
          notice={notice}
          onError={handleError}
          onSuccess={() => {
            setNotice(null);
            setBooting(true);
            void boot();
          }}
        />
      </Shell>
    );
  }

  // screen 是 needs_company 或 ready，兩者都已經有身分。
  const current = identity!;
  // ADR-0020：A 開了合作單位就叫「单位」；B 一個字都不變。
  const unitWord = unitsEnabled(shape) ? '单位' : '公司';
  // 成人篩查沒有家長：做評估的是受評者本人。
  const personWord = shape.adhd ? '受评者' : '家长';
  const unassignedHint = shape.serviceRelations
    ? '那些是现在没有由任何合作单位服务的家长'
    : `那些是没有从合作${unitWord}连结进站的${personWord}`;

  // 「全部单位」：每一位要寫得出是哪個單位的。
  const allUnits = isAllUnitsView(current);
  const unitName = allUnits
    ? (id: number | null) => (id === null ? unassignedLabel(shape).replace(/的?家长$/, '') : companies.find(c => c.id === id)?.name ?? `${unitWord} #${id}`)
    : undefined;
  const pickFirst = screen.kind === 'needs_company' ? tabNeedsCompany(activeTab) : allUnits && tabNeedsOneUnit(activeTab);
  const canSearch = V2 && !shape.adhd && screen.kind === 'ready';

  const parentTab = V2 && !shape.adhd && (activeTab === 'parents' || activeTab === 'training');

  const scope: ScopeSwitch | undefined = showCompanySwitcher(current, shape)
    ? {
        value: scopeValue(current),
        placeholder: `选择要查看的合作${unitWord}`,
        options: switcherOptions(companies, shape, { all: V2 && !shape.adhd }),
        busy: switching,
        onChange: value => void switchScope(value),
      }
    : undefined;

  return (
    <Shell
      nav={{
        centerName: PRODUCT.brand.adminCenterName,
        email: current.email,
        scopeLabel: selectionLabel(current, companies, shape),
        scope,
        // 尚未選定公司時**選單照樣顯示**。全域的分頁（合作公司、後台帳號、跨公司彙總、活動庫）一位家長的
        // 資料都不回，後端也不要求選定 —— 把它們一起藏起來，維護活動的人得先隨便挑一家合作公司才進得去，
        // 而那一下會在切換紀錄裡留下一筆他其實沒有要看的公司。
        tabs,
        shape,
        activeTab,
        onSelect: selectTab,
        onSignOut: signOut,
      }}
      detailOpen={parentTab && parentRoute.parentId !== null}
      onSearch={canSearch ? () => setSearching(true) : undefined}
    >
      {searching && canSearch && (
        <SearchDialog
          scopeLabel={selectionLabel(current, companies, shape)}
          scopeId={scopeKey(current, shape)}
          unitNoun={showCompanySwitcher(current, shape) ? unitNoun(shape) : undefined}
          searchAll={scope && !allUnits ? { label: `在${allUnitsLabel(shape)}里找`, onClick: () => void switchScope('all') } : undefined}
          unitName={unitName}
          onOpenParent={id => openParentIn('parents', id)}
          onOpenUnit={id => {
            void switchScope(`company:${id}`).then(ok => {
              if (!ok) return;
              setSearching(false);
              selectTab('parents');
            });
          }}
          onError={handleError}
          onClose={() => setSearching(false)}
        />
      )}
      {notice && (
        <div className="mb-4">
          <ErrorNote message={notice} />
        </div>
      )}

      {pickFirst ? (
        <div className="rounded-3xl border border-brand-stone bg-white p-8 text-center">
          <Building2 size={26} className="mx-auto text-brand-moss" />
          <p className="mt-3 text-xs font-bold text-brand-forest">请先选定要查看的合作{unitWord}</p>
          {allUnits ? (
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-brand-charcoal/80">这一页的资料属于某一个{unitWord}，不能一次看全部。</p>
          ) : (
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-brand-charcoal/80">
            全域管理员没有「同时看全部{unitWord}」这个状态。请选定一{unitWord === '单位' ? '个' : '家'}合作{unitWord}，或选择「{unassignedLabel(shape)}」——{unassignedHint}。
            <br />
            每一次切换都会被记录下来。
          </p>
          )}
          {scope && <div className="mx-auto mt-4 max-w-xs text-left"><ScopeSelect scope={scope} /></div>}
        </div>
      ) : (
        // key 讓分頁在切換視野時整個重掛。沿用舊 state 會把上一家公司的家長
        // 留在畫面上直到新請求回來，而那不是閃爍，是外洩。
        <div key={scopeKey(current, shape)}>
          {activeTab === 'parents' && shape.adhd && (
            <LazyBoundary>
              <AdhdPeoplePanel onError={handleError} isGlobal={current.role === 'global_admin'} />
            </LazyBoundary>
          )}
          {activeTab === 'overview' && (
            <OverviewPage onError={handleError} onOpenParent={openParentIn} onShowAll={openShow} onOpenList={() => selectTab('parents')} unitName={unitName} />
          )}
          {parentTab && (
            <ParentTab
              key={activeTab}
              tab={activeTab as 'parents' | 'training'}
              route={parentRoute}
              onError={handleError}
              canInvite={current.role === 'global_admin' && PRODUCT.features.handoff === 'send'}
              showSource={PRODUCT.features.handoff === 'receive' && current.role !== 'referrer'}
              readOnly={current.role === 'referrer'}
              serviceRelations={shape.serviceRelations === true}
              canRemoveRelation={current.role === 'global_admin'}
              showTraining={isProjectA(shape) && shape.trainingStatus === true}
              unitName={unitName}
              unitNoun={unitNoun(shape)}
              show={readShow(window.location.search)}
            />
          )}
          {activeTab === 'parents' && !shape.adhd && !parentTab && (
            // B→A 交接的邀請簡訊（ADR-0009）只有專案 B 的全域管理員發得了，合作公司帳號看不到。
            <ParentsPanel
              onError={handleError}
              canInvite={current.role === 'global_admin' && PRODUCT.features.handoff === 'send'}
              showSource={PRODUCT.features.handoff === 'receive' && current.role !== 'referrer'}
              readOnly={current.role === 'referrer'}
              serviceRelations={shape.serviceRelations === true}
              canRemoveRelation={current.role === 'global_admin'}
              showTraining={isProjectA(shape) && shape.trainingStatus === true}
            />
          )}
          {activeTab === 'training' && !parentTab && (
            <TrainingPanel
              onError={handleError}
              readOnly={current.role === 'referrer'}
              serviceRelations={shape.serviceRelations === true}
              canRemoveRelation={current.role === 'global_admin'}
            />
          )}
          {activeTab === 'specialists' && <SpecialistsPanel onError={handleError} />}
          {activeTab === 'company' && <CompanySettingsPanel onError={handleError} unassignedName={unassignedLabel(shape)} unitWord={unitWord} adult={shape.adhd === true} />}
          {activeTab === 'companies' && (
            <CompaniesPanel onError={handleError} onChanged={boot} units={unitsEnabled(shape)} mergedAccounts={unitsMerged} serviceRelations={shape.serviceRelations === true} />
          )}
          {activeTab === 'adminUsers' && <AdminUsersPanel onError={handleError} companies={companies} units={unitsEnabled(shape)} />}
          {activeTab === 'summary' && <SummaryPanel onError={handleError} unitWord={unitWord} unassignedName={unitsEnabled(shape) ? unassignedLabel(shape) : undefined} />}
          {activeTab === 'activities' && <ActivitiesPanel onError={handleError} />}
          {activeTab === 'videos' && <VideoTaggingPanel onError={handleError} />}
          {activeTab === 'homeMedia' && <HomeMediaPanel onError={handleError} companies={companies} screening={!isProjectA(shape)} />}
          {activeTab === 'legal' && <LegalPanel onError={handleError} />}
          {/* 兌換碼與優惠券（2026-11-10 使用者：合成一個分頁；2026-11-24：優惠券併進推薦人清單，每一列各自產兌換碼與優惠券）。 */}
          {activeTab === 'referrers' && (
            <div className="space-y-10">
              <div className="rounded-xl border border-stone-200 bg-stone-50 px-5 py-4 text-sm leading-relaxed text-stone-700">
                <p className="mb-2 font-bold text-stone-900">
                  {unitsMerged
                    ? `推荐人（治疗师）在「合作单位」那一页建立。这一页在每位推荐人底下产生${couponState.off ? '兑换码：' : '两样东西，用途不同：'}`
                    : couponState.off ? '推荐人与兑换码：' : '这一页有两样东西，用途不同：'}
                </p>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <span className="font-bold text-stone-900">兑换码（VIP 兑换）</span>：{unitsMerged
                      ? '按推荐人那一列的「兑换码」产生。'
                      : unitsEnabled(shape)
                        ? '开推荐人（治疗师）帐号，每位推荐人隶属一个合作单位；在每位推荐人底下产生兑换码。'
                        : '开渠道商、治疗师的推荐人帐号；在每位推荐人底下产生兑换码。'}
                    家长在「线上家庭个性化训练」方案页点「VIP 兑换」输入，<span className="font-bold">直接开通线上家庭训练</span>（1／3／6／12 个月），不用付钱。
                  </li>
                  {!couponState.off && (
                    <li>
                      <span className="font-bold text-stone-900">优惠券</span>：按推荐人那一列的「优惠券」产生。深度评估的折扣码，家长在报告上「深度评估」价钱下面输入，
                      <span className="font-bold">深度评估照折后价付款</span>（预设半价）；每位家长只能用一张，不开通线上家庭训练。
                      家长用了谁的券，就跟兑换码一样挂到谁名下。
                    </li>
                  )}
                </ul>
              </div>
              <ReferrersPanel
                onError={handleError}
                companies={companies}
                units={unitsEnabled(shape)}
                serviceRelations={shape.serviceRelations === true}
                showCreate={!unitsMerged}
                renderCodes={r => <RedeemCodesBlock referrerId={r.id} onError={handleError} />}
                renderCoupons={couponState.off ? undefined : r => <ReferrerCouponsBlock referrer={r} state={couponState} onError={handleError} />}
              />
              {/* 單位層的碼（#124，服務關係開關開著）：不指定推薦人，給單位管理者代填、發給本單位用。 */}
              {shape.serviceRelations && <UnitCodesSection companies={companies.filter(c => c.active)} onError={handleError} />}
            </div>
          )}
          {activeTab === 'revenueSplit' && <RevenueSplitPanel onError={handleError} />}
          {/* 推薦人與單位管理者自己的優惠券（2026-11-25）：放在兌換碼下面，只讀；T2_COUPON 關著整塊不畫。 */}
          {activeTab === 'myCodes' && (
            <div className="space-y-8">
              <RedeemCodesBlock referrerId={null} onError={handleError} />
              <MyCouponsBlock unit={false} onError={handleError} />
            </div>
          )}
          {activeTab === 'unitCodes' && (
            <div className="space-y-8">
              <RedeemCodesBlock referrerId={null} unitId="mine" onError={handleError} />
              <MyCouponsBlock unit onError={handleError} />
            </div>
          )}
          {activeTab === 'proxy' && <ProxyPanel onError={handleError} />}
        </div>
      )}
    </Shell>
  );
}

/** 下拉目前該選到哪一項。未選定時是空字串，讓那個 disabled 的提示項顯示出來。 */
function scopeValue(identity: AdminIdentityView): string {
  if (identity.role !== 'global_admin' || identity.selection === null) return '';
  return identity.selection.kind === 'company' ? `company:${identity.selection.companyId}` : identity.selection.kind;
}

/** `nav` 給了才有導覽：載入中、不可用、登入這三個畫面沒有。內容上限 1680px：超寬螢幕上一列拉太長會對不到同一行。 */
function Shell({ nav, detailOpen = false, onSearch, children }: { nav?: AdminNavProps; detailOpen?: boolean; onSearch?: () => void; children: React.ReactNode }) {
  if (V2 && nav) return <AdminShellV2 nav={nav} detailOpen={detailOpen} onSearch={onSearch} footer={<BeianFooter />}>{children}</AdminShellV2>;
  const width = nav ? 'max-w-[1680px]' : 'mx-auto max-w-6xl';
  const page = (
    <div className={`min-w-0 flex-1 px-4 py-6 sm:px-6 ${nav ? '' : 'sm:py-8'}`}>
      <main className={width}>{children}</main>
      {/*
        備案號。後台走 `/admin`，是 `main.tsx` 分出去的另一棵樹，家長端 `App.tsx`
        的頁尾覆蓋不到它 —— 在此之前 `/admin` 底下每一頁都沒有備案號。

        規定認的是**網域**，不是「哪些頁面算對外」：`/admin` 與家長端同一個
        網域、同一份備案，抽查時它就是這個站的一頁。

        放在 Shell 而不是各個畫面裡：Shell 包住了 AdminApp 全部四個分支
        （載入中、錯誤、登入、主畫面），加在這裡才是「後台每一頁都有」。
      */}
      <div className={`${width} pt-8 text-center text-xs text-brand-charcoal/60`}>
        <BeianFooter />
      </div>
    </div>
  );
  if (!nav) return <div className="min-h-screen bg-brand-cream">{page}</div>;
  return (
    <div className="min-h-screen bg-brand-cream lg:flex">
      <AdminTopBar {...nav} />
      <AdminSidebar {...nav} />
      {page}
    </div>
  );
}

function LoginForm({
  notice,
  onError,
  onSuccess,
}: {
  notice: string | null;
  onError: (view: AdminErrorView) => void;
  onSuccess: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      // token 由 adminApi 存下來，這裡不碰 localStorage。
      await adminApi.login(email.trim(), password);
      onSuccess();
    } catch (err) {
      const view = toErrorView(err);
      // 密碼錯誤（後端不帶 code 的 401）留在表單旁邊。但資料庫沒設定的 503
      // 要往上送 —— 那不是打錯密碼，再試一百次也一樣，畫面必須說出這件事。
      if (view.action === 'none') setFailure(view.message);
      else onError(view);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm pt-10">
      <div className="rounded-3xl border border-brand-stone bg-white p-6">
        <h1 className="text-sm font-bold text-brand-forest">{PRODUCT.brand.adminCenterName}</h1>
        <p className="mt-1 text-[11px] leading-relaxed text-brand-charcoal/50">
          这是给合作公司与系统管理员使用的后台，与{BUILD_SHAPE.adhd ? '受评者端' : '家长端'}是两个各自独立的登入。
        </p>

        {notice && (
          <div className="mt-4">
            <ErrorNote message={notice} />
          </div>
        )}

        <form onSubmit={submit} className="mt-4 space-y-3">
          <Field label="信箱">
            <TextInput
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </Field>
          <Field label="密码">
            <TextInput
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </Field>

          {failure && <ErrorNote message={failure} />}

          <Button type="submit" busy={busy} className="w-full">
            登入
          </Button>
        </form>

        <p className="mt-4 text-[10px] leading-relaxed text-brand-charcoal/40">
          后台没有预设帐号，也没有自助注册。需要开通请联系系统管理员。
        </p>
      </div>
    </div>
  );
}

/** 全域管理員替一個合作單位產碼（#124）：選單位，底下是那個單位的碼。 */
function UnitCodesSection({ companies, onError }: { companies: AdminCompany[]; onError: (view: AdminErrorView) => void }) {
  const [unitId, setUnitId] = useState<number | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-brand-forest">单位层兑换码</span>
        <select
          aria-label="合作单位"
          className="rounded-xl border border-brand-stone px-3 py-2"
          value={unitId ?? ''}
          onChange={e => setUnitId(e.target.value === '' ? null : Number(e.target.value))}
        >
          <option value="">选一个合作单位</option>
          {companies.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="text-brand-charcoal/60">不指定推荐人；单位管理者代填、发给本单位的家长用，佣金全部算单位。</span>
      </div>
      {unitId !== null && <RedeemCodesBlock key={unitId} referrerId={null} unitId={unitId} onError={onError} />}
    </div>
  );
}
