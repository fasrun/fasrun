// Native popovers stack in show order, independent of z-index. Promote feedback last.
export function showLayer(element: HTMLElement) {
  if (!element.showPopover || !element.isConnected || element.matches(':popover-open')) return;
  element.popover = 'manual';
  element.showPopover();
  const stack = element.ownerDocument.querySelector<HTMLElement>('.fr-toasts:popover-open');
  if (stack && stack !== element) {
    stack.hidePopover();
    stack.showPopover();
  }
}
