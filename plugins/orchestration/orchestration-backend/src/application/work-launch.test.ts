import { describe, it, expect, vi } from 'vitest';
import { createTwoPhaseController } from './two-phase-controller.js';

describe('workbench launch policy', () => {
  it.each([
    ['standard', 'spec_only', 'requirements', 'orchestration.spec_only'],
    ['clarify', 'clarify_only', 'requirements', 'orchestration.clarify_only'],
    ['small', 'open_pr', 'design', 'orchestration.requirements_only'],
  ])('checks %s scope on both planning and replanning', async (specLevel, endMode, layer, problemCode) => {
    const work = {
      id: 'wrk',
      source: 'workbench',
      orgId: 'org',
      triggerMemberId: 'member',
      replanCount: 0,
      maxReplans: 2,
    };
    const launch = {
      executor: 'auto',
      placement: 'auto',
      permission: 'policy',
      specLevel,
      endMode,
    };
    const plan = vi.fn();
    const controller = createTwoPhaseController({
      repository: {
        findWorkById: () => Promise.resolve(work),
        listControlFlowVersions: () =>
          Promise.resolve([{ versionNumber: 1, phase: 'front', planDocument: { metadata: { launch } } }]),
      },
      authorizationService: { verifyCheckpoint: () => Promise.resolve({ valid: true }) },
      authz: { check: () => Promise.resolve({ allowed: true }) },
      planner: { plan },
    } as unknown as Parameters<typeof createTwoPhaseController>[0]);
    const input = {
      orgId: work.orgId,
      workId: work.id,
      requestId: 'req',
      workflowVersion: '1',
      envTemplateVersion: '1',
      confirmedSpecRefs: [{ layer, dataRef: 'ref://spec/requirements/1' }],
      validationContext: {} as Parameters<typeof controller.confirmSpecAndPlanExecution>[0]['validationContext'],
    };
    await expect(controller.confirmSpecAndPlanExecution({ ...input, actorId: 'member' })).rejects.toMatchObject({
      details: { problemCode },
    });
    await expect(
      controller.handleRuntimeMessage({
        ...input,
        senderMemberId: 'member',
        source: 'workbench',
        messageText: '开始执行',
      }),
    ).rejects.toMatchObject({ details: { problemCode } });
    expect(plan).not.toHaveBeenCalled();
  });
});
