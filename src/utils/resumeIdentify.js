const path = require('path');

const RESUME_EXTENSIONS = new Set(['pdf', 'doc', 'docx']);

const RESUME_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const RESUME_NAME_HINTS = [
  /resume/i,
  /cv\b/i,
  /curriculum/i,
  /biodata/i,
  /bio[_-\s]?data/i,
];

/**
 * Determine whether an attachment looks like a resume file.
 */
const isResumeAttachment = (attachment = {}) => {
  const filename = attachment.filename || '';
  const ext = path.extname(filename).replace('.', '').toLowerCase();
  const mime = (attachment.mimeType || '').toLowerCase();

  if (!RESUME_EXTENSIONS.has(ext) && !RESUME_MIME_TYPES.has(mime)) {
    return false;
  }

  // Prefer filename hints, but accept any pdf/doc/docx on candidate emails
  if (RESUME_NAME_HINTS.some((re) => re.test(filename))) {
    return true;
  }

  return RESUME_EXTENSIONS.has(ext) || RESUME_MIME_TYPES.has(mime);
};

const getResumeFileType = (filename = '', mimeType = '') => {
  const ext = path.extname(filename).replace('.', '').toLowerCase();
  if (ext === 'pdf' || mimeType.includes('pdf')) return 'pdf';
  if (ext === 'docx' || mimeType.includes('wordprocessingml')) return 'docx';
  if (ext === 'doc' || mimeType === 'application/msword') return 'doc';
  return ext || 'unknown';
};

module.exports = {
  isResumeAttachment,
  getResumeFileType,
  RESUME_EXTENSIONS,
};
