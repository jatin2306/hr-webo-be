const ApiError = require('../utils/ApiError');
const Admin = require('../models/Admin');
const BlacklistedToken = require('../models/BlacklistedToken');
const { comparePassword } = require('../utils/password');
const { generateAccessToken, decodeToken } = require('../utils/jwt');

/**
 * Authenticate admin with email and password.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ admin: object, accessToken: string, expiresIn: string }>}
 */
const login = async (email, password) => {
  const admin = await Admin.findOne({ email: email.toLowerCase() }).select(
    '+password'
  );

  if (!admin || !admin.isActive) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const isMatch = await comparePassword(password, admin.password);

  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const { token, expiresIn } = generateAccessToken(admin);

  const adminSafe = admin.toJSON();

  return {
    admin: adminSafe,
    accessToken: token,
    expiresIn,
  };
};

/**
 * Invalidate the current access token (logout).
 * @param {string} token
 * @param {{ jti: string, exp?: number }} tokenPayload
 */
const logout = async (token, tokenPayload) => {
  if (!tokenPayload?.jti) {
    throw new ApiError(400, 'Unable to invalidate token');
  }

  const decoded = decodeToken(token);
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 24 * 60 * 60 * 1000);

  await BlacklistedToken.findOneAndUpdate(
    { jti: tokenPayload.jti },
    { jti: tokenPayload.jti, expiresAt },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
};

/**
 * Get the currently authenticated admin profile.
 * @param {string} adminId
 * @returns {Promise<object>}
 */
const getMe = async (adminId) => {
  const admin = await Admin.findById(adminId).select('-password');

  if (!admin || !admin.isActive) {
    throw new ApiError(401, 'Admin account not found or inactive.');
  }

  return admin;
};

module.exports = {
  login,
  logout,
  getMe,
};
