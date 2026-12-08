// Versioned step catalog & deterministic condition catalog registries (SF-5 T004, D-10, R-orchestration-002).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { evaluateConditionExpression, type ConditionExpression } from '@fasrun/plugin-orchestration-common';
import type {
  ConditionCatalogEntry,
  ConditionCatalogExtensionPoint,
  StepCatalogEntry,
  StepCatalogExtensionPoint,
} from '@fasrun/plugin-orchestration-node';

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

export function createStepCatalogRegistry(): StepCatalogRegistry {
  const byKey = new Map<string, Map<string, StepCatalogEntry>>();

  return {
    registerStep(entry) {
      if (!SEMVER_RE.test(entry.version)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid step version "${entry.version}" for "${entry.key}"`,
          {
            key: entry.key,
            version: entry.version,
          },
        );
      }
      let versions = byKey.get(entry.key);
      if (!versions) {
        versions = new Map();
        byKey.set(entry.key, versions);
      }
      if (versions.has(entry.version)) {
        throw new FasrunError(
          ErrorCodes.FEATURE_CONFLICT,
          `Step "${entry.key}@${entry.version}" is already registered`,
          { key: entry.key, version: entry.version },
        );
      }
      versions.set(entry.version, entry);
    },

    getStep(key, version) {
      const versions = byKey.get(key);
      if (!versions || versions.size === 0) return undefined;
      if (version !== undefined) return versions.get(version);
      const latestVersion = [...versions.keys()].sort(compareSemver).at(-1);
      return latestVersion ? versions.get(latestVersion) : undefined;
    },

    hasStep(key, version) {
      return byKey.get(key)?.has(version) ?? false;
    },

    listVersions(key) {
      const versions = byKey.get(key);
      return versions ? [...versions.keys()].sort(compareSemver) : [];
    },

    listSteps() {
      const all: StepCatalogEntry[] = [];
      for (const versions of byKey.values()) {
        for (const version of [...versions.keys()].sort(compareSemver)) {
          const entry = versions.get(version);
          if (entry) all.push(entry);
        }
      }
      return all;
    },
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
  const byKey = new Map<string, Map<string, ConditionCatalogEntry>>();

  const registry: ConditionCatalogRegistry = {
    registerCondition(entry) {
      if (!SEMVER_RE.test(entry.version)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid condition version "${entry.version}" for "${entry.key}"`,
          { key: entry.key, version: entry.version },
        );
      }
      let versions = byKey.get(entry.key);
      if (!versions) {
        versions = new Map();
        byKey.set(entry.key, versions);
      }
      if (versions.has(entry.version)) {
        throw new FasrunError(
          ErrorCodes.FEATURE_CONFLICT,
          `Condition "${entry.key}@${entry.version}" is already registered`,
          { key: entry.key, version: entry.version },
        );
      }
      versions.set(entry.version, entry);
    },

    getCondition(key, version) {
      const versions = byKey.get(key);
      if (!versions || versions.size === 0) return undefined;
      if (version !== undefined) return versions.get(version);
      const latestVersion = [...versions.keys()].sort(compareSemver).at(-1);
      return latestVersion ? versions.get(latestVersion) : undefined;
    },

    listConditions() {
      const all: ConditionCatalogEntry[] = [];
      for (const versions of byKey.values()) {
        for (const version of [...versions.keys()].sort(compareSemver)) {
          const entry = versions.get(version);
          if (entry) all.push(entry);
        }
      }
      return all;
    },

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
