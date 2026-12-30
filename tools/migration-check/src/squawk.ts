// Step 1: Squawk SQL lint over plugin migrations (SF-1 T013, D-9, R-platform-009.S1).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { MigrationCheckIssue, PluginCheckTarget } from './types.js';

interface SquawkJsonIssue {
  file: string;
  line: number;
  column: number;
  level: string;
  message: string;
  rule_name: string;
  help?: string | null;
}

function resolveSquawkBin(): string {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('squawk-cli/package.json');
  const pkgDir = dirname(pkgPath);
  const manifest = JSON.parse(readFileSync(pkgPath, 'utf8')) as { bin?: string | Record<string, string> };
  const relBin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.squawk;
  if (relBin) {
    const resolved = resolve(pkgDir, relBin);
    if (existsSync(resolved)) return resolved;
  }
  throw new Error('Could not locate squawk binary from squawk-cli');
}

export interface RunSquawkOptions {
  readonly targets: readonly PluginCheckTarget[];
  readonly configPath: string;
  readonly repoRoot: string;
}

/** Runs squawk against all migration SQL files of every target and returns structured issues. */
export function runSquawkCheck(options: RunSquawkOptions): MigrationCheckIssue[] {
  const tempDirs: string[] = [];
  const files: Array<{ absPath: string; displayPath: string }> = [];

  try {
    for (const target of options.targets) {
      if (target.migrationsDir && existsSync(target.migrationsDir)) {
        const sqlFiles = readdirSync(target.migrationsDir)
          .filter((name) => name.endsWith('.sql'))
          .sort();
        for (const name of sqlFiles) {
          const absPath = join(target.migrationsDir, name);
          files.push({ absPath, displayPath: relative(options.repoRoot, absPath) });
        }
      } else if (target.migrations && target.migrations.length > 0) {
        const dir = mkdtempSync(join(tmpdir(), `fasrun-squawk-${target.schema}-`));
        tempDirs.push(dir);
        for (const script of target.migrations) {
          const absPath = join(dir, script.filename);
          writeFileSync(absPath, script.sql, 'utf8');
          files.push({ absPath, displayPath: `${target.schema}/${script.filename}` });
        }
      }
    }

    if (files.length === 0) return [];

    const displayByAbs = new Map(files.map((f) => [f.absPath, f.displayPath]));
    const squawkBin = resolveSquawkBin();
    const result = spawnSync(
      squawkBin,
      ['-c', options.configPath, '--reporter', 'json', ...files.map((f) => f.absPath)],
      { encoding: 'utf8' },
    );

    if (result.error) {
      return [
        {
          step: 'squawk',
          rule: 'squawk/exec-error',
          message: `Failed to execute squawk: ${result.error.message}`,
        },
      ];
    }

    const stdout = result.stdout.trim();
    if (!stdout) {
      if (result.status && result.status !== 0) {
        return [
          {
            step: 'squawk',
            rule: 'squawk/error',
            message: result.stderr.trim() || `squawk exited with status ${result.status}`,
          },
        ];
      }
      return [];
    }

    let parsed: SquawkJsonIssue[];
    try {
      parsed = JSON.parse(stdout) as SquawkJsonIssue[];
    } catch {
      return [
        {
          step: 'squawk',
          rule: 'squawk/parse-error',
          message: `Unexpected squawk output: ${stdout.slice(0, 400)}`,
        },
      ];
    }

    // Released DDL is checksum-locked. Keep historical diagnostics visible only for
    // the exact reviewed SQL, line and rule. New migrations must still validate in stages.
    const historical = new Map<string, Set<string>>();
    function pin(filename: string, checksum: string, warnings: string[]) {
      const file = files.find((f) => f.displayPath === 'plugins/identity/identity-backend/migrations/' + filename);
      if (file && createHash('sha256').update(readFileSync(file.absPath)).digest('hex') === checksum)
        historical.set(file.absPath, new Set(warnings));
    }
    pin('0015_team_departments.sql', '8cb4b493eec9b663097e0e2bfebc5bde196585a52de06edf47d51e03133833c9', [
      '0:require-concurrent-index-creation',
      '23:constraint-missing-not-valid',
      '23:adding-foreign-key-constraint',
    ]);
    // 0027 added the CHECK with a new DEFAULT false column. Existing rows satisfy
    // it by construction, but PostgreSQL can scan the table while holding the lock.
    pin('0027_member_suspension.sql', '88598b3dce6c40b037db2912f138f9876910e808426bf9bdaffd2866c7c06f94', [
      '2:constraint-missing-not-valid',
    ]);
    return parsed
      .filter((issue) => {
        const key = issue.line + ':' + issue.rule_name;
        if (!historical.get(issue.file)?.delete(key)) return true;
        process.stderr.write(
          'migration-check: historical warning ' +
            displayByAbs.get(issue.file) +
            ':' +
            key +
            ' — ' +
            issue.message +
            '\n',
        );
        return false;
      })
      .map((item) => {
        const displayFile = displayByAbs.get(item.file) ?? item.file;
        const lineSuffix = item.line > 0 ? `:${item.line}` : '';
        return {
          step: 'squawk',
          rule: item.rule_name,
          file: displayFile,
          message: `${displayFile}${lineSuffix}: ${item.message}${item.help ? ` (${item.help})` : ''}`,
        };
      });
  } finally {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
