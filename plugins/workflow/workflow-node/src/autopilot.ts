import { createExtensionPoint } from '@fasrun/backend-plugin-api';
import type {
  AutopilotPolicyCeiling,
  VerificationPreviewRequest,
  VerificationPreviewResult,
  ExperimentAttempt,
} from '@fasrun/plugin-workflow-common';
type Scope = { orgId: string; teamId?: string };
export interface AutopilotPreviewProvider {
  previewVerification(
    ctx: Scope & { workId?: string; repoRef?: string; request: VerificationPreviewRequest },
  ): Promise<VerificationPreviewResult>;
}
export interface AutopilotPolicyResolver {
  resolveAutopilotCeiling(ctx: Scope): Promise<AutopilotPolicyCeiling>;
}
export interface AutopilotMergePromoter {
  promoteBestAttemptToReview(
    ctx: Scope & {
      workId: string;
      experimentRunId: string;
      bestAttempt: ExperimentAttempt;
      gateId: string;
      actorMemberId: string;
      actorKind: string;
      note?: string;
    },
  ): Promise<{ reviewId: string; prRef?: string; status: string }>;
}
export const autopilotPreviewExtensionPoint = createExtensionPoint<AutopilotPreviewProvider>({
  id: 'workflow.autopilotPreview',
});
