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

export function scheduleLogin(ttl: number) {
  if (!Number.isFinite(ttl) || ttl <= 0) return;
  const timer = window.setTimeout(() => redirectToLogin(), ttl);
  window.addEventListener('pagehide', () => window.clearTimeout(timer), { once: true });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload();
  });
}
