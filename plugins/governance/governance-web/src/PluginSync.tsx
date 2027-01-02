import { FormError, Select, Button } from '@fasrun/ui';
import { useState } from 'react';
import type { AdminPluginsPageProps } from './AdminPluginsPage.js';
import type { PluginInstallationRecord } from '@fasrun/plugin-governance-common';
export const syncPlugin = (name: string) =>
  ['fasrun.builtin.feishu-bitable', 'fasrun.builtin.linear-ticket'].includes(name);
export type SyncResult = {
  ok: boolean;
  summary: string;
  syncedCount?: number;
  pushedCount?: number;
  pulledCount?: number;
};
export function PluginSync({
  item,
  api,
  disabled,
  teamId: scope,
  teams,
  projectId,
  onBusy,
}: {
  item: PluginInstallationRecord;
  api: AdminPluginsPageProps['api'];
  disabled: boolean;
  teamId?: string;
  teams?: AdminPluginsPageProps['syncTeams'];
  projectId?: string;
  onBusy?: (value: boolean) => void;
}) {
  const [selected, select] = useState(teams?.[0]?.teamId);
  const teamId = scope ?? teams?.find((t) => t.teamId === selected)?.teamId ?? teams?.[0]?.teamId;
  const [busy, setBusy] = useState(false);
  const [output, show] = useState<SyncResult>();
  if (!api?.sync || !syncPlugin(item.pluginName) || !['enabled', 'running'].includes(item.status)) return null;
  async function run() {
    if (!api?.sync || busy || disabled) return;
    setBusy(true);
    onBusy?.(true);
    show(undefined);
    try {
      const result = await api.sync(item.id, { ...(teamId ? { teamId } : {}), ...(projectId ? { projectId } : {}) });
      show(result);
    } catch (error) {
      show({ ok: false, summary: String(error) });
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <>
      {teams && (
        <Select
          native
          aria-label="同步团队"
          disabled={disabled || busy}
          value={teamId}
          onChange={(e) => {
            select(e.target.value);
            show(undefined);
          }}
        >
          {teams.map((t) => (
            <option key={t.teamId} value={t.teamId}>
              {t.name}
            </option>
          ))}
        </Select>
      )}
      <Button size="sm" disabled={disabled || busy} onClick={() => void run()}>
        {busy ? '同步中…' : '立即同步'}
      </Button>
      {output &&
        (!output.ok ? (
          <FormError as="small">{output.summary}</FormError>
        ) : (
          <small role="status">
            {output.syncedCount !== undefined
              ? '已同步 ' + output.syncedCount + ' 条 Linear 工单'
              : output.pushedCount !== undefined
                ? '已写回 ' + output.pushedCount + ' 条，新增线索 ' + (output.pulledCount ?? 0) + ' 条'
                : output.summary}
          </small>
        ))}
    </>
  );
}
