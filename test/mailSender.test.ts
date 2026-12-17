import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import {
  aliyunMailConfig,
  buildAliyunMailRequest,
  buildVerificationMail,
  directMailEndpoint,
  mailChannelStatus,
  resolveMailProvider,
  sendVerificationMail,
  setSmtpTransportFactoryForTest,
  smtpConfig,
} from '../src/mail';
import { maskEmail, normalizeEmail } from '../src/utils/emailAddress';

/**
 * 郵件通道（ADR-0023）。與簡訊同一句否定：**寄不出去的時候不可以回報寄出去了。**
 */

const posts: Array<{ url: string; body: string }> = [];
let axiosResp: { status: number; data: any } = { status: 200, data: { EnvId: 'e1', RequestId: 'r1' } };

vi.mock('axios', () => ({
  default: {
    post: async (url: string, body: string) => {
      posts.push({ url, body });
      return axiosResp;
    },
  },
}));

const ENV_KEYS = [
  'EMAIL_PROVIDER',
  'ALI_DM_ACCESS_KEY_ID', 'ALI_DM_ACCESS_KEY_SECRET', 'ALI_DM_ACCOUNT_NAME', 'ALI_DM_FROM_ALIAS', 'ALI_DM_REGION',
  'ALI_SMS_ACCESS_KEY_ID', 'ALI_SMS_ACCESS_KEY_SECRET',
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM',
];

const MESSAGE = buildVerificationMail({ to: 'parent@example.com', code: '123456', ttlMin: 5, lang: 'zh', productName: '测试系统', purpose: 'login' });

beforeEach(() => {
  posts.length = 0;
  axiosResp = { status: 200, data: { EnvId: 'e1', RequestId: 'r1' } };
  for (const key of ENV_KEYS) delete process.env[key];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('地址', () => {
  it('去空白、轉小寫；形狀不對或太長回 null', () => {
    expect(normalizeEmail('  Alice@Example.COM ')).toBe('alice@example.com');
    for (const bad of ['', 'a@b', 'a b@c.d', '@x.com', 'x@.', null, 3, `${'a'.repeat(250)}@x.com`]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });

  it('日誌遮罩只留第一個字與網域', () => {
    expect(maskEmail('alice@example.com')).toBe('a***@example.com');
  });
});

describe('供應商', () => {
  it('不設＝阿里雲；三種認得；打錯丟例外', () => {
    expect(resolveMailProvider(undefined)).toBe('aliyun');
    expect(resolveMailProvider('')).toBe('aliyun');
    expect(resolveMailProvider('smtp')).toBe('smtp');
    expect(resolveMailProvider('console')).toBe('console');
    expect(() => resolveMailProvider('sendgrid')).toThrow(/EMAIL_PROVIDER/);
  });

  it('打錯供應商：通道關閉、一封都不寄', async () => {
    process.env.EMAIL_PROVIDER = 'sendgrid';
    const r = await sendVerificationMail(MESSAGE, '123456');
    expect(r).toMatchObject({ ok: false, reason: 'not_configured' });
    expect(posts).toEqual([]);
    expect(mailChannelStatus().ready).toBe(false);
  });

  it('console：印出驗證碼、回成功、不打網路', async () => {
    process.env.EMAIL_PROVIDER = 'console';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await sendVerificationMail(MESSAGE, '123456');
    expect(r).toMatchObject({ ok: true, provider: 'console' });
    expect(posts).toEqual([]);
    expect(warn.mock.calls.flat().join(' ')).toContain('123456');
    expect(mailChannelStatus()).toMatchObject({ ready: true, provider: 'console' });
  });
});

describe('信的內容', () => {
  it('中文：驗證碼、分鐘、如非本人操作', () => {
    expect(MESSAGE.text).toContain('123456');
    expect(MESSAGE.text).toContain('5 分钟');
    expect(MESSAGE.text).toContain('如非本人操作');
    expect(MESSAGE.subject).toContain('测试系统');
    expect(MESSAGE.html).toContain('123456');
  });

  it('英文、綁定那一封說綁定', () => {
    const m = buildVerificationMail({ to: 'a@b.cc', code: '654321', ttlMin: 5, lang: 'en', productName: 'X', purpose: 'bind' });
    expect(m.text).toContain('654321');
    expect(m.text).toContain('5 minutes');
    expect(m.text).toContain('link this email');
    expect(m.text).toContain('If you did not request this');
    const zhBind = buildVerificationMail({ to: 'a@b.cc', code: '654321', ttlMin: 5, lang: 'zh', productName: 'X', purpose: 'bind' });
    expect(zhBind.text).toContain('绑定邮箱');
  });

  it('產品名進 HTML 前跳脫', () => {
    const m = buildVerificationMail({ to: 'a@b.cc', code: '1', ttlMin: 5, lang: 'zh', productName: '<b>x</b>', purpose: 'login' });
    expect(m.html).not.toContain('<b>x</b>');
  });
});

describe('阿里雲郵件推送', () => {
  it('缺設定：未開放、不打網路，並說出缺什麼', async () => {
    const r = await sendVerificationMail(MESSAGE, '123456');
    expect(r).toMatchObject({ ok: false, reason: 'not_configured' });
    expect(posts).toEqual([]);
    expect(mailChannelStatus().missing).toEqual(['ALI_DM_ACCESS_KEY_ID', 'ALI_DM_ACCESS_KEY_SECRET', 'ALI_DM_ACCOUNT_NAME']);
  });

  it('金鑰沒設 ALI_DM_* 時退回簡訊那一組', () => {
    process.env.ALI_SMS_ACCESS_KEY_ID = 'smsid';
    process.env.ALI_SMS_ACCESS_KEY_SECRET = 'smssecret';
    process.env.ALI_DM_ACCOUNT_NAME = 'no-reply@mail.example.com';
    const { config } = aliyunMailConfig();
    expect(config).toMatchObject({ accessKeyId: 'smsid', accessKeySecret: 'smssecret', region: 'cn-hangzhou' });
  });

  it('端點：杭州是 dm.aliyuncs.com，其他地域帶地域名', () => {
    expect(directMailEndpoint('cn-hangzhou')).toBe('https://dm.aliyuncs.com/');
    expect(directMailEndpoint('ap-southeast-1')).toBe('https://dm.ap-southeast-1.aliyuncs.com/');
  });

  it('SingleSendMail 的參數與簽名（HMAC-SHA1，規範化字串同簡訊）', () => {
    const config = { accessKeyId: 'id', accessKeySecret: 'secret', accountName: 'no-reply@m.x.com', fromAlias: '测试', region: 'cn-hangzhou' };
    const { url, form, stringToSign } = buildAliyunMailRequest(MESSAGE, config, { nonce: 'n-1', timestamp: '2026-12-17T00:00:00Z' });
    expect(url).toBe('https://dm.aliyuncs.com/');
    expect(form.get('Action')).toBe('SingleSendMail');
    expect(form.get('Version')).toBe('2015-11-23');
    expect(form.get('AccountName')).toBe('no-reply@m.x.com');
    expect(form.get('AddressType')).toBe('1');
    expect(form.get('ReplyToAddress')).toBe('false');
    expect(form.get('ToAddress')).toBe('parent@example.com');
    expect(form.get('FromAlias')).toBe('测试');
    expect(form.get('TextBody')).toContain('123456');
    expect(stringToSign.startsWith('POST&%2F&')).toBe(true);
    // 簽名＝HMAC-SHA1(secret&, stringToSign)；stringToSign 本身不在表單裡。
    const expected = crypto.createHmac('sha1', 'secret&').update(stringToSign).digest('base64');
    expect(form.get('Signature')).toBe(expected);
    expect([...form.keys()]).not.toContain('stringToSign');
    // 參數依名稱排序、空白編成 %20（不是 +）
    expect(stringToSign).toContain(encodeURIComponent('AccessKeyId=id&AccountName='));
    expect(stringToSign).not.toContain('%2B');
  });

  it('寄出：成功回 ok；帶 Code 的回應算失敗', async () => {
    process.env.ALI_DM_ACCESS_KEY_ID = 'id';
    process.env.ALI_DM_ACCESS_KEY_SECRET = 'secret';
    process.env.ALI_DM_ACCOUNT_NAME = 'no-reply@m.x.com';
    expect(await sendVerificationMail(MESSAGE, '123456')).toMatchObject({ ok: true, provider: 'aliyun' });
    expect(posts).toHaveLength(1);

    axiosResp = { status: 400, data: { Code: 'InvalidMailAddress.NotFound', Message: 'x' } };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendVerificationMail(MESSAGE, '123456')).toMatchObject({ ok: false, reason: 'send_failed' });
    // 日誌只有遮罩過的地址，沒有驗證碼
    const logged = error.mock.calls.flat().join(' ');
    expect(logged).toContain('p***@example.com');
    expect(logged).not.toContain('parent@example.com');
    expect(logged).not.toContain('123456');
  });
});

describe('SMTP', () => {
  const base = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_FROM: 'Sys <no-reply@example.com>' };

  it('缺設定列出來', () => {
    expect(smtpConfig({}).missing).toEqual(['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']);
  });

  it('埠與 TLS：不設＝587 不加密；SECURE=1＝465；PORT=465＝加密', () => {
    expect(smtpConfig(base).config).toMatchObject({ port: 587, secure: false });
    expect(smtpConfig({ ...base, SMTP_SECURE: '1' }).config).toMatchObject({ port: 465, secure: true });
    expect(smtpConfig({ ...base, SMTP_PORT: '465' }).config).toMatchObject({ port: 465, secure: true });
    expect(smtpConfig({ ...base, SMTP_PORT: '2525', SMTP_SECURE: 'false' }).config).toMatchObject({ port: 2525, secure: false });
  });

  it('認不得的 SECURE／PORT：通道關閉，不猜', () => {
    expect(smtpConfig({ ...base, SMTP_SECURE: 'yes' }).missing).toEqual(['SMTP_SECURE']);
    expect(smtpConfig({ ...base, SMTP_PORT: 'abc' }).missing).toEqual(['SMTP_PORT']);
  });

  it('寄出走 transport；丟例外＝send_failed', async () => {
    Object.assign(process.env, base, { EMAIL_PROVIDER: 'smtp' });
    const sent: any[] = [];
    let fail = false;
    setSmtpTransportFactoryForTest(() => ({
      sendMail: async (m: any) => {
        if (fail) throw new Error('ECONNREFUSED');
        sent.push(m);
        return { messageId: 'm1' };
      },
    }) as any);
    expect(await sendVerificationMail(MESSAGE, '123456')).toMatchObject({ ok: true, provider: 'smtp' });
    expect(sent[0]).toMatchObject({ from: base.SMTP_FROM, to: 'parent@example.com', subject: MESSAGE.subject });
    fail = true;
    expect(await sendVerificationMail(MESSAGE, '123456')).toMatchObject({ ok: false, reason: 'send_failed' });
  });
});
