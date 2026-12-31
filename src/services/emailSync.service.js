const Email = require('../models/Email');
const GmailAccount = require('../models/GmailAccount');
const { CONNECTION_STATUS } = require('../models/GmailAccount');
const SyncJob = require('../models/SyncJob');
const { SYNC_JOB_STATUS } = require('../models/SyncJob');
const {
  getAuthenticatedGmailClient,
} = require('./gmail.service');
const { parseGmailMessage } = require('../utils/gmailMessage');
const { evaluateAttachment } = require('../utils/attachmentFilter');
const { storeAttachment } = require('../utils/storage');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRateLimitError = (error) => {
  const status = error?.code || error?.response?.status;
  const reason =
    error?.errors?.[0]?.reason ||
    error?.response?.data?.error?.errors?.[0]?.reason;
  return (
    status === 429 ||
    status === 403 ||
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded'
  );
};

/**
 * Call a Gmail API function with basic retry/backoff on rate limits.
 */
const withGmailRetry = async (fn, { retries = 4 } = {}) => {
  let attempt = 0;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= retries) {
        throw error;
      }
      const delay = Math.min(30000, 1000 * 2 ** attempt);
      await sleep(delay);
      attempt += 1;
    }
  }
};

/**
 * Download and store allowed attachments for a parsed message.
 */
const downloadAttachments = async ({
  gmail,
  account,
  messageId,
  attachments,
}) => {
  let downloadedCount = 0;
  const result = [];

  for (const meta of attachments) {
    const evaluation = evaluateAttachment(meta);

    if (!evaluation.allowed) {
      result.push({
        ...meta,
        downloaded: false,
        skippedReason: evaluation.reason,
        storageProvider: 'none',
      });
      continue;
    }

    try {
      const attachmentRes = await withGmailRetry(() =>
        gmail.users.messages.attachments.get({
          userId: 'me',
          messageId,
          id: meta.gmailAttachmentId,
        })
      );

      const data = attachmentRes.data?.data;
      if (!data) {
        result.push({
          ...meta,
          downloaded: false,
          skippedReason: 'Empty attachment payload',
          storageProvider: 'none',
        });
        continue;
      }

      const buffer = Buffer.from(
        data.replace(/-/g, '+').replace(/_/g, '/'),
        'base64'
      );

      if (buffer.length > env.attachmentMaxBytes) {
        result.push({
          ...meta,
          size: buffer.length,
          downloaded: false,
          skippedReason: `File exceeds max size of ${env.attachmentMaxBytes} bytes`,
          storageProvider: 'none',
        });
        continue;
      }

      const stored = await storeAttachment({
        buffer,
        filename: meta.filename,
        mimeType: meta.mimeType,
        accountId: account._id.toString(),
        messageId,
      });

      result.push({
        ...meta,
        size: buffer.length,
        downloaded: true,
        skippedReason: null,
        ...stored,
      });
      downloadedCount += 1;
    } catch (error) {
      result.push({
        ...meta,
        downloaded: false,
        skippedReason: error.message || 'Attachment download failed',
        storageProvider: 'none',
      });
    }
  }

  return { attachments: result, downloadedCount };
};

/**
 * Persist a single Gmail message if it does not already exist.
 */
const upsertEmailFromMessage = async ({
  gmail,
  account,
  message,
}) => {
  const existing = await Email.findOne({
    gmailAccount: account._id,
    gmailMessageId: message.id,
  }).select('_id');

  if (existing) {
    return { created: false, email: existing, attachmentsDownloaded: 0 };
  }

  const parsed = parseGmailMessage(message);
  let attachments = parsed.attachments;
  let attachmentsDownloaded = 0;

  if (attachments.length > 0) {
    const downloaded = await downloadAttachments({
      gmail,
      account,
      messageId: message.id,
      attachments,
    });
    attachments = downloaded.attachments;
    attachmentsDownloaded = downloaded.downloadedCount;
  }

  try {
    const email = await Email.create({
      gmailAccount: account._id,
      connectedBy: account.connectedBy,
      ...parsed,
      attachments,
      hasAttachments: attachments.length > 0,
      processingStatus: 'pending',
      category: 'pending',
    });

    try {
      const {
        mapEmailToInquiry,
      } = require('./contactInquirySync.service');
      await mapEmailToInquiry(email);
    } catch (mapError) {
      console.error(
        `Failed to map contact inquiry from email ${email._id}:`,
        mapError.message
      );
    }

    return { created: true, email, attachmentsDownloaded };
  } catch (error) {
    // Duplicate key from concurrent sync — treat as skip
    if (error.code === 11000) {
      return { created: false, email: null, attachmentsDownloaded: 0 };
    }
    throw error;
  }
};

/**
 * Fetch full message by ID.
 */
const fetchFullMessage = async (gmail, messageId) => {
  const res = await withGmailRetry(() =>
    gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full',
    })
  );
  return res.data;
};

/**
 * Initial / full-ish sync: list recent inbox messages and import new ones.
 */
const syncAccountInitial = async (gmail, account, { onProgress } = {}) => {
  let pageToken;
  let fetched = 0;
  let skipped = 0;
  let attachmentsDownloaded = 0;
  let processed = 0;
  const maxResults = env.emailSyncInitialMaxResults;
  const unlimited = !maxResults || maxResults <= 0;

  do {
    const remaining = unlimited ? 50 : Math.min(50, maxResults - processed);
    if (remaining <= 0) {
      break;
    }

    const listRes = await withGmailRetry(() =>
      gmail.users.messages.list({
        userId: 'me',
        labelIds: ['INBOX'],
        maxResults: remaining,
        pageToken,
      })
    );

    const messages = listRes.data.messages || [];

    for (const item of messages) {
      if (!unlimited && processed >= maxResults) {
        break;
      }

      const full = await fetchFullMessage(gmail, item.id);
      const result = await upsertEmailFromMessage({
        gmail,
        account,
        message: full,
      });

      if (result.created) {
        fetched += 1;
        attachmentsDownloaded += result.attachmentsDownloaded;
      } else {
        skipped += 1;
      }

      processed += 1;
    }

    if (typeof onProgress === 'function') {
      await onProgress({ fetched, skipped, attachmentsDownloaded });
    }

    pageToken =
      !unlimited && processed >= maxResults
        ? undefined
        : listRes.data.nextPageToken;
  } while (pageToken);

  const profile = await withGmailRetry(() =>
    gmail.users.getProfile({ userId: 'me' })
  );

  return {
    fetched,
    skipped,
    attachmentsDownloaded,
    historyId: profile.data.historyId
      ? String(profile.data.historyId)
      : account.historyId,
  };
};

/**
 * Incremental sync using Gmail history API.
 */
const syncAccountIncremental = async (gmail, account, { onProgress } = {}) => {
  let pageToken;
  let fetched = 0;
  let skipped = 0;
  let attachmentsDownloaded = 0;
  let latestHistoryId = account.historyId;
  const messageIds = new Set();

  try {
    do {
      const historyRes = await withGmailRetry(() =>
        gmail.users.history.list({
          userId: 'me',
          startHistoryId: account.historyId,
          historyTypes: ['messageAdded'],
          pageToken,
        })
      );

      const histories = historyRes.data.history || [];

      for (const entry of histories) {
        for (const added of entry.messagesAdded || []) {
          if (added.message?.id) {
            messageIds.add(added.message.id);
          }
        }
      }

      if (historyRes.data.historyId) {
        latestHistoryId = String(historyRes.data.historyId);
      }

      pageToken = historyRes.data.nextPageToken;
    } while (pageToken);
  } catch (error) {
    const status = error?.code || error?.response?.status;
    // historyId too old / invalid — fall back to initial sync
    if (status === 404 || status === 400) {
      return syncAccountInitial(gmail, account, { onProgress });
    }
    throw error;
  }

  for (const messageId of messageIds) {
    try {
      const full = await fetchFullMessage(gmail, messageId);
      // Only store inbox-bound messages when possible
      const labels = full.labelIds || [];
      if (labels.length && !labels.includes('INBOX') && labels.includes('SPAM')) {
        skipped += 1;
        continue;
      }

      const result = await upsertEmailFromMessage({
        gmail,
        account,
        message: full,
      });

      if (result.created) {
        fetched += 1;
        attachmentsDownloaded += result.attachmentsDownloaded;
      } else {
        skipped += 1;
      }

      if (
        typeof onProgress === 'function' &&
        (fetched + skipped) % 25 === 0
      ) {
        await onProgress({ fetched, skipped, attachmentsDownloaded });
      }
    } catch (error) {
      // Skip deleted/missing messages
      if (error?.code === 404) {
        skipped += 1;
        continue;
      }
      throw error;
    }
  }

  if (typeof onProgress === 'function') {
    await onProgress({ fetched, skipped, attachmentsDownloaded });
  }

  if (!latestHistoryId) {
    const profile = await withGmailRetry(() =>
      gmail.users.getProfile({ userId: 'me' })
    );
    latestHistoryId = profile.data.historyId
      ? String(profile.data.historyId)
      : account.historyId;
  }

  return {
    fetched,
    skipped,
    attachmentsDownloaded,
    historyId: latestHistoryId,
  };
};

/**
 * Sync a single Gmail account.
 * @param {string} accountId
 */
const syncGmailAccount = async (accountId, { fullInbox = false, onProgress } = {}) => {
  const { gmail, account } = await getAuthenticatedGmailClient(accountId);

  account.syncStatus = 'syncing';
  account.lastSyncStartedAt = new Date();
  account.lastError = null;
  await account.save();

  try {
    const result =
      fullInbox || !account.historyId
        ? await syncAccountInitial(gmail, account, { onProgress })
        : await syncAccountIncremental(gmail, account, { onProgress });

    account.historyId = result.historyId || account.historyId;
    account.lastSyncAt = new Date();
    account.syncStatus = 'idle';
    account.connectionStatus = CONNECTION_STATUS.CONNECTED;
    account.lastError = null;
    await account.save();

    return {
      gmailAccountId: account._id,
      email: account.email,
      ...result,
    };
  } catch (error) {
    account.syncStatus = 'error';
    account.lastError = error.message || 'Sync failed';
    await account.save();
    throw error;
  }
};

/**
 * Run a SyncJob document against one or more accounts.
 * @param {string} syncJobId
 */
const runSyncJob = async (syncJobId, { fullInbox = false, onProgress } = {}) => {
  const job = await SyncJob.findById(syncJobId);

  if (!job) {
    throw new ApiError(404, 'Sync job not found');
  }

  job.status = SYNC_JOB_STATUS.RUNNING;
  job.startedAt = new Date();
  await job.save();

  let accountsQuery = {
    connectedBy: job.adminId,
    connectionStatus: CONNECTION_STATUS.CONNECTED,
  };

  if (job.gmailAccountIds?.length) {
    accountsQuery._id = { $in: job.gmailAccountIds };
  }

  const accounts = await GmailAccount.find(accountsQuery).select('_id email');

  job.accountsTotal = accounts.length;
  await job.save();

  if (accounts.length === 0) {
    job.status = SYNC_JOB_STATUS.COMPLETED;
    job.completedAt = new Date();
    job.message = 'No connected Gmail accounts to sync';
    await job.save();
    return job;
  }

  for (const account of accounts) {
    const baseFetched = job.emailsFetched;
    const baseSkipped = job.emailsSkipped;
    const baseAttachments = job.attachmentsDownloaded;

    try {
      const result = await syncGmailAccount(account._id.toString(), {
        fullInbox,
        onProgress: async (progress) => {
          job.emailsFetched = baseFetched + (progress.fetched || 0);
          job.emailsSkipped = baseSkipped + (progress.skipped || 0);
          job.attachmentsDownloaded =
            baseAttachments + (progress.attachmentsDownloaded || 0);
          await job.save();
          if (typeof onProgress === 'function') {
            await onProgress(job);
          }
        },
      });
      job.emailsFetched = baseFetched + (result.fetched || 0);
      job.emailsSkipped = baseSkipped + (result.skipped || 0);
      job.attachmentsDownloaded = baseAttachments + (result.attachmentsDownloaded || 0);
      job.accountsCompleted += 1;
      await job.save();
      if (typeof onProgress === 'function') {
        await onProgress(job);
      }
    } catch (error) {
      job.accountErrors.push({
        gmailAccountId: account._id,
        email: account.email,
        message: error.message || 'Sync failed',
      });
      job.accountsCompleted += 1;
      await job.save();
      if (typeof onProgress === 'function') {
        await onProgress(job);
      }
    }
  }

  job.status =
    job.accountErrors.length && job.emailsFetched === 0
      ? SYNC_JOB_STATUS.FAILED
      : SYNC_JOB_STATUS.COMPLETED;
  job.completedAt = new Date();
  job.message =
    job.status === SYNC_JOB_STATUS.FAILED
      ? 'Synchronization finished with errors'
      : 'Synchronization completed';
  await job.save();

  // Kick off resume processing without blocking the sync response path
  try {
    const {
      enqueueResumeScan,
    } = require('../jobs/resumeProcess.queue');
    await enqueueResumeScan({ adminId: job.adminId });
  } catch (err) {
    console.error('Failed to enqueue resume processing after sync:', err.message);
  }

  return job;
};

/**
 * Create a sync job for an admin (queued — processed by worker).
 */
const recoverStaleSyncJobs = async () => {
  const cutoff = new Date(Date.now() - env.syncJobStaleMs);

  await SyncJob.updateMany(
    {
      status: { $in: [SYNC_JOB_STATUS.QUEUED, SYNC_JOB_STATUS.RUNNING] },
      $or: [
        { startedAt: { $lte: cutoff } },
        { startedAt: null, createdAt: { $lte: cutoff } },
      ],
    },
    {
      $set: {
        status: SYNC_JOB_STATUS.FAILED,
        completedAt: new Date(),
        message: 'Marked failed because the sync job stalled',
      },
    }
  );
};

const createSyncJob = async ({
  adminId,
  gmailAccountIds = [],
  triggeredBy = 'manual',
}) => {
  if (gmailAccountIds.length) {
    const ownedCount = await GmailAccount.countDocuments({
      _id: { $in: gmailAccountIds },
      connectedBy: adminId,
    });

    if (ownedCount !== gmailAccountIds.length) {
      throw new ApiError(
        403,
        'One or more Gmail accounts were not found for this admin'
      );
    }
  }

  const job = await SyncJob.create({
    adminId,
    gmailAccountIds,
    triggeredBy,
    status: SYNC_JOB_STATUS.QUEUED,
  });

  return job;
};

/**
 * Latest sync status for an admin (active job + account checkpoints).
 */
const getSyncStatus = async (adminId) => {
  await recoverStaleSyncJobs();

  const latestJob = await SyncJob.findOne({ adminId })
    .sort({ createdAt: -1 })
    .lean();

  const accounts = await GmailAccount.find({ connectedBy: adminId })
    .select(
      'email connectionStatus syncStatus lastSyncAt lastSyncStartedAt historyId lastError'
    )
    .lean();

  const activeJob = await SyncJob.findOne({
    adminId,
    status: { $in: [SYNC_JOB_STATUS.QUEUED, SYNC_JOB_STATUS.RUNNING] },
  })
    .sort({ createdAt: -1 })
    .lean();

  return {
    isSyncing: Boolean(activeJob),
    activeJob: activeJob || null,
    latestJob: latestJob || null,
    accounts,
    pollingIntervalMs: 3000,
    syncEnabled: env.emailSyncEnabled,
  };
};

module.exports = {
  syncGmailAccount,
  runSyncJob,
  createSyncJob,
  getSyncStatus,
  recoverStaleSyncJobs,
  withGmailRetry,
};
