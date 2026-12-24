/**
 * 新版首頁（開關 `HOME_V2`，issue #72，規格 docs/specs/client-changes-2026-10-17.md §5、D15–D17）的去向與字。
 *
 * 只有專案 A 有（`PRODUCT.features.home`）；開不開由伺服器決定（`GET /api/home/config`）。
 * 這裡是純函式，`App.tsx` 只照著切 `currentView`。
 */

import { WORDING_1022 } from '../wording1022';
import type { SsoTarget } from '../sso/link';

/** 首頁的卡片會帶去的那幾頁（`App.tsx` 的 `currentView` 的一部分）。 */
/** `t2`：1022 首頁第三排的 T2 卡（簡報 11/03 第 13 頁）——沒做 T1 先去 T1，做過到報告上的 T2 購買區（`App.tsx` 決定）。 */
export type HomeTarget = 'training' | 'dashboard' | 'offline_service' | 't2';

export interface HomeCard {
  id: 'training' | 't1' | 't2' | 'offline';
  title: string;
  target: HomeTarget;
  more: string;
}

/** 照客戶示意圖：左一張大卡、右兩張小卡（D16）。 */
export const HOME_CARDS: ReadonlyArray<HomeCard> = [
  { id: 'training', title: '线上家庭干预练习', target: 'training', more: '了解更多' },
  { id: 't1', title: '综合评估', target: 'dashboard', more: '了解更多' },
  { id: 'offline', title: '线下服务点', target: 'offline_service', more: '了解更多' },
];

/**
 * 客戶 10/22（issue #84，`VITE_UI_1022`）：兩張卡，T1 在前、居家訓練在後；線下服務點不放（那一頁的路由留著）。
 * 副標是客戶給的固定句。去處不變（居家訓練卡改去訓練計劃頁在規格三）。
 */
/**
 * 1022 首頁（簡報 11/03 第 13 頁，使用者 2026-11-06）：原本第二排一張「线上家庭个性化训练」寬卡（附價錢、选方案），第三排 T1、T2 並排。
 * 客戶 2026-11-13（使用者 2026-11-19）：寬卡下架、首頁的 T2 卡拿掉，訓練卡移到 T2 的位置，不標價、沒有「选方案」。
 * 到 T2 還有 T1 報告上的購買區與評估面板的紅黃維度。`HOME_TRAINING_CARD_1022` 的字照舊給 T2 報告那張寬卡（`TrainingPromoCard`）。
 */
export const HOME_TRAINING_CARD_1022: HomeCard & { sub: string } = {
  id: 'training', title: WORDING_1022.home.trainingCard.title, sub: WORDING_1022.home.trainingCard.subtitle, target: 'training', more: '了解更多',
};
export const HOME_CARDS_1022: ReadonlyArray<HomeCard & { sub: string }> = [
  { id: 't1', title: WORDING_1022.home.t1Card.title, sub: WORDING_1022.home.t1Card.subtitle, target: 'dashboard', more: '了解更多' },
  HOME_TRAINING_CARD_1022,
];

/**
 * 首頁通到別的網站的格子（客戶 2026-12-24）：網址只寫在這裡。成人篩查平台的兩個網域，帳號與這裡不通，
 * 所以是純連結（新分頁、不帶任何參數），不經過 `onOpen`、不必先登入。
 * 伺服器開了跨站免登入（`SSO_SECRET`，2026-12-25）而且已登入時，點下去先換一次性碼（`src/sso/openSsoLink.ts`，`target` 是哪一站）。
 */
export const HOME_PSYCH_LINKS: ReadonlyArray<{ id: string; label: string; url: string; target: SsoTarget }> = [
  { id: 'attention', label: WORDING_1022.home.psychCard.attention, url: 'https://adhd.arscreen.cn/', target: 'adhd' },
  { id: 'emotion', label: WORDING_1022.home.psychCard.emotion, url: 'https://psy.arscreen.cn/', target: 'psy' },
];
/** 「体适能」對方的網址還沒拿到：`null` 畫「即将开放」；填上 https 網址，那一格就變成可以點的連結。 */
export const HOME_FITNESS_URL: string | null = null;

export const HOME_COPY = {
  /** 頁首中間那一行（客戶示意圖原字）。 */
  siteTitle: '儿少综合发展评估网',
  navLabel: '首页',
  login: '登录',
  register: '注册',
  /** 線下服務點介紹頁（Q-8：只放醫院名稱、照片、「即将开放」）。 */
  offline: {
    title: '线下服务点',
    hospital: '上海禾新医院',
    status: '即将开放',
    back: '回到首页',
  },
} as const;

/** 點一張卡：已登入直接去；未登入先登入，記住要去哪（登入後 `viewAfterLogin` 帶過去）。 */
export function openHomeCard(
  target: HomeTarget,
  loggedIn: boolean,
): { view: HomeTarget } | { login: true; after: HomeTarget } {
  return loggedIn ? { view: target } : { login: true, after: target };
}

/** 開關開著時的預設頁是首頁；關著照舊是評估面板（登出、通行證失效、登入後都回到這裡）。 */
export function landingView(homeV2: boolean): 'home' | 'dashboard' {
  return homeV2 ? 'home' : 'dashboard';
}

/** 登入之後停哪：從卡片來的帶到那一頁，直接按登入的停預設頁。開關關著一律照舊。 */
export function viewAfterLogin(pending: HomeTarget | null, homeV2: boolean): Exclude<HomeTarget, 't2'> | 'home' {
  if (!homeV2) return 'dashboard';
  // T2 卡：剛登入還不知道有沒有 T1，先到評估面板（沒做 T1 從這裡開始；做過的面板上就看得到深度評估）。
  if (pending === 't2') return 'dashboard';
  return pending ?? 'home';
}

/**
 * 上一次問到的開關值，記在這台裝置上：下一次開頁先照它畫，不必等 `/api/home/config` 回來才從登入頁閃成首頁。
 * 只是提示 —— 回來的值不同就照回來的改。讀寫包 try/catch（隱私模式、被擋的 storage 一律當成沒記過）。
 */
const HOME_HINT_KEY = 'senxinkang_home_v2';

export function readHomeV2Hint(): boolean {
  try {
    // 沒記過＝第一次來：先當開著（2026-12-21）。以前當關著，第一次來的人在 `/api/home/config` 回來之前看到的是登入頁，
    // 網路慢時會停好幾秒 —— 微信支付審核員看到的就是「一進站就要登入」。伺服器說關著時照舊換回去。
    return localStorage.getItem(HOME_HINT_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeHomeV2Hint(on: boolean): void {
  try {
    localStorage.setItem(HOME_HINT_KEY, on ? '1' : '0');
  } catch {
    // 記不下來就每次等伺服器回來，畫面照樣對。
  }
}
