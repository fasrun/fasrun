import { expect, it } from 'vitest';
import { authorizedBinding, withTeamOverrides } from './external-source.js';
import { defaultMappings, inboundTicketMapping } from './connector-management.js';
it('narrows scope and applies status overrides without mutating the organization defaults', () => {
  const binding = { teamId: 'T', projectOrBoardKey: 'org/project', statusOverrides: { done: 'Accepted' } };
  const m = defaultMappings('github');
  expect(authorizedBinding(['org/*'], 'T', binding)).toEqual(binding);
  expect(authorizedBinding(['org/*'], 'T', { ...binding, projectOrBoardKey: 'org/../other' })).toBeUndefined();
  expect(authorizedBinding(['org/*'], 'B', binding)).toBeUndefined();
  expect(inboundTicketMapping({ ...withTeamOverrides(m, binding), teamId: 'T' }).status('Accepted')).toBe('done');
  expect(inboundTicketMapping(m).status('Accepted')).toBeUndefined();
});
