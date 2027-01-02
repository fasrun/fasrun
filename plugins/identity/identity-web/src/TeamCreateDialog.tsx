import { useId, useState } from 'react';
import { FormError, Button, Dialog, Input, Select } from '@fasrun/ui';

export function TeamCreateDialog({
  members,
  busy = false,
  error,
  preview,
  onClose,
  onSave,
}: {
  members: readonly { id: string; name: string; email: string }[];
  busy?: boolean;
  error?: string;
  preview?: boolean;
  onClose: () => void;
  onSave: (team: { name: string; slug: string; leadMemberId?: string }) => void;
}) {
  const formId = useId();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [lead, setLead] = useState('');
  const invalidSlug = !!slug.trim() && !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(slug.trim());
  const disabled = busy || !name.trim() || !slug.trim() || invalidSlug || /\p{Cc}/u.test(name);
  return (
    <Dialog
      title="新建团队"
      closeDisabled={busy}
      onClose={onClose}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button form={formId} variant="primary" type="submit" disabled={disabled}>
            {busy ? '创建中…' : '确定'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="team-create-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) onSave({ name: name.trim(), slug: slug.trim(), ...(lead ? { leadMemberId: lead } : {}) });
        }}
      >
        <label className="field-group">
          <span className="os-required">团队名称</span>
          <Input
            data-initial-focus
            name="name"
            required
            maxLength={64}
            placeholder="请输入团队名称"
            disabled={busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field-group">
          <span className="os-required">团队标识</span>
          <Input
            name="slug"
            required
            maxLength={64}
            placeholder="请输入团队标识"
            disabled={busy}
            aria-invalid={invalidSlug}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
        </label>
        <label className="field-group">
          负责人
          <Select
            searchable
            groupLabel="成员"
            aria-label="负责人"
            name="lead"
            disabled={busy}
            value={lead}
            onValueChange={setLead}
          >
            <option value="">稍后指定</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {member.email}
              </option>
            ))}
          </Select>
        </label>
        {invalidSlug && (
          <FormError as="p">团队标识须以小写字母或数字开头，仅支持小写字母、数字、短横线和下划线。</FormError>
        )}
        {preview && <p className="hint">预览模式，仅在当前页面生效。</p>}
        {error && <FormError as="p">{error}</FormError>}
      </form>
    </Dialog>
  );
}
