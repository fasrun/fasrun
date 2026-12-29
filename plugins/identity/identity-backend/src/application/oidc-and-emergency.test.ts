// OIDC/JWKS verification and emergency TOTP admin unit tests (SF-5 T003, D-2, R-identity-001).
// TC-IDENTITY-001 — R-identity-001.S1: valid OIDC JWT passes; expired, wrong-audience, bad-signature or deactivated member rejected with 401 and audited.
// TC-IDENTITY-003 — R-identity-001.S3: emergency local admin mandates TOTP MFA and logs all successes and failures to the platform audit chain.
import { randomBytes } from 'node:crypto';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { ErrorCodes, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import Fastify from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createEmergencyAuthService, encryptTotpSecret, generateTotpCode, hashLocalPassword } from './local-admin.js';
import { createOidcVerifier } from './oidc-verifier.js';

describe('Keycloak OIDC/JWT verifier (R-identity-001.S1)', () => {
  it('TC-IDENTITY-001 validates RS256 tokens against live JWKS, enforces issuer/exp/audience/active member, and audits rejections', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'test-key-1';
    jwk.alg = 'RS256';
    jwk.use = 'sig';

    // Serve JWKS on 127.0.0.1 ephemeral port to verify real remote JWKS retrieval.
    const jwksServer = Fastify({ logger: false });
    jwksServer.get('/protocol/openid-connect/certs', () => ({ keys: [jwk] }));
    const issuer = await jwksServer.listen({ host: '127.0.0.1', port: 0 });

    try {
      const audit = createInMemoryAuditService();
      const orgId = newId('org');
      const activeMemberId = newId('mem');
      const deactivatedMemberId = newId('mem');

      const names: string[] = [];
      const verifier = createOidcVerifier({
        onVerifiedSubject: (_sub, _token, _feishu, profile) => {
          if (profile) names.push(profile.name);
        },
        issuer,
        audience: 'fasrun-api',
        mcpAudience: 'fasrun-mcp',
        audit,
        fallbackMembership: (_org, sub) =>
          Promise.resolve(
            sub === 'kc-sub-disabled' ? { orgId: 'alternate', memberId: 'elsewhere', name: 'Bob' } : undefined,
          ),
        memberLookup: {
          findBySubject(_orgId, sub) {
            if (sub === 'seed') return Promise.resolve({ id: 'seeded', name: '组织管理员', deactivatedAt: null });
            if (sub === 'kc-sub-active') {
              return Promise.resolve({ id: activeMemberId, name: 'Alice', deactivatedAt: null });
            }
            if (sub === 'kc-sub-disabled') {
              return Promise.resolve({
                id: deactivatedMemberId,
                name: 'Bob',
                deactivatedAt: '2026-12-01T00:00:00.000Z',
              });
            }
            return Promise.resolve(undefined);
          },
        },
      });

      const sign = async (claims: Record<string, unknown>, expOffsetSec = 300) => {
        const nowSec = Math.floor(Date.now() / 1000);
        return new SignJWT(claims)
          .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
          .setIssuer(issuer)
          .setIssuedAt(nowSec)
          .setExpirationTime(nowSec + expOffsetSec)
          .sign(privateKey);
      };

      for (const [sub, name] of [
        ['seed', ' 远洋 '],
        ['seed', '普通成员'],
        ['kc-sub-active', '旧名'],
      ] as const)
        await verifier.verifyToken(await sign({ sub, name, org_id: orgId, aud: 'fasrun-api' }));
      expect(names).toEqual(['远洋']);
      // Valid general API token
      const recovered = await verifier.verifyToken(
        await sign({ sub: 'kc-sub-disabled', aud: 'fasrun-api', org_id: orgId, member_id: deactivatedMemberId }),
        { discoverMembership: true },
      );
      expect(recovered).toMatchObject({ memberId: 'elsewhere', orgId: 'alternate' });
      const validToken = await sign({ sub: 'kc-sub-active', aud: 'fasrun-api', org_id: orgId });
      const principal = await verifier.verifyToken(validToken);
      expect(principal).toMatchObject({
        principalId: activeMemberId,
        memberId: activeMemberId,
        orgId,
        kind: 'member',
        audience: 'fasrun-api',
      });

      // Valid MCP token with delegated OAuth client attribution
      const mcpToken = await sign({
        sub: 'kc-sub-active',
        aud: 'fasrun-mcp',
        org_id: orgId,
        client_name: 'claude-desktop',
      });
      const mcpPrincipal = await verifier.verifyToken(mcpToken, { expectedAudience: 'fasrun-mcp' });
      expect(mcpPrincipal.actorDisplay).toBe('Alice 经 claude-desktop');
      expect(mcpPrincipal.clientName).toBe('claude-desktop');

      // Wrong audience rejected with 401
      await expect(
        verifier.verifyToken(mcpToken, { expectedAudience: 'fasrun-api', requestId: 'req-aud' }),
      ).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
      });

      // Expired token rejected with 401
      const expiredToken = await sign({ sub: 'kc-sub-active', aud: 'fasrun-api', org_id: orgId }, -60);
      await expect(verifier.verifyToken(expiredToken, { requestId: 'req-exp' })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
      });

      // Tampered signature rejected with 401
      const tampered = `${validToken.slice(0, -4)}AAAA`;
      await expect(verifier.verifyToken(tampered, { requestId: 'req-sig' })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
      });

      // Deactivated member rejected with 401
      const disabledToken = await sign({ sub: 'kc-sub-disabled', aud: 'fasrun-api', org_id: orgId });
      await expect(verifier.verifyToken(disabledToken, { requestId: 'req-disabled' })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
      });

      const platformAudit = (await audit.list?.(PLATFORM_ORG_ID)) ?? [];
      expect(platformAudit.map((r) => r.requestId)).toEqual(['req-aud', 'req-exp', 'req-sig']);
      const orgAudit = (await audit.list?.(orgId)) ?? [];
      expect(orgAudit.map((r) => r.requestId)).toEqual(['req-disabled']);
    } finally {
      await jwksServer.close();
    }
  });
});

describe('Emergency local admin account with mandatory TOTP MFA (R-identity-001.S3)', () => {
  it('TC-IDENTITY-003 requires valid TOTP MFA alongside password and records all attempts in the platform audit chain', async () => {
    const audit = createInMemoryAuditService();
    const masterKey = randomBytes(32);
    const adminId = newId('lad');
    const totpBase32 = 'ON2XEZI'; // synthetic Base32 test seed
    const testPass = 'correct-horse-test-pass';

    const record = {
      id: adminId,
      username: 'breakglass-admin',
      passwordHash: hashLocalPassword(testPass),
      totpSecretEncrypted: encryptTotpSecret(totpBase32, masterKey),
      deactivatedAt: null,
    };

    const service = createEmergencyAuthService({
      repository: {
        findByUsername: (username) => Promise.resolve(username === record.username ? record : undefined),
      },
      audit,
      masterKey32: masterKey,
    });

    const fixedNow = Date.UTC(2026, 11, 8, 4, 0, 0);
    const validCode = generateTotpCode(totpBase32, fixedNow);

    // Missing TOTP -> rejected
    await expect(
      service.login({ username: 'breakglass-admin', password: testPass, requestId: 'req-no-totp', nowMs: fixedNow }),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Wrong TOTP -> rejected
    await expect(
      service.login({
        username: 'breakglass-admin',
        password: testPass,
        totpCode: validCode === '000000' ? '111111' : '000000',
        requestId: 'req-bad-totp',
        nowMs: fixedNow,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Wrong password -> rejected
    await expect(
      service.login({
        username: 'breakglass-admin',
        password: 'wrong-password',
        totpCode: validCode,
        requestId: 'req-bad-pass',
        nowMs: fixedNow,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Valid password + valid TOTP -> succeeds
    const result = await service.login({
      username: 'breakglass-admin',
      password: testPass,
      totpCode: validCode,
      requestId: 'req-ok',
      nowMs: fixedNow,
    });
    expect(result).toMatchObject({
      adminId,
      username: 'breakglass-admin',
      orgId: PLATFORM_ORG_ID,
    });

    const events = (await audit.list?.(PLATFORM_ORG_ID)) ?? [];
    expect(events.map((e) => e.action)).toEqual([
      'auth.emergency_login_failed',
      'auth.emergency_login_failed',
      'auth.emergency_login_failed',
      'auth.emergency_login_succeeded',
    ]);
    // Audit details must never leak password or TOTP secret.
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain(testPass);
    expect(serialized).not.toContain(totpBase32);
    expect(await audit.verifyChain?.(PLATFORM_ORG_ID)).toEqual({ ok: true, checkedCount: 4 });
  });
});
