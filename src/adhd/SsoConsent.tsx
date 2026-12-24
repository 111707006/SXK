/**
 * 從家庭評估與訓練平台帶手機號過來、這支手機在這裡還沒有帳號：建帳號之前先請使用者看一次條款
 *（docs/specs/client-changes-2026-12-25-four-items.md 第 1 節）。勾選的說法與登入頁（`AuthScreen`）同一句。
 */
import { useState } from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { CombinedLegalBody } from '../components/LegalTerms';
import { SSO_COPY } from '../sso/ssoClient';

interface SsoConsentProps {
  phoneMasked: string;
  /** 送出中：按鈕不能再按。 */
  busy: boolean;
  error: string | null;
  onAccept: () => void;
  /** 不用這支手機：到一般登入頁。 */
  onDecline: () => void;
}

export default function SsoConsent({ phoneMasked, busy, error, onAccept, onDecline }: SsoConsentProps) {
  const [agreed, setAgreed] = useState(false);
  const [needAgree, setNeedAgree] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const message = needAgree && !agreed ? SSO_COPY.consentNeeded : error;

  const termsLink = (text: string) => (
    <button
      type="button"
      onClick={e => {
        e.preventDefault();
        setShowTerms(true);
      }}
      className="text-brand-forest font-bold hover:underline cursor-pointer"
    >
      {text}
    </button>
  );

  return (
    <div id="sso-consent" className="w-full max-w-md bg-white rounded-3xl border border-brand-stone/60 p-6 space-y-4 text-left">
      <h1 className="text-lg font-black text-brand-forest">{SSO_COPY.consentTitle(phoneMasked)}</h1>
      <p className="text-sm leading-relaxed text-brand-charcoal/80">{SSO_COPY.consentBody}</p>
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={agreed}
          onChange={e => setAgreed(e.target.checked)}
          className="w-5 h-5 rounded border-brand-stone/60 accent-brand-forest shrink-0"
        />
        <span className="text-xs text-brand-charcoal/80 leading-relaxed">
          本人已审阅并同意{termsLink('服务及免责条款')}、{termsLink('隐私保护条款')}等声明。
        </span>
      </label>
      {message && (
        <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {message}
        </p>
      )}
      <button
        type="button"
        id="sso-accept-btn"
        disabled={busy}
        onClick={() => (agreed ? onAccept() : setNeedAgree(true))}
        className="w-full min-h-11 rounded-2xl bg-brand-forest text-white text-sm font-extrabold hover:bg-brand-forest-dark disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        {busy ? SSO_COPY.loading : SSO_COPY.consentAccept}
        {!busy && <ArrowRight size={14} aria-hidden="true" />}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onDecline}
        className="w-full min-h-11 text-xs font-bold text-brand-forest hover:underline cursor-pointer"
      >
        {SSO_COPY.consentOther}
      </button>

      {showTerms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowTerms(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="服务及隐私条款"
            className="relative bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-brand-stone/30">
              <h2 className="text-base font-black text-brand-forest">服务及隐私条款</h2>
              <button type="button" onClick={() => setShowTerms(false)} className="min-h-10 px-2 text-xs font-bold text-brand-forest cursor-pointer">
                关闭
              </button>
            </div>
            <div className="overflow-y-auto px-6 py-5 space-y-6 text-xs text-brand-charcoal/80 leading-relaxed">
              <CombinedLegalBody />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
