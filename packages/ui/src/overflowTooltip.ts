import { showLayer } from './top-layer.js';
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
    if (!(event.target instanceof Node && tip?.contains(event.target))) hide();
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
    const content = document.createElement('div');
    content.textContent = node.textContent;
    const arrow = document.createElement('div');
    arrow.setAttribute('aria-hidden', 'true');
    tip.append(content, arrow);
    const background = 'var(--fasrun-bg-tooltip)';
    const theme = node.closest('[data-theme]')?.getAttribute('data-theme');
    if (theme) tip.dataset.theme = theme;
    tip.popover = 'manual';
    Object.assign(tip.style, {
      position: 'fixed',
      inset: 'auto',
      margin: '0',
      zIndex: 'var(--fasrun-z-popconfirm)',
      boxSizing: 'border-box',
      background,
      color: 'var(--fasrun-color-text-inverse)',
      border: 'none',
      borderRadius: 'var(--fasrun-radius, 3px)',
      padding: '0',
      overflow: 'visible',
      boxShadow: 'var(--fasrun-shadow-overflow)',
      font: '400 12px/19px var(--fasrun-font-sans, sans-serif)',
      webkitFontSmoothing: 'antialiased',
      maxWidth: 'min(400px, calc(100vw - 24px))',
      width: 'max-content',
      overflowWrap: 'anywhere',
      whiteSpace: 'pre-wrap',
    });
    Object.assign(content.style, {
      boxSizing: 'border-box',
      padding: '5px 10px',
      maxHeight: 'calc(100dvh - 24px)',
      overflow: 'auto',
    });
    document.body.append(tip);
    showLayer(tip);
    const center = box.left + box.width / 2;
    const left = Math.max(12, Math.min(center - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 12));
    const above = box.top >= tip.offsetHeight + 21 || box.top > innerHeight - box.bottom;
    const top = above ? box.top - tip.offsetHeight - 9 : box.bottom + 9;
    tip.style.left = left + 'px';
    tip.style.top = Math.max(12, Math.min(top, innerHeight - tip.offsetHeight - 12)) + 'px';
    Object.assign(arrow.style, {
      position: 'absolute',
      left: Math.max(9, Math.min(center - left, tip.offsetWidth - 9)) - 6 + 'px',
      [above ? 'top' : 'bottom']: '100%',
      borderInline: '6px solid transparent',
      [above ? 'borderTop' : 'borderBottom']: '6px solid ' + background,
    });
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
