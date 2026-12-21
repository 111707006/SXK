/**
 * 顯示時拿掉「T1／T2」字樣（客戶 2026-12-21：家長端統一不寫 T1、T2）。
 * 新寫的字已經不帶；這一支給**已經存下來**的報告快照用（模型與模板當時寫的「T2 深度评估」）。
 * 只拿掉接在服務名前面的那個代號，其餘一個字不動。
 */
const TIER_PREFIX = /T[12]\s*(?=儿少综合发展评估|综合评估|深度评估|in-depth assessment)/g;

export function stripTierWords(text: string): string {
  return text.replace(TIER_PREFIX, '');
}

/** 整份報告文字（巢狀的字串都過一次），形狀不變。 */
export function stripTierWordsDeep<T>(value: T): T {
  if (typeof value === 'string') return stripTierWords(value) as unknown as T;
  if (Array.isArray(value)) return value.map(v => stripTierWordsDeep(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = stripTierWordsDeep(v);
    return out as T;
  }
  return value;
}
