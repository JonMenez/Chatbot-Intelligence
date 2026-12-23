import { createRequire } from 'module';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const { parseEnableUpload } = require('../src/config/upload');

describe('parseEnableUpload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([undefined, null, '', '   '])('defaults to true silently for %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseEnableUpload(value)).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(['true', 'TRUE', ' True ', '1', ' 1 '])('returns true silently for %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseEnableUpload(value)).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(['false', 'FALSE', ' False ', '0', ' 0 '])('returns false silently for %j', (value) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseEnableUpload(value)).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(['yes', 'no', 'on', 'off', '2', 'abc'])(
    'falls back to false and warns for invalid value %j',
    (value) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(parseEnableUpload(value)).toBe(false);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy.mock.calls[0][0]).toContain('ENABLE_UPLOAD');
    },
  );
});
