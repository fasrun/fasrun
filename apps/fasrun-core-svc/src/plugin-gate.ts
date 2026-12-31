import { CONNECT_INTERNAL_TOKEN_HEADER } from '@fasrun/plugin-connect-backend';

export const qualityGateKey = 'fasrun.builtin.external-quality-gate';
export type EffectivePlugin = { values: Readonly<Record<string, unknown>>; domains: string[] };
type Check = {
  ok: boolean;
  status: 'pass' | 'warn' | 'fail';
  summary: string;
  latencyMs: number;
  detailsUrl?: string;
  code?: string;
};
export async function evaluatePluginGate(
  gateway: string | undefined,
  token: string | undefined,
  orgId: string,
  plugin: EffectivePlugin,
  workContext?: { workId: string; repo: string; prNumber: number; commitSha: string },
): Promise<Check> {
  const start = Date.now();
  const failure = (summary: string, code?: string): Check => ({
    ok: false,
    status: 'fail',
    summary,
    latencyMs: Date.now() - start,
    ...(code ? { code } : {}),
  });
  const { endpointUrl, apiTokenRef, minQualityGrade, timeoutSeconds } = plugin.values;
  if (!endpointUrl || !apiTokenRef) return failure('请先配置门禁地址与网关凭据引用', 'connect.plugin_secret_not_found');
  if (!gateway || !token) return failure('接入网关不可用');
  const signal = AbortSignal.timeout(
    (typeof timeoutSeconds === 'number' && timeoutSeconds <= 120 && timeoutSeconds >= 1 ? timeoutSeconds : 60) * 1000 +
      2000,
  );
  try {
    const response = await fetch(new URL('/internal/connect/v1/plugins/quality-gate/evaluate', gateway), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CONNECT_INTERNAL_TOKEN_HEADER]: token },
      body: JSON.stringify({
        orgId,
        endpointUrl,
        apiTokenRef,
        minQualityGrade,
        timeoutSeconds,
        allowedDomains: plugin.domains,
        dryRun: !workContext,
        workContext,
      }),
      signal,
      redirect: 'error',
    });
    const value = (await response.json()) as Check;
    if (response.status === 422)
      return value.code === 'connect.plugin_secret_not_found'
        ? failure('未找到已启用的网关凭据', value.code)
        : failure('门禁地址、域名授权或参数无效', 'connect.plugin_endpoint_denied');
    if (!response.ok || !['pass', 'fail', 'warn'].includes(value.status) || typeof value.summary !== 'string')
      return failure('门禁响应无效');
    return value;
  } catch {
    return failure(signal.aborted ? '外部质量门禁超时' : '接入网关连接失败');
  }
}
