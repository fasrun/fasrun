import { useEffect, useState } from 'react';
import type { PlatformBackupHealthReport } from '@fasrun/plugin-identity-common';
import { PlatformBackupsPage, PlatformReleasesPage } from '@fasrun/plugin-identity-web';
import { PlatformTelemetryPage } from '@fasrun/plugin-insight-web';
import { FormError, ConfigSkeleton, Button } from '@fasrun/ui';
import { platformApi } from './api/portal-api.js';

const backups = '/admin/platform/backups';
// The banner and the page observe the same report. Never carry a report between identities.
export function usePlatformBackup(memberId: string | undefined) {
  const [state, set] = useState<{ memberId: string; report?: PlatformBackupHealthReport; failed?: boolean }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    set(undefined);
    if (!memberId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void platformApi.configuration(backups, signal).then(
      (data) => {
        if (!signal.aborted && data.kind === 'backups') set({ memberId, report: data.report });
      },
      () => {
        if (!signal.aborted) set({ memberId, failed: true });
      },
    );
    return () => controller.abort();
  }, [memberId, attempt]);
  const current = state?.memberId === memberId ? state : undefined;
  return {
    report: current?.report,
    failed: current?.failed,
    retry: () => retry((v) => v + 1),
    update: (report: PlatformBackupHealthReport) => {
      if (memberId) set((prev) => (prev?.memberId === memberId ? { memberId, report } : prev));
    },
  };
}

interface Props {
  path: string;
  canManageBackups?: boolean;
  backup?: ReturnType<typeof usePlatformBackup>;
  onBackupUpdated?: (report: PlatformBackupHealthReport) => void;
}
function Failed({ retry }: { retry: () => void }) {
  return (
    <FormError as="section">
      当前页面暂不可用 <Button onClick={retry}>重试</Button>
    </FormError>
  );
}
export function LivePlatformPage(props: Props) {
  return <LiveContent key={props.path} {...props} />;
}

function LiveContent({ path, canManageBackups = false, backup, onBackupUpdated }: Props) {
  const [data, setData] = useState<Awaited<ReturnType<typeof platformApi.configuration>>>();
  const [reports, setReports] = useState<Awaited<ReturnType<typeof platformApi.listTelemetryReports>>>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const shared = path === backups && !!backup;
  useEffect(() => {
    if (shared) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const result = await platformApi.configuration(path, signal);
      if (result.kind === 'telemetry') {
        const history = await platformApi.listTelemetryReports(signal).catch(() => undefined);
        if (!signal.aborted) setReports(history);
      }
      if (!signal.aborted) setData(result);
    }
    void load().catch(() => {
      if (!signal.aborted) fail(true);
    });
    return () => controller.abort();
  }, [path, attempt, shared]);
  if (shared && backup.failed) return <Failed retry={backup.retry} />;
  if (failed)
    return (
      <Failed
        retry={() => {
          fail(false);
          setData(undefined);
          retry((i) => i + 1);
        }}
      />
    );
  const report = shared ? backup.report : data?.kind === 'backups' ? data.report : undefined;
  if (report)
    return (
      <PlatformBackupsPage
        report={report}
        canEdit={canManageBackups}
        onSaveBackupStatus={async (payload) => {
          const next = await platformApi.updateBackupStatus(payload);
          onBackupUpdated?.(next);
          if (!shared) setData({ kind: 'backups', report: next });
          return next;
        }}
      />
    );
  if (!data || data.kind === 'backups') return <ConfigSkeleton />;
  if (data.kind === 'telemetry')
    return (
      <PlatformTelemetryPage
        initialConfig={data.config}
        groupSnapshots={[]}
        onSaveTelemetryConfig={(input) => platformApi.saveTelemetry(input)}
        {...(reports ? { reports } : {})}
        onPreviewTelemetry={platformApi.previewTelemetry}
        onSendTelemetry={platformApi.sendTelemetry}
        onRefreshReports={async () => setReports(await platformApi.listTelemetryReports())}
      />
    );
  return (
    <PlatformReleasesPage
      releases={data.items}
      incompatibleMachines={data.incompatibleMachines}
      onCreateRelease={async (payload) => {
        await platformApi.createRelease(payload);
        // Re-fetch the server's impact calculation. Retry the read alone if it fails.
        try {
          setData(await platformApi.configuration(path, new AbortController().signal));
        } catch {
          fail(true);
        }
      }}
      onApproveRelease={async (id) => {
        const { release } = await platformApi.approve(id);
        setData({ ...data, items: data.items.map((r) => (r.id === id ? release : r)) });
      }}
    />
  );
}
