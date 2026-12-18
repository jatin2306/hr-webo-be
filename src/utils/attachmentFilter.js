const path = require('path');
const env = require('../config/env');

const ALLOWED_MIME_PREFIXES = ['image/'];
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

/**
 * Decide whether an attachment should be downloaded.
 * @param {{ filename: string, mimeType: string, size: number }}
 * @returns {{ allowed: boolean, reason?: string }}
 */
const evaluateAttachment = ({ filename, mimeType, size }) => {
  const maxBytes = env.attachmentMaxBytes;

  if (size && size > maxBytes) {
    return {
      allowed: false,
      reason: `File exceeds max size of ${maxBytes} bytes`,
    };
  }

  const ext = path.extname(filename || '').replace('.', '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  const extAllowed =
    !ext || env.attachmentAllowedExtensions.includes(ext);
  const mimeAllowed =
    ALLOWED_MIME_TYPES.has(mime) ||
    ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));

  if (!extAllowed && !mimeAllowed) {
    return {
      allowed: false,
      reason: `Unsupported attachment type (${ext || mime || 'unknown'})`,
    };
  }

  return { allowed: true };
};

module.exports = {
  evaluateAttachment,
};
