import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

const require = createRequire(import.meta.url);

const express = require('express');

const ragServicePath = require.resolve('../src/services/ragService');
const registryServicePath = require.resolve('../src/services/registryService');
const uploadControllerPath = require.resolve('../src/controllers/uploadController');

const mockedPaths = [ragServicePath, registryServicePath, uploadControllerPath];
const cachedOriginals = new Map();

// Multer writes uploads here (hardcoded in uploadController.js)
const DOCUMENTS_DIR = path.join(path.dirname(uploadControllerPath), '../../documents');

const MAX_FILE_SIZE = 50 * 1024 * 1024;

describe('uploadController with Multer 2.x', () => {
  const addDocumentSpy = vi.fn(async () => ({ chunksAdded: 1 }));
  const registerMappingSpy = vi.fn(async () => {});

  let server = null;
  let baseUrl = '';
  let documentsDirExisted = false;
  let filesBeforeTest = new Set();

  const listDocuments = () => (fs.existsSync(DOCUMENTS_DIR) ? fs.readdirSync(DOCUMENTS_DIR) : []);

  const postFiles = (files) => {
    const form = new FormData();
    for (const { content, type, name } of files) {
      form.append('files', new Blob([content], { type }), name);
    }
    return fetch(`${baseUrl}/upload`, { method: 'POST', body: form });
  };

  beforeAll(async () => {
    documentsDirExisted = fs.existsSync(DOCUMENTS_DIR);

    for (const modulePath of mockedPaths) {
      cachedOriginals.set(modulePath, require.cache[modulePath]);
      delete require.cache[modulePath];
    }

    require.cache[ragServicePath] = {
      id: ragServicePath,
      filename: ragServicePath,
      loaded: true,
      exports: { addDocumentToVectorStore: addDocumentSpy },
    };

    // Mocked so the tests never touch documents/_registry.json
    require.cache[registryServicePath] = {
      id: registryServicePath,
      filename: registryServicePath,
      loaded: true,
      exports: {
        registerDocumentMapping: registerMappingSpy,
        loadRegistry: vi.fn(async () => ({})),
      },
    };

    const { uploadMiddleware, postUpload } = require('../src/controllers/uploadController');

    const app = express();
    app.post('/upload', uploadMiddleware, postUpload);

    await new Promise((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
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

    // Remove documents/ only if the controller created it during this run
    if (!documentsDirExisted && fs.existsSync(DOCUMENTS_DIR) && listDocuments().length === 0) {
      fs.rmdirSync(DOCUMENTS_DIR);
    }

    for (const [modulePath, original] of cachedOriginals.entries()) {
      if (original) {
        require.cache[modulePath] = original;
      } else {
        delete require.cache[modulePath];
      }
    }
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    filesBeforeTest = new Set(listDocuments());
  });

  afterEach(() => {
    // Delete every file this test wrote to documents/
    for (const file of listDocuments()) {
      if (!filesBeforeTest.has(file)) {
        fs.rmSync(path.join(DOCUMENTS_DIR, file), { force: true });
      }
    }
    expect(new Set(listDocuments())).toEqual(filesBeforeTest);
  });

  it('stores a valid TXT upload on disk and passes it to the RAG service', async () => {
    const res = await postFiles([{ content: 'hello knowledge base', type: 'text/plain', name: 'notes.txt' }]);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      success: true,
      files: [{ filename: 'notes.txt' }],
    });

    expect(addDocumentSpy).toHaveBeenCalledTimes(1);
    const [filePath, originalName] = addDocumentSpy.mock.calls[0];
    expect(originalName).toBe('notes.txt');
    expect(path.dirname(filePath)).toBe(DOCUMENTS_DIR);
    expect(path.basename(filePath)).toMatch(/^notes-\d+-\d+\.txt$/);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('hello knowledge base');

    expect(registerMappingSpy).toHaveBeenCalledWith(path.basename(filePath), 'notes.txt');
  });

  it('rejects a disallowed file type with HTTP 400 without calling the RAG service', async () => {
    const res = await postFiles([{ content: '<html></html>', type: 'text/html', name: 'page.html' }]);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: 'Upload error: Invalid file type. Only PDF and TXT are allowed.',
    });
    expect(addDocumentSpy).not.toHaveBeenCalled();
    expect(registerMappingSpy).not.toHaveBeenCalled();
  });

  it('rejects a file over 50 MB with HTTP 400 without calling the RAG service', async () => {
    const res = await postFiles([
      { content: Buffer.alloc(MAX_FILE_SIZE + 1, 'a'), type: 'text/plain', name: 'too-big.txt' },
    ]);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      success: false,
      error: 'File exceeds the 50MB limit.',
    });
    expect(addDocumentSpy).not.toHaveBeenCalled();
    expect(registerMappingSpy).not.toHaveBeenCalled();
  });
});
