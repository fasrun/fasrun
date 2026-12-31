import { createHash, createPrivateKey, createPublicKey, randomBytes, X509Certificate } from 'node:crypto';
import { signatureAlgorithm, signNodeCertificate } from './node-certificate.js';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  assertNoLocalCredentialFields,
  computePemCertFingerprint256,
  type EnvironmentRepository,
} from '@fasrun/plugin-environment-backend';
import {
  NODE_ENROLL_PATH,
  ExecutionNodeDeclarationSchema,
  evaluateNodeVersionPolicy,
  type NodeVersionPolicy,
} from '@fasrun/plugin-environment-common';
import type { FastifyInstance } from 'fastify';

interface Grant {
  orgId: string;
  memberId: string;
  teamIds: string[];
  expires: number;
}
interface JoinOptions {
  repository: EnvironmentRepository;
  audit: AuditService;
  versionPolicy: NodeVersionPolicy;
  resolveOrgVersionPolicy?: (orgId: string) => Promise<NodeVersionPolicy>;
  caKeyPem: Buffer | string;
  caPem: string;
  serverName?: string;
  lanAddress?: () => string | undefined;
  port: () => number | undefined;
  allowedTeams: (orgId: string, memberId: string) => Promise<string[]>;
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function createNodeEnrollment(server: FastifyInstance, options: JoinOptions) {
  const ca = new X509Certificate(options.caPem);
  const caKey = createPrivateKey(options.caKeyPem);
  if (!ca.ca) throw Error('Enrollment certificate is not a CA');
  signatureAlgorithm(caKey);
  if (!ca.checkPrivateKey(caKey)) throw Error('Enrollment CA key mismatch');
  // Single-host grants. Only a digest is retained. Restart and refresh both invalidate unused grants.
  const grants = new Map<string, Grant>();
  function issue(orgId: string, memberId: string, teamIds: string[]) {
    const now = Date.now();
    for (const [key, g] of grants)
      if (g.expires <= now || (g.orgId === orgId && g.memberId === memberId)) grants.delete(key);
    const lanAddress = options.lanAddress?.();
    // The authenticated portal carries the public trust anchor out of band.
    const suffix = lanAddress
      ? '.' + ca.raw.toString('base64url') + '.' + (options.serverName ?? new URL(lanAddress).hostname)
      : '';
    const token = 'frn_join_' + randomBytes(32).toString('base64url') + suffix;
    const expires = now + 600000;
    grants.set(digest(token), { orgId, memberId, teamIds, expires });
    return { token, expiresAt: new Date(expires).toISOString() };
  }
  server.post(
    NODE_ENROLL_PATH,
    {
      bodyLimit: 16384,
      config: {
        fasrunAuth: {
          permission: 'public',
          summary: 'Redeem one-time node grant',
          risk: { readOnly: false, destructive: false, idempotent: false },
        },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'no-store');
      const token = /^Bearer (frn_join_[\w-]{43}(?:\.[\w-]+\.[\w.-]+)?)$/.exec(req.headers.authorization ?? '')?.[1];
      const key = digest(token ?? '');
      const grant = grants.get(key);
      if (!grant || grant.expires <= Date.now())
        return reply.code(401).send({ detail: '令牌无效、已过期或已使用，请重新生成。' });
      const port = options.port();
      if (!port) return reply.code(503).send({ detail: '节点服务尚未就绪。' });
      const body = req.body as { publicKey?: unknown; declaration?: Record<string, unknown> } | null;
      if (typeof body?.publicKey !== 'string' || !body.publicKey.startsWith('-----BEGIN PUBLIC KEY-----'))
        return reply.code(422).send();
      let keyObject: ReturnType<typeof createPublicKey>;
      try {
        keyObject = createPublicKey(body.publicKey);
        if (keyObject.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return reply.code(422).send();
        assertNoLocalCredentialFields(body.declaration, 'declaration');
      } catch {
        return reply.code(422).send();
      }
      const parsed = ExecutionNodeDeclarationSchema.safeParse({
        ...body.declaration,
        ownerMemberId: grant.memberId,
        teamIds: grant.teamIds,
        certFingerprint: 'pending-enrollment',
      });
      if (
        !parsed.success ||
        !evaluateNodeVersionPolicy(
          parsed.data.nodeVersion,
          (await options.resolveOrgVersionPolicy?.(grant.orgId)) ?? options.versionPolicy,
        ).compatible
      )
        return reply.code(422).send({ detail: '节点声明或版本不符合当前策略。' });
      const team = parsed.data.labels['team'];
      if (team && (grant.teamIds.length !== 1 || grant.teamIds[0] !== team))
        return reply.code(403).send({ detail: '服务团队与令牌不匹配。' });
      // Recheck ownership after the asynchronous policy lookup before consuming the single-use grant.
      if (grants.get(key) !== grant || !grants.delete(key)) return reply.code(403).send();
      const { orgId, memberId } = grant;
      const allowed = await options.allowedTeams(orgId, memberId);
      if (!grant.teamIds.every((id) => allowed.includes(id))) return reply.code(403).send();
      if (!/^org_[A-Za-z0-9_-]+$/.test(orgId)) throw new Error('Invalid enrollment organization');
      const cert = signNodeCertificate(ca, caKey, keyObject, orgId);
      const certificate = cert.toString();
      const declaration = { ...parsed.data, certFingerprint: computePemCertFingerprint256(certificate) };
      const node = await options.repository.upsertNodeByCertFingerprint({
        orgId,
        createdBy: memberId,
        declaration,
        certExpiresAt: cert.validToDate,
        status: 'offline',
      });
      await options.audit.record({ orgId, actorId: memberId, requestId: newId('req') }, 'environment.node.enrolled', {
        nodeId: node.id,
        teamIds: grant.teamIds,
      });
      return {
        nodeId: node.id,
        orgId,
        declaration,
        certificate,
        ca: options.caPem,
        port,
        serverName: options.serverName,
      };
    },
  );
  return { issue };
}
