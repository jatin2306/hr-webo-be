const mongoose = require('mongoose');

const RESUME_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  PROCESSED: 'processed',
  FAILED: 'failed',
};

const resumeSchema = new mongoose.Schema(
  {
    candidate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Candidate',
      default: null,
      index: true,
    },
    email: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Email',
      default: null,
      index: true,
    },
    emailAttachmentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    gmailAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailAccount',
      default: null,
    },
    connectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true,
    },
    originalFilename: { type: String, required: true, trim: true },
    mimeType: { type: String, default: 'application/octet-stream' },
    size: { type: Number, default: 0 },
    contentHash: { type: String, default: null, index: true },
    storageKey: { type: String, default: null },
    storageUrl: { type: String, default: null },
    storageProvider: {
      type: String,
      enum: ['s3', 'local', 'gridfs', 'none'],
      default: 'none',
    },
    version: { type: Number, default: 1 },
    isDuplicateFile: { type: Boolean, default: false },
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Resume',
      default: null,
    },
    extractionStatus: {
      type: String,
      enum: Object.values(RESUME_STATUS),
      default: RESUME_STATUS.PENDING,
      index: true,
    },
    extractionError: { type: String, default: null },
    extractedTextPreview: { type: String, default: null },
    ocrUsed: { type: Boolean, default: false },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

resumeSchema.index({ connectedBy: 1, createdAt: -1 });
resumeSchema.index({ candidate: 1, version: 1 });

const Resume = mongoose.model('Resume', resumeSchema);

module.exports = Resume;
module.exports.RESUME_STATUS = RESUME_STATUS;
module.exports.EXTRACTION_STATUS = RESUME_STATUS;
