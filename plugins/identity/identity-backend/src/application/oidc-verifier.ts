// Keycloak OIDC/JWT verifier using jose (SF-5 T003, D-2, R-identity-001.S1).
import { personName } from '@fasrun/plugin-identity-common';
import type { AuditService, AuthenticatedPrincipal } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JSONWebKeySet, type JWTPayload } from 'jose';

export interface MemberLookup {
  findBySubject(
    orgId: string,
    subject: string,
  ): Promise<{ id: string; name: string; deactivatedAt: string | null } | undefined>;
}

export interface OidcVerifierOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly mcpAudience?: string;
  readonly jwksUri?: string;
  readonly localJwks?: JSONWebKeySet;
  readonly audit: AuditService;
  readonly fallbackMembership?: (
    org: string,
    sub: string,
  ) => Promise<{ orgId: string; memberId: string; name: string } | undefined>;
  readonly memberLookup?: MemberLookup;
  readonly onVerifiedSubject?: (
    sub: string,
    token: string,
    feishu?: { openId?: string },
    profile?: { orgId: string; memberId: string; previous: string; name: string },
  ) => void;
}

export interface OidcVerifier {
  verifyToken(
    token: string,
    options?: { discoverMembership?: boolean; expectedAudience?: string; requestId?: string },
  ): Promise<AuthenticatedPrincipal>;
}

interface FasrunJwtPayload extends JWTPayload {
  org_id?: string;
  member_id?: string;
  azp?: string;
  client_name?: string;
  scope?: string;
  name?: string;
}

/** Creates a strict OIDC/JWT verifier validating signature, issuer, exp, audience, and active member status. */
export function createOidcVerifier(options: OidcVerifierOptions): OidcVerifier {
  const issuer = options.issuer.replace(/\/+$/, '');
  const keySet = options.localJwks
    ? createLocalJWKSet(options.localJwks)
    : createRemoteJWKSet(new URL(options.jwksUri ?? `${issuer}/protocol/openid-connect/certs`));

  async function reject(reason: string, requestId: string, orgId = PLATFORM_ORG_ID): Promise<never> {
    await options.audit.record({ orgId, actorId: 'anonymous', requestId }, 'auth.oidc_token_rejected', { reason });
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, `OIDC token rejected: ${reason}`, {
      problemCode: 'identity.invalid_token',
    });
  }

  return {
    async verifyToken(token, verifyOptions = {}): Promise<AuthenticatedPrincipal> {
      const requestId = verifyOptions.requestId ?? 'oidc-verify';
      const expectedAudience = verifyOptions.expectedAudience ?? options.audience;
      if (!token || !token.includes('.')) {
        return reject('malformed_jwt', requestId);
      }

      let payload: FasrunJwtPayload;
      try {
        const verified = await jwtVerify<FasrunJwtPayload>(token, keySet, {
          issuer,
          audience: expectedAudience,
        });
        payload = verified.payload;
      } catch (error) {
        const reason = error instanceof Error ? error.name : 'verification_failed';
        return reject(reason, requestId);
      }

      if (!payload.sub) {
        return reject('missing_sub', requestId);
      }
      let orgId = typeof payload.org_id === 'string' ? payload.org_id : undefined;
      if (!orgId) {
        return reject('missing_org_id', requestId);
      }

      let memberId = typeof payload.member_id === 'string' ? payload.member_id : undefined;
      let memberName = typeof payload.name === 'string' ? payload.name : undefined;

      if (options.memberLookup) {
        const member = await options.memberLookup.findBySubject(orgId, payload.sub);
        if (member && memberId && memberId !== member.id) return reject('member_mismatch', requestId, orgId);
        const alternate = verifyOptions.discoverMembership
          ? await options.fallbackMembership?.(orgId, payload.sub)
          : undefined;
        if (alternate) {
          orgId = alternate.orgId;
          memberId = alternate.memberId;
          memberName = alternate.name;
        } else {
          if (!member) return reject('member_mismatch', requestId, orgId);
          if (member.deactivatedAt !== null) return reject('member_deactivated', requestId, orgId);
          memberId = member.id;
          memberName = member.name;
        }
      }

      const clientName =
        typeof payload.client_name === 'string'
          ? payload.client_name
          : typeof payload.azp === 'string' && payload.azp !== 'fasrun-web'
            ? payload.azp
            : undefined;
      const actorDisplay =
        clientName && (memberName ?? memberId ?? payload.sub)
          ? `${memberName ?? memberId ?? payload.sub} 经 ${clientName}`
          : undefined;
      // The first-party portal requests identity claims, not a PAT permission allowlist.
      const portalLogin = payload.azp === 'fasrun-web' && expectedAudience === options.audience;
      const scopes =
        typeof payload.scope === 'string'
          ? payload.scope
              .split(/\s+/)
              .filter((scope) => scope && !(portalLogin && ['openid', 'profile', 'email'].includes(scope)))
          : undefined;

      const loginName = payload.name;
      const name = typeof loginName === 'string' ? personName(loginName) : undefined;
      const openId = payload['feishu_open_id'] ?? payload['open_id'];
      options.onVerifiedSubject?.(
        payload.sub,
        token,
        payload['identity_provider'] === 'feishu' ? { ...(typeof openId === 'string' ? { openId } : {}) } : undefined,
        options.memberLookup &&
          orgId === payload.org_id &&
          memberId &&
          memberName !== undefined &&
          !personName(memberName) &&
          name
          ? { orgId, memberId, previous: memberName, name }
          : undefined,
      );
      return {
        principalId: memberId ?? payload.sub,
        orgId,
        kind: 'member',
        credentialKind: 'oidc',
        ...(memberId ? { memberId } : {}),
        ...(clientName ? { clientName } : {}),
        ...(actorDisplay ? { actorDisplay } : {}),
        audience: expectedAudience,
        ...(scopes?.length ? { scopes } : {}),
      };
    },
  };
}
