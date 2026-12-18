const express = require('express');
const {
  connect,
  callback,
  listAccounts,
  getAccountStatus,
  disconnectAccount,
} = require('../controllers/gmail.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

/**
 * @openapi
 * /api/gmail/connect:
 *   get:
 *     tags:
 *       - Gmail
 *     summary: Start Gmail OAuth connect
 *     description: |
 *       Returns a Google OAuth authorization URL. Open it in a browser to grant
 *       read-only Gmail access. Uses `access_type=offline` and `prompt=consent`
 *       so a refresh token is issued. Requires JWT authentication.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authorization URL generated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GmailConnectResponse'
 *             example:
 *               statusCode: 200
 *               success: true
 *               message: Open authorizationUrl in a browser to connect a Gmail account
 *               data:
 *                 authorizationUrl: https://accounts.google.com/o/oauth2/v2/auth?...
 *                 state: a1b2c3d4e5f6...
 *                 expiresAt: 2026-03-17T10:10:00.000Z
 *       401:
 *         description: Missing or invalid JWT
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       503:
 *         description: Google OAuth env vars not configured
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/connect', authenticate, connect);

/**
 * @openapi
 * /api/gmail/callback:
 *   get:
 *     tags:
 *       - Gmail
 *     summary: Google OAuth callback
 *     description: |
 *       Google redirects here after consent. Validates the OAuth `state` (CSRF),
 *       exchanges `code` for tokens, encrypts and stores the refresh token, then
 *       redirects to the frontend. Add `?format=json` to receive JSON instead
 *       (useful for testing). This endpoint is public but protected by state.
 *     security: []
 *     parameters:
 *       - in: query
 *         name: code
 *         schema:
 *           type: string
 *         description: Authorization code from Google
 *       - in: query
 *         name: state
 *         required: true
 *         schema:
 *           type: string
 *         description: CSRF state issued by /api/gmail/connect
 *       - in: query
 *         name: error
 *         schema:
 *           type: string
 *         description: Error returned by Google if consent was denied
 *       - in: query
 *         name: format
 *         schema:
 *           type: string
 *           enum: [json]
 *         description: When `json`, return API JSON instead of redirecting
 *     responses:
 *       200:
 *         description: Connected (only when format=json or Accept application/json)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GmailConnectedResponse'
 *       302:
 *         description: Redirects to frontend `/gmail/connected?status=success&email=...`
 *       400:
 *         description: Invalid/expired state, missing code, or Google error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               invalidState:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired OAuth state
 *                   errors: []
 *                   data: null
 *               missingCode:
 *                 value:
 *                   success: false
 *                   message: Missing authorization code
 *                   errors: []
 *                   data: null
 *       409:
 *         description: Gmail already connected by another admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/callback', callback);

/**
 * @openapi
 * /api/gmail/accounts:
 *   get:
 *     tags:
 *       - Gmail
 *     summary: List connected Gmail accounts
 *     description: Returns Gmail accounts connected by the authenticated admin. Tokens are never included.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Accounts retrieved
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GmailAccountsListResponse'
 *             example:
 *               statusCode: 200
 *               success: true
 *               message: Gmail accounts retrieved successfully
 *               data:
 *                 accounts:
 *                   - _id: 65f1a2b3c4d5e6f7a8b9c0d1
 *                     email: hr@company.com
 *                     googleAccountId: "1234567890"
 *                     connectionStatus: connected
 *                     tokenExpiry: 2026-03-17T11:00:00.000Z
 *                     lastSyncAt: null
 *                     lastError: null
 *                     connectedBy: 65f1a2b3c4d5e6f7a8b9c0aa
 *                     scopes:
 *                       - https://www.googleapis.com/auth/gmail.readonly
 *                     createdAt: 2026-03-17T10:00:00.000Z
 *                     updatedAt: 2026-03-17T10:00:00.000Z
 *       401:
 *         description: Missing or invalid JWT
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/accounts', authenticate, listAccounts);

/**
 * @openapi
 * /api/gmail/accounts/{id}/status:
 *   get:
 *     tags:
 *       - Gmail
 *     summary: Get Gmail account status
 *     description: |
 *       Returns connection status for an account owned by the current admin.
 *       If the access token is expired, the server automatically refreshes it
 *       using the encrypted refresh token.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Gmail account MongoDB ID
 *     responses:
 *       200:
 *         description: Status retrieved
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/GmailAccountStatusResponse'
 *             example:
 *               statusCode: 200
 *               success: true
 *               message: Gmail account status retrieved
 *               data:
 *                 account:
 *                   _id: 65f1a2b3c4d5e6f7a8b9c0d1
 *                   email: hr@company.com
 *                   connectionStatus: connected
 *                   tokenExpiry: 2026-03-17T12:00:00.000Z
 *                 accessTokenValid: true
 *                 tokenRefreshed: false
 *                 needsReconnect: false
 *       401:
 *         description: Unauthorized or revoked refresh token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Account not found or belongs to another admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/accounts/:id/status', authenticate, getAccountStatus);

/**
 * @openapi
 * /api/gmail/accounts/{id}:
 *   delete:
 *     tags:
 *       - Gmail
 *     summary: Disconnect Gmail account
 *     description: Revokes Google credentials when possible and deletes the local account record. Only the owning admin can disconnect.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Gmail account MongoDB ID
 *     responses:
 *       200:
 *         description: Disconnected
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *             example:
 *               statusCode: 200
 *               success: true
 *               message: Gmail account disconnected successfully
 *               data: null
 *       401:
 *         description: Missing or invalid JWT
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Account not found or belongs to another admin
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.delete('/accounts/:id', authenticate, disconnectAccount);

module.exports = router;
