import { createRequire } from 'module';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

const require = createRequire(import.meta.url);

const dotenvPath = require.resolve('dotenv');
const chromadbPath = require.resolve('chromadb');
const groqConfigPath = require.resolve('../src/config/groq');
const langfuseConfigPath = require.resolve('../src/config/langfuse');
const chatServicePath = require.resolve('../src/services/chatService');
const ragServicePath = require.resolve('../src/services/ragService');
const agentServicePath = require.resolve('../src/services/agentService');
const serverPath = require.resolve('../server');

const mockedPaths = [
  dotenvPath,
  chromadbPath,
  groqConfigPath,
  langfuseConfigPath,
  chatServicePath,
  ragServicePath,
  agentServicePath,
  serverPath,
];

const cachedOriginals = new Map();

// The test server listens on 127.0.0.1, so with `trust proxy` disabled the
// rate-limit key is always the socket address, never X-Forwarded-For.
const CLIENT_IP = '127.0.0.1';

describe('server.js rate limiting on LLM and upload routes', () => {
  const chromaHeartbeatSpy = vi.fn();
  const groqCreateSpy = vi.fn();
  const initLangfuseSpy = vi.fn(() => false);
  const initRagSpy = vi.fn(() => Promise.resolve());
  const createChatCompletionSpy = vi.fn(async () => 'mocked chat reply');
  const answerWithRagSpy = vi.fn(async () => ({
    reply: 'mocked rag reply',
    confidence: 0.9,
    sources: [],
    metadata: {},
  }));
  const runAgentChatSpy = vi.fn(async () => ({
    reply: 'mocked agent reply',
    metadata: {},
  }));
  const addDocumentSpy = vi.fn(async () => ({ chunksAdded: 1 }));

  let server = null;
  let baseUrl = '';
  let app = null;
  let llmLimiter = null;
  let uploadLimiter = null;
  // Env vars that change server.js config at load time; cleared to exercise defaults
  const isolatedEnvKeys = [
    'TRUST_PROXY',
    'LLM_RATE_LIMIT_MAX',
    'UPLOAD_RATE_LIMIT_MAX',
    'CORS_ORIGINS',
    'ENABLE_UPLOAD',
  ];
  const originalEnv = Object.fromEntries(isolatedEnvKeys.map((key) => [key, process.env[key]]));

  beforeAll(async () => {
    // Exercise the defaults: TRUST_PROXY unset, LLM max 20, upload max 5
    for (const key of isolatedEnvKeys) {
      delete process.env[key];
    }
    for (const modulePath of mockedPaths) {
      cachedOriginals.set(modulePath, require.cache[modulePath]);
      delete require.cache[modulePath];
    }

    // Clear controller/route caches so they bind to our mocked services
    for (const key of Object.keys(require.cache)) {
      if (key.includes('/src/controllers/') || key.includes('/src/routes/')) {
        cachedOriginals.set(key, require.cache[key]);
        delete require.cache[key];
      }
    }

    // Stub dotenv so a local backend/.env cannot inject TRUST_PROXY or other config
    require.cache[dotenvPath] = {
      id: dotenvPath,
      filename: dotenvPath,
      loaded: true,
      exports: { config: () => ({ parsed: {} }) },
    };

    class MockChromaClient {
      heartbeat() {
        return chromaHeartbeatSpy();
      }
    }

    require.cache[chromadbPath] = {
      id: chromadbPath,
      filename: chromadbPath,
      loaded: true,
      exports: { ChromaClient: MockChromaClient },
    };

    require.cache[groqConfigPath] = {
      id: groqConfigPath,
      filename: groqConfigPath,
      loaded: true,
      exports: {
        isGroqReady: () => true,
        getGroqClient: () => ({
          chat: { completions: { create: groqCreateSpy } },
        }),
      },
    };

    require.cache[langfuseConfigPath] = {
      id: langfuseConfigPath,
      filename: langfuseConfigPath,
      loaded: true,
      exports: {
        isLangfuseEnabled: () => false,
        initLangfuseTracing: initLangfuseSpy,
        createLangfuseHandler: () => null,
        shutdownLangfuseTracing: () => Promise.resolve(),
      },
    };

    require.cache[chatServicePath] = {
      id: chatServicePath,
      filename: chatServicePath,
      loaded: true,
      exports: { createChatCompletion: createChatCompletionSpy },
    };

    require.cache[ragServicePath] = {
      id: ragServicePath,
      filename: ragServicePath,
      loaded: true,
      exports: {
        initRag: initRagSpy,
        isRagReady: () => true,
        answerWithRag: answerWithRagSpy,
        answerWithRagStream: vi.fn(),
        evaluateRagResponse: vi.fn(),
        addDocumentToVectorStore: addDocumentSpy,
      },
    };

    require.cache[agentServicePath] = {
      id: agentServicePath,
      filename: agentServicePath,
      loaded: true,
      exports: {
        runAgentChat: runAgentChatSpy,
        runAgentStream: vi.fn(),
      },
    };

    ({ app, llmLimiter, uploadLimiter } = require('../server'));

    // Importing server.js must have zero startup side effects
    expect(initLangfuseSpy).not.toHaveBeenCalled();
    expect(initRagSpy).not.toHaveBeenCalled();

    await new Promise((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
      server.on('error', reject);
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        server.close(() => resolve());
      });
      server = null;
    }

    for (const [modulePath, original] of cachedOriginals.entries()) {
      if (original) {
        require.cache[modulePath] = original;
      } else {
        delete require.cache[modulePath];
      }
    }
    vi.restoreAllMocks();

    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    // Each test starts with a fresh budget for the (single) test client
    await llmLimiter.resetKey(CLIENT_IP);
    await uploadLimiter.resetKey(CLIENT_IP);
  });

  it('disables trust proxy by default when TRUST_PROXY is unset', () => {
    expect(app.get('trust proxy')).toBe(false);
  });

  it('returns HTTP 429 after 20 req/min across LLM routes without calling Groq or Chroma', async () => {
    const clientHeaders = {
      'Content-Type': 'application/json',
    };

    // Consume the 20-request budget across active LLM endpoints
    for (let i = 0; i < 18; i++) {
      const res = await fetch(`${baseUrl}/rag`, {
        method: 'POST',
        headers: clientHeaders,
        body: JSON.stringify({ message: `question ${i}` }),
      });
      expect(res.status).toBe(200);
    }

    const chatOk = await fetch(`${baseUrl}/chat`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({ message: 'hello' }),
    });
    expect(chatOk.status).toBe(200);

    const agentOk = await fetch(`${baseUrl}/agent/chat`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({ message: 'hello agent' }),
    });
    expect(agentOk.status).toBe(200);

    vi.clearAllMocks();

    // 21st request (exceeding limit) on /rag, /chat, and /agent/chat must short-circuit with 429
    for (const endpoint of ['/rag', '/chat', '/agent/chat']) {
      const limitedRes = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: clientHeaders,
        body: JSON.stringify({ message: 'over the limit' }),
      });

      expect(limitedRes.status).toBe(429);
      expect(limitedRes.headers.get('ratelimit-remaining')).toBe('0');
      await expect(limitedRes.json()).resolves.toEqual({
        error: 'Too many requests. Please try again in a minute.',
      });
    }

    expect(groqCreateSpy).not.toHaveBeenCalled();
    expect(chromaHeartbeatSpy).not.toHaveBeenCalled();
    expect(createChatCompletionSpy).not.toHaveBeenCalled();
    expect(answerWithRagSpy).not.toHaveBeenCalled();
    expect(runAgentChatSpy).not.toHaveBeenCalled();

    // Health check remains unaffected for the rate-limited client IP
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
  });

  it('does not let a spoofed X-Forwarded-For bypass the LLM limit by default', async () => {
    // Every request claims to come from a different client IP
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${baseUrl}/rag`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `198.51.100.${i + 1}`,
        },
        body: JSON.stringify({ message: `spoofed ${i}` }),
      });
      expect(res.status).toBe(200);
    }

    vi.clearAllMocks();

    const spoofedRes = await fetch(`${baseUrl}/rag`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.250',
      },
      body: JSON.stringify({ message: 'spoofed over the limit' }),
    });

    expect(spoofedRes.status).toBe(429);
    expect(spoofedRes.headers.get('ratelimit-remaining')).toBe('0');
    expect(answerWithRagSpy).not.toHaveBeenCalled();
  });

  it('returns HTTP 429 after 5 req/min on POST /upload before touching Multer, Groq, or Chroma', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${baseUrl}/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
    }

    vi.clearAllMocks();

    const form = new FormData();
    form.append('files', new Blob(['blocked content'], { type: 'text/plain' }), 'blocked.txt');

    const limitedUpload = await fetch(`${baseUrl}/upload`, {
      method: 'POST',
      body: form,
    });

    expect(limitedUpload.status).toBe(429);
    expect(limitedUpload.headers.get('ratelimit-remaining')).toBe('0');
    await expect(limitedUpload.json()).resolves.toEqual({
      error: 'Upload limit reached. Please try again in a minute.',
    });

    expect(addDocumentSpy).not.toHaveBeenCalled();
    expect(groqCreateSpy).not.toHaveBeenCalled();
    expect(chromaHeartbeatSpy).not.toHaveBeenCalled();
  });
});
