const crypto = require('crypto');
const Email = require('../models/Email');
const { EMAIL_CATEGORY, PROCESSING_STATUS } = require('../models/Email');
const Resume = require('../models/Resume');
const { RESUME_STATUS } = require('../models/Resume');
const Candidate = require('../models/Candidate');
const { EXTRACTION_STATUS } = require('../models/Candidate');
const { isResumeAttachment } = require('../utils/resumeIdentify');
const { extractTextFromBuffer } = require('../utils/textExtract');
const { extractCandidateFields } = require('../utils/candidateExtract');
const {
  readStoredFile,
  storeFile,
} = require('../utils/storage');
const {
  classifyEmailDocument,
  setEmailProcessingStatus,
} = require('./emailClassify.service');
const ApiError = require('../utils/ApiError');

const hashBuffer = (buffer) =>
  crypto.createHash('sha256').update(buffer).digest('hex');

/**
 * Load attachment bytes from email attachment storage.
 */
const loadAttachmentBuffer = async (attachment) => {
  if (!attachment.downloaded || !attachment.storageKey) {
    throw new Error('Attachment file is not available on storage');
  }

  return readStoredFile({
    storageKey: attachment.storageKey,
    storageProvider: attachment.storageProvider,
  });
};

/**
 * Create or reuse a Resume document for an email attachment.
 */
const ensureResumeRecord = async ({ email, attachment }) => {
  const existing = await Resume.findOne({
    email: email._id,
    emailAttachmentId: attachment._id,
  });

  if (existing) {
    return existing;
  }

  const buffer = await loadAttachmentBuffer(attachment);
  const contentHash = hashBuffer(buffer);

  const duplicate = await Resume.findOne({
    connectedBy: email.connectedBy,
    contentHash,
  }).sort({ createdAt: 1 });

  // Always store a versioned copy under resumes/ for candidate linkage
  const stored = await storeFile({
    buffer,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    keyPrefix: `resumes/${email.connectedBy}`,
  });

  let version = 1;
  if (duplicate?.candidate) {
    const count = await Resume.countDocuments({
      candidate: duplicate.candidate,
    });
    version = count + 1;
  }

  const resume = await Resume.create({
    email: email._id,
    emailAttachmentId: attachment._id,
    gmailAccount: email.gmailAccount,
    connectedBy: email.connectedBy,
    originalFilename: attachment.filename,
    mimeType: attachment.mimeType,
    size: attachment.size || buffer.length,
    contentHash,
    storageKey: stored.storageKey,
    storageUrl: stored.storageUrl,
    storageProvider: stored.storageProvider,
    version,
    isDuplicateFile: Boolean(duplicate),
    duplicateOf: duplicate?._id || null,
    candidate: duplicate?.candidate || null,
    extractionStatus: RESUME_STATUS.PENDING,
  });

  return resume;
};

/**
 * Find existing candidate by email (preferred) or phone for this admin.
 */
const findExistingCandidate = async (adminId, fields) => {
  if (fields.email) {
    const byEmail = await Candidate.findOne({
      connectedBy: adminId,
      email: fields.email.toLowerCase(),
    });
    if (byEmail) return byEmail;
  }

  if (fields.phone) {
    const byPhone = await Candidate.findOne({
      connectedBy: adminId,
      phone: fields.phone,
    });
    if (byPhone) return byPhone;
  }

  return null;
};

/**
 * Merge extracted fields into candidate without inventing data.
 * Does not overwrite existing non-null values with null.
 */
const mergeCandidateFields = (candidate, fields) => {
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined || value === '') {
      continue;
    }

    if (Array.isArray(value)) {
      if (!value.length) continue;
      const current = Array.isArray(candidate[key]) ? candidate[key] : [];
      candidate[key] = [...new Set([...current, ...value])];
      continue;
    }

    if (!candidate[key]) {
      candidate[key] = value;
    }
  }
};

/**
 * Process a single resume: extract text + fields, upsert candidate.
 */
const processResume = async (resumeId) => {
  const resume = await Resume.findById(resumeId);
  if (!resume) {
    throw new ApiError(404, 'Resume not found');
  }

  resume.extractionStatus = RESUME_STATUS.PROCESSING;
  resume.extractionError = null;
  await resume.save();

  try {
    const buffer = await readStoredFile({
      storageKey: resume.storageKey,
      storageProvider: resume.storageProvider,
    });

    const { text, ocrUsed, method } = await extractTextFromBuffer(
      buffer,
      resume.originalFilename,
      resume.mimeType
    );

    resume.ocrUsed = ocrUsed;
    resume.extractedTextPreview = text.slice(0, 2000);

    if (!text || text.length < 20) {
      resume.extractionStatus = RESUME_STATUS.FAILED;
      resume.extractionError =
        'Could not extract enough text from resume (possibly scanned). Marked for manual review.';
      resume.processedAt = new Date();
      await resume.save();

      const email = await Email.findById(resume.email);
      let candidate = resume.candidate
        ? await Candidate.findById(resume.candidate)
        : null;

      if (!candidate && email) {
        candidate = await Candidate.create({
          connectedBy: resume.connectedBy,
          gmailAccount: resume.gmailAccount,
          sourceEmail: resume.email,
          primaryResume: resume._id,
          resumes: [resume._id],
          email: email.senderEmail || null,
          fullName: email.senderName || null,
          applicationDate: email.receivedAt || new Date(),
          extractionStatus: EXTRACTION_STATUS.FAILED,
          needsManualReview: true,
          missingFields: ['fullName', 'email', 'phone'],
          extractionNotes: resume.extractionError,
          lastProcessedAt: new Date(),
        });
        resume.candidate = candidate._id;
        await resume.save();
      } else if (candidate) {
        candidate.needsManualReview = true;
        candidate.extractionStatus = EXTRACTION_STATUS.FAILED;
        candidate.extractionNotes = resume.extractionError;
        if (!candidate.resumes.map(String).includes(String(resume._id))) {
          candidate.resumes.push(resume._id);
        }
        candidate.lastProcessedAt = new Date();
        await candidate.save();
      }

      return { resume, candidate, method };
    }

    const email = await Email.findById(resume.email);
    const extraction = extractCandidateFields(text, {
      senderName: email?.senderName,
      senderEmail: email?.senderEmail,
    });

    let candidate = resume.candidate
      ? await Candidate.findById(resume.candidate)
      : await findExistingCandidate(resume.connectedBy, extraction.fields);

    if (candidate) {
      mergeCandidateFields(candidate, extraction.fields);
      if (!candidate.resumes.map(String).includes(String(resume._id))) {
        candidate.resumes.push(resume._id);
      }
      if (!candidate.primaryResume) {
        candidate.primaryResume = resume._id;
      }
      candidate.extractionStatus = extraction.extractionStatus;
      candidate.needsManualReview = extraction.needsManualReview;
      candidate.missingFields = extraction.missingFields;
      candidate.extractionNotes = `Parsed via ${method}`;
      candidate.lastProcessedAt = new Date();
      if (email?._id && !candidate.sourceEmail) {
        candidate.sourceEmail = email._id;
      }
      await candidate.save();
    } else {
      try {
        candidate = await Candidate.create({
          connectedBy: resume.connectedBy,
          gmailAccount: resume.gmailAccount,
          sourceEmail: resume.email,
          primaryResume: resume._id,
          resumes: [resume._id],
          ...extraction.fields,
          applicationDate: email?.receivedAt || new Date(),
          extractionStatus: extraction.extractionStatus,
          needsManualReview: extraction.needsManualReview,
          missingFields: extraction.missingFields,
          extractionNotes: `Parsed via ${method}`,
          lastProcessedAt: new Date(),
        });
      } catch (error) {
        if (error.code !== 11000) {
          throw error;
        }
        candidate = await findExistingCandidate(
          resume.connectedBy,
          extraction.fields
        );
        if (!candidate) {
          throw error;
        }
        mergeCandidateFields(candidate, extraction.fields);
        if (!candidate.resumes.map(String).includes(String(resume._id))) {
          candidate.resumes.push(resume._id);
        }
        candidate.extractionStatus = extraction.extractionStatus;
        candidate.needsManualReview = extraction.needsManualReview;
        candidate.missingFields = extraction.missingFields;
        candidate.lastProcessedAt = new Date();
        await candidate.save();
      }
    }

    resume.candidate = candidate._id;
    resume.extractionStatus = RESUME_STATUS.PROCESSED;
    resume.processedAt = new Date();
    resume.extractionError = null;
    await resume.save();

    return { resume, candidate, method };
  } catch (error) {
    resume.extractionStatus = RESUME_STATUS.FAILED;
    resume.extractionError = error.message || 'Resume processing failed';
    resume.processedAt = new Date();
    await resume.save();
    throw error;
  }
};

/**
 * Process all resume attachments on a candidate-application email.
 */
const processCandidateEmail = async (emailId) => {
  const email = await Email.findById(emailId);
  if (!email) {
    throw new ApiError(404, 'Email not found');
  }

  const category = classifyEmailDocument(email);
  if (email.category !== category) {
    email.category = category;
    await email.save();
  }

  if (category !== EMAIL_CATEGORY.CANDIDATE_APPLICATION) {
    return { skipped: true, reason: 'Not a candidate application email' };
  }

  await setEmailProcessingStatus(email._id, PROCESSING_STATUS.PROCESSING);

  const resumeAttachments = (email.attachments || []).filter(
    (a) => a.downloaded && isResumeAttachment(a)
  );

  if (!resumeAttachments.length) {
    email.processingStatus = PROCESSING_STATUS.PROCESSED;
    await email.save();
    return {
      skipped: true,
      reason: 'No downloaded resume attachments found',
    };
  }

  const results = [];

  for (const attachment of resumeAttachments) {
    try {
      const resume = await ensureResumeRecord({ email, attachment });
      if (
        resume.extractionStatus === RESUME_STATUS.PROCESSED &&
        resume.candidate
      ) {
        results.push({ resumeId: resume._id, status: 'already_processed' });
        continue;
      }

      const processed = await processResume(resume._id);
      results.push({
        resumeId: processed.resume._id,
        candidateId: processed.candidate?._id,
        status: processed.resume.extractionStatus,
      });
    } catch (error) {
      results.push({
        attachmentId: attachment._id,
        status: 'failed',
        error: error.message,
      });
    }
  }

  const anyFailed = results.some((r) => r.status === 'failed');
  email.processingStatus = anyFailed
    ? PROCESSING_STATUS.FAILED
    : PROCESSING_STATUS.PROCESSED;
  await email.save();

  return { skipped: false, results };
};

/**
 * Scan and process pending candidate emails for an admin (or all).
 */
const recoverStuckProcessing = async () => {
  await Email.updateMany(
    { processingStatus: PROCESSING_STATUS.PROCESSING },
    { $set: { processingStatus: PROCESSING_STATUS.PENDING } }
  );
  await Resume.updateMany(
    { extractionStatus: RESUME_STATUS.PROCESSING },
    { $set: { extractionStatus: RESUME_STATUS.PENDING } }
  );
};

const processPendingResumes = async ({ adminId } = {}) => {
  const filter = {
    extractionStatus: {
      $in: [RESUME_STATUS.PENDING, RESUME_STATUS.FAILED],
    },
  };

  if (adminId) {
    filter.connectedBy = adminId;
  }

  const resumes = await Resume.find(filter).select('_id');
  const summary = { processed: 0, failed: 0 };

  for (const resume of resumes) {
    try {
      const result = await processResume(resume._id);
      if (result?.resume?.extractionStatus === RESUME_STATUS.FAILED) {
        summary.failed += 1;
      } else {
        summary.processed += 1;
      }
    } catch (error) {
      summary.failed += 1;
    }
  }

  return summary;
};

const processPendingCandidateEmails = async ({ adminId, limit } = {}) => {
  await recoverStuckProcessing();

  // Classify first so resume-bearing mails become candidate_application
  const filter = {
    hasAttachments: true,
    processingStatus: {
      $in: [PROCESSING_STATUS.PENDING, PROCESSING_STATUS.FAILED],
    },
  };

  if (adminId) {
    filter.connectedBy = adminId;
  }

  const batchSize = limit && limit > 0 ? limit : 40;
  const unlimited = !limit || limit <= 0;
  const seenIds = [];
  const summary = { processed: 0, skipped: 0, failed: 0, details: [] };

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const query = seenIds.length ? { ...filter, _id: { $nin: seenIds } } : filter;
    const emails = await Email.find(query).sort({ receivedAt: -1 }).limit(batchSize);

    if (!emails.length) {
      break;
    }

    for (const email of emails) {
      seenIds.push(email._id);
      const category = classifyEmailDocument(email);
      if (email.category !== category) {
        email.category = category;
        await email.save();
      }

      if (category !== EMAIL_CATEGORY.CANDIDATE_APPLICATION) {
        email.processingStatus = PROCESSING_STATUS.PROCESSED;
        await email.save();
        summary.skipped += 1;
        continue;
      }

      try {
        const result = await processCandidateEmail(email._id);
        if (result.skipped) {
          summary.skipped += 1;
        } else {
          summary.processed += 1;
        }
        summary.details.push({ emailId: email._id, ...result });
      } catch (error) {
        summary.failed += 1;
        summary.details.push({
          emailId: email._id,
          error: error.message,
        });
      }
    }

    if (!unlimited) {
      break;
    }
  }

  const resumeSummary = await processPendingResumes({ adminId });
  summary.resumesProcessed = resumeSummary.processed;
  summary.resumesFailed = resumeSummary.failed;

  return summary;
};

/**
 * Reprocess a candidate's latest / primary resume.
 */
const reprocessCandidate = async (candidateId, adminId) => {
  const candidate = await Candidate.findOne({
    _id: candidateId,
    connectedBy: adminId,
  });

  if (!candidate) {
    throw new ApiError(404, 'Candidate not found');
  }

  const resumeId = candidate.primaryResume || candidate.resumes?.[0];
  if (!resumeId) {
    throw new ApiError(400, 'Candidate has no resume to reprocess');
  }

  const resume = await Resume.findById(resumeId);
  if (!resume) {
    throw new ApiError(404, 'Resume not found');
  }

  resume.extractionStatus = RESUME_STATUS.PENDING;
  resume.extractionError = null;
  await resume.save();

  const result = await processResume(resume._id);
  return result;
};

module.exports = {
  processResume,
  processCandidateEmail,
  processPendingCandidateEmails,
  processPendingResumes,
  recoverStuckProcessing,
  reprocessCandidate,
  ensureResumeRecord,
};
