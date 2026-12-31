// @vitest-environment happy-dom
import type { PortalAuthSession } from './auth.js';
import { preferenceKey } from './web/shell/language.js';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import axe from 'axe-core';
import { FasrunThemeProvider } from '@fasrun/ui';
import { AdminProactiveWorkPage, CreateWorkPage, type CreateWorkPageProps } from '@fasrun/plugin-orchestration-web';
import { adminData } from './web/api/admin.js';
import { portalApi } from './web/api/portal-api.js';
import { QuickComposer, ComposerModal, persistWizard, readWizard } from './web/WorkComposer.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('isolates wizard drafts and restores the provider and replan limit without caching ticket details', () => {
  const scope = 'org/member/team';
  persistWizard(scope, {
    title: '草稿',
    goal: '验收',
    repo: 'org/repo',
    maxReplans: 4,
    editorState: {
      direct: false,
      kind: 'ticket',
      provider: 'Jira',
      query: '',
      replans: '4',
      choice: '',
      customId: '',
      levelOverride: undefined,
      reference: {
        id: 'item',
        repo: 'org/repo',
        kind: 'ticket',
        title: 'private',
        label: 'private',
        summary: 'private',
      },
    },
  });
  expect(readWizard('org/other/team')).toBeUndefined();
  expect(readWizard(scope)?.draft).toMatchObject({
    maxReplans: 4,
    editorState: { provider: 'Jira', reference: { id: 'item' } },
  });
  expect(JSON.stringify(readWizard(scope))).not.toContain('private');
  persistWizard(scope);
  expect(readWizard(scope)).toBeUndefined();
});

it.each(['light', 'dark'] as const)(
  'work composer %s preserves the base branch and limits edits by stage',
  async (theme) => {
    const container = document.createElement('main');
    container.setAttribute('data-fasrun-focus', '');
    const toggle = vi.fn();
    const loadRequiredChecks = vi.fn(() => Promise.resolve(['spec-first', 'dco', 'commitlint', 'changesets', 'lint']));
    document.body.appendChild(container);
    const root = createRoot(container);
    const repo = 'team/project';
    const save = vi.fn<NonNullable<CreateWorkPageProps['edit']>['save']>();
    const base: CreateWorkPageProps = {
      inDrawer: true,
      orgName: '研发',
      syncTickets: vi.fn(() => Promise.resolve({ accepted: 1, pending: 0, duplicates: 0 })),
      openAssistant: vi.fn(),
      teams: [{ teamId: 'team', teamName: '交付组' }],
      repos: [{ repo, teamId: 'team', defaultProcessKey: '', defaultAutonomyLevel: 'L1' }],
      loadOptions: () =>
        Promise.resolve({ branch: 'main', canManageAutomation: true, knowledge: [], nodes: [], references: [] }),
      onSubmit: vi.fn(),
      loadSpecs: vi.fn(() => Promise.resolve([{ id: 'R-sync-001', title: '节点同步' }])),
      onCancel: vi.fn(),
    };
    const click = (node: Element | null | undefined) => {
      expect(node).toBeTruthy();
      act(() => {
        (node as HTMLElement).click();
      });
    };
    const check = async () => {
      const result = await axe.run(container);
      expect(
        result.violations
          .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
          .map((v) => [v.id, v.nodes.map((n) => n.target)]),
      ).toEqual([]);
    };
    try {
      for (const stage of ['open', 'drafted', 'locked'] as const) {
        await act(async () => {
          await Promise.resolve();
          root.render(
            <FasrunThemeProvider theme={theme}>
              <ComposerModal name="编辑工作" close={base.onCancel}>
                <CreateWorkPage
                  {...base}
                  key={stage}
                  initialTitle="月度导出"
                  composer="edit"
                  seed={{
                    title: '月度导出',
                    goal: '按月筛选',
                    workType: 'feature',
                    callMode: 'team_api',
                    maxReplans: 2,
                    launch: {
                      branch: 'release',
                      executor: 'auto',
                      permission: 'policy',
                      specLevel: 'standard',
                      placement: 'auto',
                      endMode: 'open_pr',
                    },
                  }}
                  edit={{ stage, repo, workKey: 'WRK-101', description: '按月筛选', save }}
                />
              </ComposerModal>
            </FasrunThemeProvider>,
          );
        });
        await check();
        const type = container.querySelector('[data-testid=create-work-type]');
        const button = container.querySelector<HTMLButtonElement>('[data-testid=edit-work-submit]');
        expect(button?.disabled).toBe(true);
        if (stage === 'locked') {
          expect(type).toBeNull();
          const input = container.querySelector<HTMLInputElement>('input[name=title]')!;
          act(() => {
            Reflect.set(HTMLInputElement.prototype, 'value', '修正月度导出', input);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          });
          click(button);
          expect(save).toHaveBeenLastCalledWith({ title: '修正月度导出', description: '按月筛选' });
        } else {
          expect(!!container.querySelector('[data-testid=create-work-level-standard]')).toBe(stage === 'open');
          click(type);
          click([...container.querySelectorAll('[role=option]')].find((n) => n.textContent?.includes('缺陷修复')));
          click(button);
          expect(save.mock.lastCall?.[0]).toMatchObject({
            configuration: { workType: 'bug', launch: { branch: 'release', specLevel: 'standard' } },
          });
        }
      }
      expect(save).toHaveBeenCalledTimes(3);
      for (const mode of ['wizard', 'quick'] as const) {
        loadRequiredChecks.mockClear();
        await act(async () => {
          await Promise.resolve();
          root.render(
            <FasrunThemeProvider theme={theme}>
              <CreateWorkPage
                {...base}
                composer={mode}
                requestKey="request-42"
                loadScheduleAccount={() => Promise.resolve('svc-runner')}
                loadBudget={() => Promise.resolve({ used: 32, warning: false, organization: false })}
                loadRequiredChecks={loadRequiredChecks}
                key={mode}
                {...(mode === 'quick'
                  ? {
                      loadOptions: () =>
                        Promise.resolve({
                          branch: 'main',
                          knowledge: [{ id: 'k1', title: '安全开发规范' }],
                          nodes: [],
                          references: [],
                        }),
                      quick: { keepOpen: false, expand: vi.fn(), toggle, remember: vi.fn() },
                    }
                  : {
                      loadMachineDetails: () =>
                        Promise.resolve([
                          { nodeId: 'self', osArch: 'darwin/arm64', version: '1' },
                          { nodeId: 'shared', osArch: 'linux/x64', version: '1' },
                        ]),
                      loadOptions: () =>
                        Promise.resolve({
                          branch: 'main',
                          knowledge: [],
                          canManageIntegrations: true,
                          canManageKnowledge: true,
                          specPrAvailable: true,
                          specFirst: true,
                          ticketProviders: ['github'],
                          ticketIntegrations: [
                            {
                              id: 'connected',
                              provider: 'github',
                              name: '项目',
                              healthStatus: 'healthy',
                              writebackSupported: true,
                            },
                          ],
                          repairPolicy: { autoRepair: true, maxRepairs: 3 },
                          processes: {
                            defaultId: 'flow',
                            items: [
                              {
                                id: 'flow',
                                name: '研发',
                                version: 1,
                                allowed: ['standard', 'clarify'],
                                defaultLevel: 'standard',
                              },
                            ],
                          },
                          supportsPoolScope: true,
                          nodes: [
                            {
                              id: 'self',
                              owned: true,
                              name: 'local',
                              online: true,
                              personal: true,
                              teamApi: true,
                              active: 0,
                              capacity: 2,
                              executors: [
                                {
                                  executorKey: 'codex',
                                  personalSubscriptionLoggedIn: true,
                                  models: [
                                    {
                                      id: 'reported-codex',
                                      supportedEfforts: ['medium', 'high'],
                                      defaultEffort: 'medium',
                                    },
                                  ],
                                },
                                { executorKey: 'agy', personalSubscriptionLoggedIn: true },
                                { executorKey: 'claude-code', personalSubscriptionLoggedIn: false },
                              ],
                            },
                            {
                              id: 'shared',
                              owned: false,
                              name: 'runner-02',
                              online: true,
                              teamApi: true,
                              personal: false,
                              active: 0,
                              capacity: 4,
                            },
                            {
                              id: 'full',
                              name: 'busy',
                              owned: true,
                              online: true,
                              teamApi: true,
                              personal: false,
                              active: 2,
                              capacity: 2,
                            },
                            {
                              id: 'offline',
                              name: 'offline',
                              owned: false,
                              online: false,
                              teamApi: true,
                              personal: false,
                              active: 0,
                              capacity: 2,
                            },
                          ],
                          references: [
                            {
                              provider: 'github',
                              integrationId: 'connected',
                              writebackSupported: true,
                              state: 'open',
                              externalUrl: 'https://github.com/team/project/issues/214',
                              repo,
                              kind: 'ticket' as const,
                              label: repo + '#214',
                              title: '修复重试',
                              id: 'issue',
                            },
                            {
                              repo,
                              kind: 'chat' as const,
                              label: '飞书群 · 研发值班',
                              title: '研发值班',
                              id: 'chat1',
                              channel: 'feishu_qa' as const,
                              messageCount: 2,
                              excerpt: '问：排班\n答：周一',
                            },
                            {
                              repo,
                              kind: 'chat' as const,
                              label: '值班交接',
                              title: '值班交接',
                              id: 'chat2',
                              channel: 'workbench_assistant' as const,
                              messageCount: 4,
                              excerpt: '本人消息',
                            },
                            {
                              repo: 'other/repo',
                              kind: 'chat' as const,
                              label: '其他项目',
                              title: '其他项目',
                              id: 'other',
                            },
                            {
                              repo,
                              kind: 'schedule' as const,
                              label: '0 3 * * *（Asia/Taipei · 夜间巡检）',
                              title: '夜间巡检',
                              id: 'same',
                            },
                            { repo, kind: 'webhook' as const, label: '入站通知', title: '通知', id: 'same' },
                          ],
                        }),
                    })}
              />
            </FasrunThemeProvider>,
          );
        });
        await check();
        const md = container.querySelector('.md-editor');
        if (mode === 'quick') {
          expect(md).toBeNull();
          expect(container.textContent).toContain('完整配置（关联工单/定时/节点）');
          expect(container.querySelectorAll('.wc-pills [role=combobox]')).toHaveLength(4);
          expect(container.querySelector('.wc-shortcut')?.textContent).toBe('⌘↵');
          click(container.querySelector('.wc-actions label span'));
          expect(toggle).toHaveBeenCalledTimes(1);
          const route = container.querySelector<HTMLElement>('.wc-quick-body .wc-route')!;
          expect(loadRequiredChecks).not.toHaveBeenCalled();
          await act(async () => {
            route.focus();
            await Promise.resolve();
          });
          expect(loadRequiredChecks).toHaveBeenCalledWith(repo, expect.any(AbortSignal));
          expect(container.querySelector('[role=tooltip]')?.textContent).toContain('类型 = 新功能 · 深度 = 标准规格');
          expect([...container.querySelectorAll('.wc-route-gates span')].map((n) => n.textContent)).toEqual([
            'Spec-First',
            'DCO',
            'Conventional Commits',
            'Changeset',
            '5 项 CI',
          ]);
          await check();
          act(() => {
            route.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          });
          expect(container.querySelector('[role=tooltip]')).toBeNull();
          const goal = container.querySelector<HTMLTextAreaElement>('.wc-copy textarea')!;
          await act(async () => {
            goal.focus();
            Reflect.set(HTMLTextAreaElement.prototype, 'value', '参照 #', goal);
            goal.setSelectionRange(4, 4);
            goal.dispatchEvent(new Event('input', { bubbles: true }));
            await Promise.resolve();
          });
          const options = container.querySelectorAll<HTMLButtonElement>('.wc-copy .wc-mentions button');
          expect([...options].map((n) => n.querySelector('span')?.textContent)).toEqual([
            '#安全开发规范',
            '#R-sync-001',
          ]);
          expect([...options].map((n) => n.querySelector('small')?.textContent)).toEqual(['知识与工作流', '现行规格']);
          await check();
          const option = options[1]!;
          act(() => option.focus());
          click(option);
          expect(goal.value).toBe('参照 #R-sync-001 ');
          expect(container.querySelector('.wc-mentions')).toBeNull();
          const describe = async (value: string, pos = value.length) => {
            await act(async () => {
              await Promise.resolve();
              Reflect.set(HTMLTextAreaElement.prototype, 'value', value, goal);
              goal.setSelectionRange(pos, pos);
              goal.dispatchEvent(new Event('input', { bubbles: true }));
            });
          };
          const press = (key: string) =>
            act(() => {
              goal.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            });
          await describe('参照 #同步 后文', 6);
          expect(container.querySelectorAll('.wc-mentions button')).toHaveLength(1);
          press('Tab');
          expect(goal.value).toBe('参照 #R-sync-001  后文');
          await describe('参照 #');
          press('ArrowDown');
          expect(container.querySelector('.wc-mentions [aria-selected=true]')?.textContent).toContain('R-sync-001');
          press('ArrowUp');
          press('Enter');
          expect(goal.value).toBe('参照 「安全开发规范」');
          await describe('#安规');
          expect(container.querySelector('.wc-mentions button')?.textContent).toContain('安全开发规范');
          press('Escape');
          expect(container.querySelector('.wc-mentions')).toBeNull();
          expect(base.loadSpecs).toHaveBeenCalledTimes(2);
          expect(container.querySelector('.wc-online[data-offline=true]')).toBeTruthy();
          expect(container.textContent).toContain('当前无在线节点，提交后将进入排队');
          expect(route.textContent).toContain('Codex 均衡档');
          await describe('a'.repeat(3201));
          expect(container.querySelector('.wc-counter')?.textContent).toBe('3201 / 4000');
          click(container.querySelector('[data-testid=create-work-submit]'));
          expect(container.querySelector('.wc-quick-body [role=alert]')?.textContent).toContain('请填写工作标题');
          expect(document.activeElement?.id).toBe('wc-title');
          continue;
        }
        const tabs = container.querySelectorAll('[aria-label=来源] button');
        expect([...tabs].map((n) => n.textContent)).toEqual([
          '站内直提',
          '第三方工单',
          '对话入口',
          '定时 / Webhook 规则',
        ]);
        expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');
        expect(container.querySelector('.wc-branch output')?.textContent).toBe('main');
        expect(loadRequiredChecks).toHaveBeenCalledTimes(1);
        for (const section of ['.wc-gates', '.wc-summary']) {
          expect(container.querySelector(section)?.textContent).toContain('5 项 CI');
        }
        const input = container.querySelector<HTMLTextAreaElement>('#wc-goal')!;
        const typeGoal = (value: string) =>
          act(() => {
            Reflect.set(HTMLTextAreaElement.prototype, 'value', value, input);
            input.setSelectionRange(value.length, value.length);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          });
        const key = (key: string, ctrlKey = false) =>
          act(() => {
            input.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }));
          });
        expect(container.querySelector('.wc-summary')?.textContent).toContain('68%');
        expect(container.textContent).toContain('最多 3 次 · CI 失败自动续修');
        expect(container.querySelector('.md-footer-stats')?.textContent).toContain('/ 4000');
        expect(container.querySelector('.wc-placement .wc-stats')?.textContent).toContain('3/4 在线 · 6 空闲槽位');
        await act(async () => {
          container.querySelector<HTMLButtonElement>('.wc-placement-mode:last-child')!.click();
          await Promise.resolve();
        });
        const inline = container.querySelector('[data-testid=create-work-node-self]');
        expect(inline).toBeTruthy();
        click(container.querySelector('.wc-pool-expand'));
        const drawer = container.querySelector('.wc-pool-drawer');
        expect(container.querySelector('[data-testid=create-work-node-self]')).toBe(inline);
        expect(drawer?.querySelector('.wc-pool-foot')).toBeNull();
        expect([...drawer!.querySelectorAll('.wc-pool-group')].map((n) => n.textContent)).toEqual([
          '我的机器2/2 在线',
          '团队共享节点1/2 在线',
        ]);
        expect([...drawer!.querySelectorAll('.wc-pool-name')].map((n) => n.textContent)).toEqual([
          'local',
          'busy',
          'runner-02',
          'offline',
        ]);
        expect(container.querySelector('select')).toBeNull();
        const [sort, arch, executor] = drawer!.querySelectorAll<HTMLButtonElement>('[role=combobox]');
        expect([sort, arch, executor].map((control) => control?.getAttribute('aria-label'))).toEqual([
          '节点排序',
          '架构',
          '按执行器筛选',
        ]);
        const nodeNames = () => [...drawer!.querySelectorAll('.wc-pool-name')].map((n) => n.textContent);
        const pressSelect = (control: HTMLButtonElement, key: string) =>
          act(() => {
            control.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
          });
        const pick = (control: HTMLButtonElement, label: string) => {
          click(control);
          click([...drawer!.querySelectorAll('[role=option]')].find((o) => o.textContent === label));
          expect(control.textContent).toBe(label);
        };
        click(sort);
        pressSelect(sort!, 'ArrowDown');
        pressSelect(sort!, 'Enter');
        expect(sort?.textContent).toBe('按主机名 A-Z');
        expect(nodeNames()).toEqual(['busy', 'local', 'offline', 'runner-02']);
        pick(arch!, 'Linux x86_64');
        expect(nodeNames()).toEqual(['runner-02']);
        pick(arch!, '全部架构');
        click(executor);
        await check();
        pressSelect(executor!, 'Escape');
        expect(drawer?.querySelector('[role=listbox]')).toBeNull();
        expect(drawer?.isConnected).toBe(true);
        pick(executor!, 'Codex');
        expect(nodeNames()).toEqual(['local']);
        pick(executor!, '全部执行器');
        expect(base.onSubmit).not.toHaveBeenCalled();
        const local = drawer?.querySelector('[data-testid=drawer-node-self]');
        expect(local?.getAttribute('aria-pressed')).toBe('true');
        expect([...local!.querySelectorAll('.wc-pool-badges small')].map((n) => n.textContent)).toEqual([
          'Claude Code',
          'Codex',
          'AGY',
        ]);
        expect(drawer?.querySelector('[data-testid=drawer-node-full]')?.textContent).toContain('满载');
        expect(drawer?.querySelector<HTMLElement>('[data-testid=drawer-node-full] .wc-pool-load i')?.style.width).toBe(
          '100%',
        );
        expect(drawer?.querySelector('[data-testid=drawer-node-offline]:disabled')?.textContent).toContain('离线');
        click(drawer?.querySelector('[data-testid=drawer-node-shared]'));
        expect(local?.getAttribute('aria-pressed')).toBe('false');
        expect(drawer?.querySelector('.wc-stats strong')?.textContent).toBe('runner-02');
        click(drawer?.querySelector('.wc-stats button'));
        expect(container.querySelector('[data-testid=create-work-node-self]')).toBe(inline);
        click(container.querySelector('[data-testid=create-work-node-auto]'));
        click(container.querySelector('[data-testid=create-work-callmode-personal]'));
        expect(container.querySelector('.wc-credential')?.textContent).toContain('已就绪');
        click(container.querySelector('.wc-single-toggle input'));
        expect(container.querySelector('.wc-single-fields [aria-label=模型]')?.textContent).toContain(
          'reported-codex（节点实报）',
        );
        expect(container.querySelector('.wc-single-fields [aria-label=推理强度]')?.textContent).toContain('均衡');
        click(container.querySelector('[data-testid=create-work-callmode-team]'));
        click(container.querySelector('[aria-label=自动池范围偏好] button:last-child'));
        expect(container.querySelector('[aria-label=自动池范围偏好] [aria-pressed=true]')?.textContent).toBe(
          '仅团队共享节点',
        );
        expect(container.querySelector('.wc-single-fields')).toBeTruthy();
        click(container.querySelector('.wc-single-toggle input'));
        expect(container.querySelector('.wc-single-fields')).toBeNull();
        click(container.querySelector('.wc-context-chips button'));
        expect(input.value).toContain('#R-sync-001');
        click(container.querySelector('.wc-context-chips button'));
        expect(input.value).toBe('');
        click(container.querySelector('.wc-delivery-options button:last-child'));
        expect(container.querySelector('.wc-summary ol')?.textContent).not.toContain('编码');
        expect([...container.querySelectorAll('.wc-summary ol li')].map((n) => n.firstChild?.textContent)).toEqual([
          '接收与路由',
          '上下文澄清',
          '输出澄清结论',
        ]);
        click(container.querySelector('.wc-delivery-options button:first-child'));
        expect(container.querySelector('.wc-summary ol')?.textContent).toContain('编码');
        expect(md?.querySelector('.mode-edit')).toBeTruthy();
        click(md?.querySelector('.md-modes button:nth-child(2)'));
        expect(md?.querySelector('.mode-split')).toBeTruthy();
        click(md?.querySelector('.md-empty button'));
        const inserted = input.value;
        expect(inserted).toContain('### 验收清单');
        expect(inserted).toContain('### 范围与边界');
        expect(inserted).not.toContain('#SPEC-');
        expect(md?.querySelector('.md-footer-stats')?.textContent).toContain('0/3');
        click(md?.querySelector('.md-preview input:not(:checked)'));
        expect(md?.querySelector('.md-footer-stats')?.textContent).toContain('1/3');
        key('z', true);
        expect(input.value).toBe(inserted);
        key('z', true);
        click(md?.querySelector('.md-footer button'));
        expect(input.value).toBe(inserted);
        expect(md?.querySelectorAll('.md-preview input')).toHaveLength(3);
        key('z', true);
        expect(input.value).toBe('');
        const sample = [
          '目标',
          '```text',
          '- [ ] 示例',
          '```',
          '- [x] 一',
          '- [ ] 二',
          '<img src=x> [风险](javascript:bad) [文档](https://example.com)',
        ].join('\n');
        typeGoal(sample);
        expect(md?.querySelector('.md-footer-stats')?.textContent).toContain('1/2');
        expect(md?.querySelector('img')).toBeNull();
        expect(md?.querySelectorAll('a')).toHaveLength(1);
        click(md?.querySelector('.md-modes button:last-child'));
        click(md?.querySelector('.md-preview input:not(:checked)'));
        expect(input.value).toBe(sample.replace('- [ ] 二', '- [x] 二'));
        expect(md?.querySelector('.md-footer-stats')?.textContent).toContain('2/2');
        click(md?.querySelector('.md-modes button:first-child'));
        expect(md?.querySelector('.md-preview')).toBeNull();
        input.setSelectionRange(0, 2);
        key('b', true);
        expect(input.value.startsWith('**目标**')).toBe(true);
        key('Tab');
        expect(input.value.startsWith('**目标**  ')).toBe(true);
        typeGoal('a'.repeat(4000));
        click(md?.querySelector('[data-fmt=task]'));
        expect(md?.querySelector('[role=alert]')?.textContent).toContain('4000');
        expect(input.value.length).toBe(4000);
        expect(base.loadSpecs).toHaveBeenCalledTimes(1);
        await act(async () => {
          typeGoal('引用 #');
          await Promise.resolve();
        });
        expect(base.loadSpecs).toHaveBeenCalledWith(repo, expect.anything());
        click(md?.querySelector('.md-mention-popover button'));
        expect(input.value.trim()).toBe('引用 #R-sync-001');
        expect(base.onSubmit).not.toHaveBeenCalled();
        const title = container.querySelector<HTMLInputElement>('#wc-title')!;
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', '引用规格', title);
          title.dispatchEvent(new Event('input', { bubbles: true }));
        });
        click(container.querySelector('[data-testid=create-work-submit]'));
        expect(base.onSubmit).toHaveBeenCalledWith(expect.objectContaining({ goal: '引用 #R-sync-001' }));
        expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.poolScope).toBe('team');
        const summary = () => container.querySelector('.step-card .step-summary')?.textContent;
        click(tabs[1]);
        const providers = container.querySelectorAll('[aria-label=工单平台] button[aria-pressed]');
        expect([...providers].map((n) => n.textContent)).toEqual([
          'GitHub · 已接入 (1)',
          'Jira · 未接入',
          '飞书 · 未接入',
        ]);
        expect(summary()).toBe('GitHub · 未选工单');
        await act(async () => {
          container.querySelector<HTMLButtonElement>('.wc-ticket-sync')!.click();
          await Promise.resolve();
        });
        expect(base.syncTickets).toHaveBeenCalledWith('connected', repo);
        expect(container.textContent).toContain('已同步最新工单');
        expect(container.querySelector('[aria-label=关联工单]')?.textContent).toBe('GitHub #214');
        expect(providers[2]?.hasAttribute('disabled')).toBe(true);
        expect(container.querySelector('input[aria-label=搜索工单]')).toBeTruthy();
        expect(container.querySelector('.wc-ticket-picker input:disabled')).toBeNull();
        expect(container.querySelector('.wc-ticket-picker a')?.getAttribute('href')).toBe('/admin/integrations');
        await check();
        click(tabs[2]);
        expect(summary()).toBe('飞书群 · 研发值班');
        expect(container.querySelector('.wc-chat-info')?.textContent).toContain(
          '仅引用本人已授权会话，不读取未授权群聊历史',
        );
        expect(container.querySelector('.wc-excerpt')?.textContent).toContain('周一');
        click(container.querySelector('[aria-label=对话上下文预览] button'));
        expect(input.value).toContain('引用 #R-sync-001');
        expect(input.value).toContain('周一');
        click(container.querySelector('[aria-label=关联对话上下文]'));
        expect([...container.querySelectorAll('[role=option]')].map((o) => o.textContent)).toEqual([
          '飞书对话 · 飞书群 · 研发值班 · 2 条消息',
          '站内 AI 助手 · 值班交接 · 4 条消息',
        ]);
        click([...container.querySelectorAll('[role=option]')].find((o) => o.textContent?.includes('值班交接')));
        expect(summary()).toBe('值班交接');
        await check();
        click(container.querySelector('[data-testid=create-work-submit]'));
        expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.reference).toEqual({ kind: 'chat', id: 'chat2' });
        await act(async () => {
          click(tabs[3]);
          await Promise.resolve();
        });
        expect(container.querySelector('[aria-label="定时 / Webhook 规则"][role=combobox]')?.textContent).toContain(
          '[Cron] 夜间巡检 (0 3 * * *)',
        );
        expect(container.querySelector('.wc-rule-info')?.textContent).toContain('svc-runner');
        expect(container.querySelector('.wc-rule-info')?.textContent).toContain('request-42');
        await check();
        for (const [kind, label] of [
          ['schedule', '夜间巡检'],
          ['webhook', '入站通知'],
        ] as const) {
          click(container.querySelector('[role=combobox][aria-label="定时 / Webhook 规则"]'));
          click([...container.querySelectorAll('[role=option]')].find((o) => o.textContent?.includes(label)));
          expect(tabs[3]?.getAttribute('aria-pressed')).toBe('true');
          await Promise.resolve();
          click(container.querySelector('[data-testid=create-work-submit]'));
          expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.reference).toEqual({ kind, id: 'same' });
        }
        click(tabs[0]);
        await Promise.resolve();
        click(container.querySelector('[data-testid=create-work-submit]'));
        expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.reference).toBeUndefined();
        click(tabs[1]);
        click(container.querySelector('[aria-label=工单平台] button'));
        click(container.querySelector('[aria-label=关联工单] button'));
        click([...document.querySelectorAll('button')].find((n) => n.textContent === '确认更新'));
        expect(summary()).toBe('GitHub #214');
        expect(container.querySelector('[aria-label=已关联工单] a')?.getAttribute('href')).toContain('issues/214');
        await Promise.resolve();
        click(container.querySelector('[data-testid=create-work-submit]'));
        expect(vi.mocked(base.onSubmit).mock.lastCall?.[0]).toMatchObject({
          title: '修复重试',
          launch: { reference: { kind: 'ticket', id: 'issue' } },
        });
        expect(container.querySelector('[aria-label=已关联工单]')?.textContent).toContain('未关闭');
        click(container.querySelector('.wc-ticket-picker input[type=checkbox]'));
        await Promise.resolve();
        click(container.querySelector('[data-testid=create-work-submit]'));
        expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.reference).toEqual({
          kind: 'ticket',
          id: 'issue',
          writeback: true,
        });
        await check();
        click(container.querySelector('[aria-label=已关联工单] button'));
        expect(container.querySelector('[aria-label=已关联工单]')).toBeNull();
      }
      await act(async () => {
        root.render(
          <FasrunThemeProvider theme={theme}>
            <CreateWorkPage
              {...base}
              key="empty-rules"
              loadOptions={() =>
                Promise.resolve({
                  branch: 'main',
                  canManageAutomation: true,
                  canManageIntegrations: true,
                  teamApiReady: false,
                  knowledge: [],
                  nodes: [],
                  references: [],
                })
              }
              composer="wizard"
              initialTitle="每日巡检"
            />
          </FasrunThemeProvider>,
        );
        await Promise.resolve();
      });
      expect(container.textContent).toContain('无预算查看权限，不影响发起');
      const sourceTabs = container.querySelectorAll('[aria-label=来源] button');
      expect(container.textContent).toContain('团队 API 凭据未就绪');
      expect(container.textContent).toContain('仅产出站内规格草案');
      expect(container.querySelector('a[href="/knowledge"]')).toBeNull();
      click(sourceTabs[1]);
      const platformRow = container.querySelector('[aria-label=工单平台]');
      expect(platformRow?.lastElementChild?.getAttribute('href')).toBe('/admin/integrations');
      expect(platformRow?.lastElementChild?.textContent).toContain('前往系统集成');
      expect(platformRow?.textContent).not.toContain('Linear');
      const ticketEmpty = container.querySelector('.wc-ticket-picker > .wc-source-empty');
      expect(ticketEmpty?.querySelector('strong')?.textContent).toContain('GitHub 暂无可关联工单');
      expect(ticketEmpty?.querySelector('.wc-source-art [data-logo=github]')).toBeTruthy();
      expect(ticketEmpty?.querySelector('.wc-source-primary')?.textContent).toContain('立即配置 GitHub 连接器');
      expect(container.querySelector('[aria-label=搜索工单]')).toBeNull();
      await check();
      click(sourceTabs[2]);
      expect(container.querySelector('.wc-source-primary kbd')?.textContent).toBe('⌘J');
      click([...container.querySelectorAll('button')].find((n) => n.textContent?.includes('打开 AI 助手发起新对话')));
      expect(base.openAssistant).toHaveBeenCalledOnce();
      await check();
      click(sourceTabs[3]);
      expect(container.querySelector('.wc-rule-field')?.textContent).toContain('当前仓库暂无已启用的定时规则');
      expect(container.querySelector('.wc-rule-field a')?.getAttribute('href')).toBe('/admin/team/proactive?team=team');
      await check();
      const calls = vi.mocked(base.onSubmit).mock.calls.length;
      click(container.querySelector('[data-testid=create-work-submit]'));
      expect(container.textContent).toContain('请选择已授权来源');
      expect(base.onSubmit).toHaveBeenCalledTimes(calls);
      click([...container.querySelectorAll('button')].find((n) => n.textContent === '切回站内直提'));
      click(container.querySelector('[data-testid=create-work-submit]'));
      expect(base.onSubmit).toHaveBeenCalledTimes(calls + 1);
      expect(vi.mocked(base.onSubmit).mock.lastCall?.[0].launch?.reference).toBeUndefined();
      await act(async () => {
        await Promise.resolve();
        root.render(
          <FasrunThemeProvider theme={theme}>
            <CreateWorkPage
              {...base}
              key="restricted"
              composer="wizard"
              loadOptions={() => Promise.resolve({ branch: 'main', knowledge: [], nodes: [], references: [] })}
            />
          </FasrunThemeProvider>,
        );
      });
      const restrictedTabs = container.querySelectorAll('[aria-label=来源] button');
      click(restrictedTabs[1]);
      expect(container.querySelector('a[href="/admin/integrations"]')).toBeNull();
      expect(container.textContent).toContain('请联系管理员完成授权配置');
      const ticketButtons = container.querySelectorAll('.wc-ticket-picker .wc-source-actions button');
      expect([...ticketButtons].map((b) => b.textContent)).toEqual(['刷新工单列表', '切回站内直提']);
      await check();
      click(ticketButtons[1]);
      expect(container.querySelector('.wc-ticket-picker')).toBeNull();
      click(restrictedTabs[3]);
      expect(container.querySelector('a[href="/admin/proactive"]')).toBeNull();
      const ruleEmpty = container.querySelector('.wc-rule-field .wc-source-empty');
      expect(ruleEmpty?.querySelector('p')?.textContent).toContain('请联系团队管理员');
      expect([...ruleEmpty!.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
        '刷新规则列表',
        '切回站内直提',
      ]);
      await check();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

it('loads required checks only from the selected repository and quality gate section', async () => {
  const signal = new AbortController().signal;
  const snapshot = (repo: string, summary: string) =>
    new Response(JSON.stringify({ fasfile: { repo, parsedSummary: { constraintsSummary: summary } } }));
  const summary =
    '## Principles\n- required_checks: ["ignored"]\n\n## Quality Gates\n- required_checks: ["dco","lint","dco"]\n- coverage: {}';
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(snapshot('org/demo', summary))
    .mockResolvedValueOnce(snapshot('other/demo', summary))
    .mockResolvedValueOnce(snapshot('org/demo', '## Quality Gates\n- required_checks: broken'));
  vi.stubGlobal('fetch', fetchMock);
  try {
    expect(await portalApi.workRequiredChecks('org/demo', signal)).toEqual(['dco', 'lint']);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/knowledge/v1/fasfile?repo=org%2Fdemo',
      expect.objectContaining({ signal }),
    );
    expect(await portalApi.workRequiredChecks('org/demo', signal)).toBeNull();
    expect(await portalApi.workRequiredChecks('org/demo', signal)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(['light', 'dark'] as const)(
  'quick composer %s scopes preferences, preserves context and handles failed submissions',
  async (theme) => {
    const rootEl = document.createElement('main');
    document.body.appendChild(rootEl);
    const root = createRoot(rootEl);
    const account: PortalAuthSession = {
      authMode: 'oidc',
      provider: 'feishu',
      user: { sub: 'ou', name: '甲', memberId: 'member', email: 'a@example.org' },
      orgId: 'test-org',
      orgName: '组织',
      teamId: 't1',
      teamName: '团队',
      roles: [],
      permissions: ['work.create'],
      scopes: { currentOrgId: 'test-org', currentTeamId: 't1', adminScopes: [], workbenchScopes: [] },
    };
    const storage = preferenceKey(account) + '.quick.';
    const data = {
      teams: [{ teamId: 't1', name: '团队' }],
      repos: ['org/a', 'org/b', 'org/c'].map((repo) => ({ repo, teamId: 't1', id: repo })),
      permissions: new Set(['work.view', 'work.create']),
      processes: [],
    };
    const load = vi.spyOn(portalApi, 'load').mockImplementation(vi.fn().mockResolvedValue(data));
    vi.spyOn(portalApi, 'workCreateOptions').mockImplementation((_team, repo) =>
      Promise.resolve({
        branch: 'main',
        knowledge: Array.from({ length: 13 }, (_, i) => ({ title: '开发规范' + i, id: 'k' + i })),
        references: [],
        nodes: [
          {
            id: 'n',
            name: '节点',
            online: true,
            owned: true,
            active: 0,
            capacity: 1,
            personal: repo !== 'org/c',
            teamApi: repo !== 'org/a',
          },
        ],
        processes: {
          defaultId: 'flow',
          items: [
            {
              id: 'flow',
              name: '研发',
              version: 1,
              allowed: ['small', 'standard'],
              defaultLevel: 'standard',
              stepExecutors: {
                spec_draft: { executor: 'agy' },
                code_execute: { executor: 'codex' },
                ai_review: { executor: 'agy' },
                ci_repair: { executor: 'codex' },
              },
            },
          ],
        },
      }),
    );
    vi.spyOn(portalApi, 'workSpecReferences').mockResolvedValue([]);
    vi.spyOn(portalApi, 'workRequiredChecks').mockResolvedValue([]);
    const create = vi.spyOn(portalApi, 'create').mockImplementation(
      vi
        .fn()
        .mockRejectedValueOnce(Error('提交未成功'))
        .mockResolvedValue({ work: { id: 'created' } }),
    );
    const close = vi.fn(),
      connectRepo = vi.fn(),
      created = vi.fn();
    const render = async (key: string, session = account, seed?: { title: string }) =>
      act(async () => {
        await Promise.resolve();
        root.render(
          <FasrunThemeProvider theme={theme}>
            <QuickComposer
              key={key}
              session={session}
              seed={seed}
              created={created}
              close={close}
              expand={vi.fn()}
              connectRepo={connectRepo}
            />
          </FasrunThemeProvider>,
        );
      });
    const get = (selector: string) => rootEl.querySelector<HTMLElement>(selector)!;
    const click = async (selector: string) =>
      act(async () => {
        await Promise.resolve();
        get(selector).click();
      });
    const choose = async (label: string, text: string) => {
      await click('[role=combobox][aria-label="' + label + '"]');
      const option = [...rootEl.querySelectorAll<HTMLElement>('[role=option]')].find((el) =>
        el.textContent?.includes(text),
      );
      expect(option, text).toBeTruthy();
      await act(async () => {
        await Promise.resolve();
        option!.click();
      });
    };
    try {
      await render('one');
      expect(get('[aria-label=调用方式]').textContent).toContain('个人订阅');
      await choose('仓库', 'org/b');
      expect(get('[aria-label=调用方式]').textContent).toContain('个人订阅');
      expect(localStorage.getItem(storage + 'repo.t1')).toBe('org/b');
      expect(localStorage.getItem(storage + 'callMode')).toBe('personal_subscription');
      await render('other', { ...account, user: { ...account.user, memberId: 'other' } });
      expect(get('[aria-label=仓库]').textContent).toContain('org/a');
      await render('two');
      expect(get('[aria-label=仓库]').textContent).toContain('org/b');
      expect(get('[aria-label=调用方式]').textContent).toContain('个人订阅');
      await choose('仓库', 'org/c');
      expect(rootEl.textContent).toContain('已切换至团队 API');
      await choose('仓库', 'org/b');
      await choose('调用方式', '个人订阅');
      await choose('工作类型', '维护');
      await choose('规格层级', '小改动');
      const route = get('.wc-quick-body .wc-route');
      expect(route.textContent).toContain('+1');
      await act(async () => {
        await Promise.resolve();
        route.focus();
      });
      expect(get('[role=tooltip]').textContent).toContain('续修 Codex');
      await click('.wc-actions input');
      const title = get('#wc-title') as HTMLInputElement;
      const goal = get('.wc-copy textarea') as HTMLTextAreaElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '发单', title);
        title.dispatchEvent(new Event('input', { bubbles: true }));
        goal.focus();
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '#开发', goal);
        goal.setSelectionRange(3, 3);
        goal.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(rootEl.querySelectorAll('.wc-mentions button')).toHaveLength(10);
      expect(get('.wc-mentions strong').textContent).toContain('13 项');
      await act(async () => {
        await Promise.resolve();
        goal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
      expect(close).not.toHaveBeenCalled();
      await click('[data-testid=create-work-submit]');
      expect(get('.wc-quick-body [role=alert]').textContent).toBe('提交未成功');
      await click('[data-testid=create-work-submit]');
      expect(create.mock.calls[0]?.[1]).toBe(create.mock.calls[1]?.[1]);
      expect(created).toHaveBeenCalledWith('created', true);
      expect(create.mock.calls[1]?.[0]).toMatchObject({
        repo: 'org/b',
        teamId: 't1',
        workType: 'maintenance',
        callMode: 'personal_subscription',
        launch: { specLevel: 'small' },
      });
      expect((get('#wc-title') as HTMLInputElement).value).toBe('');
      expect((get('.wc-copy textarea') as HTMLTextAreaElement).value).toBe('');
      expect(get('[aria-label=仓库]').textContent).toContain('org/b');
      expect(get('[aria-label=工作类型]').textContent).toContain('维护');
      expect(get('[aria-label=规格层级]').textContent).toContain('小改动');
      expect(get('[aria-label=调用方式]').textContent).toContain('个人订阅');
      await render('draft', account, { title: '未提交' });
      await click('.wc-restored button');
      expect((get('#wc-title') as HTMLInputElement).value).toBe('');
      expect(get('.wc-restored')).toBeNull();
      load.mockImplementationOnce(vi.fn().mockResolvedValue({ ...data, repos: [] }));
      await render('empty');
      await click('.wc-message button');
      expect(connectRepo).toHaveBeenCalledOnce();
      load.mockImplementationOnce(() => new Promise(() => {}));
      await render('waiting');
      expect(get('.wc-skeleton')).toBeTruthy();
    } finally {
      act(() => root.unmount());
      rootEl.remove();
      vi.restoreAllMocks();
      for (const member of ['member', 'other']) {
        const base = preferenceKey({ orgId: account.orgId, user: { memberId: member } }) + '.quick.';
        localStorage.removeItem(base + 'repo.t1');
        localStorage.removeItem(base + 'callMode');
      }
    }
  },
);

it.each(['light', 'dark'] as const)(
  'wizard %s searches references, restores defaults and locates invalid workflow nodes after refresh',
  async (theme) => {
    const el = document.createElement('main');
    document.body.appendChild(el);
    const root = createRoot(el);
    const teamId = 't';
    const loadOptions = vi.fn<NonNullable<CreateWorkPageProps['loadOptions']>>().mockResolvedValue({
      branch: 'main',
      knowledge: [{ id: 'doc', title: '研发约定' }],
      references: [],
      repairPolicy: { autoRepair: false, maxRepairs: 4 },
      processes: {
        defaultId: 'flow',
        items: [
          {
            id: 'flow',
            version: 1,
            name: '评审流',
            allowed: ['standard'],
            defaultLevel: 'standard',
            stepExecutors: { code_execute: { executor: 'agy' } },
          },
        ],
      },
      nodes: [
        {
          id: 'one',
          name: '开发机',
          owned: true,
          online: true,
          teamApi: true,
          personal: false,
          active: 0,
          capacity: 1,
          executors: [{ executorKey: 'codex', personalSubscriptionLoggedIn: false }],
        },
      ],
    });
    const submit = vi.fn();
    const click = async (selector: string) => {
      await act(async () => {
        el.querySelector<HTMLElement>(selector)!.click();
        await Promise.resolve();
      });
    };
    const change = (selector: string, value: string) =>
      act(() => {
        const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
        Reflect.set(
          input instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype,
          'value',
          value,
          input,
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    try {
      await act(async () => {
        await Promise.resolve();
        root.render(
          <FasrunThemeProvider theme={theme}>
            <CreateWorkPage
              composer="wizard"
              inDrawer
              orgName="组织"
              teams={[{ teamId, teamName: '研发' }]}
              repos={['team/a', 'team/b'].map((repo) => ({
                teamId,
                repo,
                defaultProcessKey: '',
                defaultAutonomyLevel: 'L1',
              }))}
              wizardDefaults={{ teamId, repo: 'team/b', callMode: 'team_api' }}
              seed={{ goal: '已带入 #R-10，待确认' }}
              loadOptions={loadOptions}
              loadBudget={() => Promise.resolve(undefined)}
              loadSpecs={() =>
                Promise.resolve(
                  Array.from({ length: 75 }, (_, index) => ({
                    id: 'R-' + (index + 1),
                    title: '第' + (index + 1) + '条',
                  })),
                )
              }
              onCancel={vi.fn()}
              onSubmit={submit}
            />
          </FasrunThemeProvider>,
        );
      });
      expect(loadOptions.mock.calls[0]?.[1]).toBe('team/b');
      expect(el.textContent).toContain('已带入草稿');
      expect(el.textContent).toContain('未设置硬性预算限额');
      expect(el.textContent).toContain('最多 4 次 · 手动触发原分支续修');
      expect(el.querySelectorAll('[aria-label=已选引用] button')).toHaveLength(1);
      expect(el.querySelectorAll('[aria-label=可选引用] button')).toHaveLength(7);
      await click('.wc-ref-filter button');
      expect(el.querySelectorAll('[aria-label=可选引用] button')).toHaveLength(75);
      change('.wc-ref-filter input', '第75条');
      expect(el.querySelectorAll('[aria-label=可选引用] button')).toHaveLength(1);
      await click('[aria-label=可选引用] button');
      expect(el.querySelector<HTMLTextAreaElement>('#wc-goal')!.value).toContain('#R-75');
      await click('[aria-label=已选引用] button');
      expect(el.querySelector<HTMLTextAreaElement>('#wc-goal')!.value).not.toContain('#R-10');
      change('#wc-goal', '字'.repeat(3201));
      expect(el.textContent).toContain('3201 / 4000');
      const steps = el.querySelectorAll<HTMLDetailsElement>('.wc-steps > details');
      steps[2]!.open = false;
      await click('[data-testid=create-work-submit]');
      expect(steps[2]!.open).toBe(true);
      expect(document.activeElement?.id).toBe('wc-title');
      change('#wc-title', '刷新后保留');
      await act(async () => {
        [...el.querySelectorAll('button')].find((n) => n.textContent === '↻ 刷新选项')!.click();
        await Promise.resolve();
      });
      expect(loadOptions).toHaveBeenCalledTimes(2);
      expect(el.querySelector<HTMLInputElement>('#wc-title')!.value).toBe('刷新后保留');
      await click('.wc-placement-mode:last-child');
      await click('[data-testid=create-work-node-one]');
      expect(el.querySelector('.wc-node-warning')?.textContent).toContain('AGY');
      steps[1]!.open = false;
      await click('[data-testid=create-work-submit]');
      expect(steps[1]!.open).toBe(true);
      expect(submit).not.toHaveBeenCalled();
      expect(
        (await axe.run(el)).violations
          .filter((r) => r.impact === 'critical' || r.impact === 'serious')
          .map((r) => r.id),
      ).toEqual([]);
      await click('[data-testid=create-work-node-auto]');
      change('[data-testid=create-work-max-replans]', '11');
      steps[4]!.open = false;
      await click('[data-testid=create-work-submit]');
      expect(steps[4]!.open).toBe(true);
      expect(el.querySelector<HTMLDetailsElement>('.wc-delivery-policy')?.open).toBe(true);
      expect(document.activeElement?.getAttribute('data-testid')).toBe('create-work-max-replans');
      change('[data-testid=create-work-max-replans]', '2');
      await click('[data-testid=create-work-submit]');
      expect(submit).toHaveBeenCalledTimes(1);
      loadOptions.mockResolvedValueOnce({
        branch: 'main',
        knowledge: [],
        references: [],
        nodes: [
          {
            id: 'local',
            name: '本机',
            owned: true,
            online: true,
            teamApi: false,
            personal: true,
            active: 0,
            capacity: 2,
          },
        ],
      });
      await act(async () => {
        [...el.querySelectorAll('button')].find((n) => n.textContent === '↻ 刷新选项')!.click();
        await Promise.resolve();
      });
      await click('[data-testid=create-work-submit]');
      expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ callMode: 'personal_subscription' }));
    } finally {
      act(() => root.unmount());
      el.remove();
    }
  },
);

it.each(['light', 'dark'] as const)(
  'admin automation %s lists real scoped options, writes rules, triggers and re-reads observations',
  async (theme) => {
    const el = document.createElement('main');
    document.body.appendChild(el);
    const root = createRoot(el);
    const orgId = 'org',
      teamId = 'one',
      repo = 'team/repo';
    const session: PortalAuthSession = {
      authMode: 'oidc',
      provider: 'feishu',
      user: { name: '负责人', email: 'user@example.org', memberId: 'admin', sub: 'test' },
      orgId,
      orgName: '组织',
      teamId,
      teamName: '团队',
      roles: ['org_admin'],
      permissions: [],
      scopes: { currentOrgId: orgId, currentTeamId: teamId, adminScopes: [], workbenchScopes: [] },
    };
    const base = '/api/orchestration/v1/';
    const accounts = '/api/identity/v1/service-accounts';
    const records: Record<string, object[]> = {
      '/api/knowledge/v1/repo-settings': [],
      '/api/knowledge/v1/processes': ['dependency-security-fix', 'standard-bugfix', 'small-change'].map(
        (templateKey) => ({ id: 'flow-' + templateKey, templateKey, name: templateKey }),
      ),
    };
    const reads: string[] = [];
    records[base + 'proactive/observations'] = [
      {
        orgId,
        teamId,
        ruleName: '告警',
        title: '受理的事件',
        degradedReason: 'cooldown_deduped',
        id: 'obs',
        status: 'pending',
        sourceSystem: 'GitHub',
        repo,
        createdAt: new Date().toISOString(),
        confidence: 'high',
        payload: {
          triage: {
            confidence: 'high',
            summary: '历史工作存在相似标题',
            evidence: ['正文包含复现步骤'],
            estimatedCostUsd: 1.25,
            duplicateCandidates: [{ workId: 'wrk_1', workKey: 'WRK-203', status: 'completed', title: '相似工作' }],
          },
        },
        observationCode: 'OBS-100',
      },
    ];
    let legacy = false;
    let simulationResult: 'simulated' | 'unmatched' | 'error' = 'simulated';
    const notify = vi.fn();
    const get = <T,>(url: string) => {
      reads.push(url);
      return Promise.resolve({
        items:
          legacy && url.startsWith(base + 'proactive/observations')
            ? [
                {
                  ...records[base + 'proactive/observations']![0],
                  payload: {
                    triage: {
                      summary: '历史研判',
                      duplicateCandidates: null,
                      evidence: {},
                      estimatedCostUsd: 'unknown',
                    },
                  },
                },
                {
                  ...records[base + 'proactive/observations']![0],
                  id: 'broken',
                  payload: {
                    triage: {
                      summary: '部分记录',
                      duplicateCandidates: [null, {}],
                      evidence: [null, {}],
                      estimatedCostUsd: Infinity,
                    },
                  },
                },
              ]
            : (records[url.split('?')[0]!] ?? []),
        calibration: {
          observingDays: 9,
          windowDays: 7,
          totalMatched: 6,
          pendingCount: 1,
          convertedCount: 4,
          ignoredCount: 1,
          adoptionRate: 0.8,
          ignoreReasonBreakdown: legacy ? null : { 重复事件: 1 },
          estimatedWeeklyCostUsd: legacy ? NaN : 8.5,
          readyForAuto: true,
          recommendation: '已达到推荐标准，建议仅自动接收高置信度事件',
        },
        capacity: { pendingCount: 1, maxPendingDecisions: 15 },
        github: true,
      } as T);
    };
    const writes: { url: string; body: object; method: string }[] = [];
    const write = <T,>(url: string, body: object, method: string) => {
      writes.push({ url, body, method });
      const row = { orgId, ...body, id: 'created' };
      if (url === accounts) {
        records[url] = [row];
        return Promise.resolve({ serviceAccount: row } as T);
      }
      if (url.endsWith('/trigger')) return Promise.resolve({ status: 'triggered', work: { workKey: 'WRK-123' } } as T);
      if (url.endsWith('/rules/presets')) return Promise.resolve({ created: 5, skipped: 0 } as T);
      if (url.endsWith('/dry-run'))
        return Promise.resolve({
          sampleCount: 3,
          matchCount: 1,
          autoCount: 0,
          observationCount: 1,
          dedupedCount: 0,
          details: [{ title: '超预算的告警', repo, decision: 'observe', reason: 'budget_blocked' }],
        } as T);
      if (url.endsWith('/evaluate')) {
        if (simulationResult === 'error') return Promise.reject(new Error('模拟请求失败'));
        return Promise.resolve({ decision: simulationResult, ruleName: '告警' } as T);
      }
      if (method === 'DELETE') records[url.slice(0, url.lastIndexOf('/'))] = [];
      if (method === 'POST') records[url] = [row];
      return Promise.resolve({} as T);
    };
    const props = await adminData(
      session,
      '/admin/proactive',
      new Set(['automation.manage', 'service_account.manage']),
      get,
      write,
    );
    const click = async (label: string) => {
      await act(async () => {
        const button = [...el.querySelectorAll('button')].find(
          (n) =>
            n.textContent === label ||
            [...n.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim() === label),
        );
        expect(button, label).toBeTruthy();
        button!.click();
        await Promise.resolve();
      });
    };
    const save = async (value: string) => {
      el.querySelector<HTMLInputElement>('input[name=name]')!.value = value;
      await click('保存规则');
    };
    const check = async () =>
      expect(
        (await axe.run(el)).violations
          .filter((r) => r.impact === 'critical' || r.impact === 'serious')
          .map((r) => r.id),
      ).toEqual([]);
    const openDiscovery = vi.fn();
    const renderAdmin = () =>
      act(async () => {
        await Promise.resolve();
        root.render(
          <FasrunThemeProvider theme={theme}>
            <AdminProactiveWorkPage {...props.proactive} onNavigate={openDiscovery} notify={notify} />
          </FasrunThemeProvider>,
        );
      });
    const openObservation = async () => {
      const previous = location.href;
      try {
        history.replaceState(null, '', '/admin/team/proactive?observation=obs');
        await renderAdmin();
      } finally {
        history.replaceState(null, '', previous);
      }
      await renderAdmin();
    };
    try {
      await renderAdmin();
      expect(el.querySelector('.pw-overview [data-metric]')).toBeNull();
      expect(props.proactive?.automation?.admin).toBe(true);
      expect([...el.querySelectorAll('button')].find((b) => b.textContent === '自动')?.disabled).toBe(true);
      expect(el.querySelector('.pw-tabs [aria-pressed=true]')?.textContent).toBe('事件规则0');
      expect(el.querySelector('.pw-tabs button:last-child')?.textContent).toBe('定时任务0');
      expect(el.querySelectorAll('.pw-tabs button')).toHaveLength(2);
      expect(el.querySelectorAll('.pw-team .pw-scroll')).toHaveLength(1);
      expect(el.querySelector('.pw-rule-toolbar button')?.textContent).toBe('新建事件规则');
      expect(el.querySelector('.pw-empty button')?.textContent).toBe('导入推荐预设');
      expect(el.querySelector('.pw-team h1 + .pw-info button')?.textContent).toBe('研判说明');
      expect(
        Array.from(el.querySelectorAll('.pw-overview > .pw-line'), (row) => row.querySelector('strong')?.textContent),
      ).toEqual(['组织上限', '团队接收模式', '待决定上限', '已接入信号']);
      await click('新建事件规则');
      const editor = el.querySelector('.fr-dialog.pw-editor[data-size=wide]')!;
      expect(
        Array.from(editor.querySelectorAll('.pw-event-columns > fieldset > legend'), (l) => l.textContent),
      ).toEqual(['基本设置', '匹配条件']);
      expect(document.activeElement).toBe(editor.querySelector('input[name=name]'));
      expect(editor.textContent).toContain('全部团队仓库（按通配符匹配）');
      expect(editor.querySelector<HTMLInputElement>('input[name=repoPattern]')?.value).toBe('*');
      expect(editor.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false);
      await click('取消');
      expect(el.textContent).toContain('暂无主动工作规则');
      const columnLabels = () => Array.from(el.querySelectorAll('.pw-rule-list thead th'), (th) => th.textContent);
      expect(columnLabels()).toEqual(['规则名', '范围', '匹配条件', '启用状态', '近 7 天命中', '操作']);
      expect(el.querySelector('.pw-info[role=note]')?.textContent).toContain('组织上限');
      expect(el.querySelector('.pw-rule-toolbar kbd')?.textContent).toBe('/');
      await openObservation();
      expect(el.querySelector('a[href="/works?tab=proactive"]')?.textContent).toContain(
        '前往工作台处理待研判线索（1）',
      );
      expect(el.querySelector('a[href="/works?tab=proactive&observation=obs"]')).toBeTruthy();
      for (const path of ['/works?tab=proactive', '/works?tab=proactive&observation=obs']) {
        const anchor = el.querySelector<HTMLAnchorElement>('a[href="' + path + '"]')!;
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        act(() => {
          anchor.dispatchEvent(event);
        });
        expect(event.defaultPrevented).toBe(true);
        expect(openDiscovery).toHaveBeenCalledWith(path);
      }
      await click('返回规则列表');
      await click('研判说明');
      expect(el.textContent).toContain('规则只决定是否接收');
      await click('我知道了');
      await click('定时任务');
      expect(el.querySelector('.pw-rule-toolbar button')?.textContent).toBe('新建定时任务');
      expect(el.textContent).toContain('暂无定时任务规则');
      expect(columnLabels()).toEqual(['规则名', '范围', '执行计划', '服务账号', '启用状态', '上次触发', '操作']);
      await click('事件规则');
      await openObservation();
      await click('受理的事件');
      expect(el.textContent).toContain('观察记录详情');
      expect(el.textContent).toContain('OBS-100');
      act(() => el.querySelector<HTMLButtonElement>('[role=dialog] button[aria-label=关闭观察记录详情]')!.click());
      await click('全部状态');
      await act(async () => {
        [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === '待研判')!.click();
        await Promise.resolve();
      });
      expect(reads.at(-1)).toContain('status=pending');
      await click('重置');
      await click('返回规则列表');
      expect(writes).toHaveLength(0);
      records['/api/knowledge/v1/repo-settings'] = [{ teamId, repo, id: 'project' }];
      await click('导入推荐预设');
      expect(writes.at(-1)).toEqual({ url: base + 'proactive/rules/presets', body: { teamId }, method: 'POST' });
      expect(notify).toHaveBeenLastCalledWith('已新增 5 条事件规则，跳过 0 条已有规则', 'success');
      expect(el.textContent).not.toContain('已新增 5 条事件规则');
      records[base + 'proactive/policy'] = [
        { orgId, scopeType: 'organization', scopeRefId: orgId, mode: 'auto' },
        { orgId, scopeType: 'team', scopeRefId: teamId, mode: 'observe' },
      ];
      await click('调整上限');
      el.querySelector<HTMLInputElement>('input[name=limit]')!.value = '18';
      await click('确认调整');
      expect(writes.at(-1)).toMatchObject({
        method: 'PUT',
        url: '/api/entry/v1/team-pending-limits/' + teamId,
        body: { maxPendingDecisions: 18 },
      });
      expect(el.textContent).toContain('已观察 9 天');
      expect(el.textContent).toContain('人工采纳率 80%');
      expect(el.textContent).toContain('$8.50');
      await openObservation();
      expect(el.textContent).toContain('疑似重复工作');
      expect(el.querySelector('a[href="/works/detail?work=wrk_1"]')?.textContent).toContain('WRK-203');
      expect(el.querySelector('.pw-triage details')?.textContent).toContain('正文包含复现步骤');
      expect(el.textContent).toContain('$1.25');
      await click('切换自动（仅高置信度）');
      expect(el.textContent).toContain('主要忽略原因 重复事件（1）');
      expect([...el.querySelectorAll('button')].find((b) => b.textContent === '确认启用')?.disabled).toBe(true);
      const reason = el.querySelector<HTMLInputElement>('input[name=confirmReason]')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(reason, '团队日常巡检');
        reason.dispatchEvent(new Event('input', { bubbles: true }));
      });
      legacy = true;
      await click('确认启用');
      expect(writes.at(-1)).toMatchObject({
        method: 'PUT',
        url: base + 'proactive/policy',
        body: {
          scopeType: 'team',
          scopeRefId: teamId,
          mode: 'auto',
          highConfidenceOnly: true,
          confirmReason: '团队日常巡检',
          orgAdminConfirmed: true,
        },
      });
      expect(el.textContent).toContain('历史研判');
      expect(el.textContent).toContain('近 7 天预计费用 —');
      expect(el.querySelector('.pw-triage details')?.textContent).toContain('预计费用 —');
      expect(el.querySelector('.pw-duplicates')).toBeNull();
      await click('切换自动（仅高置信度）');
      expect(el.textContent).toContain('主要忽略原因 暂无');
      await click('取消');
      legacy = false;
      await click('关闭');
      expect(el.querySelector('[aria-label=自动接收建议]')).toBeNull();
      await click('返回规则列表');
      await click('定时任务');
      const templates = [
        ['每周依赖漏洞与安全巡检', '0 9 * * 1', 'dependency-security-fix'],
        ['主干构建健康度日报', '30 8 * * 1-5', 'standard-bugfix'],
        ['过期特性开关与技术债月度清理', '0 10 1 * *', 'small-change'],
      ] as const;
      expect(el.querySelectorAll('.pw-empty .pw-templates button')).toHaveLength(3);
      for (const [idx, [name, expr, key]] of templates.entries()) {
        const cards = el.querySelectorAll<HTMLButtonElement>(
          (idx === 0 ? '.pw-empty' : '.pw-editor') + ' .pw-templates button',
        );
        act(() => cards[idx]!.click());
        const form = el.querySelector<HTMLFormElement>('.pw-editor form')!;
        const values = new FormData(form);
        expect(values.get('name')).toBe(name);
        expect(values.get('cronExpr')).toBe(expr);
        expect(values.get('flow')).toBe('flow-' + key);
      }
      await click('取消');
      await click('新建定时任务');
      await click('一键生成默认服务账号');
      await check();
      await save('巡检');
      expect(writes.at(-1)).toMatchObject({
        method: 'POST',
        url: base + 'schedules',
        body: { repo, teamId, projectId: 'project', serviceAccountId: 'created', cronExpr: '0 3 * * *' },
      });
      const filterRules = (value: string) =>
        act(() => {
          const field = el.querySelector<HTMLInputElement>('[data-testid=automation-search]')!;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        });
      filterRules('无匹配任务');
      expect(el.textContent).toContain('没有匹配的定时任务');
      filterRules('0 3 * * *');
      await click('立即触发一次');
      expect(notify).toHaveBeenLastCalledWith('已触发定时工作 · WRK-123', 'success');
      await click('已启用');
      expect(writes.at(-1)).toMatchObject({ method: 'PUT', body: { enabled: false } });
      await click('事件规则');
      await click('新建事件规则');
      await click('添加字段');
      for (const [key, value] of Object.entries({
        priority: '79',
        key0: 'severity',
        value0: 'P1',
        labels: 'bug，triage',
      })) {
        el.querySelector<HTMLInputElement>('input[name=' + key + ']')!.value = value;
      }
      const pattern = () => el.querySelector<HTMLInputElement>('input[name=repoPattern]')!;
      const enterPattern = (value: string) =>
        act(() => {
          const input = pattern();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      enterPattern('team/*');
      await save('告警');
      expect(writes.at(-1)).toMatchObject({
        method: 'POST',
        url: base + 'proactive/rules',
        body: {
          sourceSystem: 'GitHub',
          projectId: '*',
          repoPattern: 'team/*',
          priority: 79,
          matchFields: { severity: 'P1' },
          matchLabels: ['bug', 'triage'],
        },
      });
      await click('编辑');
      const switchProject = (label: string) => {
        act(() => el.querySelector<HTMLButtonElement>('[aria-label=项目仓库]')!.click());
        act(() =>
          [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === label)!.click(),
        );
      };
      expect(pattern().value).toBe('team/*');
      switchProject(repo);
      expect(pattern().value).toBe(repo);
      enterPattern('team/r*');
      switchProject('全部团队仓库（按通配符匹配）');
      expect(pattern().value).toBe('team/*');
      switchProject(repo);
      expect(pattern().value).toBe('team/r*');
      switchProject('全部团队仓库（按通配符匹配）');
      await click('添加任一满足条件');
      for (const [key, value] of [
        ['字段', 'severity'],
        ['值', 'P1'],
      ] as const) {
        const control = el.querySelector<HTMLInputElement>('[aria-label=任一满足1' + key + ']')!;
        act(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(control, value);
          control.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }
      const previewButton = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Dry-Run 回放试跑')!;
      expect(previewButton.type).toBe('button');
      const saveRule = el.querySelector<HTMLButtonElement>('.pw-editor footer button[type=submit]')!;
      expect(saveRule.textContent).toBe('保存规则');
      expect(previewButton.form).toBe(el.querySelector('.pw-editor form'));
      expect(saveRule.form).toBe(previewButton.form);
      const operator = el.querySelector<HTMLElement>('[aria-label=任一满足1操作符]')!;
      act(() => {
        operator.click();
      });
      act(() => {
        [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === '包含')!.click();
      });
      const input = el.querySelector<HTMLInputElement>('[aria-label=任一满足1值]')!;
      expect(input.value).toBe('P1');
      function setValue(value: string) {
        act(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }
      setValue('   ');
      await click('Dry-Run 回放试跑');
      expect(el.textContent).toContain('请填写有效的条件字段和匹配值');
      setValue('P1');
      await click('Dry-Run 回放试跑');
      expect(writes.at(-1)).toMatchObject({
        url: base + 'proactive/rules/dry-run',
        body: {
          autoMinConfidence: 'high',
          dailyLimit: 20,
          cooldownMinutes: 1440,
          conditionGroup: { should: [{ field: 'severity', operator: 'contains', value: 'P1' }] },
        },
      });
      expect(el.textContent).toContain('样本 3');
      expect(el.textContent).toContain('团队 API 预算已达硬上限');
      await click('返回编辑');
      expect(pattern().value).toBe('team/*');
      await save('调整规则');
      expect(writes.at(-1)).toMatchObject({
        method: 'PATCH',
        body: { name: '调整规则', projectId: '*', repoPattern: 'team/*' },
      });
      expect(notify).toHaveBeenLastCalledWith('规则已保存', 'success');
      notify.mockClear();
      await click('模拟事件');
      const simulation = el.querySelector('.fr-dialog.pw-editor[data-size=wide]')!;
      expect(
        Array.from(simulation.querySelectorAll('.pw-event-columns > fieldset > legend'), (l) => l.textContent),
      ).toEqual(['事件信息', '匹配条件']);
      expect(document.activeElement).toBe(simulation.querySelector('input[name=name]'));
      expect(simulation.querySelector('input[name=labels]')).toBeTruthy();
      await click('添加字段');
      const field = simulation.querySelector('.pw-fields:last-child')!;
      field.querySelector<HTMLInputElement>('[aria-label=字段名]')!.value = 'branch';
      field.querySelector<HTMLInputElement>('[aria-label=字段值]')!.value = 'main';
      await click('模拟发送测试事件');
      expect(el.contains(simulation)).toBe(false);
      expect(writes.at(-1)).toMatchObject({
        method: 'POST',
        url: base + 'proactive/evaluate',
        body: { repo, teamId, simulate: true, fields: { branch: 'main' } },
      });
      expect(notify.mock.calls).toEqual([['模拟命中「告警」', 'success']]);
      expect(el.textContent).not.toContain('模拟命中');
      await click('模拟事件');
      simulationResult = 'error';
      await click('模拟发送测试事件');
      expect(notify).toHaveBeenLastCalledWith('模拟请求失败', 'error');
      expect(el.querySelector('.fr-dialog.pw-editor')).toBeTruthy();
      expect(el.textContent).not.toContain('模拟请求失败');
      simulationResult = 'unmatched';
      notify.mockClear();
      await click('模拟发送测试事件');
      expect(notify.mock.calls).toEqual([['模拟事件未命中启用的规则', 'info']]);
      expect(el.textContent).not.toContain('模拟事件未命中启用的规则');
      expect(el.querySelector('.fr-dialog.pw-editor')).toBeNull();
      await click('删除');
      await click('确认删除');
      expect(writes.at(-1)).toMatchObject({ method: 'DELETE', url: base + 'proactive/rules/created' });
      await openObservation();
      expect(el.textContent).toContain('受理的事件');
      expect(el.textContent).toContain('相同事件指纹仍在冷却期');
      await click('全部状态');
      await act(async () => {
        [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === '待研判')!.click();
        await Promise.resolve();
      });
      expect(reads.at(-1)).toContain('status=pending');
      await click('转为工作');
      await click('确认转为工作');
      expect(writes.at(-1)).toMatchObject({
        url: base + 'proactive/observations/obs/convert',
        body: { workType: 'feature' },
      });
      await click('忽略');
      el.querySelector<HTMLInputElement>('input[name=exclude]')!.click();
      await click('确认忽略');
      expect(writes.at(-1)).toMatchObject({
        url: base + 'proactive/observations/obs/ignore',
        body: { reason: '重复事件', appendExclusion: { field: 'title', operator: 'eq', value: '受理的事件' } },
      });
      await check();
    } finally {
      act(() => root.unmount());
      el.remove();
    }
  },
);
