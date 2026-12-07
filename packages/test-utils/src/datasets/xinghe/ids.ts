// Deterministic example-data ULID helpers for the Xinghe Tech dataset (SF-1 T017, D-15, R-platform-011).
// The 10-character ULID timestamp prefix is fixed to all zeros so every example record is both a valid
// prefixed ULID and cleanly identifiable for bulk cleanup.
import { isId } from '@fasrun/contracts-core';

export const XINGHE_ULID_TIME_PREFIX = '0000000000';
export const XINGHE_ID_PATTERN = /^[a-z][a-z0-9]*_0000000000[0-9A-HJKMNP-TV-Z]{16}$/;
export const XINGHE_TIMESTAMP = '2026-01-01T00:00:00.000Z';

/** Builds a deterministic, example-prefixed ULID from a category prefix and a 16-char Crockford Base32 suffix. */
export function xingheId(prefix: string, suffix16: string): string {
  const value = `${prefix}_${XINGHE_ULID_TIME_PREFIX}${suffix16}`;
  if (!XINGHE_ID_PATTERN.test(value) || !isId(prefix, value)) {
    throw new Error(`Invalid Xinghe example ID "${value}" for prefix "${prefix}"`);
  }
  return value;
}

/** Returns true when `value` carries the fixed Xinghe example ULID prefix (and optional category prefix). */
export function isXingheId(value: string, prefix?: string): boolean {
  if (!XINGHE_ID_PATTERN.test(value)) return false;
  return prefix ? isId(prefix, value) : true;
}
