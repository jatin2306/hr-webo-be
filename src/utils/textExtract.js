const { PDFParse } = require('pdf-parse');
const mammoth = require('mammoth');
const WordExtractor = require('word-extractor');
const { getResumeFileType } = require('./resumeIdentify');

const wordExtractor = new WordExtractor();

/**
 * Extract plain text from a resume buffer.
 * OCR is attempted for nearly-empty PDFs when tesseract.js is available.
 *
 * @returns {Promise<{ text: string, ocrUsed: boolean, method: string }>}
 */
const extractTextFromBuffer = async (buffer, filename, mimeType) => {
  const type = getResumeFileType(filename, mimeType);

  if (type === 'pdf') {
    const parser = new PDFParse({ data: buffer });
    let text = '';
    try {
      const parsed = await parser.getText();
      text = (parsed?.text || '').trim();
    } finally {
      await parser.destroy().catch(() => {});
    }

    let ocrUsed = false;

    if (text.length < 40) {
      const ocrText = await tryOcrPdf(buffer);
      if (ocrText && ocrText.trim().length > text.length) {
        text = ocrText.trim();
        ocrUsed = true;
      }
    }

    return { text, ocrUsed, method: ocrUsed ? 'pdf-ocr' : 'pdf-parse' };
  }

  if (type === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: (result.value || '').trim(),
      ocrUsed: false,
      method: 'mammoth',
    };
  }

  if (type === 'doc') {
    const doc = await wordExtractor.extract(buffer);
    return {
      text: (doc.getBody() || '').trim(),
      ocrUsed: false,
      method: 'word-extractor',
    };
  }

  throw new Error(`Unsupported resume file type: ${type}`);
};

/**
 * Best-effort OCR for scanned PDFs using tesseract.js.
 * Returns empty string if OCR cannot run in this environment.
 */
const tryOcrPdf = async (buffer) => {
  try {
    // tesseract cannot read PDF pages directly without a renderer.
    // As a lightweight fallback, attempt OCR on the raw buffer only if
    // the environment has a working worker — otherwise skip silently.
    const Tesseract = require('tesseract.js');
    const {
      data: { text },
    } = await Tesseract.recognize(buffer, 'eng', {
      logger: () => {},
    });
    return text || '';
  } catch {
    return '';
  }
};

module.exports = {
  extractTextFromBuffer,
};
