import { LEDO_ART } from './ledo/ui';
import { PRODUCT } from '../productConfig';
import { peekCompanySlug, peekReferrerCode, peekVisitLink } from '../utils/attribution';
import { offerServiceSwitch, shouldCheckVisitLink } from '../serviceRelations/promptStore';
// 條款內文的唯一來源。頁尾那兩個彈窗（App.tsx）渲染的是同一份 —— 見該檔說明。
// 這裡刻意用完整的兩份，不是以前那個刪節版：使用者在這一頁勾的是「已審閱並同意」。
import { CombinedLegalBody } from './LegalTerms';
import { BrandMark } from './BrandMark';
import { trFor, useLang } from '../i18n/lang';
import { serverErrorText } from '../i18n/serverErrors';
import { useEmailLogin } from '../utils/authConfig';
import { normalizeEmail } from '../utils/emailAddress';
import { asksHomeMedia, replaceableArt, useHomeMedia } from '../home/homeMediaClient';
import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, Smartphone, KeyRound, Mail } from 'lucide-react';

interface AuthScreenProps {
  /** `identity` 只是畫面上顯示的標籤（家長的手機號；邮箱登入且沒綁手機號時是邮箱），不是識別鍵。 */
  onAuthSuccess: (identity: string, token: string | null, childData: any, scores: any[], orders: any[], history: any[]) => void;
  dbConfigured: boolean | null;
  /** 電腦版（≥1024px、`VITE_DESKTOP_LAYOUT`，App 給）：左邊插畫、右邊表單；手機一字不改 */
  wide?: boolean;
  /** 標題換掉產品名（成人篩查的子網域，`src/adhd/AdhdShell.tsx`）；不給＝`PRODUCT.brand.headerTitle`（英文畫面 `headerTitleEn`）。 */
  title?: string;
}

/**
 * 家長端的登入畫面 —— **手機號驗證碼是唯一入口**（#27）。
 *
 * 電子郵件註冊與登入、以及那顆一鍵填充展示帳號的按鈕都已經下線。純驗證碼登入
 * 沒有獨立的「註冊」動作：第一次驗證成功即建立帳號，所以這裡也只有一組欄位、
 * 一顆送出鍵。
 *
 * 2026-12-17（ADR-0023）：伺服器開了 `EMAIL_LOGIN` 時多一個「邮箱」分頁（同樣是收驗證碼、第一次驗證即建帳號），
 * 沒開或讀不到設定＝跟以前一樣只有手機號。舊的邮箱＋密碼登入（#27 下線）沒有回來。
 */

/** 與後端 `PHONE_PATTERN` 相同。 */
const PHONE_PATTERN = /^1[3-9]\d{9}$/;

export default function AuthScreen({ onAuthSuccess, dbConfigured, wide = false, title }: AuthScreenProps) {
  // 雙語：畫面上的字換；伺服器回的錯誤訊息（`data.error`）英文畫面走 `serverErrorText` 對照（伺服器照舊回中文）。
  const lang = useLang();
  const tr = trFor(lang);
  const emailOn = useEmailLogin();
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const byEmail = emailOn && method === 'email';
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [smsCode, setSmsCode] = useState<string>('');
  const [codeSent, setCodeSent] = useState<boolean>(false);
  /** 還要等幾秒才能再索取一次。0 代表現在就可以。 */
  const [cooldown, setCooldown] = useState<number>(0);
  const [sendingCode, setSendingCode] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState<boolean>(false);
  const [showTermsModal, setShowTermsModal] = useState<boolean>(false);

  // 冷卻倒數。伺服器才是那個說了算的（它拿得到最近一次索取的時間），
  // 這裡只是把它的答案顯示出來，讓家長知道還要等多久而不是一直按。
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  /** 換分頁：驗證碼、倒數、訊息都是那一種方式的，換了就清掉。 */
  const switchMethod = (next: 'phone' | 'email') => {
    if (next === method) return;
    setMethod(next);
    setSmsCode('');
    setCodeSent(false);
    setCooldown(0);
    setError(null);
    setSuccessMsg(null);
  };

  /** 讀回應內容，順便處理伺服器回了一頁 HTML 的情形。 */
  const readJson = async (resp: Response, what: string): Promise<any> => {
    try {
      return await resp.json();
    } catch {
      if (!resp.ok) throw new Error(tr(`${what}异常 (HTTP ${resp.status})`, `Something went wrong (HTTP ${resp.status}). Please try again later.`));
      throw new Error(tr('服务器返回了无效的响应格式，请稍后再试', 'The server sent an unexpected response. Please try again later.'));
    }
  };

  const handleRequestCode = async () => {
    setError(null);
    setSuccessMsg(null);
    const normalizedEmail = byEmail ? normalizeEmail(email) : null;
    if (byEmail ? !normalizedEmail : !PHONE_PATTERN.test(phone.trim())) {
      setError(byEmail
        ? tr('请填写正确的邮箱地址', 'Please enter a valid email address.')
        : tr('请填写正确的 11 位手机号码', 'Please enter a valid 11-digit mainland China mobile number.'));
      return;
    }
    setSendingCode(true);
    try {
      const resp = await fetch(byEmail ? '/api/auth/email/request' : '/api/auth/sms/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 歸屬只在建立帳號的那一刻寫得進去。識別碼有效與否由後端判斷 ——
        // 前端一律照送，查不到就是未歸屬，不猜任何一家公司。
        // `lang`：英文畫面收英文簡訊／英文的信（伺服器雙語開著才換）。
        body: JSON.stringify(byEmail
          ? { email: normalizedEmail, lang }
          : { phone: phone.trim(), companySlug: peekCompanySlug(), lang }),
      });
      const data = await readJson(resp, '获取验证码');

      if (!resp.ok) {
        // 429 會附上還要等幾秒，照著倒數比讓家長盲按有用。
        if (typeof data.retryAfterSec === 'number') setCooldown(data.retryAfterSec);
        throw new Error(serverErrorText(lang, data.error, '验证码发送失败，请稍后再试', 'Could not send the code. Please try again later.'));
      }

      setCodeSent(true);
      setCooldown(typeof data.cooldownSec === 'number' ? data.cooldownSec : 60);
      setSuccessMsg(byEmail
        ? tr('验证码已发送，请查收邮件（也看看垃圾邮件）。', 'Code sent. Please check your email, including the spam folder.')
        : tr('验证码已发送，请查收短信。', 'Code sent. Please check your text messages.'));
    } catch (err: any) {
      setError(err.message || tr('网络连接异常，请重试', 'Network error. Please try again.'));
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const normalizedEmail = byEmail ? normalizeEmail(email) : null;
    if (byEmail ? !normalizedEmail : !PHONE_PATTERN.test(phone.trim())) {
      setError(byEmail
        ? tr('请填写正确的邮箱地址', 'Please enter a valid email address.')
        : tr('请填写正确的 11 位手机号码', 'Please enter a valid 11-digit mainland China mobile number.'));
      return;
    }
    if (!/^\d{6}$/.test(smsCode.trim())) {
      setError(tr('请填写 6 位验证码', 'Please enter the 6-digit code.'));
      return;
    }
    // 第一次验证成功就会建立帐号，所以同意条款问在这里 ——
    // 纯验证码登入没有另一个叫「注册」的时刻可以问。
    if (!agreedToTerms) {
      setError(tr('请先审阅并同意服务及免责条款、隐私保护条款', 'Please read and agree to the Terms of Service and Privacy Policy first.'));
      return;
    }

    setLoading(true);
    try {
      const resp = await fetch(byEmail ? '/api/auth/email/verify' : '/api/auth/sms/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(byEmail ? { email: normalizedEmail } : { phone: phone.trim() }),
          code: smsCode.trim(),
          companySlug: peekCompanySlug(),
          // 只有專案 A 多送兩欄（B 的請求一個字都不變，review）：推薦人個人連結的 `&t=`（#118），
          // 與這次進站的連結（#120：已經有人服務、這次點了別人的連結時，伺服器回換人提示）。
          ...(PRODUCT.mode === 'full' ? { referrerCode: peekReferrerCode(), visitLink: peekVisitLink() } : {}),
        }),
      });
      const data = await readJson(resp, '登录请求');

      if (!resp.ok) throw new Error(serverErrorText(lang, data.error, '登录失败，请重新获取验证码', 'Login failed. Please request a new code.'));
      // 這次的連結登入時已經帶過了，登入後不再另外問一次；要問家長的話先掛著，登入後的畫面畫出來。
      shouldCheckVisitLink();
      if (data.serviceSwitch) offerServiceSwitch(data.serviceSwitch);

      onAuthSuccess(
        // 邮箱帳號沒綁手機號時，畫面上的帳號標籤是邮箱。
        data.phone || data.email,
        data.token || null,
        data.child,
        data.completedScores || [],
        data.orders || [],
        data.reportHistory || []
      );
    } catch (err: any) {
      setError(err.message || tr('网络连接异常，请重试', 'Network error. Please try again.'));
      setLoading(false);
    }
  };

  // Ledo 版（設計稿第 1 頁）：拿掉品牌大卡，改成打招呼標題；兩個欄位、條款、按鈕照舊，說明縮成一行放上面。
  const ledo = PRODUCT.features.ledo;
  const field = ledo
    ? 'w-full pl-10 pr-4 py-3 bg-ledo-field border border-transparent focus:bg-white focus:border-ledo-accent rounded-[18px] text-sm font-medium transition outline-none'
    : 'w-full pl-10 pr-4 py-2.5 bg-brand-cream/40 focus:bg-white border border-brand-stone/80 focus:border-brand-forest focus:ring-1 focus:ring-brand-forest rounded-2xl text-xs font-medium transition outline-none';
  const label = ledo ? 'sr-only' : 'text-xs font-extrabold text-brand-forest/80 tracking-wider uppercase block';

  // 電腦版分屏（原型版型 C 的登入頁）：只在 Ledo＋wide 成立，同一組表單放進右半邊，外面那張卡的 class 改由外框給。
  const desk = ledo && wide;
  // 左半邊那張圖可以在後台換（12/21，ADR-0024，槽位 login）；沒設、成人篩查（不問）都是內建的圖。
  // 客戶 12/21：「这个位置的图片更换路径同家庭训练首图」—— login 沒設時跟著首頁訓練卡那一張（card_training，只有 A 有）。
  const loginArt = replaceableArt(useHomeMedia(), m => m.login ?? m.cards.training, LEDO_ART.training);

  const card = (
    <div className={desk
      ? 'w-full max-w-[400px] text-left animate-fade-in relative'
      : ledo
      ? 'max-w-md w-full mx-auto bg-white rounded-[32px] p-6 shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)] text-left animate-fade-in relative overflow-hidden'
      : 'max-w-md w-full mx-auto bg-white border border-brand-stone rounded-3xl p-8 shadow-xl text-left animate-fade-in relative overflow-hidden'}>
      {/* Visual embellishment */}
      {!ledo && <div className="absolute top-0 right-0 w-32 h-32 bg-brand-sage/10 rounded-full blur-2xl -mr-16 -mt-16" />}
      {!ledo && <div className="absolute bottom-0 left-0 w-24 h-24 bg-brand-beige/40 rounded-full blur-xl -ml-12 -mb-12" />}

      {/* 手機版（單欄那張卡）最上面也放登入頁的圖（使用者 2026-12-21）：同一個槽位 login，沒設用內建的圖；框先佔好位置，圖到了不會跳。成人篩查不放。 */}
      {ledo && !desk && asksHomeMedia() && (
        <div id="auth-mobile-art" className="relative -mx-6 -mt-6 mb-4 aspect-[16/9] overflow-hidden bg-ledo-accent-soft">
          {loginArt && <img src={loginArt} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
        </div>
      )}
      <div className={`relative z-10 ${ledo ? 'space-y-4' : 'space-y-6'}`}>
        {ledo && (
          <div className="mt-2 space-y-2">
            {/* 專案 B：合作公司的 LOGO（`BrandMark`；2026-11-19 B 開 Ledo 時補上，原本只有非 Ledo 那一版畫）。A 不畫。 */}
            {PRODUCT.brand.logoSource === 'company' && (
              <BrandMark box="mb-3 inline-flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-ledo-accent text-lg font-extrabold text-white" />
            )}
            <p className="text-xs text-ledo-ink-2">{title ?? tr(PRODUCT.brand.headerTitle, PRODUCT.brand.headerTitleEn)}</p>
            <h2 className="text-[22px] font-black leading-snug text-ledo-ink">{emailOn ? tr('欢迎登录', 'Welcome! Please log in') : tr('欢迎，用手机号登录', 'Welcome! Log in with your phone')}</h2>
            <p className="text-[13px] leading-relaxed text-ledo-ink-2">{tr('首次验证成功即为您创建账户，无需单独注册，也不需要设置密码。', 'Your account is created the first time you verify. No separate sign-up and no password needed.')}</p>
          </div>
        )}
        {/* Header Title */}
        {!ledo && (<>
        <div className="text-center space-y-2">
          {/* 1022：不畫「森」字方塊（規格「品牌」）。 */}
          {!PRODUCT.features.ui1022 && (
          <BrandMark box="inline-flex w-12 h-12 bg-brand-forest text-white rounded-2xl items-center justify-center font-extrabold shadow-lg shadow-brand-forest/15 text-lg mb-1" />
          )}
          <h2 className="text-xl font-black text-brand-forest tracking-tight">
            {title ?? tr(PRODUCT.brand.headerTitle, PRODUCT.brand.headerTitleEn)}
          </h2>
        </div>

        {/* 没开邮箱登入时手机号是唯一入口（#27）；开了由下面的分页切换（ADR-0023） */}
        <p className="text-center text-xs font-bold text-brand-charcoal/80">
          {emailOn ? tr('验证码登录', 'Log in with a verification code') : tr('手机号验证码登录', 'Log in with a text-message code')}
        </p>
        </>)}

        {/* Error Alert */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 font-medium animate-fade-in">
            <AlertCircle size={14} className="shrink-0 text-rose-500 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Success Alert */}
        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-2xl text-xs flex items-start gap-2.5 font-medium animate-fade-in">
            <CheckCircle2 size={14} className="shrink-0 text-emerald-500 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {emailOn && (
            <div id="auth-method-tabs" role="tablist" className={`grid grid-cols-2 gap-1 p-1 ${ledo ? 'rounded-full bg-ledo-field' : 'rounded-2xl bg-brand-cream/60 border border-brand-stone/60'}`}>
              {(['phone', 'email'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  id={`auth-method-${m}`}
                  aria-selected={method === m}
                  onClick={() => switchMethod(m)}
                  disabled={loading}
                  className={`py-2 text-xs font-extrabold transition cursor-pointer ${ledo ? 'rounded-full' : 'rounded-xl'} ${method === m ? (ledo ? 'bg-white text-ledo-ink shadow-sm' : 'bg-white text-brand-forest shadow-sm') : 'text-brand-charcoal/80'}`}
                >
                  {m === 'phone' ? tr('手机号', 'Phone') : tr('邮箱', 'Email')}
                </button>
              ))}
            </div>
          )}

          {byEmail ? (
          <div className="space-y-1.5">
            <label className={label}>
              {tr('邮箱', 'Email')}
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-brand-charcoal/80">
                <Mail size={14} />
              </span>
              <input
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={tr('请输入邮箱地址', 'Email address')}
                disabled={loading}
                className={field}
              />
            </div>
          </div>
          ) : (
          <div className="space-y-1.5">
            <label className={label}>
              {tr('手机号', 'Mobile number')}
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-brand-charcoal/80">
                <Smartphone size={14} />
              </span>
              <input
                type="tel"
                required
                inputMode="numeric"
                maxLength={11}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder={tr('请输入 11 位手机号', '11-digit mobile number')}
                disabled={loading}
                className={field}
              />
            </div>
          </div>
          )}

          <div className="space-y-1.5">
            <label className={label}>
              {byEmail ? tr('邮箱验证码', 'Verification code') : tr('短信验证码', 'Verification code')}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-brand-charcoal/80">
                  <KeyRound size={14} />
                </span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={smsCode}
                  onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={tr('6 位数字', '6 digits')}
                  disabled={loading}
                  className={field}
                />
              </div>
              {/* 冷卻中按不下去，且按鈕自己说得出还要等多久 */}
              <button
                type="button"
                onClick={handleRequestCode}
                disabled={sendingCode || loading || cooldown > 0}
                className={ledo
                  ? 'shrink-0 px-4 py-3 rounded-full bg-ledo-accent-soft text-ledo-accent-soft-ink disabled:opacity-50 text-[13px] font-black transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap'
                  : 'shrink-0 px-4 py-2.5 rounded-2xl border border-brand-forest/30 bg-brand-sage/20 hover:bg-brand-sage/40 disabled:bg-brand-stone/20 disabled:text-brand-charcoal/40 disabled:border-brand-stone/40 text-brand-forest text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap'}
              >
                {cooldown > 0 ? tr(`${cooldown} 秒后重发`, `Resend in ${cooldown}s`) : sendingCode ? tr('发送中…', 'Sending…') : codeSent ? tr('重新获取', 'Resend') : tr('获取验证码', 'Get code')}
              </button>
            </div>
          </div>

          {/*
            同意条款每次都问：纯验证码登入没有另一个叫「注册」的时刻可以问 ——
            而第一次验证成功就已经建好帐号了。
          */}
          <label className="flex items-start gap-2 cursor-pointer group mt-1">
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={(e) => setAgreedToTerms(e.target.checked)}
              className={`${PRODUCT.features.ui1022 ? 'mt-0 w-5 h-5' : 'mt-0.5 w-3.5 h-3.5'} rounded border-brand-stone/60 text-brand-forest focus:ring-brand-moss/40 accent-brand-forest shrink-0`}
            />
            <span className="text-xs text-brand-charcoal/80 leading-relaxed">
              {tr('本人已审阅并同意', 'I have read and agree to the ')}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowTermsModal(true); }}
                className="text-brand-forest font-bold hover:underline cursor-pointer"
              >
                {tr('服务及免责条款', 'Terms of Service')}
              </button>
              {tr('、', ' and ')}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowTermsModal(true); }}
                className="text-brand-forest font-bold hover:underline cursor-pointer"
              >
                {tr('隐私保护条款', 'Privacy Policy')}
              </button>
              {tr('等声明。', '.')}
            </span>
          </label>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className={ledo
              ? 'w-full py-3.5 bg-ledo-accent disabled:opacity-50 text-white rounded-full text-sm font-black transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]'
              : 'w-full py-3 bg-brand-forest hover:bg-brand-forest-dark disabled:bg-brand-charcoal/30 text-white rounded-2xl text-xs font-extrabold transition shadow-lg shadow-brand-forest/15 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]'}
          >
            {loading ? (
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.3s]"></span>
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.15s]"></span>
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-bounce"></span>
                <span>{tr('请稍后...', 'Please wait...')}</span>
              </span>
            ) : (
              <>
                <span>{tr('验证并登录', 'Verify and log in')}</span>
                <ArrowRight size={13} />
              </>
            )}
          </button>

          {!ledo && (
            <p className="text-xs text-brand-charcoal/80 leading-relaxed text-center">
              {tr('首次验证成功即为您创建账户，无需单独注册，也不需要设置密码。', 'Your account is created the first time you verify. No separate sign-up and no password needed.')}
            </p>
          )}
        </form>

        {/* 服务及隐私条款合并弹窗 */}
        {showTermsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowTermsModal(false)}>
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
            <div
              className="relative bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* 标题栏 */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-brand-stone/30 bg-gradient-to-r from-brand-sage/20 to-brand-cream/30">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 bg-brand-moss rounded-xl flex items-center justify-center">
                    <ShieldCheck size={16} className="text-white" />
                  </div>
                  <h2 className="text-base font-black text-brand-forest">{tr('服务及隐私条款', 'Terms and Privacy')}</h2>
                </div>
                <button
                  onClick={() => setShowTermsModal(false)}
                  className="w-7 h-7 rounded-full bg-brand-stone/20 hover:bg-brand-stone/40 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <span className="text-brand-charcoal/80 text-sm font-bold">✕</span>
                </button>
              </div>

              {/* 内容区 */}
              <div className="overflow-y-auto px-6 py-5 space-y-6 text-xs text-brand-charcoal/80 leading-relaxed">
                {lang === 'en' && (
                  <p lang="en" className="rounded-xl bg-brand-sage/20 px-3 py-2 font-bold text-brand-forest">
                    These documents are available in Chinese only. The Chinese text below is the binding version.
                  </p>
                )}
                <CombinedLegalBody />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (!desk) return card;
  return (
    <div id="auth-desktop" className="grid w-full max-w-5xl mx-auto grid-cols-2 overflow-hidden rounded-[32px] bg-white shadow-[0_22px_50px_-28px_rgba(36,51,44,0.45)]">
      <div className="relative min-h-[560px] bg-ledo-accent-soft">
        {loginArt && <img src={loginArt} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
      </div>
      <div className="flex items-center justify-center px-10 py-12">{card}</div>
    </div>
  );
}
