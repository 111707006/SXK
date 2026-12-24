import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { SSO_TARGETS } from '../src/sso/link';

/** `sso_codes`（跨站免重新登入，2026-12-25）：schema、遷移與程式碼說同一件事；只加不刪；只存雜湊；一定有期限。 */

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const schema = read('deploy/schema.sql');
const migration = read('deploy/migrations/2026-12-25-sso-codes.sql');

function tableBlock(sql: string): string {
  const start = sql.indexOf('CREATE TABLE IF NOT EXISTS `sso_codes`');
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf('ENGINE=InnoDB', start));
}

describe('sso_codes', () => {
  const block = tableBlock(schema);

  it('schema 與遷移的 CREATE TABLE 一字不差', () => {
    expect(tableBlock(migration)).toBe(block);
  });

  it('只存雜湊（CHAR(64)、唯一），沒有放明碼或手機號的欄位', () => {
    expect(block).toContain('`code_hash` CHAR(64) NOT NULL');
    expect(block).toContain('UNIQUE KEY `uk_sso_code_hash` (`code_hash`)');
    expect(block).not.toMatch(/`code` |`phone`/);
  });

  it('到期必填、用過就記 used_at；target 就是 SSO_TARGETS；刪家長連帶刪', () => {
    expect(block).toContain('`expires_at` DATETIME NOT NULL,');
    expect(block).toContain('`used_at` DATETIME NULL,');
    expect(block).toContain(`\`target\` ENUM(${SSO_TARGETS.map(t => `'${t}'`).join(',')}) NOT NULL`);
    expect(block).toMatch(/FOREIGN KEY \(`user_id`\) REFERENCES `users` \(`id`\) ON DELETE CASCADE/);
  });

  it('遷移只加不刪、可重跑，有驗證句', () => {
    const sql = migration.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    expect(sql.replace('ON DELETE CASCADE', '')).not.toMatch(/\b(DROP|UPDATE|ALTER|INSERT)\b|\bDELETE FROM\b/i);
    for (const ok of ['sso_codes_table_ok', 'sso_codes_used_at_ok', 'sso_codes_expiry_required_ok', 'sso_codes_fk_ok']) {
      expect(sql).toContain(`AS ${ok}`);
    }
  });
});

describe('nginx：三個對外的站都把 /internal/ 擋成 404', () => {
  it('A、B、成人篩查的 443 那一段都有', () => {
    const conf = read('deploy/nginx.conf').split('\n').filter(l => !l.trim().startsWith('#')).join('\n');
    const servers = conf.split(/^server \{/m).filter(s => /listen 443/.test(s) && /proxy_pass/.test(s));
    expect(servers).toHaveLength(3);
    for (const s of servers) expect(s).toMatch(/location \/internal\/ \{\s*return 404;\s*\}/);
  });
});
