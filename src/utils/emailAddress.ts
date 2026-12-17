/**
 * 登入用的電子郵件地址（ADR-0023，`EMAIL_LOGIN`）：前端與伺服器共用同一份規則。
 *
 * 只做最基本的形狀檢查（去頭尾空白、轉小寫、≤254 字、`x@y.z`），不去猜收不收得到 ——
 * 收不收得到由寄出那一刻與家長自己的信箱說了算。
 */

/** 簡單形狀：中間一個 @、網域裡至少一個點、沒有空白。 */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** RFC 5321 的路徑上限。資料庫欄位 `login_email VARCHAR(254)` 照這個數字開。 */
export const EMAIL_MAX_LENGTH = 254;

/** 去頭尾空白、轉小寫；形狀不對或太長回 `null`。 */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > EMAIL_MAX_LENGTH) return null;
  return EMAIL_PATTERN.test(email) ? email : null;
}

/**
 * 日誌用的遮罩：`alice@example.com` → `a***@example.com`。完整地址不進日誌
 * （日誌會被貼進工單與聊天室；地址加上驗證碼就是一把鑰匙）。
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email[0]}***${email.slice(at)}`;
}
