import { createRequire } from 'module';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const { CallbackHandler } = require('@langfuse/langchain');
const {
  isLangfuseEnabled,
  initLangfuseTracing,
  createLangfuseHandler,
  shutdownLangfuseTracing,
} = require('../src/config/langfuse');

const noopExporter = {
  export(_spans, resultCallback) {
    resultCallback({ code: 0 });
  },
  shutdown() {
    return Promise.resolve();
  },
  forceFlush() {
    return Promise.resolve();
  },
};

describe('Langfuse optional OpenTelemetry tracing', () => {
  const originalEnv = {
    LANGFUSE_PUBLIC_KEY: process.env.LANGFUSE_PUBLIC_KEY,
    LANGFUSE_SECRET_KEY: process.env.LANGFUSE_SECRET_KEY,
    LANGFUSE_BASE_URL: process.env.LANGFUSE_BASE_URL,
  };

  beforeEach(() => {
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
    delete process.env.LANGFUSE_BASE_URL;
  });

  afterEach(async () => {
    await shutdownLangfuseTracing();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('stays disabled and returns null when Langfuse env vars are missing', async () => {
    expect(isLangfuseEnabled()).toBe(false);
    expect(initLangfuseTracing({ exporter: noopExporter })).toBe(false);
    expect(createLangfuseHandler({ sessionId: 'test-session' })).toBeNull();
    await expect(shutdownLangfuseTracing()).resolves.toBeUndefined();
  });

  it('initializes SDK with fake keys and creates a CallbackHandler without network traffic', async () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk-lf-test-fake';
    process.env.LANGFUSE_SECRET_KEY = 'sk-lf-test-fake';
    process.env.LANGFUSE_BASE_URL = 'http://127.0.0.1:0';

    expect(isLangfuseEnabled()).toBe(true);
    expect(initLangfuseTracing({ exporter: noopExporter })).toBe(true);

    const handler = createLangfuseHandler({ sessionId: 'test-session-123' });
    expect(handler).toBeInstanceOf(CallbackHandler);
  });
});
