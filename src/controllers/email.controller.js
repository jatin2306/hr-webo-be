const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const emailService = require('../services/email.service');
const emailSyncService = require('../services/emailSync.service');
const { enqueueSyncJob } = require('../jobs/emailSync.queue');

/**
 * @desc    List synchronized emails
 * @route   GET /api/emails
 * @access  Private
 */
const listEmails = asyncHandler(async (req, res) => {
  const result = await emailService.listEmails(req.admin._id, req.query);

  res
    .status(200)
    .json(new ApiResponse(200, result, 'Emails retrieved successfully'));
});

/**
 * @desc    Get email by ID
 * @route   GET /api/emails/:id
 * @access  Private
 */
const getEmail = asyncHandler(async (req, res) => {
  const email = await emailService.getEmailById(req.admin._id, req.params.id);

  res
    .status(200)
    .json(new ApiResponse(200, { email }, 'Email retrieved successfully'));
});

/**
 * @desc    Trigger manual email synchronization
 * @route   POST /api/emails/sync
 * @access  Private
 */
const triggerSync = asyncHandler(async (req, res) => {
  const gmailAccountIds = Array.isArray(req.body?.gmailAccountIds)
    ? req.body.gmailAccountIds
    : req.body?.gmailAccountId
      ? [req.body.gmailAccountId]
      : [];

  const job = await emailSyncService.createSyncJob({
    adminId: req.admin._id,
    gmailAccountIds,
    triggeredBy: 'manual',
  });

  const enqueueResult = await enqueueSyncJob(job._id.toString());

  res.status(202).json(
    new ApiResponse(
      202,
      {
        syncJob: job,
        queue: enqueueResult.mode,
      },
      'Email synchronization queued'
    )
  );
});

/**
 * @desc    Get synchronization status
 * @route   GET /api/emails/sync-status
 * @access  Private
 */
const getSyncStatus = asyncHandler(async (req, res) => {
  const status = await emailSyncService.getSyncStatus(req.admin._id);

  res
    .status(200)
    .json(new ApiResponse(200, status, 'Sync status retrieved successfully'));
});

/**
 * @desc    Classification / inbox stats (counts only; no AI yet)
 * @route   GET /api/emails/classification-stats
 * @access  Private
 */
const getClassificationStats = asyncHandler(async (req, res) => {
  const stats = await emailService.getClassificationStats(req.admin._id);

  res
    .status(200)
    .json(
      new ApiResponse(200, stats, 'Email classification stats retrieved')
    );
});

/**
 * @desc    List attachments for an email
 * @route   GET /api/emails/:id/attachments
 * @access  Private
 */
const getAttachments = asyncHandler(async (req, res) => {
  const data = await emailService.getEmailAttachments(
    req.admin._id,
    req.params.id
  );

  res
    .status(200)
    .json(
      new ApiResponse(200, data, 'Email attachments retrieved successfully')
    );
});

module.exports = {
  listEmails,
  getEmail,
  triggerSync,
  getSyncStatus,
  getAttachments,
  getClassificationStats,
};
