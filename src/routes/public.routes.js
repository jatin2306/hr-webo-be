const express = require('express');
const rateLimit = require('express-rate-limit');
const { submitApplication } = require('../controllers/jobApplication.controller');
const uploadResume = require('../middlewares/uploadResume');

const router = express.Router();

const jobApplicationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message:
      'Too many job applications from this IP. Please try again after 15 minutes.',
    errors: [],
    data: null,
  },
});

/**
 * @openapi
 * /api/public/job-applications:
 *   post:
 *     tags: [Public]
 *     summary: Submit a job application from the company website
 *     description: |
 *       Public multipart endpoint for website applicants.
 *       Creates or updates a Candidate (source=`website`) and stores the resume
 *       via existing S3/local storage, then runs the existing resume parser.
 *       Duplicate detection uses normalized email. Existing recruitment status,
 *       interviews, and history are preserved on update.
 *       Spam protection: honeypot fields `website`, `companyUrl`, or `fax` (leave empty).
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - fullName
 *               - email
 *               - phone
 *               - appliedPosition
 *               - jobId
 *               - totalExperience
 *               - currentLocation
 *               - primarySkills
 *               - expectedCtc
 *               - noticePeriod
 *               - resume
 *             properties:
 *               fullName:
 *                 type: string
 *                 example: Anita Sharma
 *               email:
 *                 type: string
 *                 format: email
 *                 example: anita.sharma@example.com
 *               phone:
 *                 type: string
 *                 example: "+91 98765 43210"
 *               appliedPosition:
 *                 type: string
 *                 description: Job position applying for
 *                 example: Full Stack Developer
 *               jobId:
 *                 type: string
 *                 description: Job / opening ID from the company website listing
 *                 example: "job-fullstack-001"
 *               totalExperience:
 *                 type: string
 *                 example: "4"
 *               currentLocation:
 *                 type: string
 *                 example: Bengaluru
 *               primarySkills:
 *                 type: string
 *                 description: Comma-separated skills
 *                 example: React, Node.js, MongoDB
 *               currentCtc:
 *                 type: string
 *                 description: Optional current CTC
 *                 example: "12 LPA"
 *               expectedCtc:
 *                 type: string
 *                 example: "18 LPA"
 *               noticePeriod:
 *                 type: string
 *                 example: 30 days
 *               linkedinUrl:
 *                 type: string
 *                 format: uri
 *                 example: https://linkedin.com/in/anitasharma
 *               resume:
 *                 type: string
 *                 format: binary
 *                 description: PDF, DOC, or DOCX
 *               website:
 *                 type: string
 *                 description: Honeypot — leave empty
 *               companyUrl:
 *                 type: string
 *                 description: Honeypot — leave empty
 *               fax:
 *                 type: string
 *                 description: Honeypot — leave empty
 *     responses:
 *       201:
 *         description: Application accepted
 *       400:
 *         description: Validation or file error
 *       429:
 *         description: Rate limited
 */
router.post(
  '/job-applications',
  jobApplicationLimiter,
  uploadResume,
  submitApplication
);

module.exports = router;
