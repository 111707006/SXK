import { describe, expect, it } from 'vitest';
import { ADHD_SEARCH_MAX, adhdSearchSql } from '../src/admin/adminStore';

describe('受評者列表的搜尋條件', () => {
  it('空的、只有空白、不是字串 → 不篩', () => {
    expect(adhdSearchSql('')).toBeNull();
    expect(adhdSearchSql('   ')).toBeNull();
    expect(adhdSearchSql(undefined)).toBeNull();
    expect(adhdSearchSql(['a'])).toBeNull();
  });

  it('搜尋字只進參數，不進 SQL 字串', () => {
    const found = adhdSearchSql("  王' OR 1=1 --  ")!;
    expect(found.sql).toBe("(a.subject_name LIKE ? ESCAPE '|' OR u.phone LIKE ? ESCAPE '|')");
    expect(found.params).toEqual(["%王' OR 1=1 --%", "%王' OR 1=1 --%"]);
  });

  it('萬用字元當成一般字', () => {
    expect(adhdSearchSql('50%_a|b')!.params[0]).toBe('%50|%|_a||b%');
  });

  it('太長的截到上限', () => {
    expect(adhdSearchSql('x'.repeat(200))!.params[0]).toBe(`%${'x'.repeat(ADHD_SEARCH_MAX)}%`);
  });
});
