import { FormError, Select, Input, Button } from '@fasrun/ui';
import { useState } from 'react';

export type GatewayRef = { secretRef: string; label: string; allowedDomains: string[] };
export type SecretActions = {
  listSecrets?: () => Promise<GatewayRef[]>;
  registerSecret?: (body: GatewayRef & { secretValue: string }) => Promise<GatewayRef>;
};
export function PluginSecretField({
  name,
  value,
  domains,
  refs,
  onSelect,
  register,
  onRegistered,
  disabled,
}: {
  name: string;
  value: string;
  domains: string[];
  refs: GatewayRef[];
  onSelect: (value: string) => void;
  register: SecretActions['registerSecret'];
  onRegistered: (value: GatewayRef) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const priority = (r: GatewayRef) =>
    name === 'credentialRef' &&
    r.secretRef.startsWith('feishu:') &&
    r.allowedDomains.includes('open.feishu.cn') &&
    domains.includes('open.feishu.cn')
      ? 3
      : r.allowedDomains.some((d) => domains.includes(d))
        ? 2
        : r.allowedDomains.length
          ? 0
          : 1;
  return (
    <>
      <Select
        native
        aria-label={name + ' 已登记凭据'}
        disabled={disabled || saving}
        value={refs.some((r) => r.secretRef === value) ? value : ''}
        onChange={(e) => onSelect(e.target.value)}
      >
        <option value="">手工输入或清空</option>
        {[...refs]
          .sort((a, b) => priority(b) - priority(a))
          .map((r) => (
            <option key={r.secretRef} value={r.secretRef}>
              {r.label} · {r.secretRef}
              {priority(r) === 3 ? '（域名匹配 · 推荐复用）' : priority(r) === 2 ? '（域名匹配）' : ''}
            </option>
          ))}
      </Select>
      {value && (
        <Button
          variant="rimless"
          embedded
          className="ext-link"
          type="button"
          disabled={disabled || saving}
          onClick={() => onSelect('')}
        >
          清空
        </Button>
      )}
      {register && !open && (
        <Button
          variant="rimless"
          embedded
          className="ext-link"
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          + 登记网关凭据
        </Button>
      )}
      {register && open && (
        <form
          className="ext-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled || saving) return;
            const form = e.currentTarget;
            const data = new FormData(form);
            const input = {
              secretRef: (data.get('secretRef') as string).trim(),
              label: (data.get('label') as string).trim(),
              secretValue: data.get('secretValue') as string,
              allowedDomains: domains,
            };
            form.reset();
            setSaving(true);
            setError('');
            void register(input)
              .then((r) => {
                onRegistered(r);
                setOpen(false);
              })
              .catch(() => setError('凭据登记失败，请检查引用名、域名与权限后重试。'))
              .finally(() => setSaving(false));
          }}
        >
          <small>同名登记会轮换已有凭据。允许域名 {domains.join('、') || '以插件清单为准'}</small>
          <label>
            引用名
            <Input required name="secretRef" maxLength={128} autoComplete="off" />
          </label>
          <label>
            备注
            <Input required name="label" maxLength={120} />
          </label>
          <label>
            密钥值
            <Input required name="secretValue" type="password" autoComplete="new-password" maxLength={8192} />
          </label>
          {error && <FormError as="span">{error}</FormError>}
          <div>
            <Button variant="rimless" embedded type="submit" disabled={saving || disabled}>
              保存凭据
            </Button>
            <Button disabled={saving} type="button" onClick={() => setOpen(false)}>
              取消
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
