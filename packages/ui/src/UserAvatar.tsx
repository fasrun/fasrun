import {
  Children,
  cloneElement,
  isValidElement,
  useState,
  type ReactNode,
  type CSSProperties,
  type MouseEventHandler,
  type ReactEventHandler,
} from 'react';
import { swatch, type Palette } from './Badge.js';
import { warnDeprecated } from './variants.js';
import { Bot } from 'lucide-react';
import { Tooltip, type TooltipProps } from './Tooltip.js';
import { useFasrunLocale } from './locale.js';
import { User } from './icons.js';

const sizes = {
  option: 16,
  compact: 20,
  sidebar: 24,
  account: 30,
  member: 32,
  profile: 40,
  detail: 100,
  large: 96,
} as const;
export const AVATAR_COLORS = {
  blue: 'var(--fasrun-palette-blue-fill)',
  cyan: 'var(--fasrun-palette-cyan-fill)',
  teal: 'var(--fasrun-palette-teal-fill)',
  green: 'var(--fasrun-palette-green-fill)',
  kelly: 'var(--fasrun-palette-kelly-fill)',
  yellow: 'var(--fasrun-palette-yellow-fill)',
  orange: 'var(--fasrun-palette-orange-fill)',
  red: 'var(--fasrun-palette-red-fill)',
  purple: 'var(--fasrun-palette-purple-fill)',
} as const;
type AvatarColor = keyof typeof AVATAR_COLORS;
const palette = Object.keys(AVATAR_COLORS) as AvatarColor[];
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export interface UserAvatarProps {
  readonly name: string;
  readonly className?: string | undefined;
  readonly color?: AvatarColor;
  readonly placeholder?: boolean;
  readonly memberId?: string | undefined;
  readonly src?: string | undefined;
  readonly size?: keyof typeof sizes;
  /** Use when a neighboring name or the enclosing button already identifies the member. */
  readonly decorative?: boolean;
}

function initials(name: string, shorten: boolean, first = false) {
  const compact = name.replace(/\s+/gu, '').normalize();
  const letters = segmenter ? Array.from(segmenter.segment(compact), (part) => part.segment) : Array.from(compact);
  if (first) return (letters[0] ?? '').toUpperCase();
  const count = shorten ? 1 : 2;
  return (/^\p{Script=Han}+$/u.test(compact) ? letters.slice(-count) : letters.slice(0, count))
    .join('')
    .replace(/[a-z]/g, (c) => c.toUpperCase());
}

function memberColor(key: string): AvatarColor {
  // FNV-1a over Unicode code points, including non-BMP names.
  let hash = 2166136261;
  for (const char of key) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 16777619);
  }
  return palette[(hash >>> 0) % palette.length]!;
}

const avatarSizes = { nano: 16, mini: 20, small: 24, default: 32, large: 96 };
type Hint = false | Partial<TooltipProps>;
type AvatarStyle = {
  size?: keyof typeof avatarSizes | number;
  bordered?: boolean;
  shadow?: boolean;
  shape?: 'circle' | 'square';
  className?: string | undefined;
  style?: CSSProperties;
  tooltipProps?: Hint;
};
export interface AvatarProps extends AvatarStyle {
  decorative?: boolean;
  content?: string;
  description?: string;
  src?: string | undefined;
  crossOrigin?: 'anonymous' | 'use-credentials' | '';
  loading?: boolean;
  icon?: ReactNode;
  color?: Palette | undefined;
  subscript?: Palette;
  shorten?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onError?: ReactEventHandler<HTMLImageElement>;
  onLoad?: ReactEventHandler<HTMLImageElement>;
}
function withHint(child: ReactNode, props: Hint | undefined, content: ReactNode) {
  if (props === false || (!content && !props?.content)) return child;
  return (
    <Tooltip content={content} {...props}>
      {child}
    </Tooltip>
  );
}

function Face({
  decorative,
  content = '',
  description,
  size = 'default',
  shape = 'circle',
  color,
  subscript,
  shadow = true,
  bordered,
  shorten = true,
  icon,
  src,
  crossOrigin,
  loading,
  onLoad,
  onError,
  onClick,
  className,
  style,
  tooltipProps,
  member,
}: AvatarProps & { member?: UserAvatarProps }) {
  const locale = useFasrunLocale();
  const [photo, setPhoto] = useState<{ url: string; ready: boolean }>();
  const label = content.trim();
  const diameter = typeof size === 'number' ? size : avatarSizes[size];
  const showPhoto = src && (photo?.url !== src || photo.ready);
  const pending = !!showPhoto && (loading ?? photo?.url !== src);
  const text = initials(label, shorten && diameter < 24, member?.size === 'option');
  const fontSize =
    diameter >= 96
      ? 40
      : diameter <= 20 && text.length === 1
        ? 12
        : /^[A-Z0-9]{1,2}$/u.test(text) || Array.from(text).length === 1
          ? diameter / 2
          : Math.max(6, (diameter - 8) / 2);
  const placeholder = member?.placeholder;
  const isIcon = !showPhoto && (icon != null || !text);
  const resolvedColor = color ?? (isIcon ? undefined : memberColor(member?.memberId || label));
  const SymbolIcon = icon === 'system' ? Bot : User;
  const tag = label || description || (locale === 'en' ? 'Avatar' : locale === 'zh-TW' ? '頭像' : '头像');
  const interactive = !!onClick;
  const Root = interactive ? 'button' : 'span';
  const hidden = decorative || (member && (member.decorative || !label));
  // Sidebar buttons already include the full accessible name. Paint their
  // decorative initials separately from the button's text label.
  const decorativeInitials = member?.decorative && member.size === 'sidebar' && !isIcon && !showPhoto && !placeholder;
  const face = (
    <Root
      {...(interactive ? { type: 'button' as const, onClick } : { role: hidden ? undefined : 'img' })}
      aria-hidden={hidden || undefined}
      aria-label={hidden ? undefined : tag}
      aria-busy={pending || undefined}
      title={member && !hidden ? label : undefined}
      data-user-avatar={member?.size ?? size}
      data-placeholder={placeholder || undefined}
      data-bordered={bordered || undefined}
      data-shadow={(shadow && !isIcon && !member) || undefined}
      className={['fr-avatar', className].filter(Boolean).join(' ')}
      data-shape={shape}
      data-initials={decorativeInitials ? text : undefined}
      data-member={member ? true : undefined}
      style={
        {
          width: diameter,
          height: diameter,
          '--fr-avatar-font': fontSize + 'px',
          '--fr-avatar-ink': resolvedColor ? swatch(resolvedColor, 'on-fill') : 'var(--fasrun-color-text-secondary)',
          '--fr-avatar-fill':
            placeholder || showPhoto ? 'transparent' : resolvedColor ? swatch(resolvedColor) : 'var(--fr-avatar-muted)',
          ...style,
        } as CSSProperties
      }
    >
      {placeholder ? null : showPhoto ? (
        <img
          key={src}
          crossOrigin={crossOrigin}
          src={src}
          alt=""
          width={diameter}
          height={diameter}
          style={{ objectFit: 'cover', opacity: pending ? 0 : 1 }}
          onLoad={(e) => {
            setPhoto({ url: src, ready: true });
            onLoad?.(e);
          }}
          onError={(e) => {
            setPhoto({ url: src, ready: false });
            onError?.(e);
          }}
        />
      ) : isIcon ? (
        icon == null || icon === 'system' || icon === 'user' ? (
          <SymbolIcon size={diameter * 0.6} aria-hidden="true" />
        ) : (
          icon
        )
      ) : decorativeInitials ? null : (
        text
      )}
      {subscript && (
        <span
          className="fr-avatar-dot"
          aria-hidden="true"
          style={{ '--fr-avatar-dot-fill': swatch(subscript) } as CSSProperties}
        />
      )}
    </Root>
  );
  return member ? face : withHint(face, tooltipProps, [label, description].filter(Boolean).join(' · '));
}
/** @deprecated Use Avatar. */
export function UserAvatar(props: UserAvatarProps) {
  warnDeprecated('UserAvatar', '请使用 Avatar 替代 UserAvatar。');
  return <MemberFace {...props} />;
}

function MemberFace(props: UserAvatarProps) {
  return (
    <Face
      className={props.className}
      member={{ ...props, size: props.size ?? 'member' }}
      size={sizes[props.size ?? 'member']}
      content={props.name.trim().replace(/^(?:—|未设置姓名)$/, '')}
      src={props.src}
      color={props.color}
    />
  );
}

export interface AvatarStackProps extends AvatarStyle {
  maxCount?: number;
  children: ReactNode;
}
function Group({
  children,
  maxCount = 3,
  size = 'default',
  bordered = true,
  shadow = true,
  shape = 'circle',
  className,
  style,
  tooltipProps = {},
}: AvatarStackProps) {
  const locale = useFasrunLocale();
  const faces = Children.toArray(children).filter((child) => isValidElement<AvatarProps>(child));
  const limit = Math.max(0, Math.floor(maxCount));
  const remaining = faces.slice(limit);
  const more = remaining.length;
  const label = locale === 'en' ? more + ' more' : '另有 ' + more + ' 人';
  return (
    <span role="group" className={['fr-avatar-stack', className].filter(Boolean).join(' ')} style={style}>
      {faces.slice(0, limit).map((child) => cloneElement(child, { size, bordered, shadow, shape }))}
      {more > 0 &&
        withHint(
          <span
            role="img"
            aria-label={label}
            className="fr-avatar-rest"
            tabIndex={0}
            data-bordered={bordered || undefined}
            data-shape={shape}
            data-size={size}
            style={{ width: typeof size === 'number' ? size : avatarSizes[size] }}
          >
            {'+' + more}
          </span>,
          tooltipProps === false
            ? false
            : { placement: 'bottom', delay: 0, overlayClassName: 'fr-avatar-menu', ...tooltipProps },
          remaining.map((c, i) => (
            <span className="fr-avatar-member" key={c.key ?? i}>
              <Face
                size="nano"
                content={c.props.content ?? ''}
                src={c.props.src}
                color={c.props.color}
                tooltipProps={false}
              />
              {c.props.content || c.props.description || label}
            </span>
          )),
        )}
    </span>
  );
}
export const Avatar = Object.assign(
  function Avatar(props: AvatarProps) {
    return <Face {...props} />;
  },
  { Group, Member: MemberFace },
);
