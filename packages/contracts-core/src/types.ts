/** Cursor-based page request; `cursor` is opaque to clients. */
export interface PageRequest {
  limit: number;
  cursor?: string;
}

/** One page of results; `nextCursor` is absent on the last page. */
export interface Page<T> {
  items: readonly T[];
  nextCursor?: string;
}

/** Well-known organization identifier used for platform-level audit chains (SF-5 D-1). */
export const PLATFORM_ORG_ID = 'org_00000000000000000000000000';

/** Who did what, on behalf of which organisation, written into every audit record. */
export interface AuditContext {
  orgId: string;
  /** Member, service account or agent identity that performed the action. */
  actorId: string;
  requestId: string;
  /** Human-readable actor attribution, e.g. "<member> 经 <client>" for delegated OAuth/MCP calls. */
  actorDisplay?: string;
  /** Delegating OAuth/MCP client name when acting on behalf of a member. */
  clientName?: string;
  /** Set when the action went through the assistant (tech plan 2.19). */
  viaAssistant?: boolean;
}
