// The owner may unmount the entire drawer as soon as a close is accepted.
// Animate a non-interactive presentation only. Never delay routing, focus
// restoration, permission checks or discard confirmation for an animation.
export function animateDrawerExit(panel: HTMLElement) {
  const native = panel.matches('dialog.fr-drawer-motion[open]');
  const root = native ? panel : panel.closest<HTMLElement>('.fr-backdrop[data-drawer=true]');
  const parent = root?.parentElement;
  if (!root || !parent || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches || !panel.offsetWidth)
    return;
  const transform = getComputedStyle(panel).transform;
  const opacity = getComputedStyle(root, native ? '::backdrop' : '::before').opacity;
  const layer = document.createElement('div');
  layer.className = 'fr-backdrop';
  layer.dataset.drawer = 'true';
  layer.dataset.exiting = '';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--fr-exit-opacity', opacity);
  const visual = panel.cloneNode(true) as HTMLElement;
  visual.style.setProperty('--fr-exit-from', transform);
  visual.style.width = panel.offsetWidth + 'px';
  if (native) {
    visual.removeAttribute('open');
    visual.style.display = 'flex';
    visual.style.flexDirection = 'column';
  }
  layer.append(visual);
  // Don't register duplicate controls, retain secrets or restart embedded content.
  for (const el of layer.querySelectorAll('script,iframe,object,embed,audio,video,dialog dialog')) el.remove();
  for (const field of layer.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input[type=password],input[type=hidden],input[autocomplete=off],textarea[autocomplete=off],textarea.private-key',
  )) {
    field.value = '';
    field.defaultValue = '';
    field.removeAttribute('value');
  }
  for (const el of layer.querySelectorAll('[id],[name],[form],[autofocus],[data-testid],[aria-modal]')) {
    for (const attr of ['id', 'name', 'form', 'autofocus', 'data-testid', 'aria-modal']) el.removeAttribute(attr);
    if (el.getAttribute('role') === 'dialog') el.removeAttribute('role');
  }
  const offsets = Array.from(
    panel.querySelectorAll('.fr-overlay-content,.fr-form-body,.drawer-body,[data-drawer-scroll]'),
    (node) => node.scrollTop,
  );
  queueMicrotask(() => {
    // Ignore StrictMode replays, page changes and immediate drawer replacements.
    if (
      root.isConnected ||
      !parent.isConnected ||
      parent.querySelector(':scope > .fr-backdrop[data-drawer=true],:scope > dialog.fr-drawer-motion[open]')
    )
      return;
    parent.append(layer);
    layer.querySelectorAll('.fr-overlay-content,.fr-form-body,.drawer-body,[data-drawer-scroll]').forEach((node, n) => {
      node.scrollTop = offsets[n] ?? 0;
    });
    const motion = visual.getAnimations?.().find((a) => 'animationName' in a && a.animationName === 'fr-slide-out');
    const remove = () => layer.remove();
    if (motion) void motion.finished.then(remove, remove);
    else remove();
  });
}
