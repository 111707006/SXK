/**
 * 體適能會員的訂單（`POST /api/payment/create` 的 `scope: 'fitness'`）與結算後發會員。
 *
 * 做法與訓練計劃那一條（`server.ts` 的 `createPlanPayment`）一樣：金額只照伺服器設定、清分快照與分账標記寫好了才往外下單。
 * 開單與下單的幾個動作由 `server.ts` 注入，這裡不碰微信或支付寶。**不看 `PAYWALL_FREE`**：體適能是合作方提供的，有成本。
 */
import type express from 'express';
import { generateOutTradeNo, isValidOutTradeNo } from '../utils/outTradeNo';
import type { FitnessPrices } from './core';
import { FITNESS_MONTHS, isFitnessMonths, type FitnessMonths } from './pass';

export interface FitnessOrderDeps<Channel extends { kind: string }, Split> {
  enabled: boolean;
  prices: FitnessPrices | null;
  dbReady: () => boolean;
  wechatReady: () => boolean;
  payReady: () => boolean;
  parentOf: (req: express.Request) => Promise<number | null>;
  resolveChannel: (req: express.Request, userId: number) => Promise<Channel>;
  /** 這種方式付不了：回應已經送出，回 true。 */
  refuseChannel: (res: express.Response, channel: Channel) => boolean;
  /** 先處理同一樣東西還沒付的舊單；回 true＝舊單其實付了、已經結算。 */
  resolveEarlier: (what: { userId: number; scope: string; dimensionId: string | null; months: number | null }) => Promise<boolean>;
  resolveSplit: (userId: number, byAlipay: boolean) => Promise<Split>;
  createPayment: (input: { userId: number; outTradeNo: string; amountFen: number; scope: 'fitness'; dimensionId: null; months: number; channel?: 'alipay' }) => Promise<number | null>;
  /** 寫清分快照與分账標記，回這一筆帶不帶分账標記。寫不進去就丟錯，不下單。 */
  recordSplit: (paymentId: number | null, amountFen: number, split: Split, byAlipay: boolean) => Promise<boolean>;
  placeOrder: (req: express.Request, channel: Channel, order: { description: string; outTradeNo: string; amountFen: number; profitSharing: boolean }) => Promise<object>;
}

export async function createFitnessPayment<Channel extends { kind: string }, Split>(
  deps: FitnessOrderDeps<Channel, Split>,
  req: express.Request,
  res: express.Response,
): Promise<void> {
  const months: unknown = req.body?.months;
  if (!deps.enabled) return void res.status(400).json({ error: '购买范围不正确。' });
  if (!isFitnessMonths(months)) return void res.status(400).json({ error: `方案只有 ${FITNESS_MONTHS.join('、')} 个月。` });
  if (!deps.dbReady()) return void res.status(503).json({ error: '支付服务暂未开放，请稍后再试。' });
  const userId = await deps.parentOf(req);
  if (userId === null) return void res.status(401).json({ error: '登录状态已失效，请重新登录。' });
  const amountFen = deps.prices?.[months];
  if (amountFen === undefined || !deps.payReady()) {
    return void res.status(409).json({ error: '这个方案暂未开放付款。', code: 'PAY_UNAVAILABLE' });
  }
  const channel = await deps.resolveChannel(req, userId);
  if (deps.refuseChannel(res, channel)) return;
  const byAlipay = channel.kind === 'alipay';
  if (!byAlipay && !deps.wechatReady()) {
    return void res.status(409).json({ error: '微信支付暂未开放，请用支付宝付款。', code: 'PAY_UNAVAILABLE' });
  }
  if (await deps.resolveEarlier({ userId, scope: 'fitness', dimensionId: null, months })) {
    return void res.json({ alreadyUnlocked: true });
  }
  const split = await deps.resolveSplit(userId, byAlipay);
  const outTradeNo = generateOutTradeNo();
  if (!isValidOutTradeNo(outTradeNo)) throw new Error(`generated out_trade_no violates the official contract: ${outTradeNo}`);
  const paymentId = await deps.createPayment({ userId, outTradeNo, amountFen, scope: 'fitness', dimensionId: null, months, ...(byAlipay ? { channel: 'alipay' as const } : {}) });
  const profitSharing = await deps.recordSplit(paymentId, amountFen, split, byAlipay);
  const placed = await deps.placeOrder(req, channel, { description: `线上体适能训练 ${months} 个月`, outTradeNo, amountFen, profitSharing });
  res.json({ outTradeNo, paymentId, amountFen, scope: 'fitness', months, wechatReady: true, ...placed });
}

/**
 * 付款核對過、訂單剛標成已付：發一段會員。訂單到這裡已經是 success，之後不會再走一次結算，
 * 所以發不出去要另外通知人補（`alert`），再把錯誤往上丟。
 */
export async function grantPaidFitness(
  deps: {
    grant: (input: { userId: number; paymentId: number; months: FitnessMonths; today: string }) => Promise<boolean>;
    today: string;
    alert: (text: string, key: string) => void;
  },
  payment: { id: unknown; user_id: unknown; months: unknown },
  outTradeNo: string,
): Promise<void> {
  const months = Number(payment.months);
  try {
    if (!isFitnessMonths(months)) throw new Error(`order has no valid months (${String(payment.months)})`);
    await deps.grant({ userId: Number(payment.user_id), paymentId: Number(payment.id), months, today: deps.today });
    console.log(`[Payment] Fitness membership ${months} months for user ${payment.user_id} (${outTradeNo})`);
  } catch (err: any) {
    console.error(`[Payment] ALERT fitness order ${outTradeNo} is paid but no membership was granted: ${err.message}`);
    deps.alert(`体适能订单 ${outTradeNo} 已付款，但会员没有发出去（${err.message}）。订单已标为成功，系统不会自动补，请人工补发。`, `fitness:${outTradeNo}`);
    throw err;
  }
}
