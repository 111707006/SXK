import { describe, expect, it } from 'vitest';
import { isReviewPhone, resolveReviewLogin } from '../src/reviewLogin';

describe('審核專用的測試帳號（REVIEW_LOGIN_*）', () => {
  it('都沒設＝關著', () => {
    expect(resolveReviewLogin(undefined, undefined)).toBeNull();
    expect(resolveReviewLogin('', '  ')).toBeNull();
  });

  it('兩個都設好才開', () => {
    expect(resolveReviewLogin(' 19900001111 ', '482913')).toEqual({ phone: '19900001111', code: '482913' });
  });

  it('設一半起不來', () => {
    expect(() => resolveReviewLogin('19900001111', undefined)).toThrow(/一起设/);
    expect(() => resolveReviewLogin(undefined, '482913')).toThrow(/一起设/);
  });

  it('格式不對起不來', () => {
    expect(() => resolveReviewLogin('1990000111', '482913')).toThrow(/11 位/);
    expect(() => resolveReviewLogin('19900001111', '48291')).toThrow(/6 位/);
  });

  it('好猜的碼不收', () => {
    for (const code of ['000000', '888888', '123456', '654321']) {
      expect(() => resolveReviewLogin('19900001111', code)).toThrow(/好猜/);
    }
  });

  it('只認那一支號碼', () => {
    const review = resolveReviewLogin('19900001111', '482913');
    expect(isReviewPhone(review, '19900001111')).toBe(true);
    expect(isReviewPhone(review, '19900001112')).toBe(false);
    expect(isReviewPhone(null, '19900001111')).toBe(false);
  });
});
