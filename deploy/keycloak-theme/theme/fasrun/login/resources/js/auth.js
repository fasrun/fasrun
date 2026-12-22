/* global window, document, matchMedia */
// Progressive enhancement only. Keycloak owns all authentication and redirects.
(() => {
  const root = document.querySelector('.split-shell');
  if (!root) return;
  const theme = document.documentElement;
  if (!theme.dataset.theme) {
    const preference = matchMedia('(prefers-color-scheme:dark)');
    const syncTheme = () => {
      theme.dataset.theme = preference.matches ? 'dark' : 'light';
    };
    syncTheme();
    preference.addEventListener('change', syncTheme);
  }
  root.querySelectorAll('.input-suffix-btn[aria-controls]').forEach((toggle) => {
    const pass = document.getElementById(toggle.getAttribute('aria-controls'));
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      const show = pass.type === 'password';
      pass.type = show ? 'text' : 'password';
      toggle.setAttribute('aria-label', show ? toggle.dataset.hide : toggle.dataset.show);
      toggle.setAttribute('aria-pressed', String(show));
    });
  });

  const local = root.querySelector('details');
  if (local) {
    const pass = root.querySelector('#password');
    const toggle = root.querySelector('#reveal');
    const back = root.querySelector('#back');
    const step = root.querySelector('#step');
    const initial = step.textContent;
    function sync() {
      step.textContent = local.open ? step.dataset.local : initial;
      if (!local.open) {
        pass.type = 'password';
        pass.value = '';
        toggle.setAttribute('aria-label', toggle.dataset.show);
        toggle.setAttribute('aria-pressed', 'false');
      }
    }
    back.hidden = false;
    back.addEventListener('click', () => {
      local.open = false;
    });
    local.addEventListener('toggle', () => {
      sync();
      root.querySelector(local.open ? '#username' : 'summary').focus();
    });
    sync();
    root.classList.add('enhanced');
  }

  const input = root.querySelector('#otp');
  if (input) {
    const grid = root.querySelector('.otp-grid');
    const cells = [...grid.children];
    const render = () => {
      const segmented = input.value.length <= cells.length;
      grid.hidden = !segmented;
      input.parentElement.classList.toggle('segmented', segmented);
      cells.forEach((cell, i) => {
        cell.textContent = input.value[i] || '';
        cell.classList.toggle('is-filled', Boolean(input.value[i]));
        cell.classList.toggle('current', i === Math.min(input.selectionStart, cells.length - 1));
        cell.classList.toggle('selected', i >= input.selectionStart && i < input.selectionEnd);
      });
    };
    input.addEventListener('input', render);
    document.addEventListener('selectionchange', render);
    input.addEventListener('click', (e) => {
      if (grid.hidden || input.selectionStart !== input.selectionEnd || !e.detail) return;
      const i = Math.min(cells.length - 1, Math.floor((e.offsetX / input.clientWidth) * cells.length));
      input.setSelectionRange(i, i);
    });
    render();
  }

  const copy = root.querySelector('#copy');
  if (copy && navigator.clipboard) {
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      const code = root.querySelector('.device-code-value');
      try {
        await navigator.clipboard.writeText(code.textContent);
        copy.textContent = copy.dataset.done;
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        copy.textContent = copy.dataset.manual;
      }
    });
  }
  function busy(event, button) {
    if (!button) return;
    if (root.querySelector('[aria-busy=true]')) {
      event.preventDefault();
      return;
    }
    // Keep named accept/cancel buttons successful during native form submission.
    button.setAttribute('aria-busy', 'true');
    button.setAttribute('aria-disabled', 'true');
  }
  root.addEventListener('submit', (e) => busy(e, e.submitter || e.target.querySelector('[type=submit]')));
  root.querySelectorAll('.providers a').forEach((link) =>
    link.addEventListener('click', (e) => {
      if (!e.metaKey && !e.ctrlKey && !e.shiftKey) busy(e, link);
    }),
  );
  window.addEventListener('pageshow', () => {
    root.querySelectorAll('[aria-busy]').forEach((el) => {
      el.removeAttribute('aria-busy');
      el.removeAttribute('aria-disabled');
    });
  });
  const panel = root.querySelector('.studio-panel');
  const rig = root.querySelector('.hardware-rig');
  const motion = matchMedia('(prefers-reduced-motion:no-preference) and (hover:hover)');
  panel.addEventListener('pointermove', (e) => {
    if (!motion.matches) return;
    const r = panel.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    rig.style.transform = 'rotateY(' + x * 5.5 + 'deg) rotateX(' + -y * 4.2 + 'deg)';
  });
  panel.addEventListener('pointerleave', () => {
    rig.style.transform = '';
  });
})();
