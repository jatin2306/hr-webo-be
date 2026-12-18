const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const gmailService = require('../services/gmail.service');
const env = require('../config/env');

const wantsJsonResponse = (req) =>
  req.query.format === 'json' ||
  (req.headers.accept || '').includes('application/json');

const frontendRedirect = (path, params = {}) => {
  const redirectBase = env.frontendUrl || 'http://localhost:5174';
  const redirectUrl = new URL(path, redirectBase);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      redirectUrl.searchParams.set(key, String(value));
    }
  });
  return redirectUrl.toString();
};

/**
 * @desc    Start Google OAuth connect flow
 * @route   GET /api/gmail/connect
 * @access  Private
 */
const connect = asyncHandler(async (req, res) => {
  const result = await gmailService.getConnectUrl(req.admin._id);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        authorizationUrl: result.authorizationUrl,
        state: result.state,
        expiresAt: result.expiresAt,
      },
      'Open authorizationUrl in a browser to connect a Gmail account'
    )
  );
});

/**
 * @desc    Google OAuth callback
 * @route   GET /api/gmail/callback
 * @access  Public (validated via OAuth state)
 */
const callback = asyncHandler(async (req, res) => {
  try {
    const account = await gmailService.handleOAuthCallback(req.query);

    if (wantsJsonResponse(req)) {
      return res
        .status(200)
        .json(
          new ApiResponse(
            200,
            { account },
            'Gmail account connected successfully'
          )
        );
    }

    return res.redirect(
      302,
      frontendRedirect('/gmail/connected', {
        status: 'success',
        email: account.email,
        accountId: account._id.toString(),
      })
    );
  } catch (error) {
    if (wantsJsonResponse(req)) {
      throw error;
    }

    return res.redirect(
      302,
      frontendRedirect('/gmail/connected', {
        status: 'error',
        message: error.message || 'Gmail connection failed',
      })
    );
  }
});

/**
 * @desc    List connected Gmail accounts for current admin
 * @route   GET /api/gmail/accounts
 * @access  Private
 */
const listAccounts = asyncHandler(async (req, res) => {
  const accounts = await gmailService.listAccounts(req.admin._id);

  res
    .status(200)
    .json(
      new ApiResponse(200, { accounts }, 'Gmail accounts retrieved successfully')
    );
});

/**
 * @desc    Get Gmail account connection status
 * @route   GET /api/gmail/accounts/:id/status
 * @access  Private
 */
const getAccountStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!id || !id.match(/^[a-fA-F0-9]{24}$/)) {
    throw new ApiError(400, 'Invalid Gmail account ID');
  }

  const status = await gmailService.getAccountStatus(id, req.admin._id);

  res
    .status(200)
    .json(new ApiResponse(200, status, 'Gmail account status retrieved'));
});

/**
 * @desc    Disconnect a Gmail account
 * @route   DELETE /api/gmail/accounts/:id
 * @access  Private
 */
const disconnectAccount = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!id || !id.match(/^[a-fA-F0-9]{24}$/)) {
    throw new ApiError(400, 'Invalid Gmail account ID');
  }

  await gmailService.disconnectAccount(id, req.admin._id);

  res
    .status(200)
    .json(new ApiResponse(200, null, 'Gmail account disconnected successfully'));
});

module.exports = {
  connect,
  callback,
  listAccounts,
  getAccountStatus,
  disconnectAccount,
};
