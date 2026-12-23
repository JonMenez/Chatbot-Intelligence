const DEFAULT_DEV_ORIGINS = Object.freeze([
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
]);

/**
 * Parses the CORS_ORIGINS env var into an array of allowed origins for Express' `cors` middleware.
 *
 * - undefined / null / '' / whitespace-only -> local development origins (silently)
 * - comma-separated origins                 -> trimmed unique origins (trailing slashes stripped)
 * - '*' entries                             -> rejected with a warning (never allowed)
 * - non-empty value yielding no origins     -> [] (fail closed: reject all cross-origin requests)
 *
 * @param {string|undefined} value - Raw CORS_ORIGINS env var value
 * @returns {string[]}
 */
function parseCorsOrigins(value) {
  if (value === undefined || value === null) {
    return [...DEFAULT_DEV_ORIGINS];
  }

  const raw = String(value).trim();
  if (raw === '') {
    return [...DEFAULT_DEV_ORIGINS];
  }

  const origins = [];
  const seen = new Set();
  let sawWildcard = false;

  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed === '') {
      continue;
    }

    if (trimmed === '*') {
      if (!sawWildcard) {
        console.warn('[Config] ⚠️  Wildcard "*" is not allowed in CORS_ORIGINS and has been ignored.');
        sawWildcard = true;
      }
      continue;
    }

    const normalized = trimmed.replace(/\/+$/, '');
    if (normalized === '') {
      continue;
    }

    if (!seen.has(normalized)) {
      seen.add(normalized);
      origins.push(normalized);
    }
  }

  if (origins.length === 0 && !sawWildcard) {
    console.warn(`[Config] ⚠️  CORS_ORIGINS ("${value}") produced no valid origins; all cross-origin requests will be rejected.`);
  }

  return origins;
}

module.exports = {
  DEFAULT_DEV_ORIGINS,
  parseCorsOrigins,
};
