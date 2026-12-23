/**
 * Parses the ENABLE_UPLOAD env var into a boolean.
 *
 * - undefined / null / '' / whitespace-only -> true (default: enabled for local development)
 * - 'true' / '1'                            -> true
 * - 'false' / '0'                           -> false
 * - anything else                           -> false, with a warning (fail closed)
 *
 * @param {string|undefined} value - Raw ENABLE_UPLOAD env var value
 * @returns {boolean}
 */
function parseEnableUpload(value) {
  if (value === undefined || value === null) {
    return true;
  }

  const normalized = String(value).trim().toLowerCase();

  if (normalized === '') {
    return true;
  }

  if (normalized === 'true' || normalized === '1') {
    return true;
  }

  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  console.warn(`[Config] ⚠️  Invalid ENABLE_UPLOAD value "${value}", falling back to false.`);
  return false;
}

/**
 * Creates Express middleware that rejects upload requests with HTTP 403 when disabled.
 * Must run before uploadMiddleware so Multer never writes files to disk.
 *
 * @param {boolean} enabled
 * @returns {import('express').RequestHandler}
 */
function createUploadEnabledMiddleware(enabled) {
  return (req, res, next) => {
    if (!enabled) {
      return res.status(403).json({ error: 'Document upload is disabled.' });
    }
    return next();
  };
}

module.exports = {
  parseEnableUpload,
  createUploadEnabledMiddleware,
};
