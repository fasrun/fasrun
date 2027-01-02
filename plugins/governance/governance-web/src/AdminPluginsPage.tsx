import sheet from './AdminPluginsPage.module.css';
import type { SyncResult } from './PluginSync.js';
import { PluginTable, PluginMeta, PluginIcon, manifestMeta } from './PluginTable.js';
import type { SecretActions } from './PluginSecretField.js';
import { useEffect, useState, useMemo } from 'react';
import { PageHeader, FormError, Button, Check, Inbox, ConfirmDialog, Alert, TabBar, Drawer } from '@fasrun/ui';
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
  teamScope?: string;
  canEditTeam?: boolean;
  permissions?: ReadonlySet<string>;
  orgId?: string;
  teams?: readonly { teamId: string; name: string }[];
  canRequest?: boolean;
  canApprove?: boolean;
  syncTeams?: readonly { teamId: string; name: string }[];
  canSecurityReview?: boolean;
  items?: readonly Installation[];
  initialRequests?: readonly Review[];
  notify?: (message: string) => void;
  onNavigate?: (path: string) => void;
  api?: SecretActions & {
    sync?: (id: string, scope: { teamId?: string; projectId?: string }) => Promise<SyncResult>;
    test?: (
      id: string,
      scope: { teamId?: string; projectId?: string },
    ) => Promise<{
      ok: boolean;
      latencyMs: number;
      summary: string;
      samples?: string[];
      fieldNames?: string[];
      matchedTeam?: { name: string; key: string };
    }>;
    catalog: () => Promise<Template[]>;
    submit: (input: Submission) => Promise<Review>;
    transition: (id: string, action: Action) => Promise<Installation>;
    config: (id: string, query: URLSearchParams) => Promise<ConfigResult>;
    save: (id: string, body: UpsertPluginConfigInput) => Promise<unknown>;
  };
}
const noItems: readonly Installation[] = [];
const statuses = {
  pending_security_review: '待安全审查',
  security_reviewed: '待组织批准',
  approved: '已批准生效',
  rejected: '已驳回',
};
const pending = (r: Pick<Review, 'status'>) =>
  r.status === 'pending_security_review' || r.status === 'security_reviewed';
export const pendingPluginReviews = (rows: readonly Pick<Review, 'status'>[]) => rows.filter(pending).length;
const kinds = { install: '安装申请', upgrade: '升级申请', disable: '停用申请', uninstall: '卸载申请' };
function ReviewProgress({ request: r }: { request: Review }) {
  const rejected = r.status === 'rejected';
  const approved = r.status === 'approved';
  const failedReview = rejected && !r.approvedBy && r.requiresSecurityReview;
  const first = !r.requiresSecurityReview
    ? 'skipped'
    : failedReview
      ? 'failed'
      : r.status === 'pending_security_review'
        ? 'current'
        : 'done';
  const second = approved
    ? 'done'
    : rejected && !failedReview
      ? 'failed'
      : r.status === 'security_reviewed'
        ? 'current'
        : 'waiting';
  return (
    <div className="ext-progress">
      <span data-step={first}>
        <i>{first === 'done' ? <Check size={12} /> : '1'}</i>独立安全审查{first === 'skipped' && '（免审）'}
      </span>
      <span data-step={second}>
        <i>{approved ? <Check size={12} /> : '2'}</i>组织批准
      </span>
    </div>
  );
}
export function AdminPluginsPage(props: AdminPluginsPageProps) {
  const { api, items = noItems, initialRequests = [], canRequest, canApprove, onNavigate, notify } = props;
  const [changed, update] = useState<Record<string, Installation>>({});
  const [submitted, add] = useState<Review[]>([]);
  useEffect(() => {
    update({});
    add([]);
  }, [props.items, props.initialRequests]);
  const [drawer, open] = useState<'upload' | Installation>();
  const [tab, setTab] = useState<'installed' | 'catalog' | 'records'>('installed');
  const [revision, refresh] = useState(0);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRetry, refetch] = useState(0);
  const current = useMemo(() => items.map((row) => changed[row.id] ?? row), [items, changed]);
  const [catalog, setCatalog] = useState<Template[]>();
  const [remove, confirm] = useState<Installation>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const requests = [...submitted, ...initialRequests];
  const count = pendingPluginReviews(requests);
  useEffect(() => {
    setCatalogError('');
    setCatalog(undefined);
    if (!api || props.teamScope) return;
    let active = true;
    void api
      .catalog()
      .then((rows) => {
        if (active) setCatalog(rows);
      })
      .catch((e) => {
        if (active) setCatalogError(String(e));
      });
    return () => {
      active = false;
    };
  }, [api, catalogRetry]);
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
      setTab('records');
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
    if (typeof drawer === 'object') refresh((n) => n + 1);
    open(undefined);
    fail('');
  };
  const catalogList = (
    <div className="ext-catalog">
      {!api ? (
        <p>连接组织后可查看插件目录。</p>
      ) : catalogError ? (
        <FormError as="p">
          目录读取失败 · {catalogError}{' '}
          <Button variant="rimless" embedded className="ext-link" onClick={() => refetch((n) => n + 1)}>
            重试
          </Button>
        </FormError>
      ) : !catalog ? (
        <p>正在读取目录…</p>
      ) : !catalog.length ? (
        <p>暂无可安装插件</p>
      ) : null}
      {catalog?.map((entry) => {
        const m = entry.manifest;
        const installation = current.find((p) => p.pluginName === m['name']);
        const requested = requests.some((r) => r.pluginName === m['name'] && pending(r));
        const installed = installation ? installation.status !== 'uninstalled' : entry.installed;
        const name = String(m['name']);
        return (
          <article key={name}>
            <div className="ext-body">
              <PluginIcon name={name} />
              <div className="ext-info">
                <h3>{typeof m['displayName'] === 'string' ? m['displayName'] : name}</h3>
                <div className="ext-title">
                  {typeof m['publisher'] === 'string' && m['publisher']}
                  <code>v{String(m['version'])}</code>
                </div>
              </div>
            </div>
            <p>{entry.description}</p>
            <PluginMeta {...manifestMeta(m)} />
            <footer>
              {installed ? (
                <span className="ext-running">
                  <Check size={14} /> 已安装
                </span>
              ) : m['builtIn'] ? (
                '已卸载'
              ) : requested ? (
                <span className="ext-needs_config">待审批</span>
              ) : !canRequest ? (
                '未安装'
              ) : (
                <>
                  <span>需安全审查</span>
                  <Button variant="primary" size="sm" disabled={busy} onClick={() => submit(entry)}>
                    申请安装
                  </Button>
                </>
              )}
            </footer>
          </article>
        );
      })}
    </div>
  );
  const tabs = [
    {
      key: 'installed',
      label: '已安装插件',
      badgeCount: props.live
        ? current.filter((i) => i.status !== 'uninstalled').length
        : XINGHE_INSTALLED_PLUGINS.length,
    },
    { key: 'catalog', label: '插件目录', ...(catalog ? { badgeCount: catalog.length } : {}) },
    {
      key: 'records',
      label: '申请与审批记录',
      badgeCount: props.live ? requests.length : XINGHE_PLUGIN_REVIEW_REQUESTS.length,
    },
  ];
  const message = error && <FormError as="div">{error}</FormError>;
  return (
    <div data-testid="page-admin-plugins" className="ext-page">
      <PageHeader
        level={1}
        title="扩展插件"
        actions={
          <>
            {canRequest && !props.teamScope && (
              <Button
                className={sheet['button']}
                variant="primary"
                onClick={() => {
                  fail('');
                  open('upload');
                }}
              >
                上传插件
              </Button>
            )}
          </>
        }
      />
      <Alert className="ep-note">
        <span>
          管理 WASM 沙箱、独立容器 gRPC
          和受信任进程内插件。密钥仅保存接入网关引用名。新增权限须在收件箱完成独立安全审查和组织批准。
        </span>
      </Alert>
      {count > 0 && (
        <p>
          当前有 {count} 项插件申请待审批 ·{' '}
          <Button variant="rimless" embedded className="ext-link" onClick={() => onNavigate?.('/todos')}>
            前往收件箱处理 ↗
          </Button>
        </p>
      )}
      {!drawer && !remove && message}
      <TabBar
        className="ext-tabs"
        label="扩展插件视图"
        tabs={props.teamScope ? tabs.slice(0, 1) : tabs}
        activeKey={tab}
        onSelect={(key) => {
          if (key === 'catalog' || key === 'records' || key === 'installed') setTab(key);
        }}
      />
      <div className="ext-installed" hidden={tab !== 'installed'}>
        <PluginTable
          live={!!props.live}
          api={api}
          items={current}
          canApprove={!props.teamScope && !!canApprove}
          syncTeams={props.syncTeams}
          busy={busy}
          revision={revision}
          open={open}
          transition={transition}
          confirm={confirm}
        />
      </div>
      {tab === 'catalog' && catalogList}
      {tab === 'records' && (
        <section className="ext-records">
          {!props.live &&
            XINGHE_PLUGIN_REVIEW_REQUESTS.map((r) => (
              <article key={r.id}>
                <div className="ext-info">
                  <div className="ext-title">
                    <code>{r.id}</code>
                    <span className="ext-tag">{kinds[r.action]}</span>
                    <h3>{r.displayName}</h3>
                    <code>v{r.targetVersion}</code>
                    <span className="ext-status">{statuses[r.status]}</span>
                  </div>
                  <p>
                    申请人 · {r.requestedBy} · {r.requestedAt}
                  </p>
                </div>
              </article>
            ))}
          {props.live && !requests.length && (
            <div className="ext-empty">
              <Inbox size={24} />
              <strong>暂无申请记录</strong>
              <span>提交插件安装或升级申请后，可在此查看安全审查与组织批准进度。</span>
            </div>
          )}
          {requests.map((r) => {
            const meta = manifestMeta(r.manifest);
            const permissions = [
              ...new Set([
                ...meta.caps,
                ...(r.permissionDiff?.addedPermissionPoints ?? []),
                ...(r.permissionDiff?.addedPlatformServices ?? []),
              ]),
            ];
            return (
              <article key={r.id}>
                <div className="ext-info">
                  <div className="ext-title">
                    <code>{r.reviewCode || r.id}</code>
                    <span className="ext-tag">{kinds[r.kind]}</span>
                    <h3>{typeof r.manifest['displayName'] === 'string' ? r.manifest['displayName'] : r.pluginName}</h3>
                    <code>v{r.targetVersion}</code>
                    <span className="ext-status" data-review={r.status}>
                      {statuses[r.status]}
                    </span>
                  </div>
                  <p>申请人 · {r.requestedByName || (submitted.includes(r) ? '本人' : '未知成员')}</p>
                  {r.securityReviewedBy && (
                    <p>
                      安全审查 · {r.securityReviewedByName || '安全管理员'} {r.securityReviewNotes}
                    </p>
                  )}
                  {(r.approvedBy || r.decisionReason) && (
                    <p>
                      组织审批 · {r.approvedByName || '组织管理员'} {r.decisionReason}
                    </p>
                  )}
                  <div className="ext-meta">
                    {permissions.length > 0 && (
                      <>
                        涉及权限
                        {permissions.map((v) => (
                          <code key={v}>{v}</code>
                        ))}
                      </>
                    )}
                    {meta.domains.length > 0 && (
                      <>
                        出站域名
                        {meta.domains.map((v) => (
                          <code key={v}>{v}</code>
                        ))}
                      </>
                    )}
                  </div>
                </div>
                <div className="ext-tracking">
                  <ReviewProgress request={r} />
                  <div>
                    <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
                    {pending(r) && (
                      <Button
                        variant="rimless"
                        embedded
                        className="ext-link"
                        onClick={() => onNavigate?.('/todos?proposal=plugin_review/' + encodeURIComponent(r.id))}
                      >
                        前往收件箱审批 ↗
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
      {typeof drawer === 'object' && <PluginConfigDrawer {...props} item={drawer} onClose={close} />}
      {drawer === 'upload' && (
        <Drawer mask footer={null} title="上传 / 提交插件申请" onClose={close} closeDisabled={busy} size="detail">
          {message}
          {!api ? <p>连接组织后可管理插件。</p> : <PluginUpload submit={submit} busy={busy} />}
        </Drawer>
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
