// All requests in one document share a single login redirect. Never replay mutations.
let redirecting = false;
export class LoginRedirect extends Error {}
export class ScopeChanged extends Error {}

export function redirectToLogin(returnTo = window.location.pathname + window.location.search) {
  if (redirecting) return;
  redirecting = true;
  window.location.replace('/auth/login?returnTo=' + encodeURIComponent(returnTo));
}

// Avoid bouncing between a valid SSO session and a repeatedly unauthorized upstream.
export function unauthorized(): never {
  if (expiryWarning) throw new LoginRedirect();
  if (!redirecting) {
    let last = 0;
    try {
      last = Number(sessionStorage.getItem('fasrun.lastUnauthorized'));
      if (!last || Date.now() - last >= 15000) sessionStorage.setItem('fasrun.lastUnauthorized', String(Date.now()));
    } catch {
      // Browser storage is optional.
    }
    if (last && Date.now() - last < 15000) throw Object.assign(Error('未能恢复登录，请稍后重试。'), { status: 401 });
    redirectToLogin();
  }
  throw new LoginRedirect();
}

let expiryWarning = false;
let dismissed = false;
export const sessionWarning = () => expiryWarning && !dismissed;
export function dismissSessionWarning() {
  // Keep blocking automatic redirects while the user copies unsaved work.
  dismissed = true;
}
let timer: number | undefined;
function warn() {
  if (expiryWarning) return;
  expiryWarning = true;
  window.dispatchEvent(new Event('fasrun:session-expiring'));
}
export function scheduleLogin(ttl: number, renewed = false) {
  if (!Number.isFinite(ttl) || ttl <= 0) return;
  const deadline = Date.now() + ttl;
  window.clearTimeout(timer);
  expiryWarning = false;
  dismissed = false;
  async function refresh(recheck = false) {
    try {
      const response = await fetch('/auth/refresh', {
        method: 'POST',
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.min(10000, Math.max(5000, deadline - Date.now()))),
      });
      const remaining = Number(response.headers.get('x-fasrun-session-ttl-ms'));
      if (response.ok && Number.isFinite(remaining) && remaining > 0) {
        if (response.headers.get('x-fasrun-session-renewable') === 'false') {
          timer = window.setTimeout(warn, Math.max(0, remaining - 60000));
          return;
        }
        if (remaining > 60000 || response.headers.get('x-fasrun-session-renewable') === 'true') {
          scheduleLogin(remaining, true);
          return;
        }
      }
    } catch {
      // A transient network failure need not interrupt a still-valid session.
    }
    const delay = deadline - Date.now() - 60000;
    if (!recheck && delay > 0) timer = window.setTimeout(() => void refresh(true), delay);
    else warn();
  }
  const delay = ttl > 120000 ? ttl - 120000 : renewed ? ttl / 2 : 0;
  timer = window.setTimeout(() => void refresh(), delay);
  window.addEventListener('pagehide', clearTimer, { once: true });
  window.addEventListener('pageshow', restore);
}
function clearTimer() {
  window.clearTimeout(timer);
}
function restore(event: PageTransitionEvent) {
  if (event.persisted) window.location.reload();
}
