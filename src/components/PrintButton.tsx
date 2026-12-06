import { useState } from 'react';
import { Printer } from 'lucide-react';
import { isWeChatBrowser } from './training/device';
import { trFor, useLang } from '../i18n/lang';

/** 微信裡叫不出列印視窗時的那一句。 */
export const PRINT_WECHAT_HINT = '微信里不能直接打印：请点右上角「…」，选「在浏览器打开」，再按一次「打印 / 存成 PDF」。';

/**
 * 「打印 / 存成 PDF」按鈕：呼叫瀏覽器自己的列印（手機上可以選「存成 PDF」），同 T1 報告的做法。
 * 微信內建瀏覽器叫不出列印視窗（家長多半從微信進來），按下去改成說一句怎麼用瀏覽器打開。
 * 自己帶 `print:hidden`：印出來的紙上不需要這顆按鈕。
 */
export default function PrintButton({
  id,
  className = '',
  label,
  onPrint,
}: {
  id: string;
  className?: string;
  label?: string;
  /** 要先準備內容再印（例如整期計劃要先讀）時自己處理；沒給就直接 `window.print()`。 */
  onPrint?: () => void;
}) {
  const [hint, setHint] = useState(false);
  const tr = trFor(useLang());
  const onClick = () => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    if (isWeChatBrowser(ua)) {
      setHint(true);
      return;
    }
    if (onPrint) onPrint();
    else window.print();
  };
  return (
    <div className={`print:hidden space-y-1 ${className}`}>
      <button
        type="button"
        id={id}
        onClick={onClick}
        className="px-3.5 py-2 rounded-xl border border-brand-moss/30 bg-brand-sage/10 hover:bg-brand-sage/30 text-brand-forest text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
      >
        <Printer size={13} />
        {label ?? tr('打印 / 存成 PDF', 'Print / Save as PDF')}
      </button>
      {hint && <p className="text-xs text-brand-charcoal/80 max-w-[16rem] leading-relaxed">{tr(PRINT_WECHAT_HINT, 'WeChat can\'t print directly. Tap "…" at the top right, choose "Open in browser", then tap "Print / Save as PDF" again.')}</p>}
    </div>
  );
}
