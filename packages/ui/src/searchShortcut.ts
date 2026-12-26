export function isSearchShortcut(e: KeyboardEvent) {
  if (e.key !== '/' || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return false;
  const target = e.target instanceof Element ? e.target : document.activeElement;
  return (
    !target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]') &&
    !document.querySelector('dialog[open],[role="dialog"],[aria-modal="true"]')
  );
}
