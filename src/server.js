const app = require('./app');
const env = require('./config/env');
const connectDB = require('./config/db');
const { ensureAdmin } = require('./utils/ensureAdmin');
const { ensureCareerJobs } = require('./services/jobPosting.service');
const {
  initEmailSyncJobs,
  shutdownEmailSyncJobs,
} = require('./jobs/emailSync.queue');
const {
  initResumeProcessJobs,
  shutdownResumeProcessJobs,
} = require('./jobs/resumeProcess.queue');
const {
  initDailySyncCron,
  shutdownDailySyncCron,
} = require('./jobs/dailySync.cron');

const startServer = async () => {
  try {
    await connectDB();
    await ensureAdmin();
    const careerSeed = await ensureCareerJobs();
    if (careerSeed.seeded) {
      console.log(`Seeded ${careerSeed.count} career jobs`);
    }
    await initEmailSyncJobs();
    await initResumeProcessJobs();
    await initDailySyncCron();

    const server = app.listen(env.port, () => {
      console.log(
        `Server running in ${env.nodeEnv} mode on port ${env.port}`
      );
      console.log(`Health check: http://localhost:${env.port}/api/health`);
      console.log(`API docs:     http://localhost:${env.port}/api-docs`);
    });

    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`Port ${env.port} is already in use`);
      } else {
        console.error('Server error:', error.message);
      }
      process.exit(1);
    });

    const shutdown = async (signal) => {
      console.log(`\n${signal} received. Shutting down gracefully...`);
      try {
        shutdownDailySyncCron();
        await shutdownEmailSyncJobs();
        await shutdownResumeProcessJobs();
      } catch (err) {
        console.error('Error shutting down background jobs:', err.message);
      }
      server.close(() => {
        console.log('HTTP server closed');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
