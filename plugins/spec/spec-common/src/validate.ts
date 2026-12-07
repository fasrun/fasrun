// Pure spec validation over an in-memory file map (SF-1 D-11, R-spec-001, R-spec-002).
import {
  DESIGN_ITEM_ID_RE,
  parseDesignDoc,
  parseRequirementsDoc,
  parseSpecConfig,
  parseSpecFile,
  parseTasksDoc,
  REQUIREMENT_ID_RE,
  SCENARIO_ID_RE,
  TASK_ID_RE,
  USER_STORY_ID_RE,
} from './parser.js';
import { SpecErrorCodes, type ParsedSpecFile, type SpecValidationError, type SpecValidationResult } from './types.js';

function toFileMap(input: ReadonlyMap<string, string> | Readonly<Record<string, string>>): Map<string, string> {
  const map = new Map<string, string>();
  const entries: ReadonlyArray<readonly [string, string]> =
    input instanceof Map ? [...(input as ReadonlyMap<string, string>).entries()] : Object.entries(input);
  for (const [rawPath, content] of entries) {
    const normalized = rawPath.replaceAll('\\', '/').replace(/^\.\//, '');
    map.set(normalized, content);
  }
  return map;
}

function isAllowedScope(scope: string, allowedPaths: readonly string[]): boolean {
  if (!scope || scope.startsWith('/') || scope.startsWith('..') || scope.split('/').includes('..')) {
    return false;
  }
  return allowedPaths.some((allowed) => {
    if (allowed.endsWith('/')) {
      const bare = allowed.slice(0, -1);
      return scope === allowed || scope === bare || scope.startsWith(allowed);
    }
    return scope === allowed;
  });
}

function validateSpecFileFormat(
  spec: ParsedSpecFile,
  errors: SpecValidationError[],
  currentReqIds: ReadonlySet<string> | undefined,
): void {
  for (const bad of spec.malformedLines) {
    errors.push({ code: SpecErrorCodes.ID_FORMAT, file: spec.path, line: bad.line, message: bad.message });
  }

  for (const req of spec.requirements) {
    if (!REQUIREMENT_ID_RE.test(req.id)) {
      errors.push({
        code: SpecErrorCodes.ID_FORMAT,
        file: spec.path,
        line: req.line,
        message: `Invalid requirement id "${req.id}": expected R-<capability>-<nnn>`,
      });
    }

    for (const scenario of req.scenarios) {
      const validFormat = SCENARIO_ID_RE.test(scenario.id);
      const matchesParent = !REQUIREMENT_ID_RE.test(req.id) || scenario.id.startsWith(`${req.id}.S`);
      if (!validFormat || !matchesParent) {
        errors.push({
          code: SpecErrorCodes.ID_FORMAT,
          file: spec.path,
          line: scenario.line,
          message: `Invalid scenario id "${scenario.id}": expected ${req.id}.S<n>`,
        });
      }
    }

    if (req.section === 'CURRENT' || req.section === 'ADDED') {
      if (req.scenarios.length === 0) {
        errors.push({
          code: SpecErrorCodes.NO_SCENARIO,
          file: spec.path,
          line: req.line,
          message: `Requirement "${req.id}" must have at least one scenario`,
        });
      }
    } else if (req.section === 'MODIFIED') {
      if (!req.body || req.scenarios.length === 0) {
        errors.push({
          code: SpecErrorCodes.MODIFIED_INCOMPLETE,
          file: spec.path,
          line: req.line,
          message: `MODIFIED requirement "${req.id}" must include both its full description and at least one scenario`,
        });
      }
      if (currentReqIds && REQUIREMENT_ID_RE.test(req.id) && !currentReqIds.has(req.id)) {
        errors.push({
          code: SpecErrorCodes.MODIFIED_INCOMPLETE,
          file: spec.path,
          line: req.line,
          message: `MODIFIED requirement "${req.id}" does not exist in current spec specs/${spec.capability}/spec.md`,
        });
      }
    } else if (req.section === 'REMOVED') {
      if (!req.reason || !req.migration) {
        errors.push({
          code: SpecErrorCodes.REMOVED_NO_REASON,
          file: spec.path,
          line: req.line,
          message: `REMOVED requirement "${req.id}" must specify both reason (原因) and migration (迁移)`,
        });
      }
    }
  }

  for (const rename of spec.renames) {
    if (!REQUIREMENT_ID_RE.test(rename.fromId) || !REQUIREMENT_ID_RE.test(rename.toId)) {
      errors.push({
        code: SpecErrorCodes.ID_FORMAT,
        file: spec.path,
        line: rename.line,
        message: `Invalid RENAMED requirement id "${rename.fromId}" -> "${rename.toId}"`,
      });
    } else if (rename.fromId !== rename.toId) {
      errors.push({
        code: SpecErrorCodes.ID_FORMAT,
        file: spec.path,
        line: rename.line,
        message: `RENAMED requirement must keep the same id, got "${rename.fromId}" -> "${rename.toId}"`,
      });
    }
  }
}

interface ChangeBundle {
  prefix: string;
  archived: boolean;
  requirementsPath?: string;
  designPath?: string;
  tasksPath?: string;
  deltaSpecs: Array<{ capability: string; path: string }>;
}

function collectChanges(files: ReadonlyMap<string, string>): ChangeBundle[] {
  const bundles = new Map<string, ChangeBundle>();
  const ensure = (prefix: string, archived: boolean): ChangeBundle => {
    let bundle = bundles.get(prefix);
    if (!bundle) {
      bundle = { prefix, archived, deltaSpecs: [] };
      bundles.set(prefix, bundle);
    }
    return bundle;
  };

  for (const path of files.keys()) {
    const archiveMatch = /^(changes\/archive\/[^/]+)\/(.+)$/.exec(path);
    const activeMatch = !archiveMatch ? /^(changes\/(?!archive\/)[^/]+)\/(.+)$/.exec(path) : null;
    const match = archiveMatch ?? activeMatch;
    if (!match) continue;
    const prefix = match[1] ?? '';
    const rel = match[2] ?? '';
    const bundle = ensure(prefix, Boolean(archiveMatch));
    if (rel === 'requirements.md') bundle.requirementsPath = path;
    else if (rel === 'design.md') bundle.designPath = path;
    else if (rel === 'tasks.md') bundle.tasksPath = path;
    else {
      const specMatch = /^specs\/([^/]+)\/spec\.md$/.exec(rel);
      if (specMatch) bundle.deltaSpecs.push({ capability: specMatch[1] ?? '', path });
    }
  }

  return [...bundles.values()].sort((a, b) => a.prefix.localeCompare(b.prefix));
}

function detectTaskCycles(
  tasks: ReadonlyArray<{ id: string; line: number; dependencies: readonly string[] }>,
  file: string,
  errors: SpecValidationError[],
): void {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const state = new Map<string, 'visiting' | 'visited'>();
  const stack: string[] = [];
  const reported = new Set<string>();

  const dfs = (id: string) => {
    state.set(id, 'visiting');
    stack.push(id);
    const task = byId.get(id);
    if (task) {
      for (const dep of task.dependencies) {
        if (!byId.has(dep)) continue;
        const depState = state.get(dep);
        if (depState === 'visiting') {
          const start = stack.indexOf(dep);
          const cycle = [...stack.slice(start), dep];
          const key = [...new Set(cycle)].sort().join(',');
          if (!reported.has(key)) {
            reported.add(key);
            errors.push({
              code: SpecErrorCodes.TASK_CYCLE,
              file,
              line: task.line,
              message: `Task dependency cycle detected: ${cycle.join(' -> ')}`,
            });
          }
        } else if (!depState) {
          dfs(dep);
        }
      }
    }
    stack.pop();
    state.set(id, 'visited');
  };

  for (const task of tasks) {
    if (!state.has(task.id)) dfs(task.id);
  }
}

/**
 * Validates a spec root represented as a map of relative path -> file text (SF-1 D-11).
 * Covers R-spec-001 (format) and R-spec-002 (coverage, dependencies, allowed scope).
 */
export function validateSpecs(
  input: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): SpecValidationResult {
  const files = toFileMap(input);
  const errors: SpecValidationError[] = [];
  let checkedFiles = 0;

  const configText = files.get('config.yaml');
  const config = configText !== undefined ? parseSpecConfig(configText) : { allowedPaths: [] };

  const currentSpecsByCap = new Map<string, Set<string>>();
  const allCurrentReqIds = new Set<string>();

  for (const [path, text] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const match = /^specs\/([^/]+)\/spec\.md$/.exec(path);
    if (!match) continue;
    checkedFiles += 1;
    const capability = match[1] ?? '';
    const parsed = parseSpecFile(path, capability, text);
    validateSpecFileFormat(parsed, errors, undefined);
    const ids = new Set<string>();
    for (const req of parsed.requirements) {
      if (REQUIREMENT_ID_RE.test(req.id)) {
        ids.add(req.id);
        allCurrentReqIds.add(req.id);
      }
    }
    currentSpecsByCap.set(capability, ids);
  }

  for (const change of collectChanges(files)) {
    const deltaReqIds = new Map<string, { file: string; line: number }>();

    for (const delta of change.deltaSpecs.sort((a, b) => a.path.localeCompare(b.path))) {
      const text = files.get(delta.path) ?? '';
      checkedFiles += 1;
      const parsed = parseSpecFile(delta.path, delta.capability, text);
      // Archived changes are checked for format only; active MODIFIED entries must target an existing current spec.
      const currentCapIds = change.archived ? undefined : (currentSpecsByCap.get(delta.capability) ?? new Set());
      validateSpecFileFormat(parsed, errors, currentCapIds);
      for (const req of parsed.requirements) {
        if (REQUIREMENT_ID_RE.test(req.id) && !deltaReqIds.has(req.id)) {
          deltaReqIds.set(req.id, { file: delta.path, line: req.line });
        }
      }
      for (const rename of parsed.renames) {
        if (REQUIREMENT_ID_RE.test(rename.toId) && !deltaReqIds.has(rename.toId)) {
          deltaReqIds.set(rename.toId, { file: delta.path, line: rename.line });
        }
      }
    }

    const knownReqIds = new Set<string>([...allCurrentReqIds, ...deltaReqIds.keys()]);

    if (change.requirementsPath) {
      checkedFiles += 1;
      const doc = parseRequirementsDoc(change.requirementsPath, files.get(change.requirementsPath) ?? '');
      for (const open of doc.openQuestions) {
        errors.push({
          code: SpecErrorCodes.OPEN_QUESTIONS,
          file: doc.path,
          line: open.line,
          message: `Open question must be resolved before review: ${open.text}`,
        });
      }
      for (const story of doc.userStories) {
        if (!USER_STORY_ID_RE.test(story.id)) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: story.line,
            message: `Invalid user story id "${story.id}": expected US-<n>`,
          });
        }
        for (const bad of story.invalidRefs) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: bad.line,
            message: `Invalid requirement reference "${bad.token}" in ${story.id}`,
          });
        }
        if (!change.archived) {
          if (story.requirementRefs.length === 0) {
            errors.push({
              code: SpecErrorCodes.US_COVERAGE,
              file: doc.path,
              line: story.line,
              message: `User story "${story.id}" does not reference any requirement`,
            });
          } else {
            for (const ref of story.requirementRefs) {
              if (!knownReqIds.has(ref)) {
                errors.push({
                  code: SpecErrorCodes.US_COVERAGE,
                  file: doc.path,
                  line: story.line,
                  message: `User story "${story.id}" references unknown requirement "${ref}"`,
                });
              }
            }
          }
        }
      }
    }

    if (change.designPath) {
      checkedFiles += 1;
      const doc = parseDesignDoc(change.designPath, files.get(change.designPath) ?? '');
      for (const item of doc.items) {
        if (!DESIGN_ITEM_ID_RE.test(item.id)) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: item.line,
            message: `Invalid design item id "${item.id}": expected D-<n>`,
          });
        }
        for (const bad of item.invalidRefs) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: bad.line,
            message: `Invalid requirement reference "${bad.token}" in ${item.id}`,
          });
        }
        if (!change.archived) {
          if (item.requirementRefs.length === 0) {
            errors.push({
              code: SpecErrorCodes.DESIGN_MAPPING,
              file: doc.path,
              line: item.line,
              message: `Design item "${item.id}" does not map to any requirement`,
            });
          } else {
            for (const ref of item.requirementRefs) {
              if (!knownReqIds.has(ref)) {
                errors.push({
                  code: SpecErrorCodes.DESIGN_MAPPING,
                  file: doc.path,
                  line: item.line,
                  message: `Design item "${item.id}" references unknown requirement "${ref}"`,
                });
              }
            }
          }
        }
      }
    }

    if (change.tasksPath) {
      checkedFiles += 1;
      const doc = parseTasksDoc(change.tasksPath, files.get(change.tasksPath) ?? '');
      const taskIds = new Set<string>();
      for (const task of doc.tasks) {
        if (!TASK_ID_RE.test(task.id)) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: task.line,
            message: `Invalid task id "${task.id}": expected T<nnn>`,
          });
        } else {
          taskIds.add(task.id);
        }
        for (const bad of task.invalidRefs) {
          errors.push({
            code: SpecErrorCodes.ID_FORMAT,
            file: doc.path,
            line: bad.line,
            message: `Invalid identifier reference "${bad.token}" in task ${task.id}`,
          });
        }
      }

      if (!change.archived) {
        const coveredReqs = new Set<string>();
        for (const task of doc.tasks) {
          if (task.requirementRefs.length === 0) {
            errors.push({
              code: SpecErrorCodes.TASK_COVERAGE,
              file: doc.path,
              line: task.line,
              message: `Task "${task.id}" does not reference any requirement`,
            });
          } else {
            for (const ref of task.requirementRefs) {
              if (!knownReqIds.has(ref)) {
                errors.push({
                  code: SpecErrorCodes.TASK_COVERAGE,
                  file: doc.path,
                  line: task.line,
                  message: `Task "${task.id}" references unknown requirement "${ref}"`,
                });
              } else {
                coveredReqs.add(ref);
              }
            }
          }

          for (const dep of task.dependencies) {
            if (!taskIds.has(dep)) {
              errors.push({
                code: SpecErrorCodes.TASK_UNKNOWN_DEP,
                file: doc.path,
                line: task.line,
                message: `Task "${task.id}" depends on unknown task "${dep}"`,
              });
            }
          }

          if (config.allowedPaths.length > 0) {
            for (const scope of task.scopes) {
              if (!isAllowedScope(scope, config.allowedPaths)) {
                errors.push({
                  code: SpecErrorCodes.SCOPE,
                  file: doc.path,
                  line: task.line,
                  message: `Task "${task.id}" scope "${scope}" is outside allowedPaths`,
                });
              }
            }
          }
        }

        for (const [reqId, loc] of deltaReqIds) {
          if (!coveredReqs.has(reqId)) {
            errors.push({
              code: SpecErrorCodes.TASK_COVERAGE,
              file: doc.path,
              line: 1,
              message: `Requirement "${reqId}" (${loc.file}:${loc.line}) is not covered by any task`,
            });
          }
        }

        detectTaskCycles(doc.tasks, doc.path, errors);
      }
    }
  }

  return { ok: errors.length === 0, errors, checkedFiles };
}
