import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { actions, describeService, nodeService, type ServiceAction } from '../lib/node-service.js';
export default class NodeService extends BaseCommand {
  static override summary = '管理 macOS / Linux 节点后台服务与登录自启';
  static override args = { action: Args.string({ required: true, options: [...actions] }) };
  static override flags = { 'output-dir': Flags.string({ description: '节点配置目录，默认 ~/.fasrun/node' }) };
  async run() {
    const { args, flags } = await this.parse(NodeService);
    const result = await nodeService(args.action as ServiceAction, flags['output-dir']);
    if (!this.jsonEnabled() && args.action !== 'run') this.log(describeService(result));
    return result;
  }
}
