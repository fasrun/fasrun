import { Tooltip } from './Tooltip.js';
import { Plus } from './icons.js';
import { useFasrunLocale } from './locale.js';
import { Avatar, type UserAvatarProps } from './UserAvatar.js';

export function AvatarIdentity({
  label,
  ...member
}: Omit<UserAvatarProps, 'size' | 'decorative'> & { label?: string }) {
  return (
    <span className="fr-avatar-identity">
      <Avatar.Member {...member} decorative />
      <span>
        <strong>{member.name}</strong>
        {label && <small>{label}</small>}
      </span>
    </span>
  );
}

export interface AvatarGroupProps {
  members: readonly Omit<UserAvatarProps, 'size' | 'decorative'>[];
  maxVisible?: number;
  overflow?: 'count' | 'more';
  selected?: boolean;
  onMore?: () => void;
  onAdd?: () => void;
  label?: string;
}

export function AvatarGroup({
  members,
  maxVisible = 3,
  overflow = 'count',
  selected,
  onMore,
  onAdd,
  label,
}: AvatarGroupProps) {
  const locale = useFasrunLocale();
  const visible = members.slice(0, Math.max(0, maxVisible));
  const remaining = members.length - visible.length;
  const people = { en: 'collaborators', 'zh-CN': '协作者', 'zh-TW': '協作者' }[locale];
  const hint =
    locale === 'en'
      ? `${remaining} more ${remaining === 1 ? 'collaborator' : people}`
      : `剩余 ${remaining} ${locale === 'zh-TW' ? '個' : '个'}${people}`;
  const add = { en: 'Add collaborator', 'zh-CN': '添加协作者', 'zh-TW': '新增協作者' }[locale];
  const more = overflow === 'more' ? '•••' : '+' + String(remaining);
  return (
    <span className="fr-avatar-group" role="group" aria-label={label ?? people}>
      {visible.map((m) => (
        <Avatar.Member key={m.memberId ?? m.name} {...m} size="sidebar" />
      ))}
      {remaining > 0 && (
        <Tooltip
          placement="bottom"
          delay={0}
          className="fr-avatar-overflow"
          overlayClassName="fr-avatar-menu"
          content={members.slice(visible.length).map((m) => (
            <span className="fr-avatar-member" key={m.memberId ?? m.name}>
              <Avatar.Member {...m} decorative size="option" />
              {m.name}
            </span>
          ))}
        >
          {onMore ? (
            <button type="button" aria-label={hint} aria-pressed={selected} onClick={onMore}>
              {more}
            </button>
          ) : (
            <span role="img" aria-label={hint} tabIndex={0}>
              {more}
            </span>
          )}
        </Tooltip>
      )}
      {onAdd && (
        <button type="button" className="fr-avatar-add" aria-label={add} onClick={onAdd}>
          <Plus aria-hidden="true" size={18} />
        </button>
      )}
    </span>
  );
}
