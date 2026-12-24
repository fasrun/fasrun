import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { upgradeNode } from '../lib/node-upgrade.js';

export const upgradeFlags = {
  check: Flags.boolean({ description: '仅检查兼容性和目标摘要' }),
  prefix: Flags.string({ description: 'CLI 安装根目录，默认 ~/.fasrun' }),
};
interface FlagsInput {
  'control-plane'?: string | undefined;
  'output-dir'?: string | undefined;
  prefix?: string | undefined;
  check?: boolean | undefined;
  'plan-only'?: boolean | undefined;
  confirm?: boolean | undefined;
}
export async function runUpgrade(flags: FlagsInput, json: boolean) {
  const result = await upgradeNode({
    controlPlane: flags['control-plane'],
    outputDir: flags['output-dir'],
    prefix: flags.prefix,
    check: flags.check || flags['plan-only'],
    confirm: flags.confirm,
  });
  if (!json)
    process.stdout.write(
      [
        '当前 ' + result.local + '，最低支持 ' + result.minimum + '，推荐 ' + result.target,
        result.compatible ? '版本兼容' : '版本不兼容',
        'SHA-256 ' + (result.sha256 ?? '未提供托管安装包'),
        'entry' in result
          ? '升级成功 ' + result.entry
          : result.needsUpgrade
            ? '确认升级请使用 fasrun node upgrade --confirm'
            : '无需升级',
      ].join('\n') + '\n',
    );
  return result;
}
export default class NodeUpgrade extends BaseCommand {
  static override summary = '检查和升级节点，保留本机证书';
  static override flags = {
    ...upgradeFlags,
    'control-plane': Flags.string(),
    'output-dir': Flags.string(),
    'plan-only': Flags.boolean(),
    confirm: Flags.boolean(),
  };
  async run() {
    const { flags } = await this.parse(NodeUpgrade);
    return runUpgrade(flags, this.jsonEnabled());
  }
}
