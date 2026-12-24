import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { it, expect } from 'vitest';
it('never displays ULID tails in plugin or portal UI', () => {
  const cwd = fileURLToPath(new URL('../../..', import.meta.url));
  const files = globSync(['plugins/*/*-web/src/**/*.{ts,tsx}', 'apps/fasrun-portal-web/src/**/*.{ts,tsx}'], { cwd });
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((file) => /\.slice\(\s*-(?:6|8)\s*\)/.test(readFileSync(join(cwd, file), 'utf8')))).toEqual([]);
});
