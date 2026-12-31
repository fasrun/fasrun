import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ConfigSkeleton,
  Button,
  Dialog,
  ConfirmDialog,
  Input,
  Copy,
  Check,
  AlertTriangle,
  Clock,
  Shield,
  KeyRound,
  Info,
  RefreshCw,
  X,
} from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';
import { OrgSyncLogs, useSyncSummary, formatSyncDate } from './OrgSyncLogs.js';
interface Token {
  id: string;
  tokenPrefix: string;
  status: 'active' | 'expired' | 'revoked';
  createdAt: string;
  expiresAt: string;
}
interface Status {
  configured: boolean;
  enabled: boolean;
  defaultTtlDays: number;
  serviceAccountId: string | null;
  tokens: Token[];
}
const base = 'organization/scim';
export function OrgDirectorySyncDialog({
  api,
  children,
  close,
}: {
  api: MemberApi | undefined;
  children?: ReactNode;
  close: () => void;
}) {
  const [logs, switchTab] = useState(false),
    [busy, working] = useState(false),
    [error, fail] = useState('');
  const [status, set] = useState<Status>(),
    [ttl, edit] = useState(90),
    [editing, showEdit] = useState(false),
    [secret, reveal] = useState('');
  const [confirm, ask] = useState(''),
    [revision, retry] = useState(0);
  const read = api?.read;
  const summary = useSyncSummary(api);
  useEffect(() => {
    if (!read) {
      set({ configured: false, enabled: false, defaultTtlDays: 90, serviceAccountId: null, tokens: [] });
      return;
    }
    const controller = new AbortController();
    fail('');
    void read<Status>(base, controller.signal)
      .then((s) => {
        if (!controller.signal.aborted) {
          set(s);
          edit(s.defaultTtlDays);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('SCIM 配置加载失败');
      });
    return () => controller.abort();
  }, [read, revision]);
  async function write(path = '', body: object = {}, method?: 'PATCH' | 'DELETE') {
    if (!api || busy) return;
    ask('');
    fail('');
    working(true);
    reveal('');
    try {
      const result = (await api.write(base + path, body, method)) as Status & { plaintextToken?: string };
      const { plaintextToken, ...settings } = result;
      set(settings);
      edit(settings.defaultTtlDays);
      showEdit(false);
      if (plaintextToken) reveal(plaintextToken);
    } catch {
      fail('操作失败，请刷新后检查 SCIM 配置。');
    } finally {
      working(false);
    }
  }
  function toggle() {
    if (status?.configured) void write('', { enabled: !status.enabled }, 'PATCH');
    else void write('', { defaultTtlDays: ttl });
  }
  const active = status?.tokens.filter((t) => t.status === 'active').length ?? 0;
  const enabled = !!status?.enabled;
  const tokenAction = (
    <Button disabled={busy} onClick={() => ask('refresh')}>
      <RefreshCw size={14} />
      {active ? '刷新令牌' : '签发令牌'}
    </Button>
  );
  return (
    <Dialog
      size="wide"
      className="ods-dialog"
      layout="panel"
      title="组织架构数据同步"
      onClose={close}
      closeDisabled={busy}
      footer={
        <>
          <span className="ods-latest">
            <Clock size={14} />
            {summary.latest}
          </span>
          <Button disabled={busy} onClick={close}>
            关闭
          </Button>
        </>
      }
    >
      <div className="ods">
        <header className="ods-header">
          <div className="ods-title">
            <h2>组织架构数据同步</h2>
            {enabled && (
              <span className="ods-pill" data-tone="completed">
                SCIM 运行中
              </span>
            )}
            <Button
              className="fr-dialog-close"
              aria-label="关闭组织架构数据同步"
              variant="ghost"
              iconOnly
              disabled={busy}
              onClick={close}
            >
              <X size={16} />
            </Button>
          </div>
          <p>统一管理 SCIM 2.0 自动化同步配置、第三方通讯录关联及同步执行审计日志</p>
          <div role="tablist" aria-label="同步管理" className="os-tabs">
            {['同步配置详情', '同步日志'].map((label, n) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-label={label}
                aria-selected={logs === !!n}
                disabled={busy}
                onClick={() => {
                  if (n && !logs) summary.refresh();
                  switchTab(!!n);
                }}
              >
                {label}
                {n === 1 && summary.first.data && <span>{summary.first.data.total}</span>}
              </button>
            ))}
          </div>
        </header>
        {logs ? (
          <OrgSyncLogs read={read} summary={summary} configure={() => switchTab(false)} />
        ) : (
          <div className="ods-body">
            <section className="ods-card">
              {error && (
                <p role="alert">
                  {error}{' '}
                  <Button disabled={busy} onClick={() => retry((n) => n + 1)}>
                    刷新
                  </Button>
                </p>
              )}
              {status ? (
                <>
                  <div className="ods-provider">
                    <div className="ods-brand">SCIM</div>
                    <div>
                      <h3>
                        SCIM 2.0{' '}
                        <span className="ods-pill" data-tone={enabled ? 'completed' : ''}>
                          {!status.configured ? '未配置' : enabled ? '已启用' : '已关闭'}
                        </span>
                      </h3>
                      <p>同步方式：自动推送 · 协议标准：RFC 7644 / Bearer Token</p>
                    </div>
                    <div className="ods-controls">
                      {status.configured && (
                        <>
                          <Button
                            disabled={busy}
                            onClick={() => {
                              edit(status.defaultTtlDays);
                              showEdit(!editing);
                            }}
                          >
                            编辑
                          </Button>
                          {enabled && tokenAction}
                        </>
                      )}
                      <Button
                        disabled={!read || busy}
                        variant={enabled ? 'secondary' : 'primary'}
                        className={enabled ? 'ods-danger' : ''}
                        onClick={() => (enabled ? ask('disable') : toggle())}
                      >
                        {!status.configured ? '立即启用 SCIM 2.0' : enabled ? '停用 SCIM' : '开启 SCIM'}
                      </Button>
                    </div>
                  </div>
                  <div className="ods-content">
                    {!read && <p>请在已连接服务的组织管理员会话中配置同步。</p>}
                    {editing && (
                      <div className="ods-edit">
                        <label>
                          新令牌有效期（天）
                          <Input
                            type="number"
                            min={1}
                            max={365}
                            disabled={busy}
                            value={ttl || ''}
                            onChange={(e) => edit(Number(e.target.value))}
                          />
                        </label>
                        <Button
                          disabled={busy || !Number.isInteger(ttl) || ttl < 1 || ttl > 365}
                          onClick={() => void write('', { enabled, defaultTtlDays: ttl }, 'PATCH')}
                        >
                          保存
                        </Button>
                        <Button disabled={busy} variant="ghost" className="ods-danger" onClick={() => ask('delete')}>
                          删除配置
                        </Button>
                      </div>
                    )}
                    {enabled && !active && (
                      <div role="status" className="ods-warning">
                        <AlertTriangle size={16} />
                        当前没有生效中的 SCIM 令牌，请签发新令牌并更新身份提供商配置。
                      </div>
                    )}
                    <h4>
                      <Shield size={15} />
                      访问安全 <small>将 Base URL 与令牌填入 IdP（如 Okta / Azure AD）的 SCIM 集成配置</small>
                    </h4>
                    <CopyField value={window.location.origin + '/scim/v2'} />
                    <h4>
                      <KeyRound size={15} />
                      令牌详情{' '}
                      <small>
                        共 {status.tokens.length} 个令牌{enabled && active > 0 ? '（' + active + ' 个生效中）' : ''}
                      </small>
                    </h4>
                    {status.tokens.length ? (
                      <div className="ods-table">
                        <table>
                          <thead>
                            <tr>
                              {['令牌', '服务账号 ID', '状态', '创建时间', '失效时间', '操作'].map((k) => (
                                <th key={k}>{k}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {status.tokens.map((t) => {
                              const valid = t.status === 'active';
                              const soon = valid && new Date(t.expiresAt).getTime() - Date.now() <= 7 * 86400000;
                              return (
                                <tr key={t.id}>
                                  <td>
                                    <code>{t.tokenPrefix}***</code>
                                  </td>
                                  <td>
                                    <code>{status.serviceAccountId}</code>
                                  </td>
                                  <td>
                                    <span
                                      className="ods-pill"
                                      data-tone={!valid || !enabled ? '' : soon ? 'partial' : 'completed'}
                                    >
                                      {t.status === 'revoked'
                                        ? '已吊销'
                                        : !valid
                                          ? '已过期'
                                          : !enabled
                                            ? '已暂停'
                                            : soon
                                              ? '即将过期'
                                              : '生效中'}
                                    </span>
                                  </td>
                                  <td>{formatSyncDate(t.createdAt)}</td>
                                  <td>{formatSyncDate(t.expiresAt)}</td>
                                  <td>
                                    {valid ? (
                                      <Button
                                        variant="ghost"
                                        disabled={busy}
                                        className="ods-danger"
                                        onClick={() => ask(t.id)}
                                      >
                                        吊销
                                      </Button>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="ods-empty">
                        <KeyRound size={22} />
                        <strong>暂无访问令牌</strong>
                        {enabled
                          ? '签发同步令牌后即可配置 Bearer 认证。'
                          : '启用 SCIM 2.0 后可使用目录同步专用令牌，自动同步成员与团队结构。'}
                      </div>
                    )}
                    <div className="ods-rules">
                      <h4>
                        <Info size={15} />
                        属性与同步规则
                      </h4>
                      <dl>
                        <dt>身份认证</dt>
                        <dd>
                          使用仅含 <code>directory.sync</code> 权限的组织服务账号令牌进行 Bearer 认证。
                        </dd>
                        <dt>Users</dt>
                        <dd>同步成员姓名、邮箱和启停状态，停用成员时执行五步离职。</dd>
                        <dt>Groups</dt>
                        <dd>仅管理 SCIM 同步团队。新入组成员默认授予团队级「普通成员」角色，不影响手动创建的团队。</dd>
                      </dl>
                    </div>
                  </div>
                </>
              ) : (
                !error && <ConfigSkeleton heading={false} />
              )}
            </section>
            <section className="ods-card">
              <div className="ods-provider">
                <div className="ods-brand ods-manual">
                  <RefreshCw size={20} />
                </div>
                <div>
                  <h3>
                    飞书 / Slack 通讯录同步与账号关联{' '}
                    <span className="ods-pill" data-tone="brand">
                      按需手动触发
                    </span>
                  </h3>
                  <p>从已授权的第三方平台拉取目录并自动匹配组织成员账号</p>
                </div>
              </div>
              <div className="ods-content">{children ?? <p>请先在账号集成中配置企业应用。</p>}</div>
            </section>
          </div>
        )}
        {secret && (
          <Dialog
            className="ods-secret"
            size="medium"
            title="同步令牌已生成"
            onClose={() => reveal('')}
            footer={
              <Button variant="primary" onClick={() => reveal('')}>
                我已妥善保存
              </Button>
            }
          >
            <div className="ods-warning" role="alert">
              <AlertTriangle size={16} />
              请立即复制并妥善保管此令牌，关闭弹窗后将无法再次查看完整明文。
            </div>
            <CopyField value={secret} token />
          </Dialog>
        )}
        {confirm && (
          <ConfirmDialog
            danger={confirm !== 'refresh'}
            title={
              confirm === 'disable'
                ? '停用 SCIM'
                : confirm === 'delete'
                  ? '删除 SCIM 配置'
                  : confirm === 'refresh'
                    ? active
                      ? '刷新令牌'
                      : '签发令牌'
                    : '吊销令牌'
            }
            confirmLabel="确认"
            onClose={() => ask('')}
            onConfirm={() => {
              if (confirm === 'disable') {
                ask('');
                toggle();
                return;
              }
              void (confirm === 'delete'
                ? write('', {}, 'DELETE')
                : write(confirm === 'refresh' ? '/tokens/refresh' : '/tokens/' + confirm + '/revoke'));
            }}
          >
            {confirm === 'disable'
              ? '停用后，身份提供商将无法推送成员与团队变更，现有令牌会暂停使用。'
              : confirm === 'delete'
                ? '将停用服务账号并吊销全部令牌，已同步的成员和团队会保留。'
                : confirm === 'refresh'
                  ? (active ? '旧令牌将立即失效。' : '') +
                    '新令牌有效期为 ' +
                    status?.defaultTtlDays +
                    ' 天，请及时更新到身份提供商。'
                  : '该令牌将立即失效，无法恢复。'}
          </ConfirmDialog>
        )}
      </div>
    </Dialog>
  );
}

function CopyField({ value, token = false }: { value: string; token?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [feedback, set] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      set('已复制');
    } catch {
      input.current?.focus();
      input.current?.select();
      set('已选中，请手动复制');
    }
  }
  return (
    <div>
      <div className="ods-copy">
        <span>{token ? 'Bearer' : 'Base URL'}</span>
        <input
          aria-label={token ? 'SCIM Token' : 'Base URL'}
          ref={input}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" onClick={() => void copy()}>
          {feedback === '已复制' ? <Check size={14} /> : <Copy size={14} />}
          {token ? '复制令牌' : '复制 URL'}
        </button>
      </div>
      {feedback && <small role="status">{feedback}</small>}
    </div>
  );
}
