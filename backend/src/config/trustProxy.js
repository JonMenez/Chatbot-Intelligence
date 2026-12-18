/**
 * Parses the TRUST_PROXY env var into a value accepted by Express' `trust proxy` setting.
 *
 * Env vars are always strings, so the raw value must never be passed straight to
 * `app.set('trust proxy', ...)` (e.g. the string 'false' would be truthy).
 *
 * - undefined / '' / 'false' / '0' -> false (default: do not trust X-Forwarded-For)
 * - 'true'                         -> true  (trust every hop; avoid unless you know why)
 * - positive integer string ('1')  -> Number (trust exactly N reverse proxies)
 * - anything else                  -> false, with a warning
 *
 * @param {string|undefined} value - Raw TRUST_PROXY env var value
 * @returns {boolean|number}
 */
function parseTrustProxy(value) {
  if (value === undefined || value === null) {
    return false;
  }

  const normalized = String(value).trim().toLowerCase();

  if (normalized === '' || normalized === 'false' || normalized === '0') {
    return false;
  }

  if (normalized === 'true') {
    return true;
  }

  if (/^[1-9]\d*$/.test(normalized)) {
    return Number(normalized);
  }

  console.warn(`[Config] ⚠️  Invalid TRUST_PROXY value "${value}", falling back to false.`);
  return false;
}

module.exports = {
  parseTrustProxy,
};
