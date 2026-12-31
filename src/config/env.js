const dotenv = require('dotenv');

dotenv.config();

const requiredEnvVars = ['MONGODB_URI', 'JWT_SECRET', 'TOKEN_ENCRYPTION_KEY'];

const missing = requiredEnvVars.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(
    `Missing required environment variable(s): ${missing.join(', ')}`
  );
}

if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long');
}

if (
  process.env.TOKEN_ENCRYPTION_KEY &&
  process.env.TOKEN_ENCRYPTION_KEY.length < 32
) {
  throw new Error('TOKEN_ENCRYPTION_KEY must be at least 32 characters long');
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  isProduction: (process.env.NODE_ENV || 'development') === 'production',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY,
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI ||
    'http://localhost:5001/api/gmail/callback',
  googlePubSubTopic: process.env.GOOGLE_PUBSUB_TOPIC || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5174',

  // Email sync — 0 max results means import the full inbox
  emailSyncIntervalMs:
    Number(process.env.EMAIL_SYNC_INTERVAL_MS) || 60 * 60 * 1000,
  emailSyncInitialMaxResults: (() => {
    const parsed = Number(process.env.EMAIL_SYNC_INITIAL_MAX_RESULTS);
    return Number.isFinite(parsed) ? parsed : 0;
  })(),
  emailSyncEnabled: process.env.EMAIL_SYNC_ENABLED !== 'false',
  syncJobStaleMs: Number(process.env.SYNC_JOB_STALE_MS) || 2 * 60 * 60 * 1000,

  // Redis / BullMQ (optional — falls back to in-process scheduler)
  redisUrl: process.env.REDIS_URL || '',

  // Attachments
  attachmentMaxBytes:
    Number(process.env.ATTACHMENT_MAX_BYTES) || 10 * 1024 * 1024,
  attachmentAllowedExtensions: (
    process.env.ATTACHMENT_ALLOWED_EXTENSIONS ||
    'pdf,doc,docx,xlsx,xls,png,jpg,jpeg,gif,webp'
  )
    .split(',')
    .map((ext) => ext.trim().toLowerCase())
    .filter(Boolean),
  localAttachmentDir:
    process.env.LOCAL_ATTACHMENT_DIR || 'storage/attachments',

  // AWS S3 (optional — local disk used when not configured)
  awsRegion: process.env.AWS_REGION || '',
  awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  awsS3Bucket: process.env.AWS_S3_BUCKET || '',
  awsS3PublicBaseUrl: process.env.AWS_S3_PUBLIC_BASE_URL || '',

  // Resume / candidate processing
  resumeProcessEnabled: process.env.RESUME_PROCESS_ENABLED !== 'false',
  resumeProcessIntervalMs:
    Number(process.env.RESUME_PROCESS_INTERVAL_MS) || 60 * 60 * 1000,

  // Website job applications land under this admin's Candidate list
  websiteApplicationsAdminId: process.env.WEBSITE_APPLICATIONS_ADMIN_ID || '',
  websiteApplicationsAdminEmail:
    process.env.WEBSITE_APPLICATIONS_ADMIN_EMAIL ||
    process.env.ADMIN_EMAIL ||
    '',

  // Website contact inquiries notify this inbox
  contactNotifyEmail:
    process.env.CONTACT_NOTIFY_EMAIL || 'hr@webologyx.com',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom:
    process.env.SMTP_FROM ||
    process.env.SMTP_USER ||
    'Webologyx Technologies <hr@webologyx.com>',
  smtpHeloHost: process.env.SMTP_HELO_HOST || 'webologyx.com',
};

env.s3Configured = Boolean(
  env.awsRegion &&
    env.awsAccessKeyId &&
    env.awsSecretAccessKey &&
    env.awsS3Bucket
);

module.exports = env;
