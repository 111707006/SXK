/**
 * 郵件通道（backend only — imported by server.ts；ADR-0022，`EMAIL_LOGIN`）。
 *
 * 與 `src/sms.ts` 同一條紀律：**送不出去的時候不可以回報送出去了。** 驗證碼是電子郵件登入的唯一憑據。
 *
 * 供應商由 `EMAIL_PROVIDER` 選：
 *   - `aliyun`（預設）：阿里雲郵件推送 DirectMail 的 `SingleSendMail`（RPC 風格簽名，同簡訊）
 *   - `smtp`：一般的 SMTP（nodemailer）
 *   - `console`：本機開發，只把驗證碼印在終端機上，什麼都不寄
 * 認不得的值、或缺設定：通道關閉（`not_configured`），伺服器回 503，不假裝寄出。
 *
 * ⚠️ 單元測試釘的是「送出去的請求長什麼樣」，不是「阿里雲／SMTP 收不收」。正式開之前要用真的帳號寄一封試。
 */

import crypto from 'crypto';
import axios from 'axios';
import nodemailer from 'nodemailer';
import { percentEncode } from './sms';
import { maskEmail } from './utils/emailAddress';

export type MailProvider = 'aliyun' | 'smtp' | 'console';

export type MailResult =
  | { ok: true; provider: MailProvider; detail: string }
  | { ok: false; provider: MailProvider | 'unknown'; reason: 'not_configured' | 'send_failed'; detail: string };

export function resolveMailProvider(raw: string | undefined = process.env.EMAIL_PROVIDER): MailProvider {
  if (raw === undefined || raw === '') return 'aliyun';
  if (raw === 'aliyun' || raw === 'smtp' || raw === 'console') return raw;
  throw new Error(
    `EMAIL_PROVIDER is not recognised: ${JSON.stringify(raw)}. Only 'aliyun' (default), 'smtp' or 'console' (local development) are accepted.`
  );
}

/** 一封信的內容。 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

// ── 信的內容 ──

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 驗證碼信。`productName` 由伺服器照 APP_MODE 給（專案 B 不寫交付方的品牌名）。
 * `purpose`：登入或綁定（綁定那一封說「绑定邮箱」，免得家長以為有人在登入他的帳號）。
 */
export function buildVerificationMail(input: {
  to: string;
  code: string;
  ttlMin: number;
  lang: 'zh' | 'en';
  productName: string;
  purpose: 'login' | 'bind';
}): MailMessage {
  const { to, code, ttlMin, lang, productName, purpose } = input;
  if (lang === 'en') {
    const action = purpose === 'bind' ? 'link this email to your account' : 'log in';
    const subject = `${productName}: your verification code`;
    const text = [
      `Your verification code is ${code}.`,
      `Use it to ${action}. It expires in ${ttlMin} minutes.`,
      '',
      'If you did not request this, please ignore this email.',
    ].join('\n');
    const html =
      `<p>Your verification code is <strong style="font-size:20px;letter-spacing:2px">${code}</strong>.</p>` +
      `<p>Use it to ${action}. It expires in ${ttlMin} minutes.</p>` +
      `<p style="color:#888">If you did not request this, please ignore this email.</p>` +
      `<p style="color:#888">${escapeHtml(productName)}</p>`;
    return { to, subject, text, html };
  }
  const action = purpose === 'bind' ? '绑定邮箱' : '登录';
  const subject = `${productName}：邮箱验证码`;
  const text = [
    `您的验证码是 ${code}。`,
    `用于${action}，${ttlMin} 分钟内有效。`,
    '',
    '如非本人操作，请忽略本邮件。',
  ].join('\n');
  const html =
    `<p>您的验证码是 <strong style="font-size:20px;letter-spacing:2px">${code}</strong>。</p>` +
    `<p>用于${action}，${ttlMin} 分钟内有效。</p>` +
    `<p style="color:#888">如非本人操作，请忽略本邮件。</p>` +
    `<p style="color:#888">${escapeHtml(productName)}</p>`;
  return { to, subject, text, html };
}

// ── 阿里雲郵件推送（DirectMail）SingleSendMail ──

const DM_API_VERSION = '2015-11-23';

/** 杭州是 `dm.aliyuncs.com`，其他地域是 `dm.<region>.aliyuncs.com`。 */
export function directMailEndpoint(region: string): string {
  return region === 'cn-hangzhou' ? 'https://dm.aliyuncs.com/' : `https://dm.${region}.aliyuncs.com/`;
}

export interface AliyunMailConfig {
  accessKeyId: string;
  accessKeySecret: string;
  accountName: string;
  fromAlias: string;
  region: string;
}

/** 讀阿里雲那一組；缺的列在 `missing`。金鑰沒設 `ALI_DM_*` 就退回簡訊那一組（同一個 RAM 帳號常見）。 */
export function aliyunMailConfig(env: NodeJS.ProcessEnv = process.env): { config: AliyunMailConfig | null; missing: string[] } {
  const accessKeyId = env.ALI_DM_ACCESS_KEY_ID || env.ALI_SMS_ACCESS_KEY_ID || '';
  const accessKeySecret = env.ALI_DM_ACCESS_KEY_SECRET || env.ALI_SMS_ACCESS_KEY_SECRET || '';
  const accountName = env.ALI_DM_ACCOUNT_NAME || '';
  const missing: string[] = [];
  if (!accessKeyId) missing.push('ALI_DM_ACCESS_KEY_ID');
  if (!accessKeySecret) missing.push('ALI_DM_ACCESS_KEY_SECRET');
  if (!accountName) missing.push('ALI_DM_ACCOUNT_NAME');
  if (missing.length > 0) return { config: null, missing };
  return {
    config: {
      accessKeyId,
      accessKeySecret,
      accountName,
      fromAlias: env.ALI_DM_FROM_ALIAS || '',
      region: env.ALI_DM_REGION || 'cn-hangzhou',
    },
    missing,
  };
}

/** 組一次 SingleSendMail 的已簽名表單（`stringToSign` 只給測試，不在表單裡）。 */
export function buildAliyunMailRequest(
  message: MailMessage,
  config: AliyunMailConfig,
  opts: { nonce?: string; timestamp?: string } = {},
): { url: string; form: URLSearchParams; stringToSign: string } {
  const params: Record<string, string> = {
    AccessKeyId: config.accessKeyId,
    AccountName: config.accountName,
    Action: 'SingleSendMail',
    AddressType: '1',
    Format: 'JSON',
    HtmlBody: message.html,
    RegionId: config.region,
    ReplyToAddress: 'false',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: opts.nonce ?? crypto.randomUUID(),
    SignatureVersion: '1.0',
    Subject: message.subject,
    TextBody: message.text,
    Timestamp: opts.timestamp ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    ToAddress: message.to,
    Version: DM_API_VERSION,
  };
  if (config.fromAlias) params.FromAlias = config.fromAlias;

  const canonical = Object.keys(params)
    .sort()
    .map(k => `${percentEncode(k)}=${percentEncode(params[k])}`)
    .join('&');
  const stringToSign = `POST&${percentEncode('/')}&${percentEncode(canonical)}`;
  const signature = crypto.createHmac('sha1', `${config.accessKeySecret}&`).update(stringToSign).digest('base64');
  const form = new URLSearchParams({ ...params, Signature: signature });
  return { url: directMailEndpoint(config.region), form, stringToSign };
}

async function sendViaAliyun(message: MailMessage): Promise<MailResult> {
  const { config, missing } = aliyunMailConfig();
  if (!config) {
    return { ok: false, provider: 'aliyun', reason: 'not_configured', detail: `阿里云邮件推送未开放，缺少：${missing.join(', ')}` };
  }
  const { url, form } = buildAliyunMailRequest(message, config);
  try {
    const resp = await axios.post(url, form.toString(), {
      timeout: 8000,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      validateStatus: () => true,
    });
    // 成功回 `{EnvId, RequestId}`；失敗帶 `Code`／`Message`（多半是 4xx）。
    if (resp.status === 200 && !resp.data?.Code) {
      return { ok: true, provider: 'aliyun', detail: `sent (EnvId ${resp.data?.EnvId ?? '-'})` };
    }
    return {
      ok: false,
      provider: 'aliyun',
      reason: 'send_failed',
      detail: `HTTP ${resp.status} Code=${resp.data?.Code} ${String(resp.data?.Message ?? '').slice(0, 120)}`,
    };
  } catch (err: any) {
    return { ok: false, provider: 'aliyun', reason: 'send_failed', detail: err.message };
  }
}

// ── SMTP ──

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

/**
 * 讀 SMTP 那一組。`SMTP_SECURE` 只收 1/true/0/false（不設＝埠號是 465 才走 TLS）；`SMTP_PORT` 不設＝
 * secure 時 465、否則 587。認不得的值列進 `missing`（通道關閉），不猜。
 */
export function smtpConfig(env: NodeJS.ProcessEnv = process.env): { config: SmtpConfig | null; missing: string[] } {
  const missing: string[] = [];
  const host = (env.SMTP_HOST ?? '').trim();
  const user = (env.SMTP_USER ?? '').trim();
  const pass = env.SMTP_PASS ?? '';
  const from = (env.SMTP_FROM ?? '').trim();
  if (!host) missing.push('SMTP_HOST');
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASS');
  if (!from) missing.push('SMTP_FROM');

  const rawSecure = (env.SMTP_SECURE ?? '').trim().toLowerCase();
  let secure: boolean | null;
  if (rawSecure === '') secure = null;
  else if (rawSecure === '1' || rawSecure === 'true') secure = true;
  else if (rawSecure === '0' || rawSecure === 'false') secure = false;
  else {
    missing.push('SMTP_SECURE');
    secure = null;
  }

  const rawPort = (env.SMTP_PORT ?? '').trim();
  let port: number;
  if (rawPort === '') port = secure === false ? 587 : secure === true ? 465 : 587;
  else {
    port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      missing.push('SMTP_PORT');
      port = 0;
    }
  }

  if (missing.length > 0) return { config: null, missing };
  return { config: { host, port, secure: secure ?? port === 465, user, pass, from }, missing };
}

/** 可替換，讓測試不必真的連 SMTP。 */
let smtpTransportFactory = (config: SmtpConfig) =>
  nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });

export function setSmtpTransportFactoryForTest(factory: typeof smtpTransportFactory): void {
  smtpTransportFactory = factory;
}

async function sendViaSmtp(message: MailMessage): Promise<MailResult> {
  const { config, missing } = smtpConfig();
  if (!config) {
    return { ok: false, provider: 'smtp', reason: 'not_configured', detail: `SMTP 未开放，缺少或无法辨认：${missing.join(', ')}` };
  }
  try {
    const info = await smtpTransportFactory(config).sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { ok: true, provider: 'smtp', detail: `sent (${String((info as any)?.messageId ?? '-')})` };
  } catch (err: any) {
    return { ok: false, provider: 'smtp', reason: 'send_failed', detail: String(err?.message ?? err).slice(0, 200) };
  }
}

/** 本機開發：印出驗證碼，什麼都不寄。只有 `EMAIL_PROVIDER=console` 明講了才走到這裡。 */
async function sendViaConsole(message: MailMessage, code: string): Promise<MailResult> {
  console.warn(`[Mail/console] 邮件通道为本机模式，未寄出真实邮件。${message.to} 的验证码：${code}`);
  return { ok: true, provider: 'console', detail: 'logged to console (EMAIL_PROVIDER=console)' };
}

/** 通道現在能不能用（不寄信）。 */
export function mailChannelStatus(): { ready: boolean; provider: MailProvider | 'unknown'; missing: string[] } {
  let provider: MailProvider;
  try {
    provider = resolveMailProvider();
  } catch {
    return { ready: false, provider: 'unknown', missing: ['EMAIL_PROVIDER'] };
  }
  if (provider === 'console') return { ready: true, provider, missing: [] };
  const { missing } = provider === 'aliyun' ? aliyunMailConfig() : smtpConfig();
  return { ready: missing.length === 0, provider, missing };
}

/**
 * 寄一封驗證碼信。**永不丟例外**，呼叫端一律看回傳值。驗證碼與完整地址不進一般日誌
 * （console 供應商是唯一例外，要明確設定）。
 */
export async function sendVerificationMail(message: MailMessage, code: string): Promise<MailResult> {
  let provider: MailProvider;
  try {
    provider = resolveMailProvider();
  } catch (err: any) {
    console.error(`[Mail] ${err.message} 邮件通道保持关闭，没有任何邮件寄出。`);
    return { ok: false, provider: 'unknown', reason: 'not_configured', detail: err.message };
  }
  const result =
    provider === 'console'
      ? await sendViaConsole(message, code)
      : provider === 'smtp'
        ? await sendViaSmtp(message)
        : await sendViaAliyun(message);
  if (!result.ok) {
    console.error(`[Mail] 验证码未送达 ${maskEmail(message.to)}（${result.provider}/${result.reason}）：${result.detail}`);
  }
  return result;
}
