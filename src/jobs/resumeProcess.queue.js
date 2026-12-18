const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const env = require('../config/env');
const {
  processPendingCandidateEmails,
  processCandidateEmail,
  processResume,
} = require('../services/resumeProcess.service');

const QUEUE_NAME = 'resume-process';

let connection = null;
let resumeQueue = null;
let worker = null;
let fallbackTimer = null;
let usingBullmq = false;

const getRedisConnection = () => {
  if (!env.redisUrl) return null;

  if (!connection) {
    connection = new IORedis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    connection.on('error', (err) => {
      console.error('Redis (resume queue) error:', err.message);
    });
  }

  return connection;
};

const runInline = (fn) => {
  setImmediate(() => {
    fn().catch((err) => {
      console.error('Resume processing job failed:', err.message);
    });
  });
};

const enqueueResumeScan = async ({ adminId } = {}) => {
  if (usingBullmq && resumeQueue) {
    await resumeQueue.add(
      'scan-pending',
      { adminId: adminId || null },
      {
        removeOnComplete: 50,
        removeOnFail: 25,
        attempts: 2,
        backoff: { type: 'exponential', delay: 3000 },
      }
    );
    return { mode: 'bullmq' };
  }

  runInline(() => processPendingCandidateEmails({ adminId, limit: 40 }));
  return { mode: 'inline' };
};

const enqueueEmailResumeProcess = async (emailId) => {
  if (usingBullmq && resumeQueue) {
    await resumeQueue.add(
      'process-email',
      { emailId },
      { removeOnComplete: 50, removeOnFail: 25, attempts: 2 }
    );
    return { mode: 'bullmq' };
  }

  runInline(() => processCandidateEmail(emailId));
  return { mode: 'inline' };
};

const enqueueResumeReprocess = async (resumeId) => {
  if (usingBullmq && resumeQueue) {
    await resumeQueue.add(
      'process-resume',
      { resumeId },
      { removeOnComplete: 50, removeOnFail: 25, attempts: 2 }
    );
    return { mode: 'bullmq' };
  }

  runInline(() => processResume(resumeId));
  return { mode: 'inline' };
};

const processQueueJob = async (job) => {
  if (job.name === 'scan-pending' || job.data?.type === 'scan-pending') {
    await processPendingCandidateEmails({
      adminId: job.data.adminId || undefined,
      limit: 40,
    });
    return;
  }

  if (job.name === 'process-email' || job.data?.emailId) {
    await processCandidateEmail(job.data.emailId);
    return;
  }

  if (job.name === 'process-resume' || job.data?.resumeId) {
    await processResume(job.data.resumeId);
  }
};

const initResumeProcessJobs = async () => {
  if (env.resumeProcessEnabled === false) {
    console.log('Resume processing is disabled');
    return;
  }

  const redis = getRedisConnection();

  if (redis) {
    try {
      await redis.ping();
      resumeQueue = new Queue(QUEUE_NAME, { connection: redis });
      worker = new Worker(QUEUE_NAME, processQueueJob, {
        connection: redis,
        concurrency: 1,
      });
      worker.on('failed', (job, err) => {
        console.error(`Resume job ${job?.id} failed:`, err.message);
      });

      await resumeQueue.add(
        'scan-pending',
        { type: 'scan-pending' },
        {
          repeat: { every: env.resumeProcessIntervalMs },
          jobId: 'resume-scan-repeatable',
          removeOnComplete: true,
          removeOnFail: 20,
        }
      );

      usingBullmq = true;
      console.log(
        `Resume process queue: BullMQ (every ${env.resumeProcessIntervalMs}ms)`
      );
      return;
    } catch (error) {
      console.warn(
        `Redis unavailable for resume queue (${error.message}). Using in-process fallback.`
      );
    }
  }

  usingBullmq = false;
  console.log('Resume process queue: in-process fallback');

  fallbackTimer = setInterval(() => {
    processPendingCandidateEmails({ limit: 40 }).catch((err) => {
      console.error('Scheduled resume scan failed:', err.message);
    });
  }, env.resumeProcessIntervalMs);

  if (typeof fallbackTimer.unref === 'function') {
    fallbackTimer.unref();
  }
};

const shutdownResumeProcessJobs = async () => {
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
  if (worker) {
    await worker.close();
    worker = null;
  }
  if (resumeQueue) {
    await resumeQueue.close();
    resumeQueue = null;
  }
  if (connection) {
    await connection.quit();
    connection = null;
  }
};

module.exports = {
  enqueueResumeScan,
  enqueueEmailResumeProcess,
  enqueueResumeReprocess,
  initResumeProcessJobs,
  shutdownResumeProcessJobs,
};
