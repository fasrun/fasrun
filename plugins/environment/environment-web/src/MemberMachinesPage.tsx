// B11 Execution Machines (Member Perspective) — strictly manages ONLY the current member's own machines (SF-8 T010, D-9, R-entry-009, TC-UI-005).
import { useState } from 'react';
import { Button, Card, CostDisplay, Server, ShieldCheck, TabularNumber, Terminal } from '@fasrun/ui';
import type { ManagedNodeItem } from './types.js';

export interface MemberMachineItem {
  readonly nodeId: string;
  readonly hostname: string;
  readonly ownerName: string;
  readonly upgradeHint?: string;
  readonly osArch: string;
  readonly status: ManagedNodeItem['status'];
  readonly version: string;
  readonly servedTeams: readonly string[];
  readonly enabledCallModes: readonly ('personal_subscription' | 'team_api')[];
  readonly mtlsCertExpiresAt: string;
}

export interface MemberMachinesPageProps {
  readonly statusSummary?: string;
  readonly orgName: string;
  readonly memberDisplayName: string;
  readonly availableTeams: readonly string[];
  readonly machines: readonly MemberMachineItem[];
  readonly onUpdateMachine?: (
    nodeId: string,
    patch: {
      readonly servedTeams: readonly string[];
      readonly enabledCallModes: readonly ('personal_subscription' | 'team_api')[];
    },
  ) => void;
}

export const XINGHE_MEMBER_OWNED_MACHINES: readonly MemberMachineItem[] = [
  {
    nodeId: 'mch_01J0XINGHE0000000000000010',
    hostname: 'zhou-mbp-m4.local',
    ownerName: '周景行',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['平台研发组', '业务研发组'],
    enabledCallModes: ['personal_subscription', 'team_api'],
    mtlsCertExpiresAt: '2027-06-15',
  },
  {
    nodeId: 'mch_01J0XINGHE0000000000000011',
    hostname: 'gu-dev-mbp.local',
    ownerName: '顾星辰',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['业务研发组'],
    enabledCallModes: ['personal_subscription'],
    mtlsCertExpiresAt: '2027-05-20',
  },
  {
    nodeId: 'mch_01J0XINGHE0000000000000012',
    hostname: 'chen-admin-mac.local',
    ownerName: '陈明远',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['平台研发组'],
    enabledCallModes: ['team_api'],
    mtlsCertExpiresAt: '2027-06-01',
  },
];

export function MemberMachinesPage({
  orgName,
  statusSummary,
  memberDisplayName,
  availableTeams,
  machines,
  onUpdateMachine,
}: MemberMachinesPageProps) {
  // Member perspective strictly filters to machines owned by the current member.
  const ownedMachines = machines.filter((m) => m.ownerName === memberDisplayName);
  const [savedNodeId, setSavedNodeId] = useState<string | null>(null);

  const toggleTeam = (machine: MemberMachineItem, teamName: string) => {
    const exists = machine.servedTeams.includes(teamName);
    const nextTeams = exists ? machine.servedTeams.filter((t) => t !== teamName) : [...machine.servedTeams, teamName];
    if (nextTeams.length === 0) return;
    onUpdateMachine?.(machine.nodeId, {
      servedTeams: nextTeams,
      enabledCallModes: machine.enabledCallModes,
    });
    setSavedNodeId(machine.nodeId);
  };

  const toggleCallMode = (machine: MemberMachineItem, mode: 'personal_subscription' | 'team_api') => {
    const exists = machine.enabledCallModes.includes(mode);
    const nextModes = exists ? machine.enabledCallModes.filter((m) => m !== mode) : [...machine.enabledCallModes, mode];
    if (nextModes.length === 0) return;
    onUpdateMachine?.(machine.nodeId, {
      servedTeams: machine.servedTeams,
      enabledCallModes: nextModes,
    });
    setSavedNodeId(machine.nodeId);
  };

  return (
    <div
      data-testid="page-member-machines"
      style={{
        gridTemplateColumns: 'minmax(0,1fr)',
        overflowWrap: 'anywhere',
        display: 'grid',
        gap: 'var(--fasrun-space-4)',
      }}
    >
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Server size={20} aria-hidden="true" />
            <span>我的执行机器</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {orgName} · {memberDisplayName} {statusSummary}
          </p>
        </div>
        <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
          我名下机器：
          <TabularNumber value={ownedMachines.length} /> 台
        </span>
      </header>

      {ownedMachines.length === 0 ? (
        <Card title="尚未注册个人执行机器" testId="member-machines-empty">
          <p style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            您当前没有已绑定的个人开发机。可在本地安装 <code>fasrun-node-svc</code> 并运行以下命令注册：
          </p>
          <pre
            style={{
              margin: 0,
              whiteSpace: 'pre-wrap',
              padding: '10px 12px',
              borderRadius: 'var(--fasrun-radius-md)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontFamily: 'var(--fasrun-font-mono)',
              fontSize: '12px',
            }}
          >
            fasrun-node register --org {orgName} --call-mode personal_subscription
          </pre>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {ownedMachines.map((machine) => (
            <Card
              key={machine.nodeId}
              title={machine.hostname}
              subtitle={
                !onUpdateMachine
                  ? ['节点版本 v' + machine.version, machine.upgradeHint].filter(Boolean).join(' · ')
                  : `架构：${machine.osArch} · 节点版本 v${machine.version} · mTLS 证书到期 ${machine.mtlsCertExpiresAt}`
              }
              testId={`member-machine-card-${machine.nodeId}`}
              actions={
                <span
                  style={{
                    padding: '3px 9px',
                    borderRadius: 'var(--fasrun-radius-full)',
                    backgroundColor: 'var(--fasrun-color-success-bg)',
                    color: 'var(--fasrun-color-success)',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {machine.status === 'online'
                    ? '在线就绪'
                    : machine.status === 'busy'
                      ? '忙碌'
                      : machine.status === 'incompatible'
                        ? '版本不兼容'
                        : '离线'}
                </span>
              }
            >
              {onUpdateMachine && (
                <div style={{ display: 'grid', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>服务的团队</div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {availableTeams.map((teamName) => {
                        const active = machine.servedTeams.includes(teamName);
                        return (
                          <Button
                            key={teamName}
                            variant={active ? 'primary' : 'secondary'}
                            aria-pressed={active}
                            data-testid={`machine-team-${machine.nodeId}-${teamName}`}
                            onClick={() => toggleTeam(machine, teamName)}
                          >
                            {teamName}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>允许的模型调用方式</div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <Button
                        variant={machine.enabledCallModes.includes('personal_subscription') ? 'primary' : 'secondary'}
                        aria-pressed={machine.enabledCallModes.includes('personal_subscription')}
                        data-testid={`machine-mode-personal-${machine.nodeId}`}
                        onClick={() => toggleCallMode(machine, 'personal_subscription')}
                      >
                        本机个人订阅（不计金额）
                      </Button>
                      <Button
                        variant={machine.enabledCallModes.includes('team_api') ? 'primary' : 'secondary'}
                        aria-pressed={machine.enabledCallModes.includes('team_api')}
                        data-testid={`machine-mode-team-${machine.nodeId}`}
                        onClick={() => toggleCallMode(machine, 'team_api')}
                      >
                        团队 API（计入团队预算）
                      </Button>
                    </div>
                    <div
                      style={{
                        marginTop: '6px',
                        fontSize: '12px',
                        color: 'var(--fasrun-color-text-muted)',
                        display: 'flex',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        个人订阅费用展示：
                        <CostDisplay callMode="personal_subscription" quotaLabel="个人订阅配额（不计金额）" />
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>离职或停用时系统将自动吊销此机器证书</span>
                      </span>
                    </div>
                  </div>

                  {savedNodeId === machine.nodeId ? (
                    <div
                      role="status"
                      data-testid="member-machine-saved"
                      style={{ fontSize: '12px', color: 'var(--fasrun-color-success)', fontWeight: 600 }}
                    >
                      已更新机器 {machine.hostname} 的服务团队与调用方式配置。
                    </div>
                  ) : null}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Card title="本地节点快速注册命令" subtitle="证书通过 mTLS 自动签发，节点严禁直连数据库">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'var(--fasrun-font-mono)',
            fontSize: '12px',
          }}
        >
          <Terminal size={14} aria-hidden="true" />
          <code style={{ minWidth: 0 }}>
            fasrun-node register --server &lt;Core 地址&gt; --owner {memberDisplayName}
          </code>
        </div>
      </Card>
    </div>
  );
}
