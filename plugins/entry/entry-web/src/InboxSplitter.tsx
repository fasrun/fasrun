import { useLayoutEffect, useRef, useState } from 'react';

// The first pane, separator and second pane are siblings. Only the separator
// subscribes to layout changes, so resizing does not render all the todo cards.
export function InboxSplitter({ orientation }: { orientation: 'horizontal' | 'vertical' }) {
  const vertical = orientation === 'vertical';
  const property = vertical ? '--ib-width' : '--ib-height';
  const target = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; origin: number; size: number; extent: number } | null>(null);
  const [value, setValue] = useState(0);
  const [bounds, setBounds] = useState({ min: 0, max: 100 });
  const min = vertical ? 20 : 8;
  const max = vertical ? 55 : 80;

  function measure(handle: HTMLDivElement) {
    const axis = vertical ? 'width' : 'height';
    const parent = handle.parentElement!;
    const extent = vertical ? parent.clientWidth : parent.clientHeight;
    const size = handle.previousElementSibling!.getBoundingClientRect()[axis];
    return { extent, size };
  }

  useLayoutEffect(() => {
    const handle = target.current!;
    function update() {
      const { extent, size } = measure(handle);
      if (extent <= 0) return;
      setValue(Math.round((100 * size) / extent));
      const lower = vertical ? Math.max(min, Math.round(28000 / extent)) : min;
      const upper = vertical ? Math.min(max, 100 - Math.round(32000 / extent)) : max;
      setBounds((prev) => (prev.min === lower && prev.max === upper ? prev : { min: lower, max: upper }));
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(handle.parentElement!);
    observer.observe(handle.previousElementSibling!);
    return () => observer.disconnect();
  }, [vertical]);

  function resize(size?: number, extent = 0) {
    const style = target.current!.parentElement!.style;
    if (size === undefined) style.removeProperty(property);
    else if (extent > 0) style.setProperty(property, Math.min(max, Math.max(min, (100 * size) / extent)) + '%');
  }

  return (
    <div
      ref={target}
      className="ib-splitter"
      role="separator"
      tabIndex={0}
      aria-label={vertical ? '调整收件箱列表宽度' : '调整待办列表高度'}
      aria-orientation={orientation}
      aria-valuemin={bounds.min}
      aria-valuemax={bounds.max}
      aria-valuenow={value}
      title="拖动或用方向键调整，双击还原"
      onDoubleClick={() => resize()}
      onKeyDown={(event) => {
        const { size, extent } = measure(event.currentTarget);
        const key = event.key;
        if (key === (vertical ? 'ArrowLeft' : 'ArrowUp')) resize(size - 16, extent);
        else if (key === (vertical ? 'ArrowRight' : 'ArrowDown')) resize(size + 16, extent);
        else if (key === 'Home') resize(0, extent);
        else if (key === 'End') resize(extent, extent);
        else if (key === 'Enter') resize();
        else return;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, origin: vertical ? event.clientX : event.clientY, ...measure(handle) };
        handle.dataset.dragging = 'true';
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId) return;
        resize(start.size + (vertical ? event.clientX : event.clientY) - start.origin, start.extent);
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.id !== event.pointerId) return;
        drag.current = null;
        delete event.currentTarget.dataset.dragging;
      }}
    />
  );
}
