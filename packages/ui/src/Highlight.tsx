import { Children, cloneElement, isValidElement, type CSSProperties, type ReactNode } from 'react';
export interface HighlightProps {
  keyword: string;
  content?: string;
  children?: ReactNode;
  isMatchCase?: boolean;
  highlightClassName?: readonly string[];
  className?: string;
  style?: CSSProperties;
}
export function Highlight({
  keyword,
  content,
  children,
  isMatchCase,
  highlightClassName,
  className,
  style,
}: HighlightProps) {
  const pattern = new RegExp('(' + keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', isMatchCase ? 'g' : 'gi');
  function render(child: ReactNode): ReactNode {
    if (typeof child === 'string')
      return child.split(pattern).map((s, i) =>
        i % 2 ? (
          <mark key={i} className={highlightClassName?.join(' ')}>
            {s}
          </mark>
        ) : (
          s
        ),
      );
    if (isValidElement<{ children?: ReactNode }>(child) && child.props.children != null)
      return cloneElement(child, {}, Children.map(child.props.children, render));
    return child;
  }
  return (
    <span className={['fr-highlight', className].filter(Boolean).join(' ')} style={style}>
      {keyword ? Children.map(content ?? children, render) : (content ?? children)}
    </span>
  );
}
