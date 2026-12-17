// Contract tests for the 3 official example plugins (WASM sandbox, container, web card)
// (SF-9 T002, D-2, R-platform-024.S1, TC-PLATFORM-057).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderCard } from './example-card-web/src/index.js';
import { evaluateCheck } from './example-check-container/src/index.js';
import { fetchTicket } from './example-ticket-wasm/src/index.js';

const EXAMPLES_DIR = resolve(import.meta.dirname);

describe('TC-PLATFORM-057 official example plugins contract suite (R-platform-024.S1)', () => {
  it('validates manifests and executes contract methods for example-ticket-wasm, example-check-container, and example-card-web', async () => {
    const wasmManifest = JSON.parse(
      readFileSync(join(EXAMPLES_DIR, 'example-ticket-wasm/fasrun-plugin.json'), 'utf8'),
    ) as { runtimeMode: string; permissions: { outboundDomains: string[] } };
    expect(wasmManifest.runtimeMode).toBe('wasm_sandbox');
    expect(wasmManifest.permissions.outboundDomains).toContain('tickets.xinghe.test');

    let capturedSecretHeader: string | undefined;
    const ticket = await fetchTicket(
      { ticketKey: 'XH-402' },
      {
        config: { get: () => Promise.resolve('https://tickets.xinghe.test' as never) },
        outbound: {
          fetch: (req) => {
            capturedSecretHeader = req.secretHeaders?.['Authorization'];
            return Promise.resolve({
              status: 200,
              body: JSON.stringify({ id: 'XH-402', title: 'Fix order timeout', status: 'in_progress' }),
            });
          },
        },
      },
      'org_xinghe',
    );
    expect(capturedSecretHeader).toBe('TICKET_API_TOKEN');
    expect(ticket).toEqual({
      externalId: 'XH-402',
      title: 'Fix order timeout',
      status: 'in_progress',
      trust: 'untrusted',
    });

    const containerManifest = JSON.parse(
      readFileSync(join(EXAMPLES_DIR, 'example-check-container/fasrun-plugin.json'), 'utf8'),
    ) as { runtimeMode: string };
    expect(containerManifest.runtimeMode).toBe('container');

    expect(
      evaluateCheck({ repo: 'xinghe/payment', commitSha: 'abcdef123456', changedFiles: ['src/app.ts'] }).status,
    ).toBe('pass');
    expect(
      evaluateCheck({ repo: 'xinghe/payment', commitSha: 'abcdef123456', changedFiles: ['certs/private.pem'] }).status,
    ).toBe('fail');

    const webManifest = JSON.parse(readFileSync(join(EXAMPLES_DIR, 'example-card-web/fasrun-plugin.json'), 'utf8')) as {
      packages: { role: string }[];
    };
    expect(webManifest.packages[0]?.role).toBe('web-module');
    const card = renderCard({ orgName: '星河科技', completedWorks: 28, pendingReviews: 3 });
    expect(card.title).toContain('星河科技');
    expect(card.metrics.every((m) => m.tabularNums)).toBe(true);
  });
});
