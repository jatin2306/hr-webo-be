const mongoose = require('mongoose');

const SYNC_JOB_STATUS = {
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
};

const syncJobSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(SYNC_JOB_STATUS),
      default: SYNC_JOB_STATUS.QUEUED,
      index: true,
    },
    triggeredBy: {
      type: String,
      enum: ['manual', 'scheduler'],
      default: 'manual',
    },
    gmailAccountIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    accountsTotal: { type: Number, default: 0 },
    accountsCompleted: { type: Number, default: 0 },
    emailsFetched: { type: Number, default: 0 },
    emailsSkipped: { type: Number, default: 0 },
    attachmentsDownloaded: { type: Number, default: 0 },
    accountErrors: {
      type: [
        {
          gmailAccountId: mongoose.Schema.Types.ObjectId,
          email: String,
          message: String,
        },
      ],
      default: [],
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    message: { type: String, default: null },
  },
  {
    timestamps: true,
  }
);

syncJobSchema.index({ adminId: 1, createdAt: -1 });

const SyncJob = mongoose.model('SyncJob', syncJobSchema);

module.exports = SyncJob;
module.exports.SYNC_JOB_STATUS = SYNC_JOB_STATUS;
