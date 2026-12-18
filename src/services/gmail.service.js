const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const { encrypt, decrypt } = require('../utils/tokenCrypto');
const {
  createOAuth2Client,
  getAuthorizationUrl,
  google,
  GMAIL_SCOPES,
} = require('../config/google');
const GmailAccount = require('../models/GmailAccount');
const { CONNECTION_STATUS } = require('../models/GmailAccount');
const OAuthState = require('../models/OAuthState');
const env = require('../config/env');

const STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_REFRESH_BUFFER_MS = 60 * 1000;

const assertGoogleConfigured = () => {
  if (!env.googleClientId || !env.googleClientSecret || !env.googleRedirectUri) {
    throw new ApiError(
      503,
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.'
    );
  }
};

/**
 * Sanitize Gmail account for API responses (never expose tokens).
 * @param {object} account
 * @returns {object}
 */
const toPublicAccount = (account) => {
  const obj = typeof account.toJSON === 'function' ? account.toJSON() : { ...account };
  delete obj.accessToken;
  delete obj.refreshToken;
  return obj;
};

/**
 * Start OAuth connect flow for the authenticated admin.
 * @param {string} adminId
 * @returns {Promise<{ authorizationUrl: string, state: string, expiresAt: Date }>}
 */
const getConnectUrl = async (adminId) => {
  assertGoogleConfigured();

  const state = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + STATE_TTL_MS);

  await OAuthState.create({
    state,
    adminId,
    expiresAt,
  });

  const authorizationUrl = getAuthorizationUrl(state);

  return { authorizationUrl, state, expiresAt };
};

/**
 * Validate and consume a one-time OAuth state.
 * @param {string} state
 * @returns {Promise<import('mongoose').Types.ObjectId>}
 */
const consumeOAuthState = async (state) => {
  if (!state) {
    throw new ApiError(400, 'Missing OAuth state parameter');
  }

  const record = await OAuthState.findOneAndDelete({
    state,
    expiresAt: { $gt: new Date() },
  });

  if (!record) {
    throw new ApiError(400, 'Invalid or expired OAuth state');
  }

  return record.adminId;
};

/**
 * Handle Google OAuth callback: exchange code, store encrypted tokens.
 * @param {{ code?: string, state?: string, error?: string }} query
 * @returns {Promise<object>}
 */
const handleOAuthCallback = async (query) => {
  assertGoogleConfigured();

  if (query.error) {
    throw new ApiError(
      400,
      `Google authorization failed: ${query.error}`
    );
  }

  if (!query.code) {
    throw new ApiError(400, 'Missing authorization code');
  }

  const adminId = await consumeOAuthState(query.state);
  const oauth2Client = createOAuth2Client();

  let tokens;

  try {
    const result = await oauth2Client.getToken(query.code);
    tokens = result.tokens;
  } catch (error) {
    throw new ApiError(
      400,
      `Failed to exchange authorization code: ${error.message}`
    );
  }

  if (!tokens.access_token) {
    throw new ApiError(400, 'Google did not return an access token');
  }

  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
  let profile;

  try {
    const { data } = await oauth2.userinfo.get();
    profile = data;
  } catch (error) {
    throw new ApiError(400, `Failed to fetch Google profile: ${error.message}`);
  }

  if (!profile?.id || !profile?.email) {
    throw new ApiError(400, 'Google profile is missing email or account ID');
  }

  const email = profile.email.toLowerCase();
  const googleAccountId = profile.id;
  const tokenExpiry = tokens.expiry_date
    ? new Date(tokens.expiry_date)
    : new Date(Date.now() + 3600 * 1000);

  const encryptedAccess = encrypt(tokens.access_token);

  const existing = await GmailAccount.findOne({
    $or: [{ email }, { googleAccountId }],
  }).select('+refreshToken');

  if (existing && existing.connectedBy.toString() !== adminId.toString()) {
    throw new ApiError(
      409,
      'This Gmail account is already connected by another admin'
    );
  }

  let encryptedRefresh;

  if (tokens.refresh_token) {
    encryptedRefresh = encrypt(tokens.refresh_token);
  } else if (existing?.refreshToken) {
    encryptedRefresh = existing.refreshToken;
  } else {
    throw new ApiError(
      400,
      'Google did not return a refresh token. Remove app access in Google Account settings and reconnect with consent.'
    );
  }

  const account = await GmailAccount.findOneAndUpdate(
    { email },
    {
      email,
      googleAccountId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      tokenExpiry,
      scopes: tokens.scope ? tokens.scope.split(' ') : GMAIL_SCOPES,
      connectionStatus: CONNECTION_STATUS.CONNECTED,
      lastError: null,
      connectedBy: adminId,
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
      runValidators: true,
    }
  );

  return toPublicAccount(account);
};

/**
 * List Gmail accounts connected by the current admin.
 * @param {string} adminId
 * @returns {Promise<object[]>}
 */
const listAccounts = async (adminId) => {
  const accounts = await GmailAccount.find({ connectedBy: adminId }).sort({
    createdAt: -1,
  });

  return accounts.map(toPublicAccount);
};

/**
 * Load an account owned by the admin (with token fields when needed).
 * @param {string} accountId
 * @param {string} adminId
 * @param {{ withTokens?: boolean }} options
 */
const getOwnedAccount = async (accountId, adminId, options = {}) => {
  let query = GmailAccount.findOne({
    _id: accountId,
    connectedBy: adminId,
  });

  if (options.withTokens) {
    query = query.select('+accessToken +refreshToken');
  }

  const account = await query;

  if (!account) {
    throw new ApiError(404, 'Gmail account not found');
  }

  return account;
};

/**
 * Refresh Google access token using the stored encrypted refresh token.
 * @param {import('mongoose').Document} account - must include token fields
 * @returns {Promise<import('mongoose').Document>}
 */
const refreshAccessToken = async (account) => {
  assertGoogleConfigured();

  let refreshTokenPlain;

  try {
    refreshTokenPlain = decrypt(account.refreshToken);
  } catch {
    account.connectionStatus = CONNECTION_STATUS.ERROR;
    account.lastError = 'Failed to decrypt refresh token';
    await account.save();
    throw new ApiError(500, 'Failed to decrypt stored refresh token');
  }

  const oauth2Client = createOAuth2Client({
    refreshToken: refreshTokenPlain,
  });

  try {
    await oauth2Client.getAccessToken();
    const credentials = oauth2Client.credentials;

    if (!credentials.access_token) {
      throw new Error('No access token returned');
    }

    account.accessToken = encrypt(credentials.access_token);
    account.tokenExpiry = credentials.expiry_date
      ? new Date(credentials.expiry_date)
      : new Date(Date.now() + 3600 * 1000);

    if (credentials.refresh_token) {
      account.refreshToken = encrypt(credentials.refresh_token);
    }

    account.connectionStatus = CONNECTION_STATUS.CONNECTED;
    account.lastError = null;
    await account.save();

    return account;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    const message = error.message || 'Token refresh failed';
    const revoked =
      /invalid_grant|revoked|expired/i.test(message) ||
      error.response?.data?.error === 'invalid_grant';

    account.connectionStatus = revoked
      ? CONNECTION_STATUS.REVOKED
      : CONNECTION_STATUS.ERROR;
    account.lastError = message;
    await account.save();

    throw new ApiError(
      revoked ? 401 : 502,
      revoked
        ? 'Gmail authorization has been revoked. Please reconnect the account.'
        : `Failed to refresh Gmail access token: ${message}`
    );
  }
};

/**
 * Ensure the account has a valid (non-expired) access token.
 * @param {import('mongoose').Document} account
 * @returns {Promise<import('mongoose').Document>}
 */
const ensureValidAccessToken = async (account) => {
  const expiresSoon =
    !account.tokenExpiry ||
    account.tokenExpiry.getTime() <= Date.now() + ACCESS_TOKEN_REFRESH_BUFFER_MS;

  if (expiresSoon) {
    return refreshAccessToken(account);
  }

  return account;
};

/**
 * Get connection status; attempts token refresh if expired.
 * @param {string} accountId
 * @param {string} adminId
 * @returns {Promise<object>}
 */
const getAccountStatus = async (accountId, adminId) => {
  const account = await getOwnedAccount(accountId, adminId, {
    withTokens: true,
  });

  let tokenRefreshed = false;
  let accessTokenValid = false;

  if (
    account.connectionStatus === CONNECTION_STATUS.REVOKED ||
    account.connectionStatus === CONNECTION_STATUS.DISCONNECTED
  ) {
    return {
      account: toPublicAccount(account),
      accessTokenValid: false,
      tokenRefreshed: false,
      needsReconnect:
        account.connectionStatus === CONNECTION_STATUS.REVOKED,
    };
  }

  try {
    const beforeExpiry = account.tokenExpiry;
    const updated = await ensureValidAccessToken(account);
    tokenRefreshed =
      !beforeExpiry ||
      updated.tokenExpiry.getTime() !== beforeExpiry.getTime();
    accessTokenValid =
      updated.connectionStatus === CONNECTION_STATUS.CONNECTED &&
      updated.tokenExpiry.getTime() > Date.now();
  } catch (error) {
    const fresh = await GmailAccount.findById(accountId);
    return {
      account: toPublicAccount(fresh || account),
      accessTokenValid: false,
      tokenRefreshed: false,
      needsReconnect:
        (fresh || account).connectionStatus === CONNECTION_STATUS.REVOKED,
      error: error.message,
    };
  }

  const fresh = await GmailAccount.findById(accountId);

  return {
    account: toPublicAccount(fresh),
    accessTokenValid,
    tokenRefreshed,
    needsReconnect: false,
  };
};

/**
 * Load account with tokens, refresh if needed, return Gmail API client.
 * @param {string} accountId
 * @returns {Promise<{ gmail: object, account: import('mongoose').Document, auth: object }>}
 */
const getAuthenticatedGmailClient = async (accountId) => {
  assertGoogleConfigured();

  let account = await GmailAccount.findById(accountId).select(
    '+accessToken +refreshToken'
  );

  if (!account) {
    throw new ApiError(404, 'Gmail account not found');
  }

  if (
    account.connectionStatus === CONNECTION_STATUS.REVOKED ||
    account.connectionStatus === CONNECTION_STATUS.DISCONNECTED
  ) {
    throw new ApiError(
      400,
      `Gmail account is ${account.connectionStatus}. Please reconnect.`
    );
  }

  account = await ensureValidAccessToken(account);

  const accessToken = decrypt(account.accessToken);
  const refreshToken = decrypt(account.refreshToken);
  const auth = createOAuth2Client({ accessToken, refreshToken });
  const gmail = google.gmail({ version: 'v1', auth });

  return { gmail, account, auth };
};

/**
 * Disconnect a Gmail account (revoke when possible, then delete).
 * @param {string} accountId
 * @param {string} adminId
 */
const disconnectAccount = async (accountId, adminId) => {
  const account = await getOwnedAccount(accountId, adminId, {
    withTokens: true,
  });

  try {
    const refreshTokenPlain = decrypt(account.refreshToken);
    const oauth2Client = createOAuth2Client({
      refreshToken: refreshTokenPlain,
    });
    await oauth2Client.revokeCredentials();
  } catch {
    // Still remove local record if Google revoke fails (already revoked, etc.)
  }

  await GmailAccount.deleteOne({ _id: account._id });
};

module.exports = {
  getConnectUrl,
  handleOAuthCallback,
  listAccounts,
  getAccountStatus,
  disconnectAccount,
  ensureValidAccessToken,
  refreshAccessToken,
  getOwnedAccount,
  getAuthenticatedGmailClient,
  toPublicAccount,
};
