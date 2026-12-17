// Local 127.0.0.1 HTTP simulators for external governance/scorecard checks and CloudEvents 1.0 webhook receivers (SF-9 T005, D-5, R-connect-009, TC-EXT-001, TC-EXT-002).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type SimulatedExternalCheckStatus = 'pass' | 'warn' | 'fail';

export interface SimulatedExternalCheckVerdict {
  readonly status: SimulatedExternalCheckStatus;
  readonly checkName?: string | undefined;
  readonly summary: string;
  readonly reason?: string | undefined;
  readonly detailsPath?: string | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface ExternalCheckSimulatorRecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly authorization?: string | undefined;
  readonly body: Record<string, unknown>;
  readonly receivedAt: string;
}

export interface ExternalCheckSimulatorOptions {
  readonly initialVerdict?: SimulatedExternalCheckVerdict | undefined;
  readonly expectedBearerToken?: string | undefined;
}

export interface ExternalCheckSimulator {
  readonly baseUrl: string;
  readonly evaluateUrl: string;
  readonly recordedRequests: readonly ExternalCheckSimulatorRecordedRequest[];
  setVerdict(verdict: SimulatedExternalCheckVerdict): void;
  close(): Promise<void>;
}

function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Starts a local loopback (`127.0.0.1`) HTTP external check simulator emulating a developer portal scorecard or governance gate.
 * Supports dynamically switching verdicts between `fail`, `warn`, and `pass` across repair-loop attempts (TC-EXT-001).
 */
export async function createExternalCheckSimulator(
  options: ExternalCheckSimulatorOptions = {},
): Promise<ExternalCheckSimulator> {
  let currentVerdict: SimulatedExternalCheckVerdict = options.initialVerdict ?? {
    status: 'pass',
    checkName: 'developer-portal-scorecard',
    summary: 'Scorecard check passed',
  };
  let evaluationSeq = 0;
  const recordedRequests: ExternalCheckSimulatorRecordedRequest[] = [];
  const checkPages = new Map<string, Record<string, unknown>>();

  let baseUrl = '';
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const method = req.method ?? 'GET';
      const url = req.url ?? '/';

      if (method === 'POST' && url === '/api/checks/evaluate') {
        const authHeader = req.headers.authorization;
        if (options.expectedBearerToken && authHeader !== `Bearer ${options.expectedBearerToken}`) {
          res.writeHead(401, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'unauthorized' }));
          return;
        }
        const raw = await readRequestBody(req);
        const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        recordedRequests.push({
          method,
          url,
          ...(authHeader ? { authorization: authHeader } : {}),
          body,
          receivedAt: new Date().toISOString(),
        });

        evaluationSeq += 1;
        const evalId = `chk_${String(evaluationSeq)}`;
        const detailsPath = currentVerdict.detailsPath ?? `/checks/${evalId}`;
        const detailsUrl = `${baseUrl}${detailsPath}`;
        const responsePayload: Record<string, unknown> = {
          checkName: currentVerdict.checkName ?? 'developer-portal-scorecard',
          status: currentVerdict.status,
          summary: currentVerdict.summary,
          ...(currentVerdict.reason ? { reason: currentVerdict.reason } : {}),
          detailsUrl,
          checkedAt: new Date().toISOString(),
          ...(currentVerdict.metadata ? { metadata: currentVerdict.metadata } : {}),
        };
        checkPages.set(detailsPath, responsePayload);

        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(responsePayload));
        return;
      }

      if (method === 'GET' && checkPages.has(url)) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(checkPages.get(url)));
        return;
      }

      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not_found' }));
    })();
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
    evaluateUrl: `${baseUrl}/api/checks/evaluate`,
    recordedRequests,
    setVerdict(verdict) {
      currentVerdict = verdict;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export interface WebhookReceiverAttempt {
  readonly attemptNumber: number;
  readonly statusCodeReturned: number;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly rawBody: string;
  readonly parsedBody: Record<string, unknown>;
  readonly eventId?: string | undefined;
  readonly signatureHeader?: string | undefined;
  readonly signatureValid: boolean;
  readonly duplicateEvent: boolean;
  readonly receivedAt: string;
}

export interface WebhookReceiverStubOptions {
  /** Signing secret used to verify `X-Fasrun-Signature-256: sha256=<hex>`. */
  readonly signingSecret: string;
  /** Number of initial requests that return HTTP 503 before returning HTTP 200 (default 0). */
  readonly failFirstCount?: number | undefined;
  /** HTTP status code returned during simulated failures (default 503). */
  readonly failureStatusCode?: number | undefined;
}

export interface WebhookReceiverStub {
  readonly baseUrl: string;
  readonly webhookUrl: string;
  readonly attempts: readonly WebhookReceiverAttempt[];
  readonly uniqueAcceptedEventIds: ReadonlySet<string>;
  setFailRemaining(count: number): void;
  close(): Promise<void>;
}

/**
 * Starts a local loopback (`127.0.0.1`) HTTP webhook receiver stub verifying CloudEvents 1.0 HMAC-SHA256 signatures,
 * simulating transient HTTP 503 responses, and tracking receiver-side event ID deduplication (TC-EXT-002).
 */
export async function createWebhookReceiverStub(options: WebhookReceiverStubOptions): Promise<WebhookReceiverStub> {
  let failRemaining = options.failFirstCount ?? 0;
  const failureStatusCode = options.failureStatusCode ?? 503;
  const attempts: WebhookReceiverAttempt[] = [];
  const uniqueAcceptedEventIds = new Set<string>();

  const verifySig = (rawBody: string, header: string | undefined): boolean => {
    if (!header || !header.startsWith('sha256=')) return false;
    const expected = `sha256=${createHmac('sha256', options.signingSecret).update(rawBody, 'utf8').digest('hex')}`;
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(header.trim(), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  };

  let baseUrl = '';
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      if ((req.method ?? 'GET') !== 'POST' || (req.url ?? '/') !== '/webhook') {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'not_found' }));
        return;
      }

      const rawBody = await readRequestBody(req);
      let parsedBody: Record<string, unknown>;
      try {
        parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        parsedBody = {};
      }

      const signatureHeader =
        typeof req.headers['x-fasrun-signature-256'] === 'string' ? req.headers['x-fasrun-signature-256'] : undefined;
      const eventId =
        typeof req.headers['x-fasrun-event-id'] === 'string'
          ? req.headers['x-fasrun-event-id']
          : typeof parsedBody['id'] === 'string'
            ? parsedBody['id']
            : undefined;
      const signatureValid = verifySig(rawBody, signatureHeader);

      let statusCodeReturned = 200;
      let duplicateEvent = false;
      if (failRemaining > 0) {
        failRemaining -= 1;
        statusCodeReturned = failureStatusCode;
      } else if (!signatureValid) {
        statusCodeReturned = 401;
      } else if (eventId) {
        duplicateEvent = uniqueAcceptedEventIds.has(eventId);
        uniqueAcceptedEventIds.add(eventId);
      }

      attempts.push({
        attemptNumber: attempts.length + 1,
        statusCodeReturned,
        headers: {
          'content-type': typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined,
          'x-fasrun-signature-256': signatureHeader,
          'x-fasrun-event-id': eventId,
          'x-fasrun-delivery-id':
            typeof req.headers['x-fasrun-delivery-id'] === 'string' ? req.headers['x-fasrun-delivery-id'] : undefined,
        },
        rawBody,
        parsedBody,
        ...(eventId ? { eventId } : {}),
        ...(signatureHeader ? { signatureHeader } : {}),
        signatureValid,
        duplicateEvent,
        receivedAt: new Date().toISOString(),
      });

      res.writeHead(statusCodeReturned, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: statusCodeReturned >= 200 && statusCodeReturned < 300,
          duplicateEvent,
          ...(eventId ? { eventId } : {}),
        }),
      );
    })();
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
    webhookUrl: `${baseUrl}/webhook`,
    attempts,
    uniqueAcceptedEventIds,
    setFailRemaining(count: number) {
      failRemaining = count;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
