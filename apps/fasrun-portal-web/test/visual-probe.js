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
