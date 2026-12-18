const express = require('express');
const rateLimit = require('express-rate-limit');
const { login, logout, getMe } = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const { loginValidators } = require('../validators/auth.validator');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
    errors: [],
    data: null,
  },
});

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Admin login
 *     description: Authenticate an admin with email and password. Returns a JWT access token.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *           examples:
 *             valid:
 *               summary: Valid credentials
 *               value:
 *                 email: admin@webo.com
 *                 password: 123@Webo#
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LoginSuccessResponse'
 *             example:
 *               statusCode: 200
 *               data:
 *                 admin:
 *                   _id: 65f1a2b3c4d5e6f7a8b9c0d1
 *                   name: Super Admin
 *                   email: admin@webo.com
 *                   isActive: true
 *                   createdAt: 2026-03-17T10:00:00.000Z
 *                   updatedAt: 2026-03-17T10:00:00.000Z
 *                 accessToken: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *                 expiresIn: 1d
 *                 tokenType: Bearer
 *               message: Login successful
 *               success: true
 *       400:
 *         description: Validation error (missing or invalid fields)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               missingEmail:
 *                 summary: Missing email
 *                 value:
 *                   success: false
 *                   message: Email is required
 *                   errors:
 *                     - Email is required
 *                   data: null
 *               missingPassword:
 *                 summary: Missing password
 *                 value:
 *                   success: false
 *                   message: Password is required
 *                   errors:
 *                     - Password is required
 *                   data: null
 *               invalidEmail:
 *                 summary: Invalid email format
 *                 value:
 *                   success: false
 *                   message: Please provide a valid email address
 *                   errors:
 *                     - Please provide a valid email address
 *                   data: null
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               message: Invalid email or password
 *               errors: []
 *               data: null
 *       429:
 *         description: Too many login attempts
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               message: Too many login attempts. Please try again after 15 minutes.
 *               errors: []
 *               data: null
 */
router.post('/login', loginLimiter, loginValidators, validate, login);

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Admin logout
 *     description: Invalidate the current JWT access token. Requires authentication.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Logout successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *             example:
 *               statusCode: 200
 *               data: null
 *               message: Logout successful
 *               success: true
 *       401:
 *         description: Missing, invalid, expired, or revoked token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               missingToken:
 *                 summary: Missing token
 *                 value:
 *                   success: false
 *                   message: Authentication required. Please provide a valid access token.
 *                   errors: []
 *                   data: null
 *               invalidToken:
 *                 summary: Invalid token
 *                 value:
 *                   success: false
 *                   message: Invalid access token.
 *                   errors: []
 *                   data: null
 *               expiredToken:
 *                 summary: Expired token
 *                 value:
 *                   success: false
 *                   message: Access token has expired. Please log in again.
 *                   errors: []
 *                   data: null
 */
router.post('/logout', authenticate, logout);

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     tags:
 *       - Authentication
 *     summary: Get current admin
 *     description: Retrieve the profile of the currently authenticated admin. Requires authentication.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Admin profile retrieved
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MeSuccessResponse'
 *             example:
 *               statusCode: 200
 *               data:
 *                 admin:
 *                   _id: 65f1a2b3c4d5e6f7a8b9c0d1
 *                   name: Super Admin
 *                   email: admin@webo.com
 *                   isActive: true
 *                   createdAt: 2026-03-17T10:00:00.000Z
 *                   updatedAt: 2026-03-17T10:00:00.000Z
 *               message: Admin profile retrieved
 *               success: true
 *       401:
 *         description: Missing, invalid, expired, or revoked token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               missingToken:
 *                 summary: Missing token
 *                 value:
 *                   success: false
 *                   message: Authentication required. Please provide a valid access token.
 *                   errors: []
 *                   data: null
 *               invalidToken:
 *                 summary: Invalid token
 *                 value:
 *                   success: false
 *                   message: Invalid access token.
 *                   errors: []
 *                   data: null
 */
router.get('/me', authenticate, getMe);

module.exports = router;
