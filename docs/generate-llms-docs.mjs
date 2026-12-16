#!/usr/bin/env node
// Deterministic generator for versioned docs/llms.txt and docs/llms-full.txt (SF-8 T008, D-8, R-entry-007.S2).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDocsService } from '../plugins/entry/entry-backend/dist/index.mjs';

const docsDir = dirname(fileURLToPath(import.meta.url));
const docsService = createDocsService();
const artifacts = docsService.generateLlmsArtifacts();

writeFileSync(join(docsDir, 'llms.txt'), artifacts.llmsTxt, 'utf8');
writeFileSync(join(docsDir, 'llms-full.txt'), artifacts.llmsFullTxt, 'utf8');

process.stdout.write(
  `Generated docs/llms.txt (${String(artifacts.llmsTxt.length)} bytes) and docs/llms-full.txt (${String(artifacts.llmsFullTxt.length)} bytes) for version ${artifacts.version}\n`,
);
