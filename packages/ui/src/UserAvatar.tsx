import { useState } from 'react';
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
  blue: 'var(--fasrun-palette-blue)',
  cyan: 'var(--fasrun-palette-cyan)',
  teal: 'var(--fasrun-palette-teal)',
  green: 'var(--fasrun-palette-green)',
  kelly: 'var(--fasrun-palette-kelly)',
  yellow: 'var(--fasrun-palette-yellow)',
  orange: 'var(--fasrun-palette-orange)',
  red: 'var(--fasrun-palette-red)',
  purple: 'var(--fasrun-palette-purple)',
} as const;
const palette = Object.values(AVATAR_COLORS);
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export interface UserAvatarProps {
  readonly name: string;
  readonly color?: keyof typeof AVATAR_COLORS;
  readonly placeholder?: boolean;
  readonly memberId?: string | undefined;
  readonly src?: string | undefined;
  readonly size?: keyof typeof sizes;
  /** Use when a neighboring name or the enclosing button already identifies the member. */
  readonly decorative?: boolean;
}

function initials(name: string, size: keyof typeof sizes) {
  const compact = name.replace(/\s+/gu, '').normalize();
  const letters = segmenter ? Array.from(segmenter.segment(compact), (part) => part.segment) : Array.from(compact);
  if (size === 'option') return (letters[0] ?? '').toUpperCase();
  const count = size === 'compact' ? 1 : 2;
  return (/^\p{Script=Han}+$/u.test(compact) ? letters.slice(-count) : letters.slice(0, count))
    .join('')
    .replace(/[a-z]/g, (c) => c.toUpperCase());
}

function memberColor(key: string) {
  let hash = 0;
  for (const char of key) hash = Math.imul(31, hash) + char.codePointAt(0)!;
  return palette[(hash >>> 0) % palette.length];
}

export function UserAvatar({
  name,
  memberId,
  src,
  color,
  placeholder = false,
  size = 'member',
  decorative = false,
}: UserAvatarProps) {
  const [failed, setFailed] = useState<string>();
  const label = name.trim().replace(/^(?:—|未设置姓名)$/, '');
  const diameter = sizes[size];
  const text = initials(label, size);
  const showPhoto = src && failed !== src;
  // Allow 4px of breathing room on each side of a pair of full-width glyphs.
  const fontSize =
    diameter >= 96
      ? 40
      : diameter <= 20
        ? 12
        : /^[A-Z0-9]{1,2}$/u.test(text) || Array.from(text).length === 1
          ? diameter / 2
          : (diameter - 8) / 2;
  return (
    <span
      data-user-avatar={size}
      data-placeholder={placeholder || undefined}
      aria-hidden={decorative || !label || undefined}
      role={decorative || !label ? undefined : 'img'}
      aria-label={decorative ? undefined : label || undefined}
      title={decorative ? undefined : label || undefined}
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        verticalAlign: 'middle',
        flex: 'none',
        width: diameter,
        height: diameter,
        borderRadius: '50%',
        overflow: 'hidden',
        boxShadow: 'var(--fasrun-shadow-xs)',
        color: text ? 'var(--fasrun-color-text-inverse)' : 'var(--fasrun-color-text-secondary)',
        backgroundColor:
          placeholder || showPhoto
            ? 'transparent'
            : !text
              ? 'var(--fr-avatar-muted)'
              : color
                ? AVATAR_COLORS[color]
                : memberColor(memberId || label),
        fontSize,
        fontWeight: 400,
        lineHeight: 1,
        letterSpacing: 0,
        whiteSpace: 'nowrap',
      }}
    >
      {placeholder ? null : showPhoto ? (
        <img
          key={src}
          src={src}
          alt=""
          width={diameter}
          height={diameter}
          style={{ objectFit: 'cover' }}
          onError={() => setFailed(src)}
        />
      ) : (
        text || <User size={diameter * 0.6} aria-hidden="true" />
      )}
    </span>
  );
}
