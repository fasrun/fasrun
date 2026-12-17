// Official Example 1: WASM Sandbox Ticket System Adapter (SF-9 T002, D-2, R-platform-024.S1).
// Demonstrates secretRef header injection via outbound proxy (zero plaintext secret access).
export interface TicketInput {
  readonly ticketKey: string;
}

export interface TicketOutput {
  readonly externalId: string;
  readonly title: string;
  readonly status: string;
  readonly trust: 'untrusted';
}

export async function fetchTicket(
  input: TicketInput,
  services: {
    readonly config: { get<T = unknown>(scope: { orgId: string }, key: string): Promise<T | undefined> };
    readonly outbound: {
      fetch(req: {
        url: string;
        method: 'GET' | 'POST';
        secretHeaders?: Record<string, string>;
      }): Promise<{ status: number; body: string }>;
    };
  },
  orgId: string,
): Promise<TicketOutput> {
  const baseUrl = (await services.config.get<string>({ orgId }, 'ticketApiBaseUrl')) ?? 'https://tickets.xinghe.test';
  const res = await services.outbound.fetch({
    url: `${baseUrl}/api/issues/${encodeURIComponent(input.ticketKey)}`,
    method: 'GET',
    secretHeaders: { Authorization: 'TICKET_API_TOKEN' },
  });
  const parsed = JSON.parse(res.body) as { id?: string; title?: string; status?: string };
  return {
    externalId: parsed.id ?? input.ticketKey,
    title: parsed.title ?? `Ticket ${input.ticketKey}`,
    status: parsed.status ?? 'open',
    trust: 'untrusted',
  };
}
