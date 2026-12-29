import type { Contact } from './feishu-directory.js';

async function slack<T>(method: string, init: RequestInit) {
  const response = await fetch('https://slack.com/api/' + method, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Slack unavailable');
  const data = (await response.json()) as T & { ok: boolean };
  if (!data.ok) throw new Error('Slack denied request');
  return data;
}
export function slackAuthorize(clientId: string, redirect: string, state: string) {
  if (new URL(redirect).protocol !== 'https:') throw new Error('HTTPS required');
  return (
    'https://slack.com/oauth/v2/authorize?' +
    new URLSearchParams({ client_id: clientId, redirect_uri: redirect, state, scope: 'users:read' }).toString()
  );
}
export async function slackGrant(clientId: string, secret: string, redirect: string, code: string) {
  const grant = await slack<{ access_token: string; team: { id: string } }>('oauth.v2.access', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, redirect_uri: redirect, code }),
  });
  if (!grant.access_token || !grant.team?.id) throw new Error('Expected workspace install');
  return { ...(await syncSlack(grant.access_token, grant.team.id)), botToken: grant.access_token };
}
interface SlackUser {
  id: string;
  team_id?: string;
  deleted?: boolean;
  is_bot?: boolean;
  is_app_user?: boolean;
  is_stranger?: boolean;
  real_name?: string;
  name: string;
  profile?: { email?: string; display_name?: string };
}
export class SlackWorkspaceMismatch extends Error {}
export async function syncSlack(token: string, expected?: string) {
  const headers = { authorization: 'Bearer ' + token };
  const { team_id: team, team: name } = await slack<{ team_id: string; team: string }>('auth.test', { headers });
  if (!/^T[A-Z0-9]+$/.test(team)) throw new Error('Unexpected workspace');
  if (expected && expected !== team) throw new SlackWorkspaceMismatch('Unexpected workspace');
  let cursor = '';
  const seen = new Set<string>();
  const people = new Map<string, Contact>();
  do {
    if (seen.has(cursor)) throw new Error('Duplicate cursor');
    seen.add(cursor);
    const query = new URLSearchParams({ limit: '200' });
    if (cursor) query.set('cursor', cursor);
    const result = await slack<{ members: SlackUser[]; response_metadata?: { next_cursor?: string } }>(
      'users.list?' + query.toString(),
      { headers },
    );
    for (const u of result.members) {
      if (
        u.is_bot ||
        u.is_app_user ||
        u.is_stranger ||
        u.id === 'USLACKBOT' ||
        (u.team_id && u.team_id !== team) ||
        !/^[UW][A-Z0-9]+$/.test(u.id)
      )
        continue;
      people.set(u.id, {
        ...(u.profile?.email ? { email: u.profile.email } : {}),
        subject: team + '.' + u.id,
        active: !u.deleted,
        name: u.real_name || u.profile?.display_name || u.name,
        department: '@' + u.name,
      });
    }
    cursor = result.response_metadata?.next_cursor?.trim() ?? '';
  } while (cursor);
  if (!people.size) throw new Error('No workspace users');
  return { people: [...people.values()], team, name };
}
