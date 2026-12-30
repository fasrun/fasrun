// FASRUN-DEV-CLI entry (SF-1 D-10): oclif with explicitly listed commands, plus --version and error handling
// for problems found before a command runs.
import { readFileSync } from 'node:fs';
import { flush, run } from '@oclif/core';
import AdminResetPassword from './commands/admin-reset-password.js';
import Check from './commands/check.js';
import Init from './commands/init.js';
import Login from './commands/login.js';
import Migrate from './commands/migrate.js';
import NodeUpgrade from './commands/node-upgrade.js';
import NodeService from './commands/node-service.js';
import NodeJoin from './commands/node-join.js';
import PluginAdd from './commands/plugin-add.js';
import PluginBuild from './commands/plugin-build.js';
import PluginDev from './commands/plugin-dev.js';
import PluginNew from './commands/plugin-new.js';
import PluginPublish from './commands/plugin-publish.js';
import PluginTest from './commands/plugin-test.js';
import Seed from './commands/seed.js';
import Setup from './commands/setup.js';
import Startup from './commands/startup.js';
import SpecArchive from './commands/spec-archive.js';
import SpecValidate from './commands/spec-validate.js';
import TodoAnswer from './commands/todo-answer.js';
import Todo from './commands/todo.js';
import WorkStart from './commands/work-start.js';
import WorkStatus from './commands/work-status.js';
import { CliError, describeFailure, ExitCode, failureEnvelope } from './errors.js';

export const COMMANDS = {
  'admin:reset-password': AdminResetPassword,
  check: Check,
  init: Init,
  login: Login,
  migrate: Migrate,
  'node:join': NodeJoin,
  'node:upgrade': NodeUpgrade,
  upgrade: NodeUpgrade,
  'node:service': NodeService,
  'plugin:add': PluginAdd,
  'plugin:build': PluginBuild,
  'plugin:dev': PluginDev,
  'plugin:new': PluginNew,
  'plugin:publish': PluginPublish,
  'plugin:test': PluginTest,
  seed: Seed,
  setup: Setup,
  startup: Startup,
  'spec:archive': SpecArchive,
  'spec:validate': SpecValidate,
  todo: Todo,
  'todo:answer': TodoAnswer,
  'work:start': WorkStart,
  'work:status': WorkStatus,
};

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/** Runs the command line and returns the exit code; secret prompts are limited to interactive terminals. */
export async function main(argv: readonly string[]): Promise<number> {
  const json = argv.includes('--json');
  if (argv.includes('--version') || (argv.length === 1 && argv[0] === '-v')) {
    process.stdout.write(
      json ? `${JSON.stringify({ ok: true, command: 'version', result: { version } })}\n` : `fasrun ${version}\n`,
    );
    return ExitCode.OK;
  }
  try {
    // Reject inline secrets before the argument parser can echo them in diagnostics.
    if (
      ['startup', 'admin', 'admin:reset-password'].includes(argv[0] ?? '') &&
      argv.some(
        (arg, i) =>
          /^--(?:admin-password=|(?:new-)?password(?:=|$))/.test(arg) ||
          (arg === '--admin-password' && argv[i + 1] && !argv[i + 1]?.startsWith('-')),
      )
    )
      throw new CliError('FASRUN_USAGE', '请通过终端隐藏输入或环境变量提供密码');
    await run([...argv], import.meta.url);
    await flush();
    return ExitCode.OK;
  } catch (error) {
    const exit = (error as { oclif?: { exit?: number }; constructor: { name: string } }) ?? {};
    // Commands report their own failures and end with an ExitError carrying the code.
    if (exit.constructor.name === 'ExitError') return exit.oclif?.exit ?? ExitCode.OTHER;
    const { exitCode, message } = describeFailure(error);
    if (json) process.stdout.write(`${JSON.stringify(failureEnvelope(argv[0] ?? '', error))}\n`);
    else process.stderr.write(`Error: ${message}\n`);
    return exitCode;
  }
}
