// Model gateway stub recording outbound prompts & labels to assert content-exclusion enforcement (SF-5 T002, D-16).
export interface ModelGatewayRequest {
  readonly provider: string;
  readonly model: string;
  readonly prompt: string;
  readonly labels?: ReadonlyArray<{ source: string; trust: string; excluded?: boolean }>;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ModelGatewayResponse {
  readonly content: string;
  readonly usage: { readonly inputTokens: number; readonly outputTokens: number };
}

export interface ModelGatewayRecordedRequest extends ModelGatewayRequest {
  readonly timestamp: string;
}

export interface ModelGatewayStub {
  readonly requests: readonly ModelGatewayRecordedRequest[];
  enqueueResponse(response: ModelGatewayResponse | Error): void;
  setDelayMs(delayMs: number): void;
  invoke(request: ModelGatewayRequest): Promise<ModelGatewayResponse>;
  /** Throws if any recorded request carried `excluded: true` labels or forbidden content markers. */
  assertNoExcludedDataSent(forbiddenMarkers?: readonly string[]): void;
  reset(): void;
}

export function createModelGatewayStub(): ModelGatewayStub {
  const requests: ModelGatewayRecordedRequest[] = [];
  const queue: Array<ModelGatewayResponse | Error> = [];
  let delayMs = 0;

  return {
    requests,

    enqueueResponse(item) {
      queue.push(item);
    },

    setDelayMs(ms) {
      delayMs = ms;
    },

    async invoke(request): Promise<ModelGatewayResponse> {
      requests.push({ ...structuredClone(request), timestamp: new Date().toISOString() });
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      if (queue.length > 0) {
        const next = queue.shift()!;
        if (next instanceof Error) throw next;
        return next;
      }
      return {
        content: `stub-response:${request.model}`,
        usage: { inputTokens: Math.max(1, Math.ceil(request.prompt.length / 4)), outputTokens: 16 },
      };
    },

    assertNoExcludedDataSent(forbiddenMarkers: readonly string[] = []) {
      for (const req of requests) {
        if (req.labels?.some((l) => l.excluded === true)) {
          throw new Error(`Model gateway received content-excluded data for provider "${req.provider}"`);
        }
        for (const marker of forbiddenMarkers) {
          if (req.prompt.includes(marker)) {
            throw new Error(`Model gateway prompt leaked excluded content marker "${marker}"`);
          }
        }
      }
    },

    reset() {
      requests.length = 0;
      queue.length = 0;
      delayMs = 0;
    },
  };
}
