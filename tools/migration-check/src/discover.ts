// Discovers workspace plugin migration targets and loads their Drizzle schema exports (SF-1 T013, D-9).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PLUGIN_ORDER } from '@fasrun/backend-defaults';
import type { PluginCheckTarget, TableException } from './types.js';

export async function discoverWorkspaceTargets(
  repoRoot: string,
  order: readonly string[] = DEFAULT_PLUGIN_ORDER,
): Promise<PluginCheckTarget[]> {
  const targets: PluginCheckTarget[] = [];

  for (const plugin of order) {
    const pluginDir = join(repoRoot, 'plugins', plugin, `${plugin}-backend`);
    const migrationsDir = join(pluginDir, 'migrations');
    if (!existsSync(join(migrationsDir, 'meta', '_journal.json'))) continue;

    const schemaEntry = join(pluginDir, 'src', 'infrastructure', 'schema', 'index.ts');
    if (!existsSync(schemaEntry)) {
      throw new Error(`Plugin "${plugin}" has migrations at ${migrationsDir} but is missing ${schemaEntry}`);
    }

    const loaded = (await import(pathToFileURL(schemaEntry).href)) as Record<string, unknown>;
    const tableExceptions = loaded.tableExceptions as Readonly<Record<string, TableException>> | undefined;
    const drizzleSchema: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(loaded)) {
      if (key === 'tableExceptions') continue;
      drizzleSchema[key] = value;
    }

    targets.push({
      schema: plugin.replaceAll('-', '_'),
      migrationsDir,
      drizzleSchema,
      ...(tableExceptions ? { tableExceptions } : {}),
    });
  }

  return targets;
}
