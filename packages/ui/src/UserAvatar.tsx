import { useState } from 'react';
import { User } from './icons.js';

const sizes = { option: 16, compact: 20, sidebar: 24, account: 30, member: 32, profile: 40, detail: 100 } as const;
const palette = ['#0066ff', '#009ead', '#f23620', '#8552f3', '#fa6000', '#0066ff', '#f79500'];
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export interface UserAvatarProps {
  readonly name: string;
  readonly memberId?: string | undefined;
  readonly src?: string | undefined;
  readonly size?: keyof typeof sizes;
  /** Use when a neighboring name or the enclosing button already identifies the member. */
  readonly decorative?: boolean;
}

function initials(name: string, single: boolean) {
  const compact = name.replace(/\s+/gu, '').normalize();
  const letters = segmenter ? Array.from(segmenter.segment(compact), (part) => part.segment) : Array.from(compact);
  return (single ? letters.slice(0, 1) : /^\p{Script=Han}+$/u.test(compact) ? letters.slice(-2) : letters.slice(0, 2))
    .join('')
    .replace(/[a-z]/g, (c) => c.toUpperCase());
}

function memberColor(key: string) {
  let hash = 0;
  for (const char of key) hash = Math.imul(31, hash) + char.codePointAt(0)!;
  return palette[(hash >>> 0) % palette.length];
}

export function UserAvatar({ name, memberId, src, size = 'member', decorative = false }: UserAvatarProps) {
  const [failed, setFailed] = useState<string>();
  const label = name.trim().replace(/^(?:—|未设置姓名)$/, '');
  const diameter = sizes[size];
  const text = initials(label, size === 'option');
  const showPhoto = src && failed !== src;
  // Allow 4px of breathing room on each side of a pair of full-width glyphs.
  const fontSize = /^[A-Z0-9]{1,2}$/u.test(text) || Array.from(text).length === 1 ? diameter / 2 : (diameter - 8) / 2;
  return (
    <span
      data-user-avatar={size}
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
        boxShadow: '0 0 1px rgb(45 45 46 / 50%)',
        color: '#fff',
        backgroundColor: showPhoto ? 'transparent' : memberColor(memberId || label),
        fontSize,
        fontWeight: 400,
        lineHeight: 1,
        letterSpacing: 0,
        whiteSpace: 'nowrap',
      }}
    >
      {showPhoto ? (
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
