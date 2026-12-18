const mongoose = require('mongoose');

const PROCESSING_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  PROCESSED: 'processed',
  FAILED: 'failed',
};

const EMAIL_CATEGORY = {
  PENDING: 'pending',
  CANDIDATE_APPLICATION: 'candidate_application',
  SALES_LEAD: 'sales_lead',
  BUSINESS_ENQUIRY: 'business_enquiry',
};

const attachmentSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    mimeType: { type: String, default: 'application/octet-stream' },
    size: { type: Number, default: 0 },
    gmailAttachmentId: { type: String, default: null },
    storageKey: { type: String, default: null },
    storageUrl: { type: String, default: null },
    storageProvider: {
      type: String,
      enum: ['s3', 'local', 'gridfs', 'none'],
      default: 'none',
    },
    downloaded: { type: Boolean, default: false },
    skippedReason: { type: String, default: null },
  },
  { _id: true }
);

const emailSchema = new mongoose.Schema(
  {
    gmailAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailAccount',
      required: true,
      index: true,
    },
    connectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true,
    },
    gmailMessageId: {
      type: String,
      required: true,
      trim: true,
    },
    threadId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    senderName: {
      type: String,
      default: '',
      trim: true,
    },
    senderEmail: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
      index: true,
    },
    recipient: {
      type: String,
      default: '',
      trim: true,
    },
    subject: {
      type: String,
      default: '(no subject)',
      trim: true,
      index: true,
    },
    bodyText: {
      type: String,
      default: '',
    },
    bodyHtml: {
      type: String,
      default: '',
    },
    snippet: {
      type: String,
      default: '',
    },
    receivedAt: {
      type: Date,
      required: true,
      index: true,
    },
    hasAttachments: {
      type: Boolean,
      default: false,
      index: true,
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    processingStatus: {
      type: String,
      enum: Object.values(PROCESSING_STATUS),
      default: PROCESSING_STATUS.PENDING,
      index: true,
    },
    category: {
      type: String,
      enum: Object.values(EMAIL_CATEGORY),
      default: EMAIL_CATEGORY.PENDING,
      index: true,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    labelIds: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

emailSchema.index(
  { gmailAccount: 1, gmailMessageId: 1 },
  { unique: true }
);
emailSchema.index({ connectedBy: 1, receivedAt: -1 });
emailSchema.index({
  subject: 'text',
  senderName: 'text',
  senderEmail: 'text',
  bodyText: 'text',
});

const Email = mongoose.model('Email', emailSchema);

module.exports = Email;
module.exports.PROCESSING_STATUS = PROCESSING_STATUS;
module.exports.EMAIL_CATEGORY = EMAIL_CATEGORY;
