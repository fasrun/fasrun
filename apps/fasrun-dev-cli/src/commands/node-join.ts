// `fasrun node join` — member machine onboarding wizard with version compatibility, zero personal credentials on disk & connectivity self-check (SF-7 T010, D-9, TC-PLATFORM-067).
import { dirname } from 'node:path';
import { runUpgrade, upgradeFlags } from './node-upgrade.js';
import { nodeService, describeService, defaultNodeDir } from '../lib/node-service.js';
import { Flags } from '@oclif/core';
import { readJoinToken, serveNode } from '../lib/node-connection.js';
import { BaseCommand } from '../base.js';
import { parseLabelPairs, runNodeJoinWizard, type NodeCallMode } from '../lib/node-join-wizard.js';

export default class NodeJoin extends BaseCommand {
  static override summary = 'Join a member machine as a Fasrun execution node';
  static override description =
    'Deterministic node join wizard following JOIN.md: verifies node version compatibility, enforces zero personal subscription credentials on disk or wire, performs zero writes before --confirm, supports --resume, and runs connectivity self-checks.';

  static override flags = {
    ...upgradeFlags,
    upgrade: Flags.boolean({ description: '检查或升级已安装的节点' }),
    foreground: Flags.boolean({ description: '在当前终端运行，跳过 macOS / Linux 后台服务安装' }),
    'control-plane': Flags.string({ description: 'Control plane base URL (e.g. https://fasrun.example.com)' }),
    'token-stdin': Flags.boolean({
      description: 'Read the one-time join token from hidden stdin',
      exclusive: ['join-token'],
    }),
    'join-token': Flags.string({
      description: 'One-time join token (prefers FASRUN_JOIN_TOKEN env; never written to disk)',
    }),
    name: Flags.string({ description: 'Execution node hostname or label (e.g. lu-workstation.local)' }),
    labels: Flags.string({ description: 'Comma-separated key=value node labels (e.g. team=product-eng,os=darwin)' }),
    'call-mode': Flags.string({
      description: 'Model invocation mode: personal_subscription (default) or team_api',
      options: ['personal_subscription', 'team_api'],
    }),
    'node-version': Flags.string({ description: 'Local node software version to validate' }),
    'min-supported-version': Flags.string({ description: 'Override minimum supported node version' }),
    'max-supported-version': Flags.string({ description: 'Override maximum supported node version' }),
    'output-dir': Flags.string({ description: 'Directory for generated non-sensitive node-config.json' }),
    'state-file': Flags.string({ description: 'Explicit path for join state file' }),
    'skip-connectivity-check': Flags.boolean({
      description: 'Skip live HTTP connectivity check for offline preparation',
      default: false,
    }),
    'plan-only': Flags.boolean({ description: 'Print join plan with zero disk writes', default: false }),
    confirm: Flags.boolean({ description: 'Confirm and apply the join plan', default: false }),
    resume: Flags.string({ description: 'Resume an interrupted join run from its state file' }),
  };

  async run() {
    const { flags } = await this.parse(NodeJoin);
    if (flags.upgrade) return runUpgrade(flags, this.jsonEnabled());
    const background = process.platform === 'darwin' || process.platform === 'linux';
    const joinToken =
      flags['token-stdin'] && flags.confirm && !flags['plan-only']
        ? await readJoinToken()
        : (flags['join-token'] ?? process.env.FASRUN_JOIN_TOKEN);
    delete process.env.FASRUN_JOIN_TOKEN;
    const labels = flags.labels !== undefined ? parseLabelPairs(flags.labels) : undefined;

    const result = await runNodeJoinWizard({
      ...(flags['control-plane'] !== undefined ? { controlPlaneUrl: flags['control-plane'] } : {}),
      ...(joinToken !== undefined ? { joinToken } : {}),
      ...(flags.name !== undefined ? { nodeName: flags.name } : {}),
      ...(labels !== undefined ? { labels } : {}),
      ...(flags['call-mode'] !== undefined ? { callMode: flags['call-mode'] as NodeCallMode } : {}),
      ...(flags['node-version'] !== undefined ? { nodeVersion: flags['node-version'] } : {}),
      ...(flags['min-supported-version'] !== undefined ? { minSupportedVersion: flags['min-supported-version'] } : {}),
      ...(flags['max-supported-version'] !== undefined ? { maxSupportedVersion: flags['max-supported-version'] } : {}),
      ...(flags['output-dir'] !== undefined || !flags.resume
        ? { outputDir: flags['output-dir'] ?? defaultNodeDir }
        : {}),
      ...(flags['state-file'] !== undefined ? { stateFile: flags['state-file'] } : {}),
      skipConnectivityCheck: flags['skip-connectivity-check'],
      planOnly: flags['plan-only'],
      confirm: flags.confirm,
      ...(flags.resume !== undefined ? { resume: flags.resume } : {}),
    });

    if (result.mode === 'plan') {
      if (!this.jsonEnabled())
        this.log(
          `[PLAN ONLY] Node join plan ready (callMode=${result.callMode}, version=${result.versionCheck.nodeVersion}, compatible=${String(result.versionCheck.compatible)}). Re-run with --token-stdin --confirm to enroll (zero writes performed).`,
        );
    } else {
      const dir = dirname(result.configFile);
      if (background && !flags.foreground) {
        const service = await nodeService('start', dir);
        this.note(describeService(service) + '。后台服务已启用，登录后自动启动，可关闭终端。');
        this.note(
          '查看状态  fasrun node service status' + (dir === defaultNodeDir ? '' : ' --output-dir "' + dir + '"'),
        );
        return { ...result, service };
      }
      if (background && (await nodeService('status', dir)).pid) throw new Error('该节点已在后台运行。请先停止服务。');
      await serveNode(result.configFile, (id) =>
        this.note(id ? '节点已上线 ' + id + '，正在上报心跳。按 Ctrl+C 断开。' : '连接中断，正在自动重连。'),
      );
    }
    return result;
  }
}
