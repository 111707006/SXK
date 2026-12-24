/**
 * 打開「线上体适能训练」。首頁、報告頁、付完款回來都叫這一支；畫面自己掛在 `<body>` 底下，叫的那一頁不必另外放東西。
 */
import { PRODUCT } from '../productConfig';
import { FITNESS_COPY } from './copy';

const RESUME_KEY = 'sxk_fitness_resume';
const RESUME_MS = 10 * 60_000;

let askLogin: (() => void) | null = null;
let close: (() => void) | null = null;
let opening = false;

/** 沒登入的家長按「开通」時要做的事，由 `App` 掛載時登記（同 `setUnauthorizedHandler`）。 */
export function setFitnessLoginHandler(handler: (() => void) | null): void {
  askLogin = handler;
}

/** 離開這個畫面之前記一下（去登入、去微信授權）：回來時自動接著打開。 */
export function rememberFitness(): void {
  try { sessionStorage.setItem(RESUME_KEY, String(Date.now())); } catch { /* 存不進去：回來再按一次就好 */ }
}

export function forgetFitness(): void {
  try { sessionStorage.removeItem(RESUME_KEY); } catch { /* 沒存就沒得清 */ }
}

/** 登入好了（或帶著登入回到這一頁）：剛才是從體適能離開的，就接著打開方案。 */
export function resumeFitness(): void {
  let at = NaN;
  try { at = Number(sessionStorage.getItem(RESUME_KEY) ?? NaN); } catch { return; }
  if (!Number.isFinite(at)) return;
  forgetFitness();
  if (Date.now() - at < RESUME_MS) void openFitness({ stay: true });
}

/** `stay`：已經開通也先停在這個畫面（剛付完款、剛登入回來），不直接跳去合作方的網頁。 */
export async function openFitness({ stay = false }: { stay?: boolean } = {}): Promise<void> {
  if (PRODUCT.mode !== 'full' || opening) return;
  opening = true;
  try {
    const [{ createElement }, { createRoot }, { default: FitnessPlans }] = await Promise.all([
      import('react'),
      import('react-dom/client'),
      import('./FitnessPlans'),
    ]);
    close?.();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const shut = () => {
      if (close !== shut) return;
      close = null;
      window.removeEventListener('pagehide', shut);
      root.unmount();
      host.remove();
    };
    close = shut;
    // 去了別的頁（合作方、付款頁）再按返回：瀏覽器會原樣還原這一頁，不要留一個「正在打开」蓋在上面
    window.addEventListener('pagehide', shut);
    root.render(createElement(FitnessPlans, {
      stay,
      onClose: shut,
      onLogin: () => { rememberFitness(); shut(); askLogin?.(); },
    }));
  } catch {
    alert(FITNESS_COPY.loadFailed);
  } finally {
    opening = false;
  }
}
