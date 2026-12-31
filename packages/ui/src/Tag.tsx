import type { MouseEventHandler, ReactNode } from 'react';
import { ChevronDown, X } from './icons.js';
import { useFasrunLocale } from './locale.js';
import { UserAvatar, type UserAvatarProps } from './UserAvatar.js';

export const TAG_COLORS = [
  'blue',
  'red',
  'yellow',
  'orange',
  'green',
  'teal',
  'cyan',
  'kelly',
  'purple',
  'magenta',
  'gray',
] as const;
export type TagColor = (typeof TAG_COLORS)[number];
export type TagProps = { children: string; className?: string } & (
  | { variant?: 'attribute'; color?: TagColor; appearance?: 'light' | 'dark' }
  | {
      variant: 'system';
      color?: TagColor;
      disabled?: boolean;
      onClick?: MouseEventHandler<HTMLButtonElement>;
      expanded?: boolean;
    }
  | {
      variant: 'selector';
      icon?: ReactNode;
      avatar?: Pick<UserAvatarProps, 'name' | 'src' | 'memberId' | 'color'>;
      onRemove?: (() => void) | undefined;
      disabled?: boolean;
      invalid?: boolean;
    }
);

export function Tag(props: TagProps) {
  const locale = useFasrunLocale();
  const { children, className } = props;
  const base = {
    className: ['fr-tag', className].filter(Boolean).join(' '),
    'data-variant': props.variant ?? 'attribute',
    'data-color': props.variant === 'selector' ? undefined : (props.color ?? 'blue'),
    'data-disabled': (props.variant !== 'attribute' && 'disabled' in props && props.disabled) || undefined,
  };
  const text = (
    <span className="fr-tag-label" title={children}>
      {children}
    </span>
  );
  if (props.variant === 'system') {
    if (!props.onClick) return <span {...base}>{text}</span>;
    return (
      <button {...base} type="button" disabled={props.disabled} aria-expanded={props.expanded} onClick={props.onClick}>
        {text}
        <ChevronDown size={11} strokeWidth={3} aria-hidden="true" />
      </button>
    );
  }
  if (props.variant === 'selector') {
    const remove = { 'zh-CN': '移除', 'zh-TW': '移除', en: 'Remove' }[locale];
    return (
      <span {...base} data-invalid={props.invalid || undefined}>
        {props.avatar ? (
          <UserAvatar {...props.avatar} size="option" decorative />
        ) : (
          props.icon && (
            <span aria-hidden="true" className="fr-tag-icon">
              {props.icon}
            </span>
          )
        )}
        {text}
        {props.onRemove && (
          <button
            type="button"
            className="fr-tag-remove"
            disabled={props.disabled}
            aria-label={remove + ' ' + children}
            onClick={props.onRemove}
          >
            <X size={11} strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </span>
    );
  }
  return (
    <span {...base} data-appearance={props.appearance ?? 'light'}>
      {text}
    </span>
  );
}
