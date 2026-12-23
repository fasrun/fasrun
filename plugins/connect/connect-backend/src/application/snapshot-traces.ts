import { scanTestFileTraceability, type TestTraceEntry } from '@fasrun/plugin-spec-common';

interface BlobRef {
  path: string;
  sha: string;
  size: number;
}

// Only annotations leave the gateway. An incomplete scan must never be mistaken for zero coverage.
export function testBlobs(files: BlobRef[]) {
  return files.filter(
    ({ path }) =>
      !/(?:^|\/)(?:node_modules|vendor|dist|coverage|\.git|fasrun)(?:\/|$)/.test(path) &&
      /(?:^|\/)(?:tests?|__tests__|spec)\/|(?:^|\/)test_|(?:[._](?:test|spec)|Test[s]?)\./i.test(path) &&
      /\.(?:[cm]?[jt]sx?|py|go|java|kt|rb|rs|cs|cpp|c|php|swift|scala|feature|sh|vue|exs)$/i.test(path),
  );
}

export async function snapshotTraces(files: BlobRef[], read: (sha: string) => Promise<string>) {
  const tests = testBlobs(files);
  let bytes = 0;
  if (tests.length > 1000 || tests.some((f) => f.size > 1000000 || (bytes += f.size) > 16000000)) return undefined;
  const traces: TestTraceEntry[] = [];
  try {
    for (let i = 0; i < tests.length; i += 6) {
      const batch = await Promise.all(
        tests.slice(i, i + 6).map(async (file) => scanTestFileTraceability({ [file.path]: await read(file.sha) })),
      );
      for (const entries of batch) traces.push(...entries);
    }
    return traces;
  } catch {
    return undefined;
  }
}
