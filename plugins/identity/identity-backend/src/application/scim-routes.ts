import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { ServiceAccountService, MemberOffboardingService } from '@fasrun/plugin-identity-node';
import type { MembershipRoutes } from './membership-routes.js';
import { ScimError, discovery, messages, page } from './scim-protocol.js';
import { users, writeUser } from './scim-users.js';
import { groups, writeGroup } from './scim-groups.js';

interface Options {
  membership: MembershipRoutes;
  serviceAccountService: ServiceAccountService;
  memberOffboardingService: MemberOffboardingService;
  isOrganizationActive: (orgId: string) => Promise<boolean>;
}
export interface ScimContext {
  options: Options;
  db: MembershipRoutes['database'];
  orgId: string;
  actorId: string;
  requestId: string;
  audit: (type: 'user' | 'group', id: string) => Promise<void>;
}
const mime = 'application/scim+json';
function failure(error: unknown) {
  if (error instanceof ScimError) return error;
  if (error instanceof ZodError) return new ScimError(400, '属性或操作格式无效', 'invalidValue');
  if (error instanceof FasrunError) {
    if (error.details?.problemCode === 'identity.service_account_deactivated')
      return new ScimError(403, '同步服务账号已停用');
    if (error.code === ErrorCodes.UNAUTHORIZED) return new ScimError(401, '服务账号令牌无效或已过期');
    if (error.code === ErrorCodes.FORBIDDEN) return new ScimError(403, '服务账号权限不足');
    if (error.code === ErrorCodes.CONFLICT) return new ScimError(409, error.message);
    if (error.code === ErrorCodes.NOT_FOUND) return new ScimError(404, '资源不存在');
    if (error.code === ErrorCodes.VALIDATION_FAILED) return new ScimError(400, error.message, 'invalidValue');
  }
  const err = error as { statusCode?: number; code?: string; cause?: { code?: string } };
  if ((err.cause?.code ?? err.code) === '23505') return new ScimError(409, '资源已存在', 'uniqueness');
  if (err.statusCode && err.statusCode < 500) return new ScimError(err.statusCode, '请求格式错误', 'invalidSyntax');
  return new ScimError(500, '目录同步失败，请稍后重试');
}
export function registerScimRoutes(server: FastifyInstance, options: Options) {
  server.register(
    (app, _options, done) => {
      app.addContentTypeParser(mime, { parseAs: 'string' }, app.getDefaultJsonParser('error', 'error'));
      app.setErrorHandler((error, req, reply) => {
        const err = failure(error);
        if (err.status === 401) reply.header('WWW-Authenticate', 'Bearer');
        if (err.status === 500) req.log.error({ requestId: req.id }, 'SCIM request failed');
        return reply
          .status(err.status)
          .type(mime)
          .send({
            schemas: [messages + 'Error'],
            status: String(err.status),
            scimType: err.scimType,
            detail: err.message,
          });
      });
      const contexts = new WeakMap<FastifyRequest, ScimContext>();
      app.addHook('onRequest', async (req, reply) => {
        reply.type(mime).header('cache-control', 'no-store');
        const token = /^Bearer (fas_sat_org_[0-9A-HJKMNP-TV-Z]{26}_[0-9a-f]{48})$/i.exec(
          req.headers.authorization ?? '',
        )?.[1];
        if (!token) throw new ScimError(401, '需要组织服务账号令牌');
        const { serviceAccount: account } = await options.serviceAccountService.verifyToken(token, {
          requiredScope: 'directory.sync',
        });
        const { orgId, id: actorId } = account;
        if (
          orgId === PLATFORM_ORG_ID ||
          account.scopeType !== 'organization' ||
          account.scopeRefId !== orgId ||
          !(await options.isOrganizationActive(orgId))
        )
          throw new ScimError(403, '仅允许活跃组织的组织级服务账号');
        contexts.set(req, {
          orgId,
          actorId,
          requestId: req.id,
          options,
          db: options.membership.database,
          async audit(type, id) {
            const action = req.method === 'DELETE' ? 'deleted' : req.method === 'POST' ? 'created' : 'updated';
            await options.membership.audit.record(
              { orgId, actorId, requestId: req.id },
              'identity.scim_' + type + '_' + action,
              { id, method: req.method },
            );
          },
        });
      });
      for (const path of ['ServiceProviderConfig', 'Schemas', 'ResourceTypes'])
        app.get('/' + path, (req) => discovery(path, req.query));
      for (const path of ['Users', 'Groups']) {
        const isUser = path === 'Users';
        const get = async (ctx: ScimContext, id?: string) => (isUser ? users(ctx, id) : groups(ctx, id));
        app.get('/' + path, async (req) =>
          isUser
            ? page(await users(contexts.get(req)!), req.query, 'userName')
            : page(await groups(contexts.get(req)!), req.query, 'displayName'),
        );
        app.get<{ Params: { id: string } }>(
          '/' + path + '/:id',
          async (req) => (await get(contexts.get(req)!, req.params.id))[0],
        );
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
          app.route<{ Params: { id?: string } }>({
            method,
            url: '/' + path + (method === 'POST' ? '' : '/:id'),
            async handler(req, reply) {
              const ctx = contexts.get(req)!;
              const id = await (isUser ? writeUser : writeGroup)(ctx, method, req.body, req.params.id);
              if (method === 'DELETE') return reply.code(204).send();
              const [resource] = await get(ctx, id);
              if (method === 'POST') reply.code(201).header('location', resource!.meta.location);
              return resource;
            },
          });
        }
      }
      done();
    },
    { prefix: '/scim/v2' },
  );
}
