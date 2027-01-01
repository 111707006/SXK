/**
 * 成人篩查平台（`VITE_APP_MODE=adhd`）的受評者端外殼：登入（沿用 B 的 `AuthScreen`，`?c=` 照舊）、歷次結果、
 * 開始新的評估。作答與報告不在這裡 —— 是客戶的 HTML，一個模組一份（`ADULT_PAGES`：成人 ADHD 在 `/assess/`、
 * 成人心理在 `/psych/`，2026-12-02）。
 * 設計：`docs/specs/adhd-product-design.md` 第 2.2 節。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardList, FileText, LogOut, Plus } from 'lucide-react';
import AuthScreen from '../components/AuthScreen';
import { BrandMark } from '../components/BrandMark';
import { BeianFooter } from '../components/BeianFooter';
import SsoConsent from './SsoConsent';
import { readSsoLink } from '../sso/link';
import { acceptSso, redeemSso, SSO_COPY, type SsoOutcome } from '../sso/ssoClient';
import { ADULT_MODULES, ADULT_PAGES, ASSESS_PATH, CHILD_MODULE_OF, CHILD_MODULES, ageModuleForHost, moduleForHost, type AdultModule } from './page';

/** 這幾個鍵 `bridge.js` 也用（`test/adhdShell.structure.test.ts` 比對兩邊一致）。 */
export const USER_TOKEN_KEY = 'senxinkang_token';
export const IDENTITY_KEY = 'senxinkang_user_email';
export const DRAFT_PREFIX = 'ADHD_SCREEN_LOCAL_V15:';
export const OWNER_KEY = 'sxk_adhd_owner';
export const CASE_KEY = 'sxk_adhd_case';

interface ListItem {
  id: number;
  module: string;
  subjectName: string;
  conclusionTitle: string;
  createdAt: string;
  updatedAt: string;
}

/** 登入後要回去的地方：只收各模組頁面底下（不做開放轉址）。 */
export function safeNext(search: string): string | null {
  const next = new URLSearchParams(search).get('next');
  if (!next || next.includes('//') || next.includes('\\')) return null;
  return Object.values(ADULT_PAGES).some(p => next.startsWith(p.path)) ? next : null;
}

/** 一筆結果開哪一頁看（舊資料沒有模組＝ADHD）。 */
function pageOf(module: string) {
  return ADULT_PAGES[(Object.hasOwn(ADULT_PAGES, module) ? module : 'adhd') as AdultModule];
}

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

/** 登出：通行證與這台裝置上的本機草稿一起清掉（合作單位的共用平板）。 */
function clearSession() {
  try {
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      // 兒少頁的本機紀錄（`childBridge.js` 的 LOCAL_PREFIXES 與 OWNER_KEY）也一起清。
      const child = k.startsWith('sxk.family.') || k.startsWith('sxk.channel.') || k.startsWith('sxk.clinic.') || k === 'sxk_child_owner';
      if (child || k.startsWith(DRAFT_PREFIX) || k === OWNER_KEY || k === CASE_KEY) drop.push(k);
    }
    drop.forEach(k => localStorage.removeItem(k));
    localStorage.removeItem(USER_TOKEN_KEY);
    localStorage.removeItem(IDENTITY_KEY);
  } catch {
    /* 存取不了就算了，下一次 bridge 換人時也會清 */
  }
}

/** 通行證裡的帳號 id（同 `bridge.js` 的 `uidOf`）：只拿來看是不是換了人，不當身分驗證。 */
export function uidOf(token: string): string {
  try {
    return String(JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).uid || '');
  } catch {
    return '';
  }
}

/** 登入：這台裝置上原本是別的帳號就先照登出清一次（通行證、上一位的本機草稿），再記新的。 */
function storeSession(token: string, phone: string) {
  const previous = read(USER_TOKEN_KEY);
  if (previous && uidOf(previous) !== uidOf(token)) clearSession();
  try {
    localStorage.setItem(USER_TOKEN_KEY, token);
    localStorage.setItem(IDENTITY_KEY, phone);
  } catch {
    /* 沒有本機儲存：這一頁照樣能看，作答頁會再要求登入 */
  }
}

/** 跨站免重新登入的落地（`/sso#code=…`）：問伺服器 → 登入，或先勾條款（第一次來）。 */
type SsoStage = { step: 'redeeming' } | { step: 'consent'; phoneMasked: string; pending: string; busy: boolean; error: string | null };

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** 總入口的名字（`arscreen.cn`、本機）。 */
export const PLATFORM_TITLE = '成人筛查平台';

/**
 * ADHD 入口先選「儿少／成人」（使用者 2026-12-13：之後要加兒少 ADHD）。**建置期開關** `VITE_ADHD_AGE_HOME=1` 才出現，
 * 只在 `adhd.` 子網域。選哪一個記在這個分頁（sessionStorage）：之後登入、卡片、我的結果都只列那一個
 * （兒少＝`ADULT_PAGES.child`，一樣要登入、結果存在帳號裡、後台看得到）。開關關著時兒少的卡哪裡都不出現。
 */
const AGE_HOME = import.meta.env.VITE_ADHD_AGE_HOME === '1';
export const AGE_GROUP_KEY = 'sxk_adhd_age_group';
export const AGE_HOME_TITLE = 'ADHD注意力与执行功能筛查';

/**
 * 選擇頁的標題與兩張卡的說明，每個有兒少版的子網域一組（`psy.` 2026-12-17 加：情緒行為篩查的兒少版）。
 * 「儿少」那張卡不另外給（`child`）就寫兒少那一版的名字。
 *
 * 客戶 2026-12-21（第二輪）：`adhd.` 的成人卡寫全名（＝成人 ADHD 模組的 title）；`psy.` 兩張卡都只寫「情绪行为综合筛查」——
 * 卡上已經有「儿少／成人」，不再括號寫哪一版。
 */
const AGE_HOME_COPY: Partial<Record<AdultModule, { title: string; adult: string; child?: string }>> = {
  adhd: { title: AGE_HOME_TITLE, adult: ADULT_PAGES.adhd.title },
  psych: { title: '情绪行为综合筛查', adult: '情绪行为综合筛查', child: '情绪行为综合筛查' },
};

type AgeGroup = 'adult' | 'child';

function readGroup(): AgeGroup | null {
  try {
    const v = sessionStorage.getItem(AGE_GROUP_KEY);
    return v === 'adult' || v === 'child' ? v : null;
  } catch {
    return null;
  }
}

function writeGroup(group: AgeGroup | null) {
  try {
    if (group) sessionStorage.setItem(AGE_GROUP_KEY, group);
    else sessionStorage.removeItem(AGE_GROUP_KEY);
  } catch {
    /* 記不住就每次進站再選一次 */
  }
}

/**
 * 選擇頁兩張卡右邊的圖（客戶 2026-12-21：「白底加个图，白渐层到图」）。靜態檔在 `public/age/`，`adhd.`、`psy.` 共用同兩張。
 * 兒少那一張取自客戶兒少頁內嵌的插圖；成人那一張之後才補 —— 檔案不在（404）或載不出來就不畫，卡片是原本的白底。
 */
export const AGE_ART: Record<AgeGroup, string> = { child: '/age/child.jpg', adult: '/age/adult.jpg' };

function AgeCard({ group, name, desc, onPick }: { group: AgeGroup; name: string; desc: string; onPick: (group: AgeGroup) => void }) {
  // 載好才顯示、載不出來就拿掉：不會閃一下破圖的圖示。
  const [art, setArt] = useState<'loading' | 'ready' | 'missing'>('loading');
  return (
    <button
      type="button"
      onClick={() => onPick(group)}
      className="relative isolate overflow-hidden w-full min-h-32 rounded-3xl border bg-white border-brand-forest/40 text-left cursor-pointer transition-shadow hover:border-brand-forest hover:shadow-lg hover:shadow-brand-forest/10"
    >
      {art !== 'missing' && (
        <span aria-hidden="true" className={`absolute inset-y-0 right-0 w-[62%] -z-10 transition-opacity duration-300 ${art === 'ready' ? 'opacity-100' : 'opacity-0'}`}>
          <img
            src={AGE_ART[group]}
            alt=""
            onLoad={() => setArt('ready')}
            onError={() => setArt('missing')}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          {/* 白 → 透明：字那一邊是白底，往右淡進圖裡。左邊多蓋 1px，圖的邊不會露出一條線。 */}
          <span className="absolute -inset-px bg-gradient-to-r from-white from-5% via-white/70 via-40% to-transparent to-80%" />
        </span>
      )}
      <span className="flex min-h-32 w-[62%] flex-col justify-center gap-1 p-6 pr-0">
        <span className="block text-xl font-black text-brand-forest">{name}</span>
        <span className="block text-xs leading-relaxed text-brand-charcoal/80 text-balance">{desc}</span>
      </span>
    </button>
  );
}

function AgeHome({ host, notice, onPick }: { host: AdultModule; notice: string | null; onPick: (group: AgeGroup) => void }) {
  const copy = AGE_HOME_COPY[host] ?? AGE_HOME_COPY.adhd!;
  const childModule = CHILD_MODULE_OF[host] ?? 'child';
  return (
    <div className="min-h-screen bg-brand-cream/40 flex flex-col items-center justify-center gap-5 p-4 text-brand-charcoal">
      <h1 className="text-lg font-black text-brand-forest text-center">{copy.title}</h1>
      <p className="text-xs text-brand-charcoal/70">请选择要做的筛查</p>
      {notice && <SsoNotice text={notice} />}
      <div className="w-full max-w-md grid gap-3">
        <AgeCard group="child" name="儿少" desc={copy.child ?? ADULT_PAGES[childModule].title} onPick={onPick} />
        <AgeCard group="adult" name="成人" desc={copy.adult} onPick={onPick} />
      </div>
      <BeianFooter />
    </div>
  );
}

/** 帶過來沒成時那一句（選擇頁、登入頁、已登入的首頁都可能是接著看到的那一頁）。 */
function SsoNotice({ text }: { text: string }) {
  return (
    <p id="sso-notice" role="status" className="w-full max-w-md mx-auto rounded-2xl border border-brand-stone bg-white px-4 py-3 text-xs font-bold leading-relaxed text-brand-charcoal">
      {text}
    </p>
  );
}

export default function AdhdShell() {
  // 子網域只顯示一個模組（`moduleForHost`）；總入口全部都列。
  const hostModule = moduleForHost(window.location.hostname);
  /** 這個入口要先選「儿少／成人」。網址已經指定了哪一份（`adhd-child.` 那四個）就不選。 */
  const childModule = hostModule ? CHILD_MODULE_OF[hostModule] : undefined;
  const ageHome = AGE_HOME && !ageModuleForHost(window.location.hostname) && !!hostModule && !!childModule && !!AGE_HOME_COPY[hostModule];
  // 開頁那一刻讀一次：從家庭評估與訓練平台帶登入過來的（`/sso#code=…`）。
  const [ssoLink] = useState(() => readSsoLink(window.location.pathname, window.location.hash));
  const [sso, setSso] = useState<SsoStage | null>(() => (ssoLink ? { step: 'redeeming' } : null));
  const [notice, setNotice] = useState<string | null>(null);
  const ssoStartedRef = useRef(false);
  // 從作答頁被轉回來登入（`?next=`）的人已經選過了，不再問（從兒少頁來的算選了兒少）。
  // 帶登入過來的一律從選擇頁開始，不沿用這個分頁上次選的（微信裡是同一個分頁）。
  const [group, setGroup] = useState<AgeGroup | null>(() => {
    if (!ageHome) return 'adult';
    const next = safeNext(window.location.search);
    if (next) return childModule && next.startsWith(ADULT_PAGES[childModule].path) ? 'child' : 'adult';
    return ssoLink ? null : readGroup();
  });
  const shown: readonly AdultModule[] = ageHome && hostModule && childModule
    ? [group === 'child' ? childModule : hostModule]
    : hostModule
      ? [hostModule]
      : ADULT_MODULES.filter(m => AGE_HOME || !CHILD_MODULES.includes(m));
  // 子網域叫那一項筛查的名字；總入口叫平台（2026-12-02）。
  const title = hostModule ? ADULT_PAGES[shown[0]].title : PLATFORM_TITLE;
  const [token, setToken] = useState<string | null>(() => read(USER_TOKEN_KEY));
  const [identity, setIdentity] = useState<string | null>(() => read(IDENTITY_KEY));
  const [allItems, setItems] = useState<ListItem[] | null>(null);
  // 子網域只列那一個模組的結果（同一個帳號在總入口看得到全部）。
  const items = allItems && allItems.filter(it => (shown as readonly string[]).includes(pageOf(it.module).module));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = group ? title : (hostModule && AGE_HOME_COPY[hostModule]?.title) || AGE_HOME_TITLE;
  }, [title, group, hostModule]);

  const logout = useCallback(() => {
    clearSession();
    setToken(null);
    setIdentity(null);
    setItems(null);
  }, []);

  // 帶登入過來還沒有結果之前不讀：這時手上的是上一個帳號的通行證，讀到 401 還會把剛換到的一起清掉。
  const landing = sso !== null;
  useEffect(() => {
    if (!token || landing) return;
    let alive = true;
    setError(null);
    fetch('/api/adhd/assessments', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then(async r => {
        if (r.status === 401) {
          if (alive) {
            logout();
            setNotice(n => n && SSO_COPY.failed);
          }
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const body = await r.json();
        if (alive) setItems(body.assessments ?? []);
      })
      .catch(() => alive && setError('读取失败，请稍后刷新再试。'));
    return () => {
      alive = false;
    };
  }, [token, landing, logout]);

  /** 頁首的「退出登录」，與同意頁的「用其他手机号登录」（原本登入著的帳號也不是他要的那一個）。 */
  const logoutToLogin = () => {
    logout();
    setNotice(null);
    setSso(null);
  };

  /** 兌換或同意之後的結果。失敗時這台裝置上原本登入著的帳號照舊，但要說清楚現在看到的是誰的。 */
  const applySso = (out: SsoOutcome) => {
    if (out.kind === 'login') {
      storeSession(out.token, out.phone);
      setItems(null);
      setToken(out.token);
      setIdentity(out.phone);
      setSso(null);
    } else if (out.kind === 'consent') {
      setSso({ step: 'consent', phoneMasked: out.phoneMasked, pending: out.pending, busy: false, error: null });
    } else {
      setNotice(read(USER_TOKEN_KEY) ? SSO_COPY.failedKeepLogin : SSO_COPY.failed);
      setSso(null);
    }
  };

  useEffect(() => {
    // 碼只能用一次：StrictMode 會跑兩次 effect，第二次會把剛換到的當成失敗。
    if (!ssoLink || ssoStartedRef.current) return;
    ssoStartedRef.current = true;
    // 碼不留在網址列、瀏覽紀錄裡（還要用的那一份在 state 裡）。
    window.history.replaceState(null, '', '/');
    writeGroup(null);
    void redeemSso(ssoLink.code).then(applySso);
  }, []);

  const acceptConsent = async () => {
    if (sso?.step !== 'consent' || sso.busy) return;
    setSso({ ...sso, busy: true, error: null });
    const out = await acceptSso(sso.pending);
    // 暫時不通：留在這一頁再按一次（`pending` 10 分鐘內都有效）。
    if (out.kind === 'unavailable') setSso({ ...sso, busy: false, error: SSO_COPY.retry });
    else applySso(out);
  };

  const pick = (g: AgeGroup | null) => {
    writeGroup(g);
    setGroup(g);
  };

  if (sso) {
    return (
      <div className="min-h-screen bg-brand-cream/40 flex flex-col items-center justify-center gap-4 p-4 text-brand-charcoal">
        {sso.step === 'redeeming' ? (
          <p role="status" className="text-sm font-bold text-brand-forest">{SSO_COPY.loading}</p>
        ) : (
          <SsoConsent
            phoneMasked={sso.phoneMasked}
            busy={sso.busy}
            error={sso.error}
            onAccept={() => void acceptConsent()}
            onDecline={logoutToLogin}
          />
        )}
        <BeianFooter />
      </div>
    );
  }

  if (!group) return <AgeHome host={hostModule ?? 'adhd'} notice={notice} onPick={pick} />;

  if (!token) {
    return (
      <div className="min-h-screen bg-brand-cream/40 flex flex-col items-center justify-center gap-4 p-4">
        {notice && <SsoNotice text={notice} />}
        <AuthScreen
          title={title}
          dbConfigured={null}
          onAuthSuccess={(phone, newToken) => {
            if (!newToken) return;
            try {
              localStorage.setItem(USER_TOKEN_KEY, newToken);
              localStorage.setItem(IDENTITY_KEY, phone);
            } catch {
              /* 沒有本機儲存：這一頁照樣能看，作答頁會再要求登入 */
            }
            const next = safeNext(window.location.search);
            if (next) {
              window.location.assign(next);
              return;
            }
            setNotice(null);
            setToken(newToken);
            setIdentity(phone);
          }}
        />
        <BeianFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-cream/40 text-brand-charcoal">
      <header className="bg-white border-b border-brand-stone/60">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <BrandMark box="w-10 h-10 rounded-2xl bg-brand-forest text-white flex items-center justify-center font-extrabold overflow-hidden" />
          <h1 className="text-base font-black text-brand-forest flex-1 min-w-0 leading-snug">{title}</h1>
          {identity && <span className="text-xs text-brand-charcoal/70 hidden sm:inline">{identity}</span>}
          {ageHome && (
            <button type="button" onClick={() => pick(null)} className="tap-area shrink-0 whitespace-nowrap text-xs font-bold text-brand-forest hover:underline cursor-pointer">
              回首页
            </button>
          )}
          <button
            type="button"
            onClick={logoutToLogin}
            className="tap-area inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold text-brand-forest hover:underline cursor-pointer"
          >
            <LogOut size={13} />
            退出登录
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-5">
        {notice && <SsoNotice text={notice} />}
        {shown.includes('adhd') && (
        <section className="bg-white rounded-3xl border border-brand-stone/60 p-5 space-y-3">
          <h2 className="text-sm font-black text-brand-forest">{ADULT_PAGES.adhd.title}</h2>
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            依序填写基本信息与四页量表，完成后查看筛查结果。结果会保存在您的账户里，之后可以在这里再次查看。
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${ASSESS_PATH}?new=1`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-brand-forest text-white text-xs font-extrabold hover:bg-brand-forest-dark"
            >
              <Plus size={14} />
              开始新的评估
            </a>
            <a
              href={ASSESS_PATH}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border border-brand-forest/30 text-brand-forest text-xs font-extrabold hover:bg-brand-sage/20"
            >
              <ClipboardList size={14} />
              继续上次的填写
            </a>
          </div>
        </section>
        )}

        {shown.includes('psych') && (
        <section className="bg-white rounded-3xl border border-brand-stone/60 p-5 space-y-3">
          <h2 className="text-sm font-black text-brand-forest">{ADULT_PAGES.psych.title}</h2>
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            了解最近 14 天的情绪与行为状况，共 35 题，约 5–10 分钟。完成后查看结果，结果会保存在您的账户里。
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={ADULT_PAGES.psych.path}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-brand-forest text-white text-xs font-extrabold hover:bg-brand-forest-dark"
            >
              <Plus size={14} />
              开始新的评估
            </a>
          </div>
        </section>
        )}

        {shown.includes('child') && (
        <section className="bg-white rounded-3xl border border-brand-stone/60 p-5 space-y-3">
          <h2 className="text-sm font-black text-brand-forest">{ADULT_PAGES.child.title}</h2>
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            由家长填写孩子的基本资料与适用的量表，可以分次完成。每完成一份量表，结果就会保存在您的账户里，之后可以在这里再次查看。
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={ADULT_PAGES.child.path}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-brand-forest text-white text-xs font-extrabold hover:bg-brand-forest-dark"
            >
              <ClipboardList size={14} />
              开始／继续填写
            </a>
          </div>
        </section>
        )}

        {shown.includes('psych_child') && (
        <section className="bg-white rounded-3xl border border-brand-stone/60 p-5 space-y-3">
          <h2 className="text-sm font-black text-brand-forest">{ADULT_PAGES.psych_child.title}</h2>
          <p className="text-xs leading-relaxed text-brand-charcoal/80">
            适用 6–18 岁，了解孩子最近 14 天的情绪与行为状况，共 35 题，约 5–10 分钟。小学由家长填写，初中、高中由孩子本人填写。完成后查看结果，结果会保存在您的账户里。
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={ADULT_PAGES.psych_child.path}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-brand-forest text-white text-xs font-extrabold hover:bg-brand-forest-dark"
            >
              <Plus size={14} />
              开始新的评估
            </a>
          </div>
        </section>
        )}

        <section className="bg-white rounded-3xl border border-brand-stone/60 p-5 space-y-3">
          <h2 className="text-sm font-black text-brand-forest">我的结果</h2>
          {error && <p className="text-xs text-rose-700">{error}</p>}
          {items === null && !error && <p className="text-xs text-brand-charcoal/60">读取中…</p>}
          {items?.length === 0 && <p className="text-xs text-brand-charcoal/60">还没有完成的评估。</p>}
          {items && items.length > 0 && (
            <ul className="divide-y divide-brand-stone/40">
              {items.map(it => (
                <li key={it.id} className="py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-brand-charcoal truncate">{it.conclusionTitle}</p>
                    <p className="text-xs text-brand-charcoal/60">
                      {pageOf(it.module).label} · {it.subjectName} · {when(it.updatedAt || it.createdAt)}
                    </p>
                  </div>
                  <a
                    href={`${pageOf(it.module).path}?view=${it.id}`}
                    className="tap-area inline-flex items-center gap-1 text-xs font-extrabold text-brand-forest hover:underline"
                  >
                    <FileText size={13} />
                    查看
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <footer className="max-w-3xl mx-auto px-4 pb-8 text-center text-[11px] text-brand-charcoal/50">
        © 2026 {title}
        <BeianFooter />
      </footer>
    </div>
  );
}
