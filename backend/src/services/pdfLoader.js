const { PDFParse } = require('pdf-parse');
const { Document } = require('@langchain/core/documents');

/**
 * Parses a PDF buffer using pdf-parse v2 and returns an array of LangChain Document objects
 * (one per page), preserving the pageContent/metadata shape expected by ragService.
 *
 * @param {Buffer|Uint8Array} buffer - Raw PDF binary data
 * @param {Object} [metadata={}] - Optional base metadata to attach to each Document
 * @returns {Promise<Document[]>} Array of LangChain Documents
 */
async function loadPdf(buffer, metadata = {}) {
  if (!buffer || buffer.length === 0) {
    throw new Error('PDF buffer is empty or invalid');
  }

  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const pages = Array.isArray(result.pages) ? result.pages : [];

    return pages.map((page) => new Document({
      pageContent: page.text || '',
      metadata: {
        ...metadata,
        pdf: {
          totalPages: result.total,
        },
        loc: {
          pageNumber: page.num,
        },
      },
    }));
  } finally {
    await parser.destroy();
  }
}

module.exports = {
  loadPdf,
};
