import { redactExecutorOutput } from '@fasrun/plugin-environment-common';
import { redactSecretString } from '@fasrun/contracts-core';

// Apply on both sides of the stream. Only text from the approved fields is persisted.
export function redactNodeText(input: unknown, limit = 4096) {
  if (typeof input !== 'string') return '';
  return redactExecutorOutput(redactSecretString(input), limit);
}
