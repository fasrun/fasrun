import { useRef, useState, type ReactNode } from 'react';
import {
  defaultMappings,
  ticketFields,
  workStatuses,
  type ConnectorMappings,
  type ConnectorPolicies,
  type IntegrationProvider,
  type RotationInput,
} from '@fasrun/plugin-connect-common';
import {
  Input,
  ArrowRight,
  Layers,
  ShieldCheck,
  PenLine,
  SlidersHorizontal,
  Select,
  useFasrunLocale,
} from '@fasrun/ui';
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
  readOnly = false,
  edit,
  item,
  teams,
  disabled,
  change,
}: {
  readOnly?: boolean;
  edit?: (() => void) | undefined;
  item: Pick<Integration, 'provider' | 'fieldMapping' | 'teamStatusMapping'>;
  teams: readonly { teamId: string; name: string }[];
  disabled: boolean;
  change?: (m: ConnectorMappings) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const initial = defaultMappings(item.provider);
  const [fields, updateFields] = useState(item.fieldMapping ?? initial.fieldMapping);
  const [rows, updateRows] = useState(item.teamStatusMapping ?? initial.teamStatusMapping);
  function setFields(next: typeof fields) {
    updateFields(next);
    change?.({ fieldMapping: next, teamStatusMapping: rows });
  }
  function setRows(next: typeof rows) {
    updateRows(next);
    change?.({ fieldMapping: fields, teamStatusMapping: next });
  }
  const [team, setTeam] = useState('default');
  const choices = new Map([['default', msg('默认团队映射')], ...teams.map((t) => [t.teamId, t.name] as const)]);
  for (const r of rows) if (!choices.has(r.teamId)) choices.set(r.teamId, r.teamId);
  const teamSelect = (
    <Select aria-label={msg('团队')} className="field-select" value={team} onValueChange={setTeam}>
      {[...choices].map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </Select>
  );
  function statusFor(workStatus: (typeof workStatuses)[number]) {
    const fallback =
      rows.find((r) => r.teamId === 'default' && r.workStatus === workStatus) ??
      initial.teamStatusMapping.find((r) => r.workStatus === workStatus)!;
    return { fallback, override: rows.find((r) => r.teamId === team && r.workStatus === workStatus) };
  }
  if (readOnly)
    return (
      <div className="cx-mappings" data-fasrun-form="">
        <section className="cx-section">
          <div className="cx-between">
            <div>
              <h3>
                <Layers size={14} />
                {msg('统一工单模型 · 字段映射')}
              </h3>
              <p>{msg('定义 Fasrun 统一工单模型与外部平台字段的同步方向')}</p>
            </div>
            {edit && (
              <button className="btn btn-secondary btn-sm" type="button" disabled={disabled} onClick={edit}>
                <PenLine size={12} />
                {msg('编辑映射')}
              </button>
            )}
          </div>
          <div className="cx-fields">
            <table aria-label={msg('统一工单模型 · 字段映射')}>
              <thead>
                <tr>
                  <th scope="col">{msg('Fasrun 字段')}</th>
                  <th scope="col">{msg('外部平台字段名')}</th>
                  <th scope="col">{msg('同步策略')}</th>
                </tr>
              </thead>
              <tbody>
                {ticketFields.map((key) => {
                  const { field, direction } = fields[key];
                  return (
                    <tr key={key}>
                      <th scope="row">{msg(labels[key])}</th>
                      <td className="mono">{field}</td>
                      <td>
                        <span className={'cx-direction ' + direction}>
                          {msg(direction === 'read' ? '只读' : direction === 'both' ? '双向' : '回写')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="cx-section">
          <div className="cx-between">
            <div>
              <h3>
                <SlidersHorizontal size={14} />
                {msg('工作状态 → 工单状态（按团队）')}
              </h3>
              <p>{msg('团队留空的状态自动沿用默认映射')}</p>
            </div>
            {teamSelect}
          </div>
          <div className="cx-state-map">
            {workStatuses.map((key) => {
              const { fallback, override } = statusFor(key);
              return (
                <div key={key}>
                  <strong>{msg(statuses[key])}</strong>
                  <ArrowRight size={13} />
                  <code className="mono">{override?.ticketStatus || fallback.ticketStatus}</code>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  return (
    <div data-fasrun-form="">
      <div className="mapping-settings cx-mappings">
        <section className="cx-section">
          <div>
            <h3>
              <Layers size={14} />
              {msg('统一工单模型 · 字段映射')}
            </h3>
            <p>{msg('配置外部平台字段与同步方向（只读 / 双向 / 回写）')}</p>
          </div>
          <div className="mapping-grid">
            {ticketFields.map((key) => {
              const value = fields[key];
              return (
                <div className="map-line" key={key}>
                  <span>{msg(labels[key])}</span>
                  <Input
                    disabled={disabled}

                    aria-label={msg(labels[key])}
                    value={value.field}
                    required
                    maxLength={100}
                    onChange={(e) => setFields({ ...fields, [key]: { ...value, field: e.target.value } })}
                  />
                  <Select
                    disabled={disabled}
                    aria-label={msg(labels[key]) + ' · ' + msg('方向')}
                    className="field-select"
                    value={value.direction}
                    onValueChange={(next) =>
                      setFields({ ...fields, [key]: { ...value, direction: next as typeof value.direction } })
                    }
                  >
                    <option value="read">{msg('只读')}</option>
                    <option value="both">{msg('双向')}</option>
                    <option value="write">{msg('回写')}</option>
                  </Select>
                </div>
              );
            })}
          </div>
        </section>
        <section className="cx-section">
          <div className="cx-between">
            <div>
              <h3>
                <SlidersHorizontal size={14} />
                {msg('工作状态 → 工单状态（按团队）')}
              </h3>
              <p>{msg('团队留空的状态沿用默认映射。')}</p>
            </div>
            {teamSelect}
          </div>
          <div className="mapping-grid cx-status-grid">
            {workStatuses.map((workStatus) => {
              const isRow = (row: (typeof rows)[number]) => row.teamId === team && row.workStatus === workStatus;
              const { fallback, override } = statusFor(workStatus);
              return (
                <label key={workStatus} className="map-line status-line">
                  {msg(statuses[workStatus])}
                  <Input
                    disabled={disabled}

                    maxLength={100}
                    required={team === 'default'}
                    placeholder={fallback.ticketStatus}
                    value={override?.ticketStatus ?? ''}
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
        </section>
      </div>
    </div>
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
          <Select
            className="field-select"
            aria-label={msg('凭据类型')}
            value={secretKind}
            onValueChange={(next) => setKind(next as RotationInput['secretKind'])}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {msg(secretLabels[k])}
              </option>
            ))}
          </Select>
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
            <Input key={secretKind} type="password" name="secret" autoComplete="new-password" required />
          )}
        </label>
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <footer>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
          {msg('取消')}
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {msg('确认轮换')}
        </button>
      </footer>
    </form>
  );
}

export const defaultPolicies = { readOnly: false, reconciliation: true };
export function PolicyFields({
  value,
  change,
  provider,
  children,
  signed,
}: {
  children?: ReactNode;
  signed?: boolean;
  value: ConnectorPolicies;
  change: (next: ConnectorPolicies) => void;
  provider: IntegrationProvider;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <section className="cx-section cx-base">
      <div className="cx-between">
        <h3>
          <ShieldCheck size={14} />
          {msg('凭据托管与安全策略')}
        </h3>
        <span className="cx-encryption">{msg('AES-256-GCM 网关加密')}</span>
      </div>
      {children}
      <div className="form-group">
        <strong>{msg('安全与隔离策略')}</strong>
        <div className="cx-policies">
          {(signed !== undefined || provider === 'jira') && (provider === 'github' || provider === 'jira') && (
            <label>
              <input type="checkbox" checked={signed ?? true} disabled />
              {msg('Webhook 签名校验')}
            </label>
          )}
          {(provider === 'github' || provider === 'jira') && (
            <label>
              <input
                type="checkbox"
                checked={value.reconciliation}
                onChange={(e) => change({ ...value, reconciliation: e.target.checked })}
              />
              {msg('允许对账同步')}
            </label>
          )}
          {provider === 'feishu' && (
            <label>
              <input type="checkbox" checked disabled />
              {msg('群聊权限交集过滤')}
            </label>
          )}
          <label>
            <input
              type="checkbox"
              data-policy="readOnly"
              checked={value.readOnly}
              onChange={(e) => change({ ...value, readOnly: e.target.checked })}
            />
            {msg('只读访问约束')}
          </label>
        </div>
      </div>
    </section>
  );
}
export function useConnectorTab(initial: string) {
  const body = useRef<HTMLFieldSetElement>(null);
  const [tab, select] = useState(initial);
  function setTab(next: string) {
    if (next !== tab && body.current) body.current.scrollTop = 0;
    select(next);
  }
  return { body, tab, setTab };
}

export function ConnectorTabs({
  numbered = false,
  logCount = 0,
  tabs,
  value,
  change,
}: {
  numbered?: boolean;
  logCount?: number;
  tabs: string[];
  value: string;
  change: (tab: string) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <div className="cx-tabs">
      {tabs.map((tab, index) => (
        <button key={tab} type="button" aria-pressed={tab === value} onClick={() => change(tab)}>
          {numbered && tabs.length > 1 && index + 1 + '. '}
          {msg(tab === '工单映射' ? '工单与状态映射' : tab)}
          {tab === '事件与验证日志' && ' (' + logCount + ')'}
        </button>
      ))}
    </div>
  );
}
