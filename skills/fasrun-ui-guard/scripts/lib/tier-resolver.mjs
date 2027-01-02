const order = ['d1', 'd2', 'd3'];
const high =
  /^(?:skills\/fasrun-ui-guard\/(?:scripts\/|references\/mode-d-verification\.md$|SKILL\.md$)|tools\/(?:[^/]+-ratchet\.json$|scripts\/|eslint-(?:plugin-fasrun|config)\/)|eslint\.config\.js$|\.github\/workflows\/|Fasfile$|packages\/ui\/src\/token-source\.ts$)/;
export function resolveTier(requestedTier, paths, env = process.env) {
  const triggers = paths.filter((p) => high.test(p));
  const detectedMinimumTier = triggers.length
    ? 'd3'
    : paths.some((p) => p.startsWith('packages/ui/src/'))
      ? 'd2'
      : 'd1';
  const ciMinimumTier = env.UI_GUARD_CI_MIN_TIER?.toLowerCase() || (env.CI === 'true' ? 'd3' : 'd1');
  const levels = [requestedTier, detectedMinimumTier, ciMinimumTier].map((t) => order.indexOf(t));
  if (levels.includes(-1)) throw new Error('Invalid verification tier');
  return { requestedTier, detectedMinimumTier, ciMinimumTier, effectiveTier: order[Math.max(...levels)], triggers };
}
