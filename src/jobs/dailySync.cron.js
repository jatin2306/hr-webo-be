const env = require('../config/env');
const GmailAccount = require('../models/GmailAccount');
const { CONNECTION_STATUS } = require('../models/GmailAccount');
const {
  createSyncJob,
  runSyncJob,
  recoverStaleSyncJobs,
} = require('../services/emailSync.service');
const {
  processPendingCandidateEmails,
} = require('../services/resumeProcess.service');
const {
  mapSyncedContactEmails,
} = require('../services/contactInquirySync.service');
const {
  startSyncRunLog,
  updateSyncRunLog,
  finishSyncRunLog,
  recoverInterruptedSyncRunLogs,
} = require('../services/syncRunLog.service');
const { SYNC_RUN_STATUS } = require('../models/SyncRunLog');

const HOUR_MS = 60 * 60 * 1000;

let cronTimer = null;
let intervalTimer = null;
let running = false;

const msUntilNextCronRun = () => env.emailSyncIntervalMs || HOUR_MS;

const runDailyEmailAndResumeSync = async (triggeredBy = 'cron') => {
  if (running) {
    console.log('Hourly email/resume cron skipped because a run is already in progress');
    await startSyncRunLog({ trigger: triggeredBy }).then((log) =>
      finishSyncRunLog(log._id, {
        status: SYNC_RUN_STATUS.SKIPPED,
        message: 'Skipped because a sync run is already in progress',
      })
    );
    return { skipped: true };
  }

  running = true;
  const log = await startSyncRunLog({ trigger: triggeredBy });

  try {
    await recoverStaleSyncJobs();

    const accounts = await GmailAccount.find({
      connectionStatus: CONNECTION_STATUS.CONNECTED,
    }).select('connectedBy');

    const adminIds = [
      ...new Set(accounts.map((account) => account.connectedBy.toString())),
    ];

    const totals = {
      accounts: adminIds.length,
      emailsFetched: 0,
      emailsSkipped: 0,
      attachmentsDownloaded: 0,
    };

    await updateSyncRunLog(log._id, {
      ...totals,
      message: 'Syncing connected Gmail accounts',
    });

    for (const adminId of adminIds) {
      const job = await createSyncJob({
        adminId,
        triggeredBy: triggeredBy === 'manual' ? 'manual' : 'scheduler',
      });
      const result = await runSyncJob(job._id.toString(), {
        fullInbox: false,
        onProgress: async (jobDoc) => {
          await updateSyncRunLog(log._id, {
            accounts: adminIds.length,
            emailsFetched: totals.emailsFetched + (jobDoc.emailsFetched || 0),
            emailsSkipped: totals.emailsSkipped + (jobDoc.emailsSkipped || 0),
            attachmentsDownloaded:
              totals.attachmentsDownloaded + (jobDoc.attachmentsDownloaded || 0),
            message: 'Gmail sync updated',
          });
        },
      });
      totals.emailsFetched += result.emailsFetched || 0;
      totals.emailsSkipped += result.emailsSkipped || 0;
      totals.attachmentsDownloaded += result.attachmentsDownloaded || 0;
      await updateSyncRunLog(log._id, {
        ...totals,
        message: 'Gmail sync updated. Processing resumes.',
      });
    }

    const resumeSummary = env.resumeProcessEnabled
      ? await processPendingCandidateEmails()
      : { processed: 0, skipped: 0, failed: 0, resumesProcessed: 0, resumesFailed: 0 };

    await updateSyncRunLog(log._id, {
      ...totals,
      resumesProcessed: resumeSummary.resumesProcessed || resumeSummary.processed || 0,
      resumesFailed: resumeSummary.resumesFailed || resumeSummary.failed || 0,
      message: 'Resumes processed. Mapping contact inquiries.',
    });

    const inquirySummary = await mapSyncedContactEmails();

    await finishSyncRunLog(log._id, {
      status: SYNC_RUN_STATUS.COMPLETED,
      ...totals,
      resumesProcessed: resumeSummary.resumesProcessed || resumeSummary.processed || 0,
      resumesFailed: resumeSummary.resumesFailed || resumeSummary.failed || 0,
      inquiriesMapped: inquirySummary.created || 0,
      message: 'Hourly sync completed',
    });

    console.log(
      `Hourly email/resume cron finished. Admins: ${adminIds.length}. Resumes processed: ${resumeSummary.resumesProcessed || 0}. Contact inquiries mapped: ${inquirySummary.created}.`
    );

    return {
      skipped: false,
      admins: adminIds.length,
      resumeSummary,
      logId: log._id,
    };
  } catch (error) {
    await finishSyncRunLog(log._id, {
      status: SYNC_RUN_STATUS.FAILED,
      message: 'Hourly sync failed',
      error: error.message || 'Sync failed',
    });
    throw error;
  } finally {
    running = false;
  }
};

const scheduleNextCronRun = () => {
  const waitMs = msUntilNextCronRun();
  const nextRunAt = new Date(Date.now() + waitMs).toISOString();

  cronTimer = setTimeout(() => {
    runDailyEmailAndResumeSync('cron')
      .catch((err) => {
        console.error('Hourly email/resume cron failed:', err.message);
      })
      .finally(() => {
        scheduleNextCronRun();
      });
  }, waitMs);

  if (typeof cronTimer.unref === 'function') {
    cronTimer.unref();
  }

  console.log(`Hourly email/resume cron scheduled. Next run: ${nextRunAt}`);
};

const initDailySyncCron = async () => {
  if (!env.emailSyncEnabled) {
    console.log('Hourly email/resume cron is disabled (EMAIL_SYNC_ENABLED=false)');
    return;
  }

  console.log('Hourly email/resume cron: sync inbox mail and process resumes every hour');

  const recovered = await recoverInterruptedSyncRunLogs();
  if (recovered) {
    console.log(`Marked ${recovered} interrupted sync run log(s) as failed`);
  }

  runDailyEmailAndResumeSync('startup').catch((err) => {
    console.error('Startup email/resume cron failed:', err.message);
  });

  scheduleNextCronRun();
};

const shutdownDailySyncCron = () => {
  if (cronTimer) {
    clearTimeout(cronTimer);
    cronTimer = null;
  }
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }
};

module.exports = {
  initDailySyncCron,
  shutdownDailySyncCron,
  runDailyEmailAndResumeSync,
};
