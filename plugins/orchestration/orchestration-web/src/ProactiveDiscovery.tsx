import { useEffect, useState } from 'react';
import { Button, Select } from '@fasrun/ui';
import type { ProactiveObservationRecord } from '@fasrun/plugin-orchestration-common';
import { ObservationTable } from './ProactiveTables.js';
import { ProactiveDetails, confidence, statusLabels } from './ProactiveDetails.js';
import { sourceName } from './ProactiveOverview.js';
import { estimatedUsd } from './proactive-shared.js';
import { proactiveStyles } from './proactive-styles.js';

export function inboxObservation(o: ProactiveObservationRecord) {
  const triage = o.payload?.triage;
  return {
    id: o.id,
    teamId: o.teamId,
    title: o.title,
    code: o.observationCode ?? o.externalEventId,
    repo: o.repo,
    source: sourceName(o.sourceSystem),
    ruleName: o.ruleName,
    summary:
      typeof triage?.summary === 'string'
        ? triage.summary
        : typeof o.payload?.reason === 'string'
          ? o.payload.reason
          : '命中规则条件',
    confidence: confidence[o.confidence],
    estimatedCost: estimatedUsd(triage?.estimatedCostUsd),
  };
}

export interface ProactiveDiscoveryProps {
  observations: ProactiveObservationRecord[];
  flows?: { id: string; name: string }[];
  canManageProactive: boolean;
  busy?: boolean;
  onConvertObservation?: (id: string) => void;
  onIgnoreObservation?: (id: string) => void;
  onOpenProactiveRules?: (() => void) | undefined;
}

export function ProactiveDiscovery({
  observations,
  flows = [],
  canManageProactive,
  busy,
  onConvertObservation,
  onIgnoreObservation,
  onOpenProactiveRules,
  target,
}: ProactiveDiscoveryProps & { target: string | null }) {
  const [status, setStatus] = useState(target ? '' : 'pending');
  const [source, setSource] = useState('');
  const [detail, show] = useState<string>();
  const found = !!target && observations.some((o) => o.id === target);
  useEffect(() => {
    if (found) document.getElementById('observation-' + target)?.scrollIntoView?.({ block: 'center' });
  }, [target, found]);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const rows = observations.filter(
    (o) => (!status || o.status === status) && (!source || o.sourceSystem.toLowerCase() === source),
  );
  const actions = (o: ProactiveObservationRecord) =>
    canManageProactive ? (
      <div className="pw-line pw-actions">
        {onConvertObservation && (
          <Button size="sm" disabled={busy} onClick={() => onConvertObservation(o.id)}>
            转为工作
          </Button>
        )}
        {onIgnoreObservation && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              show(undefined);
              onIgnoreObservation(o.id);
            }}
          >
            忽略
          </Button>
        )}
      </div>
    ) : (
      statusLabels[o.status]
    );
  return (
    <section className="pw-page pw-team pw-discovery" aria-label="主动发现">
      <style>{proactiveStyles}</style>
      <div className="pw-line pw-head">
        <div className="pw-line pw-filters" data-fasrun-form="">
          <Select aria-label="研判状态" value={status} onValueChange={setStatus}>
            <option value="">全部</option>
            {Object.entries(statusLabels).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
          <Select aria-label="来源" value={source} onValueChange={setSource}>
            <option value="">全部来源</option>
            {[...new Set(observations.map((o) => o.sourceSystem.toLowerCase()))].map((k) => (
              <option key={k} value={k}>
                {sourceName(k)}
              </option>
            ))}
          </Select>
        </div>
        {canManageProactive ? (
          onOpenProactiveRules && (
            <Button size="sm" onClick={onOpenProactiveRules}>
              配置主动规则 ↗
            </Button>
          )
        ) : (
          <small>仅团队负责人或组织管理员可转工作或忽略</small>
        )}
      </div>
      {target && !found && (
        <div role="status" className="pw-hint">
          当前团队未找到该线索，请确认所在团队。
        </div>
      )}
      <ObservationTable
        rows={rows}
        flows={flows}
        target={target}
        zone={zone}
        show={show}
        actions={actions}
        empty={status === 'pending' ? '暂无待研判线索' : '暂无符合条件的线索'}
      />
      {detail && (
        <ProactiveDetails
          data={{ observations, flows }}
          detail={{ kind: 'observation', id: detail }}
          close={() => show(undefined)}
          zone={zone}
          actions={actions}
        />
      )}
    </section>
  );
}
