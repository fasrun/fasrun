import { createHash } from 'node:crypto';

// Kept static so the CSP hash authorizes only this script, including on the final
// page where the setup server has already closed. No credentials in browser storage.
export const script = String.raw`
const one = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
// Retire all streamed frames together so losing focus cannot replay the splash.
const readyFrame = one('.boot:has(+ .split-shell)');
if (readyFrame) {
  const dismiss = () => {
    document.removeEventListener('focusin', dismiss);
    for (const frame of all('.boot')) frame.remove();
  };
  readyFrame.addEventListener('animationend', dismiss, {once: true});
  document.addEventListener('focusin', dismiss, {once: true});
}
one('#link input[aria-invalid]')?.addEventListener('input', ({target}) => {
  if (!target.value.trim()) return;
  document.getElementById(target.getAttribute('aria-describedby'))?.remove();
  target.removeAttribute('aria-invalid');
  target.removeAttribute('aria-describedby');
});
const langButtons = all('[data-language]');
const text = (zh, en) => (document.documentElement.lang === 'en' ? en : zh);
function language(lang) {
  document.documentElement.lang = lang;
  for (const el of all('[data-en]')) {
    el.dataset.zh ??= el.textContent;
    el.textContent = text(el.dataset.zh, el.dataset.en);
  }
  for (const el of all('[data-placeholder]')) {
    el.dataset.zh ??= el.placeholder;
    el.placeholder = text(el.dataset.zh, el.dataset.placeholder);
  }
  for (const button of langButtons) {
    const selected = button.dataset.language === lang;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  document.title = one('h1').textContent + ' · Fasrun Team';
  all('.eye-icon').forEach(updateLabel);
  const command = one('.terminal-line .copy');
  if (command) {
    command.title = text('复制命令', 'Copy command');
    command.classList.remove('is-copied', 'copy-failed');
  }
}
langButtons.forEach(
  (button) =>
    (button.onclick = () => {
      language(button.dataset.language);
      try {
        sessionStorage.setItem('wizardLocale', document.documentElement.lang);
      } catch {}
    }),
);
function updateLabel(button) {
  const visible = button.getAttribute('aria-pressed') === 'true';
  button.title = visible ? text('隐藏内容', 'Hide value') : text('显示内容', 'Show value');
  button.setAttribute('aria-label', button.title);
}
try {
  language(sessionStorage.getItem('wizardLocale') === 'en' ? 'en' : 'zh-CN');
} catch {
  language('zh-CN');
}
all('.eye-icon').forEach(
  (button) =>
    (button.onclick = () => {
      const input = button.previousElementSibling;
      input.type = input.type === 'password' ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(input.type === 'text'));
      updateLabel(button);
    }),
);
// The mask is a placeholder only. A blank submission reuses the server-side secret.
const masked = one('#secret[data-masked]');
if (masked) {
  const app = one('[name="appId"]');
  const eye = one('#eye');
  const dots = masked.placeholder;
  function refreshSecret() {
    const current = app.value.trim() === app.defaultValue && !masked.value;
    masked.placeholder = current ? dots : text('粘贴应用密钥', 'Paste the secret');
    eye.disabled = current;
    if (current) {
      masked.type = 'password';
      eye.setAttribute('aria-pressed', 'false');
      updateLabel(eye);
    }
    one('#secret-current').hidden = !current;
    one('#secret-new').hidden = current;
  }
  app.addEventListener('input', refreshSecret);
  masked.addEventListener('input', refreshSecret);
  langButtons.forEach((button) => button.addEventListener('click', refreshSecret));
  window.addEventListener('pageshow', () => queueMicrotask(refreshSecret));
  refreshSecret();
}
all('.copy').forEach(
  (button) =>
    (button.onclick = async () => {
      const target = button.dataset.summary ? one('.ready-metrics') : button.closest('.vault-item-val')?.querySelector('input') ?? button.previousElementSibling;
      const label = button.querySelector('[data-en]');
      try {
        await navigator.clipboard.writeText(button.dataset.summary ? target.innerText : target instanceof HTMLInputElement ? target.value : target.textContent);
        button.classList.remove('copy-failed');
        label.textContent = text('已复制', 'Copied');
        button.classList.add('is-copied');
      } catch {
        button.classList.remove('is-copied');
        button.classList.add('copy-failed');
        label.textContent = text('请手动复制', 'Copy manually');
      }
    }),
);
const mappings = all('.mapping-select');
function updateMappings() {
  const taken = new Set(mappings.map((list) => list.value));
  for (const list of mappings) {
    for (const option of list.options) {
      option.disabled = !!option.value && !option.selected && taken.has(option.value);
    }
  }
}
mappings.forEach((list) => list.addEventListener('change', updateMappings));
updateMappings();
const studio = one('.studio-panel'),
  rig = one('.hardware-rig');
if (window.matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
  studio.onmousemove = (e) => {
    const rect = studio.getBoundingClientRect();
    rig.style.transform =
      'rotateY(' +
      ((e.clientX - rect.left) / rect.width - 0.5) * 5.2 +
      'deg) rotateX(' +
      ((e.clientY - rect.top) / rect.height - 0.5) * -4 +
      'deg)';
  };
  studio.onmouseleave = () => (rig.style.transform = '');
}
const guide = one('.setup-guide');
const compact = window.matchMedia('(max-width: 960px)');
const fitGuide = () => {
  guide.open = !compact.matches;
};
fitGuide();
compact.addEventListener('change', fitGuide);
const clock = one('[data-deadline]');
if (clock) {
  const tick = () => {
    const seconds = Math.max(0, Math.ceil((Number(clock.dataset.deadline) - Date.now()) / 1000));
    clock.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    if (seconds > 0) setTimeout(tick, 1000);
    else {
      one('.wizard-footer').textContent = text(
        '向导已过期，请在终端重新启动。',
        'Session expired. Restart setup from the terminal.',
      );
      all('button[type=submit]').forEach((b) => (b.disabled = true));
    }
  };
  tick();
}
document.addEventListener(
  'invalid',
  (e) => {
    const panel = e.target.closest('details');
    if (panel) panel.open = true;
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && e.target.matches('#link input')) {
    e.preventDefault();
    one('[formaction="/sync"]').click();
  }
});
document.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.getAttribute('aria-busy') === 'true') {
    e.preventDefault();
    return;
  }
  form.setAttribute('aria-busy', 'true');
  all('[data-private]').forEach((input) => (input.type = 'password'));
  const button = e.submitter;
  if (button?.dataset.busy) {
    button.dataset.original = button.innerHTML;
    button.textContent = text(button.dataset.busy, button.dataset.busyEn);
  }
});
window.addEventListener('pagehide', () => {
  const password = one('#initial-password');
  if (password) {
    password.value = '';
    password.removeAttribute('value');
    password.closest('.vault-item').remove();
  }
});
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  all('[aria-busy]').forEach((f) => f.removeAttribute('aria-busy'));
  all('[data-original]').forEach((b) => (b.innerHTML = b.dataset.original));
  all('[data-private]').forEach((input) => (input.value = ''));
});
`;
export const scriptHash = createHash('sha256').update(script).digest('base64');
