import { isInWechat, type PayMethod } from '../utils/wechatPayClient';

const NAMES: Record<PayMethod, string> = { alipay: '支付宝', wechat: '微信支付' };

/** 先選哪一個：微信裡只有微信；微信外支付寶排前面（電腦上微信付不了，手機上要再跳一次）。 */
export const defaultPayMethod = (alipay: boolean): PayMethod => (alipay && !isInWechat() ? 'alipay' : 'wechat');

/**
 * 付款方式（伺服器開了支付寶才畫，`/api/unlocks` 的 `alipay`）。
 * 微信裡打不開支付寶，不列出來讓人按了才知道，只寫一句可以怎麼做。
 */
export default function PayMethodPicker({ value, onChange }: { value: PayMethod; onChange: (m: PayMethod) => void }) {
  if (isInWechat()) return <p id="pay-method-hint" className="text-xs text-brand-charcoal/80">想用支付宝付款，请在浏览器打开本页。</p>;
  return (
    <fieldset id="pay-method" className="space-y-2">
      <legend className="text-xs font-bold text-brand-charcoal/80">付款方式</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['alipay', 'wechat'] as const).map(m => (
          <label key={m} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-bold text-brand-forest focus-within:ring-2 focus-within:ring-brand-moss ${value === m ? 'border-brand-forest bg-brand-sage/30' : 'border-brand-stone bg-white'}`}>
            <input type="radio" name="pay-method" value={m} checked={value === m} onChange={() => onChange(m)} className="accent-brand-forest" />
            {NAMES[m]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
