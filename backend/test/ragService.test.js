import { createRequire } from 'module';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const chromadbPath = require.resolve('chromadb');
const ragServicePath = require.resolve('../src/services/ragService');

describe('ragService initRag transient ChromaDB retries', () => {
  const originalChromadbCache = require.cache[chromadbPath];

  afterEach(() => {
    if (originalChromadbCache) {
      require.cache[chromadbPath] = originalChromadbCache;
    } else {
      delete require.cache[chromadbPath];
    }
    delete require.cache[ragServicePath];
    vi.restoreAllMocks();
  });

  it('retries 3 times on ECONNREFUSED from heartbeat() and leaves isRagReady false', async () => {
    const heartbeat = vi
      .fn()
      .mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:8000'));

    class MockChromaClient {
      heartbeat() {
        return heartbeat();
      }
    }

    require.cache[chromadbPath] = {
      id: chromadbPath,
      filename: chromadbPath,
      loaded: true,
      exports: { ChromaClient: MockChromaClient },
    };
    delete require.cache[ragServicePath];

    const { initRag, isRagReady } = require('../src/services/ragService');

    await initRag({ maxRetries: 3, initialDelayMs: 1 });

    expect(heartbeat).toHaveBeenCalledTimes(3);
    expect(isRagReady()).toBe(false);
  });
});
