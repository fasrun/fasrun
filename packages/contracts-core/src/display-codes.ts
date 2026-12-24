export const DISPLAY_CODE_PREFIXES = {
  work: 'WRK',
  execution: 'EXE',
  todo: 'TDO',
  drift: 'DRF',
  observation: 'OBS',
  proposal: 'PRP',
  review: 'REV',
  node: 'NOD',
  connector: 'CON',
  envTemplate: 'ENV',
} as const;
type Kind = keyof typeof DISPLAY_CODE_PREFIXES;
function positive(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('Expected a positive display sequence');
  return n;
}
function single(kind: Kind, seq: number, pad = 1) {
  return DISPLAY_CODE_PREFIXES[kind] + '-' + String(positive(seq)).padStart(pad, '0');
}
function child(kind: 'execution' | 'todo', workSeq: number | null | undefined, seq: number) {
  return DISPLAY_CODE_PREFIXES[kind] + '-' + (workSeq ? positive(workSeq) : 0) + '-' + positive(seq);
}
export const formatWorkKey = (seq: number) => single('work', seq);
export const formatExecutionCode = (workSeq: number | null | undefined, attempt: number) =>
  child('execution', workSeq, attempt);
export const formatTodoCode = (workSeq: number | null | undefined, gateSeq: number) => child('todo', workSeq, gateSeq);
export const formatDriftCode = (seq: number) => single('drift', seq);
export const formatObservationCode = (seq: number) => single('observation', seq);
export const formatProposalCode = (seq: number) => single('proposal', seq);
export const formatReviewCode = (seq: number) => single('review', seq);
export const formatNodeCode = (seq: number) => single('node', seq, 3);
export const formatConnectorCode = (seq: number) => single('connector', seq, 3);
export const formatEnvTemplateCode = (seq: number) => single('envTemplate', seq, 3);

export type ExternalTicketProvider = 'github' | 'gitlab' | 'jira';
type Ticket = { provider: string; repo: string; kind: string; externalId: string; externalNumber: number };
const jiraKey = /^[A-Z][A-Z0-9_]+-\d+$/i;
export function formatExternalTicketKey(t: Ticket) {
  if (t.provider === 'jira' && jiraKey.test(t.externalId)) return t.externalId.toUpperCase();
  return t.repo + (t.provider === 'gitlab' && t.kind === 'pull_request' ? '!' : '#') + t.externalNumber;
}
export function externalTicketFields(ticket?: Ticket) {
  const externalTicketKey = ticket ? formatExternalTicketKey(ticket) : null;
  const externalTicketProvider: ExternalTicketProvider | null = !ticket
    ? null
    : ticket.provider === 'gitlab' || ticket.provider === 'jira'
      ? ticket.provider
      : 'github';
  return {
    externalTicketKey,
    externalTicketLabel: externalTicketKey?.match(/[#!]\d+$/)?.[0] ?? externalTicketKey,
    externalTicketProvider,
  };
}
export function ticketFromUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return;
  const issue = /^\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)\/?$/.exec(url.pathname);
  if (url.hostname === 'github.com' && issue)
    return externalTicketFields({
      provider: 'github',
      repo: issue[1]!,
      kind: issue[2] === 'pull' ? 'pull_request' : 'issue',
      externalNumber: Number(issue[3]),
      externalId: issue[3]!,
    });
  const jira = /^\/browse\/([A-Z][A-Z0-9_]+-\d+)\/?$/i.exec(url.pathname);
  if (jira)
    return externalTicketFields({
      provider: 'jira',
      repo: '',
      kind: 'issue',
      externalNumber: Number(jira[1]!.split('-')[1]),
      externalId: jira[1]!,
    });
}
const prefixes = new Map<string, Kind>(Object.entries(DISPLAY_CODE_PREFIXES).map(([k, v]) => [v, k as Kind]));
export function parseDisplayCode(raw: string) {
  const value = raw.trim();
  if (/^[\da-f]{32}$/i.test(value)) return { kind: 'trace' as const, code: value };
  if (/^[a-z][a-z0-9]*_[0-9a-hjkmnp-tv-z]{26}$/i.test(value))
    return {
      kind: 'ulid' as const,
      code: value.slice(0, value.indexOf('_')).toLowerCase() + value.slice(value.indexOf('_')).toUpperCase(),
    };
  const code = value.toUpperCase().replace(/^RUN-/, 'EXE-');
  const [prefix, first, last, ...extra] = code.split('-');
  const kind = prefixes.get(prefix!);
  if (kind) {
    if (extra.length || !first || !/^\d+$/.test(first) || !Number.isSafeInteger(Number(first))) return;
    const seq = Number(first);
    if (kind === 'execution' || kind === 'todo') {
      if (!last || !/^[1-9]\d*$/.test(last) || !Number.isSafeInteger(Number(last))) return;
      return kind === 'execution'
        ? { kind, code: formatExecutionCode(seq, Number(last)), workSeq: seq, attempt: Number(last) }
        : { kind, code: formatTodoCode(seq, Number(last)), workSeq: seq, gateSeq: Number(last) };
    }
    if (last !== undefined || !seq) return;
    return { kind, code: single(kind, seq, ['node', 'connector', 'envTemplate'].includes(kind) ? 3 : 1), seq };
  }
  if (/^(R|TC)-[\w.-]+$/.test(code))
    return { kind: code.startsWith('TC-') ? ('testCase' as const) : ('requirement' as const), code };
  if (/^(?:[\w.-]+(?:\/[\w.-]+)*)?[#!]\d+$/.test(value)) return { kind: 'externalTicket' as const, code: value };
  if (jiraKey.test(code)) return { kind: 'externalTicket' as const, code };
}
