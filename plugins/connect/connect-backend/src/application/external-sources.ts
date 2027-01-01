import {
  defaultMappings,
  ticketFields,
  type ExternalSourceContract,
  type IntegrationProvider,
} from '@fasrun/plugin-connect-common';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { isTransientProbeFailure } from './probe-failure.js';
import { previewMapping } from './mapping-preview.js';

// Transports are bound by the trusted gateway, never by client-supplied URLs.
const sources = new Map<string, ExternalSourceContract>();
export function externalSource(name: string): ExternalSourceContract {
  const existing = sources.get(name);
  if (existing) return existing;
  const provider: IntegrationProvider = name === 'jira' ? 'jira' : name === 'github' ? 'github' : 'custom';
  const fields = defaultMappings(provider).fieldMapping;
  if (name === 'linear') {
    fields.number.field = 'identifier';
    fields.description.field = 'description';
    fields.priority.field = 'priority';
    fields.assignee.field = 'assignee';
  }
  const adapter: ExternalSourceContract = {
    discoverSchema: () =>
      ticketFields.map((k) => ({
        name: fields[k].field,
        type: k === 'status' ? 'enum' : name === 'linear' && k === 'priority' ? 'number' : 'string',
        readOnly: fields[k].direction === 'read',
      })),
    previewMapping(ctx, input) {
      const raw = ctx.recent;
      if (name !== 'linear' || !raw) return previewMapping(provider, input, raw, ctx.teamId);
      const state = raw.state;
      const priority =
        typeof raw.priority === 'number' && [1, 2, 3, 4].includes(raw.priority)
          ? 'P' + (raw.priority - 1)
          : raw.priority;
      return previewMapping(
        provider,
        input,
        {
          ...raw,
          externalKey: raw.identifier ?? raw.externalKey,
          priority,
          status: state && typeof state === 'object' && 'name' in state ? state.name : raw.status,
        },
        ctx.teamId,
      );
    },
    async pullDelta(ctx, cursor) {
      if (!ctx.pull) throw new FasrunError(ErrorCodes.FORBIDDEN, '未授权拉取');
      return ctx.pull(cursor);
    },
    async pushBack(ctx, update) {
      if (!ctx.push) throw new FasrunError(ErrorCodes.FORBIDDEN, '未授权回写');
      return ctx.push(update);
    },
    isTransient: isTransientProbeFailure,
  };
  sources.set(name, adapter);
  return adapter;
}
