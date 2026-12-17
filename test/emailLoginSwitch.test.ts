import { describe, it, expect, afterAll } from 'vitest';

/** `EMAIL_LOGIN` 認不得的值：程序起不來（同其他開關，fail-closed）。 */

afterAll(() => {
  process.env.EMAIL_LOGIN = '';
});

describe('EMAIL_LOGIN 的值', () => {
  it('認不得的值（yes）讓 server.ts 載入失敗', async () => {
    process.env.EMAIL_LOGIN = 'yes';
    await expect(import('../server')).rejects.toThrow(/EMAIL_LOGIN is not recognised/);
  }, 60_000);
});
