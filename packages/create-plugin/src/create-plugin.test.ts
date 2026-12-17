// Scaffold regression tests for `npx @fasrun/create-plugin` against independent version-controlled fixture
// (SF-9 T002, D-2, R-platform-024.S1, TC-PLATFORM-057).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCreatePluginCli } from './index.js';

const FIXTURE_DIR = resolve(import.meta.dirname, '../test/fixtures/expected-wasm-plugin');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function walkFiles(root: string, base = root): string[] {
  return readdirSync(root, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? walkFiles(join(root, entry.name), base) : [relative(base, join(root, entry.name))],
    )
    .sort((a, b) => a.localeCompare(b));
}

describe('TC-PLATFORM-057 @fasrun/create-plugin scaffold regression (R-platform-024.S1)', () => {
  it('generates exact files matching the independent version-controlled expected fixture including DEVELOP.md, AGENTS.md, and CI templates', () => {
    const work = mkdtempSync(join(tmpdir(), 'fasrun-create-plugin-'));
    tempDirs.push(work);
    const outDir = join(work, 'xinghe-ticket-sync');
    const lines: string[] = [];

    const exitCode = runCreatePluginCli(
      [
        'xinghe-ticket-sync',
        '--publisher',
        'xinghe-dev',
        '--mode',
        'wasm_sandbox',
        '--role',
        'backend-module',
        '--dir',
        outDir,
        '--json',
      ],
      { stdout: (line) => lines.push(line) },
    );
    expect(exitCode).toBe(0);

    const expectedFiles = walkFiles(FIXTURE_DIR);
    const actualFiles = walkFiles(outDir);
    expect(actualFiles).toEqual(expectedFiles);
    expect(actualFiles).toEqual(
      expect.arrayContaining([
        'DEVELOP.md',
        'AGENTS.md',
        '.github/workflows/ci.yml',
        '.gitlab-ci.yml',
        'fasrun-plugin.json',
        'LICENSE',
        'src/plugin.contract.test.ts',
      ]),
    );

    for (const rel of expectedFiles) {
      expect(readFileSync(join(outDir, rel), 'utf8'), rel).toBe(readFileSync(join(FIXTURE_DIR, rel), 'utf8'));
    }

    // Re-running on existing plugin directory fails cleanly with exit code 2
    expect(runCreatePluginCli(['xinghe-ticket-sync', '--dir', outDir, '--json'], { stdout: () => undefined })).toBe(2);
  });

  it('supports container mode (with non-root Dockerfile) and web-module mode', () => {
    const work = mkdtempSync(join(tmpdir(), 'fasrun-create-plugin-modes-'));
    tempDirs.push(work);

    const containerDir = join(work, 'acme-check');
    expect(
      runCreatePluginCli(
        [
          'acme-check',
          '--publisher',
          'acme-dev',
          '--mode',
          'container',
          '--role',
          'backend-module',
          '--dir',
          containerDir,
        ],
        { stdout: () => undefined },
      ),
    ).toBe(0);
    const containerFiles = walkFiles(containerDir);
    expect(containerFiles).toContain('Dockerfile');
    expect(readFileSync(join(containerDir, 'Dockerfile'), 'utf8')).toContain('USER 10001:10001');

    const webDir = join(work, 'acme-card');
    expect(
      runCreatePluginCli(
        ['acme-card', '--publisher', 'acme-dev', '--mode', 'in_process', '--role', 'web-module', '--dir', webDir],
        { stdout: () => undefined },
      ),
    ).toBe(0);
    expect(readFileSync(join(webDir, 'src/index.ts'), 'utf8')).toContain('renderCard');
  });
});
