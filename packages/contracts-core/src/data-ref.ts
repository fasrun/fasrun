// Immutable data references and data-flow trust/exclusion labels (SF-5 D-1, R-orchestration-005).
import { ErrorCodes, FasrunError } from './errors.js';

export type DataTrust = 'untrusted' | 'confirmed';

/** Metadata labels carried by immutable data objects and propagated across steps. */
export interface DataLabels {
  /** Origin of the data, e.g. "github:issue", "human:pr_review", "step:spec.draft". */
  source: string;
  /** Trust level; only human confirmation produces "confirmed". */
  trust: DataTrust;
  /** True when the content matches an organization's content exclusion policy. */
  excluded?: boolean;
  /** Allowed outbound channels / scopes that may read this data object. */
  readScope?: readonly string[];
  /** Optional additional deterministic metadata tags. */
  tags?: Readonly<Record<string, string>>;
}

export interface ParsedDataRef {
  plugin: string;
  kind: string;
  id: string;
  version: string;
}

export const DATA_REF_PATTERN =
  /^ref:\/\/([a-z][a-z0-9_-]*)\/([a-z][a-z0-9_.-]*)\/([A-Za-z0-9_.-]+)@([a-f0-9]{16,64})$/;

/** Checks whether `value` matches `ref://<plugin>/<kind>/<id>@<version>`. */
export function isDataRef(value: unknown): value is string {
  return typeof value === 'string' && DATA_REF_PATTERN.test(value);
}

/** Parses `ref://<plugin>/<kind>/<id>@<version>` into structured parts. */
export function parseDataRef(ref: string): ParsedDataRef {
  const match = DATA_REF_PATTERN.exec(ref);
  if (!match) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid data reference "${ref}"`, { ref });
  }
  return {
    plugin: match[1] ?? '',
    kind: match[2] ?? '',
    id: match[3] ?? '',
    version: match[4] ?? '',
  };
}

/** Formats structured data reference parts into `ref://<plugin>/<kind>/<id>@<version>`. */
export function formatDataRef(parts: ParsedDataRef): string {
  const formatted = `ref://${parts.plugin}/${parts.kind}/${parts.id}@${parts.version}`;
  if (!DATA_REF_PATTERN.test(formatted)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid data reference components`, { parts });
  }
  return formatted;
}

/** Recursively produces canonical JSON with lexicographically sorted keys for deterministic hashing. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Canonicalizes data labels so identical label semantics always produce the exact same string. */
export function canonicalizeLabels(labels: DataLabels): string {
  const normalized: Record<string, unknown> = {
    source: labels.source,
    trust: labels.trust,
    excluded: Boolean(labels.excluded),
  };
  if (labels.readScope && labels.readScope.length > 0) {
    normalized.readScope = [...new Set(labels.readScope)].sort();
  }
  if (labels.tags && Object.keys(labels.tags).length > 0) {
    normalized.tags = labels.tags;
  }
  return canonicalJson(normalized);
}

// Pure FIPS 180-4 SHA-256 so contracts-core stays runtime-agnostic (Node, browser, Wasm).
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
]);

/** Synchronous SHA-256 hex digest over arbitrary bytes. */
export function sha256Hex(data: Uint8Array): string {
  const bitLen = BigInt(data.length) * 8n;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setBigUint64(paddedLen - 8, bitLen, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

/**
 * Computes the content+label version hash for an immutable data object (R-orchestration-005.S1):
 * identical content with different labels always yields a different version.
 */
export function computeDataRefVersion(content: Uint8Array | string, labels: DataLabels): string {
  const encoder = new TextEncoder();
  const contentBytes = typeof content === 'string' ? encoder.encode(content) : content;
  const labelBytes = encoder.encode(canonicalizeLabels(labels));
  const combined = new Uint8Array(contentBytes.length + 1 + labelBytes.length);
  combined.set(contentBytes, 0);
  combined[contentBytes.length] = 0;
  combined.set(labelBytes, contentBytes.length + 1);
  return sha256Hex(combined);
}

/** Computes the output trust/exclusion labels when a step consumes `inputs` (R-orchestration-005). */
export function propagateLabels(inputs: readonly DataLabels[], outputSource: string): DataLabels {
  const hasUntrusted = inputs.some((label) => label.trust !== 'confirmed');
  const hasExcluded = inputs.some((label) => Boolean(label.excluded));
  const scopes = inputs.map((l) => l.readScope).filter((s): s is readonly string[] => Array.isArray(s) && s.length > 0);
  let readScope: string[] | undefined;
  if (scopes.length > 0) {
    let intersected = new Set(scopes[0]);
    for (let i = 1; i < scopes.length; i++) {
      const next = new Set(scopes[i]);
      intersected = new Set([...intersected].filter((x) => next.has(x)));
    }
    readScope = [...intersected].sort();
  }
  const result: DataLabels = {
    source: outputSource,
    trust: hasUntrusted ? 'untrusted' : 'confirmed',
  };
  if (hasExcluded) result.excluded = true;
  if (readScope) result.readScope = readScope;
  return result;
}
