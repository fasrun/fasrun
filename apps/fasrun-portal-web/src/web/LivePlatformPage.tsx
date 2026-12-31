import { useEffect, useState } from 'react';
import { PlatformBackupsPage, PlatformReleasesPage } from '@fasrun/plugin-identity-web';
import { PlatformTelemetryPage } from '@fasrun/plugin-insight-web';
import { ConfigSkeleton, Button } from '@fasrun/ui';
import { platformApi } from './api/portal-api.js';

// The configuration layout keys the content slot by route. Never mount a page
// with missing live props: those defaults are fixtures for the offline preview.
export function LivePlatformPage({ path }: { path: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof platformApi.configuration>>>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void platformApi.configuration(path, signal).then(
      (result) => {
        if (!signal.aborted) setData(result);
      },
      () => {
        if (!signal.aborted) fail(true);
      },
    );
    return () => controller.abort();
  }, [path, attempt]);
  if (failed)
    return (
      <section role="alert">
        当前页面暂不可用{' '}
        <Button
          onClick={() => {
            fail(false);
            retry((n) => n + 1);
          }}
        >
          重试
        </Button>
      </section>
    );
  if (!data) return <ConfigSkeleton />;
  if (data.kind === 'backups') return <PlatformBackupsPage report={data.report} />;
  if (data.kind === 'telemetry')
    return (
      <PlatformTelemetryPage
        initialConfig={data.config}
        groupSnapshots={[]}
        onSaveTelemetryConfig={(input) => platformApi.saveTelemetry(input)}
      />
    );
  return (
    <PlatformReleasesPage
      releases={data.items}
      onApproveRelease={async (id) => {
        const { release } = await platformApi.approve(id);
        setData({ ...data, items: data.items.map((item) => (item.id === id ? release : item)) });
      }}
    />
  );
}
