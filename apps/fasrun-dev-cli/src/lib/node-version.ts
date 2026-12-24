import { readFileSync, existsSync } from 'node:fs';
import { DEFAULT_NODE_VERSION } from '@fasrun/plugin-environment-common';

export function installedVersion() {
  const path = new URL('../package.json', import.meta.url);
  if (!existsSync(path)) return DEFAULT_NODE_VERSION;
  const { version } = JSON.parse(readFileSync(path, 'utf8')) as { version: string };
  return version === '0.0.0' ? DEFAULT_NODE_VERSION : version;
}
