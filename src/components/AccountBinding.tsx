import { useEffect, useState } from 'react';
import { KeyRound, Link2, Mail, Smartphone } from 'lucide-react';
import { trFor, useLang } from '../i18n/lang';
import { serverErrorText } from '../i18n/serverErrors';
import { normalizeEmail } from '../utils/emailAddress';

/**
 * 個人中心的「绑定邮箱／绑定手机号」（ADR-0023，伺服器開關 `EMAIL_LOGIN`；呼叫端只在開著時畫）。
 *
 * 手機號帳號綁邮箱、邮箱帳號綁手機號：送驗證碼 → 輸入 → 綁好之後兩種方式登入都是同一個帳號。
 * 已經兩種都有就只顯示兩行；不做解綁與更換（要改請聯繫客服）。
 * 那個邮箱／手機號已經是別的帳號的：伺服器回 409 並說清楚，**不合併帳號**。
 */

interface Identity {
  phone: string | null;
  email: string | null;
}

const PHONE_PATTERN = /^1[3-9]\d{9}$/;

/**
 * `only`／`startOpen`／`onBound`／`bare`：交接卡（`HandoffCard`）借用同一個綁定流程 —— 只綁手機號、表單直接打開、
 * 綁好通知呼叫端、不畫「登录方式」標題與兩行現況。個人頁不帶這幾個，畫法照舊。
 */
export default function AccountBinding({
  token,
  only,
  startOpen = false,
  onBound,
  bare = false,
}: {
  token: string;
  only?: 'phone' | 'email';
  startOpen?: boolean;
  onBound?: (identity: Identity) => void;
  bare?: boolean;
}) {
  const lang = useLang();
  const tr = trFor(lang);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [open, setOpen] = useState(startOpen);
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/account/identity', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (alive && body) setIdentity({ phone: body.phone ?? null, email: body.email ?? null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (!identity) return null;
  // 要綁的是缺的那一種；兩種都有就不給綁（不做更換）。
  const missing: 'email' | 'phone' | null = !identity.email ? 'email' : !identity.phone ? 'phone' : null;
  const target: 'email' | 'phone' | null = only ? (identity[only] ? null : only) : missing;

  const post = async (path: string, body: unknown) => {
    const resp = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    let data: any = {};
    try {
      data = await resp.json();
    } catch {
      /* 非 JSON：照狀態碼給退路的字 */
    }
    return { resp, data };
  };

  const readValue = (): string | null => {
    if (target === 'email') return normalizeEmail(value);
    return PHONE_PATTERN.test(value.trim()) ? value.trim() : null;
  };
  const badValue = () =>
    target === 'email'
      ? tr('请填写正确的邮箱地址', 'Please enter a valid email address.')
      : tr('请填写正确的 11 位手机号码', 'Please enter a valid 11-digit mainland China mobile number.');

  const requestCode = async () => {
    setError(null);
    setNotice(null);
    const v = readValue();
    if (!v) return setError(badValue());
    setBusy(true);
    try {
      const { resp, data } = await post(
        target === 'email' ? '/api/account/email/request' : '/api/account/phone/request',
        target === 'email' ? { email: v, lang } : { phone: v, lang },
      );
      if (!resp.ok) {
        if (typeof data.retryAfterSec === 'number') setCooldown(data.retryAfterSec);
        throw new Error(serverErrorText(lang, data.error, '验证码发送失败，请稍后再试', 'Could not send the code. Please try again later.'));
      }
      setCodeSent(true);
      setCooldown(typeof data.cooldownSec === 'number' ? data.cooldownSec : 60);
      setNotice(target === 'email'
        ? tr('验证码已发送，请查收邮件。', 'Code sent. Please check your email.')
        : tr('验证码已发送，请查收短信。', 'Code sent. Please check your text messages.'));
    } catch (err: any) {
      setError(err.message || tr('网络连接异常，请重试', 'Network error. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError(null);
    setNotice(null);
    const v = readValue();
    if (!v) return setError(badValue());
    if (!/^\d{6}$/.test(code.trim())) return setError(tr('请填写 6 位验证码', 'Please enter the 6-digit code.'));
    setBusy(true);
    try {
      const { resp, data } = await post(
        target === 'email' ? '/api/account/email/verify' : '/api/account/phone/verify',
        target === 'email' ? { email: v, code: code.trim() } : { phone: v, code: code.trim() },
      );
      if (!resp.ok) throw new Error(serverErrorText(lang, data.error, '绑定失败，请稍后再试', 'Linking failed. Please try again later.'));
      const bound = { phone: data.phone ?? null, email: data.email ?? null };
      setIdentity(bound);
      setOpen(false);
      setValue('');
      setCode('');
      setCodeSent(false);
      setNotice(tr('绑定成功，以后两种方式都能登录这个账户。', 'Linked. You can now log in to this account either way.'));
      onBound?.(bound);
    } catch (err: any) {
      setError(err.message || tr('网络连接异常，请重试', 'Network error. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full pl-8 pr-3 py-2 bg-white border border-brand-stone/60 focus:border-brand-forest rounded-lg text-xs outline-none';

  return (
    <div id={bare ? undefined : 'profile-binding-section'} className={bare ? 'space-y-2.5' : 'pt-3.5 space-y-2.5'}>
      {!bare && (<>
      <h4 className="font-extrabold text-brand-forest flex items-center gap-1.5">
        <Link2 size={13} className="text-brand-moss" />
        {tr('登录方式', 'Login methods')}
      </h4>
      <div className="space-y-1 text-xs text-brand-charcoal/80">
        <div className="flex items-center gap-1.5">
          <Smartphone size={12} className="text-brand-moss" />
          <span>{tr('手机号', 'Phone')}：</span>
          <span className="font-bold text-brand-forest">{identity.phone ?? tr('未绑定', 'Not linked')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Mail size={12} className="text-brand-moss" />
          <span>{tr('邮箱', 'Email')}：</span>
          <span className="font-bold text-brand-forest break-all">{identity.email ?? tr('未绑定', 'Not linked')}</span>
        </div>
      </div>
      </>)}

      {notice && <p className="text-xs font-bold text-emerald-700">{notice}</p>}
      {error && <p className="text-xs font-bold text-rose-700">{error}</p>}

      {target && !open && (
        <button
          type="button"
          id={`profile-bind-${target}-open`}
          onClick={() => {
            setOpen(true);
            setNotice(null);
          }}
          className="w-full px-3 py-2 bg-white hover:bg-brand-sage/20 border border-brand-stone/40 text-brand-forest rounded-lg text-xs font-bold transition cursor-pointer text-left"
        >
          {target === 'email' ? tr('绑定邮箱', 'Bind email') : tr('绑定手机号', 'Bind phone')}
        </button>
      )}

      {target && open && (
        <div className="space-y-2">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-brand-charcoal/80">
              {target === 'email' ? <Mail size={12} /> : <Smartphone size={12} />}
            </span>
            <input
              id={`profile-bind-${target}-value`}
              type={target === 'email' ? 'email' : 'tel'}
              inputMode={target === 'email' ? 'email' : 'numeric'}
              maxLength={target === 'email' ? 254 : 11}
              value={value}
              onChange={e => setValue(target === 'email' ? e.target.value : e.target.value.replace(/\D/g, ''))}
              placeholder={target === 'email' ? tr('请输入邮箱地址', 'Email address') : tr('请输入 11 位手机号', '11-digit mobile number')}
              disabled={busy}
              className={input}
            />
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-brand-charcoal/80">
                <KeyRound size={12} />
              </span>
              <input
                id={`profile-bind-${target}-code`}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder={tr('6 位数字', '6 digits')}
                disabled={busy}
                className={input}
              />
            </div>
            <button
              type="button"
              onClick={requestCode}
              disabled={busy || cooldown > 0}
              className="shrink-0 px-3 py-2 rounded-lg border border-brand-forest/30 bg-brand-sage/20 text-brand-forest text-xs font-extrabold disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {cooldown > 0 ? tr(`${cooldown} 秒后重发`, `Resend in ${cooldown}s`) : codeSent ? tr('重新获取', 'Resend') : tr('获取验证码', 'Get code')}
            </button>
          </div>
          <button
            type="button"
            id={`profile-bind-${target}-submit`}
            onClick={verify}
            disabled={busy}
            className="w-full py-2 bg-brand-forest text-white rounded-lg text-xs font-extrabold disabled:opacity-50 cursor-pointer"
          >
            {tr('验证并绑定', 'Verify and link')}
          </button>
        </div>
      )}
    </div>
  );
}
