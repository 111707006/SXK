/**
 * 家長端讀商城商品（`MALL_V2`，`src/mall/`）。後台的增改刪在 `src/admin/adminStore.ts`。
 * 沒有資料庫（記憶體模式）＝沒有商品；讀失敗往上丟，由端點決定怎麼回。
 */
import { getPool } from './mysql';
import { productFromRow, type MallProduct } from '../mall/shape';

/** 啟用中的，依排序。 */
export async function listActiveMallProducts(): Promise<MallProduct[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute('SELECT * FROM mall_products WHERE active = 1 ORDER BY sort_order ASC, id ASC', []);
  return (rows as Record<string, unknown>[]).map(productFromRow).filter((x): x is MallProduct => x !== null);
}
