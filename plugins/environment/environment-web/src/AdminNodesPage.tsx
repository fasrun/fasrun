import sheet from './AdminNodesPage.module.css';
import {
  Stack,
  Button,
  Input,
  AlertTriangle,
  SectionCard,
  StatStrip,
  MetricCard,
  StatusBadge,
  type FasrunTone,
  CheckCircle2,
  Server,
  ShieldCheck,
  TabBar,
  TabularNumber,
} from '@fasrun/ui';
// C3 Machine & Execution Nodes Management Page (SF-7 T009, D-8, 1.6 Figma 机器与执行节点, TC-UI-004).
import { belowRecommended } from '@fasrun/plugin-environment-common';
import { UpgradeGuide } from './UpgradeGuide.js';
import { useMemo, useState } from 'react';
import type { EnvironmentNodesStateSnapshot, ManagedNodeStatus } from './types.js';

type NodeTabFilter = 'all' | 'active' | 'attention' | 'revoked';

export interface AdminNodesPageProps {
  readonly onNavigate?: (path: string) => void;
  readonly state: EnvironmentNodesStateSnapshot;
}

const NODE_STATUS_META = {
  online: { label: '在线空闲', tone: 'success' },
  busy: { label: '执行繁忙', tone: 'primary' },
  offline: { label: '已离线', tone: 'warning' },
  incompatible: { label: '版本不兼容', tone: 'danger' },
  revoked: { label: '证书已吊销', tone: 'neutral' },
} as const satisfies Record<ManagedNodeStatus, { label: string; tone: FasrunTone }>;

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
    <div data-testid="page-admin-nodes" className={sheet['page-admin-nodes']}>
      <header className={sheet['header']}>
        <div className={sheet['heading']}>
          <h1 className={sheet['title']}>机器与执行节点</h1>
          {onNavigate && (
            <Button variant="ghost" onClick={() => onNavigate('/machines')}>
              前往工作台执行节点 →
            </Button>
          )}
        </div>
        <p className={sheet['description']}>
          治理视角：版本准入基线、离线/不兼容告警与证书吊销核查；日常接入机器与实时运行请前往工作台执行节点
        </p>
        <p className={sheet['scope']}>
          统计口径：当前范围（{state.orgName} · {state.teamName}）内已接入的成员机器与共享节点；支持版本范围{' '}
          <TabularNumber
            value={`${state.versionPolicy.minSupportedVersion} ~ ${state.versionPolicy.maxSupportedVersion}`}
          />
        </p>
      </header>

      <StatStrip>
        <MetricCard
          label="在线 / 繁忙节点"
          testId="nodes-kpi-active"
          value={activeNodes.length}
          hint="mTLS 双向流心跳正常"
        />
        <MetricCard
          label="并发槽位占用"
          testId="nodes-kpi-slots"
          value={`${totalUsedSlots} / ${totalCapacitySlots}`}
          hint="当前可用并发执行槽位"
        />
        <MetricCard
          label="离线 / 版本不兼容"
          testId="nodes-kpi-attention"
          value={attentionNodes.length}
          hint="不兼容节点自动阻断派发"
        />
        <MetricCard
          label="已吊销节点"
          testId="nodes-kpi-revoked"
          value={revokedNodes.length}
          hint="mTLS 客户端证书已吊销"
        />
      </StatStrip>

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
      <Stack gap="3">
        <Input
          type="search"
          aria-label="搜索节点"
          placeholder="搜索节点编号或主机名"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {visibleNodes.length === 0 ? (
          <SectionCard title="暂无节点">
            <p className={sheet['scope']}>当前筛选条件下没有执行节点。</p>
          </SectionCard>
        ) : (
          visibleNodes.map((node) => {
            const statusMeta = NODE_STATUS_META[node.status];
            const code = node.nodeCode;
            const name = [code, node.hostname].filter(Boolean).join(' · ');
            const slotPct = Math.min(100, Math.round((node.activeSlots / Math.max(1, node.maxSlots)) * 100));
            return (
              <SectionCard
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
                  <div className={sheet['badges']}>
                    <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                    <StatusBadge tone={node.compatible ? 'success' : 'danger'}>
                      {node.compatible ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={12} aria-hidden="true" />
                      )}
                      <span>
                        v<TabularNumber value={node.version} /> · {node.compatible ? '版本兼容' : '不兼容需升级'}
                      </span>
                    </StatusBadge>
                  </div>
                }
              >
                <div className={sheet['details']}>
                  <div className={sheet['properties']}>
                    <div className={sheet['property']}>
                      <span className={sheet['propertyLabel']}>模型调用方式</span>
                      <span className={sheet['callMode']}>
                        {node.callMode === 'personal_subscription'
                          ? '个人订阅（凭据不离开本机，不计金额）'
                          : '团队 API 预算（受团队额度管控）'}
                      </span>
                    </div>

                    <Stack gap="1">
                      <span className={sheet['propertyLabel']}>
                        并发槽位：
                        <TabularNumber value={`${node.activeSlots} / ${node.maxSlots}`} />
                      </span>
                      <div className={sheet['slotTrack']}>
                        <div className={sheet['slotUsage']} style={{ width: `${slotPct}%` }} />
                      </div>
                    </Stack>

                    <div className={sheet['property']}>
                      <span className={sheet['propertyLabel']}>mTLS 证书与遥测缓存</span>
                      <span className={sheet['certificate']}>
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>有效期：{node.mtlsCertExpiresAt}</span>
                        {node.offlineSpoolPendingCount !== null && node.offlineSpoolPendingCount > 0 ? (
                          <span className={sheet['warning']}>
                            · 离线待补发 <TabularNumber value={node.offlineSpoolPendingCount} /> 条
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <div className={sheet['property']}>
                      <span className={sheet['propertyLabel']}>最近心跳</span>
                      <span className={sheet['heartbeat']}>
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
                      className={sheet['upgradeHint']}
                    >
                      {node.upgradeHint || '请升级节点到推荐版本'}
                      <UpgradeGuide address={state.controlPlane} />
                    </div>
                  ) : null}
                </div>
              </SectionCard>
            );
          })
        )}
      </Stack>
    </div>
  );
}
