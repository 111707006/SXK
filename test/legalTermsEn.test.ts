import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BUILTIN_LEGAL_TERMS, englishDate, LEGAL_LAST_UPDATED, LEGAL_LAST_UPDATED_EN } from '../src/components/LegalTerms';
import { PrivacyTermsEn, ServiceTermsEn } from '../src/legal/EnglishTerms';

/**
 * 條款的英文譯本（使用者 2026-12-05：T1 英文版的條款要英文，`src/legal/EnglishTerms.tsx`）。
 * 中文內建條款改了段落或條列，英文要一起改：這裡對兩邊的標題、條列、加粗數目。
 */
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const shape = (html: string) => ({
  headings: count(html, /<h4/g),
  items: count(html, /<li/g),
  bold: count(html, /<strong/g),
  paragraphs: count(html, /<p/g),
});

describe('條款的英文譯本', () => {
  for (const [key, en] of [['service', ServiceTermsEn], ['privacy', PrivacyTermsEn]] as const) {
    it(`${key}：標題、條列、加粗、段落數與中文內建版一樣`, () => {
      const zh = renderToStaticMarkup(BUILTIN_LEGAL_TERMS[key]());
      expect(shape(renderToStaticMarkup(en()))).toEqual(shape(zh));
    });

    it(`${key}：除了法規中文原名與公司中文全名，沒有中文`, () => {
      const text = renderToStaticMarkup(en())
        .replace(/<[^>]+>/g, '')
        .replace(/《[^》]+》/g, '')
        .replace(/森跃诺动健康科技有限公司/g, '');
      expect(text).not.toMatch(/[一-鿿]/);
    });
  }

  it('落款的日期：內建那一天、後台存的中文日期都換成英文', () => {
    expect(englishDate(LEGAL_LAST_UPDATED)).toBe(LEGAL_LAST_UPDATED_EN);
    expect(englishDate('2026年11月7日')).toBe('November 7, 2026');
    expect(englishDate('not a date')).toBe('not a date');
  });
});
