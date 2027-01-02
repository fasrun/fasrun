// Executed before the portal entry in a fresh document on each navigation.
const { window, document, location, getComputedStyle, axe, scenario } = globalThis;
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};
const logError = console.error;
console.error = (...args) => {
  errors.push(args.join(' '));
  logError(...args);
};
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
localStorage.clear();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function measure() {
  const { id, theme, ready } = scenario;
  const { innerWidth, innerHeight } = window;
  const page = () => document.querySelector('[data-testid="' + id + '"]');
  for (let i = 0; i < 120; i++) {
    if (page() && (!ready || page().textContent.includes(ready))) break;
    await wait(50);
  }
  await document.fonts.ready;
  for (const animation of document.getAnimations()) {
    if (Number.isFinite(animation.effect?.getComputedTiming().endTime) && animation.playbackRate) animation.finish();
  }
  await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
  if (!page() || (ready && !page().textContent.includes(ready)))
    throw Error(id + ' missing ' + location.pathname + ' ' + document.body.innerText.slice(-120));
  const root = document.querySelector('[data-fasrun-theme-root]');
  check(root.dataset.theme === theme && getComputedStyle(root).colorScheme === theme, 'theme ' + root.dataset.theme);
  const html = document.documentElement;
  check(html.dataset.theme === theme && getComputedStyle(html).colorScheme === theme, 'document theme');
  const dark = theme === 'dark';
  const shell = document.querySelector('[data-testid="fasrun-portal-shell"]');
  check(
    shell.dataset.theme === theme && shell.clientWidth === innerWidth && shell.clientHeight === innerHeight,
    'shell geometry',
  );
  const content = shell.querySelector('main');
  check(
    content.clientWidth > 0 && content.clientHeight > 0 && content.getBoundingClientRect().right <= innerWidth + 1,
    'content overflow',
  );
  check(root.getBoundingClientRect().width > 0 && page().getBoundingClientRect().height > 0, 'empty page');
  const style = getComputedStyle(root);
  check(style.getPropertyValue('--fasrun-bg-canvas').trim().toLowerCase() === (dark ? '#101218' : '#f7f8fa'), 'canvas');
  if (id === 'ui-specimen-page')
    check(
      getComputedStyle(page()).backgroundColor === (dark ? 'rgb(16, 18, 24)' : 'rgb(247, 248, 250)'),
      'canvas surface ' + getComputedStyle(page()).backgroundColor,
    );
  check(style.getPropertyValue('--fasrun-control-height').trim() === '30px', 'density');
  // Only the pre-render boot screen has static inline CSS.
  const tags = Array.from(document.querySelectorAll('style'), (el) => el.textContent);
  check(
    tags.length === 1 && tags[0].includes('.boot') && !document.querySelector('style[data-fasrun-ui-styles]'),
    'duplicate CSS',
  );
  const expected = ['reset', 'tokens', 'ui', 'patterns', 'shell', 'page', 'overlays'].map((name) => 'fasrun.' + name);
  const layers = new Set();
  function inspect(rules, parent = '') {
    for (const rule of rules) {
      const kind = rule.constructor.name;
      check(kind !== 'CSSScopeRule' && !rule.cssText.startsWith('@scope'), 'unsupported @scope');
      if (kind === 'CSSStyleRule' && !parent) errors.push('unlayered ' + rule.selectorText);
      if (
        kind === 'CSSLayerBlockRule' ||
        kind === 'CSSLayerStatementRule' ||
        (kind === 'CSSImportRule' && rule.layerName !== null)
      ) {
        const names = rule.nameList ?? [rule.name ?? rule.layerName];
        for (const name of names) {
          const full = parent ? parent + '.' + name : name;
          check(expected.includes(full), 'unregistered layer ' + full);
          layers.add(full);
          if (rule.cssRules) inspect(rule.cssRules, full);
          if (rule.styleSheet) inspect(rule.styleSheet.cssRules, full);
        }
      } else if (rule.cssRules) inspect(rule.cssRules, parent);
      else if (rule.styleSheet) inspect(rule.styleSheet.cssRules, parent);
    }
  }
  for (const sheet of document.styleSheets) inspect(sheet.cssRules);
  check([...layers].join() === expected.join(), 'layers ' + [...layers].join());
  const visible = (el) => el.getBoundingClientRect().height > 0;
  const buttons = Array.from(
    root.querySelectorAll(
      'button[data-fasrun-button-variant=primary][data-button-size=md]:not([data-embedded],:disabled)',
    ),
  ).filter(visible);
  for (const el of buttons) {
    const cs = getComputedStyle(el);
    check(
      cs.backgroundColor === (dark ? 'rgb(91, 137, 255)' : 'rgb(36, 91, 255)'),
      'primary ' + el.textContent + ' ' + cs.backgroundColor,
    );
    check(el.offsetHeight === 30, 'height ' + el.textContent + ' ' + el.offsetHeight);
  }
  if (id === 'agent-page') {
    const buttons = [...page().querySelectorAll('button')];
    for (const label of ['暂停', '接管', '批准并继续', '补充上下文并重跑'])
      check(
        buttons.some((b) => b.textContent.trim() === label && !b.disabled),
        'missing work action ' + label,
      );
    const tab = page().querySelector('[role=complementary] [role=tab][aria-selected=true]');
    check(tab && getComputedStyle(tab).backgroundColor !== 'rgba(0, 0, 0, 0)', 'missing context tab highlight');
    const receipt = page().querySelector('[data-receipt=delivered]');
    check(receipt && getComputedStyle(receipt).paddingLeft !== '0px', 'missing receipt style');
    buttons.find((b) => b.textContent.includes('执行记录'))?.click();
    await wait(200);
    const terminal = page().querySelector('[aria-label="脱敏执行日志"]');
    check(terminal && getComputedStyle(terminal).display === 'flex', 'missing terminal layout');
    check(page().textContent.includes('验证变更'), 'missing run progress');
  }
  if (id === 'page-admin-integrations') {
    const original = page().querySelector('button.fr-btn:not([data-embedded])');
    check(!!original, 'missing connector button');
    if (original) {
      const disabled = original.cloneNode(false);
      disabled.disabled = true;
      page().appendChild(disabled);
      const cs = getComputedStyle(disabled);
      check(cs.opacity === '1' && cs.cursor === 'not-allowed', 'disabled connector button');
      disabled.remove();
    }
  }
  if (id === 'ui-specimen-page') {
    check(buttons.length > 0, 'no primary');
    check(getComputedStyle(buttons[0]).borderRadius === '3px', 'control radius');
  }
  if (dark) {
    for (const el of root.querySelectorAll(
      'main,section,aside,article,header,footer,form,div,table,td,th,input,select,textarea',
    )) {
      if (visible(el) && getComputedStyle(el).backgroundColor === 'rgb(255, 255, 255)') {
        errors.push('white ' + el.outerHTML.slice(0, 100));
        break;
      }
    }
  }
  const report = await axe.run(document);
  check(
    report.passes.some((rule) => rule.id === 'color-contrast' && rule.nodes.length > 0),
    'no contrast checks',
  );
  for (const v of report.violations)
    if (['serious', 'critical'].includes(v.impact)) {
      errors.push(
        v.id +
          ' ' +
          v.nodes.length +
          ' ' +
          v.nodes
            .slice(0, 11)
            .map((n) => n.target.join(' ') + ' ' + (n.failureSummary.match(/#[a-f0-9]{6}/gi) || []).join('/'))
            .join(' | '),
      );
    }
  if (id === 'ui-specimen-page') {
    const messages = page().querySelector('[data-testid="specimen-messages"]');
    const click = async (label, container = messages) => {
      const button = [...container.querySelectorAll('button,[role="menuitem"]')].find(
        (el) => el.textContent.trim() === label,
      );
      if (!button) throw Error('missing trigger ' + label);
      button.click();
      await wait(60);
    };
    const time = page().querySelector('[data-testid="specimen-time"] .fr-time input');
    time.scrollIntoView({ block: 'center' });
    time.closest('.fr-time').style.overflow = 'hidden';
    time.focus();
    await wait(60);
    const panel = document.querySelector('.fr-time-panel:popover-open');
    check(panel && Math.abs(panel.offsetWidth - time.closest('.fr-time').offsetWidth) <= 1, 'time panel anchor width');
    time.blur();
    await click('表单', page());
    const form = document.querySelector('.fr-backdrop:popover-open .fr-dialog');
    form.querySelector('.fr-form-help').style.overflow = 'hidden';
    form.querySelector('.fr-form-help button').focus();
    await wait(60);
    const tip = form.querySelector('[role="tooltip"]:popover-open');
    check(tip && tip.offsetWidth > 0 && tip.getBoundingClientRect().top >= 0, 'form label popover');
    form.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(60);
    await click('全局提示');
    await click('成功', document.querySelector('[role="menu"]:popover-open'));
    await click('气泡卡片');
    check(document.querySelector('.fr-popover:popover-open'), 'floating popover');
    await click('版本详情');
    check(document.querySelector('.fr-backdrop:popover-open [role="dialog"]'), 'modal top layer');
    const stacks = document.querySelectorAll('[data-testid="toast-stack"]');
    check(
      stacks.length === 1 && stacks[0].matches(':popover-open') && stacks[0].textContent.includes('已保存设置'),
      'single toast top layer',
    );
    const toast = stacks[0].firstElementChild;
    const rect = toast.getBoundingClientRect();
    check(
      toast.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
      'toast occluded by dialog',
    );
  }
}
window.addEventListener('load', async () => {
  try {
    await measure();
  } catch (error) {
    errors.push(String(error));
  }
  const next = await (await fetch('/report', { method: 'POST', body: JSON.stringify(errors) })).text();
  if (next) location.replace(next);
});
