const SyncRunLog = require('../models/SyncRunLog');
const { SYNC_RUN_STATUS } = require('../models/SyncRunLog');

const recoverInterruptedSyncRunLogs = async () => {
  const result = await SyncRunLog.updateMany(
    { status: SYNC_RUN_STATUS.RUNNING },
    {
      status: SYNC_RUN_STATUS.FAILED,
      completedAt: new Date(),
      message: 'Interrupted because the server restarted',
      error: 'Sync run was interrupted',
    }
  );

  return result.modifiedCount || 0;
};

const startSyncRunLog = async ({ trigger = 'cron' } = {}) => {
  return SyncRunLog.create({
    status: SYNC_RUN_STATUS.RUNNING,
    trigger,
    startedAt: new Date(),
    message: 'Hourly sync started',
  });
};

const updateSyncRunLog = async (logId, patch = {}) => {
  if (!logId) return null;
  return SyncRunLog.findByIdAndUpdate(logId, patch, { new: true });
};

const finishSyncRunLog = async (logId, { status, message, error, ...counts } = {}) => {
  if (!logId) return null;
  return SyncRunLog.findByIdAndUpdate(
    logId,
    {
      status: status || SYNC_RUN_STATUS.COMPLETED,
      completedAt: new Date(),
      message: message || '',
      error: error || '',
      ...counts,
    },
    { new: true }
  );
};

const listSyncRunLogs = async ({ page = 1, limit = 20 } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));

  const [logs, total] = await Promise.all([
    SyncRunLog.find()
      .sort({ startedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    SyncRunLog.countDocuments(),
  ]);

  return {
    logs,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
      hasNextPage: safePage * safeLimit < total,
      hasPrevPage: safePage > 1,
    },
  };
};

module.exports = {
  startSyncRunLog,
  updateSyncRunLog,
  finishSyncRunLog,
  listSyncRunLogs,
  recoverInterruptedSyncRunLogs,
};
