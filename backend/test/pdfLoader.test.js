import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { Document } = require('@langchain/core/documents');
const { loadPdf } = require('../src/services/pdfLoader');

describe('loadPdf', () => {
  it('extracts non-empty text and returns LangChain Document objects with page metadata', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'sample.pdf');
    const buffer = await fs.promises.readFile(fixturePath);

    const docs = await loadPdf(buffer, { source: 'sample.pdf' });

    expect(Array.isArray(docs)).toBe(true);
    expect(docs).toHaveLength(2);

    docs.forEach((doc, index) => {
      expect(doc).toBeInstanceOf(Document);
      expect(typeof doc.pageContent).toBe('string');
      expect(doc.pageContent.trim().length).toBeGreaterThan(0);
      expect(doc.metadata).toMatchObject({
        source: 'sample.pdf',
        pdf: { totalPages: 2 },
        loc: { pageNumber: index + 1 },
      });
    });

    expect(docs[0].pageContent).toContain('Hello Chatbot Intelligence PDF page one');
    expect(docs[1].pageContent).toContain('Second page content verifying pdf-parse v2');
  });

  it('throws when given an empty buffer', async () => {
    await expect(loadPdf(Buffer.alloc(0))).rejects.toThrow('PDF buffer is empty or invalid');
  });
});
