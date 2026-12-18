const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const env = require('../config/env');
const {
  runSyncJob,
  createSyncJob,
} = require('../services/emailSync.service');
const GmailAccount = require('../models/GmailAccount');
const { CONNECTION_STATUS } = require('../models/GmailAccount');
const SyncJob = require('../models/SyncJob');
const { SYNC_JOB_STATUS } = require('../models/SyncJob');

const QUEUE_NAME = 'email-sync';

let connection = null;
let emailSyncQueue = null;
let worker = null;
let fallbackTimer = null;
let usingBullmq = false;

const getRedisConnection = () => {
  if (!env.redisUrl) {
    return null;
  }

  if (!connection) {
    connection = new IORedis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    connection.on('error', (err) => {
      console.error('Redis connection error:', err.message);
    });
  }

  return connection;
};

/**
 * Enqueue a sync job for background processing.
 * @param {string} syncJobId
 */
const enqueueSyncJob = async (syncJobId) => {
  if (usingBullmq && emailSyncQueue) {
    await emailSyncQueue.add(
      'sync',
      { syncJobId },
      {
        removeOnComplete: 100,
        removeOnFail: 50,
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
      }
    );
    return { mode: 'bullmq', syncJobId };
  }

  setImmediate(() => {
    runSyncJob(syncJobId).catch((err) => {
      console.error(`Sync job ${syncJobId} failed:`, err.message);
    });
  });

  return { mode: 'inline', syncJobId };
};

/**
 * Schedule automatic sync for all connected accounts (grouped by admin).
 */
const scheduleAllAccountsSync = async (triggeredBy = 'scheduler') => {
  const accounts = await GmailAccount.find({
    connectionStatus: CONNECTION_STATUS.CONNECTED,
  }).select('connectedBy');

  const adminIds = [
    ...new Set(accounts.map((a) => a.connectedBy.toString())),
  ];

  for (const adminId of adminIds) {
    const active = await SyncJob.findOne({
      adminId,
      status: { $in: [SYNC_JOB_STATUS.QUEUED, SYNC_JOB_STATUS.RUNNING] },
    });

    if (active) {
      continue;
    }

    const job = await createSyncJob({
      adminId,
      triggeredBy,
    });
    await enqueueSyncJob(job._id.toString());
  }
};

const processQueueJob = async (job) => {
  if (job.name === 'scheduled-sync' || job.data?.type === 'schedule-all') {
    await scheduleAllAccountsSync('scheduler');
    return;
  }

  if (!job.data?.syncJobId) {
    throw new Error('Missing syncJobId in queue payload');
  }

  await runSyncJob(job.data.syncJobId);
};

const startBullmq = async (redis) => {
  emailSyncQueue = new Queue(QUEUE_NAME, { connection: redis });

  worker = new Worker(QUEUE_NAME, processQueueJob, {
    connection: redis,
    concurrency: 1,
  });

  worker.on('failed', (job, err) => {
    console.error(`BullMQ email-sync job ${job?.id} failed:`, err.message);
  });

  await emailSyncQueue.add(
    'scheduled-sync',
    { type: 'schedule-all' },
    {
      repeat: { every: env.emailSyncIntervalMs },
      jobId: 'email-sync-repeatable',
      removeOnComplete: true,
      removeOnFail: 20,
    }
  );

  usingBullmq = true;
  console.log(
    `Email sync queue: BullMQ + Redis (every ${env.emailSyncIntervalMs}ms)`
  );
};

const startFallbackScheduler = () => {
  usingBullmq = false;
  console.log(
    'Email sync queue: in-process fallback (set REDIS_URL for BullMQ)'
  );

  if (!env.emailSyncEnabled) {
    console.log('Automatic email sync is disabled (EMAIL_SYNC_ENABLED=false)');
    return;
  }

  fallbackTimer = setInterval(() => {
    scheduleAllAccountsSync('scheduler').catch((err) => {
      console.error('Scheduled email sync failed:', err.message);
    });
  }, env.emailSyncIntervalMs);

  if (typeof fallbackTimer.unref === 'function') {
    fallbackTimer.unref();
  }
};

/**
 * Initialize background email synchronization.
 */
const initEmailSyncJobs = async () => {
  // Manual sync always works via enqueueSyncJob (BullMQ or inline).
  if (!env.emailSyncEnabled) {
    console.log('Automatic email sync is disabled');
  }

  const redis = getRedisConnection();

  if (redis && env.emailSyncEnabled) {
    try {
      await redis.ping();
      await startBullmq(redis);
      return;
    } catch (error) {
      console.warn(
        `Redis unavailable (${error.message}). Falling back to in-process sync.`
      );
    }
  } else if (redis && !env.emailSyncEnabled) {
    // Redis present but auto sync off — still use BullMQ for manual jobs
    try {
      await redis.ping();
      emailSyncQueue = new Queue(QUEUE_NAME, { connection: redis });
      worker = new Worker(QUEUE_NAME, processQueueJob, {
        connection: redis,
        concurrency: 1,
      });
      usingBullmq = true;
      console.log('Email sync queue: BullMQ (manual jobs only)');
      return;
    } catch (error) {
      console.warn(
        `Redis unavailable (${error.message}). Manual sync will run inline.`
      );
    }
  }

  if (env.emailSyncEnabled) {
    startFallbackScheduler();
  }
};

const shutdownEmailSyncJobs = async () => {
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }

  if (worker) {
    await worker.close();
    worker = null;
  }

  if (emailSyncQueue) {
    await emailSyncQueue.close();
    emailSyncQueue = null;
  }

  if (connection) {
    await connection.quit();
    connection = null;
  }
};

module.exports = {
  enqueueSyncJob,
  initEmailSyncJobs,
  shutdownEmailSyncJobs,
  scheduleAllAccountsSync,
};
