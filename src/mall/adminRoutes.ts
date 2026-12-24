/**
 * 後台「商城商品」的端點（2026-12-25）。`src/admin/routes.ts` 只在 `MALL_V2` 開著時註冊，每一支都先過 `requireGlobal`：
 * 全站一套，不屬於任何一家合作公司。
 *
 * 圖先傳（`/mall-products/image`，本體就是檔案），拿到網址再跟其他欄位一起存 —— 家長端不會看到一件只有圖、還沒填完的商品。
 * 傳了圖卻沒按存檔時，檔案會留在 `MEDIA_DIR/mall/`（沒有任何一列指到它，不影響畫面）。
 */
import crypto from 'crypto';
import path from 'path';
import type express from 'express';
import * as store from '../admin/adminStore';
import { saveUpload } from '../admin/activityMedia';
import { IMAGE_UPLOAD_SPEC, removeHomeMediaFiles } from '../homeMedia/files';
import { originalPriceProblem, productMissing, readProductPatch, type ProductFields, type ProductPatch } from './adminInput';
import { MALL_IMAGE_PREFIX } from './shape';
import { starterProducts } from './starter';

type Guard = (req: any, res: express.Response) => boolean;

const NOT_FOUND = { error: '找不到这一件商品。' };

/** 新增時沒帶的欄位。先停用：要人看過再放出去。 */
const DEFAULTS: Omit<ProductFields, 'name' | 'imageUrl' | 'sortOrder'> = {
  summary: '', details: '', specs: [], priceFen: null, originalPriceFen: null, link: null, activityIds: [], dimensions: [], keywords: [], active: false,
};

export function registerMallAdminRoutes(router: express.Router, requireGlobal: Guard, { mediaDir }: { mediaDir: string }): void {
  const folder = path.join(mediaDir, 'mall');
  const idOf = (req: express.Request) => (/^\d{1,9}$/.test(String(req.params.id)) ? Number(req.params.id) : null);

  const failed = (res: express.Response, what: string, err: any) => {
    console.error(`[Admin] mall products ${what} failed:`, err?.message);
    res.status(500).json({ error: `${what}失败，请再试一次。` });
  };

  const removeImage = async (url: string) => {
    const left = await removeHomeMediaFiles(folder, [url], MALL_IMAGE_PREFIX);
    if (left.length > 0) console.warn(`[Admin] mall image left behind: ${left.join('; ')}`);
  };

  /** 指定的活動要真的在活動庫裡；缺的一次說完。 */
  const unknownActivities = async (ids: ReadonlyArray<string> | undefined): Promise<string | null> => {
    if (!ids || ids.length === 0) return null;
    const known = new Set((await store.listActivities()).map(a => a.id));
    const missing = ids.filter(id => !known.has(id));
    return missing.length === 0 ? null : `活动库里没有 ${missing.join('、')}。`;
  };

  /** 讀請求內容；不對就回 400 並回 null。 */
  const readBody = async (req: express.Request, res: express.Response): Promise<ProductPatch | null> => {
    const read = readProductPatch(req.body);
    const error = read.ok ? await unknownActivities(read.patch.activityIds) : read.error;
    if (!read.ok || error) {
      res.status(400).json({ error });
      return null;
    }
    return read.patch;
  };

  router.get('/mall-products', async (req, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      res.json({ products: await store.listMallProducts() });
    } catch (err) {
      failed(res, '读取商城商品', err);
    }
  });

  router.post('/mall-products/image', async (req, res) => {
    if (!requireGlobal(req, res)) { req.resume(); return; }
    try {
      const stem = `product-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const saved = await saveUpload(req, req.headers['content-type'], folder, stem, IMAGE_UPLOAD_SPEC);
      if (!saved.ok) {
        res.status(saved.status).json({ error: saved.error });
        return;
      }
      res.json({ imageUrl: `${MALL_IMAGE_PREFIX}${stem}.${saved.ext}?v=${Date.now()}` });
    } catch (err) {
      failed(res, '上传图片', err);
    }
  });

  // 帶入原來商城的 4 件（全部停用）。重按、同時按都只有一份（`starter_key` 唯一）。
  router.post('/mall-products/starter', async (req, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      const added = await store.importStarterProducts(starterProducts());
      res.json({ added, products: await store.listMallProducts() });
    } catch (err) {
      failed(res, '带入商品', err);
    }
  });

  router.post('/mall-products', async (req, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      const patch = await readBody(req, res);
      if (!patch) return;
      const { sortOrder: _ignored, ...rest } = patch;
      const { name, imageUrl } = rest;
      if (name === undefined || imageUrl === undefined) {
        res.status(400).json({ error: `还差：${productMissing(rest).join('、')}。` });
        return;
      }
      const product = { ...DEFAULTS, ...rest, name, imageUrl };
      const problem = originalPriceProblem(product);
      if (problem) { res.status(400).json({ error: problem }); return; }
      res.json({ product: await store.createMallProduct(product) });
    } catch (err) {
      failed(res, '新增商品', err);
    }
  });

  router.patch('/mall-products/:id', async (req, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      const id = idOf(req);
      const before = id === null ? null : await store.findMallProduct(id);
      if (!before) { res.status(404).json(NOT_FOUND); return; }
      const patch = await readBody(req, res);
      if (!patch) return;
      const problem = 'priceFen' in patch || 'originalPriceFen' in patch ? originalPriceProblem({ ...before, ...patch }) : null;
      if (problem) { res.status(400).json({ error: problem }); return; }
      const product = await store.updateMallProduct(before.id, patch);
      if (!product) { res.status(404).json(NOT_FOUND); return; }
      if (product.imageUrl !== before.imageUrl) await removeImage(before.imageUrl);
      res.json({ product });
    } catch (err) {
      failed(res, '更新商品', err);
    }
  });

  router.delete('/mall-products/:id', async (req, res) => {
    if (!requireGlobal(req, res)) return;
    try {
      const id = idOf(req);
      const product = id === null ? null : await store.findMallProduct(id);
      if (!product || !(await store.deleteMallProduct(product.id))) { res.status(404).json(NOT_FOUND); return; }
      await removeImage(product.imageUrl);
      res.json({ ok: true });
    } catch (err) {
      failed(res, '删除商品', err);
    }
  });
}
