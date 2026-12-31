import { writeFileSync } from 'node:fs';
import { FASRUN_VARIABLES_CSS } from '../src/token-source.ts';

if (process.argv.includes('--stdout')) {
  process.stdout.write(FASRUN_VARIABLES_CSS);
} else {
  writeFileSync(new URL('../src/tokens.css', import.meta.url), FASRUN_VARIABLES_CSS);
}
