import type { Lang } from './lang';

/**
 * 伺服器回的錯誤訊息（`data.error`）換成英文（雙語，`T1_BILINGUAL`；使用者 2026-12-05：「服务器回的错误讯息要翻」）。
 *
 * 伺服器照舊只回中文 —— 後台、日誌、測試都讀那一句。英文在畫面這一側對：家長端看得到的那幾支
 * （簡訊登入、存檔、報告、掃碼連結、預約）回的句子逐字列在這裡。對不上的中文一律換成呼叫端給的
 * 英文退路，**英文畫面上不會冒出一句中文**；本來就是英文的（`Sync failed with status 500`）照原樣。
 * 伺服器改了句子而這裡沒跟上，家長看到的是退路那一句，不是錯的翻譯。
 */
const EXACT: Record<string, string> = {
  // /api/auth/sms/request
  '请填写正确的 11 位手机号码。': 'Please enter a valid 11-digit mainland China mobile number.',
  '验证码发送失败，请稍后再试。': 'Could not send the code. Please try again later.',
  '本手机号今日验证码索取次数已达上限，请明天再试或联系客服。':
    "This number has reached today's limit for codes. Please try again tomorrow or contact customer service.",
  '当前网络今日验证码发送量已达上限。若您与他人共用同一网络（如机构 WiFi），请稍后再试或联系客服。':
    "This network has reached today's limit for codes. If you share the network with others (such as a clinic's Wi-Fi), please try again later or contact customer service.",
  '短信通道尚未开放，暂时无法发送验证码。': "Text messages aren't available yet, so we can't send a code right now.",
  '短信登录暂未开放，请稍后再试。': "Logging in by text message isn't available yet. Please try again later.",
  '请求过于频繁，请稍后再试。': 'Too many requests. Please try again later.',
  // /api/auth/sms/verify
  '请填写手机号与 6 位验证码。': 'Please enter your mobile number and the 6-digit code.',
  '验证码错误或已失效，请重新获取。': 'That code is wrong or has expired. Please request a new one.',
  '错误次数过多，请重新获取验证码。': 'Too many wrong tries. Please request a new code.',
  '登录暂时不可用，请稍后再试。': "Logging in isn't available right now. Please try again later.",
  // /api/auth/email/*、/api/account/*（邮箱登入與綁定，ADR-0022）
  '请填写正确的邮箱地址。': 'Please enter a valid email address.',
  '请填写邮箱与 6 位验证码。': 'Please enter your email and the 6-digit code.',
  '邮件验证码暂未开放，请稍后再试。': "Email codes aren't available yet. Please try again later.",
  '本邮箱今日验证码索取次数已达上限，请明天再试或联系客服。':
    "This email has reached today's limit for codes. Please try again tomorrow or contact customer service.",
  '登录失败，请稍后再试。': 'Login failed. Please try again later.',
  '该邮箱已被其他账户使用，无法绑定。': 'This email already belongs to another account, so it cannot be linked.',
  '该手机号已被其他账户使用，无法绑定。': 'This mobile number already belongs to another account, so it cannot be linked.',
  '此账户已绑定邮箱。': 'This account already has an email linked.',
  '此账户已绑定手机号。': 'This account already has a mobile number linked.',
  '绑定失败，请稍后再试。': 'Linking failed. Please try again later.',
  '读取失败，请稍后再试。': 'Could not load. Please try again later.',
  // 登入狀態、存檔
  '未授权：请重新登录': 'Please log in again.',
  '帐号已不存在，请重新登录': 'This account no longer exists. Please log in again.',
  '登录状态已失效，请重新登录。': "You've been logged out. Please log in again.",
  '请先登录。': 'Please log in first.',
  // /api/report-link
  '缺少报告编号。': 'The report number is missing.',
  '产生报告连结失败，请稍后再试。': 'Could not create the report link. Please try again later.',
  // /api/expert-booking
  '请填写家长姓名。': "Please enter the parent's name.",
  '无法辨识的服务类型。': "That service type isn't recognized.",
  '预约提交失败，请稍后重试或直接联系微信客服。':
    "Your booking couldn't be sent. Please try again later or contact us on WeChat.",
};

/** 帶數字的幾句（秒數、剩幾次）。 */
const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^请求过于频繁，请 (\d+) 秒后再试。$/, m => `Too many requests. Please try again in ${m[1]} seconds.`],
  [/^验证码错误，还可以再试 (\d+) 次。$/, m => `That code is wrong. You can try ${m[1]} more ${m[1] === '1' ? 'time' : 'times'}.`],
];

const HAS_CHINESE = /[一-鿿]/;

/**
 * 依畫面語言挑錯誤訊息。中文畫面原樣回（`message` 沒有就回 `fallbackZh`）；英文畫面對得上就給英文，
 * 對不上的中文給 `fallbackEn`。
 */
export function serverErrorText(
  lang: Lang,
  message: unknown,
  fallbackZh: string,
  fallbackEn: string,
): string {
  const msg = typeof message === 'string' ? message.trim() : '';
  if (lang !== 'en') return msg || fallbackZh;
  if (!msg) return fallbackEn;
  if (EXACT[msg]) return EXACT[msg];
  for (const [re, fmt] of PATTERNS) {
    const m = msg.match(re);
    if (m) return fmt(m);
  }
  return HAS_CHINESE.test(msg) ? fallbackEn : msg;
}

/** 只給測試：列出對照表的中文句子。 */
export const SERVER_ERROR_ZH_FOR_TEST = Object.keys(EXACT);
