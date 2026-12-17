// Local 127.0.0.1 HTTP simulator for external service catalog and read-only online diagnostic sources (SF-9 T006, D-6, R-knowledge-002.S2, TC-EXT-003).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface SimulatedContextItem {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly path?: string | undefined;
  readonly repo?: string | undefined;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface ExternalContextSimulatorRecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly authorization?: string | undefined;
  readonly readOnlyHeader?: string | undefined;
  readonly receivedAt: string;
}

export interface ExternalContextSimulatorOptions {
  readonly expectedBearerToken?: string | undefined;
  readonly serviceCatalogItems?: readonly SimulatedContextItem[] | undefined;
  readonly diagnosticItems?: readonly SimulatedContextItem[] | undefined;
}

export interface ExternalContextSimulator {
  readonly baseUrl: string;
  readonly serviceCatalogUrl: string;
  readonly diagnosticUrl: string;
  readonly recordedRequests: readonly ExternalContextSimulatorRecordedRequest[];
  close(): Promise<void>;
}

/**
 * Starts a local loopback (`127.0.0.1`) HTTP simulator serving read-only external service catalog (`GET /api/catalog`)
 * and online diagnostic telemetry/logs/errors (`GET /api/diagnostics`) endpoints (TC-EXT-003).
 */
export async function createExternalContextSimulator(
  options: ExternalContextSimulatorOptions = {},
): Promise<ExternalContextSimulator> {
  const serviceCatalogItems: readonly SimulatedContextItem[] = options.serviceCatalogItems ?? [
    {
      id: 'svc_billing',
      kind: 'service_catalog',
      title: 'billing-api (owner: team-billing, scorecard: 88)',
      repo: 'xinghe/billing-api',
      data: {
        owner: 'team-billing',
        dependencies: ['xinghe/ledger-svc', 'postgres-primary'],
        scorecardScore: 88,
      },
    },
  ];
  const diagnosticItems: readonly SimulatedContextItem[] = options.diagnosticItems ?? [
    {
      id: 'diag_err_1',
      kind: 'diagnostic_errors',
      title: 'NullPointerException in CheckoutController.submitOrder',
      path: 'src/checkout/controller.ts',
      repo: 'xinghe/billing-api',
      data: { level: 'ERROR', occurrences: 14, lastSeen: '2026-12-17T10:00:00Z' },
    },
    {
      id: 'diag_secret_excluded',
      kind: 'diagnostic_config',
      title: 'Excluded secret config file',
      path: 'secrets/db.env',
      repo: 'xinghe/billing-api',
      data: { redacted: true },
    },
  ];

  const recordedRequests: ExternalContextSimulatorRecordedRequest[] = [];
  let baseUrl = '';

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const method = req.method ?? 'GET';
    const rawUrl = req.url ?? '/';
    const authHeader = req.headers.authorization;
    const readOnlyHeader =
      typeof req.headers['x-fasrun-readonly'] === 'string' ? req.headers['x-fasrun-readonly'] : undefined;

    recordedRequests.push({
      method,
      url: rawUrl,
      ...(authHeader ? { authorization: authHeader } : {}),
      ...(readOnlyHeader ? { readOnlyHeader } : {}),
      receivedAt: new Date().toISOString(),
    });

    if (method !== 'GET') {
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'readonly_endpoint' }));
      return;
    }

    if (options.expectedBearerToken && authHeader !== `Bearer ${options.expectedBearerToken}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    const parsed = new URL(rawUrl, 'http://127.0.0.1');
    if (parsed.pathname === '/api/catalog') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ fetchedAt: new Date().toISOString(), items: serviceCatalogItems }));
      return;
    }

    if (parsed.pathname === '/api/diagnostics') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ fetchedAt: new Date().toISOString(), items: diagnosticItems }));
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${String(addr.port)}`;
      resolve();
    });
  });

  return {
    baseUrl,
    serviceCatalogUrl: `${baseUrl}/api/catalog`,
    diagnosticUrl: `${baseUrl}/api/diagnostics`,
    recordedRequests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
