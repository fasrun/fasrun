// Assembly only (tech plan 2.1): wires spec plugin routes, replaceable SpecDrafter extension point, and orchestration step catalog module (SF-5 T014, D-14).
import { coreServices, createBackendModule, createBackendPlugin } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { stepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import { specDrafterExtensionPoint, type SpecDrafter } from '@fasrun/plugin-spec-node';
import { registerSpecCatalogSteps } from '../application/spec-workflow-service.js';
import { getStatus } from '../application/status.js';

export const specPlugin = createBackendPlugin({
  pluginId: 'spec',
  register(env) {
    let activeDrafter: SpecDrafter | undefined;

    env.registerExtensionPoint(specDrafterExtensionPoint, {
      setDrafter(drafter) {
        activeDrafter = drafter;
      },
      getDrafter() {
        return activeDrafter;
      },
    });

    env.registerInit({
      deps: { logger: coreServices.logger, router: coreServices.httpRouter },
      init({ logger, router }) {
        router.use((app) => {
          app.get('/status', (_request, reply) => reply.send(getStatus()));

          // R-spec-006.S2 / TC-SPEC-017: Direct HTTP mutation of spec_layer approval status is ALWAYS rejected (403).
          const rejectBypass = (
            request: {
              params: unknown;
              body: unknown;
              headers: Record<string, string | string[] | undefined>;
            },
            reply: { status: (code: number) => { send: (payload: unknown) => unknown } },
          ) => {
            const params = request.params as { id?: string };
            const body = (request.body ?? {}) as { status?: string; orgId?: string };
            const orgIdHeader = request.headers['x-fasrun-org-id'];
            const orgId =
              typeof orgIdHeader === 'string' && orgIdHeader.length > 0 ? orgIdHeader : (body.orgId ?? newId('org'));
            const actorHeader = request.headers['x-fasrun-actor-id'];
            const actorId = typeof actorHeader === 'string' && actorHeader.length > 0 ? actorHeader : 'anonymous';
            logger.warn('spec.direct_status_mutation_rejected', {
              orgId,
              actorId,
              specLayerId: params.id ?? 'unknown',
              attemptedStatus: body.status ?? 'approved',
            });

            const err = new FasrunError(
              ErrorCodes.FORBIDDEN,
              'Direct mutation of spec layer approval status is forbidden; approval must come from verified PR review (R-spec-006)',
              { problemCode: 'spec.direct_approval_forbidden' },
            );
            return reply.status(403).send({
              type: 'about:blank',
              title: 'Forbidden',
              status: 403,
              detail: err.message,
              code: err.code,
            });
          };

          app.patch('/spec-layers/:id/status', rejectBypass);
          app.post('/spec-layers/:id/approve', rejectBypass);

          return Promise.resolve();
        });
        logger.info('spec plugin initialised', { hasDrafter: activeDrafter !== undefined });
      },
    });
  },
});

/**
 * Orchestration module registering `spec.validate@1.0.0` and `spec.open_pr@1.0.0`
 * into `@fasrun/plugin-orchestration-node` `stepCatalogExtensionPoint` (D-14, R-spec-006).
 */
export const specOrchestrationStepsModule = createBackendModule({
  pluginId: 'orchestration',
  moduleId: 'spec-steps',
  register(env) {
    env.registerInit({
      deps: { stepCatalog: stepCatalogExtensionPoint },
      init({ stepCatalog }) {
        registerSpecCatalogSteps(stepCatalog);
      },
    });
  },
});
