import { createRequire } from 'module';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const { DEFAULT_DEV_ORIGINS, parseCorsOrigins } = require('../src/config/cors');

describe('parseCorsOrigins', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([undefined, null, '', '   '])(
    'returns default local dev origins silently for %j',
    (value) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const origins = parseCorsOrigins(value);

      expect(origins).toEqual(DEFAULT_DEV_ORIGINS);
      expect(origins).not.toContain('*');
      expect(warnSpy).not.toHaveBeenCalled();
    },
  );

  it('allows only the configured origins when CORS_ORIGINS is set', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const origins = parseCorsOrigins('https://app.example.com');

    expect(origins).toEqual(['https://app.example.com']);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('parses comma-separated origins, trims spaces, strips trailing slashes, and deduplicates', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const origins = parseCorsOrigins(
      ' https://app.example.com/ , https://admin.example.com, https://app.example.com , ',
    );

    expect(origins).toEqual(['https://app.example.com', 'https://admin.example.com']);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(['*', ' * ', '*, *'])('rejects wildcard %j with a warning and returns empty list', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseCorsOrigins(value)).toEqual([]);
    expect(warnSpy).toHaveBeenCalledOnce();
  });

  it('ignores "*" while keeping valid origins when mixed', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const origins = parseCorsOrigins('https://app.example.com, *, https://docs.example.com');

    expect(origins).toEqual(['https://app.example.com', 'https://docs.example.com']);
    expect(warnSpy).toHaveBeenCalledOnce();
  });

  it.each([',,,', '/'])('warns and fails closed for empty-result value %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseCorsOrigins(value)).toEqual([]);
    expect(warnSpy).toHaveBeenCalledOnce();
  });
});
