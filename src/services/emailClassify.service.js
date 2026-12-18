const Email = require('../models/Email');
const { EMAIL_CATEGORY, PROCESSING_STATUS } = require('../models/Email');
const { isResumeAttachment } = require('../utils/resumeIdentify');

const CANDIDATE_SUBJECT_HINTS =
  /\b(resume|cv|curriculum|application|applying|candidature|job\s*application|apply\s*for|opening|vacancy|hiring)\b/i;

const SALES_HINTS =
  /\b(proposal|quotation|pricing|demo|partnership|sales|subscribe|license)\b/i;

const BUSINESS_HINTS =
  /\b(enquiry|inquiry|business|collaboration|vendor|rfp|support\s*request)\b/i;

/**
 * Rule-based classification for synced emails (no AI).
 * Prefer candidate_application when resume attachments / apply keywords exist.
 */
const classifyEmailDocument = (email) => {
  if (email.category && email.category !== EMAIL_CATEGORY.PENDING) {
    return email.category;
  }

  const haystack = `${email.subject || ''} ${email.snippet || ''} ${email.bodyText || ''}`;
  const hasResume = (email.attachments || []).some(isResumeAttachment);

  if (hasResume || CANDIDATE_SUBJECT_HINTS.test(haystack)) {
    return EMAIL_CATEGORY.CANDIDATE_APPLICATION;
  }

  if (SALES_HINTS.test(haystack)) {
    return EMAIL_CATEGORY.SALES_LEAD;
  }

  if (BUSINESS_HINTS.test(haystack)) {
    return EMAIL_CATEGORY.BUSINESS_ENQUIRY;
  }

  return EMAIL_CATEGORY.PENDING;
};

/**
 * Classify pending emails for an admin (or specific email IDs).
 */
const classifyPendingEmails = async ({ adminId, emailIds } = {}) => {
  const filter = {
    category: EMAIL_CATEGORY.PENDING,
  };

  if (adminId) {
    filter.connectedBy = adminId;
  }

  if (emailIds?.length) {
    filter._id = { $in: emailIds };
  }

  const emails = await Email.find(filter).limit(200);
  let updated = 0;

  for (const email of emails) {
    const category = classifyEmailDocument(email);
    if (category !== email.category) {
      email.category = category;
      await email.save();
      updated += 1;
    }
  }

  return { scanned: emails.length, updated };
};

/**
 * Mark email processing status.
 */
const setEmailProcessingStatus = async (emailId, status) => {
  await Email.updateOne(
    { _id: emailId },
    { processingStatus: status || PROCESSING_STATUS.PENDING }
  );
};

module.exports = {
  classifyEmailDocument,
  classifyPendingEmails,
  setEmailProcessingStatus,
};
