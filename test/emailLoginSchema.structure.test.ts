import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * 邮箱验证码登入（ADR-0023）：schema 與遷移說同一件事；只加不刪；不碰舊的 `users.email`。
 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const schema = read('deploy/schema.sql');
const migration = read('deploy/migrations/2026-12-17-email-login.sql');
const sqlOnly = (sql: string) => sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');

function block(sql: string, table: string): string {
  const start = sql.indexOf(`CREATE TABLE IF NOT EXISTS \`${table}\``);
  expect(start, table).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf('ENGINE=InnoDB', start));
}

describe('email_codes', () => {
  it('schema 與遷移的 CREATE TABLE 一字不差（不算註解）', () => {
    expect(sqlOnly(block(schema, 'email_codes')).trim()).toBe(sqlOnly(block(migration, 'email_codes')).trim());
  });

  it('與 sms_codes 同樣的防護欄位，另有 purpose', () => {
    const b = block(schema, 'email_codes');
    for (const col of ['`code_hash`', '`attempts`', '`consumed_at`', '`expires_at`', '`request_ip`', "`purpose` ENUM('login','bind')"]) {
      expect(b).toContain(col);
    }
  });
});

describe('users.login_email', () => {
  it('schema 的欄位與唯一鍵＝遷移加的', () => {
    const users = block(schema, 'users');
    expect(users).toContain('`login_email` VARCHAR(254) NULL,');
    expect(users).toContain('UNIQUE KEY `uk_company_login_email` (`company_key`, `login_email`)');
    expect(migration).toContain('ADD COLUMN `login_email` VARCHAR(254) NULL AFTER `phone`');
    expect(migration).toContain('ADD UNIQUE KEY `uk_company_login_email` (`company_key`, `login_email`)');
    // 欄位位置：schema 裡緊接在 phone 後面（與 AFTER `phone` 一致）
    expect(users.indexOf('`login_email`')).toBeGreaterThan(users.indexOf('`phone` VARCHAR(20)'));
    expect(users.indexOf('`login_email`')).toBeLessThan(users.indexOf('`email` VARCHAR(255)'));
  });

  it('遷移只加不刪、不碰舊的 email／password 欄、有驗證句', () => {
    const sql = sqlOnly(migration);
    expect(sql).not.toMatch(/\bDROP\b|\bDELETE\b|\bUPDATE\b/i);
    expect(sql).not.toMatch(/`email`\s*=|`password`/);
    for (const ok of ['email_codes_table_ok', 'users_login_email_ok', 'users_login_email_key_ok']) {
      expect(migration).toContain(`AS ${ok}`);
    }
  });

  it('資料層讀寫的是 login_email，不是舊的 users.email', () => {
    const db = read('src/db/mysql.ts');
    const section = db.slice(db.indexOf('邮箱验证码登入与绑定'), db.indexOf('---- Partner company'));
    expect(section).toContain('login_email');
    expect(section).not.toMatch(/\bu\.email\b|\bf\.email\b|SET email\b|\(email, company_id\)/);
  });
});
