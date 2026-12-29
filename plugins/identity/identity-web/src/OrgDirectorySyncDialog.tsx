import { useEffect, useState, type ReactNode } from 'react';
import { Button, Dialog, ConfirmDialog, Select, Input } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';
import { SecretCopy } from './SecretCopy.js';
import { CopyUrl } from './CopyUrl.js';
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
const format = (date: string) => new Date(date).toLocaleString('zh-CN', { hour12: false });
const sources = { scim: 'SCIM 2.0', feishu: '飞书', slack: 'Slack' };
type Log = {
  id: string;
  createdAt: string;
  source: keyof typeof sources;
  action: string;
  status: string;
  summary: { id?: string; added?: number; deactivated?: number; pending?: number; updated?: number };
};
const actions: Record<string, string> = { 'directory.sync': '同步通讯录' };
for (const [key, noun] of [
  ['user', '成员'],
  ['group', '团队'],
] as const) {
  for (const [op, verb] of [
    ['created', '新增'],
    ['updated', '更新'],
    ['deleted', '停用'],
  ] as const)
    actions['identity.scim_' + key + '_' + op] = verb + noun;
}
function Logs({ read }: { read: MemberApi['read'] }) {
  const [source, filter] = useState('all'),
    [page, go] = useState(1),
    [revision, refresh] = useState(0);
  const [data, set] = useState<{ items: Log[]; total: number }>(),
    [error, fail] = useState(false);
  useEffect(() => {
    if (!read) {
      set({ items: [], total: 0 });
      return;
    }
    const controller = new AbortController();
    set(undefined);
    fail(false);
    void read<{ items: Log[]; total: number }>(
      'organization/directory-sync/logs?source=' + source + '&page=' + page + '&pageSize=20',
      controller.signal,
    )
      .then((rows) => {
        if (!controller.signal.aborted) set(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [read, source, page, revision]);
  return (
    <>
      <div className="ods-row">
        <b>同步日志</b>
        <Select
          aria-label="同步来源"
          value={source}
          onValueChange={(v) => {
            filter(v);
            go(1);
          }}
        >
          <option value="all">全部来源</option>
          {Object.entries(sources).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        <Button onClick={() => refresh((v) => v + 1)}>刷新</Button>
      </div>
      {error ? (
        <p role="alert">无法读取同步日志，请刷新重试。</p>
      ) : !data ? (
        <p>正在加载…</p>
      ) : (
        <>
          <div className="ods-table">
            <table>
              <thead>
                <tr>
                  {['同步时间', '来源', '同步动作', '结果摘要', '状态'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td>{format(r.createdAt)}</td>
                    <td>{sources[r.source]}</td>
                    <td>{actions[r.action] ?? r.action}</td>
                    <td>
                      {r.source === 'scim'
                        ? r.summary.id
                        : '新增 ' +
                          r.summary.added +
                          '，更新 ' +
                          (r.summary.updated ?? '—') +
                          '，停用 ' +
                          r.summary.deactivated +
                          '，待确认 ' +
                          r.summary.pending}
                    </td>
                    <td>
                      <span className="oa-health" data-health={r.status === 'completed' ? 'healthy' : 'degraded'}>
                        {r.status === 'completed' ? '成功' : r.status === 'partial' ? '部分成功' : '失败'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.items.length && <p>暂无同步记录</p>}
          <div className="ods-row">
            <span>共 {data.total} 条</span>
            <Button disabled={page === 1} onClick={() => go(page - 1)}>
              上一页
            </Button>
            {page}
            <Button disabled={page * 20 >= data.total} onClick={() => go(page + 1)}>
              下一页
            </Button>
          </div>
        </>
      )}
    </>
  );
}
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
  const refresh = (
    <Button size="sm" disabled={busy || !status?.enabled} onClick={() => ask('refresh')}>
      刷新令牌
    </Button>
  );
  return (
    <Dialog size="wide" title="组织架构数据同步" onClose={close} closeDisabled={busy}>
      <div className="ods">
        <div role="tablist" className="os-tabs">
          {['同步配置详情', '同步日志'].map((label, n) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={logs === !!n}
              disabled={busy}
              onClick={() => switchTab(!!n)}
            >
              {label}
            </button>
          ))}
        </div>
        {logs ? (
          <Logs read={read} />
        ) : (
          <>
            {error && (
              <p role="alert">
                {error}
                <Button onClick={() => retry((n) => n + 1)}>刷新</Button>
              </p>
            )}
            {status ? (
              <>
                <div className="ods-row">
                  <div className="ods-brand">SCIM</div>
                  <div>
                    <b>SCIM 2.0</b>{' '}
                    <span className="oa-health" data-health={status.enabled ? 'healthy' : 'unknown'}>
                      {!status.configured ? '未配置' : status.enabled ? '已启用' : '已关闭'}
                    </span>
                    <p>同步方式：自动</p>
                  </div>
                  <div className="ods-actions">
                    {status.configured && (
                      <>
                        <details>
                          <summary aria-label="更多操作">•••</summary>
                          <Button variant="danger" disabled={busy} onClick={() => ask('delete')}>
                            删除
                          </Button>
                        </details>
                        <Button
                          disabled={busy}
                          onClick={() => {
                            edit(status.defaultTtlDays);
                            showEdit(!editing);
                          }}
                        >
                          编辑
                        </Button>
                      </>
                    )}
                    <Button disabled={!read || busy} variant="primary" onClick={toggle}>
                      {!status.configured ? '立即启用 SCIM 2.0' : status.enabled ? '关闭' : '开启'}
                    </Button>
                  </div>
                </div>
                {!read && <p>请在已连接服务的组织管理员会话中配置同步。</p>}
                {editing && (
                  <div className="ods-row">
                    <label>
                      新令牌有效期（天）
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={ttl || ''}
                        onChange={(e) => edit(Number(e.target.value))}
                      />
                    </label>
                    <Button
                      disabled={busy || !Number.isInteger(ttl) || ttl < 1 || ttl > 365}
                      onClick={() => void write('', { enabled: status.enabled, defaultTtlDays: ttl }, 'PATCH')}
                    >
                      保存
                    </Button>
                  </div>
                )}
                <h3>访问安全</h3>
                <div className="ods-row">
                  <b>令牌详情</b>
                  {status.configured && !status.tokens.some((t) => t.status === 'active') && refresh}
                </div>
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
                      {status.tokens.map((t) => (
                        <tr key={t.id}>
                          <td>{t.tokenPrefix}***</td>
                          <td>{status.serviceAccountId}</td>
                          <td>
                            {status.enabled && t.status === 'active' ? (
                              <span className="oa-health" data-health="healthy">
                                有效
                              </span>
                            ) : (
                              '已失效'
                            )}
                          </td>
                          <td>{format(t.createdAt)}</td>
                          <td>{format(t.expiresAt)}</td>
                          <td>
                            {t.status === 'active' && (
                              <div className="ods-actions">
                                {refresh}
                                <details>
                                  <summary aria-label="令牌操作">•••</summary>
                                  <Button disabled={busy} variant="danger" onClick={() => ask(t.id)}>
                                    吊销
                                  </Button>
                                </details>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!status.tokens.length && <p>暂无令牌</p>}
                <CopyUrl label="Base URL" value={window.location.origin + '/scim/v2'} />
                <h3>属性与同步规则</h3>
                <p>
                  使用仅含 directory.sync 权限的组织服务账号令牌进行 Bearer 认证。Users
                  同步成员姓名、邮箱和启停状态，停用成员时执行五步离职。
                </p>
                <p>Groups 同步由 SCIM 管理的团队。新入组成员默认获得团队级「普通成员」角色，不影响手动创建的团队。</p>
              </>
            ) : (
              !error && <p>正在加载…</p>
            )}
            <h3>飞书 / Slack 通讯录同步与账号关联</h3>
            {children ?? <p>请先在账号集成中配置企业应用。</p>}
          </>
        )}
        {secret && (
          <Dialog title="令牌仅展示一次，请立即复制" onClose={() => reveal('')}>
            <SecretCopy value={secret} label="SCIM Token" hide={() => reveal('')} />
          </Dialog>
        )}
        {confirm && (
          <ConfirmDialog
            title={confirm === 'delete' ? '删除 SCIM 配置' : confirm === 'refresh' ? '刷新令牌' : '吊销令牌'}
            confirmLabel="确认"
            onClose={() => ask('')}
            onConfirm={() =>
              void (confirm === 'delete'
                ? write('', {}, 'DELETE')
                : write(confirm === 'refresh' ? '/tokens/refresh' : '/tokens/' + confirm + '/revoke'))
            }
          >
            {confirm === 'delete'
              ? '将停用服务账号并吊销全部令牌，已同步的成员和团队会保留。'
              : confirm === 'refresh'
                ? '旧令牌将立即失效。请及时将新令牌更新到身份提供商。'
                : '该令牌将立即失效，无法恢复。'}
          </ConfirmDialog>
        )}
      </div>
    </Dialog>
  );
}
