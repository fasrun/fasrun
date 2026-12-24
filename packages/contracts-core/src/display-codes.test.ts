import { it, expect } from 'vitest';
import * as d from './display-codes.js';
it('round trips every public prefix and accepts numeric orphan sequences', () => {
  const values = [
    d.formatWorkKey(1001),
    d.formatExecutionCode(1001, 1),
    d.formatTodoCode(1001, 1),
    d.formatDriftCode(1001),
    d.formatObservationCode(1001),
    d.formatProposalCode(1001),
    d.formatReviewCode(1001),
    d.formatNodeCode(1),
    d.formatConnectorCode(1),
    d.formatEnvTemplateCode(1),
  ];
  expect(values).toEqual([
    'WRK-1001',
    'EXE-1001-1',
    'TDO-1001-1',
    'DRF-1001',
    'OBS-1001',
    'PRP-1001',
    'REV-1001',
    'NOD-001',
    'CON-001',
    'ENV-001',
  ]);
  for (const code of values) expect(d.parseDisplayCode(' ' + code.toLowerCase() + ' ')?.code).toBe(code);
  expect(d.parseDisplayCode(' Run-1001-1 ')).toEqual({
    kind: 'execution',
    code: 'EXE-1001-1',
    workSeq: 1001,
    attempt: 1,
  });
  expect(d.formatExecutionCode(undefined, 3)).toBe('EXE-0-3');
  expect(d.formatTodoCode(null, 2)).toBe('TDO-0-2');
  expect(d.parseDisplayCode('EXE-123')).toBeUndefined();
  expect(d.parseDisplayCode('nod_' + 'A'.repeat(26))?.kind).toBe('ulid');
  expect(d.parseDisplayCode('a'.repeat(32))?.kind).toBe('trace');
  for (const id of ['R-work-001', 'TC-UI-003']) expect(d.parseDisplayCode(id)).toBeTruthy();
});
it('keeps upstream identifiers distinct from internal codes', () => {
  const t = { repo: 'fasrun/fasrun', kind: 'issue', externalId: 'pay-456', externalNumber: 214, provider: 'github' };
  expect(d.formatExternalTicketKey(t)).toBe('fasrun/fasrun#214');
  expect(d.formatExternalTicketKey({ ...t, provider: 'gitlab', kind: 'pull_request' })).toBe('fasrun/fasrun!214');
  expect(d.formatExternalTicketKey({ ...t, provider: 'jira' })).toBe('PAY-456');
  expect(d.ticketFromUrl('https://github.com/fasrun/fasrun/issues/214')?.externalTicketLabel).toBe('#214');
  for (const code of ['#214', 'fasrun/fasrun#214', 'group/repo!88', 'pay-456'])
    expect(d.parseDisplayCode(code)?.kind).toBe('externalTicket');
});
