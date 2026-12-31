import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startTestApp } from './helpers/httpApp';

/** `T1_PAY_LINK` 的值與相依：認不得、少開 `T1_PAYWALL` 就起不來；專案 A 設了不生效。 */
const KEYS = ['APP_MODE', 'T1_PAYWALL', 'T1_PAY_LINK'] as const;
const saved = Object.fromEntries(KEYS.map(k => [k, process.env[k]]));
beforeEach(() => { vi.resetModules(); });
afterEach(() => { for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : process.env[k] = saved[k]; });

const load = async (mode: string, paywall: string, link: string) => {
  Object.assign(process.env, { APP_MODE: mode, T1_PAYWALL: paywall, T1_PAY_LINK: link });
  return (await import('../server')).app;
};

it('認不得的值、沒開收費：起不來', async () => {
  await expect(load('t1only', '1', 'yes')).rejects.toThrow(/T1_PAY_LINK/);
  vi.resetModules();
  await expect(load('t1only', '', '1')).rejects.toThrow(/T1_PAYWALL/);
}, 90_000);

it('專案 A 設了也是 404', async () => {
  const c = await startTestApp(await load('full', '', '1'));
  const all = await Promise.all(['', '/open', '/pay', '/status'].map(p => c.postJson(`/api/t1/pay-link${p}`, {})));
  expect(all.map(r => r.status)).toEqual([404, 404, 404, 404]);
  await c.close();
}, 90_000);
