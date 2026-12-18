const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

/**
 * Generate a signed JWT access token for an admin.
 * @param {object} admin - Admin document (or lean object with _id, email)
 * @returns {{ token: string, jti: string, expiresIn: string }}
 */
const generateAccessToken = (admin) => {
  const jti = crypto.randomUUID();

  const payload = {
    sub: admin._id.toString(),
    email: admin.email,
    role: 'admin',
    jti,
  };

  const token = jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });

  return { token, jti, expiresIn: env.jwtExpiresIn };
};

/**
 * Verify and decode a JWT access token.
 * @param {string} token
 * @returns {object} Decoded payload
 */
const verifyAccessToken = (token) => {
  return jwt.verify(token, env.jwtSecret);
};

/**
 * Decode a JWT without verifying (e.g. to read exp for blacklist TTL).
 * @param {string} token
 * @returns {object|null}
 */
const decodeToken = (token) => {
  return jwt.decode(token);
};

module.exports = {
  generateAccessToken,
  verifyAccessToken,
  decodeToken,
};
