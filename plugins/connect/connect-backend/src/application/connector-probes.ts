import { GithubUnavailable } from './github-transport.js';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';

interface ProbeOptions {
  repository: Pick<ConnectStoreRepository, 'probeTargets' | 'claimProbe' | 'recordIntegrationHealth'>;
  organizations: () => Promise<readonly string[]>;
  verify: (orgId: string, id: string, provider: string, signal: AbortSignal) => Promise<unknown>;
  report: () => void;
}

// Checks never pull issues or advance a reconciliation cursor. The DB lease is shared across replicas.
export function connectorProbes(options: ProbeOptions) {
  const controller = new AbortController();
  const { signal } = controller;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  async function run() {
    const { repository } = options;
    const targets = [];
    for (const orgId of await options.organizations()) {
      if (signal.aborted) return;
      try {
        for (const row of await repository.probeTargets(orgId)) targets.push({ orgId, ...row });
      } catch {
        options.report();
      }
    }
    const queue = targets.values();
    async function worker() {
      for (const { orgId, id, provider, version } of queue) {
        if (signal.aborted) return;
        try {
          const lease = await repository.claimProbe(orgId, id, version);
          if (!lease || signal.aborted) continue;
          const start = Date.now();
          const timeout = AbortSignal.any([signal, AbortSignal.timeout(120000)]);
          let healthy = true,
            transient = false;
          try {
            await options.verify(orgId, id, provider, timeout);
          } catch (error) {
            healthy = false;
            transient = provider === 'github' && error instanceof GithubUnavailable;
          }
          if (!signal.aborted)
            await repository.recordIntegrationHealth(orgId, id, healthy ? 'healthy' : 'degraded', {
              version,
              lease,
              ...(transient ? { transient: true } : {}),
              durationMs: Date.now() - start,
            });
        } catch {
          options.report();
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
  }
  function tick() {
    running ??= run()
      .catch(options.report)
      .finally(() => {
        running = undefined;
      });
    return running;
  }
  return {
    tick,
    start() {
      if (timer || signal.aborted) return;
      void tick();
      timer = setInterval(() => void tick(), 60000);
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
      controller.abort();
      await running;
    },
  };
}
