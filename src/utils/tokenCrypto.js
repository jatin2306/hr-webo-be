const crypto = require('crypto');
const env = require('../config/env');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Derive a 32-byte key from TOKEN_ENCRYPTION_KEY.
 * @returns {Buffer}
 */
const getKey = () => {
  return crypto.createHash('sha256').update(env.tokenEncryptionKey).digest();
};

/**
 * Encrypt a sensitive string (e.g. refresh token) for MongoDB storage.
 * Output format: iv:authTag:ciphertext (hex).
 * @param {string} plaintext
 * @returns {string}
 */
const encrypt = (plaintext) => {
  if (!plaintext) {
    throw new Error('Cannot encrypt empty value');
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypt a value produced by encrypt().
 * @param {string} payload
 * @returns {string}
 */
const decrypt = (payload) => {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Cannot decrypt empty value');
  }

  const parts = payload.split(':');

  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format');
  }

  const [ivHex, authTagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
};

module.exports = {
  encrypt,
  decrypt,
};
