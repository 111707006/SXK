import { useEffect } from 'react';
import { setLang, useBilingual, useLang } from './lang';

/**
 * 語言切換鈕（`T1_BILINGUAL` 開著才出現）：「中文｜EN」兩格，目前那一格反白。
 * 也負責把 `<html lang>` 跟著換（螢幕閱讀器與瀏覽器翻譯靠它）。
 */
export default function LangToggle({ className = '' }: { className?: string }) {
  const bilingual = useBilingual();
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  }, [lang]);
  if (!bilingual) return null;
  const cell = (value: 'zh' | 'en', label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={lang === value}
      lang={value === 'en' ? 'en' : 'zh-CN'}
      onClick={() => setLang(value)}
      className={`min-h-9 rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
        lang === value ? 'bg-ledo-accent text-white' : 'text-ledo-ink-2 hover:text-ledo-ink'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div
      id="lang-toggle"
      role="radiogroup"
      aria-label={lang === 'en' ? 'Language' : '语言'}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full border border-ledo-line bg-white p-0.5 ${className}`}
    >
      {cell('zh', '中文')}
      {cell('en', 'EN')}
    </div>
  );
}
