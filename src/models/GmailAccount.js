const mongoose = require('mongoose');

const CONNECTION_STATUS = {
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  ERROR: 'error',
  REVOKED: 'revoked',
};

const gmailAccountSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Gmail address is required'],
      lowercase: true,
      trim: true,
    },
    googleAccountId: {
      type: String,
      required: [true, 'Google account ID is required'],
      trim: true,
    },
    accessToken: {
      type: String,
      required: true,
      select: false,
    },
    refreshToken: {
      type: String,
      required: true,
      select: false,
    },
    tokenExpiry: {
      type: Date,
      required: true,
    },
    scopes: {
      type: [String],
      default: [],
    },
    connectionStatus: {
      type: String,
      enum: Object.values(CONNECTION_STATUS),
      default: CONNECTION_STATUS.CONNECTED,
    },
    lastSyncAt: {
      type: Date,
      default: null,
    },
    lastSyncStartedAt: {
      type: Date,
      default: null,
    },
    historyId: {
      type: String,
      default: null,
    },
    syncStatus: {
      type: String,
      enum: ['idle', 'syncing', 'error'],
      default: 'idle',
    },
    lastError: {
      type: String,
      default: null,
    },
    connectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.accessToken;
        delete ret.refreshToken;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// One Gmail mailbox can only be linked once globally
gmailAccountSchema.index({ email: 1 }, { unique: true });
gmailAccountSchema.index({ googleAccountId: 1 }, { unique: true });
gmailAccountSchema.index({ connectedBy: 1, email: 1 });

const GmailAccount = mongoose.model('GmailAccount', gmailAccountSchema);

module.exports = GmailAccount;
module.exports.CONNECTION_STATUS = CONNECTION_STATUS;
