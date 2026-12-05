import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SERVER_ERROR_ZH_FOR_TEST, serverErrorText } from '../src/i18n/serverErrors';

/** 伺服器錯誤訊息的英文對照（雙語，使用者 2026-12-05）。 */
describe('serverErrorText', () => {
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');

  it('對照表的每一句伺服器都真的會回（伺服器改了句子，這裡會紅）', () => {
    const missing = SERVER_ERROR_ZH_FOR_TEST.filter(zh => !server.includes(zh));
    expect(missing).toEqual([]);
  });

  it('中文畫面原樣回，沒有訊息回中文退路', () => {
    expect(serverErrorText('zh', '验证码错误或已失效，请重新获取。', 'x', 'y')).toBe('验证码错误或已失效，请重新获取。');
    expect(serverErrorText('zh', undefined, '退路', 'fallback')).toBe('退路');
  });

  it('英文畫面：對得上給英文、帶數字的照填、對不上的中文給英文退路、英文原樣', () => {
    expect(serverErrorText('en', '验证码错误或已失效，请重新获取。', 'x', 'fb')).toBe('That code is wrong or has expired. Please request a new one.');
    expect(serverErrorText('en', '验证码错误，还可以再试 2 次。', 'x', 'fb')).toBe('That code is wrong. You can try 2 more times.');
    expect(serverErrorText('en', '验证码错误，还可以再试 1 次。', 'x', 'fb')).toBe('That code is wrong. You can try 1 more time.');
    expect(serverErrorText('en', '请求过于频繁，请 45 秒后再试。', 'x', 'fb')).toBe('Too many requests. Please try again in 45 seconds.');
    expect(serverErrorText('en', '一句没列的中文', 'x', 'fb')).toBe('fb');
    expect(serverErrorText('en', 'Sync failed with status 500', 'x', 'fb')).toBe('Sync failed with status 500');
    expect(serverErrorText('en', '', 'x', 'fb')).toBe('fb');
  });

  it('帶數字的兩句，伺服器的寫法沒變', () => {
    expect(server).toContain('`请求过于频繁，请 ${wait} 秒后再试。`');
    expect(server).toContain('`验证码错误，还可以再试 ${left} 次。`');
  });
});
