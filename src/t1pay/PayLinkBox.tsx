/**
 * 收費頁在微信外的付款方式（`T1_PAY_LINK`）：電腦與平板給二維碼，手機給「复制付款链接」。
 * 在微信裡打開就是付款頁（`PayPage.tsx`），不必登入；這一頁每 3 秒問一次，付好了自動開始。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useTr } from '../i18n/lang';
import { authFetch } from '../utils/api';
import { setT1PayResume } from './access';
import { copyText } from './copyText';

const POLL_MS = 3000;

/** 手機（自己掃不了自己的螢幕）；平板當電腦看，拿手機來掃。 */
const isPhone = (ua: string) => /Mobi/i.test(ua) && !/iPad/i.test(ua);

function PayQr({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="h-56 w-56 rounded-2xl border border-brand-stone bg-white">
      <path d={path} fill="#000" />
    </svg>
  );
}

type Link = { url: string; until: number };

export default function PayLinkBox({ refresh, onUnlocked }: { refresh: () => Promise<boolean>; onUnlocked: () => void }) {
  const tr = useTr();
  const phone = isPhone(navigator.userAgent);
  const [link, setLink] = useState<Link | null>(null);
  const [state, setState] = useState<'making' | 'ready' | 'expired' | 'failed'>('making');
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const done = useRef(false);
  const unlocked = useRef(onUnlocked);
  unlocked.current = onUnlocked;

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    unlocked.current();
  }, []);

  const make = useCallback(async () => {
    setState('making');
    setCopied(null);
    const resp = await authFetch('/api/t1/pay-link', { method: 'POST' }).catch(() => null);
    const body = resp?.ok ? await resp.json().catch(() => null) : null;
    if (body?.alreadyUnlocked) return finish();
    if (typeof body?.url !== 'string' || typeof body.expiresInSec !== 'number') return setState('failed');
    setLink({ url: body.url, until: Date.now() + body.expiresInSec * 1000 });
    setState('ready');
  }, [finish]);

  useEffect(() => {
    // 去微信付款時，手機瀏覽器可能把這一頁收掉：重新載入後要回得來
    setT1PayResume(true);
    void make();
  }, [make]);

  useEffect(() => {
    if (state !== 'ready' && state !== 'expired') return;
    let alive = true;
    let asking = false;
    const ask = async () => {
      if (asking || done.current) return;
      asking = true;
      const ok = await refresh().catch(() => false);
      asking = false;
      if (alive && ok) finish();
    };
    const tick = () => {
      if (state !== 'ready' || document.hidden) return;
      if (link && Date.now() >= link.until) setState('expired');
      void ask();
    };
    // 分頁藏起來就不問；一回來立刻問一次（連結過期了也問：可能就是剛剛付的）
    const onShow = () => { if (!document.hidden) void ask(); };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('pageshow', onShow);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('pageshow', onShow);
    };
  }, [state, link, refresh, finish]);

  const copy = async () => { if (link) setCopied(await copyText(link.url) ? 'yes' : 'no'); };

  const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ledo-accent px-5 text-base font-bold text-white transition cursor-pointer';
  const secondary = 'inline-flex min-h-10 items-center gap-1.5 rounded-full border border-ledo-accent px-4 text-sm font-bold text-ledo-accent-soft-ink cursor-pointer';

  if (state === 'making') {
    return <p className="flex min-h-12 items-center justify-center gap-2 text-sm text-brand-charcoal/80"><Loader2 size={18} className="animate-spin" />{tr('正在准备付款…', 'Getting payment ready…')}</p>;
  }
  if (state !== 'ready' || !link) {
    return (
      <div id="t1-pay-link-expired" className="space-y-3 rounded-2xl bg-brand-cream p-4 text-center text-sm leading-relaxed text-brand-charcoal">
        <p role="status" className="font-bold text-brand-forest">
          {state === 'expired'
            ? phone ? tr('付款链接过期了', 'The payment link has expired') : tr('二维码过期了', 'The QR code has expired')
            : tr('暂时没办法付款，请再试一次', "Payment isn't available right now. Please try again")}
        </p>
        <button type="button" onClick={() => void make()} className={primary}>
          <RefreshCw size={18} />
          {state === 'expired' ? tr('重新生成', 'Get a new one') : tr('再试一次', 'Try again')}
        </button>
      </div>
    );
  }

  const copyLabel = copied === 'yes' ? tr('已复制，去微信里点开', 'Copied. Open it in WeChat') : tr('复制付款链接', 'Copy payment link');
  const fallback = copied === 'no' && (
    <div className="space-y-1.5 text-left text-xs leading-relaxed text-brand-charcoal">
      <p>{tr('这个浏览器不能自动复制，请长按下面的链接复制：', "This browser can't copy for you. Press and hold the link below:")}</p>
      <p className="break-all rounded-xl border border-brand-stone bg-white px-3 py-2 select-all">{link.url}</p>
    </div>
  );
  const waiting = (
    <p role="status" className="flex items-center justify-center gap-2 text-sm text-brand-charcoal/80">
      <Loader2 size={16} className="animate-spin" />
      {tr('付完这里会自动开始评估', 'The screening starts here once payment is done')}
    </p>
  );

  if (phone) {
    return (
      <div id="t1-pay-link" className="space-y-3">
        <button type="button" onClick={() => void copy()} className={primary}>
          {copied === 'yes' ? <Check size={18} /> : <Copy size={18} />}
          {copyLabel}
        </button>
        {fallback}
        <p className="text-sm leading-relaxed text-brand-charcoal">
          {tr('复制后发到微信里点开就能付，不用登录；也可以发给家人代付。30 分钟内有效。', 'Send the link to any WeChat chat and open it there to pay. No login needed, and a family member can pay for you. Valid for 30 minutes.')}
        </p>
        {copied === 'yes' && waiting}
      </div>
    );
  }
  return (
    <div id="t1-pay-link" className="space-y-3 rounded-2xl bg-brand-cream p-5 text-center">
      <p className="text-base font-bold text-brand-forest">{tr('用微信扫一扫付款', 'Scan with WeChat to pay')}</p>
      <div className="flex justify-center"><PayQr text={link.url} label={tr('微信付款二维码', 'WeChat payment QR code')} /></div>
      {waiting}
      <button type="button" onClick={() => void copy()} className={secondary}>
        {copied === 'yes' ? <Check size={16} /> : <Copy size={16} />}
        {copyLabel}
      </button>
      {fallback}
      <p className="text-xs leading-relaxed text-brand-charcoal/80">{tr('30 分钟内有效，也可以发给家人代付。', 'Valid for 30 minutes. A family member can pay for you.')}</p>
    </div>
  );
}
