import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, afterEach } from 'vitest';

const require = createRequire(import.meta.url);

const dotenvPath = require.resolve('dotenv');
const chromadbPath = require.resolve('chromadb');
const groqConfigPath = require.resolve('../src/config/groq');
const langfuseConfigPath = require.resolve('../src/config/langfuse');
const chatServicePath = require.resolve('../src/services/chatService');
const ragServicePath = require.resolve('../src/services/ragService');
const registryServicePath = require.resolve('../src/services/registryService');
const agentServicePath = require.resolve('../src/services/agentService');
const serverPath = require.resolve('../server');

const DOCUMENTS_DIR = path.join(path.dirname(serverPath), 'documents');

const ISOLATED_ENV_KEYS = [
  'TRUST_PROXY',
  'LLM_RATE_LIMIT_MAX',
  'UPLOAD_RATE_LIMIT_MAX',
  'CORS_ORIGINS',
  'ENABLE_UPLOAD',
];

async function startServerWithEnv(envOverrides = {}) {
  const originalEnv = Object.fromEntries(ISOLATED_ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const key of ISOLATED_ENV_KEYS) {
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(envOverrides)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }

  const addDocumentSpy = vi.fn(async () => ({ chunksAdded: 1 }));
  const registerMappingSpy = vi.fn(async () => {});

  const mockedPaths = [
    dotenvPath,
    chromadbPath,
    groqConfigPath,
    langfuseConfigPath,
    chatServicePath,
    ragServicePath,
    registryServicePath,
    agentServicePath,
    serverPath,
  ];

  const cachedOriginals = new Map();
  for (const modulePath of mockedPaths) {
    cachedOriginals.set(modulePath, require.cache[modulePath]);
    delete require.cache[modulePath];
  }
  for (const key of Object.keys(require.cache)) {
    if (key.includes('/src/controllers/') || key.includes('/src/routes/')) {
      cachedOriginals.set(key, require.cache[key]);
      delete require.cache[key];
    }
  }

  require.cache[dotenvPath] = {
    id: dotenvPath,
    filename: dotenvPath,
    loaded: true,
    exports: { config: () => ({ parsed: {} }) },
  };
  require.cache[chromadbPath] = {
    id: chromadbPath,
    filename: chromadbPath,
    loaded: true,
    exports: { ChromaClient: class { heartbeat() { return Promise.resolve(); } } },
  };
  require.cache[groqConfigPath] = {
    id: groqConfigPath,
    filename: groqConfigPath,
    loaded: true,
    exports: { isGroqReady: () => true, getGroqClient: () => ({}) },
  };
  require.cache[langfuseConfigPath] = {
    id: langfuseConfigPath,
    filename: langfuseConfigPath,
    loaded: true,
    exports: {
      isLangfuseEnabled: () => false,
      initLangfuseTracing: vi.fn(() => false),
      createLangfuseHandler: () => null,
      shutdownLangfuseTracing: () => Promise.resolve(),
    },
  };
  require.cache[chatServicePath] = {
    id: chatServicePath,
    filename: chatServicePath,
    loaded: true,
    exports: { createChatCompletion: vi.fn(async () => 'ok') },
  };
  require.cache[ragServicePath] = {
    id: ragServicePath,
    filename: ragServicePath,
    loaded: true,
    exports: {
      initRag: vi.fn(async () => {}),
      isRagReady: () => true,
      answerWithRag: vi.fn(async () => ({ reply: 'ok', confidence: 1, sources: [], metadata: {} })),
      answerWithRagStream: vi.fn(),
      evaluateRagResponse: vi.fn(),
      addDocumentToVectorStore: addDocumentSpy,
    },
  };
  require.cache[registryServicePath] = {
    id: registryServicePath,
    filename: registryServicePath,
    loaded: true,
    exports: {
      registerDocumentMapping: registerMappingSpy,
      loadRegistry: vi.fn(async () => ({})),
    },
  };
  require.cache[agentServicePath] = {
    id: agentServicePath,
    filename: agentServicePath,
    loaded: true,
    exports: {
      runAgentChat: vi.fn(async () => ({ reply: 'ok', metadata: {} })),
      runAgentStream: vi.fn(),
    },
  };

  const { app } = require('../server');

  let server = null;
  let baseUrl = '';
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
    server.on('error', reject);
  });

  async function close() {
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

    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }

  return { baseUrl, close, addDocumentSpy, registerMappingSpy };
}

describe('server.js CORS_ORIGINS and ENABLE_UPLOAD integration', () => {
  let activeCleanup = null;

  afterEach(async () => {
    if (activeCleanup) {
      await activeCleanup();
      activeCleanup = null;
    }
    vi.restoreAllMocks();
  });

  it('allows local dev origins when CORS_ORIGINS is unset and rejects unknown origins', async () => {
    const ctx = await startServerWithEnv({});
    activeCleanup = ctx.close;

    const devRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(devRes.status).toBe(200);
    expect(devRes.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const unknownRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(unknownRes.headers.get('access-control-allow-origin')).toBeNull();

    const wildcardHeaderRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: '*' },
    });
    expect(wildcardHeaderRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows only configured CORS_ORIGINS and blocks dev and unlisted origins', async () => {
    const ctx = await startServerWithEnv({
      CORS_ORIGINS: 'https://app.example.com, https://admin.example.com/',
    });
    activeCleanup = ctx.close;

    const allowedRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'https://app.example.com' },
    });
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('https://app.example.com');

    const preflightRes = await fetch(`${ctx.baseUrl}/rag`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://admin.example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get('access-control-allow-origin')).toBe('https://admin.example.com');

    const devRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(devRes.headers.get('access-control-allow-origin')).toBeNull();

    const unknownRes = await fetch(`${ctx.baseUrl}/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(unknownRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects all cross-origin requests when CORS_ORIGINS is "*"', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = await startServerWithEnv({ CORS_ORIGINS: '*' });
    activeCleanup = ctx.close;

    for (const origin of ['https://app.example.com', 'http://localhost:5173', '*']) {
      const res = await fetch(`${ctx.baseUrl}/health`, {
        headers: { Origin: origin },
      });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('returns HTTP 403 on POST /upload when ENABLE_UPLOAD=false without writing any file', async () => {
    const readDocuments = () => (fs.existsSync(DOCUMENTS_DIR) ? fs.readdirSync(DOCUMENTS_DIR) : []);
    // upload.test.js runs in parallel and writes/deletes notes-<timestamp>-<random>.txt in the same folder.
    const ignoreParallelUploadTestFiles = (files) =>
      files.filter((name) => !/^notes-\d+-\d+\.txt$/.test(name));

    const filesBefore = new Set(ignoreParallelUploadTestFiles(readDocuments()));

    const ctx = await startServerWithEnv({ ENABLE_UPLOAD: 'false' });
    activeCleanup = ctx.close;

    const form = new FormData();
    form.append('files', new Blob(['should never hit disk'], { type: 'text/plain' }), 'blocked.txt');

    const res = await fetch(`${ctx.baseUrl}/upload`, {
      method: 'POST',
      body: form,
    });

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: 'Document upload is disabled.',
    });

    const rawFilesAfter = readDocuments();
    const filesAfter = new Set(ignoreParallelUploadTestFiles(rawFilesAfter));
    expect(filesAfter).toEqual(filesBefore);
    expect(rawFilesAfter.filter((name) => name.startsWith('blocked'))).toEqual([]);
    expect(ctx.addDocumentSpy).not.toHaveBeenCalled();
    expect(ctx.registerMappingSpy).not.toHaveBeenCalled();
  });
});
