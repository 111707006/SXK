import { beforeEach, describe, expect, it, vi } from 'vitest';
import { capturePayReturn, clearPayReturn } from '../src/utils/payReturn';

/** 從支付寶回來的網址：認單號、把整串參數從網址列拿掉、記在這個分頁。 */
const NO = 'SXK20261222220000ABCDEFGH';
let saved: Map<string, string>;
let store: Storage;
const replaceState = vi.fn();
beforeEach(() => {
  saved = new Map();
  store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); }, removeItem: (k: string) => { saved.delete(k); } } as unknown as Storage;
  replaceState.mockReset();
  vi.stubGlobal('history', { state: null, replaceState });
});
const at = (search: string) => ({ search, pathname: '/', hash: '' }) as Location;

describe('capturePayReturn', () => {
  it('認得單號：清掉網址上的參數，重新載入還在，處理完才清', () => {
    expect(capturePayReturn(at(`?pay_order=${NO}&total_amount=79.90&sign=abc`), store)).toBe(NO);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(capturePayReturn(at(''), store)).toBe(NO);
    clearPayReturn(store);
    expect(capturePayReturn(at(''), store)).toBeNull();
  });
  it('一般進站：不動網址、沒有單號', () => {
    expect(capturePayReturn(at('?c=demo'), store)).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
  it('單號形狀不對：不理；存不進 sessionStorage 也照樣回單號', () => {
    expect(capturePayReturn(at('?pay_order=%3Cscript%3E'), store)).toBeNull();
    expect(capturePayReturn(at(`?pay_order=${NO}`), null)).toBe(NO);
  });
});
