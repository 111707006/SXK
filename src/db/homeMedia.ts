/**
 * 家長端讀首頁素材（公開端點 `GET /api/home/media`，issue #87）。後台的增改在 `src/admin/adminStore.ts`。
 * 沒有資料庫（記憶體模式）或讀失敗：回沒有素材 —— 首頁照舊是固定示範片，不擋路。
 */
import { getPool } from './mysql';
import { adsForCompany, EMPTY_HOME_MEDIA, homeMediaFromRow, publicHomeMedia, type HomeMediaItem, type PublicAd, type PublicHomeMedia } from '../homeMedia/shape';

export async function loadPublicHomeMedia(): Promise<PublicHomeMedia> {
  const p = getPool();
  if (!p) return EMPTY_HOME_MEDIA;
  const [rows] = await p.execute('SELECT * FROM home_media WHERE active = 1 ORDER BY sort_order ASC, id ASC', []);
  const items = (rows as Record<string, unknown>[]).map(homeMediaFromRow).filter((i): i is HomeMediaItem => i !== null);
  return publicHomeMedia(items);
}

/**
 * 這位家長看的廣告（公開端點 `GET /api/home/promos`，ADR-0024）。`companyId`：家長歸屬的啟用中合作公司，沒有是 null。
 * 這張表沒有家長資料；`company_id` 只決定哪一家的家長看哪幾張，挑法在 `adsForCompany`（自己的優先，沒有退預設）。
 */
export async function loadAdsForCompany(companyId: number | null): Promise<PublicAd[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute("SELECT * FROM home_media WHERE slot = 'ad' AND active = 1 ORDER BY sort_order ASC, id ASC", []);
  const items = (rows as Record<string, unknown>[]).map(homeMediaFromRow).filter((i): i is HomeMediaItem => i !== null);
  return adsForCompany(items, companyId);
}
