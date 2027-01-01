import { useLayoutEffect, useRef } from 'react';

export type Placement = 'top' | 'bottom' | 'left' | 'right';
// The top layer keeps menus out of clipped drawers and contained plugin slots.
export function useFloatingPanel(open: boolean, placement: Placement, alignStart = false) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const trigger = anchor.current,
      box = panel.current;
    if (!open || !trigger || !box) return;
    if (box.showPopover && !box.matches(':popover-open')) box.showPopover();
    function position() {
      if (!trigger || !box) return;
      const a = trigger.getBoundingClientRect(),
        b = box.getBoundingClientRect(),
        gap = 6;
      let x = a.left + (a.width - b.width) / 2,
        y = a.top + (a.height - b.height) / 2;
      if (placement === 'top' || placement === 'bottom') {
        if (alignStart) x = a.left + b.width + gap > window.innerWidth ? a.right - b.width : a.left;
        const above =
          placement === 'top'
            ? a.top >= b.height + gap
            : window.innerHeight - a.bottom < b.height + gap && a.top > b.height + gap;
        box.dataset['side'] = above ? 'top' : 'bottom';
        y = above ? a.top - b.height - gap : a.bottom + gap;
      } else {
        const left = placement === 'left' ? a.left >= b.width + gap : window.innerWidth - a.right < b.width + gap;
        box.dataset['side'] = left ? 'left' : 'right';
        x = left ? a.left - b.width - gap : a.right + gap;
      }
      box.style.left = Math.max(gap, Math.min(x, innerWidth - b.width - gap)) + 'px';
      box.style.top = Math.max(gap, Math.min(y, innerHeight - b.height - gap)) + 'px';
    }
    position();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    resize?.observe(box);
    resize?.observe(trigger);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      resize?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, placement, alignStart]);
  return { anchor, panel };
}
