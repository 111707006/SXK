import {StrictMode, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import LazyBoundary from './components/LazyBoundary.tsx';
import ScanReportPage from './components/ScanReportPage.tsx';
import {loadHomeMedia} from './home/homeMediaClient.ts';
import {PRODUCT} from './productConfig.ts';
import {captureCompanySlug, captureVisitLink} from './utils/attribution.ts';
import {loadReportLayout} from './utils/reportLayout.ts';
import './index.css';

/**
 * 進站的第一件事：把合作公司的識別碼記下來。
 *
 * 必須在 render 之前 —— 家長可能一進站就直接註冊，而歸屬只在註冊那一刻寫得進去。
 */
// 推薦人代號（`&t=`，#118）與這次進站的連結（#120 換人提示）只有專案 A 記；B 一個字都不變（review）。
captureCompanySlug(window.location.search, { referrerCode: PRODUCT.mode === 'full' });
if (PRODUCT.mode === 'full') captureVisitLink();

/**
 * 報告版面的開關（`GET /api/report-config`，#71）一進站就開始問：家長端、後台、掃碼頁都畫 `ReportBody`，
 * 等報告畫出來時通常已經回來了，版面不會在家長眼前換一次。
 */
// 成人篩查沒有這種報告、伺服器也不開這一支（白名單外是 404）：不問，免得每次開頁都多一筆 404。
if (PRODUCT.mode !== 'adhd') void loadReportLayout();

/**
 * 管理中心走 `/admin`，與家長端共用同一個部署與資料庫。
 *
 * 用 `lazy` 而不是直接 import：後台是給後台成員看的，一個從連結進來做篩查的
 * 家長不該為了它多下載一份程式碼。
 */
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));

/**
 * 成人 ADHD（`VITE_APP_MODE=adhd`）：受評者端只有登入外殼，作答與報告是客戶的 HTML（`/assess/`，伺服器回）。
 * A、B 的建置裡 `PRODUCT.mode === 'adhd'` 摺成 false，這個 lazy import 連同 chunk 一起被移除。
 */
const AdhdShell = lazy(() => import('./adhd/AdhdShell.tsx'));

/**
 * 「服务与价格」（`/services`，只在專案 A）：不用登入的公開頁，微信支付 H5 審核要看得到賣什麼、多少錢、售後。
 * B 與成人篩查的建置裡 `PRODUCT.mode === 'full'` 摺成 false，這個 chunk 一起被移除。
 */
const ServicesPage = lazy(() => import('./servicesPage/ServicesPage.tsx'));
const isServices = PRODUCT.mode === 'full' && /^\/services\/?$/.test(window.location.pathname);

/**
 * 精確比對 `/admin` 與它底下的路徑，不用 `startsWith('/admin')`。
 *
 * 伺服器的 SPA 兜底會把任何未匹配的路徑都回 index.html，所以 `startsWith` 會讓
 * `/administrator`、`/admin-guide` 這種路徑也載入後台登入畫面 —— 使用者拿到一個
 * 完全不相干的頁面，而且沒有任何線索說明為什麼。
 */
const path = window.location.pathname;
const isAdmin = path === '/admin' || path.startsWith('/admin/');

/**
 * 掃碼報告頁（`/r/<token>`，issue #65）。伺服器只在開關 `REPORT_SCAN_SPA` 開著時把這條路徑交給 SPA；
 * 關著時那條路徑由伺服器自己回 HTML，根本走不到這裡。不進 App —— 掃碼的手機沒有登入。
 */
const scanToken = path.match(/^\/r\/([^/]+)\/?$/)?.[1] ?? null;

/**
 * T1 付款連結（`/pay#<憑證>`，`T1_PAY_LINK`，只在專案 B）：付款人不必登入，所以不進 App。
 * 憑證在 `#` 後面，不會送到伺服器；沒帶憑證的 `/pay` 照舊是首頁。
 */
const PayPage = lazy(() => import('./t1pay/PayPage.tsx'));
const payToken = PRODUCT.mode === 't1only' && path === '/pay' ? window.location.hash.match(/^#([A-Za-z0-9_-]{40,200})$/)?.[1] ?? null : null;

/** 專案 A 打開首頁：首頁那一塊程式與素材清單不等第一次畫完才要，現在就開始載（失敗照舊由 `LazyBoundary`、`useHomeMedia` 處理）。 */
if (PRODUCT.mode === 'full' && PRODUCT.features.ledo && path === '/') {
  void loadHomeMedia();
  import('./home/LedoHomePage.tsx').catch(() => {});
}

/**
 * Ledo 版（`PRODUCT.features.ledo`，建置期）：家長端與掃碼頁在 `<html>` 掛 `data-ui="ledo"`，
 * `index.css` 依它換一套色票；後台不掛，照舊。render 之前就掛，第一格就是對的顏色。
 */
if (PRODUCT.features.ledo && !isAdmin) document.documentElement.dataset.ui = 'ledo';
// 深色底改深咖啡色（客戶 12/24，色票在 index.css）：只有專案 A；篩查系統照舊。
if (PRODUCT.mode === 'full' && PRODUCT.features.ledo && !isAdmin) document.documentElement.dataset.dark = 'coffee';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdmin ? (
      <LazyBoundary>
        <AdminApp />
      </LazyBoundary>
    ) : PRODUCT.mode === 'adhd' ? (
      <LazyBoundary>
        <AdhdShell />
      </LazyBoundary>
    ) : isServices ? (
      <LazyBoundary>
        <ServicesPage />
      </LazyBoundary>
    ) : payToken !== null ? (
      <LazyBoundary>
        <PayPage token={payToken} />
      </LazyBoundary>
    ) : scanToken !== null ? (
      <ScanReportPage token={scanToken} />
    ) : (
      <App />
    )}
  </StrictMode>,
);
