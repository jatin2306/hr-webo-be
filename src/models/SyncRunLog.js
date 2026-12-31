const mongoose = require('mongoose');

const SYNC_RUN_STATUS = {
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  SKIPPED: 'skipped',
};

const syncRunLogSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: Object.values(SYNC_RUN_STATUS),
      default: SYNC_RUN_STATUS.RUNNING,
      index: true,
    },
    trigger: {
      type: String,
      enum: ['cron', 'startup', 'manual'],
      default: 'cron',
    },
    startedAt: { type: Date, default: Date.now, index: true },
    completedAt: { type: Date, default: null },
    accounts: { type: Number, default: 0 },
    emailsFetched: { type: Number, default: 0 },
    emailsSkipped: { type: Number, default: 0 },
    attachmentsDownloaded: { type: Number, default: 0 },
    resumesProcessed: { type: Number, default: 0 },
    resumesFailed: { type: Number, default: 0 },
    inquiriesMapped: { type: Number, default: 0 },
    message: { type: String, default: '' },
    error: { type: String, default: '' },
  },
  { timestamps: true }
);

syncRunLogSchema.index({ startedAt: -1 });

const SyncRunLog = mongoose.model('SyncRunLog', syncRunLogSchema);

module.exports = SyncRunLog;
module.exports.SYNC_RUN_STATUS = SYNC_RUN_STATUS;
