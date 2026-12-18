const express = require('express');
const {
  listEmails,
  getEmail,
  triggerSync,
  getSyncStatus,
  getAttachments,
  getClassificationStats,
} = require('../controllers/email.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

/**
 * @openapi
 * /api/emails/sync-status:
 *   get:
 *     tags: [Emails]
 *     summary: Get email sync status
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Sync status retrieved
 */
router.get('/sync-status', authenticate, getSyncStatus);

/**
 * @openapi
 * /api/emails/classification-stats:
 *   get:
 *     tags: [Emails]
 *     summary: Email classification stats
 *     description: Returns inbox counts by category. Classification AI is not enabled yet — most mail stays in `pending`.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Stats retrieved
 */
router.get('/classification-stats', authenticate, getClassificationStats);

/**
 * @openapi
 * /api/emails/sync:
 *   post:
 *     tags: [Emails]
 *     summary: Trigger manual email synchronization
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       202:
 *         description: Sync job queued
 */
router.post('/sync', authenticate, triggerSync);

/**
 * @openapi
 * /api/emails:
 *   get:
 *     tags: [Emails]
 *     summary: List synchronized emails
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: gmailAccountId
 *         schema: { type: string }
 *       - in: query
 *         name: category
 *         schema: { type: string }
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date-time }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date-time }
 *       - in: query
 *         name: hasAttachments
 *         schema: { type: boolean }
 *       - in: query
 *         name: isRead
 *         schema: { type: boolean }
 *       - in: query
 *         name: processingStatus
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Emails retrieved
 */
router.get('/', authenticate, listEmails);

/**
 * @openapi
 * /api/emails/{id}/attachments:
 *   get:
 *     tags: [Emails]
 *     summary: List email attachments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Attachments retrieved
 */
router.get('/:id/attachments', authenticate, getAttachments);

/**
 * @openapi
 * /api/emails/{id}:
 *   get:
 *     tags: [Emails]
 *     summary: Get email details
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Email retrieved
 */
router.get('/:id', authenticate, getEmail);

module.exports = router;
