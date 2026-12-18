const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { verifyAccessToken } = require('../utils/jwt');
const Admin = require('../models/Admin');
const BlacklistedToken = require('../models/BlacklistedToken');

/**
 * Extract Bearer token from Authorization header.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
const extractBearerToken = (req) => {
  const header = req.headers.authorization;

  if (!header || typeof header !== 'string') {
    return null;
  }

  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return null;
  }

  return token;
};

/**
 * Protect routes – requires a valid, non-revoked admin JWT.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req);

  if (!token) {
    throw new ApiError(401, 'Authentication required. Please provide a valid access token.');
  }

  let decoded;

  try {
    decoded = verifyAccessToken(token);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Access token has expired. Please log in again.');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new ApiError(401, 'Invalid access token.');
    }
    throw new ApiError(401, 'Authentication failed.');
  }

  if (!decoded?.jti || !decoded?.sub) {
    throw new ApiError(401, 'Invalid access token.');
  }

  const isBlacklisted = await BlacklistedToken.exists({ jti: decoded.jti });

  if (isBlacklisted) {
    throw new ApiError(401, 'Access token has been revoked. Please log in again.');
  }

  const admin = await Admin.findById(decoded.sub).select('-password');

  if (!admin || !admin.isActive) {
    throw new ApiError(401, 'Admin account not found or inactive.');
  }

  req.admin = admin;
  req.token = token;
  req.tokenPayload = decoded;

  next();
});

module.exports = {
  authenticate,
  extractBearerToken,
};
