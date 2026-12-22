/**
 * 開新單之前，先處理同一樣東西還沒付的舊單（接了支付寶之後才用）。
 *
 * 有兩種付款方式之後，家長很容易先開微信、改成支付寶（或反過來），兩個付款頁都還開著，各付一次就是重複扣款。
 * 所以先問舊單：付了就直接結算、不再開新單；還沒付的關掉。關不了的（支付寶在家長確認之前沒有交易可關）
 * 靠付款頁 15 分鐘失效。都擋不住的由結算時的重複付款告警接手。
 *
 * 任何一步失敗只記一行、照樣開新單：查不到舊單不該讓家長付不了錢。
 */
import type { RemoteOrder } from './reconcile';

export type PayChannelName = 'wechat' | 'alipay';

export interface OpenOrderDeps {
  query: (outTradeNo: string, channel: PayChannelName) => Promise<RemoteOrder>;
  settle: (outTradeNo: string, remote: RemoteOrder, channel: PayChannelName) => Promise<string>;
  close: (outTradeNo: string, channel: PayChannelName) => Promise<void>;
  log: (line: string) => void;
}

/** 舊單多久以內的要處理（分鐘）：微信 H5／JSAPI 的單最長 2 小時有效，支付寶 15 分鐘。 */
export const OPEN_ORDER_MINUTES = 120;

/** 這幾種狀態不必（也不能）關：已經關了、交易還沒建立、正在付。 */
const LEAVE_ALONE = new Set(['CLOSED', 'TRADE_CLOSED', 'NOT_EXIST', 'USERPAYING']);

/** 回 true＝舊單其實付了、已經結算：不要再開新單。 */
export async function resolveOpenOrders(
  open: ReadonlyArray<{ outTradeNo: string; channel: PayChannelName }>,
  deps: OpenOrderDeps,
): Promise<boolean> {
  const results = await Promise.all(open.map(async o => {
    try {
      const remote = await deps.query(o.outTradeNo, o.channel);
      if (remote.tradeState === 'SUCCESS') {
        const outcome = await deps.settle(o.outTradeNo, remote, o.channel);
        return outcome === 'granted' || outcome === 'already';
      }
      if (!LEAVE_ALONE.has(remote.tradeState)) await deps.close(o.outTradeNo, o.channel);
    } catch (err: any) {
      deps.log(`[Payment] could not resolve open order ${o.outTradeNo} (${o.channel}): ${err?.message ?? err}`);
    }
    return false;
  }));
  return results.includes(true);
}
