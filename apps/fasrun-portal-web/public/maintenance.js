/* global document, location, addEventListener */
// Loaded before React and on the standalone recovery document, even during an upgrade.
(() => {
  const boot = document.querySelector('.boot')?.cloneNode(true);
  if (!boot) return;
  let waiting = document.body.hasAttribute('data-maintenance');
  if (!waiting && !document.querySelector('meta[name="fasrun-auth"]')) return;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/portal-sw.js').catch(() => {});
  function show() {
    waiting = true;
    const locale = document.documentElement.lang;
    const message =
      locale === 'en'
        ? 'Maintenance or update in progress. This page will refresh automatically.'
        : locale === 'zh-TW'
          ? '正在維護或更新，服務恢復後將自動重新整理。'
          : '正在维护或更新，服务恢复后将自动刷新。';
    boot.querySelector('span').textContent = message;
    boot.querySelector('progress').removeAttribute('value');
    boot.querySelector('progress').setAttribute('aria-label', message);
    document.body.replaceChildren(boot);
  }
  let timer;
  let checking = false;
  async function check() {
    if (checking || (!waiting && document.hidden)) return;
    checking = true;
    clearTimeout(timer);
    let ready = false;
    try {
      const response = await fetch('/portal-ready' + (location.pathname === '/auth/login' ? '?login=1' : ''), {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(5000),
      });
      ready = response.status === 204;
    } catch {
      /* Portal may itself be restarting. */
    }
    checking = false;
    if (waiting && ready) {
      // Never replay an OAuth code or a mutation.
      if (location.pathname === '/auth/callback' || location.pathname === '/maintenance.html') location.replace('/');
      else location.reload();
      return;
    }
    if (!ready && !waiting) show();
    timer = setTimeout(check, waiting ? 3000 : 30000);
  }
  if (waiting) show();
  timer = setTimeout(check, waiting ? 2000 : 30000);
  addEventListener('online', check);
  addEventListener('fasrun:check-service', check);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void check();
  });
})();
