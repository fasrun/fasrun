export function executionRedirect(url: string) {
  const [path, query] = url.split('?');
  const params = new URLSearchParams(query);
  const match = /^\/admin\/(?:team\/)?(dispatch|traces|nodes|usage-insights|proactive)\/?$/.exec(path ?? '');
  if (!match || (match[1] === 'proactive' && !params.get('observation'))) return;
  const analytics = match[1] === 'usage-insights';
  const nodes = match[1] === 'nodes';
  params.delete('tab');
  const result = new URLSearchParams();
  if (!nodes)
    result.set(
      'tab',
      analytics ? 'attribution' : match[1] === 'dispatch' ? 'queue' : match[1] === 'proactive' ? 'proactive' : 'traces',
    );
  params.forEach((value, key) => result.append(key, value));
  return (
    (analytics ? '/insights/analytics' : nodes ? '/machines' : '/works') + (result.size ? '?' + result.toString() : '')
  );
}
