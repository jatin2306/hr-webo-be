const express = require('express');
const {
  listInquiries,
  getStats,
  getInquiry,
  updateStatus,
  addNote,
  deleteInquiry,
} = require('../controllers/contactInquiry.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /api/contact-inquiries/stats:
 *   get:
 *     tags: [Contact Inquiries]
 *     summary: Contact inquiry counts
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Total, unread, and today counts
 */
router.get('/stats', getStats);

/**
 * @openapi
 * /api/contact-inquiries:
 *   get:
 *     tags: [Contact Inquiries]
 *     summary: List website contact inquiries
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
 *         name: status
 *         schema: { type: string }
 *       - in: query
 *         name: projectType
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated contact inquiries
 */
router.get('/', listInquiries);

/**
 * @openapi
 * /api/contact-inquiries/{id}:
 *   get:
 *     tags: [Contact Inquiries]
 *     summary: Get one contact inquiry
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Inquiry details
 */
router.get('/:id', getInquiry);

/**
 * @openapi
 * /api/contact-inquiries/{id}:
 *   patch:
 *     tags: [Contact Inquiries]
 *     summary: Update contact inquiry status
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [new, read, archived]
 *     responses:
 *       200:
 *         description: Inquiry updated
 */
router.patch('/:id', updateStatus);

/**
 * @openapi
 * /api/contact-inquiries/{id}/notes:
 *   post:
 *     tags: [Contact Inquiries]
 *     summary: Add a note to a contact inquiry
 *     security:
 *       - bearerAuth: []
 */
router.post('/:id/notes', addNote);

/**
 * @openapi
 * /api/contact-inquiries/{id}:
 *   delete:
 *     tags: [Contact Inquiries]
 *     summary: Delete a contact inquiry
 *     security:
 *       - bearerAuth: []
 */
router.delete('/:id', deleteInquiry);

module.exports = router;
