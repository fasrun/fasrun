import { execFileSync, spawn } from 'node:child_process';
import { accessSync, constants, statSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import type { PortalAuthSession } from './auth.js';

const chrome = [
  process.env['CHROME_BIN'],
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
].find((path) => {
  if (!path) return false;
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
});
if (!chrome) {
  const reason = 'Chrome/Chromium executable missing. Set CHROME_BIN for visual regression.';
  if (process.env['CI'] === 'true') throw new Error(reason);
  console.warn('Skipping browser tests. ' + reason);
}
const routes = [
  ['/specimen', 'ui-specimen-page'],
  ['/', 'page-workbench-home'],
  ['/works', 'page-work-list'],
  ['/agent', 'agent-page', '确认交付范围'],
  ['/todos', 'page-todo-inbox'],
  ['/admin/workflows', 'page-admin-workflows', '编排回归'],
  ['/admin/organization', 'org-info', '组织'],
  ['/admin/team/info', 'team-info', '团队'],
  ['/admin/members', 'page-admin-members'],
  ['/admin/roles', 'page-admin-roles', '权限矩阵'],
  ['/admin/integrations', 'page-admin-integrations'],
  ['/insights/costs', 'page-personal-costs'],
  ['/insights/analytics', 'page-personal-analytics'],
  ['/specs', 'page-current-specs'],
  ['/knowledge', 'page-knowledge-processes'],
] as const;
const cases = routes.flatMap(([path, id, ready]) =>
  ['light', 'dark'].map((theme) => ({
    path,
    id,
    theme,
    ready,
    url:
      path +
      '?theme=' +
      theme +
      (path === '/admin/team/info' ? '&team=team-a' : path === '/agent' ? '&work=wrk_1&todo=todo_1' : ''),
  })),
);

// Only the authenticated configuration pages need a Core response. Other routes use the portal demo dataset.
const team = { teamId: 'team-a', name: '核心研发组', slug: 'core', roles: ['team_lead'] } as const;
const org = {
  orgId: 'org-a',
  memberId: 'member-a',
  name: '星河科技',
  slug: 'xinghe',
  timezone: 'Asia/Shanghai',
  memberName: '陈月',
  orgRoles: ['org_admin'],
  allTeamsOption: false,
  teams: [team],
} as const;
const session: PortalAuthSession = {
  authMode: 'oidc',
  apiBacked: true,
  provider: 'feishu',
  user: { sub: 'ou_a', name: org.memberName, memberId: org.memberId, email: 'chen@example.org' },
  orgId: org.orgId,
  orgName: org.name,
  teamId: team.teamId,
  teamName: team.name,
  roles: ['org_admin'],
  permissions: [
    'work.view',
    'work.answer',
    'work.intervene',
    'observe.view',
    'member.manage',
    'organization.manage',
    'automation.manage',
    'team.manage',
  ],
  scopes: { currentOrgId: org.orgId, currentTeamId: team.teamId, adminScopes: [org], workbenchScopes: [org] },
};
function fixture(path: string) {
  if (path === '/auth/session') return session;
  if (path.endsWith('/scopes')) return session.scopes;
  if (path.endsWith('/profile')) return { member: { orgId: org.orgId, name: org.memberName } };
  if (path.endsWith('/permissions'))
    return {
      orgId: org.orgId,
      memberId: org.memberId,
      effective: { permissions: session.permissions.map((permission) => ({ permission, allowed: true })) },
    };
  if (path.endsWith('/works/wrk_1/session'))
    return {
      session: {
        id: 'session_1',
        orgId: org.orgId,
        workId: 'wrk_1',
        contextRef: { teamId: team.teamId },
        title: '工作会话',
      },
      participants: [{ memberId: org.memberId, name: '工作成员', role: 'owner' }],
      mentionableMembers: [{ id: org.memberId, name: '工作成员' }],
      messages: [
        {
          id: 'msg_1',
          orgId: org.orgId,
          ownerMemberId: org.memberId,
          conversationId: 'session_1',
          role: 'assistant',
          visibility: 'private_only',
          content: '已完成审阅',
          sources: [],
          createdAt: '2026-12-31T00:00:00Z',
        },
      ],
      activeTodos: [
        {
          id: 'todo_1',
          workId: 'wrk_1',
          title: '确认交付范围',
          status: 'pending',
          assigneeMemberIds: [org.memberId],
          kind: 'spec_review',
          decisionCard: {
            options: [{ id: 'approve', value: 'approve', label: '确认' }],
            blockingReason: '核对工作目标',
            supportsContextRerun: true,
          },
          createdAt: '2026-12-31T00:01:00Z',
        },
      ],
      lastEventSeq: 1,
    };
  if (path.endsWith('/works/wrk_1'))
    return {
      id: 'wrk_1',
      workKey: 'FR-123',
      teamId: team.teamId,
      workStatus: 'executing',
      canObserve: true,
      availableActions: ['pause', 'cancel'],
      runs: [
        {
          id: 'run_1',
          status: 'running',
          attemptNumber: 1,
          executionCode: 'RUN-1',
          canSteer: true,
          updatedAt: '2026-12-31T00:00:10Z',
          startedAt: '2026-12-31T00:00:00Z',
          progress: { currentStep: '验证变更', planItems: [{ text: '检查规格', status: 'completed' }] },
          instructions: [{ messageId: 'ins_1', text: '补充用例', sentAt: '2026-12-31T00:00:05Z', status: 'delivered' }],
        },
      ],
      steps: [],
      layers: [],
    };
  if (path.endsWith('/runs/run_1/logs')) return { items: [{ seq: 1, stream: 'stdout', text: '正在校验规格' }] };
  if (path.endsWith('/assistant/gateway')) return { orgId: org.orgId, teamId: team.teamId, status: 'unconfigured' };
  if (path.endsWith('/permission-rules')) return { canAdmin: true, items: [] };
  if (path.endsWith('/organization/info')) return { name: org.name, logoPng: null, timezone: org.timezone };
  if (path.endsWith('/teams/team-a/info')) return { id: team.teamId, name: team.name, logoPng: null };
  if (path.endsWith('/catalog/steps')) return { items: [{ key: 'workflow.human', version: '1.0.0', resumable: true }] };
  if (path.endsWith('/definitions'))
    return {
      items: [
        {
          id: 'wfd_' + '1'.repeat(26),
          teamId: team.teamId,
          name: '编排回归',
          status: 'draft',
          version: 0,
          published: null,
          graph: {
            nodes: [
              {
                id: 'start',
                kind: 'step',
                catalogKey: 'workflow.human',
                catalogVersion: '1.0.0',
                waitKind: 'human',
                dependsOn: [],
                inputs: {},
              },
            ],
          },
        },
      ],
    };
  return { items: [] };
}

it.runIf(chrome)(
  'renders the production portal in both themes with layered CSS, compact geometry and axe AA',
  async () => {
    const require = createRequire(import.meta.url);
    mkdirSync('dist', { recursive: true });
    const tmp = mkdtempSync(join(process.cwd(), 'dist/visual-'));
    const dist = join(tmp, 'web');
    const errors: string[] = [];
    let index = 0;
    const done = Promise.withResolvers<void>();
    const server = createServer((req, res) => {
      void serve(req, res).catch((error: unknown) => {
        res.writeHead(500).end();
        done.reject(error);
      });
    });
    async function serve(req: IncomingMessage, res: ServerResponse) {
      const path = new URL(req.url!, 'http://localhost').pathname;
      const current = cases[index];
      if (path === '/report' && current && req.method === 'POST') {
        let data = '';
        for await (const chunk of req) data += chunk;
        const issues = JSON.parse(data) as string[];
        errors.push(...issues.map((issue) => current.url + ' ' + issue));
        const next = cases[++index];
        res.end(next?.url ?? '');
        if (!next) done.resolve();
        return;
      }
      if (path === '/axe.js') {
        res.setHeader('Content-Type', 'text/javascript');
        res.end(readFileSync(require.resolve('axe-core/axe.min.js')));
        return;
      }
      if (path.startsWith('/api/') || path.startsWith('/auth/')) {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(fixture(path)));
        return;
      }
      if (current && path === current.path) {
        const probe = readFileSync(new URL('../test/visual-probe.js', import.meta.url), 'utf8');
        const login = current.ready ? '<meta name="fasrun-auth" content="oidc">' : '';
        res.setHeader('Content-Type', 'text/html;charset=utf-8');
        res.end(
          readFileSync(join(dist, 'index.html'), 'utf8').replace(
            '<head>',
            () =>
              '<head>' +
              login +
              '<script src="/axe.js"></script><script>globalThis.scenario=' +
              JSON.stringify(current) +
              ';(()=>{' +
              probe +
              '})();</script>',
          ),
        );
        return;
      }
      if (path.startsWith('/static/') && existsSync(join(dist, path))) {
        res.setHeader(
          'Content-Type',
          path.endsWith('.css') ? 'text/css' : path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
        );
        res.end(readFileSync(join(dist, path)));
        return;
      }
      res.writeHead(404).end();
    }
    try {
      // Build in isolation so CSS Modules match their JS even on a clean or cached workspace.
      execFileSync(
        process.execPath,
        [join(dirname(require.resolve('@rsbuild/core/package.json')), 'bin/rsbuild.js'), 'build', '--dist-path', dist],
        { env: { ...process.env, NODE_ENV: 'production' } },
      );
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw Error('Missing HTTP address');
      const child = spawn(
        chrome!,
        [
          '--headless',
          '--disable-background-networking',
          '--disable-gpu',
          '--no-first-run',
          '--window-size=1600,1100',
          '--user-data-dir=' + join(tmp, 'profile'),
          'http://127.0.0.1:' + addr.port + cases[0]!.url,
        ],
        { stdio: 'ignore' },
      );
      const exited = new Promise<void>((resolve) =>
        child.once('close', () => {
          resolve();
          done.reject(Error('Chrome exited early'));
        }),
      );
      child.once('error', done.reject);
      const timeout = setTimeout(() => done.reject(Error('Chrome timeout ' + cases[index]?.url)), 100000);
      try {
        await done.promise;
      } finally {
        clearTimeout(timeout);
        child.kill();
        await exited;
      }
      expect(index).toBe(cases.length);
      expect(errors).toEqual([]);
    } finally {
      server.close();
      server.closeAllConnections();
      rmSync(tmp, { recursive: true, force: true, maxRetries: 4 });
    }
  },
  130000,
);
