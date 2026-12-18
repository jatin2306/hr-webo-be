const path = require('path');
const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { RESUME_EXTENSIONS } = require('../utils/resumeIdentify');

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').replace('.', '').toLowerCase();
  if (!RESUME_EXTENSIONS.has(ext)) {
    return cb(
      new ApiError(400, 'Resume must be a PDF, DOC, or DOCX file'),
      false
    );
  }
  return cb(null, true);
};

const upload = multer({
  storage,
  limits: {
    fileSize: env.attachmentMaxBytes,
    files: 1,
  },
  fileFilter,
});

/**
 * Accept a single resume field named `resume` (also allows `file`).
 */
const uploadResume = (req, res, next) => {
  const handler = upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  handler(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new ApiError(
            400,
            `Resume file exceeds maximum size of ${Math.round(
              env.attachmentMaxBytes / (1024 * 1024)
            )}MB`
          )
        );
      }
      return next(new ApiError(400, err.message || 'File upload failed'));
    }

    if (err) {
      return next(err);
    }

    const files = req.files || {};
    req.file =
      (files.resume && files.resume[0]) ||
      (files.file && files.file[0]) ||
      null;

    return next();
  });
};

module.exports = uploadResume;
