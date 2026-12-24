import { ErrorCodes, FasrunError, newId, redactSecretString } from '@fasrun/contracts-core';
import {
  SpecChangeSchema,
  SpecTestReportSchema,
  type SpecChange,
  type SpecTestReport,
  type SpecLifecycle,
  type SpecCatalogResponse,
} from '@fasrun/plugin-spec-common';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
export interface LifecyclePort {
  read(orgId: string, repo: string, teamId: string | null, revision: string): Promise<SpecLifecycle>;
  submit(
    context: { orgId: string; teamId: string; actorId: string; requestId: string },
    input: SpecChange | SpecTestReport,
  ): Promise<{ workId: string; workKey?: string } | { accepted: true }>;
}
export function registerLifecycle(
  server: FastifyInstance,
  prefix: string,
  port: LifecyclePort,
  lookup: (
    req: FastifyRequest,
    repo: string,
  ) => Promise<{ catalog: SpecCatalogResponse; teamId: string | null; revision: string } | undefined>,
  fail: (reply: FastifyReply, err: unknown) => FastifyReply,
) {
  for (const change of [true, false]) {
    server.post(
      prefix + (change ? '/changes' : '/test-reports'),
      {
        config: {
          fasrunAuth: {
            permission: change ? 'work.create' : 'repo.settings',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: change
              ? 'Propose a reviewed specification change'
              : 'Record synchronized default branch test results',
          },
        },
      },
      async (req, reply) => {
        try {
          const principal = req.fasrunPrincipal;
          if (!principal) return reply.status(401).send({ status: 401 });
          const input = change ? SpecChangeSchema.parse(req.body) : SpecTestReportSchema.parse(req.body);
          const current = await lookup(req, input.repo);
          if (!current) throw new FasrunError(ErrorCodes.NOT_FOUND, '仓库不存在');
          if (!current.teamId) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先绑定团队');
          if (input.revision !== current.revision) throw new FasrunError(ErrorCodes.CONFLICT, '仓库快照已更新');
          const requirements =
            current.catalog.capabilities.find((c) => c.capability === input.capability)?.requirements ?? [];
          if ('operation' in input) {
            const r = requirements.find((i) => i.id === input.requirementId);
            if (
              input.operation === 'create'
                ? current.catalog.capabilities.some((c) => c.requirements.some((i) => i.id === input.requirementId))
                : !r
            )
              throw new FasrunError(ErrorCodes.CONFLICT, '需求编号已存在或需求不存在');
            if ('scenarioId' in input) {
              const scenario = r?.scenarios.find((i) => i.id === input.scenarioId);
              if (!scenario || scenario.testCaseIds.includes(input.testCaseId) !== (input.operation === 'unbind'))
                throw new FasrunError(ErrorCodes.CONFLICT, '场景或用例关联已变更');
            }
          } else {
            for (const result of input.results)
              if (result.diagnostic) result.diagnostic = redactSecretString(result.diagnostic);
            const ids = new Set(requirements.flatMap((r) => r.scenarios.map((sc) => sc.id)));
            if (Date.parse(input.runAt) > Date.now() + 60000 || input.results.some((r) => !ids.has(r.scenarioId)))
              throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '测试报告时间或场景不正确');
          }
          const result = await port.submit(
            {
              orgId: principal.orgId,
              actorId: principal.memberId ?? principal.principalId,
              teamId: current.teamId,
              requestId: newId('req'),
            },
            input,
          );
          return reply.status(201).send(result);
        } catch (e) {
          return fail(reply, e);
        }
      },
    );
  }
}
