/**
 * 家長端讀商城商品（2026-12-25，`MALL_V2` 開著才掛，只在專案 A）。登入檢查與讀資料由 `server.ts` 注入。
 *
 * - `GET /api/mall/products`：啟用中的全部。**公開**（掃碼報告頁與後台的報告也要畫「相关产品」），不帶指定活動、關鍵詞與排序。
 * - `GET /api/t2/activities/:id/products`：這一支活動出現哪幾件（最多 3 件的編號，照顯示順序）。配對在伺服器做；
 *   內容從上一支拿，同一件商品在三個地方看到的是同一份。走線上干預的收費站（`isTrainingPath` 看第一段 `activities`）。
 */
import express from 'express';
import type { Activity } from '../t2/types';
import { findActiveActivity, type T2LibraryDeps } from '../t2/libraryRoutes';
import { productsForActivity, publicProduct, type MallProduct } from './shape';

export interface MallDeps extends T2LibraryDeps {
  /** 啟用中的商品，依排序。讀不出來要丟錯。 */
  loadProducts: () => Promise<MallProduct[]>;
}

export function createMallRouter(deps: MallDeps): express.Router {
  const router = express.Router();

  router.get('/api/mall/products', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    try {
      res.json({ items: (await deps.loadProducts()).map(publicProduct) });
    } catch (err: any) {
      console.error('[Mall] load products failed:', err?.message);
      res.status(500).json({ error: '暂时无法读取商品，请稍后重试。' });
    }
  });

  router.get('/api/t2/activities/:id/products', async (req, res) => {
    try {
      if (!(await deps.requireParent(req, res))) return;
      const products = await deps.loadProducts();
      // 一件商品都沒有就不必讀三百支活動
      const activity: Activity | null = products.length > 0 ? findActiveActivity(await deps.loadLibrary(), req.params.id) : null;
      res.json({ productIds: activity ? productsForActivity(products, activity).map(p => p.id) : [] });
    } catch (err: any) {
      console.error('[Mall] match products failed:', err?.message);
      res.status(500).json({ error: '暂时无法读取商品，请稍后重试。' });
    }
  });

  return router;
}
