import { parse } from 'yaml';
import type { RepoCodeMapDocument } from '@fasrun/plugin-knowledge-common';

// Index a bounded, allowlisted projection. Never retain the original YAML or arbitrary nested fields.
export function serviceMetadata(path: string, source: string | undefined): RepoCodeMapDocument['serviceMetadata'] {
  if (!source || source.length > 65536 || !/\.ya?ml$/i.test(path)) return;
  try {
    const doc = parse(source, { schema: 'failsafe', maxAliasCount: 0, logLevel: 'silent' }) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 160) : '');
    const deps = doc['dependencies'] ?? doc['dependsOn'];
    return {
      path,
      name: text(doc['name'] ?? doc['service']),
      description: text(doc['description']),
      owner: text(doc['owner']),
      dependencies: Array.isArray(deps) ? deps.slice(0, 64).map(text).filter(Boolean) : [],
    };
  } catch {
    return;
  }
}
