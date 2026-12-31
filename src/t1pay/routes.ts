/**
 * T1 篩查站收費的家長端（`T1_PAYWALL`，只在專案 B）：現在要不要付、兌換、開單，以及 `/api/report` 前面那一道。
 * 資料層、登入、微信下單全部由 `server.ts` 注入。
 *
 * 付款只有微信裡的 JSAPI：H5 還沒替 t1 的網域申請下來，微信外一律回 `WECHAT_ONLY`（畫面留兌換碼、叫家長用微信打開）。
 */
import express from 'express';
import { normalizeCode } from '../redeem/codes';
import type { T1Access } from '../db/t1Pay';
import type { createRedeemLimiter } from '../redeem/rateLimit';

export interface T1PayDeps {
  enabled: boolean;
  /** 預設的價錢；那一家自己設了就用那一家的。 */
  priceFen: number;
  /** 微信裡付得了嗎（商戶設定與服務號授權都齊）。 */
  payReady: boolean;
  /** 微信外給付款連結（`T1_PAY_LINK`）。 */
  payLink: boolean;
  /** 已登入、而且帳號還在 → 資料庫的使用者編號。 */
  parentOf(req: express.Request): Promise<number | null>;
  accessOf(userId: number): Promise<T1Access | null>;
  redeem(userId: number, code: string): Promise<'redeemed' | 'already' | 'invalid'>;
  limiter: ReturnType<typeof createRedeemLimiter>;
  sourceKey(req: express.Request): string;
  /** 開單並回付款參數；沒有 openid 等自己回應的情況回 null。 */
  placeOrder(req: express.Request, res: express.Response, userId: number, priceFen: number): Promise<Record<string, unknown> | null>;
}

const NEED_LOGIN = { error: '请先登录。', code: 'UNAUTHENTICATED' };
const TRY_LATER = { error: '暂时无法处理，请稍后再试。' };

/** `/api/report` 前面那一道。放行回 true；擋下時已經回應。讀不到資料庫時不放行（也不叫家長付錢）。 */
export async function passT1Gate(deps: T1PayDeps, req: express.Request, res: express.Response): Promise<boolean> {
  if (!deps.enabled) return true;
  try {
    const userId = await deps.parentOf(req);
    const access = userId === null ? null : await deps.accessOf(userId);
    if (access === null) {
      res.status(401).json(NEED_LOGIN);
      return false;
    }
    if (access.locked) {
      res.status(403).json({ error: '需要先付款或输入兑换码，才能生成报告。', code: 'T1_LOCKED' });
      return false;
    }
    return true;
  } catch (err: any) {
    console.error('[T1Pay] gate failed:', err?.message ?? err);
    res.status(503).json(TRY_LATER);
    return false;
  }
}

export function createT1PayRouter(deps: T1PayDeps): express.Router {
  const router = express.Router();

  /** 畫面問的：這位家長要不要先付。開關關著一律回沒開（不需登入）。 */
  router.get('/api/t1/access', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!deps.enabled) return void res.json({ enabled: false, locked: false });
    try {
      const userId = await deps.parentOf(req);
      const access = userId === null ? null : await deps.accessOf(userId);
      if (access === null) return void res.status(401).json(NEED_LOGIN);
      const { ownPriceFen, ...rest } = access;
      res.json({ enabled: true, ...rest, priceFen: ownPriceFen ?? deps.priceFen, payReady: deps.payReady, ...(deps.payLink ? { payLink: true } : {}) });
    } catch (err: any) {
      console.error('[T1Pay] access failed:', err?.message ?? err);
      res.status(503).json(TRY_LATER);
    }
  });

  if (!deps.enabled) return router;

  router.post('/api/t1/redeem', async (req, res) => {
    try {
      const userId = await deps.parentOf(req);
      const access = userId === null ? null : await deps.accessOf(userId);
      if (userId === null || access === null) return void res.status(401).json(NEED_LOGIN);
      // 已經能做的人不要白白用掉一組碼
      if (!access.locked) return void res.json({ unlocked: true, codeUsed: false });
      if (!deps.limiter.take(String(userId), deps.sourceKey(req))) {
        return void res.status(429).json({ error: '试得太多次了，请过一小时再试。', code: 'RATE_LIMITED' });
      }
      const code = normalizeCode(req.body?.code);
      const outcome = code ? await deps.redeem(userId, code) : 'invalid';
      if (outcome === 'invalid') {
        return void res.status(400).json({ error: '兑换码不正确或已使用', code: 'REDEEM_INVALID' });
      }
      res.json({ unlocked: true, codeUsed: outcome === 'redeemed' });
    } catch (err: any) {
      console.error('[T1Pay] redeem failed:', err?.message ?? err);
      res.status(500).json({ error: '暂时无法兑换，请稍后再试。' });
    }
  });

  router.post('/api/payment/create', async (req, res) => {
    try {
      if (req.body?.scope !== 't1') return void res.status(400).json({ error: '购买范围不正确。' });
      const userId = await deps.parentOf(req);
      const access = userId === null ? null : await deps.accessOf(userId);
      if (userId === null || access === null) return void res.status(401).json(NEED_LOGIN);
      if (!access.locked) return void res.json({ alreadyUnlocked: true });
      if (!deps.payReady) return void res.status(409).json({ error: '暂未开放付款，可以使用兑换码。', code: 'PAY_UNAVAILABLE' });
      if (req.body?.channel !== 'jsapi') return void res.status(409).json({ error: '请用微信打开本页再付款。', code: 'WECHAT_ONLY' });
      const placed = await deps.placeOrder(req, res, userId, access.ownPriceFen ?? deps.priceFen);
      if (placed) res.json(placed);
    } catch (err: any) {
      console.error('[T1Pay] create failed:', err?.message ?? err);
      res.status(500).json({ error: '创建订单失败，请稍后重试。' });
    }
  });

  return router;
}
