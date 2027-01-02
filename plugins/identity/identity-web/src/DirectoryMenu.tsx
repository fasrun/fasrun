import { Button, EllipsisVertical } from '@fasrun/ui';
import { useLayoutEffect, useRef, useState } from 'react';

type Action = { label: string; run: () => void };

export function DirectoryMenu({ label, actions, disabled }: { label: string; actions: Action[]; disabled?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const keyboard = useRef(false);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const el = menu.current;
    const anchor = trigger.current;
    const rect = anchor.getBoundingClientRect();
    const below = rect.bottom + 6;
    el.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top =
      Math.max(8, below + el.offsetHeight > window.innerHeight - 8 ? rect.top - el.offsetHeight - 6 : below) + 'px';
    if (keyboard.current) el.querySelector('button')?.focus({ preventScroll: true });
    const dismiss = () => setOpen(false);
    const outside = (e: Event) => {
      if (e.target instanceof Node && !el.contains(e.target) && !anchor.contains(e.target)) dismiss();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);
  if (!actions.length) return null;
  return (
    <>
      <Button
        variant="rimless"
        embedded
        type="button"
        disabled={disabled}
        className="directory-more"
        ref={trigger}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          keyboard.current = e.detail === 0;
          setOpen(!open);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') setOpen(false);
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            keyboard.current = true;
            setOpen(true);
            menu.current?.querySelector('button')?.focus();
          }
        }}
      >
        <EllipsisVertical size={16} />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          ref={menu}
          className="directory-actions"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current) setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
              trigger.current?.focus();
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
              buttons[
                (buttons.indexOf(document.activeElement as HTMLButtonElement) +
                  (e.key === 'ArrowDown' ? 1 : -1) +
                  buttons.length) %
                  buttons.length
              ]?.focus();
            }
          }}
        >
          {actions.map((action) => (
            <Button
              variant="rimless"
              embedded
              role="menuitem"
              type="button"
              key={action.label}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus({ preventScroll: true });
                action.run();
              }}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
