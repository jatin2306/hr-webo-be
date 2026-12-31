const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const { authenticate } = require('../middlewares/auth');
const { listSyncRunLogs } = require('../services/syncRunLog.service');

const router = express.Router();

router.use(authenticate);

/**
 * @openapi
 * /api/sync-logs:
 *   get:
 *     tags: [Sync Logs]
 *     summary: Hourly sync run history
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const result = await listSyncRunLogs(req.query);
    res
      .status(200)
      .json(new ApiResponse(200, result, 'Sync run history retrieved successfully'));
  })
);

module.exports = router;
