// Official Example 2: Independent Container Custom External Check (SF-9 T002, D-2, R-platform-024.S1).
export interface ExternalCheckInput {
  readonly repo: string;
  readonly commitSha: string;
  readonly changedFiles: readonly string[];
}

export interface ExternalCheckResult {
  readonly checkName: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly summary: string;
  readonly detailsUrl: string;
}

export function evaluateCheck(input: ExternalCheckInput): ExternalCheckResult {
  const hasForbiddenSecretFile = input.changedFiles.some((f) => f.endsWith('.pem') || f.endsWith('.key'));
  if (hasForbiddenSecretFile) {
    return {
      checkName: 'example-check-container.compliance',
      status: 'fail',
      summary: `Blocked private key artifact in ${input.repo}@${input.commitSha.slice(0, 7)}`,
      detailsUrl: `https://compliance.xinghe.test/runs/${input.commitSha}`,
    };
  }
  return {
    checkName: 'example-check-container.compliance',
    status: 'pass',
    summary: `All ${String(input.changedFiles.length)} files passed compliance scan`,
    detailsUrl: `https://compliance.xinghe.test/runs/${input.commitSha}`,
  };
}
