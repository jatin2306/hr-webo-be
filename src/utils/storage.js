const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const env = require('../config/env');

let s3Client = null;

const getS3Client = () => {
  if (!env.s3Configured) {
    return null;
  }

  if (!s3Client) {
    s3Client = new S3Client({
      region: env.awsRegion,
      credentials: {
        accessKeyId: env.awsAccessKeyId,
        secretAccessKey: env.awsSecretAccessKey,
      },
    });
  }

  return s3Client;
};

const ensureLocalDir = async (dirPath) => {
  await fs.promises.mkdir(dirPath, { recursive: true });
};

const streamToBuffer = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

const shouldUseGridFs = () =>
  !env.s3Configured &&
  (env.isProduction || process.env.FILE_STORAGE === 'gridfs');

const getGridFsBucket = () => {
  if (!mongoose.connection?.db) {
    throw new Error('MongoDB is not connected');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: 'uploads',
  });
};

const storeGridFsFile = async ({ buffer, filename, mimeType, key }) => {
  const bucket = getGridFsBucket();

  await new Promise((resolve, reject) => {
    const upload = bucket.openUploadStream(key, {
      contentType: mimeType || 'application/octet-stream',
      metadata: { originalFilename: filename, storageKey: key },
    });
    upload.on('error', reject);
    upload.on('finish', resolve);
    upload.end(buffer);
  });

  return {
    storageKey: key,
    storageUrl: `gridfs://${key}`,
    storageProvider: 'gridfs',
  };
};

const readGridFsFile = async (storageKey) => {
  const bucket = getGridFsBucket();
  const files = await bucket.find({ filename: storageKey }).limit(1).toArray();
  if (!files.length) {
    throw new Error('Stored file was not found');
  }
  return streamToBuffer(bucket.openDownloadStream(files[0]._id));
};

/**
 * Store a file buffer in S3 (preferred), GridFS (production fallback), or local disk.
 */
const storeFile = async ({
  buffer,
  filename,
  mimeType,
  keyPrefix = 'files',
}) => {
  const safeName = filename.replace(/[^\w.\-()+\s]/g, '_').slice(0, 180);
  const key = `${keyPrefix}/${randomUUID()}-${safeName}`;
  const client = getS3Client();

  if (client) {
    await client.send(
      new PutObjectCommand({
        Bucket: env.awsS3Bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType || 'application/octet-stream',
      })
    );

    const storageUrl = env.awsS3PublicBaseUrl
      ? `${env.awsS3PublicBaseUrl.replace(/\/$/, '')}/${key}`
      : `s3://${env.awsS3Bucket}/${key}`;

    return {
      storageKey: key,
      storageUrl,
      storageProvider: 's3',
    };
  }

  if (shouldUseGridFs()) {
    return storeGridFsFile({ buffer, filename, mimeType, key });
  }

  const relativeKey = key;
  const absPath = path.resolve(process.cwd(), env.localAttachmentDir, relativeKey);
  await ensureLocalDir(path.dirname(absPath));
  await fs.promises.writeFile(absPath, buffer);

  return {
    storageKey: relativeKey.split(path.sep).join('/'),
    storageUrl: `/files/${relativeKey.split(path.sep).join('/')}`,
    storageProvider: 'local',
  };
};

/**
 * Store an email attachment (legacy helper used by sync).
 */
const storeAttachment = async ({
  buffer,
  filename,
  mimeType,
  accountId,
  messageId,
}) => {
  return storeFile({
    buffer,
    filename,
    mimeType,
    keyPrefix: `gmail/${accountId}/${messageId}`,
  });
};

/**
 * Read a previously stored file into a Buffer.
 */
const readStoredFile = async ({ storageKey, storageProvider }) => {
  if (storageProvider === 's3') {
    const client = getS3Client();
    if (!client) {
      throw new Error('S3 is not configured');
    }

    const result = await client.send(
      new GetObjectCommand({
        Bucket: env.awsS3Bucket,
        Key: storageKey,
      })
    );

    return streamToBuffer(result.Body);
  }

  if (storageProvider === 'gridfs') {
    return readGridFsFile(storageKey);
  }

  const absPath = path.resolve(process.cwd(), env.localAttachmentDir, storageKey);
  return fs.promises.readFile(absPath);
};

/**
 * Build a download URL (signed for S3, static path for local).
 */
const getDownloadUrl = async ({
  storageKey,
  storageProvider,
  storageUrl,
  expiresIn = 3600,
}) => {
  if (storageProvider === 'local') {
    return storageUrl || `/files/${storageKey}`;
  }

  if (storageProvider === 'gridfs') {
    return storageUrl || `gridfs://${storageKey}`;
  }

  const client = getS3Client();
  if (!client) {
    return storageUrl;
  }

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: env.awsS3Bucket,
      Key: storageKey,
    }),
    { expiresIn }
  );
};

module.exports = {
  storeAttachment,
  storeFile,
  readStoredFile,
  getDownloadUrl,
  getS3Client,
};
