import type { ProcessTemplateView } from './types.js';

// Backend revisions are integer concurrency tokens. Keep pre-existing labels
// stable and start a minor series from the revision that was first edited.
export function processMajor(flow: ProcessTemplateView) {
  const major = flow.frontPhaseDefinition?.['majorVersion'];
  return typeof major === 'number' && Number.isInteger(major) && major > 0 && major <= flow.templateVersion
    ? major
    : flow.templateVersion;
}

export function processVersion(flow: ProcessTemplateView, next = false) {
  const major = processMajor(flow);
  return 'v' + major + '.' + (flow.templateVersion - major + Number(next));
}
