const { google } = require('googleapis');
const env = require('./env');

/**
 * Minimum Gmail scopes: read mail (headers, body, attachments).
 * No send / delete / modify.
 */
const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

/**
 * Create a configured OAuth2 client for Google / Gmail.
 * @param {{ accessToken?: string, refreshToken?: string }=} tokens
 * @returns {import('google-auth-library').OAuth2Client}
 */
const createOAuth2Client = (tokens = {}) => {
  if (!env.googleClientId || !env.googleClientSecret || !env.googleRedirectUri) {
    const err = new Error(
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.'
    );
    err.statusCode = 503;
    throw err;
  }

  const client = new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    env.googleRedirectUri
  );

  if (tokens.accessToken || tokens.refreshToken) {
    client.setCredentials({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
    });
  }

  return client;
};

/**
 * Build the Google consent-screen URL.
 * @param {string} state
 * @returns {string}
 */
const getAuthorizationUrl = (state) => {
  const client = createOAuth2Client();

  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: GMAIL_SCOPES,
    state,
  });
};

module.exports = {
  GMAIL_SCOPES,
  createOAuth2Client,
  getAuthorizationUrl,
  google,
};
