import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { formatYuan, isT1Locked, readT1PriceFen, yuanInputToFen } from '../src/t1pay/rules';
import { visibleTabs } from '../src/admin/adminView';

describe('要不要擋', () => {
  it('公司沒開收費：誰都不擋', () => {
    expect(isT1Locked({ charged: false, unlock: { revoked: true }, paid: false })).toBe(false);
  });
  it('開了收費：沒解鎖擋、解鎖放行、收回之後就算付過也擋', () => {
    expect(isT1Locked({ charged: true, unlock: null, paid: false })).toBe(true);
    expect(isT1Locked({ charged: true, unlock: { revoked: false }, paid: false })).toBe(false);
    expect(isT1Locked({ charged: true, unlock: { revoked: true }, paid: true })).toBe(true);
  });
  it('付了款而解鎖那一列沒寫進去：照樣放行', () => {
    expect(isT1Locked({ charged: true, unlock: null, paid: true })).toBe(false);
  });
});

describe('價錢', () => {
  it('預設 ¥9.9；認不得的值丟錯，不猜', () => {
    expect(formatYuan(readT1PriceFen(undefined))).toBe('9.9');
    expect(readT1PriceFen('1990')).toBe(1990);
    for (const bad of ['9.9', '0', '-1', '1e3', 'free', '100001']) expect(() => readT1PriceFen(bad), bad).toThrow(/T1_PRICE_FEN/);
    expect([formatYuan(1000), formatYuan(1995)]).toEqual(['10', '19.95']);
  });
});

it('後台填的元換成分：不走浮點；空的是預設、看不懂是 undefined', () => {
  expect(['9.9', '19.90', '1000', '0.01', ' 5 '].map(yuanInputToFen)).toEqual([990, 1990, 100_000, 1, 500]);
  expect(yuanInputToFen(' ')).toBeNull();
  for (const bad of ['0', '1000.01', '9.999', '-1', '9,9', 'abc', '.5']) expect(yuanInputToFen(bad), bad).toBeUndefined();
});

it('後台分頁：只有篩查系統、開關開著、全域管理員看得到', () => {
  const god = { role: 'global_admin' } as any;
  const has = (who: any, shape: any) => visibleTabs(who, shape).some(t => t.id === 't1Paywall');
  expect(has(god, { multiCompany: true, projectA: false, t1Paywall: true })).toBe(true);
  expect(has(god, { multiCompany: true, projectA: false })).toBe(false);
  expect(has(god, { multiCompany: true, projectA: true, t1Paywall: true })).toBe(false);
  expect(has({ role: 'company_member' }, { multiCompany: true, projectA: false, t1Paywall: true })).toBe(false);
});

it('遷移只加不刪，四張表與 schema.sql 一字不差', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
  const migration = read('deploy/migrations/2026-12-30-t1-paywall.sql');
  const schema = read('deploy/schema.sql');
  expect(migration).not.toMatch(/^\s*(DROP|DELETE|TRUNCATE)\b/m);
  const tables = migration.match(/CREATE TABLE IF NOT EXISTS `t1_[\s\S]*?ENGINE=[^;]*;/g)!;
  expect(tables).toHaveLength(4);
  for (const t of tables) expect(schema).toContain(t);
});
