export interface TicketReference {
  externalTicketKey?: string | null | undefined;
  externalTicketLabel?: string | null | undefined;
  externalTicketProvider?: string | null | undefined;
  externalUrl?: string | null | undefined;
}
export function TicketBadge({ ticket }: { ticket: TicketReference }) {
  const {
    externalTicketProvider: provider,
    externalTicketKey: key,
    externalTicketLabel: label,
    externalUrl: url,
  } = ticket;
  if (!key) return null;
  const text = (provider === 'jira' ? 'Jira' : provider === 'gitlab' ? 'GitLab' : 'GitHub') + ' ' + (label ?? key);
  const style = { fontSize: 12, whiteSpace: 'nowrap' as const, color: 'var(--fasrun-color-accent)', fontWeight: 500 };
  return url?.startsWith('https://') ? (
    <a
      title={key}
      style={style}
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
    >
      {text} ↗
    </a>
  ) : (
    <span title={key} style={style}>
      {text}
    </span>
  );
}
