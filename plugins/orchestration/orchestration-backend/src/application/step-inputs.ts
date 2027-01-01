import { isDataRef, type DataLabels } from '@fasrun/contracts-core';
import type { PlanStep } from '@fasrun/plugin-orchestration-common';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';

type Values = Readonly<Record<string, unknown>>;
type Refs = Readonly<Record<string, string>>;

/** Preserve the reference when a materialized output is bound under a different input name. */
export function resolveStepInputs(
  step: PlanStep,
  initialInputs: Values,
  outputsByStep: Readonly<Record<string, Values>>,
  refsByStep: Readonly<Record<string, Refs>>,
) {
  const resolvedInputs: Record<string, unknown> = {};
  const inputRefs: Record<string, string> = {};
  for (const [key, source] of Object.entries(step.inputs)) {
    if (source.from === 'initial') {
      resolvedInputs[key] = initialInputs[source.key];
    } else {
      const ref = refsByStep[source.stepId]?.[source.outputKey];
      const value = outputsByStep[source.stepId]?.[source.outputKey];
      if (isDataRef(ref)) inputRefs[key] = ref;
      resolvedInputs[key] = value === undefined ? inputRefs[key] : value;
    }
  }
  return { resolvedInputs, inputRefs };
}

function referenceOf(value: unknown) {
  if (isDataRef(value)) return value;
  if (!value || typeof value !== 'object') return;
  if ('dataRef' in value && isDataRef(value.dataRef)) return value.dataRef;
  if ('ref' in value && isDataRef(value.ref)) return value.ref;
}

/** Only the tenant's registry is authoritative. Never trust labels embedded in a payload. */
export async function resolveInputLabels(
  repository: Pick<OrchestrationRepository, 'findDataObjectByRef'>,
  orgId: string,
  inputs: Values,
  refs: Refs = {},
): Promise<Record<string, DataLabels>> {
  const labels: Record<string, DataLabels> = {};
  const byRef = new Map<string, DataLabels | undefined>();
  for (const [key, value] of Object.entries(inputs)) {
    const ref = isDataRef(refs[key]) ? refs[key] : referenceOf(value);
    if (!ref) continue;
    if (!byRef.has(ref)) {
      const object = await repository.findDataObjectByRef(orgId, ref);
      byRef.set(
        ref,
        object && {
          source: object.sourceLabel,
          trust: object.trust,
          excluded: object.isExcluded,
          readScope: object.readScope,
        },
      );
    }
    const label = byRef.get(ref);
    if (label) labels[key] = label;
  }
  return labels;
}
