import { describe, it, expect } from 'vitest';
import { SPLIT_LEDGER_HEADER, splitLedgerCells, withChannelHeader } from '../src/admin/splitXlsx';
import {
  bpFromPercent,
  computeSplit,
  parseSnapshot,
  percentLabel,
  resolveFeeBp,
  resolveSplit,
  type SplitAttribution,
  type SplitRates,
} from '../src/revenueSplit/split';
import { ledgerByParty, ledgerRows, ledgerTotals } from '../src/revenueSplit/ledger';
import { attributionFromServiceRow, ratesFromRows } from '../src/db/revenueSplit';

/** 清分（客戶 11/03〈清分〉，ADR-0016）：誰是對方、比例往上一層找、金額怎麼取整。 */

const EMPTY: SplitRates = { default: { platformBp: null, companyBp: null }, company: new Map(), referrer: new Map() };
const ACME = { id: 3, name: '某某康复' };
const WANG = { id: 7, name: '王老师', kind: 'therapist' as const, company: ACME };
const LI = { id: 8, name: '李渠道', kind: 'channel' as const, company: null };
const who = (over: Partial<SplitAttribution>): SplitAttribution => ({ company: null, referrer: null, ...over });

describe('resolveSplit：誰是對方', () => {
  it('沒有合作方：全部是平台的', () => {
    const s = resolveSplit(EMPTY, who({}));
    expect(s.party).toEqual({ kind: 'none' });
    expect(computeSplit(19900, s)).toMatchObject({ companyFen: 0, referrerFen: 0 });
  });

  it('只有合作公司（進站代號）：平台 20%、公司 80%（預設）', () => {
    const s = resolveSplit(EMPTY, who({ company: ACME }));
    expect(s).toMatchObject({ party: { kind: 'company', companyId: 3, companyName: '某某康复' }, platformBp: 2000, companyBp: null });
  });

  it('推薦人沒有隸屬公司：平台 20%、推薦人 80%', () => {
    const s = resolveSplit(EMPTY, who({ referrer: LI }));
    expect(s).toMatchObject({ party: { kind: 'referrer', referrerId: 8 }, platformBp: 2000 });
  });

  it('公司旗下的治療師：三方，平台 20%，公司與治療師 20%／80%', () => {
    const s = resolveSplit(EMPTY, who({ referrer: WANG }));
    expect(s).toMatchObject({ party: { kind: 'company_referrer', companyId: 3, referrerId: 7, referrerKind: 'therapist' }, platformBp: 2000, companyBp: 2000 });
  });

  it('綁了推薦人就看推薦人那一邊，不看帳號上的公司（暫採）', () => {
    const s = resolveSplit(EMPTY, who({ company: { id: 9, name: '別家' }, referrer: LI }));
    expect(s.party.kind).toBe('referrer');
  });
});

describe('resolveSplit：比例往上一層找', () => {
  const rates: SplitRates = {
    default: { platformBp: 2500, companyBp: 3000 },
    company: new Map([[3, { platformBp: 1500, companyBp: null }]]),
    referrer: new Map([
      [7, { platformBp: null, companyBp: 1000 }],
      [8, { platformBp: 1000, companyBp: null }],
    ]),
  };

  it('公司覆寫平台比例；三方時公司／治療師看推薦人自己的', () => {
    expect(resolveSplit(rates, who({ referrer: WANG }))).toMatchObject({ platformBp: 1500, companyBp: 1000 });
  });

  it('推薦人沒設公司／治療師比例 → 公司的 → 預設的', () => {
    const r2: SplitRates = { ...rates, referrer: new Map() };
    expect(resolveSplit(r2, who({ referrer: WANG }))).toMatchObject({ platformBp: 1500, companyBp: 3000 });
  });

  it('隸屬公司的推薦人，平台比例不看推薦人自己的（看公司）', () => {
    const r3: SplitRates = { ...rates, referrer: new Map([[7, { platformBp: 500, companyBp: null }]]) };
    expect(resolveSplit(r3, who({ referrer: WANG })).platformBp).toBe(1500);
  });

  it('獨立推薦人看自己的；公司沒設看預設', () => {
    expect(resolveSplit(rates, who({ referrer: LI })).platformBp).toBe(1000);
    expect(resolveSplit(rates, who({ company: { id: 4, name: '没设的' } })).platformBp).toBe(2500);
  });

  it('資料庫的列 → 設定（ratesFromRows）', () => {
    const r = ratesFromRows([
      { scope: 'default', ref_id: 0, platform_bp: 2500, company_bp: null },
      { scope: 'company', ref_id: 3, platform_bp: null, company_bp: 1000 },
      { scope: 'referrer', ref_id: 7, platform_bp: '500', company_bp: null },
    ]);
    expect(r.default).toEqual({ platformBp: 2500, companyBp: null });
    expect(r.company.get(3)).toEqual({ platformBp: null, companyBp: 1000 });
    expect(r.referrer.get(7)).toEqual({ platformBp: 500, companyBp: null });
  });
});

describe('computeSplit：扣手續費之後分、零頭歸平台', () => {
  it('¥199、手續費 0.6%、三方預設', () => {
    const s = resolveSplit(EMPTY, who({ referrer: WANG }), 60);
    // 手續費 119.4 → 119；淨額 19781；對方 80% → 15824（往下取整）；公司 20% → 3164；治療師 12660；平台 3957
    expect(computeSplit(19900, s)).toEqual({ amountFen: 19900, feeFen: 119, netFen: 19781, platformFen: 3957, companyFen: 3164, referrerFen: 12660, screeningFen: 0 });
  });

  it('各種金額與比例：加總恆等於淨額，每一份都不是負的', () => {
    for (const amount of [0, 1, 7, 99, 1990, 19900, 39900, 123457]) {
      for (const platformBp of [0, 1, 2000, 3333, 10000]) {
        for (const companyBp of [0, 2000, 10000]) {
          const s = resolveSplit({ default: { platformBp, companyBp }, company: new Map(), referrer: new Map() }, who({ referrer: WANG }), 60);
          const a = computeSplit(amount, s);
          expect(a.platformFen + a.companyFen + a.referrerFen).toBe(a.netFen);
          expect(a.feeFen + a.netFen).toBe(amount);
          for (const v of Object.values(a)) expect(v).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('平台 0%：對方拿全部淨額', () => {
    const s = resolveSplit({ ...EMPTY, default: { platformBp: 0, companyBp: null } }, who({ company: ACME }), 0);
    expect(computeSplit(1000, s)).toMatchObject({ platformFen: 0, companyFen: 1000 });
  });
});

describe('快照讀回、輸入檢查', () => {
  it('存進去的讀得回來；形狀不對回 null', () => {
    const s = resolveSplit(EMPTY, who({ referrer: WANG }));
    expect(parseSnapshot(JSON.stringify(s))).toEqual(s);
    expect(parseSnapshot(s)).toEqual(s);
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot('{')).toBeNull();
    expect(parseSnapshot({ ...s, v: 2 })).toBeNull();
    expect(parseSnapshot({ ...s, platformBp: 12000 })).toBeNull();
    expect(parseSnapshot({ ...s, companyBp: null })).toBeNull();
    expect(parseSnapshot({ ...s, party: { kind: 'company' } })).toBeNull();
  });

  it('百分比 → 萬分比', () => {
    expect(bpFromPercent('20')).toBe(2000);
    expect(bpFromPercent('12.5')).toBe(1250);
    expect(bpFromPercent(0)).toBe(0);
    expect(bpFromPercent('100')).toBe(10000);
    expect(bpFromPercent(null)).toBeNull();
    expect(bpFromPercent('')).toBeNull();
    for (const bad of ['101', '-1', 'abc', '1.234', 12.345, true]) expect(bpFromPercent(bad), String(bad)).toBeUndefined();
    expect(percentLabel(2000)).toBe('20%');
    expect(percentLabel(1250)).toBe('12.5%');
  });

  it('WECHAT_FEE_BP：不設＝60；認不得起不來', () => {
    expect(resolveFeeBp(undefined)).toBe(60);
    expect(resolveFeeBp('38')).toBe(38);
    for (const bad of ['0.6', 'abc', '-1', '5000']) expect(() => resolveFeeBp(bad), bad).toThrow(/WECHAT_FEE_BP/);
  });
});

describe('對帳', () => {
  const s3 = resolveSplit(EMPTY, who({ referrer: WANG }), 60);
  const s2 = resolveSplit(EMPTY, who({ company: ACME }), 60);
  const order = (id: number, snapshot: unknown, status: 'success' | 'refunded' = 'success') => ({
    id, userId: id, outTradeNo: `N${id}`, transactionId: null, scope: 'plan' as const, months: 3, amountFen: 29900, status, paidAt: '2026-11-07T02:00:00Z', snapshot,
  });

  it('每一列：對方與比例的字、金額；沒快照寫「未记录」', () => {
    const rows = ledgerRows([order(1, s3), order(2, null)]);
    expect(rows[0]).toMatchObject({ product: '训练计划 3 个月', party: '某某康复 ＋ 王老师（治疗师）', rates: '平台 20% · 公司 20%／治疗师 80%' });
    expect(rows[0].amounts!.netFen).toBe(29900 - 179);
    expect(rows[1]).toMatchObject({ party: '未记录', amounts: null });
  });

  it('合計只算付款成功、有快照的；依對方合計', () => {
    const rows = ledgerRows([order(1, s3), order(2, s2), order(3, s2, 'refunded'), order(4, null)]);
    const t = ledgerTotals(rows);
    expect(t.orders).toBe(2);
    expect(t.unrecorded).toBe(1);
    expect(t.amountFen).toBe(59800);
    expect(t.platformFen + t.companyFen + t.referrerFen).toBe(t.netFen);
    const by = ledgerByParty(rows);
    expect(by.map(b => b.party).sort()).toEqual(['合作公司 · 某某康复', '某某康复 ＋ 王老师（治疗师）'].sort());
    expect(by.find(b => b.party === '合作公司 · 某某康复')!.orders).toBe(1);
  });
});

describe('篩查渠道（#122，ADR-0020 第 8 點）：從對方那一份先切，最多四方', () => {
  const OTHER = { id: 5, name: '最早那家' };
  const withScreening = (bp: number | null, extra: Partial<SplitRates> = {}): SplitRates => ({
    ...EMPTY,
    company: new Map([[5, { platformBp: null, companyBp: null, screeningBp: bp }]]),
    ...extra,
  });

  it('推薦人＋單位＋篩查渠道：四方，篩查渠道從對方那一份往下取整、零頭歸平台', () => {
    const s = resolveSplit(withScreening(1000), who({ referrer: WANG, screening: OTHER }), 60);
    expect(s.screening).toEqual({ companyId: 5, companyName: '最早那家', bp: 1000 });
    // 淨額 19781；對方 15824；篩查渠道 10% → 1582；剩 14242；單位 20% → 2848；推薦人 11394；平台 3957
    expect(computeSplit(19900, s)).toEqual({ amountFen: 19900, feeFen: 119, netFen: 19781, platformFen: 3957, companyFen: 2848, referrerFen: 11394, screeningFen: 1582 });
  });

  it('只到單位：平台＋單位＋篩查渠道', () => {
    const s = resolveSplit(withScreening(2500), who({ company: ACME, screening: OTHER }), 0);
    expect(computeSplit(10000, s)).toEqual({ amountFen: 10000, feeFen: 0, netFen: 10000, platformFen: 2000, companyFen: 6000, referrerFen: 0, screeningFen: 2000 });
  });

  it('不出現第四方：比例 0、沒設、篩查渠道就是服務單位、沒有篩查渠道（B 轉入或直屬）、全歸平台', () => {
    expect(resolveSplit(withScreening(0), who({ referrer: WANG, screening: OTHER })).screening).toBeNull();
    expect(resolveSplit(withScreening(null), who({ referrer: WANG, screening: OTHER })).screening).toBeNull();
    expect(resolveSplit(EMPTY, who({ referrer: WANG, screening: OTHER })).screening).toBeNull();
    const same = { ...EMPTY, company: new Map([[3, { platformBp: null, companyBp: null, screeningBp: 3000 }]]) };
    expect(resolveSplit(same, who({ referrer: WANG, screening: ACME })).screening).toBeNull();
    expect(resolveSplit(same, who({ company: ACME, screening: ACME })).screening).toBeNull();
    expect(resolveSplit(withScreening(1000), who({ referrer: WANG, screening: null })).screening).toBeNull();
    const none = resolveSplit(withScreening(1000), who({ screening: OTHER }));
    expect(none.screening).toBeNull();
    expect(computeSplit(19900, none)).toMatchObject({ screeningFen: 0, companyFen: 0, referrerFen: 0 });
  });

  it('篩查渠道比例只看單位層：預設那一組、推薦人那一組的 screeningBp 不算', () => {
    const r: SplitRates = {
      default: { platformBp: null, companyBp: null, screeningBp: 5000 },
      company: new Map(),
      referrer: new Map([[7, { platformBp: null, companyBp: null, screeningBp: 5000 }]]),
    };
    expect(resolveSplit(r, who({ referrer: WANG, screening: OTHER })).screening).toBeNull();
  });

  it('服務關係關著（歸屬沒有 screening 這一欄）：快照沒有這一欄，與 #122 之前一字不差', () => {
    const s = resolveSplit(withScreening(1000), who({ referrer: WANG }), 60);
    expect('screening' in s).toBe(false);
    expect(JSON.stringify(s)).toBe(
      '{"v":1,"party":{"kind":"company_referrer","companyId":3,"companyName":"某某康复","referrerId":7,"referrerName":"王老师","referrerKind":"therapist"},"feeBp":60,"platformBp":2000,"companyBp":2000}'
    );
  });

  it('舊快照（#122 之前存的）讀得回來、金額照舊', () => {
    const old = '{"v":1,"party":{"kind":"company_referrer","companyId":3,"companyName":"某某康复","referrerId":7,"referrerName":"王老师","referrerKind":"therapist"},"feeBp":60,"platformBp":2000,"companyBp":2000}';
    const s = parseSnapshot(old)!;
    expect(s).not.toBeNull();
    expect(computeSplit(19900, s)).toEqual({ amountFen: 19900, feeFen: 119, netFen: 19781, platformFen: 3957, companyFen: 3164, referrerFen: 12660, screeningFen: 0 });
  });

  it('各種金額與比例（含四方）：加總恆等於淨額、每一份都不是負的', () => {
    for (const amount of [0, 1, 7, 99, 1990, 19900, 39900, 123457]) {
      for (const platformBp of [0, 1, 2000, 3333, 10000]) {
        for (const companyBp of [0, 2000, 10000]) {
          for (const screeningBp of [1, 999, 2000, 10000]) {
            const r: SplitRates = { default: { platformBp, companyBp }, company: new Map([[5, { platformBp: null, companyBp: null, screeningBp }]]), referrer: new Map() };
            for (const w of [who({ referrer: WANG, screening: OTHER }), who({ company: ACME, screening: OTHER }), who({ referrer: LI, screening: OTHER })]) {
              const a = computeSplit(amount, resolveSplit(r, w, 60));
              expect(a.platformFen + a.companyFen + a.referrerFen + a.screeningFen).toBe(a.netFen);
              expect(a.feeFen + a.netFen).toBe(amount);
              for (const v of Object.values(a)) expect(v).toBeGreaterThanOrEqual(0);
            }
          }
        }
      }
    }
  });

  it('快照讀回：有篩查渠道的讀得回來；形狀不對回 null', () => {
    const s = resolveSplit(withScreening(1000), who({ referrer: WANG, screening: OTHER }));
    expect(parseSnapshot(JSON.stringify(s))).toEqual(s);
    expect(parseSnapshot({ ...s, screening: null })).toEqual({ ...s, screening: null });
    expect(parseSnapshot({ ...s, screening: { companyId: 5, companyName: 'x', bp: 0 } })).toBeNull();
    expect(parseSnapshot({ ...s, screening: { companyId: 5, companyName: 'x', bp: 12000 } })).toBeNull();
    expect(parseSnapshot({ ...s, screening: { companyId: 3, companyName: '同一家', bp: 1000 } })).toBeNull();
    expect(parseSnapshot({ ...s, screening: 'x' })).toBeNull();
    expect(parseSnapshot({ ...s, party: { kind: 'none' }, companyBp: null })).toBeNull();
  });
});

describe('資料層（#122）：比例與服務關係的列 → 設定與歸屬', () => {
  it('ratesFromRows：帶了 screening_bp 才有 screeningBp，只讀單位那幾列', () => {
    const r = ratesFromRows([
      { scope: 'default', ref_id: 0, platform_bp: null, company_bp: null, screening_bp: 9000 },
      { scope: 'company', ref_id: 5, platform_bp: null, company_bp: null, screening_bp: '1500' },
      { scope: 'company', ref_id: 6, platform_bp: 1000, company_bp: null, screening_bp: null },
      { scope: 'referrer', ref_id: 7, platform_bp: null, company_bp: 1000, screening_bp: 9000 },
    ]);
    expect(r.company.get(5)).toEqual({ platformBp: null, companyBp: null, screeningBp: 1500 });
    expect(r.company.get(6)).toEqual({ platformBp: 1000, companyBp: null, screeningBp: null });
    expect(r.default).toEqual({ platformBp: null, companyBp: null });
    expect(r.referrer.get(7)).toEqual({ platformBp: null, companyBp: 1000 });
    expect(ratesFromRows([{ scope: 'company', ref_id: 5, platform_bp: null, company_bp: null }]).company.get(5)).toEqual({ platformBp: null, companyBp: null });
  });

  it('attributionFromServiceRow：推薦人算在服務單位底下；篩查渠道另一欄；沒有這位家長帶 screening: null', () => {
    const row = { screening_id: 5, screening_name: '最早那家', company_id: 3, company_name: '某某康复', referrer_id: 7, referrer_name: '王老师', referrer_kind: 'therapist' };
    const w = attributionFromServiceRow(row);
    expect(w).toEqual({ company: ACME, referrer: { id: 7, name: '王老师', kind: 'therapist', company: ACME }, screening: { id: 5, name: '最早那家' } });
    const s = resolveSplit({ ...EMPTY, company: new Map([[5, { platformBp: null, companyBp: null, screeningBp: 1000 }]]) }, w);
    expect(s.party.kind).toBe('company_referrer');
    expect(s.screening).toEqual({ companyId: 5, companyName: '最早那家', bp: 1000 });

    expect(attributionFromServiceRow({ ...row, referrer_id: null })).toMatchObject({ company: ACME, referrer: null });
    expect(attributionFromServiceRow({ ...row, company_id: null, referrer_id: null, screening_id: null })).toEqual({ company: null, referrer: null, screening: null });
    expect(attributionFromServiceRow(undefined)).toEqual({ company: null, referrer: null, screening: null });
    // 沒有服務關係（直屬）：篩查渠道還在，但沒有對方 → 不出第四方
    const direct = attributionFromServiceRow({ ...row, company_id: null, referrer_id: null });
    expect(resolveSplit({ ...EMPTY, company: new Map([[5, { platformBp: null, companyBp: null, screeningBp: 1000 }]]) }, direct)).toMatchObject({ party: { kind: 'none' }, screening: null });
  });
});

describe('對帳（#122）：篩查渠道那一欄', () => {
  const OTHER = { id: 5, name: '最早那家' };
  const r: SplitRates = { ...EMPTY, company: new Map([[5, { platformBp: null, companyBp: null, screeningBp: 1000 }]]) };
  const s4 = resolveSplit(r, who({ referrer: WANG, screening: OTHER }), 60);
  const s3 = resolveSplit(EMPTY, who({ referrer: WANG }), 60);
  const order = (id: number, snapshot: unknown, status: 'success' | 'refunded' = 'success') => ({
    id, userId: id, outTradeNo: `N${id}`, transactionId: null, scope: 'plan' as const, months: 3, amountFen: 19900, status, paidAt: '2026-11-24T02:00:00Z', snapshot,
  });

  it('每一列：篩查渠道的名字、比例的字、金額；舊快照沒有篩查渠道', () => {
    const [four, old, none] = ledgerRows([order(1, s4), order(2, s3), order(3, null)]);
    expect(four).toMatchObject({ party: '某某康复 ＋ 王老师（治疗师）', screeningName: '最早那家', rates: '平台 20% · 公司 20%／治疗师 80% · 筛查渠道 10%' });
    expect(four.amounts).toMatchObject({ screeningFen: 1582, companyFen: 2848, referrerFen: 11394, platformFen: 3957 });
    expect(old).toMatchObject({ screeningName: null, rates: '平台 20% · 公司 20%／治疗师 80%' });
    expect(old.amounts!.screeningFen).toBe(0);
    expect(none.screeningName).toBeNull();
  });

  it('合計與依對方合計：篩查渠道另計，同一個對方不同篩查渠道分開列', () => {
    const rows = ledgerRows([order(1, s4), order(2, s3), order(3, s4), order(4, s4, 'refunded')]);
    const t = ledgerTotals(rows);
    expect(t.screeningFen).toBe(1582 * 2);
    expect(t.platformFen + t.companyFen + t.referrerFen + t.screeningFen).toBe(t.netFen);
    const by = ledgerByParty(rows);
    expect(by).toHaveLength(2);
    expect(by.find(b => b.screeningName === '最早那家')).toMatchObject({ orders: 2, screeningFen: 3164 });
    expect(by.find(b => b.screeningName === null)).toMatchObject({ orders: 1, screeningFen: 0 });
  });
});

describe('對帳：支付方式（2026-12-22 接支付寶）', () => {
  const s3 = resolveSplit(EMPTY, who({ referrer: WANG }), 60);
  const order = (id: number, channel?: 'alipay') => ({
    id, userId: id, outTradeNo: `N${id}`, transactionId: null, scope: 'plan' as const, months: 3, amountFen: 19900, status: 'success' as const, paidAt: '2026-12-22T02:00:00Z', snapshot: s3, ...(channel ? { channel } : {}),
  });
  it('全是微信：與以前一格不差；有支付寶的才多最後一欄、標頭不只寫微信', () => {
    const wx = splitLedgerCells(ledgerRows([order(1)]));
    const mixed = splitLedgerCells(ledgerRows([order(1), order(2, 'alipay')]));
    expect(wx[0]).toHaveLength(SPLIT_LEDGER_HEADER.length);
    expect(mixed[0]).toEqual([...wx[0], '微信']);
    expect(mixed[1].at(-1)).toBe('支付宝');
    const header = withChannelHeader(SPLIT_LEDGER_HEADER);
    expect(header).toHaveLength(mixed[0].length);
    expect(header).toContain('微信／支付宝订单号');
  });
});
