#!/usr/bin/env node
import { runCreatePluginCli } from '../dist/index.mjs';

const code = runCreatePluginCli(process.argv.slice(2));
process.exitCode = code;
