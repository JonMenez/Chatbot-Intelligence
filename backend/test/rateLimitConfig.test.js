import { createRequire } from 'module';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const { parseRateLimitMax } = require('../src/config/rateLimit');

describe('parseRateLimitMax', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([undefined, null, '', '   '])('returns the default silently for %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseRateLimitMax(value, 20, 'LLM_RATE_LIMIT_MAX')).toBe(20);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('returns a number for positive integer strings', () => {
    expect(parseRateLimitMax('1', 20, 'LLM_RATE_LIMIT_MAX')).toBe(1);
    expect(parseRateLimitMax('30', 20, 'LLM_RATE_LIMIT_MAX')).toBe(30);
    expect(parseRateLimitMax(' 10 ', 5, 'UPLOAD_RATE_LIMIT_MAX')).toBe(10);
  });

  it.each(['0', '-1', '1.5', '01', 'abc', 'true', '1e3'])(
    'falls back to the default and warns for %j',
    (value) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseRateLimitMax(value, 5, 'UPLOAD_RATE_LIMIT_MAX')).toBe(5);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy.mock.calls[0][0]).toContain('UPLOAD_RATE_LIMIT_MAX');
    },
  );
});
