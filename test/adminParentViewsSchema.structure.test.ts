import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

/** 「全部單位」的切換值與查看紀錄（ADR-0025）：schema 與遷移說同一件事、只加不刪、不存家長資料。 */
const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const schema = read('deploy/schema.sql');
const migration = read('deploy/migrations/2026-12-25-admin-parent-views.sql');
const table = (sql: string) => {
  const at = sql.indexOf('CREATE TABLE IF NOT EXISTS `admin_parent_views`');
  expect(at).toBeGreaterThan(-1);
  return sql.slice(at, sql.indexOf('ENGINE=InnoDB', at));
};
const ALL_ENUM = "`selection` ENUM('company','unassigned','all') NOT NULL";

describe('admin_parent_views', () => {
  it('schema 與遷移一字不差；刪家長連帶刪；沒有姓名與手機', () => {
    expect(table(migration)).toBe(table(schema));
    expect(table(schema)).toMatch(/FOREIGN KEY \(`user_id`\) REFERENCES `users` \(`id`\) ON DELETE CASCADE/);
    expect(table(schema)).not.toMatch(/phone|name`/);
  });

  it('切換紀錄多一個值 all', () => {
    expect(schema).toContain(ALL_ENUM);
    expect(migration).toContain(`MODIFY COLUMN ${ALL_ENUM}`);
  });

  it('只加不刪，有驗證句', () => {
    const sql = migration.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    expect(sql.replace('ON DELETE CASCADE', '')).not.toMatch(/\b(DROP|UPDATE|INSERT)\b|\bDELETE FROM\b/i);
    for (const ok of ['admin_switches_all_ok', 'admin_parent_views_table_ok', 'admin_parent_views_user_fk_ok']) expect(sql).toContain(`AS ${ok}`);
  });
});
