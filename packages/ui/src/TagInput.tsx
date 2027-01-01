import { useRef, useImperativeHandle, useLayoutEffect, type Ref, type CSSProperties } from 'react';
export type InputBlock = { type: 'text' | 'tag'; value: string };
export interface InputTagInstance {
  focus(): void;
  blur(): void;
  addTag(value: string): void;
  getTagText(value: string): string;
  contentToBlock(value: string): InputBlock[];
}
export interface InputTagProps {
  ref?: Ref<InputTagInstance>;
  value?: string;
  defaultValue?: string;
  tagMark?: string;
  options?: readonly { label: string; value: string }[];
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  blockInValue?: boolean;
  onChange?: (text: string, blocks?: InputBlock[]) => void;
  'aria-label'?: string;
  className?: string;
  style?: CSSProperties;
  id?: string;
}
export function TagInput({
  ref,
  value,
  defaultValue = '',
  options = [],
  tagMark = 'tag',
  blockInValue,
  disabled,
  readOnly,
  placeholder,
  onChange,
  className,
  style,
  id,
  'aria-label': label,
}: InputTagProps) {
  const field = useRef<HTMLDivElement>(null);
  const content = useRef(defaultValue);
  const caret = useRef<Range | null>(null);
  const start = '#' + tagMark + '{#',
    end = '#}' + tagMark + '#';
  function getTagText(v: string) {
    return start + v + end;
  }
  function contentToBlock(text: string) {
    const blocks: InputBlock[] = [];
    let pos = 0;
    while (pos < text.length) {
      const i = text.indexOf(start, pos),
        j = i < 0 ? -1 : text.indexOf(end, i + start.length);
      if (j < 0) {
        blocks.push({ type: 'text', value: text.slice(pos) });
        break;
      }
      if (i > pos) blocks.push({ type: 'text', value: text.slice(pos, i) });
      blocks.push({ type: 'tag', value: text.slice(i + start.length, j) });
      pos = j + end.length;
    }
    return blocks;
  }
  function chip(key: string) {
    const span = document.createElement('span');
    span.contentEditable = 'false';
    span.dataset['tag'] = key;
    const option = options.find((o) => o.value === key);
    span.textContent = option?.label ?? key;
    if (!option) span.dataset['unknown'] = 'true';
    return span;
  }
  function read(el: HTMLElement) {
    return Array.from(el.childNodes, (n) =>
      n instanceof HTMLElement && n.dataset['tag'] !== undefined
        ? getTagText(n.dataset['tag'])
        : n.nodeName === 'BR'
          ? '\n'
          : n.textContent,
    ).join('');
  }
  function sync() {
    const el = field.current;
    if (!el) return;
    const text = value ?? content.current;
    if (read(el) !== text) {
      el.replaceChildren(...contentToBlock(text).map((b) => (b.type === 'text' ? b.value : chip(b.value))));
      caret.current = null;
    } else
      for (const node of el.querySelectorAll<HTMLElement>('[data-tag]')) {
        const next = chip(node.dataset['tag']!);
        if (next.textContent !== node.textContent || next.dataset['unknown'] !== node.dataset['unknown'])
          node.replaceWith(next);
      }
  }
  useLayoutEffect(sync);
  function change() {
    const text = read(field.current!);
    content.current = text;
    onChange?.(text, blockInValue ? contentToBlock(text) : undefined);
  }
  function remember() {
    const selection = document.getSelection();
    if (selection?.rangeCount && field.current?.contains(selection.getRangeAt(0).commonAncestorContainer))
      caret.current = selection.getRangeAt(0).cloneRange();
  }
  function insert(node: Node) {
    const el = field.current;
    if (!el || disabled || readOnly) return;
    remember();
    const range = caret.current;
    el.focus();
    if (range && el.contains(range.commonAncestorContainer)) {
      range.deleteContents();
      range.insertNode(node);
    } else el.append(node);
    const next = document.createRange();
    next.setStartAfter(node);
    next.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(next);
    caret.current = next;
    change();
  }
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    blur: () => field.current?.blur(),
    addTag: (v) => insert(chip(v)),
    getTagText,
    contentToBlock,
  }));
  return (
    <div
      id={id}
      className={['fr-input-tag', className].filter(Boolean).join(' ')}
      style={style}
      role="textbox"
      aria-label={label ?? placeholder}
      aria-multiline="true"
      aria-readonly={readOnly}
      aria-disabled={disabled}
      data-placeholder={placeholder}
      ref={field}
      contentEditable={!disabled && !readOnly}
      onBlur={remember}
      onInput={change}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          insert(document.createTextNode('\n'));
        }
      }}
      onDrop={(e) => e.preventDefault()}
      onPaste={(e) => {
        e.preventDefault();
        insert(document.createTextNode(e.clipboardData.getData('text/plain')));
      }}
    />
  );
}
