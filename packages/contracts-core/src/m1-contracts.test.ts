// Contracts-core unit tests (SF-5 T001, D-1).
// TC-ORCHESTRATION-009 — R-orchestration-005.S1: data reference parsing, formatting, label-sensitive versioning and taint propagation.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  canonicalizeLabels,
  computeDataRefVersion,
  decodeCursor,
  encodeCursor,
  ErrorCodes,
  FasrunError,
  formatDataRef,
  isDataRef,
  isFasrunError,
  parseDataRef,
  PLATFORM_ORG_ID,
  PROBLEM_JSON_CONTENT_TYPE,
  propagateLabels,
  REDACTED_PLACEHOLDER,
  redactSecrets,
  sha256Hex,
  toProblemDetails,
} from './index.js';

describe('data-ref & labels (R-orchestration-005)', () => {
  it('TC-ORCHESTRATION-009 parses, formats and hashes content+labels so same content with different labels has different versions', () => {
    const content = 'Implement feature X with acceptance criteria';
    const untrustedLabels = { source: 'github:issue', trust: 'untrusted' as const };
    const confirmedLabels = { source: 'human:pr_review', trust: 'confirmed' as const };

    const v1 = computeDataRefVersion(content, untrustedLabels);
    const v2 = computeDataRefVersion(content, confirmedLabels);
    expect(v1).toHaveLength(64);
    expect(v1).not.toBe(v2);

    // Pure-TS SHA-256 matches node:crypto bit-for-bit.
    const expected = createHash('sha256')
      .update(Buffer.concat([Buffer.from(content), Buffer.from([0]), Buffer.from(canonicalizeLabels(untrustedLabels))]))
      .digest('hex');
    expect(v1).toBe(expected);
    expect(sha256Hex(new TextEncoder().encode('fasrun'))).toBe(createHash('sha256').update('fasrun').digest('hex'));

    const ref = formatDataRef({
      plugin: 'orchestration',
      kind: 'work-item',
      id: 'dat_01J00000000000000000000000',
      version: v1,
    });
    expect(isDataRef(ref)).toBe(true);
    expect(parseDataRef(ref)).toEqual({
      plugin: 'orchestration',
      kind: 'work-item',
      id: 'dat_01J00000000000000000000000',
      version: v1,
    });

    expect(() => parseDataRef('http://example.com/not-a-ref')).toThrow(FasrunError);
  });

  it('TC-ORCHESTRATION-009 propagates untrusted, excluded and intersected readScope labels across step inputs', () => {
    const out1 = propagateLabels(
      [
        { source: 'spec:confirmed', trust: 'confirmed', readScope: ['repo:a', 'repo:b'] },
        { source: 'github:comment', trust: 'untrusted', readScope: ['repo:b', 'repo:c'] },
      ],
      'step:agent',
    );
    expect(out1).toEqual({
      source: 'step:agent',
      trust: 'untrusted',
      readScope: ['repo:b'],
    });

    const out2 = propagateLabels([{ source: 'repo:secret', trust: 'confirmed', excluded: true }], 'step:summarize');
    expect(out2.excluded).toBe(true);
    expect(out2.trust).toBe('confirmed');
  });
});

describe('RFC 9457 problem details, pagination cursor and redaction (SF-5 D-1)', () => {
  it('defaults upstream outages to a service unavailable problem', () => {
    const error = new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, 'Temporary outage');
    expect(toProblemDetails(error, { reqId: 'r1' })).toMatchObject({
      status: 503,
      title: 'Service Unavailable',
      code: 'platform.upstream_unavailable',
      detail: 'Temporary outage',
    });
  });

  it('formats FasrunError and unexpected errors into RFC 9457 ProblemDetails with <plugin>.<name> code and reqId', () => {
    expect(PROBLEM_JSON_CONTENT_TYPE).toContain('application/problem+json');
    const err = new FasrunError(ErrorCodes.PRECONDITION_FAILED, 'ETag mismatch', {
      problemCode: 'orchestration.etag_mismatch',
    });
    const problem = toProblemDetails(err, {
      reqId: 'req-123',
      plugin: 'orchestration',
      instance: '/api/orchestration/v1/works/wrk_1',
    });
    expect(problem).toEqual({
      type: 'https://fasrun.dev/problems/orchestration.etag_mismatch',
      title: 'Precondition Failed',
      status: 412,
      detail: 'ETag mismatch',
      instance: '/api/orchestration/v1/works/wrk_1',
      code: 'orchestration.etag_mismatch',
      reqId: 'req-123',
    });

    const internal = toProblemDetails(new Error('database password leaked'), { reqId: 'req-999', plugin: 'identity' });
    expect(internal.status).toBe(500);
    expect(internal.code).toBe('identity.internal_error');
    expect(internal.detail).not.toContain('password');
  });

  it('encodes and decodes keyset pagination cursors and rejects malformed input', () => {
    const payload = { createdAt: '2026-12-08T03:00:00.000Z', id: PLATFORM_ORG_ID };
    const encoded = encodeCursor(payload);
    expect(decodeCursor(encoded)).toEqual(payload);

    let thrown: unknown;
    try {
      decodeCursor('not-valid-base64!!!');
    } catch (error) {
      thrown = error;
    }
    expect(isFasrunError(thrown, ErrorCodes.VALIDATION_FAILED)).toBe(true);
  });

  it('redacts sensitive keys, PEM private keys and bearer/GitHub tokens recursively', () => {
    const redacted = redactSecrets({
      memberId: 'mem_01J00000000000000000000000',
      webhookSecret: 'super-secret-value',
      nested: {
        apiKey: 'abc',
        note: 'Header Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
        pem: '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----',
      },
    });
    expect(redacted.memberId).toBe('mem_01J00000000000000000000000');
    expect(redacted.webhookSecret).toBe(REDACTED_PLACEHOLDER);
    expect(redacted.nested.apiKey).toBe(REDACTED_PLACEHOLDER);
    expect(redacted.nested.note).toBe(`Header Authorization: Bearer ${REDACTED_PLACEHOLDER}`);
    expect(redacted.nested.pem).toBe(REDACTED_PLACEHOLDER);
  });
});
