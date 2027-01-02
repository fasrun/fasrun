import { readFileSync, realpathSync, readdirSync, lstatSync, readlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

const root = resolve(import.meta.dirname, '../../..');
const skill = join(root, 'skills/fasrun-ui-guard');
const read = (file: string) => readFileSync(join(skill, file), 'utf8');
const main = read('SKILL.md');
const ref = (file: string) => read('references/' + file + '.md');

it('publishes a single discoverable Skill with valid YAML and a portable symlink', () => {
  const yaml = /^---\n([\s\S]+?)\n---\n/.exec(main)?.[1];
  expect(parse(yaml ?? '')).toMatchObject({
    name: 'fasrun-ui-guard',
    description: expect.any(String) as unknown,
    metadata: { version: '1.1.1' },
  });
  const alias = join(root, '.agents/skills/fasrun-ui-guard');
  expect(lstatSync(alias).isSymbolicLink()).toBe(true);
  expect(readlinkSync(alias)).toBe('../../skills/fasrun-ui-guard');
  expect(realpathSync(alias)).toBe(realpathSync(skill));
  for (const entry of ['CLAUDE.md', 'skills/fasrun-plugin/SKILL.md'])
    expect(readFileSync(join(root, entry), 'utf8')).toContain('skills/fasrun-ui-guard/SKILL.md');
});
it('keeps fenced examples balanced including inner fences shorter than the opener', () => {
  const references = readdirSync(join(skill, 'references'));
  expect(references).toHaveLength(6);
  for (const doc of [main, ...references.map((f) => read('references/' + f))]) {
    let open = '';
    for (const line of doc.split('\n')) {
      const fence = /^ {0,3}([`~]{3,})(.*)$/.exec(line);
      if (!fence) continue;
      const marker = fence[1]!;
      if (!open) open = marker;
      else if (marker.startsWith(open) && !fence[2]!.trim()) open = '';
    }
    expect(open).toBe('');
  }
});
it('retains authority, eight authorization rows and mandatory delivery references', () => {
  for (const word of [
    'Authority Hierarchy',
    'Scope & Authorization',
    'Failure Handling',
    '不得重复询问',
    '并行工作区',
    'mode-d-verification.md',
    'mode-b-component.md',
    'PRE_EXISTING',
    'RESOLVED',
    'UNKNOWN',
    'NEW',
    '新增私造组件',
    'CSS 污染增量',
    'mergeBaseSha',
    '最终退出码',
  ])
    expect(main).toContain(word);
  expect(main.match(/^\| \d \|/gm)).toHaveLength(6);
  expect(main.split('Scope & Authorization')[1]?.split('## Mode routing')[0]?.match(/^\|/gm)).toHaveLength(10);
  expect(main).toMatch(/Mode A\/B\/C.*必须加载.*mode-d-verification/);
  expect(main).toMatch(/Mode C.*API.*额外加载.*mode-b-component/);
  for (const label of [
    'Token 同步',
    '设计 Token 检查',
    '样式门禁',
    'CSS 隔离审计',
    'ESLint',
    'Typecheck',
    'Format',
    'Unit Test',
    'Production Build',
    'CSS Bundle Scan',
    'Visual Regression',
  ])
    expect(main).toContain('\n' + label + ' ');
  expect(main).not.toContain('<0>');
});
it('keeps selector, contrast, convergence and verification requirements executable', () => {
  for (const [file, words] of Object.entries({
    'mode-a-page': [
      'Selector Isolation',
      '@layer fasrun.page',
      'z-index >= 10',
      '非整数像素',
      '自定义字重',
      '@keyframes',
      ':global()',
      ':has()',
      '--fr-',
      '--fasrun-',
      '<style>',
    ],
    'mode-b-component': [
      'L1',
      'L2',
      'L3 颜色 Token 必测',
      '4.5:1',
      '3:1',
      'overrideBrowserslist',
      '@scope',
      '只记不擅改',
    ],
    'mode-c-convergence': ['mode-b-component.md', 'AST', '/specimen', 'D3'],
    'mode-d-verification': [
      'lint:styles',
      'D3 ⊃ D2 ⊃ D1',
      'max(requestedTier, detectedMinimumTier, ciMinimumTier)',
      'ERROR > FAIL > BLOCKED > PASS',
      'worktree|index|head|all',
    ],
    'component-contract': ['NumberInput', 'UserAvatar', 'Modal', 'SlideOverDrawer'],
    'acceptance-tests': ['72 用例', 'Agent Task Status', 'Audit CLI Status', 'exitCode: null'],
  }))
    for (const word of words) expect(ref(file), file).toContain(word);
  for (const file of ['mode-a-page', 'mode-c-convergence']) expect(ref(file).match(/^\d\. /gm)).toHaveLength(7);
  expect([...ref('acceptance-tests').matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]))).toEqual(
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
});
