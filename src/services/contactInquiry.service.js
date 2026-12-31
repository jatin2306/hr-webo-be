const ContactInquiry = require('../models/ContactInquiry');
const {
  CONTACT_INQUIRY_STATUS,
  CONTACT_PROJECT_TYPES,
} = require('../models/ContactInquiry');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { sendMail, escapeHtml } = require('./mail.service');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeRegex = (value = '') =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeEmail = (email) =>
  String(email || '')
    .trim()
    .toLowerCase();

const isHoneypotFilled = (body = {}) =>
  Boolean(String(body.website || body.companyUrl || body.fax || '').trim());

const validateInquiryPayload = (body = {}) => {
  const name = String(body.name || '').trim();
  const email = normalizeEmail(body.email);
  const projectType = String(body.projectType || body.category || '').trim();
  const message = String(body.message || '').trim();
  const errors = [];

  if (name.length < 2 || name.length > 80) {
    errors.push('Name must be between 2 and 80 characters.');
  }

  if (!EMAIL_PATTERN.test(email) || email.length > 160) {
    errors.push('A valid email address is required.');
  }

  if (!CONTACT_PROJECT_TYPES.includes(projectType)) {
    errors.push('Please choose a valid project type.');
  }

  if (!message || message.length > 4000) {
    errors.push('Please include a short project note.');
  }

  if (errors.length) {
    throw new ApiError(400, errors[0], errors);
  }

  return { name, email, projectType, message };
};

const notifyHr = async (inquiry) => {
  const to = env.contactNotifyEmail;
  const subject = `New contact inquiry from ${inquiry.name}`;
  const text = [
    'A new contact inquiry was submitted on the Webologyx Technologies website.',
    '',
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Project type: ${inquiry.projectType}`,
    '',
    inquiry.message,
  ].join('\n');

  const html = `
    <p>A new contact inquiry was submitted on the Webologyx Technologies website.</p>
    <p>
      <strong>Name:</strong> ${escapeHtml(inquiry.name)}<br />
      <strong>Email:</strong> ${escapeHtml(inquiry.email)}<br />
      <strong>Project type:</strong> ${escapeHtml(inquiry.projectType)}
    </p>
    <p>${escapeHtml(inquiry.message).replace(/\n/g, '<br />')}</p>
  `;

  return sendMail({
    to,
    subject,
    text,
    html,
    replyTo: inquiry.email,
  });
};

const submitContactInquiry = async ({ body, ipAddress, userAgent }) => {
  if (isHoneypotFilled(body)) {
    return {
      accepted: true,
      spamFiltered: true,
      inquiryId: null,
      message: 'Inquiry submitted successfully. We reply within 24 hours.',
    };
  }

  const fields = validateInquiryPayload(body);
  const inquiry = await ContactInquiry.create({
    ...fields,
    source: 'website',
    status: CONTACT_INQUIRY_STATUS.NEW,
    ipAddress: String(ipAddress || '').slice(0, 80),
    userAgent: String(userAgent || '').slice(0, 400),
  });

  const mailResult = await notifyHr(inquiry);
  inquiry.emailSent = Boolean(mailResult.sent);
  inquiry.emailError = mailResult.sent ? '' : mailResult.error || 'Email not sent';
  await inquiry.save();

  if (!mailResult.sent) {
    console.error(
      `[contact-inquiry] Saved ${inquiry._id} but HR email failed: ${inquiry.emailError}`
    );
  }

  return {
    accepted: true,
    spamFiltered: false,
    inquiryId: inquiry._id,
    message: 'Inquiry submitted successfully. We reply within 24 hours.',
  };
};

const listContactInquiries = async (query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter = {};

  if (query.status && query.status !== 'all') {
    if (!Object.values(CONTACT_INQUIRY_STATUS).includes(query.status)) {
      throw new ApiError(400, 'Invalid inquiry status.');
    }
    filter.status = query.status;
  }

  if (query.projectType && query.projectType !== 'all') {
    filter.projectType = query.projectType;
  }

  if (query.search?.trim()) {
    const search = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [
      { name: search },
      { email: search },
      { message: search },
      { 'notes.text': search },
    ];
  }

  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) filter.createdAt.$lte = new Date(query.to);
  }

  const [inquiries, total] = await Promise.all([
    ContactInquiry.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ContactInquiry.countDocuments(filter),
  ]);

  return {
    inquiries,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    },
    projectTypes: CONTACT_PROJECT_TYPES,
    statuses: Object.values(CONTACT_INQUIRY_STATUS),
  };
};

const getContactInquiryStats = async () => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [total, unread, today] = await Promise.all([
    ContactInquiry.countDocuments(),
    ContactInquiry.countDocuments({ status: CONTACT_INQUIRY_STATUS.NEW }),
    ContactInquiry.countDocuments({ createdAt: { $gte: startOfDay } }),
  ]);

  return { total, unread, today };
};

const getContactInquiryById = async (inquiryId) => {
  const inquiry = await ContactInquiry.findById(inquiryId).lean();
  if (!inquiry) {
    throw new ApiError(404, 'Contact inquiry not found.');
  }
  return inquiry;
};

const updateContactInquiryStatus = async (inquiryId, status) => {
  if (!Object.values(CONTACT_INQUIRY_STATUS).includes(status)) {
    throw new ApiError(400, 'Invalid inquiry status.');
  }

  const inquiry = await ContactInquiry.findByIdAndUpdate(
    inquiryId,
    { status },
    { new: true }
  ).lean();

  if (!inquiry) {
    throw new ApiError(404, 'Contact inquiry not found.');
  }

  return inquiry;
};

const addContactInquiryNote = async (inquiryId, note) => {
  const text = String(note || '').trim();
  if (!text) {
    throw new ApiError(400, 'Note cannot be empty.');
  }
  if (text.length > 2000) {
    throw new ApiError(400, 'Note must be 2000 characters or fewer.');
  }

  const inquiry = await ContactInquiry.findByIdAndUpdate(
    inquiryId,
    { $push: { notes: { text, createdAt: new Date() } } },
    { new: true }
  ).lean();

  if (!inquiry) {
    throw new ApiError(404, 'Contact inquiry not found.');
  }

  return inquiry;
};

const deleteContactInquiry = async (inquiryId) => {
  const inquiry = await ContactInquiry.findByIdAndDelete(inquiryId).lean();
  if (!inquiry) {
    throw new ApiError(404, 'Contact inquiry not found.');
  }
  return inquiry;
};

module.exports = {
  submitContactInquiry,
  listContactInquiries,
  getContactInquiryStats,
  getContactInquiryById,
  updateContactInquiryStatus,
  addContactInquiryNote,
  deleteContactInquiry,
};
