// Versioned step catalog & deterministic condition catalog registries (SF-5 T004, D-10, R-orchestration-002).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { evaluateConditionExpression, type ConditionExpression } from '@fasrun/plugin-workflow-common';
import type {
  ConditionCatalogEntry,
  ConditionCatalogExtensionPoint,
  StepCatalogEntry,
  StepCatalogExtensionPoint,
  TriggerCatalogEntry,
  TriggerCatalogExtensionPoint,
} from './index.js';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

function compareSemver(a: string, b: string): number {
  const ma = SEMVER_RE.exec(a);
  const mb = SEMVER_RE.exec(b);
  if (!ma || !mb) return a.localeCompare(b);
  for (let i = 1; i <= 3; i++) {
    const diff = Number(ma[i]) - Number(mb[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getField(context: Readonly<Record<string, unknown>>, path: string): unknown {
  let current: unknown = context;
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export interface StepCatalogRegistry extends StepCatalogExtensionPoint {
  hasStep(key: string, version: string): boolean;
  listVersions(key: string): readonly string[];
}

function versionedCatalog<T extends { readonly key: string; readonly version: string }>(kind: string) {
  const entries = new Map<string, Map<string, T>>();
  const listVersions = (key: string) => [...(entries.get(key)?.keys() ?? [])].sort(compareSemver);
  return {
    register: (entry: T) => {
      const { key, version } = entry;
      if (!SEMVER_RE.test(version)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid ${kind.toLowerCase()} version "${version}" for "${key}"`,
          { key, version },
        );
      }
      const versions = entries.get(key) ?? new Map<string, T>();
      if (versions.has(version)) {
        throw new FasrunError(ErrorCodes.FEATURE_CONFLICT, `${kind} "${key}@${version}" is already registered`, {
          key,
          version,
        });
      }
      versions.set(version, entry);
      entries.set(key, versions);
    },
    get: (key: string, version = listVersions(key).at(-1)) => {
      return version === undefined ? undefined : entries.get(key)?.get(version);
    },
    listVersions,
    list: () => {
      return [...entries.values()].flatMap((versions) =>
        [...versions.values()].sort((a, b) => compareSemver(a.version, b.version)),
      );
    },
  };
}

export function createStepCatalogRegistry(): StepCatalogRegistry {
  const catalog = versionedCatalog<StepCatalogEntry>('Step');
  return {
    registerStep: catalog.register,
    getStep: catalog.get,
    listSteps: catalog.list,
    listVersions: catalog.listVersions,
    hasStep: (key, version) => catalog.get(key, version) !== undefined,
  };
}

export function createTriggerCatalogRegistry(): TriggerCatalogExtensionPoint {
  const catalog = versionedCatalog<TriggerCatalogEntry>('Trigger');
  return {
    registerTrigger(entry) {
      if (!['event', 'schedule', 'webhook', 'manual'].includes(entry.kind) || !/^[a-z][a-z0-9_.-]*$/.test(entry.key)) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid workflow trigger');
      }
      catalog.register(entry);
    },
    getTrigger: catalog.get,
    listTriggers: catalog.list,
  };
}

export interface ConditionCatalogRegistry extends ConditionCatalogExtensionPoint {
  evaluate(expression: ConditionExpression, context: Readonly<Record<string, unknown>>): boolean;
}

function strParam(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const BUILTIN_CONDITIONS: readonly ConditionCatalogEntry[] = [
  {
    key: 'field.equals',
    version: '1.0.0',
    description: 'Checks strict equality between a dotted context field and `value`.',
    evaluate: (params, ctx) => getField(ctx, strParam(params.field)) === params.value,
  },
  {
    key: 'field.in',
    version: '1.0.0',
    description: 'Checks whether a dotted context field is included in `values` array.',
    evaluate: (params, ctx) => {
      const list = Array.isArray(params.values) ? params.values : [];
      return list.includes(getField(ctx, strParam(params.field)));
    },
  },
  {
    key: 'list.contains',
    version: '1.0.0',
    description: 'Checks whether an array field in context contains `value`.',
    evaluate: (params, ctx) => {
      const val = getField(ctx, strParam(params.field));
      return Array.isArray(val) && val.includes(params.value);
    },
  },
  {
    key: 'path.matches_prefix',
    version: '1.0.0',
    description: 'Checks whether a string or string-array path field starts with `prefix`.',
    evaluate: (params, ctx) => {
      const prefix = strParam(params.prefix);
      const val = getField(ctx, strParam(params.field));
      if (typeof val === 'string') return val.startsWith(prefix);
      if (Array.isArray(val)) return val.some((item) => typeof item === 'string' && item.startsWith(prefix));
      return false;
    },
  },
  {
    key: 'number.lte',
    version: '1.0.0',
    description: 'Checks whether a numeric field in context is <= `max`.',
    evaluate: (params, ctx) => {
      const val = getField(ctx, strParam(params.field));
      const max = params.max;
      return typeof val === 'number' && typeof max === 'number' && val <= max;
    },
  },
  {
    key: 'number.gte',
    version: '1.0.0',
    description: 'Checks whether a numeric field in context is >= `min`.',
    evaluate: (params, ctx) => {
      const val = getField(ctx, strParam(params.field));
      const min = params.min;
      return typeof val === 'number' && typeof min === 'number' && val >= min;
    },
  },
];

export function createConditionCatalogRegistry(options: { includeBuiltins?: boolean } = {}): ConditionCatalogRegistry {
  const catalog = versionedCatalog<ConditionCatalogEntry>('Condition');
  const registry: ConditionCatalogRegistry = {
    registerCondition: catalog.register,
    getCondition: catalog.get,
    listConditions: catalog.list,
    evaluate(expression, context) {
      return evaluateConditionExpression(
        expression,
        context,
        (key, version) => registry.getCondition(key, version)?.evaluate,
      );
    },
  };

  if (options.includeBuiltins ?? true) {
    for (const builtin of BUILTIN_CONDITIONS) {
      registry.registerCondition(builtin);
    }
  }

  return registry;
}
