import connectorsCss from './Connectors.module.css';
import { PageHeader, Alert, FormError, Button, Plus, Plug, ShieldCheck, Drawer, ConfirmDialog } from '@fasrun/ui';
import { useState } from 'react';
import { useManagementPage, type PageProps } from './management-page.js';
import { ClientForm, groups } from './ConnectorForms.js';
import { PlatformIcon } from './PlatformIcon.js';
import { XINGHE_MCP_CLIENTS, XINGHE_ORG_MAIN_ID } from './xinghe-connect-data.js';
import type { McpClientView as Client } from './types.js';
export interface OpenAccessProps extends PageProps {
  readonly mcpClients?: readonly Client[];
  readonly onRegisterMcpClient?: (client: Client) => void | Promise<void>;
  readonly onToggleMcpClient?: (id: string, enabled: boolean) => void | Promise<void>;
}
export function OpenAccessPage(props: OpenAccessProps) {
  return <AccessWorkspace key={props.orgId ?? 'preview'} {...props} />;
}
function AccessWorkspace(props: OpenAccessProps) {
  const { msg, toolbar, chrome, overlay, open, stamp, error, copy, save, busy, status, matches, reset } =
    useManagementPage<'client' | { toggle: string; enabled: boolean }>(props, '搜索客户端名称、ID 或权限范围…', [
      'all',
      'enabled',
      'disabled',
    ]);
  const preview = props.mcpClients === undefined && !props.orgId;
  const [localClients, setLocalClients] = useState<readonly Client[]>(XINGHE_MCP_CLIENTS);
  const clients = props.mcpClients ?? (preview ? localClients : []);
  const client =
    overlay && typeof overlay === 'object' && 'toggle' in overlay
      ? clients.find((c) => c.id === overlay.toggle && c.enabled === overlay.enabled)
      : undefined;
  const list = clients.filter(
    (c) =>
      (status === 'all' || status === (c.enabled ? 'enabled' : 'disabled')) &&
      matches([c.name, c.clientId, ...c.allowedScopes, ...c.allowedGroups.map((g) => msg(groups[g]))].join(' ')),
  );

  return (
    <div className={['c9', connectorsCss['page']].join(' ')} data-testid="page-admin-open-access">
      {chrome}
      <PageHeader
        level={1}
        title={msg('开放接入')}
        badge={
          <>
            <span className="page-icon-badge">
              <Plug size={20} />
            </span>
          </>
        }
        subtitle={msg('管理 Claude Code、Cursor、Codex 等开发工具的 MCP 客户端白名单和工具分组。')}
        actions={
          <>
            <div className="page-actions" data-fasrun-page-actions="">
              {' '}
              <Button
                variant="primary"
                embedded
                className="btn btn-primary"
                type="button"
                disabled={busy || (!preview && !props.onRegisterMcpClient)}
                onClick={() => open('client')}
              >
                <Plus size={15} />
                {msg('预登记客户端')}
              </Button>
            </div>
          </>
        }
      />
      <div className="c9-workspace">
        {toolbar}
        <div className="workspace-body" data-testid="c9-mcp-clients">
          <Alert className="policy-banner security" density="compact" tone="info">
            <span className="policy-banner-left">
              <ShieldCheck size={16} />
              {msg('仅已启用的预登记客户端可申请短时 MCP 令牌，权限受服务端分组和授权范围约束。')}
            </span>
            <span>
              {msg('已启用')} {clients.filter((c) => c.enabled).length} / {clients.length}
            </span>
          </Alert>
          {!list.length ? (
            <div className="empty-state">
              <strong>{msg(clients.length ? '未找到匹配的 MCP 客户端' : '暂无预登记客户端。')}</strong>
              {!!clients.length && (
                <Button variant="rimless" embedded className="btn btn-secondary" onClick={reset}>
                  {msg('重置筛选条件')}
                </Button>
              )}
            </div>
          ) : (
            <div className="item-list">
              {list.map((c) => (
                <article
                  key={c.id}
                  data-testid={'c9-mcp-row-' + c.clientId}
                  className={'connector-card' + (c.enabled ? '' : ' disabled-card')}
                >
                  <div className="connector-main">
                    <PlatformIcon size={42} provider={c.enabled ? 'mcp' : 'mcp-disabled'} />
                    <div className="connector-info">
                      <div className="connector-row-1">
                        <span className="connector-name">{c.name}</span>
                        <span
                          data-testid={'c9-mcp-status-' + c.clientId}
                          className={'status-badge ' + (c.enabled ? 'healthy' : 'disabled')}
                        >
                          <span className="pulse-dot" />
                          {msg(c.enabled ? '已启用' : '已停用 · 一律拒签令牌')}
                        </span>
                      </div>
                      <span className="connector-summary">{c.description}</span>
                      <div className="connector-meta-row">
                        {copy(c.clientId)}
                        <span className="scope-list">
                          {[...c.allowedScopes, ...c.allowedGroups.map((g) => msg(groups[g]))].map((s) => (
                            <span className="scope-chip" key={s}>
                              {s}
                            </span>
                          ))}
                        </span>
                        <span className="meta-tag">
                          {msg('最近使用')} · {stamp(c.lastUsedAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="connector-actions">
                    <Button
                      variant="rimless"
                      embedded
                      className={'btn btn-sm ' + (c.enabled ? 'btn-danger-outline' : 'btn-secondary')}
                      type="button"
                      data-testid={'c9-mcp-toggle-' + c.clientId}
                      disabled={busy || (!preview && !props.onToggleMcpClient)}
                      onClick={() => open({ toggle: c.id, enabled: c.enabled })}
                    >
                      {msg(c.enabled ? '停用客户端' : '重新启用')}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
      {overlay === 'client' && (
        <Drawer
          mask
          footer={null}
          size="md"
          testId="c9-client-drawer"
          title={msg('预登记 MCP 客户端')}
          subtitle={msg('加入白名单后，客户端方可按最小权限申请短时令牌。')}
          onClose={() => open()}
        >
          <ClientForm
            close={() => open()}
            busy={busy}
            error={error}
            clients={clients}
            submit={(draft) =>
              void save(() => {
                const created: Client = {
                  ...draft,
                  id: 'mcp_' + Date.now().toString(36),
                  orgId: props.orgId ?? XINGHE_ORG_MAIN_ID,
                  enabled: true,
                  lastUsedAt: null,
                };
                if (props.onRegisterMcpClient) return props.onRegisterMcpClient(created);
                if (!preview) throw Error(msg('当前不可登记'));
                setLocalClients((prev) => [created, ...prev]);
              }, msg('客户端已登记'))
            }
          />
        </Drawer>
      )}
      {client && (
        <ConfirmDialog
          danger={client.enabled}
          testId={client.enabled ? 'c9-disable' : 'c9-enable'}
          title={msg(client.enabled ? '停用客户端' : '重新启用')}
          confirmLabel={msg(busy ? '处理中…' : client.enabled ? '确认停用并拒签' : '确认启用')}
          onClose={() => open()}
          onConfirm={() =>
            void save(
              () => {
                if (props.onToggleMcpClient) return props.onToggleMcpClient(client.id, !client.enabled);
                if (!preview) throw Error(msg('当前不可登记'));
                setLocalClients((prev) =>
                  prev.map((row) => (row.id === client.id ? { ...row, enabled: !row.enabled } : row)),
                );
              },
              msg(client.enabled ? '客户端已停用' : '客户端已启用'),
            )
          }
        >
          <p>
            <strong>{client.name}</strong> · {client.clientId}
          </p>
          <p>
            {msg(client.enabled ? '停用后将拒绝为此客户端签发新令牌。' : '启用后，此客户端可在授权范围内申请令牌。')}
          </p>
          {error && <FormError as="p">{error}</FormError>}
        </ConfirmDialog>
      )}
    </div>
  );
}
