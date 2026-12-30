import mysql from 'mysql2/promise';
import type { ChangeReason, ServiceRelation } from '../serviceRelations/rules';
import type { ServiceType } from '../utils/serviceTypes';
import type { UnlockScope } from '../types';

let pool: mysql.Pool | null = null;

interface MySQLConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

function getConfig(): MySQLConfig | null {
  const host = process.env.MYSQL_HOST;
  const user = process.env.MYSQL_USER;
  const password = process.env.MYSQL_PASSWORD;
  const database = process.env.MYSQL_DATABASE;

  if (!host || !user || !password || !database) {
    return null;
  }

  return {
    host,
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user,
    password,
    database,
  };
}

export function getPool(): mysql.Pool | null {
  if (pool) return pool;

  const config = getConfig();
  if (!config) {
    console.log('[MySQL] Credentials not configured. Running in offline/memory mode.');
    return null;
  }

  try {
    pool = mysql.createPool({
      ...config,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0,
      connectTimeout: 5000,
    });
    console.log(`[MySQL] Connected to ${config.host}:${config.port}/${config.database}`);
    return pool;
  } catch (err: any) {
    console.error('[MySQL] Connection error:', err.message);
    pool = null;
    return null;
  }
}

export function isConfigured(): boolean {
  return getConfig() !== null;
}

// ---- User operations ----

/**
 * 依使用者 id 取帳號。**這是身分被驗證之後唯一該走的查法。**
 *
 * `findUserByPhone` 是登入那一刻把外部憑據換成帳號用的，一次登入只走一次；
 * 通行證發出去之後帶的是使用者 id，所以此後的每一次查詢都從這裡進來 ——
 * 換掉登入方式（電子郵件 → 手機號，#27）時動的是那一族，這一個一個字都沒改。
 */
export async function findUserById(id: number): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  return (rows as any[])[0] || null;
}

// 電子郵件那一族（`findUserByEmail` / `createUser` / `updateUserPassword`）已於
// #27 移除 —— 電子郵件登入下線之後，沒有任何一條路會用電子郵件去換帳號。
//
// **欄位與既有資料列都留在原地**：`users.email` / `users.password` 照舊，那些家長
// 的孩子檔案與篩查結果一列都沒動。少的只是走回去的那條路，見
// `docs/adr/0002-parent-identity-is-company-plus-phone.md`。

/**
 * 未歸屬併成的那一個值。與資料庫的 `users.company_key` 生成欄位
 * （`COALESCE(company_id, 0)`）**必須是同一個約定** —— 兩邊分岔的話，
 * 應用層查不到的帳號資料庫查得到，於是同一支手機號在未歸屬範圍內建出第二個帳號。
 */
function toCompanyKey(companyId: number | null): number {
  return companyId ?? 0;
}

/**
 * 登入用：把（歸屬，手機號）換成帳號。
 *
 * `companyId` 是必要參數而非選填。手機號**不是**全域唯一的識別鍵 ——
 * 同一支手機號在兩家合作公司是兩位家長（見 `docs/adr/0002-...`），
 * 一個「不帶公司就查全部」的預設值會讓在乙公司登入的家長進到甲公司的帳號，
 * 然後把小明在甲公司的檔案與分數覆蓋掉。
 *
 * 查的是生成欄位 `company_key` 而不是 `company_id`：未歸屬在 `company_id` 是
 * NULL，而 `NULL = NULL` 在 SQL 裡不成立，用 `company_id` 查永遠查不到未歸屬的
 * 家長 —— 而專案 A 的家長全部都是未歸屬。
 *
 * 被停用的帳號登不進來（#116）：專案 A 合併重複手機號時，被併掉的那一個寫了 `merged_into`，
 * 找到它就換成它併入的那一個（同一位家長）；停用的帳號本身一律不回。
 */
export async function findUserByPhone(companyId: number | null, phone: string): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT u.* FROM users f JOIN users u ON u.id = COALESCE(f.merged_into, f.id)
      WHERE f.company_key = ? AND f.phone = ? AND u.disabled_at IS NULL LIMIT 1`,
    [toCompanyKey(companyId), phone]
  );
  return (rows as any[])[0] || null;
}

/**
 * 這支手機號底下的每一個帳號，不分歸屬（身分開關 `A_PHONE_IDENTITY`，#115，ADR-0020：只在專案 A）。
 *
 * 一般只有一個；重複尚未合併時（同一支手機在不同歸屬各開過一個）不止一個，登入哪一個由
 * `src/phoneIdentity.ts` 的 `pickPhoneAccount` 決定，所以這裡附上兩個旗標、不排序也不 LIMIT：
 * `has_reports`＝`user_data.report_history` 非空；`has_orders`＝有付款成功／已退款的 `payments`，
 * 或 `user_data.orders` 非空（商城訂單只存在那一欄）。
 *
 * 停用的帳號（`disabled_at`，#116 合併重複帳號時被併掉的那一個）不回：保留下來的帳號是同一支手機，
 * 所以不必像 `findUserByPhone` 那樣跟著 `merged_into` 走。
 */
export async function listUsersByPhone(phone: string): Promise<any[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute(
    `SELECT u.id, u.phone, u.company_id,
            (COALESCE(JSON_LENGTH(d.report_history), 0) > 0) AS has_reports,
            (COALESCE(JSON_LENGTH(d.orders), 0) > 0
              OR EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id AND p.status IN ('success', 'refunded'))) AS has_orders
       FROM users u
       LEFT JOIN user_data d ON d.user_id = u.id
      WHERE u.phone = ? AND u.disabled_at IS NULL`,
    [phone]
  );
  return rows as any[];
}

/**
 * 建立家長帳號，並在此刻**一次性**寫入歸屬。#27 之後這是唯一建帳號的地方。
 *
 * `companyId` 只在這裡寫得進去。歸屬「建立時綁定、此後不變」不是靠一條紀律
 * 維持的，而是靠沒有第二個地方改得到它 —— 已有帳號的家長再從別家公司的連結
 * 進站時，這個函式根本不會被呼叫，於是歸屬自然不動。
 *
 * 電子郵件與密碼兩欄留空 —— 純驗證碼登入沒有密碼，補一個假的進去只會讓
 * 「這個帳號能不能用密碼登入」變成一個要靠讀程式碼才答得出來的問題。
 *
 * 唯一鍵 `uk_company_phone` 撞上時**丟例外**，呼叫端不得吞掉：兩個同時進來的
 * 請求裡，先寫進去的那一個是帳號，另一個必須重查而不是再建一個。
 */
export async function createPhoneUser(phone: string, companyId: number | null = null): Promise<number> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const [result] = await p.execute(
    'INSERT INTO users (phone, company_id) VALUES (?, ?)',
    [phone, companyId]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

// ---- SMS verification codes ----
//
// 只存雜湊。這張表裡的一列若是明碼，任何一份資料庫備份、任何一次慢查詢日誌
// 都等同一把可以登入任何帳號的鑰匙 —— 而驗證碼只有六位數，看到就是看到了。

export interface SmsCodeInput {
  phone: string;
  /** bcrypt 雜湊，不是驗證碼本身。 */
  codeHash: string;
  /** 有效期，**幾秒**。不是一個 `Date` —— 到期時刻由資料庫自己算，見下。 */
  ttlSec: number;
  requestIp: string | null;
}

/**
 * 寫一筆驗證碼。**這張表的三個時間戳全部由資料庫寫。**
 *
 * `expires_at` 曾經是應用程式算好的一個 `Date`，於是同一列裡 `created_at`
 * （`DEFAULT CURRENT_TIMESTAMP`，資料庫的時鐘）與 `expires_at`（Node 的時鐘）
 * 分屬兩個時區 —— RDS 在 +08:00 而容器在 UTC 是預設值撞出來的常見組合，
 * 那一列於是自己跟自己差八小時。程式碼當時靠「哪一欄歸誰管」的約定繞開它，
 * 但那個約定寫在註解裡，擋不住下一支查詢，也擋不住任何一句臨時的
 * `DELETE ... WHERE expires_at < NOW()`。
 *
 * 改成 `DATE_ADD(NOW(), INTERVAL ? SECOND)` 之後整張表只剩一個時鐘，
 * 沒有東西要記，連線也不必去動全域的 `timezone`（那會讓既有的每一欄
 * DATETIME 被重新解讀，牽動的遠不只這張表）。
 */
export async function createSmsCode(input: SmsCodeInput): Promise<number> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const [result] = await p.execute(
    `INSERT INTO sms_codes (phone, code_hash, expires_at, request_ip)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), ?)`,
    [input.phone, input.codeHash, input.ttlSec, input.requestIp]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

/**
 * 收回一筆從來沒送出去的驗證碼。
 *
 * 簡訊送失敗時呼叫。留著的話，那一列會讓冷卻期把家長擋在門外一分鐘，
 * 而他手上並沒有任何一組可以輸入的驗證碼。
 */
export async function deleteSmsCode(id: number): Promise<void> {
  const p = getPool();
  if (!p) return;
  await p.execute('DELETE FROM sms_codes WHERE id = ?', [id]);
}

/**
 * 這支手機號最近索取的那一筆。冷卻期與核對都認這一筆，舊的一律作廢。
 *
 * 兩個衍生欄位都**由資料庫算**，因為被比較的三個時間戳也都是資料庫寫的
 * （見 `createSmsCode`）：
 *
 *   - `age_sec`：距離索取過了幾秒，冷卻期看它。
 *   - `is_expired`：1 代表已過期，核對看它。
 *
 * 把任何一個搬回應用程式做，都需要一個沒有人保證過的前提 —— 資料庫的時區與
 * Node 行程的時區剛好一樣。差八小時往一邊是冷卻期整個失效、過期的驗證碼還能
 * 用；往另一邊是每一次索取都回 429，而**登入只剩這一條路**。
 */
export async function findLatestSmsCode(phone: string): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT *,
            TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age_sec,
            (expires_at <= NOW()) AS is_expired
       FROM sms_codes WHERE phone = ? ORDER BY id DESC LIMIT 1`,
    [phone]
  );
  return (rows as any[])[0] || null;
}

/**
 * 防刷：這支手機號在最近幾小時內索取了幾次。
 *
 * 時間窗切在資料庫這一邊（`DATE_SUB(NOW(), ...)`），理由與 `findLatestSmsCode`
 * 的 `age_sec` 相同 —— 傳一個 Node 算出來的時間點進來比對 `created_at`，
 * 會讓 24 小時的窗在時區不一致時變成 16 或 32 小時。
 */
export async function countRecentSmsCodesByPhone(phone: string, withinHours: number): Promise<number> {
  const p = getPool();
  if (!p) return 0;
  const [rows] = await p.execute(
    'SELECT COUNT(*) AS n FROM sms_codes WHERE phone = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)',
    [phone, withinHours]
  );
  return Number((rows as any[])[0]?.n ?? 0);
}

/**
 * 防刷：這個來源在最近幾小時內索取了幾次。
 *
 * 每支手機號各自的上限擋不住這一種：換一支沒用過的號碼，額度就重新開始。
 * 簡訊是要付錢的，而收到的是一個真實的人 —— 一台機器把號碼表跑過去，
 * 帳單與騷擾都是真的。`idx_ip_created` 就是為這一句建的。
 */
export async function countRecentSmsCodesByIp(ip: string, withinHours: number): Promise<number> {
  const p = getPool();
  if (!p) return 0;
  const [rows] = await p.execute(
    'SELECT COUNT(*) AS n FROM sms_codes WHERE request_ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)',
    [ip, withinHours]
  );
  return Number((rows as any[])[0]?.n ?? 0);
}

/**
 * 比對**之前**先佔一次嘗試：次數還沒到上限才加一，回 `true`＝這一次可以比對。
 * 「先讀次數、比對完才加一」在同時送好幾個的時候，每一個都讀到同一個舊次數，上限形同虛設
 * （審查 #4：同時 20 個錯的，被比對了 12 次）。條件與加法在同一句 UPDATE 裡，資料庫保證不超過。
 */
export async function claimSmsCodeAttempt(id: number, max: number): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute('UPDATE sms_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < ?', [id, max]);
  return Number((result as any)?.affectedRows ?? 0) === 1;
}

/**
 * 把驗證碼標記為已用。**只有真的完成這次轉換的那一個呼叫回 true。**
 *
 * `AND consumed_at IS NULL` 是這裡的整個重點：同一組驗證碼被送兩次時，
 * 只有一個請求拿得到 true，另一個看到 false 就必須當作驗證失敗。
 * 少了它，一組被側錄到的驗證碼可以重複登入直到過期。
 */
export async function consumeSmsCode(id: number): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    'UPDATE sms_codes SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL',
    [id]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

// ---- 邮箱验证码登入与绑定（ADR-0023，`EMAIL_LOGIN`） ----
//
// 帳號上的邮箱存在 `users.login_email`（去空白、轉小寫），**不是** #27 下線的舊 `users.email` ——
// 那一欄的既有資料列照舊走不回去。查法、歸屬、停用與併入的規則都照手機號那一族。

/** 登入用：（歸屬，邮箱）→ 帳號。規則同 `findUserByPhone`（併入的換成它併入的那一個、停用的不回）。 */
export async function findUserByLoginEmail(companyId: number | null, email: string): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT u.* FROM users f JOIN users u ON u.id = COALESCE(f.merged_into, f.id)
      WHERE f.company_key = ? AND f.login_email = ? AND u.disabled_at IS NULL LIMIT 1`,
    [toCompanyKey(companyId), email]
  );
  return (rows as any[])[0] || null;
}

/** 這個邮箱底下的每一個帳號，不分歸屬（`A_PHONE_IDENTITY` 開著時用，挑法同 `listUsersByPhone`）。 */
export async function listUsersByLoginEmail(email: string): Promise<any[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute(
    `SELECT u.id, u.phone, u.login_email, u.company_id,
            (COALESCE(JSON_LENGTH(d.report_history), 0) > 0) AS has_reports,
            (COALESCE(JSON_LENGTH(d.orders), 0) > 0
              OR EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id AND p.status IN ('success', 'refunded'))) AS has_orders
       FROM users u
       LEFT JOIN user_data d ON d.user_id = u.id
      WHERE u.login_email = ? AND u.disabled_at IS NULL`,
    [email]
  );
  return rows as any[];
}

/** 建一個只有邮箱的帳號（歸屬在這一刻寫入，同 `createPhoneUser`）。撞唯一鍵丟例外，呼叫端重查。 */
export async function createEmailUser(email: string, companyId: number | null = null): Promise<number> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const [result] = await p.execute('INSERT INTO users (login_email, company_id) VALUES (?, ?)', [email, companyId]);
  return (result as mysql.ResultSetHeader).insertId;
}

/**
 * 綁定邮箱：只在這個帳號還沒有邮箱時寫（不做更換）。回 true＝寫進去了。
 * 別的帳號已經用了（同一歸屬的唯一鍵）丟 `ER_DUP_ENTRY`，呼叫端回 409。
 */
export async function bindUserLoginEmail(userId: number, email: string): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    'UPDATE users SET login_email = ? WHERE id = ? AND login_email IS NULL AND disabled_at IS NULL',
    [email, userId]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

/** 綁定手機號：只在這個帳號還沒有手機號時寫。撞號（`uk_company_phone`，A 另有 `uk_a_active_phone`）丟 `ER_DUP_ENTRY`。 */
export async function bindUserPhone(userId: number, phone: string): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    'UPDATE users SET phone = ? WHERE id = ? AND phone IS NULL AND disabled_at IS NULL',
    [phone, userId]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

export type EmailCodePurpose = 'login' | 'bind';

export interface EmailCodeInput {
  email: string;
  codeHash: string;
  ttlSec: number;
  requestIp: string | null;
  purpose: EmailCodePurpose;
}

/** 寫一筆邮箱驗證碼。三個時間戳都由資料庫寫（理由同 `createSmsCode`）。 */
export async function createEmailCode(input: EmailCodeInput): Promise<number> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const [result] = await p.execute(
    `INSERT INTO email_codes (email, code_hash, expires_at, request_ip, purpose)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), ?, ?)`,
    [input.email, input.codeHash, input.ttlSec, input.requestIp, input.purpose]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

/** 收回一筆沒寄出去的驗證碼（同 `deleteSmsCode`）。 */
export async function deleteEmailCode(id: number): Promise<void> {
  const p = getPool();
  if (!p) return;
  await p.execute('DELETE FROM email_codes WHERE id = ?', [id]);
}

/** 這個邮箱這一種用途最近的那一筆；`age_sec`／`is_expired` 由資料庫算（同 `findLatestSmsCode`）。 */
export async function findLatestEmailCode(email: string, purpose: EmailCodePurpose): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT *,
            TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age_sec,
            (expires_at <= NOW()) AS is_expired
       FROM email_codes WHERE email = ? AND purpose = ? ORDER BY id DESC LIMIT 1`,
    [email, purpose]
  );
  return (rows as any[])[0] || null;
}

/** 防刷：這個邮箱最近幾小時索取了幾次（登入與綁定合計）。 */
export async function countRecentEmailCodesByEmail(email: string, withinHours: number): Promise<number> {
  const p = getPool();
  if (!p) return 0;
  const [rows] = await p.execute(
    'SELECT COUNT(*) AS n FROM email_codes WHERE email = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)',
    [email, withinHours]
  );
  return Number((rows as any[])[0]?.n ?? 0);
}

/** 防刷：這個來源最近幾小時索取了幾次邮箱驗證碼（與簡訊分開算）。 */
export async function countRecentEmailCodesByIp(ip: string, withinHours: number): Promise<number> {
  const p = getPool();
  if (!p) return 0;
  const [rows] = await p.execute(
    'SELECT COUNT(*) AS n FROM email_codes WHERE request_ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)',
    [ip, withinHours]
  );
  return Number((rows as any[])[0]?.n ?? 0);
}

/** 比對之前先佔一次嘗試（同 `claimSmsCodeAttempt`）。 */
export async function claimEmailCodeAttempt(id: number, max: number): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < ?', [id, max]);
  return Number((result as any)?.affectedRows ?? 0) === 1;
}

/** 標記已用；只有真的完成轉換的那一個回 true（同 `consumeSmsCode`）。 */
export async function consumeEmailCode(id: number): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    'UPDATE email_codes SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL',
    [id]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

// ---- Partner company (project B multi-company) ----

export interface CompanyRow {
  id: number;
  name: string;
  slug: string;
  wecomWebhookUrl: string | null;
  active: boolean;
}

function toCompanyRow(row: any): CompanyRow {
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    wecomWebhookUrl: row.wecom_webhook_url ?? null,
    active: Number(row.active) === 1,
  };
}

/**
 * 依進站識別碼找合作公司。找不到或已停用一律回 `null`。
 *
 * 呼叫端拿到 `null` 時**必須讓歸屬留空**，不可退回任何預設公司 ——
 * 打錯一個字元就把一位家長的孩子的健康資料送給錯的機構。
 */
export async function findCompanyBySlug(slug: string): Promise<CompanyRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT * FROM companies WHERE slug = ? AND active = 1 LIMIT 1', [slug]);
  const row = (rows as any[])[0];
  return row ? toCompanyRow(row) : null;
}

// ---- 服務關係（#118，ADR-0020；SERVICE_RELATIONS 開著才有人呼叫）----

/**
 * 連結上的推薦人：有代號（`&t=`）＝這個單位裡這個代號的那一位（停用的也回，由 `resolveLinkSource` 當作只帶單位）；
 * 沒代號＝個人治療師單位（`companies.kind = 'therapist'`）裡啟用的那一位（單位連結同時指向他）；其他回 null。
 */
export async function findLinkReferrer(
  companyId: number,
  code: string | null
): Promise<{ id: number; companyId: number | null; active: boolean } | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] =
    code !== null
      ? await p.execute('SELECT r.id, r.company_id, r.active FROM referrers r WHERE r.company_id = ? AND r.code = ? LIMIT 1', [companyId, code])
      : await p.execute(
          `SELECT r.id, r.company_id, r.active FROM referrers r JOIN companies c ON c.id = r.company_id
            WHERE c.id = ? AND c.kind = 'therapist' AND r.active = 1 ORDER BY r.id ASC LIMIT 1`,
          [companyId]
        );
  const row = (rows as any[])[0];
  return row ? { id: Number(row.id), companyId: row.company_id === null ? null : Number(row.company_id), active: Number(row.active) === 1 } : null;
}

/** 這位家長現在的服務關係；沒有（森心康直屬）回 null。 */
export async function getServiceRelationByUserId(userId: number): Promise<ServiceRelation | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT company_id, referrer_id FROM service_relations WHERE user_id = ? LIMIT 1', [userId]);
  const row = (rows as any[])[0];
  return row ? { companyId: Number(row.company_id), referrerId: row.referrer_id === null ? null : Number(row.referrer_id) } : null;
}

/**
 * 家長自己掛上（連結、兌換碼）：一個交易裡鎖住這位家長，**還沒有**服務關係才寫那一列與一列紀錄
 * （actor＝parent、改之前全空）。已經有了（同時進來的另一個請求先寫了）回 false、什麼都不寫——
 * 「已經有了要先問家長」由呼叫端的規則決定，這裡不覆寫。
 */
export async function attachServiceRelation(
  userId: number,
  to: ServiceRelation,
  reason: Extract<ChangeReason, 'link' | 'code' | 'coupon'>
): Promise<boolean> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const conn = await p.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [rows] = await conn.execute('SELECT 1 FROM service_relations WHERE user_id = ? LIMIT 1', [userId]);
    if ((rows as any[]).length > 0) {
      await conn.rollback();
      return false;
    }
    await conn.execute('INSERT INTO service_relations (user_id, company_id, referrer_id) VALUES (?, ?, ?)', [userId, to.companyId, to.referrerId]);
    await conn.execute(
      `INSERT INTO service_relation_changes (user_id, to_company_id, to_referrer_id, actor, reason) VALUES (?, ?, ?, 'parent', ?)`,
      [userId, to.companyId, to.referrerId, reason]
    );
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    throw err;
  } finally {
    conn.release();
  }
}

/** 一位推薦人（兌換碼的推薦人，#120）；查不到回 null。 */
export async function findReferrerById(id: number): Promise<{ id: number; companyId: number | null; active: boolean } | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT id, company_id, active FROM referrers WHERE id = ? LIMIT 1', [id]);
  const row = (rows as any[])[0];
  return row ? { id: Number(row.id), companyId: row.company_id === null ? null : Number(row.company_id), active: Number(row.active) === 1 } : null;
}

/**
 * 這組兌換碼是不是**這位家長自己**用掉的；是就回那一批發給誰（推薦人，或 #124 單位層的碼的單位與它啟用沒），
 * 否則 null（#120 換人提示的來源）。
 */
export async function findUsedCodeOwner(
  userId: number,
  codeId: number
): Promise<{ referrerId: number | null; companyId: number | null; companyActive: boolean } | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT b.referrer_id, b.company_id, co.active AS company_active
       FROM redeem_codes c JOIN redeem_batches b ON b.id = c.batch_id LEFT JOIN companies co ON co.id = b.company_id
      WHERE c.id = ? AND c.used_by = ? AND c.status = 'used' LIMIT 1`,
    [codeId, userId]
  );
  const row = (rows as any[])[0];
  if (!row) return null;
  return {
    referrerId: row.referrer_id === null ? null : Number(row.referrer_id),
    companyId: row.company_id === null || row.company_id === undefined ? null : Number(row.company_id),
    companyActive: Number(row.company_active) === 1,
  };
}

/**
 * 這張優惠券是不是**這位家長自己**用掉的；是就回那一批發給哪位推薦人（2026-11-25 起每一批都綁推薦人；之前的批次
 * 是 null），否則 null（換人提示的來源，同兌換碼）。
 */
export async function findUsedCouponOwner(userId: number, couponId: number): Promise<{ referrerId: number | null } | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT b.referrer_id
       FROM coupon_codes c JOIN coupon_batches b ON b.id = c.batch_id
      WHERE c.id = ? AND c.used_by = ? AND c.status = 'used' LIMIT 1`,
    [couponId, userId]
  );
  const row = (rows as any[])[0];
  if (!row) return null;
  return { referrerId: row.referrer_id === null || row.referrer_id === undefined ? null : Number(row.referrer_id) };
}

/** 提示上要寫的名字（#120）：單位名與推薦人名；查不到是 null。 */
export async function serviceRelationNames(rel: ServiceRelation): Promise<{ companyName: string | null; referrerName: string | null }> {
  const p = getPool();
  if (!p) return { companyName: null, referrerName: null };
  const [rows] = await p.execute(
    `SELECT c.name AS company_name, r.name AS referrer_name
       FROM companies c LEFT JOIN referrers r ON r.id = ?
      WHERE c.id = ? LIMIT 1`,
    [rel.referrerId, rel.companyId]
  );
  const row = (rows as any[])[0];
  return { companyName: row?.company_name ?? null, referrerName: rel.referrerId === null ? null : row?.referrer_name ?? null };
}

/**
 * 家長在提示裡選「換」（#120）：一個交易裡鎖住這位家長，服務關係還是伺服器剛才重算時讀到的 `from` 才寫
 * （否則 `stale`）：一列紀錄（actor＝parent）與新的服務關係。
 */
export async function parentSwitchServiceRelation(
  userId: number,
  from: ServiceRelation | null,
  to: ServiceRelation,
  reason: Extract<ChangeReason, 'link' | 'code' | 'coupon'>
): Promise<'ok' | 'stale'> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');
  const conn = await p.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [rows] = await conn.execute('SELECT company_id, referrer_id FROM service_relations WHERE user_id = ? LIMIT 1', [userId]);
    const row = (rows as any[])[0];
    const current: ServiceRelation | null = row
      ? { companyId: Number(row.company_id), referrerId: row.referrer_id === null ? null : Number(row.referrer_id) }
      : null;
    const same = current === null || from === null ? current === from : current.companyId === from.companyId && current.referrerId === from.referrerId;
    if (!same) {
      await conn.rollback();
      return 'stale';
    }
    await conn.execute(
      `INSERT INTO service_relation_changes
         (user_id, from_company_id, from_referrer_id, to_company_id, to_referrer_id, actor, reason)
       VALUES (?, ?, ?, ?, ?, 'parent', ?)`,
      [userId, from?.companyId ?? null, from?.referrerId ?? null, to.companyId, to.referrerId, reason]
    );
    if (current === null) {
      await conn.execute('INSERT INTO service_relations (user_id, company_id, referrer_id) VALUES (?, ?, ?)', [userId, to.companyId, to.referrerId]);
    } else {
      await conn.execute('UPDATE service_relations SET company_id = ?, referrer_id = ? WHERE user_id = ?', [to.companyId, to.referrerId, userId]);
    }
    await conn.commit();
    return 'ok';
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    throw err;
  } finally {
    conn.release();
  }
}

/** 家長所屬公司（含通知位置）。未歸屬回 `null`。 */
export async function findCompanyByUserId(userId: number): Promise<CompanyRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    `SELECT c.* FROM companies c JOIN users u ON u.company_id = c.id WHERE u.id = ? LIMIT 1`,
    [userId]
  );
  const row = (rows as any[])[0];
  return row ? toCompanyRow(row) : null;
}

// ---- Specialists (project B multi-company) ----

export interface SpecialistRow {
  id: number;
  name: string;
  title: string | null;
  specialty: string | null;
  experience: string | null;
  avatarUrl: string | null;
  slots: string[];
}

/**
 * 某家公司**啟用中**的專家。家長端只走這一條路。
 *
 * `company_id` 是必要參數而非選填：沒有公司就沒有專家可看，而一個「不帶公司
 * 就回全部」的預設值會讓未歸屬的家長看到別家公司的醫師名單。
 */
export async function listActiveSpecialists(companyId: number): Promise<SpecialistRow[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute(
    'SELECT * FROM specialists WHERE company_id = ? AND active = 1 ORDER BY id ASC',
    [companyId]
  );
  return (rows as any[]).map(r => ({
    id: Number(r.id),
    name: r.name,
    title: r.title ?? null,
    specialty: r.specialty ?? null,
    experience: r.experience ?? null,
    avatarUrl: r.avatar_url ?? null,
    slots: typeof r.slots === 'string' ? safeJsonArray(r.slots) : Array.isArray(r.slots) ? r.slots : [],
  }));
}

/**
 * 這家合作公司的 LOGO 網址 —— 家長端頁首與登入卡用。
 *
 * 【只取 `logo_url` 一欄，不是 `SELECT *`】
 * 呼叫它的是一條**公開**路徑（`/api/company-brand`，家長還沒登入就要畫 LOGO）。
 * 進站識別碼印在傳單上、貼在連結裡，任何人都拿得到，所以這條查詢的結果等於
 * 對外公開。`SELECT *` 會把公司名稱、企業微信 webhook 一起撈出來放在手邊，
 * 而下一個改這段的人很可能就順手多回一個欄位出去。這裡從查詢就切掉。
 *
 * `active = 1`：停用的公司連 LOGO 都不該再出現在任何家長的畫面上。
 */
export async function findCompanyLogoBySlug(slug: string): Promise<string | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT logo_url FROM companies WHERE slug = ? AND active = 1 LIMIT 1',
    [slug]
  );
  const row = (rows as any[])[0];
  return row?.logo_url ?? null;
}

/**
 * 專案 A 的頁首徽章（`A_COMPANIES`，客戶 10/22，#90）：家長歸屬的那家合作公司的名稱與 LOGO。
 * 登入了看帳號上的歸屬（不可逆、以它為準）；還沒登入看進站代號。停用的公司不畫。
 * ⚠️ 只給專案 A —— B 的家長端照舊只拿得到 LOGO（機構名稱只給後台，見 `findCompanyLogoBySlug`）。
 */
export interface CompanyBadgeRow {
  name: string;
  logoUrl: string | null;
}

export async function findCompanyBadgeByUserId(userId: number): Promise<CompanyBadgeRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT c.name, c.logo_url FROM companies c JOIN users u ON u.company_id = c.id WHERE u.id = ? AND c.active = 1 LIMIT 1',
    [userId]
  );
  const row = (rows as any[])[0];
  return row ? { name: row.name, logoUrl: row.logo_url ?? null } : null;
}

/** 企業微信客服二維碼（`/api/wecom-qr`）：家長歸屬、而且還啟用中的公司 id。只取 id。 */
export async function findActiveCompanyIdByUserId(userId: number): Promise<number | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT c.id FROM companies c JOIN users u ON u.company_id = c.id WHERE u.id = ? AND c.active = 1 LIMIT 1',
    [userId]
  );
  const row = (rows as any[])[0];
  return row ? Number(row.id) : null;
}

/**
 * 服務關係開著時（`SERVICE_RELATIONS`，#121，ADR-0020）頁首徽章與客服二維碼看的單位：`service_relations` 那一列的
 * 合作單位，不看帳號上的歸屬（`users.company_id`）。沒有列（森心康直屬）或單位停用都回 null。每次都讀，不留快取 ——
 * 改派之後下一次讀就是新單位。
 */
export async function findServiceCompanyBadgeByUserId(userId: number): Promise<CompanyBadgeRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT c.name, c.logo_url FROM companies c JOIN service_relations sr ON sr.company_id = c.id WHERE sr.user_id = ? AND c.active = 1 LIMIT 1',
    [userId]
  );
  const row = (rows as any[])[0];
  return row ? { name: row.name, logoUrl: row.logo_url ?? null } : null;
}

/** 同上，給客服二維碼（`/api/wecom-qr`）：只取單位 id。 */
export async function findServiceActiveCompanyIdByUserId(userId: number): Promise<number | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT c.id FROM companies c JOIN service_relations sr ON sr.company_id = c.id WHERE sr.user_id = ? AND c.active = 1 LIMIT 1',
    [userId]
  );
  const row = (rows as any[])[0];
  return row ? Number(row.id) : null;
}

export async function findActiveCompanyIdBySlug(slug: string): Promise<number | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT id FROM companies WHERE slug = ? AND active = 1 LIMIT 1', [slug]);
  const row = (rows as any[])[0];
  return row ? Number(row.id) : null;
}

export async function findCompanyBadgeBySlug(slug: string): Promise<CompanyBadgeRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT name, logo_url FROM companies WHERE slug = ? AND active = 1 LIMIT 1', [slug]);
  const row = (rows as any[])[0];
  return row ? { name: row.name, logoUrl: row.logo_url ?? null } : null;
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

// ---- User data operations ----
//
// 孩子檔案、篩查分數與報告歷史一律以**使用者 id** 為鍵。這一族函式收不到電子
// 郵件，所以電子郵件下線的那一天（#27）它們一個字都不必改 —— 換掉的只有
// 「外部憑據換成帳號」的那一步。這是當初把鍵換成使用者 id 的整個理由。

export async function getUserDataByUserId(userId: number): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT * FROM user_data WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return (rows as any[])[0] || null;
}

export async function getUserDataByDevice(deviceId: string): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT * FROM user_data WHERE device_id = ? LIMIT 1',
    [deviceId]
  );
  return (rows as any[])[0] || null;
}

export async function saveUserData(
  userId: number,
  deviceId: string | null,
  child: any,
  completedScores: any[],
  orders: any[],
  reportHistory: any[]
): Promise<void> {
  const p = getPool();
  if (!p) throw new Error('MySQL not configured');

  const childJson = JSON.stringify(child);
  const scoresJson = JSON.stringify(completedScores);
  const ordersJson = JSON.stringify(orders);
  const historyJson = JSON.stringify(reportHistory);

  await p.execute(
    `INSERT INTO user_data (user_id, device_id, child, completed_scores, orders, report_history)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       device_id = VALUES(device_id),
       child = VALUES(child),
       completed_scores = VALUES(completed_scores),
       orders = VALUES(orders),
       report_history = VALUES(report_history)`,
    [userId, deviceId, childJson, scoresJson, ordersJson, historyJson]
  );
}

// ---- Payment / unlock operations ----
//
// Payment and Unlock are separate tables on purpose (see the type comments in
// src/types.ts). The short version: the WeChat callback is delivered more than
// once, refunds must revoke access while keeping the transaction record, and
// goodwill grants create access with no transaction behind them.

/**
 * Creates a pending payment row and returns its id.
 *
 * Takes an object rather than positionals because `scope` and `dimensionId` are
 * both strings sitting next to each other and one of them is nullable — exactly
 * the shape that makes a silent argument swap possible, and a swapped scope here
 * is a parent who paid for T2 and gets a T3 dimension.
 */
export interface PaymentInput {
  userId: number;
  outTradeNo: string;
  amountFen: number;
  /** `plan`＝訓練計劃（#111，月數在 `months`）。權益表（`unlocks`）不收它 —— 訓練計劃發的是使用權（`training_passes`）。`fitness`＝線上體適能會員，同樣記 `months`，發 `fitness_passes`。 */
  scope: UnlockScope | 'plan' | 'fitness' | 't1';
  months?: number | null;
  /** Null for `scope: 't2'` — the whole T2 is one purchase, it has no dimension. */
  dimensionId: string | null;
  /** T2 用了優惠券（`T2_COUPON`，2026-11-07）：哪一張、折前多少。沒用券不帶，INSERT 也不碰那兩欄（遷移前照樣寫得進去）。 */
  coupon?: { codeId: number; listAmountFen: number };
  /** 用支付寶付（2026-12-22）。微信不帶，INSERT 也不碰 `channel` 那一欄（遷移前照樣寫得進去，預設就是 wechat）。 */
  channel?: 'alipay';
}

export async function createPayment(input: PaymentInput): Promise<number | null> {
  const p = getPool();
  if (!p) return null;
  if (input.channel) {
    const [withChannel] = await p.execute(
      `INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id, months, coupon_code_id, list_amount_fen, channel)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
      [input.userId, input.outTradeNo, input.amountFen, input.scope, input.dimensionId, input.months ?? null,
        input.coupon?.codeId ?? null, input.coupon?.listAmountFen ?? null, input.channel]
    );
    return (withChannel as mysql.ResultSetHeader).insertId;
  }
  if (input.coupon) {
    const [withCoupon] = await p.execute(
      `INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id, coupon_code_id, list_amount_fen)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)`,
      [input.userId, input.outTradeNo, input.amountFen, input.scope, input.dimensionId, input.coupon.codeId, input.coupon.listAmountFen]
    );
    return (withCoupon as mysql.ResultSetHeader).insertId;
  }
  const byMonths = input.scope === 'plan' || input.scope === 'fitness';
  const [result] = await p.execute(
    byMonths
      ? `INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id, months)
         VALUES (?, ?, ?, 'pending', ?, ?, ?)`
      : `INSERT INTO payments (user_id, out_trade_no, amount_fen, status, scope, dimension_id)
         VALUES (?, ?, ?, 'pending', ?, ?)`,
    byMonths
      ? [input.userId, input.outTradeNo, input.amountFen, input.scope, input.dimensionId, input.months ?? null]
      : [input.userId, input.outTradeNo, input.amountFen, input.scope, input.dimensionId]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

export async function findPaymentByOutTradeNo(outTradeNo: string): Promise<any | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute('SELECT * FROM payments WHERE out_trade_no = ? LIMIT 1', [outTradeNo]);
  return (rows as any[])[0] || null;
}

export type PaymentChannel = 'wechat' | 'alipay';
/** 一列訂單是哪一種付的；沒有那一欄（遷移前）或認不得都是微信。 */
export const channelOfPayment = (row: { channel?: unknown }): PaymentChannel => (row.channel === 'alipay' ? 'alipay' : 'wechat');

/**
 * 這位家長同一樣東西、`withinMinutes` 分鐘內還沒付的單（新的在前，最多 3 張）：改用另一種方式付之前，
 * 先問它們付了沒、沒付的關掉，免得兩邊各付一次（`src/payments/openOrders.ts`）。
 */
export async function listOpenPayments(
  what: { userId: number; scope: string; dimensionId: string | null; months: number | null },
  withinMinutes: number,
): Promise<Array<{ outTradeNo: string; channel: PaymentChannel }>> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.query(
    `SELECT out_trade_no, channel FROM payments
      WHERE user_id = ? AND scope = ? AND dimension_id <=> ? AND months <=> ? AND status = 'pending'
        AND created_at >= NOW() - INTERVAL ? MINUTE
      ORDER BY id DESC LIMIT 3`,
    [what.userId, what.scope, what.dimensionId, what.months, withinMinutes]
  );
  return (rows as any[]).map(r => ({ outTradeNo: String(r.out_trade_no), channel: channelOfPayment(r) }));
}

/**
 * 同一位家長、同一樣東西另一張已經付成功的單（重複付款，要人工退）。整份 T2 與單一維度只該付一次；
 * 訓練計劃與體適能會員可以續買，所以只看 30 分鐘內付的。
 */
export async function findDuplicatePaid(payment: any): Promise<string | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.query(
    `SELECT out_trade_no FROM payments
      WHERE user_id = ? AND scope = ? AND dimension_id <=> ? AND months <=> ? AND status = 'success' AND id <> ?
        AND (scope NOT IN ('plan', 'fitness') OR paid_at >= NOW() - INTERVAL 30 MINUTE)
      ORDER BY id DESC LIMIT 1`,
    [payment.user_id, payment.scope, payment.dimension_id ?? null, payment.months ?? null, payment.id]
  );
  return (rows as any[])[0]?.out_trade_no ?? null;
}

/**
 * 對帳補結要問微信的那幾張（src/payments/reconcile.ts）：還是 pending、開單超過 `olderThanMinutes` 分鐘、
 * 不超過 `newerThanHours` 小時，舊的先問。時間用資料庫自己的 NOW()，不受 Node 的時區影響。
 */
export async function listPendingPaymentsForReconcile(
  olderThanMinutes: number,
  newerThanHours: number,
  limit: number,
  /**
   * 接了支付寶（要先跑 2026-12-22-payments-channel.sql）：多回付款方式。支付寶的付款頁 15 分鐘就失效、
   * 開了沒付的又多，3 小時以前的不再問，免得占掉一輪的名額。
   */
  opts: { channels?: boolean } = {}
): Promise<Array<{ outTradeNo: string; channel?: PaymentChannel }>> {
  const p = getPool();
  if (!p) return [];
  if (opts.channels) {
    const [withChannel] = await p.query(
      `SELECT out_trade_no, channel FROM payments
        WHERE status = 'pending'
          AND created_at <= NOW() - INTERVAL ? MINUTE
          AND created_at >= NOW() - INTERVAL IF(channel = 'alipay', LEAST(3, ?), ?) HOUR
        ORDER BY created_at ASC
        LIMIT ?`,
      [olderThanMinutes, newerThanHours, newerThanHours, limit]
    );
    return (withChannel as any[]).map(r => ({ outTradeNo: String(r.out_trade_no), channel: channelOfPayment(r) }));
  }
  const [rows] = await p.query(
    `SELECT out_trade_no FROM payments
      WHERE status = 'pending'
        AND created_at <= NOW() - INTERVAL ? MINUTE
        AND created_at >= NOW() - INTERVAL ? HOUR
      ORDER BY created_at ASC
      LIMIT ?`,
    [olderThanMinutes, newerThanHours, limit]
  );
  return (rows as any[]).map(r => ({ outTradeNo: String(r.out_trade_no) }));
}

/**
 * Moves a payment pending → success. Returns true only for the call that
 * actually performed the transition.
 *
 * This is the idempotency gate for the whole paid flow. WeChat resends the
 * callback up to 15 times, and the redirect-back page also triggers a
 * query-order check, so several code paths race to settle the same order. The
 * `AND status = 'pending'` clause means exactly one of them wins; everyone else
 * sees affectedRows = 0 and must not re-grant anything.
 */
export async function markPaymentSuccess(
  outTradeNo: string,
  transactionId: string | null
): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    `UPDATE payments
        SET status = 'success', transaction_id = ?, paid_at = NOW()
      WHERE out_trade_no = ? AND status = 'pending'`,
    [transactionId, outTradeNo]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

export async function markPaymentRefunded(outTradeNo: string): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [result] = await p.execute(
    `UPDATE payments SET status = 'refunded' WHERE out_trade_no = ? AND status = 'success'`,
    [outTradeNo]
  );
  return (result as mysql.ResultSetHeader).affectedRows === 1;
}

/** One entitlement: the whole of T2, or one dimension's T3. */
export interface UnlockInput {
  userId: number;
  scope: UnlockScope;
  /** Null for `scope: 't2'`. */
  dimensionId: string | null;
  source: 'payment' | 'grant';
  paymentId: number | null;
}

/**
 * Grants permanent access to the deep assessment named by `scope`.
 *
 * Upsert rather than insert: `unlocks` is unique on
 * (user_id, scope, entitlement_key), so a parent who refunded and later bought
 * again must reuse the existing row with revoked_at cleared. A plain INSERT
 * would just fail on the unique key and the parent would have paid for nothing.
 *
 * `entitlement_key` is a generated column (`IFNULL(dimension_id, '*')`) and is
 * never written here. It exists because MySQL's unique keys ignore NULLs, so
 * without it every t2 grant would insert yet another row — and the unique key is
 * what makes a resent WeChat callback a no-op.
 */
export async function grantUnlock(input: UnlockInput): Promise<void> {
  const p = getPool();
  if (!p) return;
  await p.execute(
    `INSERT INTO unlocks (user_id, scope, dimension_id, source, payment_id)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       source = VALUES(source),
       payment_id = VALUES(payment_id),
       revoked_at = NULL`,
    [input.userId, input.scope, input.dimensionId, input.source, input.paymentId]
  );
}

/**
 * Revokes access (refund or manual reversal). Keeps the row for audit.
 *
 * Matches on the same generated key the unique index uses, so a t2 revoke needs
 * no dimension and cannot accidentally match every t3 row of that user.
 */
export async function revokeUnlock(
  userId: number,
  scope: UnlockScope,
  dimensionId: string | null
): Promise<void> {
  const p = getPool();
  if (!p) return;
  await p.execute(
    `UPDATE unlocks SET revoked_at = NOW()
      WHERE user_id = ? AND scope = ? AND entitlement_key = IFNULL(?, '*')
        AND revoked_at IS NULL`,
    [userId, scope, dimensionId]
  );
}

/**
 * Dimension ids this user currently has T3 access to. Revoked rows excluded.
 *
 * `scope = 't3'` is not cosmetic: a t2 row has `dimension_id` NULL, so without
 * the filter this returns `[null]` and every caller that does `.includes(id)`
 * keeps working while quietly carrying a null around.
 */
export async function listUnlockedDimensions(userId: number): Promise<string[]> {
  const p = getPool();
  if (!p) return [];
  const [rows] = await p.execute(
    `SELECT dimension_id FROM unlocks
      WHERE user_id = ? AND scope = 't3' AND revoked_at IS NULL`,
    [userId]
  );
  return (rows as any[]).map(r => r.dimension_id);
}

/**
 * Does this parent hold the whole-of-T2 entitlement?
 *
 * Deliberately a boolean and not a list: T2 is bought once, so there is nothing
 * to enumerate, and returning a list would invite a caller to start checking
 * dimensions against it again.
 */
export async function hasT2Unlock(userId: number): Promise<boolean> {
  const p = getPool();
  if (!p) return false;
  const [rows] = await p.execute(
    `SELECT 1 FROM unlocks
      WHERE user_id = ? AND scope = 't2' AND revoked_at IS NULL
      LIMIT 1`,
    [userId]
  );
  return (rows as any[]).length > 0;
}

// ---- T2 intake（票 #56）----
//
// 原本存入口選的診斷方向（`t2_intake`）。2026-09-29 依使用者要求診斷方向前後端一起拿掉，
// 這裡不再讀寫；表與舊資料留在資料庫裡不動。

// ---- Expert booking operations ----

export interface ExpertBookingInput {
  /** Set when the parent is signed in; project B is anonymous and leaves this null. */
  userId: number | null;
  deviceId: string | null;
  specialistId: string;
  parentName: string;
  parentPhone: string;
  childAgeMonth: number | null;
  childGender: string | null;
  /** Flagged-dimension digest handed to the specialist before the call. */
  reportSummary: string | null;
  preferredSlot: string | null;
  /**
   * Which of the four services this is (issue #21). All four share this table,
   * one notification and one admin tab — this column is the only difference.
   *
   * No default here on purpose: the column has one in the schema, but a caller
   * that forgets to pass it should be a type error rather than a booking that
   * quietly lands as "线上咨询说明" while the parent expects to be seen in person.
   */
  serviceType: ServiceType;
}

/** Inserts a booking and returns its id, or null when running without MySQL. */
export async function createExpertBooking(input: ExpertBookingInput): Promise<number | null> {
  const p = getPool();
  if (!p) return null;
  const [result] = await p.execute(
    `INSERT INTO expert_bookings
       (user_id, device_id, specialist_id, parent_name, parent_phone,
        child_age_month, child_gender, report_summary, preferred_slot, service_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.userId,
      input.deviceId,
      input.specialistId,
      input.parentName,
      input.parentPhone,
      input.childAgeMonth,
      input.childGender,
      input.reportSummary,
      input.preferredSlot,
      input.serviceType,
    ]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

/**
 * Stamps notified_at once at least one notification channel succeeded.
 * Failure here must not fail the booking — the row is already saved and staff
 * can work the queue by created_at, so this is best-effort bookkeeping.
 */
export async function markBookingNotified(id: number): Promise<void> {
  const p = getPool();
  if (!p) return;
  await p.execute('UPDATE expert_bookings SET notified_at = NOW() WHERE id = ?', [id]);
}

// ---- Report links (issue #22: scan the QR, take the report home) ----
//
// ⚠️ These links are permanent and cannot be revoked — a trade-off the product
// side chose knowingly (see src/utils/reportLink.ts). Two consequences show up
// in the code below:
//
//   1. The token is never derived from anything (no user id, no timestamp). It
//      is 32 bytes of crypto randomness, generated by the caller.
//   2. Issuing is idempotent per (user, report). Handing out a second token for
//      the same report would not replace the first one — it would add another
//      link that can never be taken back.

export interface ReportLinkRow {
  userId: number;
  reportId: string;
}

/**
 * Returns the token for this user's report, creating it on first call.
 *
 * The INSERT ... ON DUPLICATE KEY UPDATE keeps the existing row (the assignment
 * is a no-op that only exists so MySQL reports a matched row), then we read the
 * token back. A read-then-write would race: two tabs opening the report at the
 * same instant would both find nothing and both insert, and the loser's token
 * would be a second permanent link nobody knows about.
 */
export async function issueReportLink(
  userId: number,
  reportId: string,
  freshToken: string
): Promise<string | null> {
  const p = getPool();
  if (!p) return null;
  await p.execute(
    `INSERT INTO report_links (token, user_id, report_id)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE report_id = report_id`,
    [freshToken, userId, reportId]
  );
  const [rows] = await p.execute(
    'SELECT token FROM report_links WHERE user_id = ? AND report_id = ? LIMIT 1',
    [userId, reportId]
  );
  const row = (rows as any[])[0];
  return row ? String(row.token) : null;
}

/** Resolves a scanned token. `null` means "no such link" — never a guess. */
export async function findReportLinkByToken(token: string): Promise<ReportLinkRow | null> {
  const p = getPool();
  if (!p) return null;
  const [rows] = await p.execute(
    'SELECT user_id, report_id FROM report_links WHERE token = ? LIMIT 1',
    [token]
  );
  const row = (rows as any[])[0];
  return row ? { userId: Number(row.user_id), reportId: String(row.report_id) } : null;
}

// Parse JSON fields from MySQL row
export function parseUserDataRow(row: any): any {
  if (!row) return null;
  return {
    child: typeof row.child === 'string' ? JSON.parse(row.child) : row.child,
    completedScores: typeof row.completed_scores === 'string' ? JSON.parse(row.completed_scores) : (row.completed_scores || []),
    orders: typeof row.orders === 'string' ? JSON.parse(row.orders) : (row.orders || []),
    reportHistory: typeof row.report_history === 'string' ? JSON.parse(row.report_history) : (row.report_history || []),
  };
}
