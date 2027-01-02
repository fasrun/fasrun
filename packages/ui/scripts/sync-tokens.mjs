import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { FASRUN_VARIABLES_CSS } from '../src/token-source.ts';

// Node strips types on a clean checkout. Resolve the UI sources' NodeNext specifiers locally.
const src = new URL('../src/', import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(src.href) && specifier.startsWith('./') && specifier.endsWith('.js'))
      return next(specifier.slice(0, -3) + '.ts', context);
    return next(specifier, context);
  },
});
const { FASRUN_TOKENS_CSS } = await import('../src/tokens.ts');
hooks.deregister();
if (process.argv.includes('--stdout')) process.stdout.write(FASRUN_VARIABLES_CSS);
else
  for (const [name, content] of Object.entries({
    'tokens.css': FASRUN_VARIABLES_CSS,
    'styles.css': FASRUN_TOKENS_CSS + '\n',
  })) {
    const path = new URL(name, src);
    if (!process.argv.includes('--check')) writeFileSync(path, content);
    else if (readFileSync(path, 'utf8') !== content) {
      console.error(name + ' 与源码不同步，请运行 pnpm --filter @fasrun/ui sync:tokens');
      process.exitCode = 1;
    }
  }
