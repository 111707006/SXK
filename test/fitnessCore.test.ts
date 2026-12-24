import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isFitnessMemberId, newFitnessMemberId, resolveFitnessConfig, resolveFitnessPrices } from '../src/fitness/core';
import { FITNESS_DAYS, fitnessStateOf, nextFitnessRange } from '../src/fitness/pass';
import { ledgerRows } from '../src/revenueSplit/ledger';

const SECRET = 's'.repeat(32);
const URL_OK = 'https://fit.example/app';
const config = (over: Record<string, string>) => resolveFitnessConfig({ FITNESS_H5_URL: URL_OK, FITNESS_PARTNER_SECRET: SECRET, ...over } as NodeJS.ProcessEnv);

describe('設定', () => {
  it('兩個都沒設＝還沒開放；都設好才開', () => {
    expect(resolveFitnessConfig({})).toBeNull();
    expect(config({ FITNESS_H5_URL: ' ', FITNESS_PARTNER_SECRET: '' })).toBeNull();
    expect(config({})).toEqual({ h5Url: URL_OK, secret: SECRET });
  });
  it.each([
    ['只有網址', { FITNESS_PARTNER_SECRET: '' }],
    ['只有密鑰', { FITNESS_H5_URL: '' }],
    ['密鑰太短', { FITNESS_PARTNER_SECRET: 's'.repeat(31) }],
    ['http', { FITNESS_H5_URL: 'http://fit.example' }],
    ['不是網址', { FITNESS_H5_URL: 'fit.example' }],
    ['帶 #', { FITNESS_H5_URL: `${URL_OK}#x` }],
    ['空的 #', { FITNESS_H5_URL: `${URL_OK}#` }],
    ['帶帳號密碼', { FITNESS_H5_URL: 'https://a:b@fit.example' }],
    ['跟內部密鑰同一串', { SESSION_SECRET: SECRET }],
    ['跟交接密鑰同一串', { HANDOFF_SECRET: SECRET }],
  ])('%s：起不來', (_name, over) => {
    expect(() => config(over)).toThrow();
  });
  it('錯誤訊息不印密鑰', () => {
    try { config({ SESSION_SECRET: SECRET }); } catch (err: any) { expect(err.message).not.toContain(SECRET); }
  });
});

describe('價格', () => {
  it('五種月數任意幾個；沒設是 null', () => {
    expect(resolveFitnessPrices(undefined)).toBeNull();
    expect(resolveFitnessPrices(' ')).toBeNull();
    expect(resolveFitnessPrices('9:80000, 1:9900')).toEqual({ 1: 9900, 9: 80000 });
  });
  it.each(['2:100', '1:0', '1:-5', '1:9.9', '1:100,1:200', '1', '1:100,', 'abc'])('%s 起不來', raw => {
    expect(() => resolveFitnessPrices(raw)).toThrow(/FITNESS_PRICES_FEN/);
  });
});

describe('會員日期', () => {
  const today = '2026-12-25';
  it('第一次從今天起算，頭尾都含；9 個月是 270 天', () => {
    expect(nextFitnessRange([], today, 1)).toEqual({ startsOn: today, endsOn: '2027-01-23' });
    expect(FITNESS_DAYS[9]).toBe(270);
  });
  it('續買接在後面；已經到期就從今天', () => {
    expect(nextFitnessRange([{ startsOn: '2026-12-01', endsOn: '2026-12-30' }], today, 1).startsOn).toBe('2026-12-31');
    expect(nextFitnessRange([{ startsOn: '2026-10-01', endsOn: '2026-10-30' }], today, 1).startsOn).toBe(today);
  });
  it('狀態：有效時迄日含續買的那一段；最後一天還有效；到期回最後的迄日', () => {
    const passes = [{ startsOn: '2026-12-01', endsOn: '2026-12-25' }, { startsOn: '2026-12-26', endsOn: '2027-01-24' }];
    expect(fitnessStateOf(passes, today)).toMatchObject({ active: true, endsOn: '2027-01-24' });
    expect(fitnessStateOf(passes.slice(0, 1), today)).toEqual({ active: true, endsOn: '2026-12-25', daysLeft: 1 });
    expect(fitnessStateOf(passes.slice(0, 1), '2026-12-26')).toEqual({ active: false, endsOn: '2026-12-25', daysLeft: null });
    expect(fitnessStateOf([], today)).toEqual({ active: false, endsOn: null, daysLeft: null });
  });
});

it('會員編號是亂數，形狀固定', () => {
  const a = newFitnessMemberId();
  expect(isFitnessMemberId(a)).toBe(true);
  expect(newFitnessMemberId()).not.toBe(a);
  for (const bad of ['fm_1', `${a}x`, a.toUpperCase(), 7, null]) expect(isFitnessMemberId(bad)).toBe(false);
});

describe('資料表', () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const schema = read('deploy/schema.sql');
  const migration = read('deploy/migrations/2026-12-25-fitness.sql');
  const code = (sql: string) => sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  const block = (sql: string, table: string) => {
    const from = sql.indexOf(`CREATE TABLE IF NOT EXISTS \`${table}\``);
    expect(from).toBeGreaterThan(-1);
    return sql.slice(from, sql.indexOf('\n)', from));
  };

  it.each(['fitness_passes', 'fitness_tickets'])('%s：遷移與 schema.sql 一字不差', table => {
    expect(block(migration, table)).toBe(block(schema, table));
  });
  it('一筆付款只發一段、一張票據一列，都由唯一鍵擋；票據只存雜湊', () => {
    expect(block(schema, 'fitness_passes')).toContain('UNIQUE KEY `uk_fitness_pass_payment` (`payment_id`)');
    expect(block(schema, 'fitness_tickets')).toContain('UNIQUE KEY `uk_fitness_ticket` (`ticket_hash`)');
    expect(block(schema, 'fitness_tickets')).toContain('CHAR(64)');
  });
  it('遷移只加不刪，三個驗證句，分號只在行尾', () => {
    const sql = code(migration);
    expect(sql).not.toMatch(/^\s*(ALTER|DROP|UPDATE|DELETE|INSERT)/im);
    expect(sql.match(/AS \w+_ok\b/g)).toHaveLength(3);
    expect(sql.split('\n').filter(l => /;(?!\s*$)/.test(l))).toEqual([]);
  });
  /** `migrate.mjs` 每次把全部遷移再跑一遍：寫死整串 ENUM 的那一種，重跑時會把後來加的值拿掉。 */
  it.each([
    ['2026-10-24-payments-plan.sql', 'plan'],
    ['2026-12-25-fitness.sql', 'fitness'],
  ])('%s：payments.scope 從現在的定義接著加 %s，不寫死整串', (file, value) => {
    const sql = code(read(`deploy/migrations/${file}`));
    expect(sql).not.toMatch(/MODIFY (COLUMN )?`scope` ENUM/i);
    expect(sql).toContain(`LOCATE('''${value}''', @scope_type) > 0,\n  'SELECT 1',`);
    expect(sql).toContain(`LEFT(@scope_type, CHAR_LENGTH(@scope_type) - 1), ',''${value}'') NOT NULL DEFAULT ''t3''')`);
  });
});

it('清分對帳寫得出商品名與月數', () => {
  const order = { id: 1, userId: 1, outTradeNo: 'N1', transactionId: null, scope: 'fitness' as const, months: 9, amountFen: 100, status: 'success' as const, paidAt: null, snapshot: null };
  expect(ledgerRows([order])[0].product).toBe('线上体适能训练 9 个月');
});
