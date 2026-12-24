/** 新版後台的彈窗：原生 `<dialog>`，Esc、焦點留在裡面、關掉後焦點回到按鈕都由瀏覽器負責。內容自己捲，標題與關閉一直看得到。 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export default function AdminDialog({
  title,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  /** 報告那種長內容用寬的。 */
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  // layout effect：收拾要在節點拿掉之前跑，`close()` 才能把焦點還給原來那顆按鈕。
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = overflow;
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      // Esc：只通知上一層，由它拿掉這個元件（關閉要連網址一起改）。
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className={`m-auto max-h-[min(92dvh,60rem)] w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl bg-white p-0 text-brand-charcoal shadow-xl backdrop:bg-brand-charcoal/50 ${wide ? 'max-w-4xl' : 'max-w-xl'}`}
    >
      <div className="flex max-h-[min(92dvh,60rem)] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-brand-stone py-2 pl-5 pr-2">
          <h2 className="text-base font-bold text-brand-forest">{title}</h2>
          <button type="button" onClick={onClose} aria-label="关闭" className="grid size-11 shrink-0 place-items-center rounded-xl text-brand-charcoal outline-none hover:bg-brand-sage focus-visible:ring-2 focus-visible:ring-brand-forest">
            <X size={18} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">{children}</div>
      </div>
    </dialog>
  );
}
