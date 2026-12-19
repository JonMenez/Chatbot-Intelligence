/**
 * Parses a rate limit "max requests per window" env var.
 *
 * Env vars are always strings, so the raw value must never be passed straight
 * to express-rate-limit. Only positive integers are accepted: rate limiting can
 * be tuned via env, but never disabled ('0' is treated as invalid).
 *
 * - undefined / null / ''           -> defaultValue (silently)
 * - positive integer string ('30')  -> Number
 * - anything else ('0', '-1', '1.5', '01', 'abc') -> defaultValue, with a warning
 *
 * @param {string|undefined} value - Raw env var value
 * @param {number} defaultValue - Fallback max when value is unset or invalid
 * @param {string} name - Env var name, used in the warning message
 * @returns {number}
 */
function parseRateLimitMax(value, defaultValue, name) {
  if (value === undefined || value === null) {
    return defaultValue;
  }

  const normalized = String(value).trim();

  if (normalized === '') {
    return defaultValue;
  }

  if (/^[1-9]\d*$/.test(normalized)) {
    return Number(normalized);
  }

  console.warn(`[Config] ⚠️  Invalid ${name} value "${value}", falling back to ${defaultValue}.`);
  return defaultValue;
}

module.exports = {
  parseRateLimitMax,
};
