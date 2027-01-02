import { FormError, Checkbox, Button, Dialog, Input, Select, Avatar } from '@fasrun/ui';
import { useState } from 'react';
type Change = { revokePreviousLead?: boolean; name?: string; leadMemberId?: string };
export function TeamEditDialog({
  team,
  members,
  onClose,
  onSave,
  onManage,
  busy = false,
  error,
  admin = true,
  viaGroup = false,
}: {
  team: { name: string; leadMemberId?: string | undefined };
  members: readonly { name: string; id: string; email: string }[];
  onSave: (changes: Change) => void;
  onClose: () => void;
  onManage?: ((action: '增删成员' | '停用团队') => void) | undefined;
  busy?: boolean;
  error?: string;
  admin?: boolean;
  viaGroup?: boolean;
}) {
  const [name, rename] = useState(team.name);
  const [lead, choose] = useState(team.leadMemberId ?? '');
  const [revoke, toggle] = useState(false);
  const replacing = !!team.leadMemberId && lead !== team.leadMemberId;
  const changes: Change = {
    ...(replacing && revoke && !viaGroup ? { revokePreviousLead: true } : {}),
    ...(name.trim() !== team.name ? { name: name.trim() } : {}),
    ...(lead && lead !== team.leadMemberId ? { leadMemberId: lead } : {}),
  };
  const dirty = name !== team.name || lead !== (team.leadMemberId ?? '');
  const disabled = busy || !name.trim() || !Object.keys(changes).length;
  const avatar = (id: string) => (
    <Avatar.Member
      className="member-field-face"
      size="option"
      name={members.find((m) => m.id === id)?.name ?? ''}
      memberId={id}
      decorative
    />
  );
  return (
    <Dialog
      title="编辑团队"
      onClose={onClose}
      closeDisabled={busy}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button form="edit-team" variant="primary" disabled={disabled} type="submit">
            确定
          </Button>
        </>
      }
    >
      <form
        id="edit-team"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) onSave(changes);
        }}
      >
        <label>
          团队名称
          <Input
            name="name"
            required
            disabled={busy}
            value={name}
            count={{ current: Array.from(name).length, limit: 64 }}
            onChange={(e) => rename(Array.from(e.target.value).slice(0, 64).join(''))}
          />
        </label>
        {admin && (
          <label>
            团队负责人
            <span className="edit-team-lead">
              {lead && avatar(lead)}
              <Select
                searchable
                groupLabel="成员"
                aria-label="团队负责人"
                placeholder="选择团队负责人"
                disabled={busy}
                value={lead}
                onValueChange={choose}
                renderOption={(id, text) => (
                  <>
                    {avatar(id)}
                    {text}
                  </>
                )}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id} data-search={m.email}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </span>
          </label>
        )}
        {replacing &&
          (viaGroup ? (
            <p>原负责人的团队负责人角色来自用户组，请在用户组中调整。</p>
          ) : (
            <label>
              <Checkbox labelled checked={revoke} onChange={(e) => toggle(e.target.checked)} />
              同时撤销原负责人的团队负责人角色
            </label>
          ))}
        {admin && onManage && (
          <div className="team-quick-actions" title={dirty ? '请先保存或还原团队信息' : undefined}>
            <Button type="button" size="sm" disabled={busy || dirty} onClick={() => onManage('增删成员')}>
              增删成员
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={busy || dirty}
              onClick={() => onManage('停用团队')}
            >
              停用团队
            </Button>
          </div>
        )}
        {error && <FormError as="p">{error}</FormError>}
      </form>
    </Dialog>
  );
}
