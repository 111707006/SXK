/**
 * T1 篩查站的收費頁（使用者 2026-12-30）：只有兩樣 —— 一個價錢、一格兌換碼。沒有方案可選。
 * 付了沒只聽伺服器的（`/api/payment/status` 直接問微信）。微信外付不了（H5 還沒替這個網域申請下來）：
 * 留兌換碼，另外給一條可以貼到微信裡打開的連結（帶公司識別碼，免得登入成另一個帳號）；
 * 開了 `T1_PAY_LINK` 就換成付款連結（`PayLinkBox.tsx`）：掃碼或點連結直接付，不必再登入。
 */
import { lazy, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Loader2 } from 'lucide-react';
import LazyBoundary from '../components/LazyBoundary';
import { trFor, useLang } from '../i18n/lang';
import { authFetch } from '../utils/api';
import { goWechatOauth, isInWechat, maybeSilentWechatOauth, startPayment } from '../utils/wechatPayClient';
import { WORDING_1022 } from '../wording1022';
import { setT1PayResume, type T1AccessState } from './access';
import { formatYuan } from './rules';

const PayLinkBox = lazy(() => import('./PayLinkBox'));

const TRIES = 5;
const GAP_MS = 1500;

export default function T1Paywall({ access, refresh, onUnlocked, onBack }: {
  access: T1AccessState;
  refresh: () => Promise<boolean>;
  onUnlocked: () => void;
  onBack: () => void;
}) {
  const lang = useLang();
  const tr = trFor(lang);
  const inWechat = isInWechat();
  const [busy, setBusy] = useState<'pay' | 'redeem' | null>(null);
  const [payNote, setPayNote] = useState<string | null>(null);
  const [codeNote, setCodeNote] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  /** 微信說付完了、伺服器還沒查到：留著單號給「再查一次」，不叫人重付。 */
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  /** 上一次沒調起付款：可能是同一個帳號換了一支微信登入（存的是另一個人的 openid），下一次先重新授權。 */
  const reauth = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (inWechat && access.payReady) {
      setT1PayResume(true);
      void maybeSilentWechatOauth();
    }
    return () => {
      alive.current = false;
      setT1PayResume(false);
    };
  }, [inWechat, access.payReady]);

  const confirm = async (order: string) => {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, GAP_MS));
      const resp = await authFetch(`/api/payment/status?outTradeNo=${encodeURIComponent(order)}`).catch(() => null);
      const body = resp?.ok ? await resp.json().catch(() => null) : null;
      if (!alive.current) return;
      if (body?.status === 'success') return onUnlocked();
      if (body?.review === true) {
        setPayNote(tr('已收到付款，但与订单对不上，请联系客服核对，不要重复付款。', "We received a payment that doesn't match the order. Please contact support and don't pay again."));
        return;
      }
    }
    setUnconfirmed(order);
    setPayNote(tr('还没有收到付款结果。已经付款的，请稍等一会儿再查一次，不要重复付款。', "We haven't received the result yet. If you've paid, wait a moment and check again. Please don't pay twice."));
  };

  const run = async (kind: 'pay' | 'redeem', job: () => Promise<void>) => {
    setBusy(kind);
    try {
      await job();
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const pay = () => run('pay', async () => {
    setPayNote(null);
    // 可能要去微信授權、整頁重載：先記著要回收費頁
    setT1PayResume(true);
    try {
      if (reauth.current) {
        reauth.current = false;
        return await goWechatOauth();
      }
      const out = await startPayment({ scope: 't1' });
      if (out.kind === 'already') return onUnlocked();
      if (out.kind !== 'jsapi') return;
      if (out.result === 'cancel') return setPayNote(tr('已取消付款。', 'Payment cancelled.'));
      if (out.result === 'fail') reauth.current = true;
      if (out.result === 'fail') return setPayNote(tr('没有打开微信支付，请再试一次。', "WeChat Pay didn't open. Please try again."));
      await confirm(out.outTradeNo);
    } catch (err: any) {
      setPayNote(tr(err?.message || '创建订单失败，请稍后重试。', "The order couldn't be created. Please try again later."));
    }
  });

  const redeem = (e: React.FormEvent) => {
    e.preventDefault();
    void run('redeem', async () => {
      setCodeNote(null);
      const resp = await authFetch('/api/t1/redeem', { method: 'POST', body: JSON.stringify({ code }) }).catch(() => null);
      if (!alive.current) return;
      if (resp?.ok) return onUnlocked();
      setCodeNote(
        resp?.status === 400 ? tr('兑换码不正确或已使用。', 'This code is invalid or already used.')
          : resp?.status === 429 ? tr('试得太多次了，请过一小时再试。', 'Too many attempts. Please try again in an hour.')
            : tr('暂时无法兑换，请稍后再试。', "The code couldn't be redeemed. Please try again later.")
      );
    });
  };

  const link = `${location.origin}/${access.companySlug ? `?c=${encodeURIComponent(access.companySlug)}` : ''}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setPayNote(tr('复制不了，请长按上面的网址复制。', "Couldn't copy. Please press and hold the address above to copy it."));
    }
  };

  const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ledo-accent px-5 text-base font-bold text-white transition cursor-pointer disabled:cursor-default disabled:opacity-40';

  return (
    <div id="t1-paywall" className="mx-auto w-full max-w-md animate-fade-in text-left">
      <button type="button" onClick={onBack} className="mb-2 flex min-h-10 items-center gap-1.5 text-sm font-bold text-brand-charcoal/80 cursor-pointer">
        <ArrowLeft size={16} />
        {tr('返回', 'Back')}
      </button>

      <div className="space-y-5 rounded-3xl border border-brand-stone bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-bold text-brand-forest">{tr(WORDING_1022.t1Name, 'Child Development Screening')}</h2>
          <p className="mt-1 text-sm leading-relaxed text-brand-charcoal/80">
            {access.payReady
              ? tr('付一次，这个账号以后都能评估，重新评估不再收费。', 'Pay once. This account can take the screening any time, with no charge for repeats.')
              : tr('输入兑换码就能开始。这个账号以后重新评估，不用再输入。', "Enter a code to start. You won't need one again for this account.")}
          </p>
        </div>

        {access.payReady && (
          <section className="space-y-3">
            <p className="text-brand-forest"><span className="text-xl font-bold">¥</span><span className="text-4xl font-black">{formatYuan(access.priceFen)}</span></p>
            {inWechat ? (
              unconfirmed ? (
                <button type="button" className={primary} disabled={busy !== null} onClick={() => void run('pay', async () => { setPayNote(null); await confirm(unconfirmed); })}>
                  {busy === 'pay' && <Loader2 size={18} className="animate-spin" />}
                  {tr('再查一次', 'Check again')}
                </button>
              ) : (
                <button type="button" id="t1-pay" className={primary} disabled={busy !== null} onClick={() => void pay()}>
                  {busy === 'pay' && <Loader2 size={18} className="animate-spin" />}
                  {tr('微信支付', 'Pay with WeChat')}
                </button>
              )
            ) : access.payLink ? (
              <LazyBoundary><PayLinkBox refresh={refresh} onUnlocked={onUnlocked} /></LazyBoundary>
            ) : (
              <div className="space-y-2 rounded-2xl bg-brand-cream p-4 text-sm leading-relaxed text-brand-charcoal">
                <p className="font-bold text-brand-forest">{tr('请在微信里打开付款', 'Open in WeChat to pay')}</p>
                <p>{tr('复制网址，发到微信里点开，用同一个手机号登录。', 'Copy the address, open it inside WeChat, and log in with the same phone number.')}</p>
                <p className="break-all rounded-xl bg-white px-3 py-2 text-xs select-all">{link}</p>
                <button type="button" onClick={() => void copy()} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-ledo-accent px-4 text-sm font-bold text-ledo-accent-soft-ink cursor-pointer">
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  {copied ? tr('已复制', 'Copied') : tr('复制网址', 'Copy address')}
                </button>
              </div>
            )}
            {payNote && <p role="status" className="text-sm font-bold leading-relaxed text-brand-clay">{payNote}</p>}
          </section>
        )}

        <form onSubmit={redeem} className={`space-y-3 ${access.payReady ? 'border-t border-brand-stone pt-5' : ''}`}>
          <label htmlFor="t1-code" className="block text-sm font-bold text-brand-forest">{tr('有兑换码', 'I have a code')}</label>
          <input
            id="t1-code"
            value={code}
            onChange={e => setCode(e.target.value)}
            placeholder="XXXX-XXXX-XX"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={20}
            className="min-h-12 w-full rounded-2xl border border-brand-stone bg-white px-4 text-base font-bold tracking-widest text-brand-forest"
          />
          {codeNote && <p role="status" className="text-sm font-bold text-brand-clay">{codeNote}</p>}
          <button
            type="submit"
            disabled={busy !== null || code.trim() === ''}
            className={access.payReady ? 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full border-2 border-ledo-accent px-5 text-base font-bold text-ledo-accent-soft-ink cursor-pointer disabled:cursor-default disabled:opacity-40' : primary}
          >
            {busy === 'redeem' && <Loader2 size={18} className="animate-spin" />}
            {tr('兑换', 'Redeem')}
          </button>
        </form>
      </div>
    </div>
  );
}
