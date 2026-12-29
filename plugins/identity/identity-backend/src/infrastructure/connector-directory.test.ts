import { afterEach, expect, it, vi } from 'vitest';
import { syncFeishuDirectory } from './feishu-directory.js';
import { syncSlack } from './slack-directory.js';
import { connectorDirectory } from '../application/directory-sync-service.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('keeps resigned and frozen Feishu users with their nested department path', async () => {
  const pages = [
    { code: 0, tenant_access_token: 'test' },
    { code: 0, data: { department_ids: ['0'] } },
    {
      code: 0,
      data: {
        items: [
          { open_department_id: 'eng', parent_department_id: '0', name: '研发' },
          { open_department_id: 'qa', parent_department_id: 'eng', name: '测试' },
        ],
      },
    },
    { code: 0, data: {} },
    { code: 0, data: {} },
    {
      code: 0,
      data: {
        items: [
          { open_id: 'ou_a', name: 'A', status: { is_frozen: true } },
          { open_id: 'ou_b', name: 'B', status: { is_resigned: true } },
        ],
      },
    },
  ];
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(pages.shift())));
  const { people } = await syncFeishuDirectory('app', 'test');
  expect(people).toHaveLength(2);
  for (const person of people)
    expect(person).toMatchObject({
      active: false,
      departmentPath: [
        { id: 'eng', name: '研发' },
        { id: 'qa', name: '测试' },
      ],
    });
});

it('retains Slack deletion events and omits team mappings for connector runs', async () => {
  const pages = [
    { ok: true, team_id: 'T1', team: 'test' },
    { ok: true, members: [{ id: 'U1', name: 'Alice', deleted: true, profile: { email: 'a@slack.example' } }] },
  ];
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(pages.shift())));
  const { people } = await syncSlack('token', 'T1');
  expect(people).toMatchObject([{ subject: 'T1.U1', active: false }]);
  const candidates = () =>
    Promise.resolve(
      people.map((p) => ({
        externalProvider: 'slack' as const,
        externalUserId: p.subject,
        name: p.name,
        email: p.email!,
        active: !!p.active,
      })),
    );
  const { payload } = await connectorDirectory({ candidates }, 'org', 'slack');
  expect(payload.deactivateMissing).toBe(false);
  expect(payload.members[0]).toMatchObject({ active: false, externalSubject: 'T1.U1' });
  expect(payload.members[0]).not.toHaveProperty('teamSlugs');
  await expect(connectorDirectory({ candidates: () => Promise.resolve([]) }, 'org', 'slack', true)).rejects.toThrow(
    '通讯录不完整',
  );
});
