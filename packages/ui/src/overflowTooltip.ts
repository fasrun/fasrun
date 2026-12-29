let closeActive: (() => void) | undefined;

// React callback ref. Keep the full accessible text in place and put the visual
// copy outside clipping containers (including drawers and scrolling lists).
export function overflowTooltip(node: HTMLElement | null) {
  if (!node) return;
  const target = node.closest<HTMLElement>('button,a[href]') ?? node;
  const clipped = () => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight;
  const needsTabStop = target === node && !node.matches('button,a[href],[tabindex]');
  const updateTabStop = () => {
    if (clipped()) node.tabIndex = 0;
    else node.removeAttribute('tabindex');
  };
  const observer = needsTabStop && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTabStop) : null;
  observer?.observe(node);

  let timer: number | undefined;
  let tip: HTMLElement | undefined;
  function hide() {
    window.clearTimeout(timer);
    if (closeActive === hide) closeActive = undefined;
    tip?.remove();
    tip = undefined;
    window.removeEventListener('keydown', escape, true);
    window.removeEventListener('scroll', scroll, true);
    window.removeEventListener('resize', hide);
  }
  function scroll(event: Event) {
    if (event.target !== tip) hide();
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (tip) event.stopPropagation();
    hide();
  }
  const show = () => {
    if (!node.isConnected || !clipped() || !node.textContent) return hide();
    closeActive?.();
    closeActive = hide;
    const box = node.getBoundingClientRect();
    tip = document.createElement('div');
    tip.setAttribute('role', 'tooltip');
    tip.textContent = node.textContent;
    tip.popover = 'manual';
    Object.assign(tip.style, {
      position: 'fixed',
      inset: 'auto',
      margin: '0',
      zIndex: '10000',
      boxSizing: 'border-box',
      background: '#1e293b',
      color: '#f8fafc',
      border: 'none',
      borderRadius: 'var(--fasrun-radius, 3px)',
      padding: '8px 12px',
      boxShadow: '0 4px 16px #0f172a30',
      font: '400 13px/1.55 system-ui, sans-serif',
      maxWidth: 'min(480px, calc(100vw - 24px))',
      width: 'max-content',
      overflowWrap: 'anywhere',
      whiteSpace: 'pre-wrap',
      maxHeight: 'calc(100dvh - 24px)',
      overflow: 'auto',
    });
    document.body.append(tip);
    tip.showPopover?.();
    const left = box.left + (box.width - tip.offsetWidth) / 2;
    const top = box.top - tip.offsetHeight - 8;
    tip.style.left = Math.max(12, Math.min(left, innerWidth - tip.offsetWidth - 12)) + 'px';
    tip.style.top =
      Math.max(12, Math.min(top >= 12 ? top : box.bottom + 8, innerHeight - tip.offsetHeight - 12)) + 'px';
    tip.addEventListener('mouseenter', cancelHide);
    tip.addEventListener('mouseleave', hide);
  };
  function cancelHide() {
    window.clearTimeout(timer);
  }
  function leave() {
    cancelHide();
    if (tip) timer = window.setTimeout(hide, 140);
    else hide();
  }
  function enter(event: Event) {
    if (event.type === 'focus' && !target.matches(':focus-visible')) return;
    cancelHide();
    if (tip || !clipped()) return;
    window.addEventListener('keydown', escape, true);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', hide);
    timer = window.setTimeout(show, event.type === 'focus' ? 0 : 350);
  }
  node.addEventListener('mouseenter', enter);
  node.addEventListener('mouseleave', leave);
  target.addEventListener('focus', enter);
  target.addEventListener('blur', hide);
  target.addEventListener('click', hide);
  return () => {
    hide();
    observer?.disconnect();
    node.removeEventListener('mouseenter', enter);
    node.removeEventListener('mouseleave', leave);
    target.removeEventListener('focus', enter);
    target.removeEventListener('blur', hide);
    target.removeEventListener('click', hide);
  };
}
