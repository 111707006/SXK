/**
 * 成人篩查那一端的兩次請求（跨站免重新登入，`src/adhd/AdhdShell.tsx` 用）與畫面上的字。
 * 結果收斂成幾種，畫面只看種類，不看狀態碼。
 */

export type SsoOutcome =
  | { kind: 'login'; token: string; phone: string }
  | { kind: 'consent'; phoneMasked: string; pending: string }
  /** 這次帶過來的不能用了（用過、過期、讀不懂）：到一般登入頁。 */
  | { kind: 'failed' }
  /** 伺服器或網路暫時不通：同意那一頁可以再按一次。 */
  | { kind: 'unavailable' };

async function post(path: string, body: unknown, fetchImpl: typeof fetch): Promise<SsoOutcome> {
  try {
    const resp = await fetchImpl(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => null);
    if (resp.ok && data?.success === true && typeof data.token === 'string' && typeof data.phone === 'string') {
      return { kind: 'login', token: data.token, phone: data.phone };
    }
    if (resp.ok && data?.needsConsent === true && typeof data.pending === 'string' && typeof data.phoneMasked === 'string') {
      return { kind: 'consent', phoneMasked: data.phoneMasked, pending: data.pending };
    }
    return { kind: resp.ok || resp.status >= 500 || resp.status === 429 ? 'unavailable' : 'failed' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** 碼換登入（或「要先同意」）。沒有碼（網址被截斷）就不必問伺服器。 */
export function redeemSso(code: string | null, fetchImpl: typeof fetch = fetch): Promise<SsoOutcome> {
  return code === null ? Promise.resolve({ kind: 'failed' }) : post('/api/sso/redeem', { code }, fetchImpl);
}

/** 勾了條款、按下「继续」：建帳號並登入。 */
export function acceptSso(pending: string, fetchImpl: typeof fetch = fetch): Promise<SsoOutcome> {
  return post('/api/sso/accept', { pending, consent: true }, fetchImpl);
}

export const SSO_COPY = {
  loading: '正在登录…',
  /** 帶過來沒成、這台裝置上也沒有登入：到一般登入頁。 */
  failed: '这次没能自动登录，请用手机号登录。',
  /** 帶過來沒成、這台裝置上原本登入著（可能是另一個人）：照舊，但要說清楚看到的是誰的。 */
  failedKeepLogin: '这次没能自动登录，现在显示的是这台设备上原本登录的账号。',
  consentTitle: (phoneMasked: string) => `用 ${phoneMasked} 继续`,
  consentBody: '这是您刚才登录用的手机号。继续后会用它在这里创建账户，不用再收验证码。只带来手机号，孩子的资料与评估结果不会带过来。',
  consentAccept: '同意并继续',
  consentOther: '用其他手机号登录',
  consentNeeded: '请先审阅并同意服务及免责条款、隐私保护条款',
  retry: '网络不太顺，请再按一次。',
} as const;
