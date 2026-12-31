/**
 * 付款連結打開的那一頁（`/pay#<憑證>`，`T1_PAY_LINK`）。付款人不必登入，也不一定是帳號本人；
 * 這一頁只知道金額與帳號的手機尾號。付了沒只聽伺服器的，微信回 ok 不算。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Copy, Loader2 } from 'lucide-react';
import { BeianFooter } from '../components/BeianFooter';
import LangToggle from '../i18n/LangToggle';
import { useTr } from '../i18n/lang';
import { invokeJsapiPay, isInWechat, type JsapiPayParams } from '../utils/wechatPayClient';
import { WORDING_1022 } from '../wording1022';
import { copyText } from './copyText';
import { formatYuan } from './rules';

const TRIES = 5;
const GAP_MS = 1500;

type Order = { priceFen: number; phoneTail: string | null; authorizeUrl: string };
type View =
  | { kind: 'loading' | 'expired' | 'unavailable' | 'paid' | 'unlocked' }
  | { kind: 'order'; order: Order };

const post = async (path: string, body: object) => {
  const resp = await fetch(`/api/t1/pay-link${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { status: resp?.status ?? 0, body: resp ? await resp.json().catch(() => null) : null };
};

export default function PayPage({ token }: { token: string }) {
  const tr = useTr();
  const inWechat = isInWechat();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  /** 微信說付完了、伺服器還沒查到：留著單號給「再查一次」，不叫人重付。 */
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  /** 上一次沒調起付款：可能是這支手機換了微信帳號，下一次先重新授權。 */
  const reauth = useRef(false);
  /** 剛從微信授權回來：還是認不出付款人就停下來給按鈕，不再自動跳。 */
  const cameBack = useRef(new URLSearchParams(location.search).has('back'));

  const open = useCallback(async () => {
    const { status, body } = await post('/open', { token });
    if (body?.state === 'unlocked') return setView({ kind: 'unlocked' });
    if (status === 410 || status === 404) return setView({ kind: 'expired' });
    if (body?.state !== 'pay') return setView({ kind: 'unavailable' });
    if (isInWechat() && !body.authorized && !cameBack.current) return location.replace(body.authorizeUrl);
    setView({ kind: 'order', order: { priceFen: body.priceFen, phoneTail: body.phoneTail, authorizeUrl: body.authorizeUrl } });
  }, [token]);

  useEffect(() => {
    // 記號用過就從網址拿掉：這一頁再轉發給家人，對方照樣自動授權
    if (cameBack.current) history.replaceState(null, '', `/pay#${token}`);
    void open();
  }, [open, token]);

  useEffect(() => { document.title = `${tr('微信支付', 'Pay with WeChat')} · ${tr(WORDING_1022.t1Name, 'Child Development Screening')}`; }, [tr]);

  const confirm = async (outTradeNo: string) => {
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, GAP_MS));
      const { body } = await post('/status', { token, outTradeNo });
      if (body?.state === 'paid') return setView({ kind: 'paid' });
      if (body?.state === 'review') return setNote(tr('已收到付款，但与订单对不上，请联系客服核对，不要重复付款。', "We received a payment that doesn't match the order. Please contact support and don't pay again."));
    }
    setUnconfirmed(outTradeNo);
    setNote(tr('还没有收到付款结果。已经付款的，请稍等一会儿再查一次，不要重复付款。', "We haven't received the result yet. If you've paid, wait a moment and check again. Please don't pay twice."));
  };

  const pay = async (order: Order) => {
    if (reauth.current) return location.replace(order.authorizeUrl);
    const { status, body } = await post('/pay', { token, priceFen: order.priceFen });
    if (body?.state === 'unlocked') return setView({ kind: 'unlocked' });
    if (status === 410) return setView({ kind: 'expired' });
    if (body?.code === 'OPENID_REQUIRED') return location.replace(body.authorizeUrl);
    if (body?.code === 'PRICE_CHANGED') {
      setView({ kind: 'order', order: { ...order, priceFen: body.priceFen } });
      return setNote(tr('价格刚刚更新了，请看清楚金额再付款。', 'The price was just updated. Please check the amount before paying.'));
    }
    if (body?.state !== 'ordered') {
      return setNote(status === 429
        ? tr('操作太频繁了，请过几分钟再试。', 'Too many attempts. Please try again in a few minutes.')
        : tr('暂时没办法付款，请稍后再试。', "Payment isn't available right now. Please try again later."));
    }
    const result = await invokeJsapiPay(body.jsapi as JsapiPayParams);
    if (result === 'ok') return confirm(body.outTradeNo);
    if (result === 'cancel') return setNote(tr('已取消付款，没有扣钱。', 'Payment cancelled. You have not been charged.'));
    // 沒付成：可能是別人剛好替同一個帳號開了新的單（舊單會關掉），先看是不是已經有人付了
    reauth.current = true;
    setNote(tr('没有付成，请再试一次。', "The payment didn't go through. Please try again."));
    await open();
  };

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ledo-accent px-5 text-base font-bold text-white transition cursor-pointer disabled:cursor-default disabled:opacity-40';
  const button = (label: string, job: () => Promise<void>, id?: string) => (
    <button type="button" id={id} className={primary} disabled={busy} onClick={() => void run(job)}>
      {busy && <Loader2 size={18} className="animate-spin" />}
      {label}
    </button>
  );

  const message = (title: string, detail: string, extra?: ReactNode) => (
    <div className="space-y-3 py-2 text-center">
      {extra}
      <h1 role="status" className="text-xl font-bold text-brand-forest">{title}</h1>
      <p className="text-base leading-relaxed text-brand-charcoal">{detail}</p>
    </div>
  );
  const tick = <CheckCircle2 size={48} className="mx-auto text-ledo-accent" aria-hidden="true" />;

  const card = () => {
    switch (view.kind) {
      case 'loading':
        return <p className="flex min-h-40 items-center justify-center gap-2 text-sm text-brand-charcoal/80"><Loader2 size={18} className="animate-spin" />{tr('载入中…', 'Loading…')}</p>;
      case 'paid':
        return message(tr('付款成功', 'Payment received'), tr('回到刚才打开评估的页面，会自动开始。这个页面可以关掉了。', 'Go back to the page where the screening was open. It will start by itself. You can close this page.'), tick);
      case 'unlocked':
        return message(tr('不用再付款了', 'No payment needed'), tr('这个账号已经可以评估。回到刚才打开评估的页面，会自动开始。', 'This account can already take the screening. Go back to the page where it was open and it will start by itself.'), tick);
      case 'expired':
        return message(tr('付款链接过期了', 'This payment link has expired'), tr('请回到评估页面重新生成一个。已经付过的不用再付，评估页面会自动开始。', "Get a new one from the screening page. If you've already paid, don't pay again. The screening will start by itself."));
      case 'unavailable':
        return (
          <div className="space-y-4">
            {message(tr('暂时打不开付款', "Payment can't be opened right now"), tr('请稍后再试。', 'Please try again later.'))}
            {button(tr('再试一次', 'Try again'), open)}
          </div>
        );
      case 'order': {
        const { order } = view;
        return (
          <div className="space-y-5">
            <div>
              <h1 className="text-lg font-bold text-brand-forest">{tr(WORDING_1022.t1Name, 'Child Development Screening')}</h1>
              {order.phoneTail && (
                <p className="mt-1 text-base text-brand-charcoal">{tr(`替手机尾号 ${order.phoneTail} 的账号付款`, `Paying for the account with phone number ending in ${order.phoneTail}`)}</p>
              )}
            </div>
            <p className="text-brand-forest"><span className="text-xl font-bold">¥</span><span className="text-4xl font-black">{formatYuan(order.priceFen)}</span></p>
            {note && <p role="status" className="text-sm font-bold leading-relaxed text-brand-clay">{note}</p>}
            {!inWechat ? (
              <div className="space-y-3">
                <p className="text-base leading-relaxed text-brand-charcoal">{tr('请在微信里打开这个链接付款。', 'Open this link inside WeChat to pay.')}</p>
                <button type="button" className={primary} onClick={() => void copyText(location.href).then(ok => setCopied(ok ? 'yes' : 'no'))}>
                  <Copy size={18} />
                  {copied === 'yes' ? tr('已复制，去微信里点开', 'Copied. Open it in WeChat') : tr('复制付款链接', 'Copy payment link')}
                </button>
                {copied === 'no' && <p className="break-all rounded-xl border border-brand-stone px-3 py-2 text-xs select-all">{location.href}</p>}
              </div>
            ) : unconfirmed ? button(tr('再查一次', 'Check again'), () => confirm(unconfirmed))
              : button(tr('微信支付', 'Pay with WeChat'), () => pay(order), 't1-link-pay')}
            <p className="text-sm leading-relaxed text-brand-charcoal/80">{tr('付一次，这个账号以后都能评估，重新评估不再收费。', 'Pay once. This account can take the screening any time, with no charge for repeats.')}</p>
          </div>
        );
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center bg-brand-cream px-4 py-8">
      <div className="mb-4 flex w-full max-w-md justify-end"><LangToggle /></div>
      <main id="t1-pay-page" data-state={view.kind} className="w-full max-w-md rounded-3xl border border-brand-stone bg-white p-6 shadow-sm">{card()}</main>
      <footer className="mt-auto pt-8 text-brand-charcoal/80"><BeianFooter /></footer>
    </div>
  );
}
