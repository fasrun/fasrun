// Pure markdown & YAML parsers for Fasrun spec directories (SF-1 D-11).
// Every parsed entity records its 1-based line number so diagnostics point to the exact source line.
import { parse as parseYaml } from 'yaml';
import type {
  ParsedDesignDoc,
  ParsedDesignItem,
  ParsedRename,
  ParsedRequirement,
  ParsedRequirementsDoc,
  ParsedScenario,
  ParsedSpecFile,
  ParsedTask,
  ParsedTasksDoc,
  ParsedUserStory,
  SpecConfig,
  SpecSection,
} from './types.js';

export const REQUIREMENT_ID_RE = /^R-[a-z][a-z0-9-]*-\d{3}$/;
export const SCENARIO_ID_RE = /^R-[a-z][a-z0-9-]*-\d{3}\.S[1-9]\d*$/;
export const USER_STORY_ID_RE = /^US-[1-9]\d*$/;
export const DESIGN_ITEM_ID_RE = /^D-[1-9]\d*$/;
export const TASK_ID_RE = /^T\d{3}$/;

const SECTION_HEADINGS: Record<string, SpecSection> = {
  Requirements: 'CURRENT',
  'ADDED Requirements': 'ADDED',
  'MODIFIED Requirements': 'MODIFIED',
  'REMOVED Requirements': 'REMOVED',
  'RENAMED Requirements': 'RENAMED',
};

function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split('\n');
}

function stripTicks(token: string): string {
  return token.replace(/^`+|`+$/g, '').trim();
}

function stripParenthetical(token: string): string {
  return stripTicks(token.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '')).trim();
}

/** Parses a current spec (`specs/<cap>/spec.md`) or delta spec (`changes/.../specs/<cap>/spec.md`). */
export function parseSpecFile(path: string, capability: string, text: string): ParsedSpecFile {
  const lines = splitLines(text);
  const coveredPaths: string[] = [];
  const requirements: ParsedRequirement[] = [];
  const renames: ParsedRename[] = [];
  const malformedLines: Array<{ line: number; message: string }> = [];

  let section: SpecSection | undefined;
  let currentReq: ParsedRequirement | undefined;
  let currentScenario: ParsedScenario | undefined;
  let bodyLines: string[] = [];
  let scenarioBodyLines: string[] = [];
  let pendingFrom: { id: string; title: string; line: number } | undefined;

  const flushScenario = () => {
    if (currentScenario) {
      currentScenario.body = scenarioBodyLines.join('\n').trim();
      currentScenario = undefined;
      scenarioBodyLines = [];
    }
  };

  const flushRequirement = () => {
    flushScenario();
    if (currentReq) {
      currentReq.body = bodyLines.join('\n').trim();
      currentReq = undefined;
      bodyLines = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const raw = lines[idx] ?? '';
    const trimmed = raw.trim();

    const h2 = /^##\s+(.+)$/.exec(trimmed);
    if (h2) {
      flushRequirement();
      if (pendingFrom) {
        malformedLines.push({ line: pendingFrom.line, message: `RENAMED entry FROM ${pendingFrom.id} is missing TO` });
        pendingFrom = undefined;
      }
      section = SECTION_HEADINGS[(h2[1] ?? '').trim()];
      continue;
    }

    if (!section) {
      const covMatch = /^(?:-\s*)?(?:覆盖路径|Coverage Paths)[：:]\s*(.+)$/i.exec(trimmed);
      if (covMatch?.[1]) {
        for (const rawPart of covMatch[1].split(/[、,，]+/)) {
          const cleaned = stripParenthetical(rawPart).replace(/^\.\//, '');
          if (cleaned && !coveredPaths.includes(cleaned)) {
            coveredPaths.push(cleaned);
          }
        }
      }
      continue;
    }

    if (section === 'RENAMED') {
      const fromMatch = /^-\s*FROM:\s*(\S+)(?:\s+(.*))?$/.exec(trimmed);
      if (fromMatch) {
        if (pendingFrom) {
          malformedLines.push({
            line: pendingFrom.line,
            message: `RENAMED entry FROM ${pendingFrom.id} is missing TO`,
          });
        }
        pendingFrom = { id: fromMatch[1] ?? '', title: (fromMatch[2] ?? '').trim(), line: lineNo };
        continue;
      }
      const toMatch = /^-\s*TO:\s*(\S+)(?:\s+(.*))?$/.exec(trimmed);
      if (toMatch) {
        const toId = toMatch[1] ?? '';
        const toTitle = (toMatch[2] ?? '').trim();
        if (!pendingFrom) {
          malformedLines.push({ line: lineNo, message: `RENAMED entry TO ${toId} has no preceding FROM` });
        } else {
          renames.push({
            fromId: pendingFrom.id,
            fromTitle: pendingFrom.title,
            toId,
            toTitle,
            line: pendingFrom.line,
          });
          pendingFrom = undefined;
        }
        continue;
      }
      continue;
    }

    const reqMatch = /^###\s+Requirement:\s*(\S+)(?:\s+(.*))?$/.exec(trimmed);
    if (reqMatch) {
      flushRequirement();
      currentReq = {
        id: reqMatch[1] ?? '',
        title: (reqMatch[2] ?? '').trim(),
        line: lineNo,
        body: '',
        scenarios: [],
        section,
      };
      requirements.push(currentReq);
      continue;
    }

    const scenarioMatch = /^####\s+Scenario:\s*(\S+)(?:\s+(.*))?$/.exec(trimmed);
    if (scenarioMatch && currentReq) {
      flushScenario();
      currentScenario = {
        id: scenarioMatch[1] ?? '',
        title: (scenarioMatch[2] ?? '').trim(),
        line: lineNo,
        body: '',
      };
      currentReq.scenarios.push(currentScenario);
      continue;
    }

    if (currentScenario) {
      scenarioBodyLines.push(raw);
    } else if (currentReq) {
      if (section === 'REMOVED') {
        const reasonMatch = /^(?:-\s*)?原因[：:]\s*(.*)$/.exec(trimmed);
        if (reasonMatch) {
          const val = (reasonMatch[1] ?? '').trim();
          if (val) currentReq.reason = val;
          continue;
        }
        const migrationMatch = /^(?:-\s*)?迁移(?:方式)?[：:]\s*(.*)$/.exec(trimmed);
        if (migrationMatch) {
          const val = (migrationMatch[1] ?? '').trim();
          if (val) currentReq.migration = val;
          continue;
        }
      }
      if (trimmed.length > 0) bodyLines.push(raw);
    }
  }

  flushRequirement();
  if (pendingFrom) {
    malformedLines.push({ line: pendingFrom.line, message: `RENAMED entry FROM ${pendingFrom.id} is missing TO` });
  }

  return { path, capability, coveredPaths, requirements, renames, malformedLines };
}

function extractRequirementTokens(
  text: string,
  line: number,
): { valid: string[]; invalid: Array<{ token: string; line: number }> } {
  const valid: string[] = [];
  const invalid: Array<{ token: string; line: number }> = [];
  for (const part of text.split(/[、,，\s]+/)) {
    const token = stripTicks(part);
    if (!token || !token.startsWith('R-')) continue;
    if (REQUIREMENT_ID_RE.test(token)) valid.push(token);
    else invalid.push({ token, line });
  }
  return { valid, invalid };
}

/** Parses `requirements.md` of a change directory. */
export function parseRequirementsDoc(path: string, text: string): ParsedRequirementsDoc {
  const lines = splitLines(text);
  const userStories: ParsedUserStory[] = [];
  const openQuestions: Array<{ line: number; text: string }> = [];

  let currentSection = '';
  let currentStory: ParsedUserStory | undefined;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const trimmed = (lines[idx] ?? '').trim();

    const h2 = /^##\s+(.+)$/.exec(trimmed);
    if (h2) {
      currentSection = (h2[1] ?? '').trim();
      currentStory = undefined;
      continue;
    }

    if (currentSection === '用户场景') {
      const h3 = /^###\s+(\S+)(?:\s+(.*))?$/.exec(trimmed);
      if (h3) {
        currentStory = {
          id: h3[1] ?? '',
          title: (h3[2] ?? '').trim(),
          line: lineNo,
          requirementRefs: [],
          invalidRefs: [],
        };
        userStories.push(currentStory);
        continue;
      }
      if (currentStory) {
        const refMatch = /^实现它的需求条目[：:]\s*(.*)$/.exec(trimmed);
        if (refMatch) {
          const { valid, invalid } = extractRequirementTokens(refMatch[1] ?? '', lineNo);
          currentStory.requirementRefs.push(...valid);
          currentStory.invalidRefs.push(...invalid);
        }
      }
    } else if (currentSection === '待澄清') {
      if (trimmed.length > 0 && !/^<!--.*-->$/.test(trimmed)) {
        openQuestions.push({ line: lineNo, text: trimmed });
      }
    }
  }

  return { path, userStories, openQuestions };
}

/** Parses `design.md` of a change directory. */
export function parseDesignDoc(path: string, text: string): ParsedDesignDoc {
  const lines = splitLines(text);
  const items: ParsedDesignItem[] = [];

  let inPlan = false;
  let currentItem: ParsedDesignItem | undefined;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const trimmed = (lines[idx] ?? '').trim();

    const h2 = /^##\s+(.+)$/.exec(trimmed);
    if (h2) {
      inPlan = (h2[1] ?? '').trim() === '方案';
      currentItem = undefined;
      continue;
    }

    if (!inPlan) continue;

    const h3 = /^###\s+(\S+)(?:\s+(.*))?$/.exec(trimmed);
    if (h3) {
      currentItem = {
        id: h3[1] ?? '',
        title: (h3[2] ?? '').trim(),
        line: lineNo,
        requirementRefs: [],
        invalidRefs: [],
      };
      items.push(currentItem);
      continue;
    }

    if (currentItem) {
      const refMatch = /^对应需求[：:]\s*(.*)$/.exec(trimmed);
      if (refMatch) {
        const { valid, invalid } = extractRequirementTokens(refMatch[1] ?? '', lineNo);
        currentItem.requirementRefs.push(...valid);
        currentItem.invalidRefs.push(...invalid);
      }
    }
  }

  return { path, items };
}

/** Parses `tasks.md` of a change directory. */
export function parseTasksDoc(path: string, text: string): ParsedTasksDoc {
  const lines = splitLines(text);
  const tasks: ParsedTask[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const trimmed = (lines[idx] ?? '').trim();
    const taskMatch = /^-\s+\[([ xX])\]\s+(\S+)(?:\s+(\[P\]))?\s+(.*)$/.exec(trimmed);
    if (!taskMatch) continue;

    const checked = (taskMatch[1] ?? ' ').toLowerCase() === 'x';
    const id = taskMatch[2] ?? '';
    const parallel = taskMatch[3] === '[P]';
    const rest = taskMatch[4] ?? '';

    const dashIndex = rest.indexOf('—');
    const title = (dashIndex >= 0 ? rest.slice(0, dashIndex) : rest).trim();
    const clausesText = dashIndex >= 0 ? rest.slice(dashIndex + 1).trim() : '';

    const requirementRefs: string[] = [];
    const designRefs: string[] = [];
    const dependencies: string[] = [];
    const scopes: string[] = [];
    const invalidRefs: Array<{ token: string; line: number }> = [];

    if (clausesText) {
      for (const rawClause of clausesText.split('；')) {
        const clause = rawClause.trim();
        if (!clause) continue;
        if (clause.startsWith('对应')) {
          const body = clause.slice('对应'.length).trim();
          for (const part of body.split(/[、,，\s]+/)) {
            const token = stripTicks(part);
            if (!token) continue;
            if (token.startsWith('R-')) {
              if (REQUIREMENT_ID_RE.test(token)) requirementRefs.push(token);
              else invalidRefs.push({ token, line: lineNo });
            } else if (token.startsWith('D-')) {
              if (DESIGN_ITEM_ID_RE.test(token)) designRefs.push(token);
              else invalidRefs.push({ token, line: lineNo });
            }
          }
        } else if (clause.startsWith('依赖')) {
          const body = clause.slice('依赖'.length).trim();
          for (const part of body.split(/[、,，\s]+/)) {
            const token = stripTicks(part);
            if (!token) continue;
            if (TASK_ID_RE.test(token)) dependencies.push(token);
            else if (token.startsWith('T')) invalidRefs.push({ token, line: lineNo });
          }
        } else if (clause.startsWith('修改范围')) {
          const body = stripParenthetical(clause.slice('修改范围'.length).trim());
          for (const part of body.split(/[、,，]+/)) {
            const scope = stripTicks(part);
            if (scope) scopes.push(scope);
          }
        }
      }
    }

    tasks.push({
      id,
      checked,
      parallel,
      title,
      line: lineNo,
      requirementRefs,
      designRefs,
      dependencies,
      scopes,
      invalidRefs,
    });
  }

  return { path, tasks };
}

/** Parses `config.yaml` under the spec root. */
export function parseSpecConfig(text: string): SpecConfig {
  const doc: unknown = parseYaml(text);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { allowedPaths: [] };
  }
  const raw = (doc as Record<string, unknown>).allowedPaths;
  if (!Array.isArray(raw)) return { allowedPaths: [] };
  return {
    allowedPaths: raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0),
  };
}
