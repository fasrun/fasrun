import { it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import { simulateNotification } from './notification-routing.js';
import { renderNotificationTemplate } from './email-templates.js';
import { registerNotificationTemplates } from './notification-templates.js';
it('matches team routes, quiet windows and mandatory delivery without sending', () => {
  const rows = [
    {
      scopeRef: 'team',
      settings: {
        rules: [{ topic: 'work', severity: '*', channels: ['feishu'] }],
        dutyChatId: 'oc_1234',
        quietHours: { enabled: true, startHour: 22, endHour: 6, timeZone: 'UTC' },
      },
    },
  ];
  const simulate = (topic: string, h: string) =>
    simulateNotification(rows, 'org', topic, 'info', new Date('2027-01-01T' + h + ':00:00Z'));
  expect(simulate('work.completed', '10')).toMatchObject({
    channels: ['feishu'],
    matchedScope: 'team',
    dutyChatId: 'oc_1234',
  });
  expect(simulate('work.completed', '23')).toMatchObject({ channels: ['in_app'], inQuietHours: true });
  expect(simulate('security.alert', '23')).toMatchObject({
    mandatory: true,
    matchedScope: 'mandatory',
    channels: ['in_app', 'email'],
  });
});
it('escapes the whole message and never evaluates expressions', () => {
  expect(
    renderNotificationTemplate('<p>{{title}} {{constructor}} {{1+2}}</p>', { title: '&\'"<>' }, { htmlEscape: true }),
  ).toBe('&lt;p&gt;&amp;&#39;&quot;&lt;&gt; {{constructor}} {{1+2}}&lt;/p&gt;');
});
it('restricts template management to admins, previews, saves and resets overrides', async () => {
  const app = Fastify(),
    record = vi.fn();
  let rows: object[] = [];
  const tx = {
    select: () => ({ from: () => ({ where: () => rows }) }),
    insert: () => ({
      values: (v: object) => ({
        onConflictDoUpdate: () => {
          rows = [v];
        },
      }),
    }),
    delete: () => ({
      where: () => {
        rows = [];
      },
    }),
  };
  app.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { kind: 'member', orgId: 'org', principalId: 'm' } });
    done();
  });
  registerNotificationTemplates(
    app,
    { withOrg: (_org: string, fn: (t: typeof tx) => unknown) => fn(tx) } as never,
    { record },
    (req) => Promise.resolve(req.headers['admin'] === 'yes'),
  );
  const url = '/api/entry/v1/notification-templates',
    headers = { admin: 'yes' };
  const key = { channel: 'email', scenario: 'identity_role_changed', locale: 'zh-CN' };
  const payload = { ...key, subjectTemplate: '{{organization}}', bodyTemplate: '{{title}}' };
  try {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(403);
    expect(
      (await app.inject({ method: 'PUT', url, headers, payload: { ...payload, bodyTemplate: '{{do()}}' } })).statusCode,
    ).toBe(422);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: url + '/preview',
          headers,
          payload: { ...payload, vars: { title: '<img>' } },
        })
      ).json(),
    ).toMatchObject({ body: '&lt;img&gt;' });
    expect((await app.inject({ method: 'PUT', url, headers, payload })).statusCode).toBe(200);
    const overrides = async () =>
      (await app.inject({ url, headers }))
        .json<{ items: { overridden: boolean }[] }>()
        .items.filter((i) => i.overridden);
    expect(await overrides()).toHaveLength(1);
    expect((await app.inject({ method: 'DELETE', url, headers, query: key })).statusCode).toBe(200);
    expect(await overrides()).toHaveLength(0);
    expect(record).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});
