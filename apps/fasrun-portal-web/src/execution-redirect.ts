export function executionRedirect(url: string) {
  const [path, query] = url.split('?');
  const match = /^\/admin\/(?:team\/)?(dispatch|traces|nodes)\/?$/.exec(path ?? '');
  if (!match) return;
  const params = new URLSearchParams(query);
  const nodes = match[1] === 'nodes';
  params.delete('tab');
  const result = new URLSearchParams();
  if (!nodes) result.set('tab', match[1] === 'dispatch' ? 'queue' : 'traces');
  params.forEach((value, key) => result.append(key, value));
  return (nodes ? '/machines' : '/works') + (result.size ? '?' + result.toString() : '');
}
