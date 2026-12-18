const express = require('express');
const {
  listCandidates,
  getStats,
  getMeta,
  getCandidate,
  reprocess,
  getResumes,
  triggerProcess,
  updateCandidate,
  updateStatus,
  addInterview,
  updateInterview,
  updateEvaluation,
  rejectCandidate,
  getHistory,
} = require('../controllers/candidate.controller');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /api/candidates/stats:
 *   get:
 *     tags: [Candidates]
 *     summary: Candidate recruitment & extraction stats
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Stats including status breakdown (new, shortlisted, hired, etc.)
 */
router.get('/stats', getStats);

/**
 * @openapi
 * /api/candidates/meta:
 *   get:
 *     tags: [Candidates]
 *     summary: Recruitment metadata
 *     description: Status options, rejection reasons, interview result enums.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Metadata retrieved
 */
router.get('/meta', getMeta);

/**
 * @openapi
 * /api/candidates/process:
 *   post:
 *     tags: [Candidates]
 *     summary: Queue resume processing for candidate emails
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       202:
 *         description: Processing queued
 */
router.post('/process', triggerProcess);

/**
 * @openapi
 * /api/candidates:
 *   get:
 *     tags: [Candidates]
 *     summary: List candidates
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
 *         schema:
 *           type: string
 *           enum: [new, under_review, shortlisted, interview_scheduled, interview_completed, selected, offer_released, hired, rejected, on_hold]
 *       - in: query
 *         name: source
 *         schema:
 *           type: string
 *           enum: [gmail, website]
 *       - in: query
 *         name: appliedPosition
 *         schema: { type: string }
 *       - in: query
 *         name: jobId
 *         schema: { type: string }
 *       - in: query
 *         name: extractionStatus
 *         schema: { type: string }
 *       - in: query
 *         name: needsManualReview
 *         schema: { type: boolean }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string }
 *       - in: query
 *         name: sortOrder
 *         schema: { type: string, enum: [asc, desc] }
 *     responses:
 *       200:
 *         description: Candidates retrieved
 */
router.get('/', listCandidates);

/**
 * @openapi
 * /api/candidates/{id}/reprocess:
 *   post:
 *     tags: [Candidates]
 *     summary: Reprocess candidate resume extraction
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Reprocessed
 */
router.post('/:id/reprocess', reprocess);

/**
 * @openapi
 * /api/candidates/{id}/resumes:
 *   get:
 *     tags: [Candidates]
 *     summary: List resume versions for a candidate
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Resumes retrieved
 */
router.get('/:id/resumes', getResumes);

/**
 * @openapi
 * /api/candidates/{id}/history:
 *   get:
 *     tags: [Candidates]
 *     summary: Candidate activity history
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: History retrieved
 */
router.get('/:id/history', getHistory);

/**
 * @openapi
 * /api/candidates/{id}/status:
 *   patch:
 *     tags: [Candidates]
 *     summary: Update candidate recruitment status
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
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [new, under_review, shortlisted, interview_scheduled, interview_completed, selected, offer_released, hired, on_hold]
 *               note:
 *                 type: string
 *           example:
 *             status: shortlisted
 *             note: Strong React profile
 *     responses:
 *       200:
 *         description: Status updated
 *       400:
 *         description: Invalid status or rejection must use /reject
 */
router.patch('/:id/status', updateStatus);

/**
 * @openapi
 * /api/candidates/{id}/interviews:
 *   post:
 *     tags: [Candidates]
 *     summary: Add an interview round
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
 *               roundName: { type: string }
 *               interviewDate: { type: string, format: date-time }
 *               interviewerName: { type: string }
 *               feedback: { type: string }
 *               rating: { type: integer, minimum: 1, maximum: 5 }
 *               result: { type: string, enum: [pending, passed, failed, on_hold] }
 *               status: { type: string, enum: [scheduled, completed, cancelled] }
 *           example:
 *             roundName: Technical Round 1
 *             interviewDate: 2026-03-20T10:00:00.000Z
 *             interviewerName: Priya Sharma
 *     responses:
 *       201:
 *         description: Interview round added
 */
router.post('/:id/interviews', addInterview);

/**
 * @openapi
 * /api/candidates/{id}/interviews/{roundId}:
 *   patch:
 *     tags: [Candidates]
 *     summary: Update interview round / feedback
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *       - in: path
 *         name: roundId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               feedback: { type: string }
 *               rating: { type: integer, minimum: 1, maximum: 5 }
 *               result: { type: string, enum: [pending, passed, failed, on_hold] }
 *               status: { type: string, enum: [scheduled, completed, cancelled] }
 *               interviewerName: { type: string }
 *               interviewDate: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Interview updated
 */
router.patch('/:id/interviews/:roundId', updateInterview);

/**
 * @openapi
 * /api/candidates/{id}/evaluation:
 *   put:
 *     tags: [Candidates]
 *     summary: Rule-based evaluation against job requirements
 *     description: |
 *       Provide required/preferred skills and optional min experience.
 *       If no requirements are sent, overallMatchPercentage is null (Not Evaluated).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               requiredSkills:
 *                 type: array
 *                 items: { type: string }
 *               preferredSkills:
 *                 type: array
 *                 items: { type: string }
 *               minExperienceYears: { type: number }
 *               notes: { type: string }
 *           example:
 *             requiredSkills: [React, Node.js, MongoDB]
 *             preferredSkills: [TypeScript, AWS]
 *             minExperienceYears: 3
 *     responses:
 *       200:
 *         description: Evaluation updated
 */
router.put('/:id/evaluation', updateEvaluation);

/**
 * @openapi
 * /api/candidates/{id}/reject:
 *   post:
 *     tags: [Candidates]
 *     summary: Reject candidate with required reason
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
 *             required: [reason, stage, comments]
 *             properties:
 *               reason:
 *                 type: string
 *                 description: Suggested or custom reason
 *               stage: { type: string }
 *               comments: { type: string }
 *               customReason: { type: string }
 *           example:
 *             reason: Skills Mismatch
 *             stage: technical_interview
 *             comments: Weak system design fundamentals
 *     responses:
 *       200:
 *         description: Candidate rejected
 *       400:
 *         description: Missing reason or stage
 */
router.post('/:id/reject', rejectCandidate);

/**
 * @openapi
 * /api/candidates/{id}:
 *   get:
 *     tags: [Candidates]
 *     summary: Get candidate details (includes recruitmentDetails)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Candidate retrieved with interviews, evaluation, rejection, history
 *   patch:
 *     tags: [Candidates]
 *     summary: Update candidate profile fields
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Candidate updated
 */
router.get('/:id', getCandidate);
router.patch('/:id', updateCandidate);

module.exports = router;
