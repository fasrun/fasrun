import { useState } from 'react';
import {
  defaultMappings,
  ticketFields,
  workStatuses,
  type ConnectorMappings,
  type RotationInput,
} from '@fasrun/plugin-connect-common';
import { useFasrunLocale } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import type { ExternalIntegrationView as Integration } from './types.js';

export const secretLabels = {
  private_key: 'PEM 私钥',
  access_token: '访问令牌',
  webhook_secret: 'Webhook 密钥',
  test_account: '测试账号',
  app_secret: 'App Secret',
  verification_token: 'Verification Token',
  encrypt_key: 'Encrypt Key',
};
const labels = {
  number: '编号',
  title: '标题',
  description: '描述',
  type: '类型',
  priority: '优先级',
  assignee: '负责人',
  status: '状态',
  linkedWork: '关联工作',
};
const statuses = { todo: '待处理', in_progress: '进行中', in_review: '评审中', done: '已完成' };
export function MappingEditor({
  item,
  teams,
  disabled,
  submit,
}: {
  item: Integration;
  teams: readonly { teamId: string; name: string }[];
  disabled: boolean;
  submit: (m: ConnectorMappings) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const initial = defaultMappings(item.provider);
  const [fields, setFields] = useState(item.fieldMapping ?? initial.fieldMapping);
  const [rows, setRows] = useState(item.teamStatusMapping ?? initial.teamStatusMapping);
  const [team, setTeam] = useState('default');
  const choices = new Map([['default', msg('默认团队映射')], ...teams.map((t) => [t.teamId, t.name] as const)]);
  for (const r of rows) if (!choices.has(r.teamId)) choices.set(r.teamId, r.teamId);
  return (
    <form
      data-fasrun-form=""
      onSubmit={(event) => {
        event.preventDefault();
        submit({ fieldMapping: fields, teamStatusMapping: rows });
      }}
    >
      <fieldset disabled={disabled} className="mapping-settings">
        <legend>{msg('统一工单模型 · 字段映射')}</legend>
        <div className="mapping-grid">
          {ticketFields.map((key) => {
            const value = fields[key];
            return (
              <div className="map-line" key={key}>
                <span>{msg(labels[key])}</span>
                <input
                  className="field-input"
                  aria-label={msg(labels[key])}
                  value={value.field}
                  required
                  maxLength={100}
                  onChange={(e) => setFields({ ...fields, [key]: { ...value, field: e.target.value } })}
                />
                <select
                  aria-label={msg(labels[key]) + ' · ' + msg('方向')}
                  className="field-input"
                  value={value.direction}
                  onChange={(e) =>
                    setFields({ ...fields, [key]: { ...value, direction: e.target.value as typeof value.direction } })
                  }
                >
                  <option value="read">{msg('只读')}</option>
                  <option value="both">{msg('双向')}</option>
                  <option value="write">{msg('回写')}</option>
                </select>
              </div>
            );
          })}
        </div>
        <div className="mapping-heading">
          <strong>{msg('工作状态 → 工单状态（按团队）')}</strong>
          <select
            aria-label={msg('团队')}
            className="field-input"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
          >
            {[...choices].map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="mapping-grid">
          {workStatuses.map((workStatus) => {
            const isRow = (row: (typeof rows)[number]) => row.teamId === team && row.workStatus === workStatus;
            const fallback =
              rows.find((row) => row.teamId === 'default' && row.workStatus === workStatus) ??
              initial.teamStatusMapping.find((row) => row.workStatus === workStatus)!;
            return (
              <label key={workStatus} className="map-line status-line">
                {msg(statuses[workStatus])}
                <input
                  className="field-input"
                  maxLength={100}
                  required={team === 'default'}
                  placeholder={fallback.ticketStatus}
                  value={rows.find(isRow)?.ticketStatus ?? ''}
                  onChange={(e) => {
                    const ticketStatus = e.target.value;
                    const rest = rows.filter((r) => !isRow(r));
                    setRows(ticketStatus ? [...rest, { teamId: team, workStatus, ticketStatus }] : rest);
                  }}
                />
              </label>
            );
          })}
        </div>
        <div className="mapping-heading">
          <span className="form-hint">{msg('团队留空的状态沿用默认映射。')}</span>
          <button className="btn btn-primary btn-sm">{msg('保存映射')}</button>
        </div>
      </fieldset>
    </form>
  );
}
export function RotationForm({
  item,
  preview,
  busy,
  close,
  submit,
  error,
}: {
  item: Integration;
  preview: boolean;
  busy: boolean;
  close: () => void;
  submit: (input: RotationInput) => void;
  error: string;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const kinds = item.credentials?.map((c) => c.secretKind) ?? [
    item.provider === 'feishu' ? 'app_secret' : 'access_token',
  ];
  const [secretKind, setKind] = useState<RotationInput['secretKind']>(kinds[0]!);
  return (
    <form
      className="c9-form"
      data-fasrun-form=""
      onSubmit={(e) => {
        e.preventDefault();
        const secret = new FormData(e.currentTarget).get('secret');
        if (typeof secret === 'string' && secret.trim()) {
          submit({ secretKind, secret });
          e.currentTarget.querySelector<HTMLInputElement>('[name=secret]')!.value = '';
        }
      }}
    >
      <fieldset className="c9-body" disabled={busy}>
        {preview && <div className="policy-banner">{msg('演示模式，请勿输入真实凭据。')}</div>}
        <label className="form-group">
          {msg('凭据类型')}
          <select
            className="field-input"
            value={secretKind}
            onChange={(e) => setKind(e.target.value as RotationInput['secretKind'])}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {msg(secretLabels[k])}
              </option>
            ))}
          </select>
        </label>
        <label className="form-group">
          {msg('新凭据')}
          {secretKind === 'private_key' ? (
            <textarea
              className="field-input private-key"
              name="secret"
              required
              rows={6}
              autoComplete="off"
              spellCheck={false}
            />
          ) : (
            <input
              key={secretKind}
              type="password"
              name="secret"
              autoComplete="new-password"
              required
              className="field-input"
            />
          )}
        </label>
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <footer className="drawer-footer">
        <button type="button" className="btn btn-secondary" onClick={close}>
          {msg('取消')}
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {msg('确认轮换')}
        </button>
      </footer>
    </form>
  );
}
