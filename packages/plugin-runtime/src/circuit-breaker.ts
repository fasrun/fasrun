import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
export interface CircuitOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  timeoutMs?: number;
  now?: () => number;
}
interface Circuit {
  failures: number;
  openedAt?: number;
  probing?: boolean;
}
export class PluginCircuitBreaker {
  private readonly circuits = new Map<string, Circuit>();
  private readonly now: () => number;
  constructor(private readonly options: CircuitOptions = {}) {
    this.now = options.now ?? Date.now;
    for (const value of [options.failureThreshold, options.cooldownMs, options.timeoutMs])
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 1))
        throw new RangeError('Invalid circuit limit');
  }
  getPluginHealth(name: string) {
    const item = this.circuits.get(name);
    const state =
      item?.openedAt === undefined
        ? 'closed'
        : this.now() - item.openedAt >= (this.options.cooldownMs ?? 30000)
          ? 'half_open'
          : 'open';
    return { state, failures: item?.failures ?? 0 } as const;
  }
  async invoke<T>(name: string, call: () => Promise<T>): Promise<T> {
    const item = this.circuits.get(name) ?? { failures: 0 };
    const { state } = this.getPluginHealth(name);
    if (state === 'open' || item.probing)
      throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '插件暂时不可用', { problemCode: 'plugin.circuit_open' });
    this.circuits.set(name, item);
    const probe = state === 'half_open';
    if (probe) item.probing = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '插件调用超时', { problemCode: 'plugin.timeout' })),
          this.options.timeoutMs ?? 30000,
        );
      });
      const result = await Promise.race([call(), timeout]);
      if (probe) this.circuits.delete(name);
      else if (item.openedAt === undefined) item.failures = 0;
      return result;
    } catch (error) {
      // A late completion from a previous closed generation must not reset a probe.
      if (probe || item.openedAt === undefined) {
        item.failures++;
        if (probe || item.failures >= (this.options.failureThreshold ?? 5)) item.openedAt = this.now();
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (probe) delete item.probing;
    }
  }
}
