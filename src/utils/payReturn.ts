/**
 * 從支付寶付完回來（`/?pay_order=<訂單號>&…`，2026-12-22）。
 *
 * 單號放在網址上，不只靠 sessionStorage：iPhone 從支付寶 App 回來可能落在另一個分頁或瀏覽器，那裡什麼都沒存。
 * 支付寶還會在後面接一串自己的參數（金額、簽名）：**一律不看**，付了沒只問伺服器（它直接問支付寶）。
 * 讀完就把整串從網址列拿掉（重新整理不會再查一次、截圖不會帶出去），記在這個分頁，登入前後都還在。
 */
const KEY = 'sxk_pay_return';
const SHAPE = /^[0-9A-Za-z_-]{6,32}$/;

export function capturePayReturn(loc: Location = location, store: Storage | null = safeSession()): string | null {
  const order = new URLSearchParams(loc.search).get('pay_order');
  if (order !== null) {
    history.replaceState(history.state, '', loc.pathname + loc.hash);
    if (SHAPE.test(order)) {
      try { store?.setItem(KEY, order); } catch { /* 存不進去：這一次載入照樣查得到 */ }
      return order;
    }
  }
  try {
    const saved = store?.getItem(KEY) ?? null;
    return saved && SHAPE.test(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** 去付款頁之前先記單號：微信 H5 回來的網址不帶單號，回到這一頁時照樣認得要查哪一筆。 */
export function rememberPayReturn(order: string, store: Storage | null = safeSession()): void {
  try { store?.setItem(KEY, order); } catch { /* 存不進去：支付寶的網址上還有單號 */ }
}

export function clearPayReturn(store: Storage | null = safeSession()): void {
  try { store?.removeItem(KEY); } catch { /* 沒存就沒得清 */ }
}

function safeSession(): Storage | null {
  try { return sessionStorage; } catch { return null; }
}
