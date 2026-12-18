const express = require('express');
const {
  listResumes,
  downloadResume,
} = require('../controllers/resume.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /api/resumes:
 *   get:
 *     tags: [Resumes]
 *     summary: List stored resumes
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
 *         name: extractionStatus
 *         schema: { type: string }
 *       - in: query
 *         name: candidateId
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Resumes retrieved
 */
router.get('/', listResumes);

/**
 * @openapi
 * /api/resumes/{id}/download:
 *   get:
 *     tags: [Resumes]
 *     summary: Download a resume file
 *     description: Streams the file for local storage, or returns a signed S3 URL when using AWS.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: File stream or download URL
 */
router.get('/:id/download', downloadResume);

module.exports = router;
