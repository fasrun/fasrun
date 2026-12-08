// Programmable planner agent stub recording every input to prove zero untrusted-content leakage (SF-5 T002, D-16).
export interface PlannerStubCall {
  readonly callIndex: number;
  readonly input: unknown;
  readonly timestamp: string;
}

export interface PlannerStubOptions<TInput = unknown, TOutput = unknown> {
  readonly defaultHandler?: (input: TInput, callIndex: number) => Promise<TOutput> | TOutput;
}

export interface PlannerStub<TInput = unknown, TOutput = unknown> {
  readonly calls: readonly PlannerStubCall[];
  readonly callCount: number;
  plan(input: TInput): Promise<TOutput>;
  enqueueResponse(response: TOutput): void;
  setHandler(handler: (input: TInput, callIndex: number) => Promise<TOutput> | TOutput): void;
  /**
   * Walks every recorded input snapshot and throws if any object carries `trust: 'untrusted'`
   * or if any forbidden injection marker string appears anywhere in the serialized inputs.
   */
  assertNoUntrustedInput(forbiddenSubstrings?: readonly string[]): void;
  reset(): void;
}

function walkForUntrusted(value: unknown, path: string, seen = new WeakSet<object>()): string | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = walkForUntrusted(value[i], `${path}[${i}]`, seen);
      if (found) return found;
    }
    return undefined;
  }

  const record = value as Record<string, unknown>;
  if (record.trust === 'untrusted') {
    return `Found untrusted object at ${path}`;
  }
  for (const [k, v] of Object.entries(record)) {
    const found = walkForUntrusted(v, `${path}.${k}`, seen);
    if (found) return found;
  }
  return undefined;
}

export function createPlannerStub<TInput = unknown, TOutput = unknown>(
  options: PlannerStubOptions<TInput, TOutput> = {},
): PlannerStub<TInput, TOutput> {
  const calls: PlannerStubCall[] = [];
  const queue: TOutput[] = [];
  let handler: (input: TInput, callIndex: number) => Promise<TOutput> | TOutput =
    options.defaultHandler ??
    ((_input, idx) =>
      ({
        version: 1,
        steps: [
          {
            id: `step_${idx}_1`,
            kind: 'system',
            catalogKey: 'noop',
            catalogVersion: '1.0.0',
            dependsOn: [],
          },
        ],
      }) as TOutput);

  return {
    calls,
    get callCount() {
      return calls.length;
    },

    async plan(input: TInput): Promise<TOutput> {
      const callIndex = calls.length;
      const snapshot: unknown = structuredClone(input);
      calls.push({ callIndex, input: snapshot, timestamp: new Date().toISOString() });
      if (queue.length > 0) {
        return queue.shift() as TOutput;
      }
      return handler(input, callIndex);
    },

    enqueueResponse(response: TOutput) {
      queue.push(response);
    },

    setHandler(next) {
      handler = next;
    },

    assertNoUntrustedInput(forbiddenSubstrings: readonly string[] = []) {
      for (const call of calls) {
        const untrustedViolation = walkForUntrusted(call.input, `calls[${call.callIndex}].input`);
        if (untrustedViolation) {
          throw new Error(`Planner input isolation violated: ${untrustedViolation}`);
        }
        if (forbiddenSubstrings.length > 0) {
          const serialized = JSON.stringify(call.input);
          for (const marker of forbiddenSubstrings) {
            if (serialized.includes(marker)) {
              throw new Error(
                `Planner input isolation violated: call #${call.callIndex} contains forbidden marker "${marker}"`,
              );
            }
          }
        }
      }
    },

    reset() {
      calls.length = 0;
      queue.length = 0;
    },
  };
}
