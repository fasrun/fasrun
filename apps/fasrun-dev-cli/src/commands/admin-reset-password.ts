import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { promptAdminPassword, resetAdminPassword } from '../lib/admin-password.js';

export default class AdminResetPassword extends BaseCommand {
  static override summary = '重置系统超级管理员密码并清除 Keycloak 登录锁定';
  static override flags = {
    username: Flags.string({ default: 'fasrun-admin' }),
    'output-dir': Flags.string(),
    'password-env': Flags.string({
      default: 'FASRUN_ADMIN_NEW_PASSWORD',
      description: '存放新密码的环境变量名。未设置时使用终端隐藏输入。',
    }),
    temporary: Flags.boolean({ default: false, description: '强制下次登录修改密码' }),
  };
  async run() {
    const { flags } = await this.parse(AdminResetPassword);
    const variable = flags['password-env'];
    if (!/^[A-Z_][A-Z0-9_]{0,126}$/.test(variable)) throw new Error('密码环境变量名无效');
    const password = process.env[variable];
    if (!password && (this.jsonEnabled() || variable !== 'FASRUN_ADMIN_NEW_PASSWORD'))
      throw new Error('请设置新密码环境变量');
    const result = await resetAdminPassword({
      username: flags.username,
      temporary: flags.temporary,
      password: password || (await promptAdminPassword()),
      ...(flags['output-dir'] ? { outputDir: flags['output-dir'] } : {}),
    });
    if (!this.jsonEnabled())
      this.log(
        '已重置 ' + result.username + ' 的密码并清除登录锁定。' + (result.temporary ? '下次登录需修改密码。' : ''),
      );
    return result;
  }
}
