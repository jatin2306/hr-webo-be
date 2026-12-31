const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const gmailRoutes = require('./gmail.routes');
const emailRoutes = require('./email.routes');
const candidateRoutes = require('./candidate.routes');
const resumeRoutes = require('./resume.routes');
const publicRoutes = require('./public.routes');
const contactInquiryRoutes = require('./contactInquiry.routes');
const syncRunLogRoutes = require('./syncRunLog.routes');
const jobPostingRoutes = require('./jobPosting.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/gmail', gmailRoutes);
router.use('/emails', emailRoutes);
router.use('/candidates', candidateRoutes);
router.use('/resumes', resumeRoutes);
router.use('/contact-inquiries', contactInquiryRoutes);
router.use('/sync-logs', syncRunLogRoutes);
router.use('/jobs', jobPostingRoutes);
router.use('/public', publicRoutes);

module.exports = router;
