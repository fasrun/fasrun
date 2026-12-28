import { parse } from 'yaml';
import { specTaskRows } from './draft-directory.js';
import { z } from 'zod';
import type { ChangeProposalStatus, SpecLayerRecord } from './models.js';

const base = {
  repo: z.string().trim().min(1).max(200),
  revision: z.string().min(1).max(128),
  capability: z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),
};
const id = z
  .string()
  .max(150)
  .regex(/^R-[a-z][a-z0-9-]*-\d{3}$/);
const scenarioId = z
  .string()
  .max(160)
  .regex(/^R-[a-z][a-z0-9-]*-\d{3}\.S[1-9]\d*$/);
const text = z.string().trim().min(1);
const target = { ...base, requirementId: id, confirmed: z.literal(true) };
const testFile = text.max(256).refine((s) => !s.startsWith('/') && !s.includes('..') && !/[\r\n\\]/.test(s));
const caseId = z
  .string()
  .regex(/^TC-[A-Z]+-\d{3}$/)
  .max(100);
const draft = z
  .object({
    ...target,
    operation: z.enum(['create', 'edit']),
    title: text.max(300),
    body: text.max(32000),
    scenarios: z
      .array(
        z
          .object({
            id: scenarioId,
            title: text.max(300),
            body: text.max(8000),
            testFile: testFile.optional(),
            testFn: text.max(200).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export const SpecChangeSchema = z
  .discriminatedUnion('operation', [
    draft,
    z
      .object({
        ...target,
        operation: z.literal('delete'),
        removalReason: text.min(10).max(2000),
        migrationPath: text.min(10).max(2000),
      })
      .strict(),
    z
      .object({
        ...target,
        operation: z.literal('bind'),
        scenarioId,
        testCaseId: caseId,
        testFile,
        testFn: text.max(200),
      })
      .strict(),
    z.object({ ...target, operation: z.literal('unbind'), scenarioId, testCaseId: caseId }).strict(),
  ])
  .refine((v) =>
    'scenarios' in v
      ? new Set(v.scenarios.map((s) => s.id)).size === v.scenarios.length &&
        v.scenarios.every((s) => s.id.startsWith(v.requirementId + '.S') && !!s.testFile === !!s.testFn)
      : !('scenarioId' in v) || v.scenarioId.startsWith(v.requirementId + '.S'),
  );
export type SpecChange = z.infer<typeof SpecChangeSchema>;

// A complete report for one capability at the synchronized default-branch SHA.
export const SpecTestReportSchema = z
  .object({
    ...base,
    runAt: z.string().datetime(),
    results: z
      .array(z.object({ scenarioId, passed: z.boolean(), diagnostic: text.max(2000).optional() }).strict())
      .min(1)
      .max(1000),
  })
  .strict()
  .refine((v) => new Set(v.results.map((r) => r.scenarioId)).size === v.results.length);
export type SpecTestReport = z.infer<typeof SpecTestReportSchema>;
export interface SpecChangeView {
  id: string;
  workId: string;
  workKey?: string;
  title: string;
  changeDir: string;
  status: ChangeProposalStatus;
  updatedAt: string;
  request: SpecChange | null;
  layers: Pick<SpecLayerRecord, 'layer' | 'layerVersion' | 'prNumber' | 'prUrl' | 'status' | 'updatedAt'>[];
}

export interface SpecRepoChangeTask {
  taskId: string;
  text: string;
  done: boolean;
}
export interface SpecRepoChangeView {
  changeDir: string;
  title: string;
  tasks: SpecRepoChangeTask[];
  doneCount: number;
  totalCount: number;
  readyToArchive: boolean;
}
export const changeDirectorySchema = z.string().regex(/^(?!archive$)\w[\w.-]{0,159}$/);
export const changeFilePath = /^fasrun\/changes\/((?!archive\/)\w[\w.-]{0,159})\/(tasks\.md|meta\.yaml)$/;
export const currentSpecPath = /^fasrun\/specs\/(?:[\w.-]+\/)+spec\.md$/;

function metaTitle(text?: string) {
  if (!text) return;
  try {
    const data: unknown = parse(text, { maxAliasCount: 0 });
    if (data && typeof data === 'object' && 'title' in data && typeof data.title === 'string') return data.title.trim();
  } catch {
    /* Optional metadata must not hide a valid checklist. */
  }
}
export function repoChanges(files: Readonly<Record<string, string>>): SpecRepoChangeView[] {
  return Object.keys(files)
    .sort()
    .flatMap((path) => {
      const match = changeFilePath.exec(path);
      if (!match || match[2] !== 'tasks.md') return [];
      const changeDir = match[1]!;
      const markdown = files[path]!;
      const tasks = specTaskRows(markdown);
      const doneCount = tasks.filter((t) => t.done).length;
      const title =
        /^#[ \t]+(.+)$/m.exec(markdown)?.[1]?.trim() ||
        metaTitle(files['fasrun/changes/' + changeDir + '/meta.yaml']) ||
        changeDir;
      return [
        {
          changeDir,
          title,
          tasks,
          doneCount,
          totalCount: tasks.length,
          readyToArchive:
            tasks.length > 0 && doneCount === tasks.length && new Set(tasks.map((t) => t.taskId)).size === tasks.length,
        },
      ];
    });
}
export interface SpecLifecycle {
  repoChanges?: SpecRepoChangeView[];
  revision: string;
  changes: SpecChangeView[];
  reports: SpecTestReport[];
}
