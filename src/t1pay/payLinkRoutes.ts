/**
 * T1 付款連結的端點（`T1_PAY_LINK`，只在專案 B；關著不註冊）。憑證在 `payLink.ts`。
 *
 * 要登入的一支：替自己的帳號產連結。公開的三支（看、付、查）只認連結上的憑證，用 POST 的本體帶，不進網址與日誌；
 * 看得到的只有金額與帳號的手機尾號。
 */
import express from 'express';
import { PAY_LINK_API, PAY_LINK_GRACE_MS, PAY_LINK_TTL_MS, openPayToken, payPagePath, payerOpenidOf, sealPayToken } from './payLink';
import type { T1PayDeps } from './routes';

export type PayLinkOrderState = 'paid' | 'pending' | 'review';

export interface PayLinkDeps {
  secret: string;
  /** 對外網址（`https://t1.sxkscreen.com`）：授權目錄與 cookie 都認這個網域，連結不能跟著請求的網域跑。 */
  publicBase: string;
  authorizeUrl(state: string): string;
  phoneTailOf(userId: number): Promise<string | null>;
  /** 用付款人的 openid 替這個帳號開單；已經付過（或剛好不用付了）回 `alreadyUnlocked`。 */
  placeOrderFor(req: express.Request, userId: number, openid: string, priceFen: number): Promise<Record<string, unknown>>;
  /** 這個帳號的這張 T1 單付了沒（會問微信、付了就結算）；不是他的單回 null。 */
  orderStateOf(userId: number, outTradeNo: string): Promise<PayLinkOrderState | null>;
}

const EXPIRED = { error: '付款链接已过期。', code: 'LINK_EXPIRED' };
const TRY_LATER = { error: '暂时无法处理，请稍后再试。' };

export function createPayLinkRouter(t1: T1PayDeps, deps: PayLinkDeps): express.Router {
  const router = express.Router();
  const handle = (name: string, job: (req: express.Request, res: express.Response) => Promise<unknown>) =>
    router.post(`${PAY_LINK_API}${name}`, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        await job(req, res);
      } catch (err: any) {
        console.error(`[T1PayLink] ${name || '/'} failed:`, err?.message ?? err);
        res.status(503).json(TRY_LATER);
      }
    });

  handle('', async (req, res) => {
    const userId = await t1.parentOf(req);
    const access = userId === null ? null : await t1.accessOf(userId);
    if (userId === null || access === null) return res.status(401).json({ error: '请先登录。', code: 'UNAUTHENTICATED' });
    if (!access.locked) return res.json({ alreadyUnlocked: true });
    if (!t1.payReady) return res.status(409).json({ error: '暂未开放付款，可以使用兑换码。', code: 'PAY_UNAVAILABLE' });
    const token = sealPayToken('link', { userId, expiresAt: Date.now() + PAY_LINK_TTL_MS }, deps.secret);
    res.json({ url: deps.publicBase + payPagePath(token), expiresInSec: PAY_LINK_TTL_MS / 1000 });
  });

  /** 連結認得、還要付 → 帳號與現在的價錢；其他情況已經回應，回 null。 */
  const payable = async (req: express.Request, res: express.Response) => {
    const link = openPayToken('link', req.body?.token, deps.secret, { graceMs: PAY_LINK_GRACE_MS });
    const access = link && await t1.accessOf(link.userId);
    if (!link || !access) return void res.status(410).json(EXPIRED);
    // 已經付過、用了兌換碼、公司關了收費：都是「不用付」，過期了也照樣說清楚
    if (!access.locked) return void res.json({ state: 'unlocked' });
    if (link.expiresAt <= Date.now()) return void res.status(410).json(EXPIRED);
    if (!t1.payReady) return void res.status(409).json({ error: '暂未开放付款。', code: 'PAY_UNAVAILABLE' });
    return {
      userId: link.userId,
      priceFen: access.ownPriceFen ?? t1.priceFen,
      openid: payerOpenidOf(req.headers.cookie, link.userId, deps.secret),
      authorizeUrl: deps.authorizeUrl(sealPayToken('state', link, deps.secret)),
    };
  };

  handle('/open', async (req, res) => {
    const order = await payable(req, res);
    if (!order) return;
    res.json({
      state: 'pay',
      priceFen: order.priceFen,
      phoneTail: await deps.phoneTailOf(order.userId),
      authorized: order.openid !== null,
      authorizeUrl: order.authorizeUrl,
    });
  });

  handle('/pay', async (req, res) => {
    const order = await payable(req, res);
    if (!order) return;
    if (!order.openid) return res.status(409).json({ code: 'OPENID_REQUIRED', authorizeUrl: order.authorizeUrl });
    // 付款人看到的價錢與現在的不一樣（後台剛改價）：不照新價開單，先讓他看到
    if (req.body?.priceFen !== order.priceFen) return res.status(409).json({ code: 'PRICE_CHANGED', priceFen: order.priceFen });
    const placed = await deps.placeOrderFor(req, order.userId, order.openid, order.priceFen);
    if (placed.alreadyUnlocked) return res.json({ state: 'unlocked' });
    res.json({ state: 'ordered', outTradeNo: placed.outTradeNo, jsapi: placed.jsapi });
  });

  handle('/status', async (req, res) => {
    // 付到一半連結過期了，付款結果照樣要查得到
    const link = openPayToken('link', req.body?.token, deps.secret, { graceMs: PAY_LINK_GRACE_MS });
    if (!link) return res.status(410).json(EXPIRED);
    const state = typeof req.body?.outTradeNo === 'string' ? await deps.orderStateOf(link.userId, req.body.outTradeNo) : null;
    if (!state) return res.status(404).json({ error: '订单不存在。' });
    res.json({ state });
  });

  return router;
}
