// B8 Current Specifications, Traceability & 3-Source Drift Findings Page (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import { useMemo, useState } from 'react';
import type { DriftSourceKind } from '@fasrun/plugin-spec-common';
import { AlertTriangle, BookOpen, Button, Card, CheckCircle2, FileText, TabularNumber } from '@fasrun/ui';
import type { SpecDriftFindingView, SpecWebActions, SpecWebStateSnapshot } from './types.js';

export interface CurrentSpecsPageProps {
  readonly state: SpecWebStateSnapshot;
  readonly actions: SpecWebActions;
  readonly canCreateFixWork?: boolean;
}

const DRIFT_SOURCE_LABELS: Readonly<Record<DriftSourceKind, string>> = {
  missing_test_trace: '缺失用例追溯',
  untracked_spec_change: '绕过变更目录',
  periodic_agent_audit: '每周漂移核对',
};

export function CurrentSpecsPage({ state, actions, canCreateFixWork = true }: CurrentSpecsPageProps) {
  const capabilities = useMemo(() => {
    const map = new Map<string, { readonly capability: string; readonly label: string; readonly count: number }>();
    for (const req of state.requirements) {
      const existing = map.get(req.capability);
      map.set(req.capability, {
        capability: req.capability,
        label: req.capabilityLabel,
        count: (existing?.count ?? 0) + 1,
      });
    }
    return [...map.values()];
  }, [state.requirements]);

  const [selectedCapability, setSelectedCapability] = useState<string>('all');
  const [confirmingDriftId, setConfirmingDriftId] = useState<string | null>(null);

  const visibleRequirements = useMemo(
    () =>
      selectedCapability === 'all'
        ? state.requirements
        : state.requirements.filter((r) => r.capability === selectedCapability),
    [state.requirements, selectedCapability],
  );

  const openDrifts = state.drifts.filter((d) => d.status === 'open');
  const totalScenarios = state.requirements.reduce((sum, r) => sum + r.scenarios.length, 0);
  const tracedScenarios = state.requirements.reduce(
    (sum, r) => sum + r.scenarios.filter((s) => s.tracedTestIds.length > 0).length,
    0,
  );

  const handleConfirmFix = (drift: SpecDriftFindingView) => {
    actions.createDriftFixWork(drift);
    setConfirmingDriftId(null);
  };

  return (
    <div data-testid="page-current-specs" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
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
            <BookOpen size={20} aria-hidden="true" />
            <span>现行规格</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {state.orgName} · 按能力域浏览现行需求与场景追溯，实时检出三类规格漂移并经人确认发起修正工作
          </p>
        </div>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '12px' }}>
          <span style={statPillStyle('info')}>
            场景追溯：
            <TabularNumber value={`${tracedScenarios}/${totalScenarios}`} />
          </span>
          <span
            data-testid="specs-open-drift-count"
            style={statPillStyle(openDrifts.length > 0 ? 'warning' : 'success')}
          >
            待处理漂移：
            <TabularNumber value={openDrifts.length} />
          </span>
        </div>
      </header>

      {/* 3-Source Drift Findings Panel */}
      <Card
        title="规格漂移提示（三类检测来源）"
        subtitle="缺失用例追溯、绕过变更目录修改能力路径、每周漂移核对；修正工作必须经成员显式确认后发起"
        testId="specs-drift-panel"
      >
        <div style={{ display: 'grid', gap: '10px' }}>
          {state.drifts.map((drift) => {
            const isConfirming = confirmingDriftId === drift.id;
            return (
              <div
                key={drift.id}
                data-testid={`drift-card-${drift.sourceKind}`}
                style={{
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  display: 'grid',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={statPillStyle(drift.status === 'open' ? 'warning' : 'success')}>
                        <AlertTriangle size={12} aria-hidden="true" />
                        <span>{DRIFT_SOURCE_LABELS[drift.sourceKind]}</span>
                      </span>
                      <strong style={{ fontSize: '14px' }}>{drift.title}</strong>
                    </div>
                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      {drift.summary} · 仓库 <code>{drift.repo}</code> · 路径 <code>{drift.affectedPath}</code>
                    </p>
                  </div>

                  {drift.status === 'open' ? (
                    canCreateFixWork ? (
                      <Button
                        variant="primary"
                        data-testid={`drift-start-fix-${drift.id}`}
                        onClick={() => setConfirmingDriftId(drift.id)}
                      >
                        发起工作修正
                      </Button>
                    ) : null
                  ) : (
                    <span data-testid={`drift-fixed-badge-${drift.id}`} style={statPillStyle('success')}>
                      <CheckCircle2 size={12} aria-hidden="true" />
                      <span>已发起修正工作 {drift.fixWorkId ?? ''}</span>
                    </span>
                  )}
                </div>

                {isConfirming ? (
                  <div
                    role="region"
                    aria-label="确认发起漂移修正工作"
                    data-testid={`drift-confirm-box-${drift.id}`}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--fasrun-radius-sm)',
                      border: '1px solid var(--fasrun-color-accent)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <span style={{ fontSize: '12px' }}>
                      确认以您的身份在 <strong>{drift.repo}</strong> 创建规格漂移修正工作（类型：维护，Team API）？
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <Button
                        variant="primary"
                        data-testid={`drift-confirm-submit-${drift.id}`}
                        onClick={() => handleConfirmFix(drift)}
                      >
                        确认发起
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirmingDriftId(null)}>
                        取消
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Capability Tree + Requirements & Traceability */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(200px, 240px) minmax(0, 1fr)',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        <Card title="能力域目录" testId="specs-capability-tree">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
            <li>
              <button
                type="button"
                data-testid="cap-filter-all"
                aria-pressed={selectedCapability === 'all'}
                onClick={() => setSelectedCapability('all')}
                style={treeBtnStyle(selectedCapability === 'all')}
              >
                <span>全部能力域</span>
                <TabularNumber value={state.requirements.length} />
              </button>
            </li>
            {capabilities.map((cap) => (
              <li key={cap.capability}>
                <button
                  type="button"
                  data-testid={`cap-filter-${cap.capability}`}
                  aria-pressed={selectedCapability === cap.capability}
                  onClick={() => setSelectedCapability(cap.capability)}
                  style={treeBtnStyle(selectedCapability === cap.capability)}
                >
                  <span>{cap.label}</span>
                  <TabularNumber value={cap.count} />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)', alignContent: 'start' }}>
          {visibleRequirements.map((req) => (
            <Card
              key={req.id}
              title={`${req.id} · ${req.title}`}
              subtitle={`${req.capabilityLabel} · ${req.repo} · ${req.specPath}`}
              actions={
                <span style={statPillStyle(req.status === 'verified' ? 'success' : 'warning')}>
                  {req.status === 'verified' ? '已同步验证' : '存在待修正漂移'}
                </span>
              }
              testId={`spec-req-${req.id}`}
            >
              <div style={{ display: 'grid', gap: '10px' }}>
                {req.scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                      display: 'grid',
                      gap: '6px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <strong style={{ fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <FileText size={13} aria-hidden="true" />
                        <span>
                          {sc.id}：{sc.title}
                        </span>
                      </strong>
                      {sc.tracedTestIds.length > 0 ? (
                        <span style={statPillStyle('success')}>已追溯：{sc.tracedTestIds.join(', ')}</span>
                      ) : (
                        <span style={statPillStyle('warning')}>缺失用例追溯</span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--fasrun-color-text-secondary)',
                        display: 'grid',
                        gap: '2px',
                      }}
                    >
                      <span>
                        <strong>GIVEN</strong> {sc.given}
                      </span>
                      <span>
                        <strong>WHEN</strong> {sc.when}
                      </span>
                      <span>
                        <strong>THEN</strong> {sc.then}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

function statPillStyle(tone: 'info' | 'warning' | 'success'): React.CSSProperties {
  const palette = {
    info: { bg: 'var(--fasrun-color-info-bg)', fg: 'var(--fasrun-color-info)' },
    warning: { bg: 'var(--fasrun-color-warning-bg)', fg: 'var(--fasrun-color-warning)' },
    success: { bg: 'var(--fasrun-color-success-bg)', fg: 'var(--fasrun-color-success)' },
  }[tone];
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '3px 9px',
    borderRadius: 'var(--fasrun-radius-full)',
    backgroundColor: palette.bg,
    color: palette.fg,
    fontSize: '12px',
    fontWeight: 600,
  };
}

function treeBtnStyle(active: boolean): React.CSSProperties {
  return {
    width: '100%',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 10px',
    border: 'none',
    borderRadius: 'var(--fasrun-radius-md)',
    backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
    color: active ? 'var(--fasrun-color-text-primary)' : 'var(--fasrun-color-text-secondary)',
    fontWeight: active ? 600 : 500,
    fontSize: '13px',
    cursor: 'pointer',
  };
}
