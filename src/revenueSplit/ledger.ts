/**
 * 清分對帳（ADR-0016）：訂單 → 每一列各方金額、合計。後台畫面與 `.xlsx` 匯出共用（純函式，前端可以載）。
 */
import { computeSplit, parseSnapshot, percentLabel, type SplitAmounts, type SplitSnapshot } from './split';

export interface LedgerOrder {
  id: number;
  userId: number;
  outTradeNo: string;
  transactionId: string | null;
  scope: 't2' | 't3' | 'plan' | 'fitness';
  months: number | null;
  amountFen: number;
  status: 'success' | 'refunded';
  paidAt: string | null;
  snapshot: unknown;
  /** 不帶＝微信 */
  channel?: 'wechat' | 'alipay';
}

export interface LedgerRow {
  id: number;
  userId: number;
  outTradeNo: string;
  transactionId: string | null;
  product: string;
  status: 'success' | 'refunded';
  paidAt: string | null;
  /** 只有支付寶的訂單帶（沒帶＝微信） */
  channel?: 'alipay';
  /** 「平台」「合作公司 · 某公司」「推荐人 · 王老师（治疗师）」「某公司 ＋ 王老师（治疗师）」；沒記快照是「未记录」。 */
  party: string;
  companyName: string | null;
  referrerName: string | null;
  /** 篩查渠道那個單位（#122，開單時記下的名字）；沒有篩查渠道那一份是 null。 */
  screeningName: string | null;
  /** 「平台 20% · 公司 20%／治疗师 80%」；有篩查渠道再接「 · 筛查渠道 10%」。 */
  rates: string;
  /** 沒記快照是 null（不猜）。退款的照樣算出原本該分多少，`status` 另外標。 */
  amounts: SplitAmounts | null;
}

/** 有支付寶的訂單時，對帳表多一欄「支付方式」；一筆都沒有就跟以前一樣。 */
export const hasAlipay = (rows: ReadonlyArray<LedgerRow>): boolean => rows.some(r => r.channel === 'alipay');
export const channelLabel = (r: LedgerRow): string => (r.channel === 'alipay' ? '支付宝' : '微信');

/** 一次對帳最多幾筆。超過不截斷（截掉的合計會少算、看不出來），整段退回、請管理員把日期縮短。 */
export const SPLIT_ORDERS_MAX = 5000;
/** 資料層超過上限時丟的錯誤碼（`err.code`）。 */
export const SPLIT_TOO_MANY = 'SPLIT_TOO_MANY';

const PRODUCT: Record<LedgerOrder['scope'], string> = { t2: '深度评估', t3: '专项评估', plan: '训练计划', fitness: '线上体适能训练' };
const KIND = { channel: '渠道商', therapist: '治疗师' } as const;

function partyOf(s: SplitSnapshot): { party: string; companyName: string | null; referrerName: string | null } {
  const p = s.party;
  switch (p.kind) {
    case 'none':
      return { party: '平台（无合作方）', companyName: null, referrerName: null };
    case 'company':
      return { party: `合作公司 · ${p.companyName}`, companyName: p.companyName, referrerName: null };
    case 'referrer':
      return { party: `推荐人 · ${p.referrerName}（${KIND[p.referrerKind]}）`, companyName: null, referrerName: p.referrerName };
    case 'company_referrer':
      return {
        party: `${p.companyName} ＋ ${p.referrerName}（${KIND[p.referrerKind]}）`,
        companyName: p.companyName,
        referrerName: p.referrerName,
      };
  }
}

function ratesOf(s: SplitSnapshot): string {
  if (s.party.kind === 'none') return '平台 100%';
  const head = `平台 ${percentLabel(s.platformBp)}`;
  const tail = s.screening ? ` · 筛查渠道 ${percentLabel(s.screening.bp)}` : '';
  if (s.party.kind !== 'company_referrer') return head + tail;
  const c = s.companyBp ?? 0;
  return `${head} · 公司 ${percentLabel(c)}／${KIND[s.party.referrerKind]} ${percentLabel(10000 - c)}${tail}`;
}

export function ledgerRows(orders: ReadonlyArray<LedgerOrder>): LedgerRow[] {
  return orders.map(o => {
    const product = (o.scope === 'plan' || o.scope === 'fitness') && o.months ? `${PRODUCT[o.scope]} ${o.months} 个月` : PRODUCT[o.scope];
    const base = { id: o.id, userId: o.userId, outTradeNo: o.outTradeNo, transactionId: o.transactionId, product, status: o.status, paidAt: o.paidAt, ...(o.channel === 'alipay' ? { channel: 'alipay' as const } : {}) };
    const s = parseSnapshot(o.snapshot);
    if (!s) return { ...base, party: '未记录', companyName: null, referrerName: null, screeningName: null, rates: '', amounts: null };
    return { ...base, ...partyOf(s), screeningName: s.screening?.companyName ?? null, rates: ratesOf(s), amounts: computeSplit(o.amountFen, s) };
  });
}

export interface LedgerTotals {
  orders: number;
  /** 沒記快照的筆數（不進下面的合計）。 */
  unrecorded: number;
  amountFen: number;
  feeFen: number;
  netFen: number;
  platformFen: number;
  companyFen: number;
  referrerFen: number;
  screeningFen: number;
}

/** 合計只算付款成功、有快照的；退款的不算進要分的錢。 */
export function ledgerTotals(rows: ReadonlyArray<LedgerRow>): LedgerTotals {
  const t: LedgerTotals = { orders: 0, unrecorded: 0, amountFen: 0, feeFen: 0, netFen: 0, platformFen: 0, companyFen: 0, referrerFen: 0, screeningFen: 0 };
  for (const r of rows) {
    if (r.status !== 'success') continue;
    if (!r.amounts) {
      t.unrecorded++;
      continue;
    }
    t.orders++;
    t.amountFen += r.amounts.amountFen;
    t.feeFen += r.amounts.feeFen;
    t.netFen += r.amounts.netFen;
    t.platformFen += r.amounts.platformFen;
    t.companyFen += r.amounts.companyFen;
    t.referrerFen += r.amounts.referrerFen;
    t.screeningFen += r.amounts.screeningFen;
  }
  return t;
}

export interface LedgerPartyTotal {
  party: string;
  /** 篩查渠道（#122）；沒有是 null。同一個對方、不同篩查渠道分開列。 */
  screeningName: string | null;
  orders: number;
  companyFen: number;
  referrerFen: number;
  screeningFen: number;
  platformFen: number;
}

/** 依對方合計（給「這個月要付誰多少」看）：只算付款成功、有快照的。鍵是對方那一格的字（＋篩查渠道）。 */
export function ledgerByParty(rows: ReadonlyArray<LedgerRow>): LedgerPartyTotal[] {
  const m = new Map<string, LedgerPartyTotal>();
  for (const r of rows) {
    if (r.status !== 'success' || !r.amounts) continue;
    const key = JSON.stringify([r.party, r.screeningName]);
    const e = m.get(key) ?? { party: r.party, screeningName: r.screeningName, orders: 0, companyFen: 0, referrerFen: 0, screeningFen: 0, platformFen: 0 };
    e.orders++;
    e.companyFen += r.amounts.companyFen;
    e.referrerFen += r.amounts.referrerFen;
    e.screeningFen += r.amounts.screeningFen;
    e.platformFen += r.amounts.platformFen;
    m.set(key, e);
  }
  const paid = (x: LedgerPartyTotal) => x.companyFen + x.referrerFen + x.screeningFen;
  return [...m.values()].sort(
    (a, b) => paid(b) - paid(a) || (a.party < b.party ? -1 : a.party > b.party ? 1 : (a.screeningName ?? '') < (b.screeningName ?? '') ? -1 : 1)
  );
}

/** 分 → 「199.00」。 */
export function yuan(fen: number): string {
  return (fen / 100).toFixed(2);
}
