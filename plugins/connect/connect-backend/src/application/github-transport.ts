import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

// Never attach a raw fetch/child-process error, URL, response body or auth header to diagnostics.
export const unavailableProblem = {
  code: 'connect.github_unavailable',
  detail: '连接 GitHub 超时或网络波动，请稍后重试。',
} as const;

export class GithubUnavailable extends FasrunError {
  readonly statusCode = 503;
  override readonly code = unavailableProblem.code;
  constructor(
    readonly diagnostic:
      | 'Git timeout'
      | 'Git transport failure'
      | 'Connect transport failure'
      | 'GitHub gateway unavailable'
      | 'GitHub request timeout'
      | 'GitHub connection interrupted'
      | 'GitHub fetch failed'
      | `GitHub HTTP ${number}`,
    readonly retryable = true,
  ) {
    super(ErrorCodes.UPSTREAM_UNAVAILABLE, unavailableProblem.detail, {
      status: 503,
      problemCode: unavailableProblem.code,
    });
  }
}

export async function retryRead<T>(delays: readonly number[], run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const delay = delays[attempt];
      if (!(error instanceof GithubUnavailable) || !error.retryable || delay === undefined) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
}
