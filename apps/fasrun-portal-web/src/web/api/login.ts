// All requests in one document share a single login redirect. Never replay mutations.
let redirecting = false;
export class LoginRedirect extends Error {}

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
    if (last && Date.now() - last < 15000) throw Error('未能恢复登录，请稍后重试。');
    redirectToLogin();
  }
  throw new LoginRedirect();
}

let expiryWarning = false;
export const sessionWarning = () => expiryWarning;
let timer: number | undefined;
function warn() {
  expiryWarning = true;
  window.dispatchEvent(new Event('fasrun:session-expiring'));
}
export function scheduleLogin(ttl: number, renewed = false) {
  if (!Number.isFinite(ttl) || ttl <= 0) return;
  const deadline = Date.now() + ttl;
  window.clearTimeout(timer);
  timer = window.setTimeout(
    () => {
      void fetch('/auth/refresh', {
        method: 'POST',
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.max(1, Math.min(10000, deadline - Date.now() - 60000))),
      })
        .then((response) => {
          const remaining = Number(response.headers.get('x-fasrun-session-ttl-ms'));
          if (!response.ok || !Number.isFinite(remaining) || remaining <= 60000) throw Error();
          scheduleLogin(remaining, true);
        })
        .catch(() => {
          timer = window.setTimeout(warn, Math.max(0, deadline - Date.now() - 60000));
        });
    },
    Math.max(0, Math.min(ttl - 60000, ttl > 120000 ? ttl - 120000 : renewed ? ttl / 5 : 0)),
  );
  window.addEventListener('pagehide', clearTimer, { once: true });
  window.addEventListener('pageshow', restore);
}
function clearTimer() {
  window.clearTimeout(timer);
}
function restore(event: PageTransitionEvent) {
  if (event.persisted) window.location.reload();
}
