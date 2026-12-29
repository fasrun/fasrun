import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { missingConnectKeyNotice, runStartup, type StartupOptions } from '../lib/startup.js';
import { startWizard } from '../lib/startup-web.js';

export default class Startup extends BaseCommand {
  static override summary = '初始化组织、账号权限与 Keycloak 飞书登录';
  static override flags = {
    'org-name': Flags.string({ default: '灵控智能' }),
    'org-slug': Flags.string({
      default: 'lingkong-ai',
      description: '组织标识，支持大小写英文字母、数字和分隔用的短横线，最长 63 个字符',
    }),
    'portal-url': Flags.string({ default: 'http://127.0.0.1:7013' }),
    'keycloak-url': Flags.string({ default: 'http://127.0.0.1:8080/realms/fasrun' }),
    'feishu-app-id': Flags.string(),
    'feishu-secret-env': Flags.string({ default: 'FASRUN_FEISHU_APP_SECRET' }),
    'output-dir': Flags.string({ default: 'deploy/keycloak/generated' }),
    'plan-only': Flags.boolean({ default: false }),
    confirm: Flags.boolean({ default: false, description: '执行初始化，Web 模式仍需解锁和确认' }),
    web: Flags.boolean({ description: '在本机打开一次性初装和配置服务' }),
  };
  async run() {
    const { flags } = await this.parse(Startup);
    const users: StartupOptions['users'] = {};
    for (const role of ['org_admin', 'team_lead', 'member', 'viewer'] as const) {
      const subject = process.env['FASRUN_FEISHU_' + role.toUpperCase() + '_SUBJECT'];
      if (subject) users[role] = { subject };
    }
    const options = {
      orgName: flags['org-name'],
      orgSlug: flags['org-slug'],
      portalUrl: flags['portal-url'],
      keycloakUrl: flags['keycloak-url'],
      feishuSecretEnv: flags['feishu-secret-env'],
      ...(flags['feishu-app-id'] ? { feishuAppId: flags['feishu-app-id'] } : {}),
      outputDir: flags['output-dir'],
      confirm: flags.confirm,
      planOnly: flags['plan-only'],
      users,
    };
    if (flags.web && options.confirm && !options.planOnly) {
      if (!process.env.FASRUN_DATABASE_URL?.trim())
        this.error('请先设置 FASRUN_DATABASE_URL 再启动初始化向导。仅导出配置文件请使用 fasrun startup --confirm。');
      const wizard = await startWizard(options);
      this.note('浏览器打开 ' + wizard.origin + '，从本机文件读取一次性解锁码：' + wizard.keyFile);
      await wizard.closed;
      return { mode: 'closed' };
    }
    const result = await runStartup(options);
    if (!this.jsonEnabled()) {
      this.log(
        result.mode === 'plan'
          ? '[PLAN ONLY] 仅预览。使用 --confirm 执行，或 --web --confirm 打开初装向导。'
          : result.mode === 'files'
            ? '已生成配置。未设置 FASRUN_DATABASE_URL，未写入数据库。'
            : '已同步数据库和配置。',
      );
      this.log(
        result.plan.organization.name +
          ' · ' +
          result.plan.team.name +
          ' · ' +
          result.plan.accounts.map((a) => a.role).join(', '),
      );
      this.log('输出目录 ' + result.outputDir + '\n飞书开放平台 → 安全设置 → 重定向 URL ' + result.callback);
      if ('accountIntegrationReason' in result && result.accountIntegrationReason === 'missing_connect_master_key')
        this.warn(missingConnectKeyNotice);
      if ('adminSync' in result)
        this.log(
          `请将 ${result.adminSync.clientId} 的密钥（${result.adminSync.credential}）通过 ${result.adminSync.variable} 配置给 core-svc。`,
        );
      if ('totpUri' in result && result.totpUri)
        this.log('请立即绑定应急管理员 TOTP，仅显示一次，勿转发或保存到日志。\n' + result.totpUri);
    }
    return result;
  }
}
