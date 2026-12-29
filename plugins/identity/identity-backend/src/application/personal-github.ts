import { randomUUID } from 'node:crypto';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { externalAccountLink as links, member } from '../infrastructure/schema/index.js';

type Options = {
  revokeGithub?: (org: string, member: string) => Promise<void>;
  database: OrgScopedDatabaseService;
  audit: AuditService;
  verifyConnector?: (orgId: string, memberId: string, repo: string, login: string, code: string) => Promise<unknown>;
  clientId: string | undefined;
  fetcher?: typeof fetch;
};
const issueFilter = z
  .object({
    enabled: z.boolean(),
    repository: z
      .string()
      .trim()
      .max(180)
      .regex(/^(?:[\w-]+\/[\w.-]+)?$/),
  })
  .strict();
type Challenge = { id: string; device: string; expires: number; interval: number; next: number; checking: boolean };
export function registerPersonalGithubRoutes(
  server: FastifyInstance,
  { database, audit, clientId, verifyConnector, revokeGithub, fetcher = fetch }: Options,
) {
  const challenges = new Map<string, Challenge>();
  const base = '/api/identity/v1/me/github';
  const oauth = async (path: string, data: Record<string, string>) => {
    const response = await fetcher('https://github.com/login/' + path, {
      method: 'POST',
      body: new URLSearchParams(data),
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('GitHub unavailable');
    return (await response.json()) as Record<string, unknown>;
  };
  for (const action of ['start', 'verify', 'unlink', 'issues'] as const) {
    server.post(
      base + '/' + action,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            risk: { readOnly: false, destructive: action === 'unlink', idempotent: action === 'issues' },
            summary: 'Manage verified personal GitHub identity: ' + action,
          },
        },
      },
      async (req, reply) => {
        const principal = req.fasrunPrincipal;
        if (!principal?.memberId || principal.kind !== 'member' || principal.scopes) return reply.code(403).send();
        const { orgId, memberId } = principal;
        const key = orgId + '/' + memberId;
        const own = and(
          eq(links.orgId, orgId),
          eq(links.memberId, memberId),
          eq(links.provider, 'github'),
          eq(links.status, 'linked'),
        );
        const record = async (event: string, id: string) =>
          audit.record({ orgId, actorId: memberId, requestId: req.id }, 'identity.github_' + event, { linkId: id });
        reply.header('cache-control', 'no-store');
        if (action === 'issues' || action === 'unlink') {
          const body = z.object({ linkId: z.string().min(1) }).safeParse(req.body);
          if (!body.success) return reply.code(422).send();
          const id = body.data.linkId;
          const where = and(own, eq(links.id, id));
          const filter = issueFilter.extend({ linkId: z.string() }).safeParse(req.body);
          if (action === 'issues' && !filter.success) return reply.code(422).send();
          const [changed] = await database.withOrg(orgId, async (tx) =>
            action === 'unlink'
              ? tx.delete(links).where(where).returning({ id: links.id })
              : tx
                  .update(links)
                  .set({
                    issuesEnabled: filter.data!.enabled,
                    issuesRepository: filter.data!.repository || null,
                    updatedAt: new Date(),
                    version: sql`${links.version}+1`,
                  })
                  .where(where)
                  .returning({ id: links.id }),
          );
          if (!changed) return reply.code(404).send();
          if (action === 'unlink') await revokeGithub?.(orgId, memberId);
          challenges.delete(key);
          await record(action, id);
          return reply.code(204).send();
        }

        const now = Date.now();
        for (const [k, v] of challenges) if (v.expires <= now) challenges.delete(k);
        if (action === 'start') {
          if (challenges.size >= 1000 || challenges.get(key)?.checking) return reply.code(429).send();
          if (!clientId) {
            const id = randomUUID(),
              code = 'fasrun-' + randomUUID();
            challenges.set(key, { id, device: code, expires: now + 600000, next: now, interval: 0, checking: false });
            return reply.send({ id, mode: 'connector', code, interval: 0 });
          }
          try {
            const result = z
              .object({
                device_code: z.string(),
                user_code: z.string(),
                expires_in: z.number().positive(),
                interval: z.number().positive().default(5),
              })
              .parse(await oauth('device/code', { client_id: clientId }));
            const id = randomUUID();
            challenges.set(key, {
              id,
              device: result.device_code,
              expires: now + Math.min(900, result.expires_in) * 1000,
              next: now + result.interval * 1000,
              interval: result.interval,
              checking: false,
            });
            return reply.send({ id, code: result.user_code, interval: result.interval });
          } catch {
            return reply.code(502).send({ detail: 'GitHub 设备授权暂不可用。' });
          }
        }
        const current = challenges.get(key);
        if (!current || !z.object({ id: z.literal(current.id) }).safeParse(req.body).success)
          return reply.code(410).send({ detail: '授权已过期，请重新关联。' });
        if (current.checking || current.next > now) return reply.code(202).send({ interval: current.interval });
        current.checking = true;
        let profile: { id: number; login: string };
        try {
          if (!clientId) {
            const { login, repo } = z
              .object({
                login: z
                  .string()
                  .trim()
                  .regex(/^[a-z0-9-]{1,39}$/i),
                repo: z
                  .string()
                  .trim()
                  .max(180)
                  .regex(/^[\w-]+\/[\w.-]+$/),
              })
              .parse(req.body);
            profile = z
              .object({
                id: z.number().int().positive(),
                login: z.string().refine((v) => v.toLowerCase() === login.toLowerCase()),
              })
              .parse(await verifyConnector?.(orgId, memberId, repo, login, current.device));
          } else {
            const token = await oauth('oauth/access_token', {
              client_id: clientId,
              device_code: current.device,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            });
            if (token.error === 'slow_down' || token.error === 'authorization_pending') {
              if (token.error === 'slow_down') current.interval += 5;
              current.next = Date.now() + current.interval * 1000;
              return reply.code(202).send({ interval: current.interval });
            }
            if (typeof token.access_token !== 'string') {
              challenges.delete(key);
              return reply.code(409).send({ detail: 'GitHub 授权未完成，请重新关联。' });
            }
            const response = await fetcher('https://api.github.com/user', {
              headers: { Authorization: 'Bearer ' + token.access_token, 'User-Agent': 'Fasrun' },
              redirect: 'error',
              signal: AbortSignal.timeout(10000),
            });
            if (!response.ok) throw Error('GitHub unavailable');
            profile = z
              .object({ id: z.number().int().positive(), login: z.string().min(1) })
              .parse(await response.json());
          }
        } catch {
          if (!clientId)
            return reply
              .code(422)
              .send({ detail: '请检查仓库是否有健康的 GitHub 连接器、用户名及公开简介中的验证码。' });
          return reply.code(502).send({ detail: '无法验证 GitHub 身份，请重试。' });
        } finally {
          current.checking = false;
        }
        if (challenges.get(key) !== current || current.expires <= Date.now()) return reply.code(410).send();
        challenges.delete(key);
        const created = await database.withOrg(orgId, async (tx) => {
          const [active] = await tx
            .select({ id: member.id })
            .from(member)
            .where(and(eq(member.id, memberId), eq(member.orgId, orgId), isNull(member.deactivatedAt)))
            .for('update');
          if (!active) return;
          const [existing] = await tx.select({ id: links.id }).from(links).where(own).limit(1);
          if (existing) return;
          const [row] = await tx
            .insert(links)
            .values({
              id: newId('eal'),
              orgId,
              memberId,
              provider: 'github',
              externalUserId: String(profile.id),
              externalUsername: profile.login,
              status: 'linked',
              createdBy: memberId,
            })
            .onConflictDoNothing()
            .returning({ id: links.id });
          return row;
        });
        if (!created) return reply.code(409).send({ detail: '账号已关联或需管理员确认。' });
        await record('linked', created.id);
        return reply.send({ linked: true });
      },
    );
  }
}

// Serialize verified bindings with the existing personal GitHub setup flow.
export async function bindGithubOAuth(
  database: OrgScopedDatabaseService,
  orgId: string,
  memberId: string,
  externalId: string,
  login: string,
) {
  return database.withOrg(orgId, async (tx) => {
    const [active] = await tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.id, memberId), eq(member.orgId, orgId), isNull(member.deactivatedAt)))
      .for('update');
    if (!active) return false;
    const github = and(eq(links.orgId, orgId), eq(links.provider, 'github'));
    const own = await tx
      .select()
      .from(links)
      .where(and(github, eq(links.memberId, memberId), eq(links.status, 'linked')));
    if (own.some((row) => row.externalUserId !== externalId)) return false;
    const [existing] = await tx
      .select()
      .from(links)
      .where(and(github, eq(links.externalUserId, externalId)))
      .for('update');
    if (existing) {
      if (existing.memberId !== null && existing.memberId !== memberId) return false;
      await tx
        .update(links)
        .set({
          memberId,
          status: 'linked',
          externalUsername: login,
          version: sql`${links.version}+1`,
          updatedAt: new Date(),
        })
        .where(and(github, eq(links.id, existing.id)));
      return true;
    }
    const [created] = await tx
      .insert(links)
      .values({
        id: newId('eal'),
        orgId,
        memberId,
        provider: 'github',
        externalUserId: externalId,
        externalUsername: login,
        status: 'linked',
        createdBy: memberId,
      })
      .onConflictDoNothing()
      .returning({ id: links.id });
    return !!created;
  });
}
