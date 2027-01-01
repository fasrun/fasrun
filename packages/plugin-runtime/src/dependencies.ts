import { satisfies } from 'semver';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export interface DependencyNode {
  name: string;
  version: string;
  state?: string;
  pluginDependencies?: Readonly<Record<string, string>>;
}
export class DependencyGraph {
  private readonly nodes = new Map<string, DependencyNode>();
  constructor(nodes: readonly DependencyNode[]) {
    for (const node of nodes) if (node.state !== 'uninstalled') this.nodes.set(node.name, node);
  }

  order(names = [...this.nodes.keys()]): string[] {
    const visiting = new Set<string>(),
      done = new Set<string>();
    const visit = (name: string) => {
      if (done.has(name)) return;
      const node = this.nodes.get(name);
      if (!node) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '未安装依赖插件 ' + name);
      if (visiting.has(name))
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '插件循环依赖 ' + [...visiting, name].join(' → '));
      visiting.add(name);
      for (const [dep, range] of Object.entries(node.pluginDependencies ?? {})) {
        visit(dep);
        if (!satisfies(this.nodes.get(dep)!.version, range))
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, name + ' 需要 ' + dep + ' ' + range);
      }
      visiting.delete(name);
      done.add(name);
    };
    names.forEach(visit);
    return [...done];
  }

  guardRemoval(name: string) {
    const blocked = [...this.nodes.values()]
      .filter(
        (n) => (n.state === 'enabled' || n.state === 'running') && Object.hasOwn(n.pluginDependencies ?? {}, name),
      )
      .map((n) => n.name);
    if (blocked.length)
      throw new FasrunError(ErrorCodes.CONFLICT, '请先停用依赖此插件的 ' + blocked.join('、'), { blocked });
  }
}
