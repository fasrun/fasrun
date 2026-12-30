// C3 Machine & Execution Nodes Management Page (SF-7 T009, D-8, 1.6 Figma 机器与执行节点, TC-UI-004).
import { belowRecommended } from '@fasrun/plugin-environment-common';
import { UpgradeGuide } from './UpgradeGuide.js';
import { useMemo, useState } from 'react';
import {
  Button,
  Input,
  AlertTriangle,
  Card,
  CheckCircle2,
  Server,
  ShieldCheck,
  TabBar,
  TabularNumber,
} from '@fasrun/ui';
import type { EnvironmentNodesStateSnapshot, ManagedNodeStatus } from './types.js';

type NodeTabFilter = 'all' | 'active' | 'attention' | 'revoked';

export interface AdminNodesPageProps {
  readonly onNavigate?: (path: string) => void;
  readonly state: EnvironmentNodesStateSnapshot;
}

const NODE_STATUS_META: Readonly<
  Record<ManagedNodeStatus, { readonly label: string; readonly bg: string; readonly color: string }>
> = {
  online: { label: '在线空闲', bg: 'var(--fasrun-color-success-bg)', color: 'var(--fasrun-color-success)' },
  busy: { label: '执行繁忙', bg: 'var(--fasrun-color-info-bg)', color: 'var(--fasrun-color-info)' },
  offline: { label: '已离线', bg: 'var(--fasrun-color-warning-bg)', color: 'var(--fasrun-color-warning)' },
  incompatible: { label: '版本不兼容', bg: 'var(--fasrun-color-danger-bg)', color: 'var(--fasrun-color-danger)' },
  revoked: { label: '证书已吊销', bg: 'var(--fasrun-color-cancelled-bg)', color: 'var(--fasrun-color-cancelled)' },
};

export function AdminNodesPage({ onNavigate, state }: AdminNodesPageProps) {
  const [activeTab, setActiveTab] = useState<NodeTabFilter>('all');

  const activeNodes = useMemo(
    () => state.nodes.filter((n) => n.status === 'online' || n.status === 'busy'),
    [state.nodes],
  );
  const attentionNodes = useMemo(
    () =>
      state.nodes.filter(
        (n) =>
          n.status === 'offline' ||
          n.status === 'incompatible' ||
          (n.status !== 'revoked' && belowRecommended(n.version, state.versionPolicy.recommendedVersion)),
      ),
    [state.nodes, state.versionPolicy.recommendedVersion],
  );
  const revokedNodes = useMemo(() => state.nodes.filter((n) => n.status === 'revoked'), [state.nodes]);

  const [query, setQuery] = useState('');
  const filteredNodes = useMemo(() => {
    if (activeTab === 'active') return activeNodes;
    if (activeTab === 'attention') return attentionNodes;
    if (activeTab === 'revoked') return revokedNodes;
    return state.nodes;
  }, [activeTab, activeNodes, attentionNodes, revokedNodes, state.nodes]);
  const visibleNodes = filteredNodes.filter((n) =>
    [n.nodeId, n.nodeCode, n.hostname].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase())),
  );

  const totalUsedSlots = activeNodes.reduce((sum, n) => sum + n.activeSlots, 0);
  const totalCapacitySlots = activeNodes.reduce((sum, n) => sum + n.maxSlots, 0);

  return (
    <div
      data-testid="page-admin-nodes"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--fasrun-space-4)', minWidth: 0 }}
    >
      <header style={{ display: 'grid', gap: '4px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--fasrun-space-2)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
            机器与执行节点
          </h1>
          {onNavigate && (
            <Button variant="ghost" onClick={() => onNavigate('/machines')}>
              前往工作台执行节点 →
            </Button>
          )}
        </div>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          治理视角：版本准入基线、离线/不兼容告警与证书吊销核查；日常接入机器与实时运行请前往工作台执行节点
        </p>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          统计口径：当前范围（{state.orgName} · {state.teamName}）内已接入的成员机器与共享节点；支持版本范围{' '}
          <TabularNumber
            value={`${state.versionPolicy.minSupportedVersion} ~ ${state.versionPolicy.maxSupportedVersion}`}
          />
        </p>
      </header>

      {/* Summary KPI Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="在线 / 繁忙节点" testId="nodes-kpi-active">
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--fasrun-color-success)' }}>
            <TabularNumber value={activeNodes.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>mTLS 双向流心跳正常</div>
        </Card>
        <Card title="并发槽位占用" testId="nodes-kpi-slots">
          <div style={{ fontSize: '26px', fontWeight: 700 }}>
            <TabularNumber value={`${totalUsedSlots} / ${totalCapacitySlots}`} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>当前可用并发执行槽位</div>
        </Card>
        <Card title="离线 / 版本不兼容" testId="nodes-kpi-attention">
          <div
            style={{
              fontSize: '26px',
              fontWeight: 700,
              color: attentionNodes.length > 0 ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-success)',
            }}
          >
            <TabularNumber value={attentionNodes.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>不兼容节点自动阻断派发</div>
        </Card>
        <Card title="已吊销节点" testId="nodes-kpi-revoked">
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--fasrun-color-text-secondary)' }}>
            <TabularNumber value={revokedNodes.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>mTLS 客户端证书已吊销</div>
        </Card>
      </div>

      <TabBar
        label="执行节点状态筛选"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as NodeTabFilter)}
        tabs={[
          { key: 'all', label: '全部节点', badgeCount: state.nodes.length },
          { key: 'active', label: '在线与繁忙', badgeCount: activeNodes.length },
          { key: 'attention', label: '离线与不兼容', badgeCount: attentionNodes.length },
          { key: 'revoked', label: '已吊销', badgeCount: revokedNodes.length },
        ]}
      />

      {/* Node Pool List */}
      <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
        <Input
          type="search"
          aria-label="搜索节点"
          placeholder="搜索节点编号或主机名"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {visibleNodes.length === 0 ? (
          <Card title="暂无节点">
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
              当前筛选条件下没有执行节点。
            </p>
          </Card>
        ) : (
          visibleNodes.map((node) => {
            const statusMeta = NODE_STATUS_META[node.status];
            const code = node.nodeCode;
            const name = [code, node.hostname].filter(Boolean).join(' · ');
            const slotPct = Math.min(100, Math.round((node.activeSlots / Math.max(1, node.maxSlots)) * 100));
            return (
              <Card
                key={node.nodeId}
                testId={`admin-node-card-${node.hostname}`}
                title={
                  code && onNavigate ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onNavigate('/machines?node=' + encodeURIComponent(code))}
                    >
                      {name} ↗
                    </Button>
                  ) : (
                    name
                  )
                }
                subtitle={`机器签发：${node.ownerName} · 绑定团队：${node.teamNames.join('、')} · 架构：${node.osArch}`}
                actions={
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        padding: '3px 9px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: statusMeta.bg,
                        color: statusMeta.color,
                      }}
                    >
                      {statusMeta.label}
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '12px',
                        fontWeight: 600,
                        padding: '3px 9px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: node.compatible
                          ? 'var(--fasrun-color-success-bg)'
                          : 'var(--fasrun-color-danger-bg)',
                        color: node.compatible ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-danger)',
                      }}
                    >
                      {node.compatible ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={12} aria-hidden="true" />
                      )}
                      <span>
                        v<TabularNumber value={node.version} /> · {node.compatible ? '版本兼容' : '不兼容需升级'}
                      </span>
                    </span>
                  </div>
                }
              >
                <div style={{ display: 'grid', gap: '10px' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                      gap: '10px',
                      fontSize: '12px',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '3px' }}>
                      <span style={{ color: 'var(--fasrun-color-text-muted)' }}>模型调用方式</span>
                      <span style={{ fontWeight: 600, color: 'var(--fasrun-color-text-primary)' }}>
                        {node.callMode === 'personal_subscription'
                          ? '个人订阅（凭据不离开本机，不计金额）'
                          : '团队 API 预算（受团队额度管控）'}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gap: '4px' }}>
                      <span style={{ color: 'var(--fasrun-color-text-muted)' }}>
                        并发槽位：
                        <TabularNumber value={`${node.activeSlots} / ${node.maxSlots}`} />
                      </span>
                      <div
                        style={{
                          height: '7px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: 'var(--fasrun-color-surface-elevated)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${slotPct}%`,
                            height: '100%',
                            backgroundColor: 'var(--fasrun-color-accent)',
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '3px' }}>
                      <span style={{ color: 'var(--fasrun-color-text-muted)' }}>mTLS 证书与遥测缓存</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          color: 'var(--fasrun-color-text-secondary)',
                        }}
                      >
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>有效期：{node.mtlsCertExpiresAt}</span>
                        {node.offlineSpoolPendingCount !== null && node.offlineSpoolPendingCount > 0 ? (
                          <span style={{ color: 'var(--fasrun-color-warning)', fontWeight: 600 }}>
                            · 离线待补发 <TabularNumber value={node.offlineSpoolPendingCount} /> 条
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gap: '3px' }}>
                      <span style={{ color: 'var(--fasrun-color-text-muted)' }}>最近心跳</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Server size={12} aria-hidden="true" />
                        <TabularNumber value={node.lastHeartbeatAt} />
                      </span>
                    </div>
                  </div>

                  {node.status !== 'revoked' &&
                  (node.upgradeHint ||
                    node.status === 'incompatible' ||
                    belowRecommended(node.version, state.versionPolicy.recommendedVersion)) ? (
                    <div
                      role="alert"
                      data-testid={`node-upgrade-hint-${node.hostname}`}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 'var(--fasrun-radius, 3px)',
                        backgroundColor: 'var(--fasrun-color-danger-bg)',
                        color: 'var(--fasrun-color-danger)',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      {node.upgradeHint || '请升级节点到推荐版本'}
                      <UpgradeGuide address={state.controlPlane} />
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
