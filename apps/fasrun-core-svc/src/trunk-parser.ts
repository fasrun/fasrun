import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { CodeMapSymbol } from '@fasrun/plugin-knowledge-common';

// Never pass the service environment, repository paths as arguments, or source in diagnostics.
export function parseTrunk(files: Record<string, string>): Promise<Record<string, CodeMapSymbol[]>> {
  const binary =
    process.env.FASRUN_TRUNK_PARSER ??
    fileURLToPath(new URL('../../../tools/trunk-parser/target/debug/fasrun-trunk-parser', import.meta.url));
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(new FasrunError(ErrorCodes.CONFIG_INVALID, '主干解析器不可用，请检查 tree-sitter 工具或仓库文件大小。'));
    const proc = execFile(
      binary,
      [],
      { env: {}, timeout: 60000, maxBuffer: 32000000, encoding: 'utf8' },
      (error, stdout) => {
        if (error) return fail();
        try {
          const symbols = JSON.parse(stdout) as Record<string, CodeMapSymbol[]>;
          if (!Object.keys(files).every((path) => Array.isArray(symbols[path]))) return fail();
          resolve(symbols);
        } catch {
          fail();
        }
      },
    );
    proc.stdin?.on('error', fail).end(JSON.stringify(files));
  });
}
