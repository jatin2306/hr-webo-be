/**
 * Helpers for parsing Gmail API message payloads.
 */

const decodeBase64Url = (data = '') => {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
};

const parseAddressHeader = (value = '') => {
  const match = value.match(/^(?:"?([^"]*)"?\s)?<?([^<>\s]+@[^<>\s]+)>?$/);
  if (match) {
    return {
      name: (match[1] || '').trim(),
      email: (match[2] || '').trim().toLowerCase(),
    };
  }

  if (value.includes('@')) {
    return { name: '', email: value.trim().toLowerCase() };
  }

  return { name: value.trim(), email: '' };
};

const getHeader = (headers = [], name) => {
  const found = headers.find(
    (h) => (h.name || '').toLowerCase() === name.toLowerCase()
  );
  return found?.value || '';
};

const collectParts = (payload, parts = []) => {
  if (!payload) {
    return parts;
  }

  parts.push(payload);

  if (Array.isArray(payload.parts)) {
    payload.parts.forEach((part) => collectParts(part, parts));
  }

  return parts;
};

/**
 * Extract plain text and HTML bodies from a Gmail message payload.
 * @param {object} payload
 * @returns {{ bodyText: string, bodyHtml: string }}
 */
const extractBodies = (payload) => {
  let bodyText = '';
  let bodyHtml = '';

  const parts = collectParts(payload);

  for (const part of parts) {
    const mime = (part.mimeType || '').toLowerCase();
    if (!part.body?.data) {
      continue;
    }

    const decoded = decodeBase64Url(part.body.data);

    if (mime === 'text/plain' && !bodyText) {
      bodyText = decoded;
    } else if (mime === 'text/html' && !bodyHtml) {
      bodyHtml = decoded;
    }
  }

  // Single-part messages
  if (!bodyText && !bodyHtml && payload?.body?.data) {
    const decoded = decodeBase64Url(payload.body.data);
    if ((payload.mimeType || '').toLowerCase() === 'text/html') {
      bodyHtml = decoded;
    } else {
      bodyText = decoded;
    }
  }

  return { bodyText, bodyHtml };
};

/**
 * Collect attachment metadata from message parts (not downloaded yet).
 * @param {object} payload
 * @returns {Array<object>}
 */
const extractAttachmentMeta = (payload) => {
  const parts = collectParts(payload);
  const attachments = [];

  for (const part of parts) {
    const filename = part.filename;
    const attachmentId = part.body?.attachmentId;

    if (!filename || !attachmentId) {
      continue;
    }

    attachments.push({
      filename,
      mimeType: part.mimeType || 'application/octet-stream',
      size: part.body?.size || 0,
      gmailAttachmentId: attachmentId,
      storageKey: null,
      storageUrl: null,
      storageProvider: 'none',
      downloaded: false,
      skippedReason: null,
    });
  }

  return attachments;
};

/**
 * Normalize a full Gmail message resource into our Email fields.
 * @param {object} message
 * @returns {object}
 */
const parseGmailMessage = (message) => {
  const headers = message.payload?.headers || [];
  const from = parseAddressHeader(getHeader(headers, 'From'));
  const to = getHeader(headers, 'To');
  const subject = getHeader(headers, 'Subject') || '(no subject)';
  const dateHeader = getHeader(headers, 'Date');
  const { bodyText, bodyHtml } = extractBodies(message.payload);
  const attachments = extractAttachmentMeta(message.payload);

  const internalDate = message.internalDate
    ? new Date(Number(message.internalDate))
    : dateHeader
      ? new Date(dateHeader)
      : new Date();

  const labelIds = message.labelIds || [];
  const isUnread = labelIds.includes('UNREAD');

  return {
    gmailMessageId: message.id,
    threadId: message.threadId,
    senderName: from.name,
    senderEmail: from.email,
    recipient: to,
    subject,
    bodyText,
    bodyHtml,
    snippet: message.snippet || '',
    receivedAt: internalDate,
    hasAttachments: attachments.length > 0,
    attachments,
    isRead: !isUnread,
    labelIds,
  };
};

module.exports = {
  decodeBase64Url,
  parseAddressHeader,
  getHeader,
  extractBodies,
  extractAttachmentMeta,
  parseGmailMessage,
};
