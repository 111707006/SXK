/**
 * 支付寶（境內，手機網站支付＋電腦網站支付）：設定、簽名、付款網址、驗通知、查單、關單。只給伺服器用。
 *
 * 契約與出處見 docs/research/2026-12-22-alipay-international-payment.md。簽名是一般的 RSA2（SHA256withRSA），
 * 用 Node 內建的 crypto 就夠，不裝官方 SDK（上線照舊只換 dist，不必在主機上裝套件）；
 * 與官方 SDK 的輸出逐字比對過（test/alipay.test.ts 的固定樣本由 alipay-sdk 產生）。
 *
 * ⚠️ 還沒有對支付寶的伺服器跑過：APPID 與密鑰都還沒有。上線前要先用沙箱、再用真錢小額各走一次。
 */
import crypto from 'crypto';
import fs from 'fs';
import axios from 'axios';

export const ALIPAY_GATEWAY = 'https://openapi.alipay.com/gateway.do';
export const ALIPAY_SANDBOX_GATEWAY = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';

/** 付款頁開出來之後幾分鐘內要付完。短一點，家長換另一種方式付時，舊的那一頁很快就失效（避免付兩次）。 */
export const ALIPAY_EXPIRE_MINUTES = 15;

export interface AlipayConfig {
  appId: string;
  /** 收款的支付寶用戶號（2088 開頭 16 位）；通知裡的 seller_id 要等於它。 */
  sellerId: string;
  privateKey: crypto.KeyObject;
  /** **支付寶公鑰**（開放平台顯示的那一把），不是我們自己的應用公鑰。 */
  alipayPublicKey: crypto.KeyObject;
  notifyUrl: string;
  gateway: string;
}

export interface AlipayConfigStatus {
  config: AlipayConfig | null;
  /** 缺哪幾項、哪一項不對（變數名）。 */
  missing: string[];
}

function readKeyMaterial(inline: string | undefined, path: string | undefined): string {
  if (inline?.trim()) return inline.replace(/\\n/g, '\n').trim();
  if (path?.trim()) {
    try {
      return fs.readFileSync(path.trim(), 'utf8').trim();
    } catch (err: any) {
      console.error(`[Alipay] Cannot read key file ${path}: ${err.message}`);
    }
  }
  return '';
}

/** 支付寶的密鑰工具給的是沒有 PEM 頭尾的一長串 base64（PKCS8 或 PKCS1）；有頭尾的 PEM 也收。 */
export function parsePrivateKey(text: string): crypto.KeyObject | null {
  if (text.includes('-----BEGIN')) {
    try { return crypto.createPrivateKey(text); } catch { return null; }
  }
  const der = Buffer.from(text.replace(/\s+/g, ''), 'base64');
  for (const type of ['pkcs8', 'pkcs1'] as const) {
    try { return crypto.createPrivateKey({ key: der, format: 'der', type }); } catch { /* 試下一種 */ }
  }
  return null;
}

export function parsePublicKey(text: string): crypto.KeyObject | null {
  try {
    return text.includes('-----BEGIN')
      ? crypto.createPublicKey(text)
      : crypto.createPublicKey({ key: Buffer.from(text.replace(/\s+/g, ''), 'base64'), format: 'der', type: 'spki' });
  } catch {
    return null;
  }
}

const spki = (key: crypto.KeyObject) => key.export({ format: 'der', type: 'spki' }) as Buffer;

export function loadAlipayConfig(env: NodeJS.ProcessEnv = process.env): AlipayConfigStatus {
  const appId = (env.ALIPAY_APP_ID ?? '').trim();
  const sellerId = (env.ALIPAY_SELLER_ID ?? '').trim();
  const notifyUrl = (env.ALIPAY_NOTIFY_URL ?? '').trim();
  const gateway = (env.ALIPAY_GATEWAY ?? '').trim() || ALIPAY_GATEWAY;
  const privateText = readKeyMaterial(env.ALIPAY_PRIVATE_KEY, env.ALIPAY_PRIVATE_KEY_PATH);
  const publicText = readKeyMaterial(env.ALIPAY_PUBLIC_KEY, env.ALIPAY_PUBLIC_KEY_PATH);
  const privateKey = privateText ? parsePrivateKey(privateText) : null;
  const alipayPublicKey = publicText ? parsePublicKey(publicText) : null;

  const missing: string[] = [];
  if (!/^\d{16,32}$/.test(appId)) missing.push('ALIPAY_APP_ID');
  if (!/^2088\d{12}$/.test(sellerId)) missing.push('ALIPAY_SELLER_ID（2088 開頭的 16 位數字）');
  if (!privateKey) missing.push(`ALIPAY_PRIVATE_KEY(_PATH)${privateText ? '（讀不懂）' : ''}`);
  if (!alipayPublicKey) missing.push(`ALIPAY_PUBLIC_KEY(_PATH)${publicText ? '（讀不懂）' : ''}`);
  // 最常見的填錯：把自己的應用公鑰當成支付寶公鑰。填錯的話付款頁照開、錢照收，但所有通知都驗不過。
  if (privateKey && alipayPublicKey && spki(crypto.createPublicKey(privateKey)).equals(spki(alipayPublicKey))) {
    missing.push('ALIPAY_PUBLIC_KEY（填成了應用公鑰；要的是開放平台上的「支付寶公鑰」）');
  }
  if (!/^https:\/\/[^?#]+$/.test(notifyUrl)) missing.push('ALIPAY_NOTIFY_URL（https 開頭、不帶查詢參數）');
  if (![ALIPAY_GATEWAY, ALIPAY_SANDBOX_GATEWAY].includes(gateway) && !/^http:\/\/127\.0\.0\.1:\d+\//.test(gateway)) {
    missing.push('ALIPAY_GATEWAY（只收正式、沙箱兩個官方網址）');
  }
  return {
    config: missing.length ? null : { appId, sellerId, privateKey: privateKey!, alipayPublicKey: alipayPublicKey!, notifyUrl, gateway },
    missing,
  };
}

/** 分 → 元的字串（「1990」→「19.90」）。整數運算，不經過浮點。 */
export function fenToYuan(fen: number): string {
  if (!Number.isInteger(fen) || fen < 1) throw new Error(`amount in fen must be a positive integer: ${fen}`);
  return `${Math.floor(fen / 100)}.${String(fen % 100).padStart(2, '0')}`;
}

/** 元的字串 → 分；形狀不對回 null（當成對不上，不猜）。 */
export function yuanToFen(yuan: unknown): number | null {
  const m = typeof yuan === 'string' ? /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(yuan) : null;
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}

/** 支付寶的時間一律是北京時間 `yyyy-MM-dd HH:mm:ss`，與主機時區無關。 */
export function alipayTime(at: Date): string {
  return new Date(at.getTime() + 8 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
}

/** 待簽字串：去掉空值，依參數名排序，`k=v` 用 `&` 接（值不編碼）。 */
export function signContent(params: Record<string, string>): string {
  return Object.keys(params)
    .filter(k => params[k] !== '' && params[k] !== undefined && params[k] !== null)
    .sort()
    .map(k => `${k}=${params[k]}`)
    .join('&');
}

const rsaSign = (text: string, key: crypto.KeyObject) => crypto.createSign('RSA-SHA256').update(text, 'utf8').sign(key, 'base64');

function rsaVerify(text: string, signature: string, key: crypto.KeyObject): boolean {
  try {
    return crypto.createVerify('RSA-SHA256').update(text, 'utf8').verify(key, signature, 'base64');
  } catch {
    return false;
  }
}

function signedParams(
  config: AlipayConfig,
  method: string,
  biz: Record<string, string>,
  extra: Record<string, string> = {},
  now: Date = new Date(),
): Record<string, string> {
  const params: Record<string, string> = {
    app_id: config.appId,
    method,
    format: 'JSON',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: alipayTime(now),
    version: '1.0',
    ...extra,
    biz_content: JSON.stringify(biz),
  };
  return { ...params, sign: rsaSign(signContent(params), config.privateKey) };
}

/** `wap`＝手機瀏覽器（調起支付寶 App 或網頁）；`page`＝電腦（掃碼或登入）。兩個是分開申請的產品。 */
export type AlipayProduct = 'wap' | 'page';

export const alipayProductFor = (userAgent: string): AlipayProduct =>
  /Mobile|Android|iPhone|iPad|HarmonyOS/i.test(userAgent) ? 'wap' : 'page';

/**
 * 付款網址（GET）。前端 `location.href` 跳過去就好 —— 不用表單、不用 iframe，不碰 CSP 的 form-action／frame-src。
 * 這一步不連支付寶：**交易要等家長在支付寶那邊確認時才建立**，所以剛開的單查不到是正常的。
 */
export function buildPayUrl(
  config: AlipayConfig,
  order: { product: AlipayProduct; outTradeNo: string; amountFen: number; subject: string; returnUrl: string; quitUrl: string },
  now: Date = new Date(),
): string {
  const wap = order.product === 'wap';
  const params = signedParams(
    config,
    wap ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay',
    {
      out_trade_no: order.outTradeNo,
      total_amount: fenToYuan(order.amountFen),
      subject: order.subject,
      product_code: wap ? 'QUICK_WAP_WAY' : 'FAST_INSTANT_TRADE_PAY',
      time_expire: alipayTime(new Date(now.getTime() + ALIPAY_EXPIRE_MINUTES * 60_000)),
      ...(wap ? { quit_url: order.quitUrl } : {}),
    },
    { notify_url: config.notifyUrl, return_url: order.returnUrl },
    now,
  );
  return `${config.gateway}?${new URLSearchParams(params).toString()}`;
}

/**
 * 驗異步通知：去掉 sign、sign_type，其餘照字典序，用支付寶公鑰驗。`params` 是表單解碼後的值。
 * ⚠️ 與請求的待簽字串不同：**空值的參數也算進去**（`body=`），官方套件就是這樣驗的。
 */
export function verifyNotify(config: Pick<AlipayConfig, 'alipayPublicKey'>, params: Record<string, unknown>): boolean {
  const { sign, sign_type, ...rest } = params;
  if (typeof sign !== 'string' || !sign || sign_type !== 'RSA2') return false;
  // 同名參數送兩次會變陣列：形狀不對，不驗
  if (Object.values(rest).some(v => typeof v !== 'string')) return false;
  const content = Object.keys(rest).sort().map(k => `${k}=${rest[k]}`).join('&');
  return rsaVerify(content, sign, config.alipayPublicKey);
}

/** 從回應原文切出某個鍵的那一段 JSON —— 簽名蓋的是原文，parse 再 stringify 就不一樣了。 */
export function rawJsonNode(text: string, key: string): string | null {
  const head = new RegExp(`^\\s*\\{\\s*"${key}"\\s*:\\s*`).exec(text) ?? new RegExp(`[,{]\\s*"${key}"\\s*:\\s*(?=\\{)`).exec(text);
  if (!head) return null;
  const start = head.index + head[0].length;
  if (text[start] !== '{') return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

async function callApi(config: AlipayConfig, method: string, biz: Record<string, string>): Promise<Record<string, any>> {
  const resp = await axios.post(config.gateway, new URLSearchParams(signedParams(config, method, biz)).toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    timeout: 10_000,
    responseType: 'text',
    transformResponse: [d => d],
    validateStatus: () => true,
  });
  const text = String(resp.data ?? '');
  const raw = rawJsonNode(text, `${method.replace(/\./g, '_')}_response`);
  let sign: unknown;
  let node: Record<string, any> | null = null;
  try {
    sign = JSON.parse(text).sign;
    node = raw ? JSON.parse(raw) : null;
  } catch { /* 下面一起丟 */ }
  if (!raw || !node) {
    // 整個請求被拒（APPID 不對、簽名不對）時回的是 error_response，沒有簽名
    const err = rawJsonNode(text, 'error_response');
    throw new Error(`Alipay ${method} failed: HTTP ${resp.status} ${(err ?? '').slice(0, 200)}`);
  }
  // 沒有簽名或驗不過的一律不信：這裡的結果會決定要不要開通
  if (typeof sign !== 'string' || !rsaVerify(raw, sign, config.alipayPublicKey)) {
    throw new Error(`Alipay ${method} failed: response signature invalid (code ${node.code ?? '?'} ${node.sub_code ?? ''})`);
  }
  return node;
}

export interface AlipayTrade {
  /** `NOT_EXIST`：家長還沒在支付寶確認（或沒開過）—— 之後仍可能付，不能當成開單失敗。 */
  state: 'WAIT_BUYER_PAY' | 'TRADE_CLOSED' | 'TRADE_SUCCESS' | 'TRADE_FINISHED' | 'NOT_EXIST';
  tradeNo: string | null;
  amountFen: number | null;
}

export async function queryTrade(config: AlipayConfig, outTradeNo: string): Promise<AlipayTrade> {
  const r = await callApi(config, 'alipay.trade.query', { out_trade_no: outTradeNo });
  if (r.sub_code === 'ACQ.TRADE_NOT_EXIST') return { state: 'NOT_EXIST', tradeNo: null, amountFen: null };
  if (r.code !== '10000') throw new Error(`Alipay query failed: ${r.code} ${r.sub_code ?? ''} ${r.sub_msg ?? r.msg ?? ''}`);
  if (r.out_trade_no !== outTradeNo) throw new Error(`Alipay query returned another order: ${r.out_trade_no}`);
  return { state: r.trade_status, tradeNo: typeof r.trade_no === 'string' ? r.trade_no : null, amountFen: yuanToFen(r.total_amount) };
}

/** 關掉還沒付的單。交易還沒建立（NOT_EXIST）時關不了，那一頁靠 `time_expire` 失效。 */
export async function closeTrade(config: AlipayConfig, outTradeNo: string): Promise<void> {
  const r = await callApi(config, 'alipay.trade.close', { out_trade_no: outTradeNo });
  if (r.code !== '10000' && r.sub_code !== 'ACQ.TRADE_NOT_EXIST') {
    throw new Error(`Alipay close failed: ${r.code} ${r.sub_code ?? ''} ${r.sub_msg ?? r.msg ?? ''}`);
  }
}

/** 付款成功的兩種狀態（`TRADE_FINISHED`＝付成功而且已過可退款期）。 */
export const isPaidState = (state: unknown): boolean => state === 'TRADE_SUCCESS' || state === 'TRADE_FINISHED';
