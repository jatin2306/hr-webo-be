const Email = require('../models/Email');
const { EMAIL_CATEGORY } = require('../models/Email');
const ContactInquiry = require('../models/ContactInquiry');
const { CONTACT_INQUIRY_STATUS } = require('../models/ContactInquiry');
const { isResumeAttachment } = require('../utils/resumeIdentify');

const SYSTEM_SENDER =
  /(^noreply@|^no-reply@|@google\.com$|@accounts\.google\.com$|mailer-daemon@|notifications?@)/i;

const CONTACT_HINTS =
  /\b(contact us|contact form|project inquiry|project enquiry|website inquiry|website enquiry|get in touch|request a quote|need a quote|looking to build|want to build|start a project)\b/i;

const INTERNAL_SUBJECT =
  /^(new contact inquiry from|smtp test from webologyx|project inquiry from)\b/i;

const isSystemEmail = (email) => {
  const sender = String(email.senderEmail || '').toLowerCase();
  if (!sender) return true;
  if (sender === 'hr@webologyx.com' || sender === 'info@webologyx.com') return true;
  return SYSTEM_SENDER.test(sender);
};

const isCandidateEmail = (email) => {
  if (email.category === EMAIL_CATEGORY.CANDIDATE_APPLICATION) return true;
  return (email.attachments || []).some(isResumeAttachment);
};

const isContactInquiryEmail = (email) => {
  if (!email || isSystemEmail(email) || isCandidateEmail(email)) {
    return false;
  }

  const subject = String(email.subject || '');
  if (INTERNAL_SUBJECT.test(subject)) {
    return false;
  }

  const haystack = `${subject} ${email.snippet || ''} ${email.bodyText || ''}`;
  if (CONTACT_HINTS.test(haystack)) {
    return true;
  }

  return (
    email.category === EMAIL_CATEGORY.BUSINESS_ENQUIRY ||
    email.category === EMAIL_CATEGORY.SALES_LEAD
  );
};

const inferProjectType = (email) => {
  const haystack = `${email.subject || ''} ${email.bodyText || ''}`.toLowerCase();
  if (haystack.includes('saas')) return 'SaaS Apps';
  if (haystack.includes('ai ') || haystack.includes('artificial intelligence')) {
    return 'AI Solutions';
  }
  if (haystack.includes('e-commerce') || haystack.includes('ecommerce')) {
    return 'E-commerce';
  }
  if (haystack.includes('iot')) return 'IoT';
  if (haystack.includes('qa ') || haystack.includes('testing')) return 'QA Testing';
  return 'General Inquiry';
};

const mapEmailToInquiry = async (email) => {
  if (!isContactInquiryEmail(email)) {
    return { created: false, skipped: true };
  }

  const existing = await ContactInquiry.findOne({
    $or: [
      { sourceEmailId: email._id },
      ...(email.gmailMessageId ? [{ gmailMessageId: email.gmailMessageId }] : []),
    ],
  }).select('_id');

  if (existing) {
    return { created: false, skipped: true, inquiryId: existing._id };
  }

  const name =
    String(email.senderName || '').trim() ||
    String(email.senderEmail || '').split('@')[0] ||
    'Unknown sender';
  const message = String(email.bodyText || email.snippet || email.subject || '')
    .trim()
    .slice(0, 4000);

  if (!email.senderEmail || !message) {
    return { created: false, skipped: true };
  }

  const inquiry = await ContactInquiry.create({
    name: name.slice(0, 80),
    email: String(email.senderEmail).trim().toLowerCase(),
    projectType: inferProjectType(email),
    message,
    source: 'email',
    status: CONTACT_INQUIRY_STATUS.NEW,
    emailSent: true,
    sourceEmailId: email._id,
    gmailMessageId: email.gmailMessageId || '',
    createdAt: email.receivedAt || new Date(),
  });

  return { created: true, inquiryId: inquiry._id };
};

const mapSyncedContactEmails = async ({ adminId } = {}) => {
  const filter = {};
  if (adminId) filter.connectedBy = adminId;

  const emails = await Email.find(filter).sort({ receivedAt: -1 });
  const summary = { scanned: emails.length, created: 0, skipped: 0 };

  for (const email of emails) {
    const result = await mapEmailToInquiry(email);
    if (result.created) summary.created += 1;
    else summary.skipped += 1;
  }

  return summary;
};

module.exports = {
  isContactInquiryEmail,
  mapEmailToInquiry,
  mapSyncedContactEmails,
};
