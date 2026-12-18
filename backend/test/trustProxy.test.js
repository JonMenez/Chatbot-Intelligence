import { createRequire } from 'module';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const { parseTrustProxy } = require('../src/config/trustProxy');

describe('parseTrustProxy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([undefined, null, '', '   ', 'false', 'FALSE', '0'])('returns false for %j', (value) => {
    expect(parseTrustProxy(value)).toBe(false);
  });

  it('returns true for "true"', () => {
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy(' True ')).toBe(true);
  });

  it('returns a number for positive integer strings', () => {
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('2')).toBe(2);
  });

  it.each(['-1', '1.5', '01', 'yes', 'loopback', '10.0.0.1'])('falls back to false and warns for %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseTrustProxy(value)).toBe(false);
    expect(warnSpy).toHaveBeenCalledOnce();
  });
});
