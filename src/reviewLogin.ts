/**
 * 審核專用的測試帳號（2026-12-21，微信支付 H5 申請被駁回：「如网站必须登录，将测试号填写到经营场景描述一栏内」）。
 *
 * 【為什麼要有】
 * 站上只有驗證碼登入，審核員沒有我們家長的手機、收不到驗證碼，進不來就看不到賣什麼。
 * 設了 `REVIEW_LOGIN_PHONE`＋`REVIEW_LOGIN_CODE` 時：**只有這一支手機號**索取驗證碼不送簡訊、
 * 那一組就是這個固定值；其餘（存雜湊、核對、過期、一次性、限流、第一次即建帳號）走正式那一條。
 *
 * 【與 `DEMO_LOGIN_CODE` 的差別】
 * 展示碼是「任何手機號都能用同一組碼」，所以只准在本機資料庫上；這一個只認一支號碼，
 * 別的號碼一行都不受影響，才可以放在正式站。那個帳號等於公開（號碼與碼寫在申請表上）：
 * 只能是一個沒有真實資料的測試帳號，審核通過就把兩行拿掉。
 *
 * 兩個要一起設；設一半、格式不對讓程序起不來（設一半的那一天就是以為它開著的那一天）。
 */

const PHONE = /^1[3-9]\d{9}$/;

export interface ReviewLogin {
  phone: string;
  code: string;
}

export function resolveReviewLogin(phoneRaw: string | undefined, codeRaw: string | undefined): ReviewLogin | null {
  const phone = phoneRaw?.trim() ?? '';
  const code = codeRaw?.trim() ?? '';
  if (!phone && !code) return null;
  if (!phone || !code) {
    throw new Error('REVIEW_LOGIN_PHONE 与 REVIEW_LOGIN_CODE 要一起设（只设了其中一个）。');
  }
  if (!PHONE.test(phone)) throw new Error(`REVIEW_LOGIN_PHONE 必须是 11 位手机号：${JSON.stringify(phone)}`);
  if (!/^\d{6}$/.test(code)) throw new Error('REVIEW_LOGIN_CODE 必须是 6 位数字。');
  // 一眼猜得到的碼不收：這是正式站上一個帳號的門。
  if (/^(\d)\1{5}$/.test(code) || code === '123456' || code === '654321') {
    throw new Error('REVIEW_LOGIN_CODE 太好猜（重复数字或 123456），请换一组。');
  }
  return { phone, code };
}

/** 這一次索取是不是審核帳號的。 */
export function isReviewPhone(review: ReviewLogin | null, phone: string): boolean {
  return review !== null && review.phone === phone;
}
