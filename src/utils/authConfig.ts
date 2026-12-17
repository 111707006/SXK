import { useEffect, useState } from 'react';
import { PRODUCT } from '../productConfig';

/**
 * 邮箱登入開了沒（ADR-0022，伺服器開關 `EMAIL_LOGIN`）：讀公開的 `GET /api/auth/config`，整個分頁問一次。
 * 讀不到（逾時、404、成人 ADHD 的白名單擋掉）一律當關著 —— 登入畫面就是原本只有手機號的那一頁。
 * 成人 ADHD 不問（不在範圍內，那個程序也沒有這一支）。
 */

let cached: Promise<boolean> | null = null;

export function fetchEmailLoginEnabled(): Promise<boolean> {
  if (PRODUCT.mode === 'adhd') return Promise.resolve(false);
  if (!cached) {
    cached = fetch('/api/auth/config')
      .then(r => (r.ok ? r.json() : null))
      .then(body => body?.emailLogin === true)
      .catch(() => false);
  }
  return cached;
}

export function useEmailLogin(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchEmailLoginEnabled().then(v => {
      if (alive) setEnabled(v);
    });
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}
