// Dynamic Content-Security-Policy builder enforcing declared external origins for frontend plugins (SF-7 T001, D-1, R-platform-019.S2, TC-PLG-008).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { FrontendPluginManifest } from '@fasrun/frontend-plugin-api';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Validates and canonicalizes a single external origin declared by a frontend plugin manifest. */
export function normalizeDeclaredOrigin(rawOrigin: string): string {
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed.includes('*') || /\s/.test(trimmed)) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid external origin declaration: "${rawOrigin}"`, {
      problemCode: 'frontend.invalid_csp_origin',
      origin: rawOrigin,
    });
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Malformed external origin URL: "${rawOrigin}"`, {
      problemCode: 'frontend.invalid_csp_origin',
      origin: rawOrigin,
    });
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname);
  if (!isHttps && !isLocalHttp) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      `External origin "${rawOrigin}" must use https:// (or loopback http:// for local development)`,
      { problemCode: 'frontend.insecure_csp_origin', origin: rawOrigin },
    );
  }
  return parsed.origin;
}

/**
 * Builds a strict Content-Security-Policy header for FASRUN-PORTAL-WEB allowing only `'self'`
 * plus explicitly declared external origins from approved frontend plugin manifests.
 */
export function buildPortalCspHeader(
  plugins: readonly FrontendPluginManifest[],
  options?: { readonly extraOrigins?: readonly string[] },
): string {
  const originSet = new Set<string>();
  for (const plugin of plugins) {
    for (const raw of plugin.externalOrigins ?? []) {
      originSet.add(normalizeDeclaredOrigin(raw));
    }
  }
  for (const raw of options?.extraOrigins ?? []) {
    if (raw.trim().length > 0) {
      originSet.add(normalizeDeclaredOrigin(raw));
    }
  }
  const declared = [...originSet].sort();
  const connectSources = ["'self'", ...declared].join(' ');
  const imgSources = ["'self'", 'data:', ...declared].join(' ');

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSources}`,
    `connect-src ${connectSources}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Evaluates whether a target external URL's origin is allowed by the `connect-src` directive of a portal CSP header. */
export function isOriginAllowedByCsp(
  cspHeader: string,
  targetUrl: string,
  selfOrigin = 'http://127.0.0.1:7013',
): boolean {
  let targetOrigin: string;
  try {
    targetOrigin = new URL(targetUrl).origin;
  } catch {
    return false;
  }
  const directives = new Map<string, string[]>();
  for (const part of cspHeader.split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      directives.set(tokens[0]!, tokens.slice(1));
    }
  }
  const sources = directives.get('connect-src') ?? directives.get('default-src') ?? [];
  for (const src of sources) {
    if (src === "'self'" && targetOrigin === new URL(selfOrigin).origin) return true;
    if (src === targetOrigin) return true;
  }
  return false;
}
