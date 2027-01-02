import { showLayer } from './top-layer.js';
import { useLayoutEffect, useRef } from 'react';

export type Placement = 'top' | 'bottom' | 'left' | 'right';
export type FloatingPlacement =
  Placement | `${'top' | 'bottom'}${'Left' | 'Right'}` | `${'left' | 'right'}${'Top' | 'Bottom'}`;
// The top layer keeps menus out of clipped drawers and contained plugin slots.
export function useFloatingPanel(
  open: boolean,
  placement: FloatingPlacement,
  alignStart: boolean | 'match-width' = false,
  autoAdjustOverflow = true,
  arrowPointAtCenter = false,
  anchorElement?: HTMLElement,
) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const trigger = anchorElement ?? anchor.current,
      box = panel.current;
    if (!open || !trigger || !box) return;
    showLayer(box);
    function position() {
      if (!trigger || !box) return;
      const a = trigger.getBoundingClientRect(),
        gap = 6;
      const vertical = placement.startsWith('top') || placement.startsWith('bottom');
      const before = placement.startsWith('top') || placement.startsWith('left');
      const spaceBefore = vertical ? a.top : a.left;
      const spaceAfter = vertical ? innerHeight - a.bottom : innerWidth - a.right;
      // A long tip must scroll on the roomier side without covering its trigger.
      if (vertical && autoAdjustOverflow) {
        box.style.setProperty('--fr-floating-height', Math.max(0, Math.max(spaceBefore, spaceAfter) - gap * 2) + 'px');
      } else {
        box.style.removeProperty('--fr-floating-height');
      }
      if (alignStart === 'match-width') box.style.width = a.width + 'px';
      const b = box.getBoundingClientRect();
      const size = vertical ? b.height : b.width;
      const flip =
        autoAdjustOverflow &&
        (before ? spaceBefore : spaceAfter) < size + gap &&
        (before ? spaceAfter > spaceBefore : spaceBefore > spaceAfter);
      const leading = before !== flip;
      const side = vertical ? (leading ? 'top' : 'bottom') : leading ? 'left' : 'right';
      box.dataset['side'] = side;

      const start = vertical ? a.left : a.top;
      const length = vertical ? a.width : a.height;
      const cross = vertical ? b.width : b.height;
      const center = start + length / 2;
      const atStart = placement.endsWith('Left') || placement.endsWith('Top');
      const atEnd = placement.endsWith('Right') || placement.endsWith('Bottom');
      const inset = Math.min(12, length / 2);
      const target = arrowPointAtCenter ? center : atStart ? start + inset : atEnd ? start + length - inset : center;
      const edge = Math.min(12, cross / 2);
      let offset = target - (atStart ? edge : atEnd ? cross - edge : cross / 2);
      if (alignStart) offset = start + cross + gap > innerWidth ? start + length - cross : start;
      const main = leading ? spaceBefore - size - gap : (vertical ? a.bottom : a.right) + gap;
      const fit = (pos: number, max: number) => (autoAdjustOverflow ? Math.max(gap, Math.min(pos, max - gap)) : pos);
      const x = fit(vertical ? offset : main, innerWidth - b.width);
      const y = fit(vertical ? main : offset, innerHeight - b.height);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.setProperty('--fr-arrow-offset', Math.max(6, Math.min(target - (vertical ? x : y), cross - 6)) + 'px');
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
  }, [open, placement, alignStart, autoAdjustOverflow, arrowPointAtCenter, anchorElement]);
  return { anchor, panel };
}
