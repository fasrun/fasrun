import { useEffect, useState } from 'react';
import { Button, ConfirmDialog, Info, Package, SlideOverDrawer } from '@fasrun/ui';
import type {
  PluginInstallationRecord as Installation,
  PluginReviewRequestRecord as Review,
  RequestPluginGovernanceInput as Submission,
  UpsertPluginConfigInput,
} from '@fasrun/plugin-governance-common';
import { PluginConfigDrawer, type ConfigResult } from './PluginConfigDrawer.js';
import { PluginUpload } from './PluginUpload.js';
import { XINGHE_INSTALLED_PLUGINS, XINGHE_PLUGIN_REVIEW_REQUESTS } from './xinghe-governance-data.js';

type Template = Submission & { description: string; installed: boolean };
type Action = 'start' | 'stop' | 'rollback' | 'uninstall';
export interface AdminPluginsPageProps {
  live?: boolean;
  orgId?: string;
  teams?: readonly { teamId: string; name: string }[];
  canRequest?: boolean;
  canApprove?: boolean;
  canSecurityReview?: boolean;
  items?: readonly Installation[];
  initialRequests?: readonly Review[];
  notify?: (message: string) => void;
  onNavigate?: (path: string) => void;
  api?: {
    catalog: () => Promise<Template[]>;
    submit: (input: Submission) => Promise<Review>;
    transition: (id: string, action: Action) => Promise<Installation>;
    config: (id: string, query: URLSearchParams) => Promise<ConfigResult>;
    save: (id: string, body: UpsertPluginConfigInput) => Promise<unknown>;
  };
}
const modes: Record<string, string> = {
  in_process: '进程内受信任',
  wasm_sandbox: 'WASM 沙箱',
  container: '独立容器 gRPC',
};
const statuses = {
  pending_security_review: '待安全审查',
  security_reviewed: '待组织批准',
  approved: '已批准生效',
  rejected: '已驳回',
};
const pending = (r: Pick<Review, 'status'>) =>
  r.status === 'pending_security_review' || r.status === 'security_reviewed';
export const pendingPluginReviews = (rows: readonly Pick<Review, 'status'>[]) => rows.filter(pending).length;
function describe(m: Submission['manifest']) {
  const caps = (m['capabilities'] ?? []) as (string | { extensionPoint: string })[];
  const domains = (m['permissions'] as { outboundDomains?: string[] })?.outboundDomains;
  return (
    <>
      <div>
        {modes[String(m['runtimeMode'])]} ·{' '}
        {caps.map((c) => (typeof c === 'string' ? c : c.extensionPoint)).join('、') || '未声明能力'}
      </div>
      <small>出站白名单 · {domains?.join('、') || '无外连'}</small>
    </>
  );
}

export function AdminPluginsPage(props: AdminPluginsPageProps) {
  const { api, items = [], initialRequests = [], canRequest, canApprove, onNavigate, notify } = props;
  const [changed, update] = useState<Record<string, Installation>>({});
  const [submitted, add] = useState<Review[]>([]);
  useEffect(() => {
    update({});
    add([]);
  }, [props.items, props.initialRequests]);
  const [drawer, open] = useState<'catalog' | 'upload' | Installation>();
  const [catalog, setCatalog] = useState<Template[]>();
  const [remove, confirm] = useState<Installation>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const requests = [...submitted, ...initialRequests];
  const count = pendingPluginReviews(requests);
  useEffect(() => {
    if (drawer !== 'catalog' || !api) return;
    let active = true;
    setCatalog(undefined);
    void api
      .catalog()
      .then((rows) => {
        if (active) setCatalog(rows);
      })
      .catch((e) => {
        if (active) fail(String(e));
      });
    return () => {
      active = false;
    };
  }, [api, drawer]);
  async function perform(change: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await change();
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  function submit({ kind, manifest, source, artifactRef }: Submission) {
    if (!api) return;
    void perform(async () => {
      const request = await api.submit({ kind, manifest, source, artifactRef });
      add((old) => [request, ...old]);
      open(undefined);
      notify?.(
        request.status === 'pending_security_review'
          ? '已提交申请，等待安全管理员在收件箱完成独立审查'
          : '已提交申请，等待组织管理员批准',
      );
    });
  }
  function transition(item: Installation, action: Action) {
    if (!api) return;
    void perform(async () => {
      const result = await api.transition(item.id, action);
      update((old) => ({ ...old, [item.id]: { ...result, trustedPublisher: !!item.trustedPublisher } }));
      confirm(undefined);
      notify?.('插件状态已更新');
    });
  }
  const close = () => {
    open(undefined);
    fail('');
  };
  const message = error && <div role="alert">{error}</div>;
  return (
    <div data-testid="page-admin-plugins" className="ext-page">
      <header>
        <h1>扩展插件</h1>
        {canRequest && (
          <div>
            <Button
              onClick={() => {
                fail('');
                open('catalog');
              }}
            >
              <Package size={15} /> 插件目录
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                fail('');
                open('upload');
              }}
            >
              ＋ 上传插件
            </Button>
          </div>
        )}
      </header>
      <p className="ep-note">
        <Info size={16} />
        <span>
          管理 WASM 沙箱、独立容器 gRPC
          和受信任进程内插件。密钥仅保存接入网关引用名。新增权限须在收件箱完成独立安全审查和组织批准。
        </span>
      </p>
      {count > 0 && (
        <p>
          当前有 {count} 项插件申请待审批 ·{' '}
          <button className="ext-link" onClick={() => onNavigate?.('/todos')}>
            前往收件箱处理 ↗
          </button>
        </p>
      )}
      {!drawer && !remove && message}
      <h2>已安装插件</h2>
      <section className="ext-list">
        {!props.live &&
          XINGHE_INSTALLED_PLUGINS.map((p) => (
            <article key={p.id}>
              <b>{p.displayName}</b>
              {modes[p.runtimeMode]} · {p.version}
              <small>{p.deprecationNotice?.message}</small>
            </article>
          ))}
        {props.live && !items.length && <p>暂无已安装插件</p>}
        {items.map((row) => {
          const item = changed[row.id] ?? row;
          const builtIn = item.manifest['builtIn'] === true;
          const running = ['running', 'enabled'].includes(item.status);
          const removed = item.status === 'uninstalled';
          return (
            <article key={item.id}>
              <div>
                <b>
                  {typeof item.manifest['displayName'] === 'string' ? item.manifest['displayName'] : item.pluginName}
                </b>{' '}
                {builtIn && <span className="ext-tag">官方内置</span>}{' '}
                <span className={running ? 'ext-running' : ''}>
                  {removed ? '已卸载' : running ? '运行中' : '已停止'}
                </span>
                <div>
                  {item.publisher} · v{item.version} {item.trustedPublisher && '· 受信任发布者'}
                </div>
                {describe(item.manifest)}
                {item.deprecationNotice?.deprecated && (
                  <small>兼容性提醒 · {item.deprecationNotice.deprecationEndVersion}</small>
                )}
              </div>
              {!removed && (
                <div className="ext-actions">
                  <Button onClick={() => open(item)}>配置与权限点</Button>
                  {canApprove && (
                    <>
                      <Button disabled={busy} onClick={() => transition(item, running ? 'stop' : 'start')}>
                        {running ? '停止' : '启动'}
                      </Button>
                      {!builtIn && (
                        <>
                          {item.previousVersion && (
                            <Button disabled={busy} onClick={() => transition(item, 'rollback')}>
                              回滚至 {item.previousVersion}
                            </Button>
                          )}
                          <Button disabled={busy} onClick={() => confirm(item)}>
                            卸载
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>
      <h2>申请记录</h2>
      <section className="ext-list">
        {!props.live &&
          XINGHE_PLUGIN_REVIEW_REQUESTS.map((r) => (
            <article key={r.id}>
              {r.displayName} · {statuses[r.status]}
            </article>
          ))}
        {props.live && !requests.length && <p>暂无申请记录</p>}
        {requests.map((r) => (
          <article key={r.id}>
            <div>
              <b>
                {typeof r.manifest['displayName'] === 'string' ? r.manifest['displayName'] : r.pluginName} ·{' '}
                {r.targetVersion}
              </b>{' '}
              {statuses[r.status]}
              <div>
                申请人 · {r.requestedByName || (submitted.includes(r) ? '本人' : '未知成员')} ·{' '}
                {new Date(r.createdAt).toLocaleString()}
              </div>
              {r.securityReviewedBy && (
                <div>
                  安全审查 · {r.securityReviewedByName || '安全管理员'} {r.securityReviewNotes}
                </div>
              )}
              {r.approvedBy && (
                <div>
                  组织审批 · {r.approvedByName || '组织管理员'} {r.decisionReason}
                </div>
              )}
            </div>
            {pending(r) && (
              <button
                className="ext-link"
                onClick={() => onNavigate?.('/todos?proposal=plugin_review/' + encodeURIComponent(r.id))}
              >
                前往收件箱审批 ↗
              </button>
            )}
          </article>
        ))}
      </section>
      {typeof drawer === 'object' && <PluginConfigDrawer {...props} item={drawer} onClose={close} />}
      {typeof drawer === 'string' && (
        <SlideOverDrawer
          title={drawer === 'upload' ? '上传 / 提交插件申请' : '插件目录'}
          onClose={close}
          closeDisabled={busy}
          size="detail"
        >
          {message}
          {!api ? (
            <p>连接组织后可管理插件。</p>
          ) : drawer === 'upload' ? (
            <PluginUpload submit={submit} busy={busy} />
          ) : (
            <div className="ext-list">
              {!catalog && !error && <p>正在读取目录…</p>}
              {catalog?.map((entry) => {
                const m = entry.manifest;
                const requested = requests.some((r) => r.pluginName === m['name'] && pending(r));
                return (
                  <article key={String(m['name'])}>
                    <div>
                      <b>
                        {String(m['displayName'])} · {String(m['version'])}
                      </b>
                      <p>{entry.description}</p>
                      {describe(m)}
                    </div>
                    {entry.installed ? (
                      '已安装'
                    ) : m['builtIn'] ? (
                      '已卸载'
                    ) : requested ? (
                      '待审批'
                    ) : (
                      <Button disabled={busy} onClick={() => submit(entry)}>
                        申请安装
                      </Button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </SlideOverDrawer>
      )}
      {remove && (
        <ConfirmDialog
          title="卸载扩展插件"
          confirmLabel="确认卸载"
          danger
          closeDisabled={busy}
          onClose={() => {
            confirm(undefined);
            fail('');
          }}
          onConfirm={() => transition(remove, 'uninstall')}
        >
          卸载后将停止插件服务，业务数据默认保留。{message}
        </ConfirmDialog>
      )}
    </div>
  );
}
